#!/usr/bin/env bash
# Provisions TEST-mode Stripe products and prices for TexasTradeCE and writes local secrets to .dev.vars.
# Run this on YOUR machine (needs the Stripe CLI and jq). It was not run during the cloud build.
# Idempotent: products are found by metadata.app=texastradece plus metadata.sku, prices by unit_amount.
#
# Usage: scripts/bootstrap-stripe.sh [--project NAME] [--allow-fallback-account]
set -euo pipefail

PROJECT=""
ALLOW_FALLBACK=0
while [ $# -gt 0 ]; do
  case "$1" in
    --project) PROJECT="$2"; shift 2 ;;
    --allow-fallback-account) ALLOW_FALLBACK=1; shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

command -v stripe >/dev/null || { echo "Stripe CLI not found. Install it from https://docs.stripe.com/stripe-cli" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq not found. Install jq first." >&2; exit 1; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VARS="$ROOT/.dev.vars"
[ -f "$VARS" ] || node "$ROOT/scripts/setup-local.mjs"

S=(stripe)
[ -n "$PROJECT" ] && S+=(--project-name "$PROJECT")

# 1. Authenticate once (prints the one-click browser URL) if the CLI is not logged in.
if ! "${S[@]}" get /v1/account >/dev/null 2>&1; then
  echo ">>> ACTION REQUIRED ONCE: open the link printed below and click Allow <<<"
  "${S[@]}" login
fi

# 2. Confirm which Stripe account the CLI is using. Prefer the TexasTradeCE sub-account.
ACCOUNT_JSON="$("${S[@]}" get /v1/account)"
ACCOUNT_ID="$(echo "$ACCOUNT_JSON" | jq -r '.id')"
ACCOUNT_NAME="$(echo "$ACCOUNT_JSON" | jq -r '.settings.dashboard.display_name // .business_profile.name // ""')"
echo "Stripe account: $ACCOUNT_NAME ($ACCOUNT_ID)"
if ! echo "$ACCOUNT_NAME" | grep -qi 'texastradece'; then
  if [ "$ALLOW_FALLBACK" -ne 1 ]; then
    echo "This is not the TexasTradeCE sub-account. Create it in the Stripe Dashboard (so bank statements show TEXASTRADECE)," >&2
    echo "run 'stripe login' for it (use --project NAME), or re-run with --allow-fallback-account to use this account for testing only." >&2
    exit 1
  fi
  echo "WARNING: using fallback account '$ACCOUNT_NAME'. Move to the TexasTradeCE sub-account before going live."
fi

# 3. Products and prices (idempotent lookup by metadata.app='texastradece').
ensure_product() { # sku, name -> echoes product id
  local sku="$1" name="$2" id
  id="$("${S[@]}" products search -d "query=metadata['app']:'texastradece' AND metadata['sku']:'$sku' AND active:'true'" 2>/dev/null | jq -r '.data[0].id // empty')"
  if [ -z "$id" ]; then
    id="$("${S[@]}" products create --name "$name" -d "metadata[app]=texastradece" -d "metadata[sku]=$sku" | jq -r '.id')"
    echo "Created product $id ($name)" >&2
  else
    echo "Found product $id ($name)" >&2
  fi
  echo "$id"
}
ensure_price() { # product_id, unit_amount -> echoes price id
  local product="$1" amount="$2" id
  id="$("${S[@]}" prices list --product "$product" --active=true -d limit=20 | jq -r --argjson a "$amount" '[.data[] | select(.unit_amount==$a and .currency=="usd" and .type=="one_time")][0].id // empty')"
  if [ -z "$id" ]; then
    id="$("${S[@]}" prices create --product "$product" --unit-amount "$amount" --currency usd -d "metadata[app]=texastradece" | jq -r '.id')"
    echo "Created price $id ($amount cents)" >&2
  else
    echo "Found price $id ($amount cents)" >&2
  fi
  echo "$id"
}

P_SINGLE="$(ensure_product single '4-Hour Texas Electrician CE (2026 NEC)')"
P_BULK="$(ensure_product bulk 'Texas Electrician CE Team Seat (5+ Bulk)')"
PRICE_SINGLE="$(ensure_price "$P_SINGLE" 995)"
PRICE_BULK="$(ensure_price "$P_BULK" 795)"

# 4. Local dev webhook secret and the CLI's test-mode key.
WEBHOOK_SECRET="$("${S[@]}" listen --print-secret)"
SECRET_KEY="$("${S[@]}" config --list 2>/dev/null | sed -n "s/^test_mode_api_key *= *'\{0,1\}\([^']*\)'\{0,1\}$/\1/p" | head -n1)"

set_var() { # name value : replace or append in .dev.vars
  local k="$1" v="$2"
  if grep -q "^$k=" "$VARS"; then
    local tmp; tmp="$(mktemp)"
    awk -v k="$k" -v v="$v" 'BEGIN{FS=OFS="="} $1==k{print k "=" v; next} {print}' "$VARS" > "$tmp" && cat "$tmp" > "$VARS" && rm -f "$tmp"
  else
    echo "$k=$v" >> "$VARS"
  fi
}
set_var STRIPE_PRICE_SINGLE "$PRICE_SINGLE"
set_var STRIPE_PRICE_BULK "$PRICE_BULK"
set_var STRIPE_WEBHOOK_SECRET "$WEBHOOK_SECRET"
[ -n "$SECRET_KEY" ] && set_var STRIPE_SECRET_KEY "$SECRET_KEY" || echo "Could not read the test-mode key from 'stripe config --list'. Paste a test secret key (sk_test_... or a restricted key) into .dev.vars as STRIPE_SECRET_KEY."

cat <<MSG

Done. .dev.vars now has STRIPE_PRICE_SINGLE, STRIPE_PRICE_BULK, STRIPE_WEBHOOK_SECRET and STRIPE_SECRET_KEY.
To use real (test-mode) Stripe locally:
  1. Set PAYMENT_MODE=stripe and SITE_URL=http://localhost:8787 in .dev.vars
  2. In another terminal: stripe listen --forward-to localhost:8787/api/webhooks/stripe
  3. npm run preview
MSG
