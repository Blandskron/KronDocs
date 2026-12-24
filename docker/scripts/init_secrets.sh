#!/bin/sh
set -eu

SHARED=/run/blandskron-secrets
KRONIAM=/run/kroniam-secrets
IDENTITY=/run/krondocs-identity
WEB=/run/krondocs-web
umask 022

# write_secret <file> <value from the environment> <hex|b64> <bytes>
# An explicit value wins; otherwise the stored one is kept and a new one is generated only once.
write_secret() {
    target="$1"
    if [ -n "$2" ]; then
        printf '%s' "$2" > "$target.tmp"
    elif [ -s "$target" ]; then
        chmod 0444 "$target"
        return 0
    elif [ "$3" = b64 ]; then
        head -c "$4" /dev/urandom | base64 | tr -d '\r\n' > "$target.tmp"
    else
        od -An -tx1 -N "$4" /dev/urandom | tr -d ' \n' > "$target.tmp"
    fi
    chmod 0444 "$target.tmp"
    mv -f "$target.tmp" "$target"
}

write_secret "$SHARED/postgres_password" "${POSTGRES_PASSWORD:-}" hex 24
write_secret "$SHARED/secrets_encryption_key" "${SECRETS_ENCRYPTION_KEY:-}" hex 24

# The preview kept KronIAM's keys in the shared volume: keep their values, out of reach of other services.
for name in db_password master_key secret_key; do
    if [ -s "$SHARED/kroniam_$name" ] && [ ! -s "$KRONIAM/$name" ]; then
        cp "$SHARED/kroniam_$name" "$KRONIAM/$name"
    fi
done
rm -f "$SHARED"/kroniam_* "$SHARED/django_secret_key" "$SHARED/krondocs-api.secret"

write_secret "$KRONIAM/db_password" "" hex 24
write_secret "$KRONIAM/master_key" "" b64 32
write_secret "$KRONIAM/secret_key" "" hex 32
write_secret "$KRONIAM/owner_password" "${INITIAL_ADMIN_PASSWORD:-}" hex 16
write_secret "$KRONIAM/database_url" \
    "postgresql://kroniam_runtime:$(cat "$KRONIAM/db_password")@postgres:5432/kroniam_db" hex 0

write_secret "$IDENTITY/client_secret" "" hex 32
# The KronIAM setup job (uid 10001) stores the generated client ids here.
chown 10001:10001 "$IDENTITY" "$WEB"

echo "Blandskron runtime secrets initialized."
