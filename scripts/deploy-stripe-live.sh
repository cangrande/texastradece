#!/usr/bin/env bash
# Creates LIVE Stripe prices, registers the live webhook endpoint, and pushes secrets to Cloudflare Workers.
# Run on YOUR machine after confirming the TexasTradeCE sub-account (not eurodrivepass) is the active account.
# Not run during the cloud build. Idempotent where Stripe allows it (see the webhook note below).
#
# Usage: scripts/deploy-stripe-live.sh --live [--project NAME] [--site https://texastradece.com]
set -euo pipefail

LIVE=0
PROJECT=""
SITE="https://texastradece.com"
while [ $# -gt 0 ]; do
  case "$1" in
    --live) LIVE=1; shift ;;
    --project) PROJECT="$2"; shift 2 ;;
    --site) SITE="$2"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done
[ "$LIVE" -eq 1 ] || { echo "Refusing to touch live Stripe without --live." >&2; exit 2; }

command -v stripe >/dev/null || { echo "Stripe CLI not found." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq not found." >&2; exit 1; }
command -v npx >/dev/null || { echo "npx not found." >&2; exit 1; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
S=(stripe --live)
[ -n "$PROJECT" ] && S+=(--project-name "$PROJECT")

ACCOUNT_JSON="$("${S[@]}" get /v1/account)"
ACCOUNT_NAME="$(echo "$ACCOUNT_JSON" | jq -r '.settings.dashboard.display_name // .business_profile.name // ""')"
echo "LIVE Stripe account: $ACCOUNT_NAME ($(echo "$ACCOUNT_JSON" | jq -r '.id'))"
if ! echo "$ACCOUNT_NAME" | grep -qi 'texastradece'; then
  echo "This is not the TexasTradeCE sub-account. Bank statements would not show TEXASTRADECE." >&2
  read -r -p "Type YES to continue with this account anyway: " ok
  [ "$ok" = "YES" ] || exit 1
fi

ensure_product() { # sku, name
  local sku="$1" name="$2" id
  id="$("${S[@]}" products search -d "query=metadata['app']:'texastradece' AND metadata['sku']:'$sku' AND active:'true'" | jq -r '.data[0].id // empty')"
  if [ -z "$id" ]; then
    id="$("${S[@]}" products create --name "$name" -d "metadata[app]=texastradece" -d "metadata[sku]=$sku" | jq -r '.id')"
    echo "Created live product $id" >&2
  fi
  echo "$id"
}
ensure_price() { # product, amount
  local id
  id="$("${S[@]}" prices list --product "$1" --active=true -d limit=20 | jq -r --argjson a "$2" '[.data[] | select(.unit_amount==$a and .currency=="usd" and .type=="one_time")][0].id // empty')"
  if [ -z "$id" ]; then
    id="$("${S[@]}" prices create --product "$1" --unit-amount "$2" --currency usd -d "metadata[app]=texastradece" | jq -r '.id')"
    echo "Created live price $id" >&2
  fi
  echo "$id"
}
PRICE_SINGLE="$(ensure_price "$(ensure_product single '4-Hour Texas Electrician CE (2026 NEC)')" 995)"
PRICE_BULK="$(ensure_price "$(ensure_product bulk 'Texas Electrician CE Team Seat (5+ Bulk)')" 795)"
echo "Live prices: single=$PRICE_SINGLE bulk=$PRICE_BULK"

# Webhook endpoint. Stripe only returns the signing secret when an endpoint is CREATED.
URL="$SITE/api/webhooks/stripe"
EXISTING="$("${S[@]}" webhook_endpoints list -d limit=100 | jq -r --arg u "$URL" '[.data[] | select(.url==$u)][0].id // empty')"
LIVE_WHSEC=""
if [ -n "$EXISTING" ]; then
  echo "A live webhook endpoint for $URL already exists ($EXISTING). Its signing secret cannot be re-read."
  echo "If you do not have the secret, delete that endpoint in the Dashboard and re-run this script."
  echo "Skipping webhook creation and leaving STRIPE_WEBHOOK_SECRET on Cloudflare unchanged."
else
  LIVE_WHSEC="$("${S[@]}" webhook_endpoints create --url "$URL" -d "enabled_events[]=checkout.session.completed" | jq -r '.secret')"
  echo "Registered live webhook endpoint for $URL"
fi

# Live secret key. Prefer a restricted key you created in the Dashboard; the CLI's own live key expires.
LIVE_SK="${LIVE_STRIPE_SECRET_KEY:-$("${S[@]}" config --list 2>/dev/null | sed -n "s/^live_mode_api_key *= *'\{0,1\}\([^']*\)'\{0,1\}$/\1/p" | head -n1)}"
[ -n "$LIVE_SK" ] || { echo "No live key found. Export LIVE_STRIPE_SECRET_KEY=rk_live_... (restricted key with Checkout Sessions write) and re-run." >&2; exit 1; }

echo "Pushing secrets to Cloudflare Workers (wrangler login required)..."
printf '%s' "$LIVE_SK" | npx wrangler secret put STRIPE_SECRET_KEY
printf '%s' "$PRICE_SINGLE" | npx wrangler secret put STRIPE_PRICE_SINGLE
printf '%s' "$PRICE_BULK" | npx wrangler secret put STRIPE_PRICE_BULK
[ -n "$LIVE_WHSEC" ] && printf '%s' "$LIVE_WHSEC" | npx wrangler secret put STRIPE_WEBHOOK_SECRET
echo "Done. wrangler.jsonc already defaults PAYMENT_MODE=stripe and EMAIL_MODE=resend for production."
