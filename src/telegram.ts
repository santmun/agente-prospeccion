import type { Env } from "./env";

export interface TgUpdate {
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { id: number; first_name?: string; username?: string };
    text?: string;
  };
}

/** Envía un mensaje de Telegram (HTML). No lanza: devuelve true/false. */
export async function sendMessage(env: Env, chatId: number, text: string): Promise<boolean> {
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  // Telegram corta en 4096 chars — recortamos por seguridad.
  const body = {
    chat_id: chatId,
    text: text.length > 4096 ? text.slice(0, 4090) + "…" : text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) console.log("telegram sendMessage no-ok", res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.log("telegram sendMessage error", String(e));
    return false;
  }
}

/** ¿El chat está autorizado a usar el bot? Lista vacía = todos (no recomendado). */
export function isAllowed(env: Env, chatId: number): boolean {
  const raw = (env.ALLOWED_CHAT_IDS ?? "").trim();
  if (!raw) return true;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(String(chatId));
}
