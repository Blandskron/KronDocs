#!/bin/sh
# Idempotent 1-command bootstrap for KronIAM >= 0.3.0.dev1 in local/CI Compose (KIAM-F3-T02).
# Runs inside the `kroniam` container (UID 10001). Never logs secrets.
set -eu

OWNER_EMAIL="${KRONIAM_BOOTSTRAP_OWNER_EMAIL:-admin@krondocs.local}"
OWNER_NAME="${KRONIAM_BOOTSTRAP_OWNER_NAME:-KronDocs Admin}"
OWNER_PASSWORD_FILE="${KRONIAM_BOOTSTRAP_OWNER_PASSWORD_FILE:-/run/blandskron-secrets/kroniam_bootstrap_owner_password}"
MANIFEST_SRC="${KRONIAM_APPLICATION_MANIFEST:-/etc/kroniam/krondocs-application.toml}"
MANIFEST_WORK="/data/krondocs-application.toml"

if [ -f "${OWNER_PASSWORD_FILE}" ]; then
  kroniam create-owner \
    --email "${OWNER_EMAIL}" \
    --name "${OWNER_NAME}" \
    --password-file "${OWNER_PASSWORD_FILE}" \
    --exists-ok
else
  echo "INFO: ${OWNER_PASSWORD_FILE} not present; skipping create-owner (assuming instance already initialized)."
fi

cp "${MANIFEST_SRC}" "${MANIFEST_WORK}"
kroniam register-application "${MANIFEST_WORK}"
echo "OK: KronIAM application manifest registered idempotently."
