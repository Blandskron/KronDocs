#!/bin/sh
# Creates the KronIAM owner and registers KronDocs. Idempotent; never prints a secret.
set -eu
umask 022

kroniam create-owner \
  --email "$KRONIAM_BOOTSTRAP_OWNER_EMAIL" \
  --name "$KRONIAM_BOOTSTRAP_OWNER_NAME" \
  --password-file /run/kroniam-secrets/owner_password \
  --exists-ok

output="$(kroniam register-application /etc/kroniam/krondocs-application.toml)"
printf '%s\n' "$output"

save_client_id() {
  id="$(printf '%s\n' "$output" | sed -n "s/^ *Cliente $1: client_id \([A-Za-z0-9_-]*\).*/\1/p")"
  [ -n "$id" ] || { echo "KronIAM did not report the client id of $1." >&2; exit 1; }
  printf '%s' "$id" > "$2.tmp"
  mv -f "$2.tmp" "$2"
}

save_client_id "KronDocs Backend Introspection" /run/krondocs-identity/client_id
save_client_id "KronDocs Web" /run/krondocs-web/client_id
echo "KronIAM is ready for KronDocs."
