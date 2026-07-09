import type { Env } from "./env";
import { sendMessage, isAllowed, type TgUpdate } from "./telegram";

export { Prospector } from "./prospector";

const HELP = `🤖 <b>Agente de Prospección</b>

Mándame qué buscar en lenguaje natural y te traigo negocios de Google Maps ya
calificados por Grok 4.5, con score de fit y un mensaje de outreach listo.

Ejemplos:
• <code>busca 15 dentistas en Monterrey</code>
• <code>restaurantes en Guadalajara</code>
• <code>50 inmobiliarias en CDMX</code>

Comandos: /id (ver tu chat_id), /help`;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Webhook de Telegram: encola el trabajo (rápido) y responde 200 al instante.
    if (url.pathname === "/telegram/webhook" && request.method === "POST") {
      let update: TgUpdate;
      try {
        update = (await request.json()) as TgUpdate;
      } catch {
        return new Response("bad json", { status: 400 });
      }
      // handleUpdate es rápido (encola en el DO); lo esperamos para garantizar el encolado.
      try {
        await handleUpdate(env, update);
      } catch (e) {
        console.log("handleUpdate error", String(e));
      }
      return new Response("ok");
    }

    // Endpoint de prueba (sin Telegram): POST {chat_id, query}
    if (url.pathname === "/prospect" && request.method === "POST") {
      const b = (await request.json().catch(() => null)) as any;
      const query = b?.query ?? [b?.nicho, b?.ciudad].filter(Boolean).join(" en ");
      if (!b?.chat_id || !query) {
        return new Response('necesito {chat_id, query} — ej: {"chat_id":123,"query":"50 dentistas en Madrid"}', {
          status: 400,
        });
      }
      await enqueueJob(env, Number(b.chat_id), String(query));
      return new Response("ok");
    }

    if (url.pathname === "/") {
      return new Response("agente-prospeccion ✅ vivo");
    }

    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

async function handleUpdate(env: Env, update: TgUpdate): Promise<void> {
  const msg = update.message;
  if (!msg?.text) return;

  const chatId = msg.chat.id;
  const text = msg.text.trim();

  // /id funciona siempre — útil para configurar ALLOWED_CHAT_IDS.
  if (text === "/id") {
    await sendMessage(env, chatId, `Tu chat_id es: <code>${chatId}</code>`);
    return;
  }

  if (!isAllowed(env, chatId)) {
    await sendMessage(
      env,
      chatId,
      `🔒 Este bot es privado. Tu chat_id es <code>${chatId}</code> (pídele al dueño que lo agregue).`,
    );
    return;
  }

  if (text === "/start" || text === "/help") {
    await sendMessage(env, chatId, HELP);
    return;
  }

  // Ack inmediato + encola el trabajo pesado en el DO (corre en background vía alarm).
  await sendMessage(env, chatId, "⏳ Recibí tu búsqueda, prospectando… te mando los resultados en ~1-2 min.");
  await enqueueJob(env, chatId, text);
}

/** Encola un trabajo en el Durable Object anclado en US-East. */
async function enqueueJob(env: Env, chatId: number, text: string): Promise<void> {
  const id = env.PROSPECTOR.idFromName("prospector-enam");
  const stub = env.PROSPECTOR.get(id, { locationHint: "enam" });
  await stub.fetch("https://prospector/enqueue", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chatId, text }),
  });
}
