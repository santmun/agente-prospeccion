export interface Env {
  // Secretos (en .dev.vars local / wrangler secret en prod)
  TELEGRAM_BOT_TOKEN: string;
  APIFY_TOKEN: string;
  XAI_API_KEY: string;
  ALLOWED_CHAT_IDS: string; // ids de chat permitidos, separados por coma. Vacío = todos (no recomendado)

  // Vars (en wrangler.jsonc)
  XAI_MODEL: string; // ej. "grok-4.5"
  MAX_RESULTS: string; // ej. "8"

  // Durable Object anclado en US que corre el pipeline en background (ver prospector.ts).
  // Doble propósito: (1) lifetime completo vía alarm() y (2) egress US para grok-4.5.
  PROSPECTOR: DurableObjectNamespace;
}

/** Escapa texto para insertarlo en mensajes HTML de Telegram. */
export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Parsea un entero de una var con default y límites. */
export function clampInt(raw: string | undefined, def: number, min: number, max: number): number {
  const n = parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}
