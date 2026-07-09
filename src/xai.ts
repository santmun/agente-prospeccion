import type { Env } from "./env";

/**
 * Llamada cruda a xAI (chat completions, compatible con OpenAI). Corre DENTRO del
 * Agent (Durable Object anclado en US), así grok-4.5 no choca con el bloqueo por
 * región de la UE. Devuelve el JSON completo de la respuesta.
 */
export async function xaiCompletion(env: Env, body: Record<string, unknown>): Promise<any> {
  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.XAI_API_KEY}`,
    },
    body: JSON.stringify({ model: env.XAI_MODEL || "grok-4.5", ...body }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`xAI ${res.status}: ${t.slice(0, 300)}`);
  }
  return (await res.json()) as any;
}

/** Parsea JSON tolerando texto alrededor del bloque {...}. */
export function parseJSONLoose(content: string): any {
  try {
    return JSON.parse(content);
  } catch {
    const m = content.match(/\{[\s\S]*\}/);
    if (!m) throw new Error(`No pude parsear JSON: ${content.slice(0, 200)}`);
    return JSON.parse(m[0]);
  }
}
