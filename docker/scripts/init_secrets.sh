#!/bin/sh
set -eu

SECRETS_DIR="/run/blandskron-secrets"
mkdir -p "$SECRETS_DIR"
umask 022

gen_hex() {
    bytes="$1"
    od -An -tx1 -N "$bytes" /dev/urandom | tr -d ' \n'
}

gen_b64() {
    bytes="$1"
    head -c "$bytes" /dev/urandom | base64 | tr -d '\r\n'
}

write_secret() {
    name="$1"
    env_value="$2"
    bytes="$3"
    target="$SECRETS_DIR/$name"

    if [ -n "$env_value" ]; then
        printf '%s' "$env_value" > "$target.tmp"
        chmod 0444 "$target.tmp"
        mv -f "$target.tmp" "$target"
        return 0
    fi

    if [ -s "$target" ]; then
        chmod 0444 "$target"
        return 0
    fi

    gen_hex "$bytes" > "$target.tmp"
    chmod 0444 "$target.tmp"
    mv -f "$target.tmp" "$target"
}

write_b64_secret() {
    name="$1"
    env_value="$2"
    bytes="$3"
    target="$SECRETS_DIR/$name"

    if [ -n "$env_value" ]; then
        printf '%s' "$env_value" > "$target.tmp"
        chmod 0444 "$target.tmp"
        mv -f "$target.tmp" "$target"
        return 0
    fi

    if [ -s "$target" ]; then
        chmod 0444 "$target"
        return 0
    fi

    gen_b64 "$bytes" > "$target.tmp"
    chmod 0444 "$target.tmp"
    mv -f "$target.tmp" "$target"
}

write_secret "postgres_password" "${POSTGRES_PASSWORD:-}" 24
write_secret "django_secret_key" "${DJANGO_SECRET_KEY:-}" 32
write_secret "secrets_encryption_key" "${SECRETS_ENCRYPTION_KEY:-}" 24

# Isolated secrets for optional KronIAM preview / migration (ADR-008, KIAM-F0-T02).
write_secret "kroniam_db_password" "${KRONIAM_DB_PASSWORD:-}" 24
write_b64_secret "kroniam_master_key" "${KRONIAM_MASTER_KEY:-}" 32
write_secret "kroniam_secret_key" "${KRONIAM_SECRET_KEY:-}" 32

kroniam_db_pw="$(cat "$SECRETS_DIR/kroniam_db_password")"
printf 'postgresql://kroniam_runtime:%s@postgres:5432/kroniam_db' "$kroniam_db_pw" > "$SECRETS_DIR/kroniam_database_url.tmp"
chmod 0444 "$SECRETS_DIR/kroniam_database_url.tmp"
mv -f "$SECRETS_DIR/kroniam_database_url.tmp" "$SECRETS_DIR/kroniam_database_url"

echo "Blandskron runtime secrets initialized."

