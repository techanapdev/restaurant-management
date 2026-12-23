#!/bin/sh
# Production build served on its own port and from its own folder (.next-preview), so
# `pnpm build` can run at any time without taking the CSS and scripts away from this server.
set -e
PORT="${PORT:-3100}"
if curl -s -o /dev/null "http://localhost:$PORT/"; then
  echo "Port $PORT is in use. Stop that server first, then run this again." >&2
  exit 1
fi
export NEXT_DIST_DIR=.next-preview
next build
exec next start -p "$PORT"
