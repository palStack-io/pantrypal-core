#!/usr/bin/env bash
# Smoke test for the pantryPal API: health, auth, API keys, inventory, shopping list, stats,
# notifications, profile, API-key auth and logout, against a running stack.
# Usage: ./scripts/smoke_test.sh [BASE_URL]
# Defaults to http://localhost:8888 (nginx port from docker-compose).
# Requires: curl. jq is used when available for nicer output.
set -uo pipefail   # no -e: a failed request is counted as a FAIL, and the summary always prints

BASE_URL="${1:-http://localhost:8888}"
BODY_FILE="$(mktemp)"
trap 'rm -f "$BODY_FILE"' EXIT
PASS=0
FAIL=0
ERRORS=()

# ── helpers ──────────────────────────────────────────────────────────────────
green='\033[0;32m'; red='\033[0;31m'; yellow='\033[0;33m'; reset='\033[0m'

pass() { echo -e "${green}PASS${reset}  $1"; PASS=$((PASS+1)); }
fail() { echo -e "${red}FAIL${reset}  $1"; FAIL=$((FAIL+1)); ERRORS+=("$1"); }
info() { echo -e "${yellow}────${reset}  $1"; }

json() {
  # json BODY .key.path -> the value, or nothing (never fails)
  if command -v jq &>/dev/null; then echo "$1" | jq -r "$2 // empty" 2>/dev/null || true; else
    echo "$1" | python3 -c '
import json, sys
try:
    v = json.load(sys.stdin)
    for k in sys.argv[1].lstrip(".").split("."):
        v = v.get(k) if isinstance(v, dict) else None
    print("" if v is None else v)
except Exception:
    pass' "$2" 2>/dev/null || true
  fi
}

http() {
  # http METHOD URL [body] → sets RESP and STATUS
  local method="$1" url="$2" body="${3:-}"
  local args=(-s -o "$BODY_FILE" -w '%{http_code}' -X "$method" "$url"
    -H 'Content-Type: application/json')
  [[ -n "$body" ]] && args+=(-d "$body")
  [[ -n "${AUTH_HEADER:-}" ]] && args+=(-H "Authorization: Bearer $AUTH_HEADER")
  [[ -n "${API_KEY_HEADER:-}" ]] && args+=(-H "X-API-Key: $API_KEY_HEADER")
  : > "$BODY_FILE"
  STATUS=$(curl "${args[@]}") || STATUS="000"   # 000: the request did not complete
  RESP=$(cat "$BODY_FILE")
}

