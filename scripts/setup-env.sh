#!/usr/bin/env sh
# Create .env from .env.example with real, generated secrets and an admin password.
#
# pantryPal ships with no secrets and docker compose refuses to start until they are set, so the
# quick start is: run this, then `docker compose up -d`. POSIX sh and no dependencies beyond
# openssl (or /dev/urandom), because it runs before Docker on whatever the host has.
#
# It never overwrites an existing .env: that would rotate the secrets of a working install.
#
# Works from a checkout (scripts/setup-env.sh) or from a folder that holds only
# docker-compose.yml and .env.example (curl ... | sh): it uses .env.example in the current folder
# when there is one, otherwise the one next to this script's parent folder.

set -eu

if [ ! -f .env.example ] && [ -f "$(dirname "$0")/../.env.example" ]; then
    cd "$(dirname "$0")/.."
fi

if [ -f .env ]; then
    echo ".env already exists: leaving it alone."
    echo "Delete it first only if you really want new secrets (a new DB_PASSWORD will not match an existing database)."
    exit 0
fi

if [ ! -f .env.example ]; then
    echo "error: .env.example not found. Run this from a pantryPal checkout, or next to .env.example." >&2
    exit 1
fi

gen_hex() {
    if command -v openssl > /dev/null 2>&1; then
        openssl rand -hex 32
    else
        LC_ALL=C tr -dc 'a-f0-9' < /dev/urandom | head -c 64
        echo
    fi
}

gen_password() {
    # 24 characters from letters and digits: easy to copy, nothing a shell or .env file treats specially.
    LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 24
    echo
}

DB_PASSWORD_VALUE=$(gen_hex)
SECRET_KEY_VALUE=$(gen_hex)
INTERNAL_SERVICE_TOKEN_VALUE=$(gen_hex)
ENCRYPTION_SALT_VALUE=$(gen_hex)
ADMIN_PASSWORD_VALUE=$(gen_password)

# awk, not `sed -i`: the -i flag differs between GNU and BSD/macOS.
awk -v db="$DB_PASSWORD_VALUE" -v sk="$SECRET_KEY_VALUE" -v ist="$INTERNAL_SERVICE_TOKEN_VALUE" \
    -v salt="$ENCRYPTION_SALT_VALUE" -v admin="$ADMIN_PASSWORD_VALUE" '
    /^DB_PASSWORD=/            { print "DB_PASSWORD=" db; next }
    /^SECRET_KEY=/             { print "SECRET_KEY=" sk; next }
    /^INTERNAL_SERVICE_TOKEN=/ { print "INTERNAL_SERVICE_TOKEN=" ist; next }
    /^ENCRYPTION_SALT=/        { print "ENCRYPTION_SALT=" salt; next }
    /^ADMIN_DEFAULT_PASSWORD=/ { print "ADMIN_DEFAULT_PASSWORD=" admin; next }
    { print }
' .env.example > .env

chmod 600 .env

echo "Wrote .env with generated secrets (mode 600)."
echo
echo "Your admin sign-in:  admin / $ADMIN_PASSWORD_VALUE"
echo "(It is also in .env as ADMIN_DEFAULT_PASSWORD. Change it in Settings after you sign in.)"
echo
echo "Next:"
echo "  docker compose up -d"
echo "  open http://localhost:8888"
