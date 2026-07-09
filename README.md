<div align="center">

<img src="assets/cover.png" alt="Agente de Prospección" width="840">

<br><br>

![Cloudflare Agents](https://img.shields.io/badge/Cloudflare-Agents%20SDK-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Telegram Bot](https://img.shields.io/badge/Telegram-Bot-26A5E4?style=flat-square&logo=telegram&logoColor=white)
![Grok 4.5](https://img.shields.io/badge/xAI-Grok%204.5-111111?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
[![Instalar con Claude Code](https://img.shields.io/badge/⚡%20Instalar%20con-Claude%20Code-D97757?style=flat-square)](#-instalar-con-claude-code-en-1-mensaje)

</div>

# Agente de Prospección (Telegram + Cloudflare)

Bot de Telegram construido con el **SDK de Cloudflare Agents**. Le mandas lenguaje natural
(**`busca 50 dentistas en Madrid`**) y:

1. Un **Agent** (clase `Agent`, Durable Object stateful) recibe tu mensaje.
2. **Grok 4.5** decide llamar la **tool** `search_google_maps` con el nicho/ciudad/cantidad que extrae del texto.
3. La tool scrapea **Google Maps** (Apify · `compass/crawler-google-places`) y le devuelve los negocios reales a Grok.
4. Grok califica cada uno (score de fit 0-100, señales, mensaje de outreach) y te lo manda por **Telegram**, ordenado por fit.

## 🚀 Instalar con Claude Code (en 1 mensaje)

¿Tienes [Claude Code](https://claude.com/claude-code)? Dile:

> **instala este agente desde `https://github.com/santmun/agente-prospeccion`**

Claude Code clona el repo, te pide tus 3 llaves (Telegram, Apify, xAI), lo publica en **TU**
Cloudflare y conecta el webhook de Telegram — guiado paso a paso, aunque no programes.
Sigue el skill [`.claude/skills/instalar-prospector/SKILL.md`](.claude/skills/instalar-prospector/SKILL.md).

¿Prefieres a mano? Ve a [Setup](#setup) más abajo.

```
Telegram ─"busca 50 dentistas…"─▶ Worker → getAgentByName(…, {locationHint:"enam"})
   ▲                               │ responde "ok" + this.schedule(0,"runProspect")
   │                               ▼
   │        ProspectorAgent   (Cloudflare Agents SDK · Durable Object · US-East)
   │                               │ Grok 4.5 con tools:
   │                               │   └▶ tool search_google_maps → Apify → negocios reales
   └──── leads calificados ◀───────┤ Grok califica cada negocio (score + señales + outreach)
                                   └ Telegram sendMessage  (+ estado persistente en el DO)
```

**Por qué Cloudflare Agents** (clase `Agent` = Durable Object stateful, anclado en US-East vía `locationHint: "enam"`):
1. **Background nativo**: el pipeline tarda ~50s+. `ctx.waitUntil` no sirve (Cloudflare lo cancela al
   responderle a Telegram). El Agent usa **`this.schedule(0, "runProspect", …)`** — corre como tarea
   programada con lifetime completo.
2. **Tools de verdad**: Grok orquesta la tool `search_google_maps` (decide nicho/ciudad/cantidad y cuándo
   llamarla), en vez de un flujo rígido codeado a mano.
3. **Estado persistente**: cada corrida queda en el SQLite del DO — míralo en `GET /state`.
4. **Región**: al vivir el Agent en US, grok-4.5 egresa desde una región permitida (en la UE está bloqueado).

## Stack
Cloudflare **Agents SDK** (`agents`) · Durable Objects · TypeScript · Telegram Bot API · Apify · xAI (Grok 4.5, tool-calling).

---

## Setup

### 1. Instalar dependencias
```bash
pnpm install
```

### 2. Crear el bot de Telegram
1. En Telegram, habla con **@BotFather** → `/newbot` → sigue los pasos.
2. Copia el **token** que te da (formato `123456789:AAud…`).
3. Pégalo en `.dev.vars` en `TELEGRAM_BOT_TOKEN=`.

### 3. Probar en local
`wrangler dev` **no** recibe webhooks de Telegram (es localhost). Para probar el pipeline
completo usa el endpoint de prueba (necesita el token de Telegram ya puesto):

```bash
pnpm dev
# en otra terminal (pon tu chat_id real — mándale /id al bot cuando esté en prod, o usa el tuyo):
curl -X POST http://localhost:8787/prospect \
  -H "content-type: application/json" \
  -d '{"chat_id": TU_CHAT_ID, "nicho": "dentistas", "ciudad": "Monterrey"}'
```

### 4. Publicar en Cloudflare
```bash
npx wrangler login          # autoriza en el navegador
npx wrangler deploy         # publica → agente-prospeccion.<subdominio>.workers.dev
```

Carga los secretos en producción (uno por uno, te pide pegar el valor):
```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put APIFY_TOKEN
npx wrangler secret put XAI_API_KEY
npx wrangler secret put ALLOWED_CHAT_IDS   # opcional pero recomendado (tu chat_id)
```

### 5. Conectar el webhook de Telegram
Apunta Telegram al Worker (una sola vez):
```bash
curl "https://api.telegram.org/bot<TU_TOKEN>/setWebhook?url=https://agente-prospeccion.<subdominio>.workers.dev/telegram/webhook"
```
Verifica: `https://api.telegram.org/bot<TU_TOKEN>/getWebhookInfo`

### 6. Usar
En el chat del bot:
- `/id` → te da tu `chat_id` (pégalo en `ALLOWED_CHAT_IDS` para blindar el bot).
- `dentistas en Monterrey` → prospecta.

---

## Seguridad
- **Blinda el bot**: pon tu `chat_id` en `ALLOWED_CHAT_IDS`. Si lo dejas vacío, cualquiera que
  encuentre el bot gasta tus créditos de Apify y xAI.
- `.dev.vars` está en `.gitignore` — nunca subas tus llaves.

## Notas / límites
- `MAX_RESULTS` (en `wrangler.jsonc`) es el default de negocios por búsqueda cuando no das un número
  en el mensaje. La tool acota a máximo **30** por corrida (tiempo de scrape + calificación).
- El pipeline corre en background con **`this.schedule()`** del Agent (tarea programada del Durable
  Object, lifetime completo), no en `ctx.waitUntil`. El webhook solo agenda y responde al instante.
- Estado de las corridas: `GET https://<tu-worker>.workers.dev/state`.

## Estructura
```
src/
├── index.ts      # Worker raíz: enruta al Agent con getAgentByName (locationHint "enam")
├── agent.ts      # ProspectorAgent: clase Agent (DO stateful) — onRequest, schedule, estado
├── grok.ts       # loop de tool-calling con Grok 4.5 (orquesta la tool + califica)
├── tools/
│   └── index.ts  # tool search_google_maps (esquema + ejecución vía Apify)
├── apify.ts      # scrape de Google Maps (implementación de la tool)
├── xai.ts        # llamada cruda a xAI (chat completions, corre dentro del Agent US)
├── telegram.ts   # sendMessage, autorización
└── env.ts        # tipos y helpers
```
