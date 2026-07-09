import type { Env } from "./env";
import { xaiChat, parseJSONLoose } from "./xai";

export interface SearchIntent {
  nicho: string; // tipo de negocio, limpio
  ciudad: string; // ubicación ("" si no se especifica)
  count: number | null; // cantidad pedida (null si no la menciona)
  searchString: string; // query lista para Google Maps: "<nicho> <ciudad>"
}

const PARSE_PROMPT = `Eres un extractor de intención para un scraper de Google Maps.
Recibes un texto en español donde el usuario pide buscar negocios/prospectos.
Extrae con precisión:
- nicho: el tipo de negocio, limpio, SIN verbos ni números (ej. "dentistas", "restaurantes veganos").
- ciudad: la ubicación (ciudad/zona/país). Si no la menciona, "".
- count: cuántos resultados pide, como entero. Si no menciona cantidad, null.
- searchString: la mejor query para Google Maps = "<nicho> <ciudad>", SIN números ni verbos
  como "busca", "búscame", "dame", "encuentra", "consigue", "quiero".

Ejemplos:
"busca 100 dentistas en Madrid" => {"nicho":"dentistas","ciudad":"Madrid","count":100,"searchString":"dentistas Madrid"}
"dame gimnasios cdmx" => {"nicho":"gimnasios","ciudad":"CDMX","count":null,"searchString":"gimnasios CDMX"}
"quiero 50 talleres mecánicos en Guadalajara" => {"nicho":"talleres mecánicos","ciudad":"Guadalajara","count":50,"searchString":"talleres mecánicos Guadalajara"}
"restaurantes" => {"nicho":"restaurantes","ciudad":"","count":null,"searchString":"restaurantes"}

Responde SOLO con JSON válido: {"nicho":"...","ciudad":"...","count":null,"searchString":"..."}`;

/** Usa Grok para extraer la intención. Si falla, cae a un parseo por regex. */
export async function parseSearchIntent(env: Env, rawText: string): Promise<SearchIntent> {
  try {
    const content = await xaiChat(
      env,
      [
        { role: "system", content: PARSE_PROMPT },
        { role: "user", content: rawText },
      ],
      { temperature: 0, jsonObject: true },
    );
    const p = parseJSONLoose(content);
    const nicho = String(p?.nicho ?? "").trim();
    const ciudad = String(p?.ciudad ?? "").trim();
    const rawCount = p?.count == null ? null : Math.trunc(Number(p.count));
    const count = Number.isFinite(rawCount as number) && (rawCount as number) > 0 ? (rawCount as number) : null;
    const searchString = String(p?.searchString ?? "").trim() || [nicho, ciudad].filter(Boolean).join(" ");
    if (nicho || searchString) return { nicho: nicho || searchString, ciudad, count, searchString };
  } catch (e) {
    console.log("parseSearchIntent grok fallback:", String(e));
  }
  return fallbackParse(rawText);
}

/** Fallback determinista: quita verbos/números y separa por "en" o coma. */
function fallbackParse(raw: string): SearchIntent {
  let text = raw
    .trim()
    .replace(/^\/[a-zA-Z0-9_]+(@\w+)?\s*/, "") // comando slash
    .replace(/^(b[uú]scame?|dame|encuentra|encu[eé]ntrame|quiero|necesito|cons[ií]gueme?|tr[aá]eme?|l[ií]stame?|busca)\s+/i, "")
    .trim();

  let count: number | null = null;
  const numMatch = text.match(/^(\d+)\s+(.+)$/);
  if (numMatch) {
    count = parseInt(numMatch[1], 10);
    text = numMatch[2].trim();
  }

  let nicho = text;
  let ciudad = "";
  const enMatch = text.match(/^(.*?)\s+en\s+(.+)$/i);
  if (enMatch && enMatch[1].trim() && enMatch[2].trim()) {
    nicho = enMatch[1].trim();
    ciudad = enMatch[2].trim();
  } else if (text.includes(",")) {
    const [n, ...rest] = text.split(",");
    if (n.trim() && rest.join(",").trim()) {
      nicho = n.trim();
      ciudad = rest.join(",").trim();
    }
  }

  return {
    nicho,
    ciudad,
    count: count && count > 0 ? count : null,
    searchString: [nicho, ciudad].filter(Boolean).join(" "),
  };
}
