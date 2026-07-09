import type { Env } from "../env";
import { clampInt } from "../env";
import { scrapeGoogleMaps } from "../apify";

/**
 * Tools que el agente expone a Grok (formato OpenAI, xAI es compatible).
 * Grok decide cuándo llamarlas y con qué argumentos.
 */
export const TOOLS = [
  {
    type: "function",
    function: {
      name: "search_google_maps",
      description:
        "Busca negocios REALES en Google Maps por nicho y ciudad. Úsala UNA vez con lo que pide el usuario antes de calificar. Nunca inventes negocios.",
      parameters: {
        type: "object",
        properties: {
          nicho: {
            type: "string",
            description: "Tipo de negocio, limpio, sin verbos ni números. Ej: 'dentistas', 'restaurantes veganos'.",
          },
          ciudad: {
            type: "string",
            description: "Ciudad o zona. Cadena vacía si el usuario no la especifica.",
          },
          count: {
            type: "integer",
            description: "Cuántos negocios traer. Si el usuario da un número, úsalo. Máximo 30.",
            minimum: 1,
            maximum: 30,
          },
        },
        required: ["nicho"],
      },
    },
  },
];

export interface SearchArgs {
  nicho: string;
  ciudad: string;
  count: number;
}

/** Normaliza y acota los argumentos que manda el modelo. */
export function readSearchArgs(env: Env, raw: any): SearchArgs {
  const nicho = String(raw?.nicho ?? "").trim();
  const ciudad = String(raw?.ciudad ?? "").trim();
  const count =
    raw?.count != null
      ? Math.min(30, Math.max(1, Math.trunc(Number(raw.count)) || 8))
      : clampInt(env.MAX_RESULTS, 8, 1, 30);
  return { nicho, ciudad, count };
}

/** Ejecuta la búsqueda en Google Maps (Apify). */
export async function runSearchTool(env: Env, args: SearchArgs): Promise<{ count: number; businesses: unknown[] }> {
  const search = [args.nicho, args.ciudad].filter(Boolean).join(" ");
  const places = await scrapeGoogleMaps(env, search, args.count);
  return { count: places.length, businesses: places };
}
