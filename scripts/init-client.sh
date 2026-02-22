#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# init-client.sh — inicializa um novo projeto de agente OpenClaw
#
# Uso:
#   ./scripts/init-client.sh <client-id> <vps-ip> <dataroom-root>
#
# Exemplo:
#   ./scripts/init-client.sh acme 104.131.0.1 "/Projeto Acme - Dataroom"
#
# O que faz:
#   1. Substitui placeholders no Makefile, docker-compose e openclaw.json
#   2. Cria o .env a partir do .env.example com os valores fornecidos
#   3. Imprime o checklist do que fazer a seguir
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

CLIENT_ID="${1:-}"
VPS_IP="${2:-}"
DATAROOM_ROOT="${3:-}"

if [[ -z "$CLIENT_ID" || -z "$VPS_IP" || -z "$DATAROOM_ROOT" ]]; then
  echo "Uso: $0 <client-id> <vps-ip> <dataroom-root>"
  echo "Ex:  $0 acme 104.131.0.1 \"/Projeto Acme - Dataroom\""
  exit 1
fi

echo "🚀 Inicializando projeto OpenClaw para cliente: $CLIENT_ID"
echo ""

# ── 1. Makefile ────────────────────────────────────────────────────────────
sed -i.bak \
  -e "s/CLIENT      = meu-cliente/CLIENT      = $CLIENT_ID/" \
  -e "s/SERVER      = deploy@SEU_VPS_IP/SERVER      = deploy@$VPS_IP/" \
  Makefile && rm Makefile.bak
echo "✅ Makefile configurado"

# ── 2. .env ───────────────────────────────────────────────────────────────
cp .env.example .env
sed -i.bak \
  -e "s/CLIENT_ID=meu-cliente/CLIENT_ID=$CLIENT_ID/" \
  -e "s|DATAROOM_ROOT=/Nome do Projeto - Dataroom|DATAROOM_ROOT=$DATAROOM_ROOT|" \
  .env && rm .env.bak
chmod 600 .env
echo "✅ .env criado (preencher tokens manualmente)"

# ── 3. Resumo ─────────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Projeto: $CLIENT_ID-agent"
echo "  VPS:     $VPS_IP"
echo "  Dataroom: $DATAROOM_ROOT"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "📋 Próximos passos:"
echo ""
echo "  1. Preencher o .env com os tokens reais:"
echo "     - OPENROUTER_API_KEY"
echo "     - DROPBOX_APP_KEY / SECRET / REFRESH_TOKEN"
echo "     - OPENCLAW_GATEWAY_TOKEN (gere com: openssl rand -hex 32)"
echo "     - DISCORD_BOT_TOKEN"
echo ""
echo "  2. Adicionar GitHub Secrets:"
echo "     gh secret set DROPLET_HOST --body \"$VPS_IP\""
echo "     gh secret set DROPLET_SSH_KEY --body \"\$(cat ~/.ssh/id_rsa)\""
echo ""
echo "  3. Configurar o servidor ($VPS_IP):"
echo "     ssh root@$VPS_IP"
echo "     adduser --disabled-password --gecos \"\" deploy"
echo "     usermod -aG docker deploy"
echo "     mkdir -p /home/deploy/.ssh"
echo "     cp /root/.ssh/authorized_keys /home/deploy/.ssh/"
echo "     chown -R deploy:deploy /home/deploy/.ssh"
echo "     git clone <repo-url> /home/deploy/agent"
echo "     cd /home/deploy/agent && cp .env.example .env && nano .env"
echo ""
echo "  4. Preencher workspace/AGENTS.md com o mapa do dataroom"
echo "     (usar dataroom_list para confirmar nomes exatos dos arquivos)"
echo ""
echo "  5. Fazer o primeiro deploy:"
echo "     git push origin main"
echo ""
