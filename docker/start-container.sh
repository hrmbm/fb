#!/usr/bin/env bash
set -euo pipefail

export DISPLAY=${DISPLAY:-:99}

Xvfb "$DISPLAY" -screen 0 1366x860x24 -ac +extension GLX +render -noreset &
sleep 1

fluxbox &
x11vnc -display "$DISPLAY" -forever -shared -nopw -rfbport 5900 -quiet &
websockify --web=/usr/share/novnc/ 6080 localhost:5900 &

echo "[Omni Container] noVNC web desktop ready at http://localhost:6080/vnc.html?autoconnect=1"
echo "[Omni Container] Companion API listening on port ${COMPANION_PORT:-47890}"

exec node /app/local-companion.mjs
