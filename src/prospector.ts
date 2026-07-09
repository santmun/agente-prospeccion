import type { Env } from "./env";
import { runProspect } from "./prospect";

interface Job {
  chatId: number;
  text: string;
}

/**
 * Prospector — Durable Object anclado en US-East (locationHint "enam") que corre
 * el pipeline pesado (scrape + Grok) en background.
 *
 * Por qué existe: el webhook de Telegram debe contestar "ok" al instante, pero el
 * pipeline tarda ~50s+. Hacerlo en `ctx.waitUntil` NO sirve: Cloudflare cancela
 * esas tareas poco después de responder. En cambio, el DO agenda una `alarm()`,
 * que corre como una invocación propia con lifetime completo. Además, al vivir en
 * US, la llamada a grok-4.5 egresa desde una región permitida.
 */
export class Prospector {
  state: DurableObjectState;
  env: Env;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/enqueue" && request.method === "POST") {
      const job = (await request.json()) as Job;
      const queue = (await this.state.storage.get<Job[]>("queue")) ?? [];
      queue.push(job);
      await this.state.storage.put("queue", queue);
      // Agenda el procesamiento si no hay una alarma ya pendiente.
      const pending = await this.state.storage.getAlarm();
      if (pending == null) await this.state.storage.setAlarm(Date.now() + 50);
      return new Response("queued");
    }

    return new Response("not found", { status: 404 });
  }

  /** Procesa un job por invocación; si quedan más, reagenda otra invocación fresca. */
  async alarm(): Promise<void> {
    const queue = (await this.state.storage.get<Job[]>("queue")) ?? [];
    const job = queue.shift();
    if (!job) return;
    await this.state.storage.put("queue", queue);

    try {
      await runProspect(this.env, job.chatId, job.text);
    } catch (e) {
      console.log("Prospector.alarm error", String(e));
    }

    const rest = (await this.state.storage.get<Job[]>("queue")) ?? [];
    if (rest.length) await this.state.storage.setAlarm(Date.now() + 50);
  }
}
