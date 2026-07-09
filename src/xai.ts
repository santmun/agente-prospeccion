import type { Env } from "./env";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

/**
 * Llama a xAI (chat completions). Debe ejecutarse DENTRO del Durable Object
 * anclado en US (ver prospector.ts): grok-4.5 está bloqueado por región desde los
 * colos UE, y el DO garantiza egress desde US. Devuelve el string del contenido.
 */
export async function xaiChat(
  env: Env,
  messages: ChatMessage[],
  opts: { temperature?: number; jsonObject?: boolean; maxTokens?: number } = {},
): Promise<string> {
  const payload: Record<string, unknown> = {
    model: env.XAI_MODEL || "grok-4.5",
    messages,
  };
  if (opts.temperature != null) payload.temperature = opts.temperature;
  if (opts.jsonObject) payload.response_format = { type: "json_object" };
  if (opts.maxTokens != null) payload.max_tokens = opts.maxTokens;

  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.XAI_API_KEY}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`xAI ${res.status}: ${t.slice(0, 300)}`);
  }

  const data = (await res.json()) as any;
  const content: string = data?.choices?.[0]?.message?.content ?? "";
  if (!content) throw new Error("xAI devolvió respuesta vacía");
  return content;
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
