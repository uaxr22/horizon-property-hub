#!/usr/bin/env bash
# Runs on the EC2 instance (called by GitHub Actions). Unpacks a release bundle,
# installs production dependencies, switches the "current" symlink and restarts the API.
# Usage: bash release.sh /tmp/horizon-release.tgz <release-id>
set -euo pipefail
BUNDLE=${1:?bundle path required}
RELEASE_ID=${2:-$(date +%Y%m%d%H%M%S)}
APP_DIR=/opt/horizon
TARGET=$APP_DIR/releases/$RELEASE_ID

echo "==> Unpacking release $RELEASE_ID"
rm -rf "$TARGET" && mkdir -p "$TARGET"
tar -xzf "$BUNDLE" -C "$TARGET"

echo "==> Installing backend production dependencies"
cd "$TARGET/backend"
npm ci --omit=dev --no-audit --no-fund

echo "==> Switching current -> $RELEASE_ID"
ln -sfn "$TARGET" $APP_DIR/current.tmp
mv -Tf $APP_DIR/current.tmp $APP_DIR/current

echo "==> Restarting service"
sudo systemctl restart horizon-api

echo "==> Health check"
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:4000/api/health; then echo; echo "==> Release $RELEASE_ID is live"; break; fi
  if [[ $i -eq 20 ]]; then echo "Health check failed"; sudo systemctl status horizon-api --no-pager || true; exit 1; fi
  sleep 3
done

echo "==> Cleaning old releases (keeping 5)"
ls -1dt $APP_DIR/releases/* | tail -n +6 | xargs -r rm -rf
rm -f "$BUNDLE"
