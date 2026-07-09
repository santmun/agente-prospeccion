import { getAgentByName } from "agents";
import type { Env } from "./env";

export { ProspectorAgent } from "./agent";

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    // Enruta al Agent (Durable Object) anclado en US-East:
    //  - background con lifetime completo vía this.schedule()
    //  - egress US para que grok-4.5 no choque con el bloqueo por región (UE)
    const agent = await getAgentByName(env.ProspectorAgent, "default", { locationHint: "enam" });
    return agent.fetch(req);
  },
} satisfies ExportedHandler<Env>;
