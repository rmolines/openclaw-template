# ─── Stage 1: instalar dependências do plugin ─────────────────────────────────
FROM node:22-bookworm AS deps

WORKDIR /build
COPY plugins/dropbox-dataroom/package.json ./
RUN npm install --omit=dev


# ─── Stage 2: imagem final ────────────────────────────────────────────────────
# node:22-bookworm (Debian 12) — tem glibc e headers Linux completos
# necessários para compilar os módulos nativos do openclaw (koffi, node-llama-cpp)
FROM node:22-bookworm

# Dependências de sistema para compilar módulos nativos do openclaw
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    cmake \
    build-essential \
    python3 \
    openssh-client \
    && rm -rf /var/lib/apt/lists/*

# Usuário não-root dedicado — nunca rodar como root
RUN groupadd -r openclaw && useradd -r -g openclaw -m openclaw

# Instala OpenClaw globalmente
# NODE_LLAMA_CPP_BUILD=false pula a compilação do llama.cpp (não precisamos de LLM local)
ENV NODE_LLAMA_CPP_BUILD=false
RUN npm install -g openclaw

WORKDIR /app

# Copia dependências compiladas do stage anterior
COPY --from=deps /build/node_modules ./plugins/dropbox-dataroom/node_modules

# Copia código do plugin e workspace
# .dockerignore garante que .env nunca entre aqui
COPY plugins/  ./plugins/
COPY workspace/ ./workspace/
COPY openclaw.json ./

# Cria diretório de config do openclaw e linka o openclaw.json
RUN mkdir -p /home/openclaw/.openclaw && \
    ln -s /app/openclaw.json /home/openclaw/.openclaw/openclaw.json && \
    chown -R openclaw:openclaw /app /home/openclaw

USER openclaw

ENV OPENCLAW_PLUGIN_PATH=/app/plugins

EXPOSE 18789

CMD ["openclaw", "gateway"]
