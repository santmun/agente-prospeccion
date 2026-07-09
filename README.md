<div align="center">

<img src="assets/cover.png" alt="Agente de Prospección" width="840">

<br><br>

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Telegram Bot](https://img.shields.io/badge/Telegram-Bot-26A5E4?style=flat-square&logo=telegram&logoColor=white)
![Grok 4.5](https://img.shields.io/badge/xAI-Grok%204.5-111111?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
[![Instalar con Claude Code](https://img.shields.io/badge/⚡%20Instalar%20con-Claude%20Code-D97757?style=flat-square)](#-instalar-con-claude-code-en-1-mensaje)

</div>

# Agente de Prospección (Telegram + Cloudflare)

Bot de Telegram que vive en Cloudflare. Le mandas lenguaje natural
(**`busca 50 dentistas en Madrid`**) y:

1. **Grok** interpreta el texto → extrae **cantidad + nicho + ciudad** y arma la query limpia.
2. Scrapea negocios de **Google Maps** (Apify · `compass/crawler-google-places`).
3. Los califica con **Grok 4.5** (xAI): score de fit 0-100, señales y un **mensaje de outreach** listo.
4. Te devuelve todo por **Telegram**, ordenado por fit.

## 🚀 Instalar con Claude Code (en 1 mensaje)

¿Tienes [Claude Code](https://claude.com/claude-code)? Dile:

> **instala este agente desde `https://github.com/santmun/agente-prospeccion`**

Claude Code clona el repo, te pide tus 3 llaves (Telegram, Apify, xAI), lo publica en **TU**
Cloudflare y conecta el webhook de Telegram — guiado paso a paso, aunque no programes.
Sigue el skill [`.claude/skills/instalar-prospector/SKILL.md`](.claude/skills/instalar-prospector/SKILL.md).

¿Prefieres a mano? Ve a [Setup](#setup) más abajo.

```
Telegram ─"busca 50 dentistas en Madrid"─▶ Worker (webhook)
   ▲                                        │ encola el job → responde "ok" al instante
   │                                        ▼
   │                             Durable Object "Prospector" (US-East, alarm)
   │                                        │ 1. Grok → {count:50, nicho, ciudad, searchString}
   │                                        │ 2. Apify → Google Maps (N negocios)
   └──── resultados calificados ◀───────────┤ 3. Grok 4.5 → score + señales + outreach
                                            └ 4. Telegram sendMessage
```

**Por qué el Durable Object** (`Prospector`, anclado en US-East vía `locationHint: "enam"`):
1. **Background real**: el pipeline tarda ~50s+. Correrlo en `ctx.waitUntil` NO sirve —
   Cloudflare cancela esas tareas al poco de responderle a Telegram. El webhook solo
   *encola* y el DO corre el pipeline en `alarm()`, que tiene lifetime completo.
2. **Región**: grok-4.5 está bloqueado por región desde los colos UE donde cae el webhook.
   Como el DO vive en US, la llamada a xAI egresa desde una región permitida.

## Stack
Cloudflare Workers · Durable Objects (alarms) · TypeScript · Telegram Bot API · Apify · xAI (Grok 4.5). Sin dependencias en runtime (todo por `fetch`).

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

## Notas / límites (v1)
- `MAX_RESULTS` (en `wrangler.jsonc`) limita negocios por búsqueda (default 8) para que el
  scrape de Apify termine rápido dentro del Worker. Súbelo con cuidado.
- El scrape corre en background (`ctx.waitUntil`) tras responder 200 a Telegram. Con nichos
  muy grandes podría acercarse a los límites de duración del Worker; si pasa, baja `MAX_RESULTS`.

## Estructura
```
src/
├── index.ts      # Worker: webhook de Telegram (encola) + endpoint /prospect de prueba
├── prospector.ts # Durable Object (US-East): corre el pipeline en background vía alarm()
├── telegram.ts   # sendMessage, autorización
├── parse.ts      # IA extrae cantidad + nicho + ciudad del texto natural (+ fallback regex)
├── apify.ts      # scrape de Google Maps
├── grok.ts       # calificación + outreach con Grok 4.5
├── xai.ts        # helper que llama a xAI (corre dentro del DO US)
├── prospect.ts   # orquestación del pipeline + formato
└── env.ts        # tipos y helpers
```
