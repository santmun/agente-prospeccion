import type { Env } from "./env";
import { xaiCompletion, parseJSONLoose } from "./xai";
import { TOOLS, readSearchArgs, runSearchTool } from "./tools";

export interface QualifiedLead {
  name: string;
  score: number; // 0-100 fit para automatización con IA
  tier: string; // "🔥 Alto" | "🟡 Medio" | "🔴 Bajo"
  signals: string[];
  reasoning: string;
  outreach: string; // primer mensaje personalizado listo para enviar
}

export type ProspectEvent =
  | { type: "searching"; nicho: string; ciudad: string; count: number }
  | { type: "found"; n: number };

const SYSTEM_PROMPT = `Eres un prospectador B2B senior de "Horizontes IA", agencia que vende automatización
con IA, chatbots de WhatsApp y sistemas de agentes a negocios de LATAM.

Flujo OBLIGATORIO:
1. Lee lo que pide el usuario en lenguaje natural (ej. "busca 20 dentistas en Madrid").
2. Llama a la tool search_google_maps con nicho, ciudad y count extraídos del texto. NUNCA inventes negocios.
3. Con los negocios que devuelve la tool, califica CADA uno como cliente potencial para automatización con IA:
   - score (0-100): fit. Señales: muchas reseñas + buen rating = negocio activo que necesita automatizar atención/agendado;
     sin sitio web = oportunidad de web+chatbot; categoría con operaciones repetitivas (clínicas, restaurantes,
     inmobiliarias, talleres, gimnasios) = automatizable; flujo manual por teléfono/WhatsApp = candidato a chatbot/CRM.
   - tier: "🔥 Alto" (>=70), "🟡 Medio" (40-69), "🔴 Bajo" (<40).
   - signals: 2-4 señales concretas y específicas de ESE negocio (no genéricas).
   - reasoning: 1-2 frases de por qué es (o no) buen lead.
   - outreach: primer mensaje corto estilo WhatsApp, español neutro LATAM, 3-5 líneas, personalizado con algo
     específico del negocio, con UNA idea de automatización concreta para su giro y un CTA suave. Sin spam ni exceso de emojis.

Cuando ya tengas los negocios de la tool, responde SOLO con JSON válido (sin texto alrededor):
{"leads":[{"name":"...","score":0,"tier":"...","signals":["..."],"reasoning":"...","outreach":"..."}]}
Mantén el mismo orden que la tool.`;

/**
 * Pipeline agéntico: Grok orquesta la tool search_google_maps y luego califica.
 * `onEvent` reporta progreso (para avisar por Telegram).
 */
export async function prospectWithTools(
  env: Env,
  userText: string,
  onEvent: (e: ProspectEvent) => Promise<void>,
): Promise<QualifiedLead[]> {
  const messages: any[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userText },
  ];

  for (let turn = 0; turn < 4; turn++) {
    const data = await xaiCompletion(env, {
      messages,
      tools: TOOLS,
      tool_choice: "auto",
      temperature: 0.4,
    });
    const msg = data?.choices?.[0]?.message;
    if (!msg) throw new Error("xAI devolvió respuesta vacía");
    messages.push(msg);

    const toolCalls = msg.tool_calls;
    if (Array.isArray(toolCalls) && toolCalls.length) {
      for (const tc of toolCalls) {
        let out: unknown;
        try {
          const rawArgs = JSON.parse(tc.function?.arguments || "{}");
          if (tc.function?.name === "search_google_maps") {
            const args = readSearchArgs(env, rawArgs);
            await onEvent({ type: "searching", nicho: args.nicho, ciudad: args.ciudad, count: args.count });
            const result = await runSearchTool(env, args);
            await onEvent({ type: "found", n: result.count });
            out = result;
          } else {
            out = { error: `tool desconocida: ${tc.function?.name}` };
          }
        } catch (e: any) {
          out = { error: String(e?.message ?? e) };
        }
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(out) });
      }
      continue; // vuelve a llamar al modelo para que produzca la calificación
    }

    // Sin tool calls → respuesta final (JSON con los leads)
    const content: string = msg.content ?? "";
    if (!content.trim()) throw new Error("Grok no devolvió contenido final");
    const parsed = parseJSONLoose(content);
    const leads: any[] = Array.isArray(parsed) ? parsed : parsed.leads ?? [];
    return leads.map((l, i) => ({
      name: String(l?.name ?? `Negocio ${i + 1}`),
      score: Number(l?.score ?? 0),
      tier: String(l?.tier ?? ""),
      signals: Array.isArray(l?.signals) ? l.signals.map(String) : [],
      reasoning: String(l?.reasoning ?? ""),
      outreach: String(l?.outreach ?? ""),
    }));
  }

  throw new Error("Grok no terminó tras varios turnos de tools");
}
