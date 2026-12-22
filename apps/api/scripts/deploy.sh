#!/usr/bin/env bash
# Deploy the 4VISION TECHNOLOGIES LMS API on a server (e.g. Hetzner).
# Works from a monorepo clone or a standalone apps/api checkout:
#   bash apps/api/scripts/deploy.sh
# Env overrides: APP_DIR (apps/api path), PM2_NAME, BRANCH, PORT
set -euo pipefail

PM2_NAME="${PM2_NAME:-fourvisionlms}"
BRANCH="${BRANCH:-main}"
PORT="${PORT:-4000}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="${APP_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
REPO_DIR="$(git -C "$API_DIR" rev-parse --show-toplevel)"

echo "==> [1/6] git pull ($BRANCH)"
cd "$REPO_DIR"
git fetch origin
git checkout "$BRANCH"
git pull --ff-only origin "$BRANCH"
APP_COMMIT="$(git rev-parse --short HEAD)"
echo "    commit: $APP_COMMIT"

cd "$API_DIR"

echo "==> [2/6] npm ci"
npm ci

echo "==> [3/6] prisma generate + migrate deploy"
npx prisma generate
npx prisma migrate deploy

echo "==> [4/6] build"
npm run build
# Marker for GET /health so the live commit is always visible.
printf '%s' "$APP_COMMIT" > "$API_DIR/dist/deploy-commit.txt"

echo "==> [5/6] PM2 restart ($PM2_NAME)"
export APP_COMMIT
if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then
  pm2 restart "$PM2_NAME" --update-env
else
  pm2 start dist/main.js --name "$PM2_NAME" --cwd "$API_DIR"
fi
pm2 save

echo "==> [6/6] health check"
sleep 2
pm2 status "$PM2_NAME"
if ! curl -sf --retry 8 --retry-delay 2 --retry-connrefused "http://127.0.0.1:${PORT}/health"; then
  echo
  echo "Health check failed. Recent logs:"
  pm2 logs "$PM2_NAME" --lines 40 --nostream || true
  exit 1
fi
echo
echo "Done. Tail logs with:"
echo "  pm2 logs $PM2_NAME --lines 40"
