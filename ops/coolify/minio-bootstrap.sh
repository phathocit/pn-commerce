#!/bin/sh
set -eu

mc alias set pntech http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD"
mc mb --ignore-existing "pntech/$MINIO_BUCKET"

if ! mc admin policy info pntech pntech-app >/dev/null 2>&1; then
  mc admin policy create pntech pntech-app /bootstrap/minio-app-policy.json
fi

if ! mc admin user info pntech "$MINIO_APP_ACCESS_KEY" >/dev/null 2>&1; then
  mc admin user add pntech "$MINIO_APP_ACCESS_KEY" "$MINIO_APP_SECRET_KEY"
fi

mc admin policy attach pntech pntech-app --user "$MINIO_APP_ACCESS_KEY"
