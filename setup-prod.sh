#!/usr/bin/env bash
# Despliega el Worker, carga los secretos en producción (desde .dev.vars)
# y conecta el webhook de Telegram. Córrelo una sola vez.
set -euo pipefail
cd "$(dirname "$0")"

get() { grep -E "^$1=" .dev.vars | head -1 | cut -d= -f2- ; }

echo "▶ 1/3  Desplegando Worker…"
DEPLOY_OUT=$(npx wrangler deploy 2>&1)
echo "$DEPLOY_OUT"
URL=$(echo "$DEPLOY_OUT" | grep -oE 'https://[a-zA-Z0-9._-]+\.workers\.dev' | head -1)
if [ -z "${URL:-}" ]; then
  echo "⚠ No detecté la URL del Worker en el output. Revísalo arriba y pásamela."
  exit 1
fi
echo "✔ Worker en: $URL"

echo "▶ 2/3  Cargando secretos en producción…"
for K in TELEGRAM_BOT_TOKEN APIFY_TOKEN XAI_API_KEY ALLOWED_CHAT_IDS; do
  V=$(get "$K" || true)
  if [ -n "${V:-}" ]; then
    printf '%s' "$V" | npx wrangler secret put "$K" >/dev/null
    echo "  ✔ $K"
  else
    echo "  ⏭ $K vacío (lo salto)"
  fi
done

echo "▶ 3/3  Conectando webhook de Telegram…"
TOKEN=$(get TELEGRAM_BOT_TOKEN)
curl -s "https://api.telegram.org/bot${TOKEN}/setWebhook?url=${URL}/telegram/webhook" | python3 -m json.tool
echo "— Estado del webhook —"
curl -s "https://api.telegram.org/bot${TOKEN}/getWebhookInfo" | python3 -m json.tool

BOT_USER=$(curl -s "https://api.telegram.org/bot${TOKEN}/getMe" \
  | python3 -c "import sys,json; print(json.load(sys.stdin).get('result',{}).get('username',''))" 2>/dev/null)

echo ""
echo "✅ Listo. Escríbele a @${BOT_USER:-tu_bot} en Telegram:  busca 10 dentistas en Monterrey"
echo "   (manda /id para ver tu chat_id y blindarlo con ALLOWED_CHAT_IDS)"
