import { Agent } from "agents";
import type { Env } from "./env";
import { esc } from "./env";
import { sendMessage, isAllowed, type TgUpdate } from "./telegram";
import { prospectWithTools, type QualifiedLead } from "./grok";

/** Estado persistente del agente (vive en el SQLite del Durable Object). */
type State = {
  totalRuns: number;
  lastRunAt: string | null;
  recent: Array<{ at: string; query: string; leads: number; ok: boolean; error?: string }>;
};

const INITIAL_STATE: State = { totalRuns: 0, lastRunAt: null, recent: [] };

const HELP = `🤖 <b>Agente de Prospección</b>

Mándame qué buscar en lenguaje natural y te traigo negocios de Google Maps ya
calificados por Grok 4.5, con score de fit y un mensaje de outreach listo.

Ejemplos:
• <code>busca 15 dentistas en Monterrey</code>
• <code>restaurantes en Guadalajara</code>
• <code>50 inmobiliarias en CDMX</code>

Comandos: /id (ver tu chat_id), /help`;

/**
 * ProspectorAgent — Agent del SDK de Cloudflare Agents (Durable Object stateful).
 *
 * - `onRequest`: recibe el webhook de Telegram y responde al instante.
 * - `this.schedule(0, "runProspect", …)`: corre el pipeline pesado en background,
 *   como tarea programada del Agent (invocación con lifetime completo — nativo del SDK).
 * - Anclado en US-East (ver index.ts) para que grok-4.5 egrese desde región permitida.
 */
export class ProspectorAgent extends Agent<Env, State> {
  initialState = INITIAL_STATE;

  async onRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);

    // Webhook de Telegram
    if (url.pathname === "/telegram/webhook" && req.method === "POST") {
      let update: TgUpdate;
      try {
        update = (await req.json()) as TgUpdate;
      } catch {
        return new Response("bad json", { status: 400 });
      }
      await this.handleUpdate(update);
      return new Response("ok");
    }

    // Endpoint de prueba: POST {chat_id, query}
    if (url.pathname === "/prospect" && req.method === "POST") {
      const b = (await req.json().catch(() => null)) as any;
      if (!b?.chat_id || !b?.query) {
        return new Response('necesito {chat_id, query}', { status: 400 });
      }
      await this.schedule(0, "runProspect", { chatId: Number(b.chat_id), text: String(b.query) });
      return new Response("ok");
    }

    // Estado del agente (métricas de corridas)
    if (url.pathname === "/state") return Response.json(this.state);

    return new Response("agente-prospeccion ✅ vivo (Cloudflare Agents)");
  }

  async handleUpdate(update: TgUpdate): Promise<void> {
    const msg = update.message;
    if (!msg?.text) return;
    const chatId = msg.chat.id;
    const text = msg.text.trim();

    if (text === "/id") {
      await sendMessage(this.env, chatId, `Tu chat_id es: <code>${chatId}</code>`);
      return;
    }
    if (!isAllowed(this.env, chatId)) {
      await sendMessage(
        this.env,
        chatId,
        `🔒 Este bot es privado. Tu chat_id es <code>${chatId}</code> (pídele al dueño que lo agregue).`,
      );
      return;
    }
    if (text === "/start" || text === "/help") {
      await sendMessage(this.env, chatId, HELP);
      return;
    }

    await sendMessage(this.env, chatId, "⏳ Recibí tu búsqueda, prospectando… te mando los resultados en ~1-2 min.");
    // Corre en background como tarea programada del Agent (lifetime completo).
    await this.schedule(0, "runProspect", { chatId, text });
  }

  /** Tarea programada: pipeline agéntico (tool-calling) + envío de resultados. */
  async runProspect(payload: { chatId: number; text: string }): Promise<void> {
    const { chatId, text } = payload;
    const at = new Date().toISOString();
    let leads: QualifiedLead[] = [];
    let error: string | undefined;

    try {
      leads = await prospectWithTools(this.env, text, async (e) => {
        if (e.type === "searching") {
          const ciudad = e.ciudad ? ` en <b>${esc(e.ciudad)}</b>` : "";
          await sendMessage(this.env, chatId, `🔍 Buscando <b>${e.count}</b> <b>${esc(e.nicho)}</b>${ciudad}…`);
        } else {
          await sendMessage(this.env, chatId, `📍 Encontré <b>${e.n}</b> negocios. Calificando con Grok 4.5…`);
        }
      });

      if (!leads.length) {
        await sendMessage(this.env, chatId, "😕 No obtuve leads. Prueba con otro nicho o ciudad.");
      } else {
        leads.sort((a, b) => (b.score || 0) - (a.score || 0));
        for (const l of leads) await sendMessage(this.env, chatId, formatLead(l));
        await sendMessage(this.env, chatId, `✅ Listo. <b>${leads.length}</b> leads calificados y ordenados por fit.`);
      }
    } catch (e: any) {
      error = String(e?.message ?? e);
      await sendMessage(this.env, chatId, `❌ Error: <code>${esc(error)}</code>`);
    }

    this.setState({
      totalRuns: this.state.totalRuns + 1,
      lastRunAt: at,
      recent: [
        { at, query: text, leads: leads.length, ok: !error, ...(error ? { error } : {}) },
        ...this.state.recent,
      ].slice(0, 20),
    });
  }
}

function formatLead(l: QualifiedLead): string {
  const signals = l.signals.length ? l.signals.map((s) => `• ${esc(s)}`).join("\n") + "\n" : "";
  const reasoning = l.reasoning ? `💡 ${esc(l.reasoning)}\n\n` : "";
  const outreach = l.outreach ? `✍️ <b>Mensaje sugerido:</b>\n<pre>${esc(l.outreach)}</pre>` : "";
  return `<b>${esc(l.name)}</b> — ${esc(l.score)}/100 ${esc(l.tier)}\n${signals}${reasoning}${outreach}`.trim();
}
