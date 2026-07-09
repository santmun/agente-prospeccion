---
name: instalar-prospector
description: >-
  Instala y despliega el "Agente de Prospección" — un bot de Telegram en Cloudflare
  que busca negocios en Google Maps y los califica con Grok 4.5 (score de fit +
  mensaje de outreach). Úsalo cuando alguien diga "instala este agente", "install
  this agent", "despliega el prospector", "deploy this bot" o similar apuntando a
  este repositorio. Guía a cualquier persona —aunque no programe— a conseguir sus
  llaves, publicar en SU Cloudflare y conectar Telegram, paso a paso.
---

# Instalar el Agente de Prospección

Despliega, en la cuenta de Cloudflare del usuario, un bot de Telegram que:

1. Recibe `busca 20 dentistas en Madrid` en lenguaje natural.
2. Extrae **cantidad + nicho + ciudad** con IA (Grok).
3. Scrapea **Google Maps** (Apify).
4. Califica cada negocio con **Grok 4.5**: score de fit 0-100, señales y un **mensaje de outreach** listo.
5. Devuelve los leads por **Telegram**, ordenados por fit.

Arquitectura: Cloudflare Worker (webhook) → Durable Object anclado en US-East que corre
el pipeline en `alarm()`. El DO resuelve dos cosas: trabajo en background con lifetime
completo, y egress desde US (grok-4.5 suele estar bloqueado por región en la UE).

---

## Cómo hablarle al usuario

- Asume que **NO sabe programar**. Traduce cada término técnico con una analogía.
- Español neutro LATAM, directo y cálido. **Una pregunta a la vez**, espera respuesta.
- **NUNCA imprimas las llaves (tokens) en el chat** después de recibirlas. Guárdalas en `.dev.vars`.
- **Confirma antes de desplegar** (publica algo en internet). Celebra cada paso.
- Si algo falla, reasegura ("le pasa a todos") y revisa el paso anterior. No dejes un error sin resolver.

---

## Fase 0 — Requisitos

En la terminal:

- `node --version` → debe ser ≥ 20
- `git --version` → debe estar

Si falta Node, guía a instalarlo desde https://nodejs.org (versión LTS) antes de seguir.
`wrangler` (la herramienta de Cloudflare) se usa vía `npx`, no hay que instalarla aparte.

## Fase 1 — Traer el proyecto

Si aún NO estás dentro del repo (no existe `wrangler.jsonc` en la carpeta actual):

```bash
git clone <URL_DEL_REPO> agente-prospeccion
cd agente-prospeccion
```

Instala las dependencias (las "piezas" que el agente necesita):

```bash
npm install     # o `pnpm install` si el usuario usa pnpm (hay pnpm-lock.yaml)
```

## Fase 2 — Conseguir las 3 llaves

Crea el archivo de secretos local a partir de la plantilla:

```bash
cp .dev.vars.example .dev.vars
```

Guía al usuario **UNA llave a la vez**. Cuando te dé cada valor, di "déjame guardarla",
escríbela en `.dev.vars` con la herramienta de edición (NO la repitas en el chat) y confirma.

1. **Telegram — token del bot**
   - En Telegram, habla con **@BotFather** → `/newbot` → sigue los pasos (nombre + usuario que termine en `bot`).
   - Copia el token (formato `123456789:AA...`).
   - Va en `.dev.vars` → `TELEGRAM_BOT_TOKEN=`

2. **Apify — token de API** (para buscar en Google Maps)
   - Crea cuenta en https://apify.com (gratis, trae crédito inicial).
   - **Settings → Integrations → Personal API tokens** → copia el token (`apify_api_...`).
   - Va en `.dev.vars` → `APIFY_TOKEN=`

3. **xAI (Grok) — API key**
   - Crea cuenta en https://console.x.ai y carga algo de saldo.
   - Genera una **API key** (`xai-...`).
   - Va en `.dev.vars` → `XAI_API_KEY=`

Deja `ALLOWED_CHAT_IDS=` **vacío** por ahora (se blinda en la Fase 5).

## Fase 3 — Publicar en Cloudflare

1. El usuario inicia sesión en Cloudflare. Es **interactivo** (abre el navegador), así que
   pídele que lo corra ÉL. En Claude Code puede escribir en el prompt:

   ```
   ! npx wrangler login
   ```

2. Cuando confirme que quedó logueado, **confirma con él** que vas a publicar y corre:

   ```bash
   bash setup-prod.sh
   ```

   El script: (a) publica el Worker, (b) sube las 3 llaves como secretos en producción,
   (c) conecta el webhook de Telegram, y (d) te imprime el **@usuario del bot**.

## Fase 4 — Probar

Dile al usuario que le escriba a su bot (el `@usuario` que imprimió el script):

```
busca 10 dentistas en Monterrey
```

Debe ver, en orden: `⏳ Recibí…` → `🔍 Buscando…` → `📍 Encontré N negocios` →
un mensaje por lead (nombre, score, señales, outreach) → `✅ Listo`. Tarda ~1-2 min.

## Fase 5 — Blindar el bot (recomendado)

Abierto, cualquiera que lo encuentre gasta los créditos del usuario. Para cerrarlo:

1. En el bot, manda `/id` → devuelve tu `chat_id`.
2. Guárdalo como secreto (varios se separan con coma):

   ```bash
   printf '<CHAT_ID>' | npx wrangler secret put ALLOWED_CHAT_IDS
   ```

Ya solo ese chat puede usar el bot.

---

## Troubleshooting

- **`xAI 403 ... not available in your region`**: el agente ya rutea xAI por un Durable
  Object en US, así que esto casi nunca pasa. Si aún sale, verifica que tu cuenta de xAI
  tenga acceso a `grok-4.5`; si no, cambia `XAI_MODEL` en `wrangler.jsonc` a un modelo
  disponible (ej. `grok-4`) y redepliega con `npx wrangler deploy`.
- **No llegan mensajes a Telegram**: revisa el webhook con
  `curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"`. Debe apuntar a
  `https://<tu-worker>.workers.dev/telegram/webhook`. Re-corre `bash setup-prod.sh` si hace falta.
- **Cantidad**: el tope es 30 negocios por búsqueda (límite de tiempo del Worker/DO).
- **Costos**: Apify y xAI cobran por uso; Cloudflare Workers + Durable Objects tienen plan
  gratis suficiente para uso personal.

## Reglas duras

1. **Nunca** imprimas los tokens en el chat ni los subas a git (`.dev.vars` ya está en `.gitignore`).
2. **Confirma** antes de `bash setup-prod.sh`.
3. El `npx wrangler login` lo corre **el usuario** (es interactivo).
4. Habla siempre en lenguaje simple. Celebra cada avance.
