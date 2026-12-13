# Isolated Multi-Account Browser Container for Omni Marketplace Command Center
# Includes Chromium + Xvfb + Fluxbox + x11vnc + noVNC (port 6080) + Omni Local Companion (port 47890)
# Operator logs into Facebook directly inside the noVNC container window; cookies stay inside local volume /data/profiles.

FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    DISPLAY=:99 \
    COMPANION_PORT=47890 \
    COMPANION_BIND_HOST=0.0.0.0 \
    OMNI_PROFILE_DIR=/data/profiles \
    GENERIC_BROWSER_BIN=/usr/bin/chromium \
    NOVNC_URL=http://localhost:6080/vnc.html?autoconnect=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    xvfb \
    fluxbox \
    x11vnc \
    novnc \
    websockify \
    fonts-liberation \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY companion/local-companion.mjs /app/local-companion.mjs
COPY docker/start-container.sh /app/start-container.sh
RUN chmod +x /app/start-container.sh && mkdir -p /data/profiles

EXPOSE 6080 47890

VOLUME ["/data/profiles"]

CMD ["/app/start-container.sh"]