check() {
  # check LABEL expected_status [jq_key expected_value]
  local label="$1" expected="$2"
  if [[ "$STATUS" == "$expected" ]]; then
    if [[ $# -ge 4 ]]; then
      local val; val=$(json "$RESP" "$3")
      if [[ "$val" == "$4" ]]; then pass "$label"; else
        fail "$label (body key '$3' = '$val', expected '$4')"; fi
    else pass "$label"; fi
  else fail "$label (HTTP $STATUS, expected $expected)"; fi
}

# ── test data ─────────────────────────────────────────────────────────────────
TS=$(date +%s)
TEST_USER="smoketest_${TS}"
TEST_PASS="Smoke!Test1"
TEST_EMAIL="smoketest-${TS}@example.com"   # example.com: never a real mailbox
AUTH_HEADER=""
API_KEY_HEADER=""
ITEM_ID=""
SHOP_ID=""

info "Base URL: $BASE_URL"
echo ""

# ── 1. health / status ───────────────────────────────────────────────────────
info "1. Health & Status"
http GET "$BASE_URL/health"
check "GET /health → 200" 200

http GET "$BASE_URL/api/auth/status"
check "GET /api/auth/status → 200" 200

http GET "$BASE_URL/"
check "GET / (root redirect) → 200" 200

# ── 2. auth flow ─────────────────────────────────────────────────────────────
info "2. Auth"

ADMIN_USER="${SMOKE_ADMIN_USER:-admin}"
ADMIN_PASS="${SMOKE_ADMIN_PASS:-}"
USING_ADMIN_ACCOUNT=0

# Try self-registration; fall back to admin login if registration is closed
http POST "$BASE_URL/api/auth/register" \
  "{\"username\":\"$TEST_USER\",\"password\":\"$TEST_PASS\",\"email\":\"$TEST_EMAIL\"}"
REG_STATUS="$STATUS"

if echo "$REG_STATUS" | grep -qE '^20[01]$'; then
  pass "POST /api/auth/register → $REG_STATUS"
  LOGIN_USER="$TEST_USER"; LOGIN_PASS="$TEST_PASS"
elif [[ -n "$ADMIN_PASS" ]]; then
  pass "POST /api/auth/register → $REG_STATUS (registration closed; using admin credentials)"
  USING_ADMIN_ACCOUNT=1
  LOGIN_USER="$ADMIN_USER"; LOGIN_PASS="$ADMIN_PASS"
  TEST_USER="$ADMIN_USER"  # update so cleanup skips deleting admin
else
  fail "POST /api/auth/register → $REG_STATUS (and no admin fallback)"
  LOGIN_USER="$TEST_USER"; LOGIN_PASS="$TEST_PASS"
fi

http POST "$BASE_URL/api/auth/login" \
  "{\"username\":\"$LOGIN_USER\",\"password\":\"$LOGIN_PASS\"}"
if [[ "$STATUS" == "200" ]]; then
  SESSION_TOKEN=$(json "$RESP" ".session_token")
  AUTH_HEADER="$SESSION_TOKEN"
  pass "POST /api/auth/login → 200 (token obtained)"
else
  fail "POST /api/auth/login → $STATUS (expected 200)"
fi

http GET "$BASE_URL/api/auth/me"
check "GET /api/auth/me → 200" 200

# ── 3. API key management ────────────────────────────────────────────────────
info "3. API Keys"

http POST "$BASE_URL/api/auth/keys" \
  "{\"name\":\"smoke-test-key\",\"is_read_only\":false}"
if [[ "$STATUS" == "200" ]]; then
  API_KEY=$(json "$RESP" ".api_key")
  KEY_ID=$(json "$RESP" ".key_info.id")
  pass "POST /api/auth/keys → 200"
else
  fail "POST /api/auth/keys → $STATUS"
  API_KEY=""
  KEY_ID=""
fi

http GET "$BASE_URL/api/auth/keys"
check "GET /api/auth/keys → 200" 200

# ── 4. inventory ─────────────────────────────────────────────────────────────
info "4. Inventory"

http POST "$BASE_URL/api/items/manual" \
  "{\"name\":\"Smoke Test Item\",\"location\":\"Pantry\",\"quantity\":3,\"category\":\"Test\"}"
if [[ "$STATUS" == "200" ]]; then
  ITEM_ID=$(json "$RESP" ".id")
  pass "POST /api/items/manual → 200 (id=$ITEM_ID)"
else
  fail "POST /api/items/manual → $STATUS"
fi

http GET "$BASE_URL/api/items"
check "GET /api/items → 200" 200

http GET "$BASE_URL/api/items?limit=10&offset=0"
check "GET /api/items with pagination → 200" 200

if [[ -n "$ITEM_ID" ]]; then
  http GET "$BASE_URL/api/items/$ITEM_ID"
  check "GET /api/items/:id → 200" 200

  http PUT "$BASE_URL/api/items/$ITEM_ID" \
    "{\"quantity\":5}"
  check "PUT /api/items/:id → 200" 200
fi

http GET "$BASE_URL/api/locations"
check "GET /api/locations → 200" 200

http GET "$BASE_URL/api/categories"
check "GET /api/categories → 200" 200

http GET "$BASE_URL/api/stats/expiring"
check "GET /api/stats/expiring → 200" 200

http GET "$BASE_URL/api/export/csv"
check "GET /api/export/csv → 200" 200

# ── 5. shopping list ─────────────────────────────────────────────────────────
info "5. Shopping List"

http POST "$BASE_URL/api/shopping-list" \
  "{\"name\":\"Smoke Test Groceries\",\"quantity\":2,\"unit\":\"pcs\"}"
if [[ "$STATUS" == "200" ]]; then
  SHOP_ID=$(json "$RESP" ".id")
  pass "POST /api/shopping-list → 200 (id=$SHOP_ID)"
else
  fail "POST /api/shopping-list → $STATUS"
fi

http GET "$BASE_URL/api/shopping-list"
check "GET /api/shopping-list → 200" 200

if [[ -n "$SHOP_ID" ]]; then
  http PUT "$BASE_URL/api/shopping-list/$SHOP_ID" \
    "{\"checked\":true}"
  check "PUT /api/shopping-list/:id → 200" 200

  http DELETE "$BASE_URL/api/shopping-list/$SHOP_ID"
  check "DELETE /api/shopping-list/:id → 200" 200
fi

http POST "$BASE_URL/api/shopping-list/suggest-low-stock"
# May return empty list or 200 depending on data
if [[ "$STATUS" == "200" ]]; then pass "POST /api/shopping-list/suggest-low-stock → 200"
else fail "POST /api/shopping-list/suggest-low-stock → $STATUS"; fi

# ── 6. notifications ─────────────────────────────────────────────────────────
info "6. Notifications"

http GET "$BASE_URL/api/notifications/preferences"
check "GET /api/notifications/preferences → 200" 200

# ── 7. user profile ──────────────────────────────────────────────────────────
info "7. User Profile"

http GET "$BASE_URL/api/users/me"
check "GET /api/users/me → 200" 200

ORIGINAL_FULL_NAME=$(json "$RESP" ".full_name")
http PATCH "$BASE_URL/api/users/me" \
  "{\"full_name\":\"Smoke Tester\"}"
check "PATCH /api/users/me → 200" 200

http GET "$BASE_URL/api/users/me"
check "GET /api/users/me shows the new name" 200 ".full_name" "Smoke Tester"

# ── 8. read-only API key check ───────────────────────────────────────────────
info "8. API Key auth"

if [[ -n "$API_KEY" ]]; then
  SAVED_AUTH="$AUTH_HEADER"
  AUTH_HEADER=""
  API_KEY_HEADER="$API_KEY"

  http GET "$BASE_URL/api/items"
  check "GET /api/items via API key → 200" 200

  http POST "$BASE_URL/api/items/manual" \
    "{\"name\":\"Key Test\",\"location\":\"Pantry\",\"quantity\":1}"
  check "POST /api/items/manual via write API key → 200" 200
  if [[ "$STATUS" == "200" ]]; then
    EXTRA_ITEM_ID=$(json "$RESP" ".id")
  fi

  AUTH_HEADER="$SAVED_AUTH"
  API_KEY_HEADER=""
fi

# ── 8b. dates and a typed list ──────────────────────────────────────────────
info "8b. Dates and a typed list"

http POST "$BASE_URL/api/items/manual" \
  "{\"name\":\"Smoke Ketchup\",\"location\":\"Pantry\",\"category\":\"Condiments\",\"quantity\":1,\"expiry_date\":\"$(date -d '+300 days' +%F 2>/dev/null || date -v+300d +%F)\"}"
DATE_ITEM_ID=$(json "$RESP" ".id")
if [[ -n "$DATE_ITEM_ID" ]]; then
  http POST "$BASE_URL/api/items/$DATE_ITEM_ID/opened"
  check "POST /api/items/:id/opened → 200" 200
  http POST "$BASE_URL/api/items/$DATE_ITEM_ID/undo-date"
  check "POST /api/items/:id/undo-date → 200" 200
  http DELETE "$BASE_URL/api/items/$DATE_ITEM_ID"
fi
http POST "$BASE_URL/api/items/manual" \
  "{\"name\":\"Smoke chicken thighs\",\"location\":\"Refrigerator\",\"category\":\"Meat & Seafood\",\"quantity\":1,\"expiry_date\":\"$(date -d '+2 days' +%F 2>/dev/null || date -v+2d +%F)\"}"
FROZEN_ID=$(json "$RESP" ".id")
if [[ -n "$FROZEN_ID" ]]; then
  http POST "$BASE_URL/api/items/$FROZEN_ID/frozen"
  check "POST /api/items/:id/frozen → 200" 200
  http DELETE "$BASE_URL/api/items/$FROZEN_ID"
fi

http POST "$BASE_URL/api/inventory/scan-receipt/confirm" \
  "{\"items\":[{\"name\":\"Smoke list A\",\"action\":\"add\"},{\"name\":\"Smoke list B\",\"action\":\"add\"},{\"name\":\"Smoke list C\",\"action\":\"add\"}]}"
check "POST /api/inventory/scan-receipt/confirm (typed list of three) → 200" 200 ".added" "3"
for id in $(echo "$RESP" | python3 -c 'import sys,json; print(" ".join(json.load(sys.stdin).get("item_ids", [])))' 2>/dev/null); do
  http DELETE "$BASE_URL/api/items/$id"
done

# ── 9. tidy up what this run made (while still signed in) ────────────────────
info "9. Tidy up"

for id in "${ITEM_ID:-}" "${EXTRA_ITEM_ID:-}"; do
  if [[ -n "$id" ]]; then
    http DELETE "$BASE_URL/api/items/$id"
    check "DELETE /api/items/$id (test item) → 200" 200
  fi
done
if [[ -n "${KEY_ID:-}" ]]; then
  http DELETE "$BASE_URL/api/auth/keys/$KEY_ID"
  check "DELETE /api/auth/keys/:id (test key) → 200" 200
fi
if [[ "$USING_ADMIN_ACCOUNT" == "1" ]]; then
  # put the admin's own name back: json() prints nothing for a null name, which clears it again
  NAME_JSON=$(python3 -c 'import json,sys; print(json.dumps({"full_name": sys.argv[1] or None}))' "${ORIGINAL_FULL_NAME:-}")
  http PATCH "$BASE_URL/api/users/me" "$NAME_JSON"
  check "PATCH /api/users/me restores the admin's name → 200" 200
fi

# ── 10. auth logout ───────────────────────────────────────────────────────────
info "9. Logout"

http POST "$BASE_URL/api/auth/logout"
check "POST /api/auth/logout → 200" 200

# ── cleanup ──────────────────────────────────────────────────────────────────
info "Cleanup"

# Re-login as admin to delete the test user (if admin credentials available)
if [[ -n "$ADMIN_PASS" ]] && [[ "$USING_ADMIN_ACCOUNT" == "0" ]]; then
  AUTH_HEADER=""
  http POST "$BASE_URL/api/auth/login" \
    "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASS\"}"
  if [[ "$STATUS" == "200" ]]; then
    AUTH_HEADER=$(json "$RESP" ".session_token")
    # Find user id
    http GET "$BASE_URL/api/admin/users"
    USER_ID=$(echo "$RESP" | python3 -c "
import sys, json
data = json.load(sys.stdin)
users = data['users'] if isinstance(data, dict) else data
u = next((x for x in users if x.get('username')=='${TEST_USER}'), None)
print(u['id'] if u else '')
" 2>/dev/null || true)
    if [[ -n "$USER_ID" ]]; then
      http DELETE "$BASE_URL/api/admin/users/$USER_ID"
      if [[ "$STATUS" == "200" ]]; then pass "Deleted test user $TEST_USER"
      else fail "Could not delete test user ($STATUS)"; fi
    else
      fail "Could not find test user $TEST_USER in /api/admin/users"
    fi
  fi
else
  echo -e "${yellow}NOTE${reset}  Set SMOKE_ADMIN_USER / SMOKE_ADMIN_PASS env vars to auto-delete the test user '$TEST_USER'"
fi

# ── summary ──────────────────────────────────────────────────────────────────
echo ""
echo "══════════════════════════════════════════════"
echo -e "  ${green}PASS: $PASS${reset}   ${red}FAIL: $FAIL${reset}"
if [[ ${#ERRORS[@]} -gt 0 ]]; then
  echo ""
  echo -e "${red}Failed checks:${reset}"
  for e in "${ERRORS[@]}"; do echo "  • $e"; done
fi
echo "══════════════════════════════════════════════"

[[ $FAIL -eq 0 ]]
