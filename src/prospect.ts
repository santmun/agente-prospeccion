import type { Env } from "./env";
import { clampInt, esc } from "./env";
import { sendMessage } from "./telegram";
import { parseSearchIntent } from "./parse";
import { scrapeGoogleMaps } from "./apify";
import { qualifyLeads, type QualifiedLead } from "./grok";

// Tope duro de negocios por búsqueda. Más allá, el scrape sync de Apify y la
// calificación de Grok en una sola llamada empiezan a arriesgar timeouts del Worker.
const MAX_CAP = 30;

/**
 * Pipeline completo: IA extrae intención -> Google Maps (Apify) -> calificación
 * + outreach (Grok) -> Telegram. Envía avances y resultados por Telegram.
 */
export async function runProspect(env: Env, chatId: number, rawText: string): Promise<void> {
  // 1) La IA separa cantidad + nicho + ciudad y arma la query limpia.
  let intent;
  try {
    intent = await parseSearchIntent(env, rawText);
  } catch (e: any) {
    await sendMessage(env, chatId, `❌ Error interpretando tu búsqueda:\n<code>${esc(e?.message ?? e)}</code>`);
    return;
  }

  if (!intent.nicho && !intent.searchString) {
    await sendMessage(
      env,
      chatId,
      `No identifiqué qué buscar. Prueba: <code>50 dentistas en Madrid</code>`,
    );
    return;
  }

  // 2) Cantidad: la que pidió el usuario (con tope), o el default de MAX_RESULTS.
  const requested = intent.count;
  const max = requested != null ? Math.min(MAX_CAP, Math.max(1, requested)) : clampInt(env.MAX_RESULTS, 8, 1, MAX_CAP);
  const capped = requested != null && requested > MAX_CAP;

  const ciudadTxt = intent.ciudad ? ` en <b>${esc(intent.ciudad)}</b>` : "";
  await sendMessage(
    env,
    chatId,
    `🔍 Buscando <b>${max}</b> <b>${esc(intent.nicho)}</b>${ciudadTxt}…` +
      (capped ? `\n<i>(pediste ${requested}; por ahora el máximo es ${MAX_CAP})</i>` : "") +
      `\nDame ~1-2 min.`,
  );

  // 3) Scrape de Google Maps con la query ya limpia.
  let places;
  try {
    places = await scrapeGoogleMaps(env, intent.searchString, max);
  } catch (e: any) {
    await sendMessage(env, chatId, `❌ Error buscando en Google Maps:\n<code>${esc(e?.message ?? e)}</code>`);
    return;
  }

  if (!places.length) {
    await sendMessage(
      env,
      chatId,
      `😕 No encontré negocios para <code>${esc(intent.searchString)}</code>. Prueba con otro nicho o ciudad.`,
    );
    return;
  }

  await sendMessage(env, chatId, `📍 Encontré <b>${places.length}</b> negocios. Calificando con Grok 4.5…`);

  // 4) Calificación + outreach con Grok.
  let leads: QualifiedLead[];
  try {
    leads = await qualifyLeads(env, intent.nicho, intent.ciudad, places);
  } catch (e: any) {
    await sendMessage(env, chatId, `❌ Error calificando con Grok:\n<code>${esc(e?.message ?? e)}</code>`);
    return;
  }

  leads.sort((a, b) => (b.score || 0) - (a.score || 0));

  for (const lead of leads) {
    await sendMessage(env, chatId, formatLead(lead));
  }

  await sendMessage(env, chatId, `✅ Listo. <b>${leads.length}</b> leads calificados y ordenados por fit.`);
}

function formatLead(l: QualifiedLead): string {
  const signals = l.signals.length ? l.signals.map((s) => `• ${esc(s)}`).join("\n") + "\n" : "";
  const reasoning = l.reasoning ? `💡 ${esc(l.reasoning)}\n\n` : "";
  const outreach = l.outreach ? `✍️ <b>Mensaje sugerido:</b>\n<pre>${esc(l.outreach)}</pre>` : "";
  return `<b>${esc(l.name)}</b> — ${esc(l.score)}/100 ${esc(l.tier)}\n${signals}${reasoning}${outreach}`.trim();
}
