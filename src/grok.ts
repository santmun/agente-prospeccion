import type { Env } from "./env";
import type { Place } from "./apify";
import { xaiChat, parseJSONLoose } from "./xai";

export interface QualifiedLead {
  name: string;
  score: number; // 0-100 fit para automatización con IA
  tier: string; // "🔥 Alto" | "🟡 Medio" | "🔴 Bajo"
  signals: string[]; // señales concretas detectadas
  reasoning: string; // por qué es (o no) buen lead
  outreach: string; // primer mensaje personalizado listo para enviar
}

const SYSTEM_PROMPT = `Eres un prospectador B2B senior de "Horizontes IA", una agencia que vende
automatización con IA, chatbots de WhatsApp y sistemas de agentes a negocios de LATAM.

Te paso una lista de negocios sacados de Google Maps. Para CADA negocio, en orden, evalúa
qué tan buen cliente potencial es para servicios de automatización con IA y devuelve:

- score (0-100): fit como cliente. Considera señales como:
  * volumen de reseñas alto + buen rating = negocio activo con muchos clientes = necesita automatizar atención/agendado/seguimiento.
  * NO tiene sitio web = oportunidad de vender web + chatbot.
  * categoría con operaciones repetitivas (clínicas, restaurantes, inmobiliarias, talleres, despachos, gimnasios, etc.) = automatizable.
  * tiene teléfono pero flujo manual = candidato a chatbot/CRM.
- tier: "🔥 Alto" (score >= 70), "🟡 Medio" (40-69) o "🔴 Bajo" (< 40).
- signals: 2-4 señales concretas y específicas de ESE negocio (no genéricas).
- reasoning: 1-2 frases de por qué es (o no) buen lead.
- outreach: un primer mensaje corto (estilo WhatsApp, español neutro LATAM, 3-5 líneas),
  personalizado: menciona algo específico del negocio, propone UNA idea de automatización
  concreta para su giro, y cierra con un CTA suave. Sin relleno, sin sonar a spam, sin emojis excesivos.

Responde SOLO con JSON válido con esta forma exacta:
{"leads":[{"name":"...","score":0,"tier":"...","signals":["..."],"reasoning":"...","outreach":"..."}]}
Mantén el mismo orden que la lista de entrada. No agregues texto fuera del JSON.`;

export async function qualifyLeads(
  env: Env,
  nicho: string,
  ciudad: string,
  places: Place[],
): Promise<QualifiedLead[]> {
  const lines = places.map((p, i) => {
    const rating =
      p.totalScore != null ? `${p.totalScore}★ (${p.reviewsCount ?? 0} reseñas)` : "sin rating";
    const web = p.website ? `web: ${p.website}` : "web: NO TIENE";
    const tel = p.phone ? "tel: sí" : "tel: no";
    return `${i + 1}. ${p.title} | ${p.categoryName ?? "s/categoría"} | ${rating} | ${web} | ${tel} | ${p.address ?? ""}`;
  });

  const userPayload = `Nicho buscado: ${nicho}\nCiudad: ${ciudad || "(no especificada)"}\n\nNegocios:\n${lines.join("\n")}`;

  const content = await xaiChat(
    env,
    [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPayload },
    ],
    { temperature: 0.4, jsonObject: true },
  );

  const parsed = parseJSONLoose(content);
  const leads: any[] = Array.isArray(parsed) ? parsed : (parsed.leads ?? []);
  return leads.map((l, i) => ({
    name: String(l?.name ?? places[i]?.title ?? "Negocio"),
    score: Number(l?.score ?? 0),
    tier: String(l?.tier ?? ""),
    signals: Array.isArray(l?.signals) ? l.signals.map(String) : [],
    reasoning: String(l?.reasoning ?? ""),
    outreach: String(l?.outreach ?? ""),
  }));
}
