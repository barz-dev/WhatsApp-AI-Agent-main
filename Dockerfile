# ==============================================================================
# LlamalysAgent - OpenCode-only image
# ==============================================================================
FROM node:22-bookworm

ENV DEBIAN_FRONTEND=noninteractive \
    CHROME_PATH=/usr/bin/chromium

RUN apt-get update && apt-get install -y --no-install-recommends \
        python3 python3-venv python3-pip ffmpeg chromium \
        ca-certificates curl git jq \
    && rm -rf /var/lib/apt/lists/*

# package-lock resolves LlamaBaileys via git+ssh; the repo is public, so use HTTPS.
RUN git config --system url."https://github.com/".insteadOf "ssh://git@github.com/" \
    && git config --system --add url."https://github.com/".insteadOf "git@github.com:"

# Python dependencies for the wa_control MCP server.
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/venv/bin/pip install --no-cache-dir httpx mcp

# OpenCode v2 CLI (the v1 installer does not provide `opencode service`/v2 API).
ARG OPENCODE_VERSION=v2.4.4
RUN mkdir -p /tmp/opencode && \
    curl -fsSL "https://github.com/anomalyco/opencode/releases/download/${OPENCODE_VERSION}/opencode-linux-x64.tar.gz" \
        -o /tmp/opencode.tgz && \
    tar -xzf /tmp/opencode.tgz -C /tmp/opencode && \
    install -m 0755 "$(find /tmp/opencode -type f -name opencode | head -1)" /usr/local/bin/opencode && \
    rm -rf /tmp/opencode /tmp/opencode.tgz && \
    opencode --version

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY mcp/chrome-devtools/package.json mcp/chrome-devtools/package-lock.json ./mcp/chrome-devtools/
RUN cd mcp/chrome-devtools && npm ci --no-audit --no-fund

COPY . .
RUN chmod +x docker/*.sh && mkdir -p /data

ENV HOME=/data \
    OPENCODE_PYTHON=/opt/venv/bin/python

ENTRYPOINT ["/app/docker/entrypoint.sh"]
