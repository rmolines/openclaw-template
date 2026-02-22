# ─── Configuração — editar após clonar ───────────────────────────────────────
CLIENT      = meu-cliente
CONTAINER   = $(CLIENT)-openclaw
SERVER      = deploy@SEU_VPS_IP
PROJECT_DIR = /home/deploy/$(CLIENT)-agent
AGENT       = $(CLIENT)

# ─────────────────────────────────────────────────────────────────────────────
SESSION     = debug-$(shell date +%s)

# Roda um turn do agente (cria sessão nova a cada chamada)
# Uso: make test MSG="qual o EBITDA de 2023?"
test:
	@ssh $(SERVER) "docker exec $(CONTAINER) openclaw agent \
	  --agent $(AGENT) --session-id $(SESSION) \
	  --message '$(MSG)' --json"

# Logs em tempo real
logs:
	ssh $(SERVER) "docker logs $(CONTAINER) -f"

# Logs estruturados (requer plugin com JSON logging)
# Uso: make jlogs | jq 'select(.tool == "dataroom_read")'
jlogs:
	ssh $(SERVER) "docker logs $(CONTAINER) 2>&1 | grep '^{'"

# Status consolidado: container + gateway + tamanho das sessões
status:
	@echo "=== Container ===" && \
	  ssh $(SERVER) "docker ps --filter name=$(CONTAINER) --format 'table {{.Status}}\t{{.Names}}'"
	@echo "\n=== Gateway ===" && \
	  ssh $(SERVER) "docker exec $(CONTAINER) wget -qO- http://127.0.0.1:18789/health 2>/dev/null && echo '✅ online'" || \
	  echo "❌ gateway offline"
	@echo "\n=== Sessões ===" && \
	  ssh $(SERVER) "docker exec $(CONTAINER) ls -lh /home/openclaw/.openclaw/agents/$(AGENT)/sessions/ 2>/dev/null || echo '(sem sessões)'"

# Limpa sessão stale (executar antes de reuniões importantes)
clear-session:
	@ssh $(SERVER) "docker exec $(CONTAINER) sh -c \
	  \"rm -f /home/openclaw/.openclaw/agents/$(AGENT)/sessions/*.jsonl && \
	   echo '{}' > /home/openclaw/.openclaw/agents/$(AGENT)/sessions/sessions.json\""
	@echo "✅ Sessão limpa"

# Deploy de emergência — rsync + restart (sem esperar CI)
deploy-fast:
	rsync -avz --exclude=node_modules --exclude=.env --exclude=.git . $(SERVER):$(PROJECT_DIR)/
	ssh $(SERVER) "cd $(PROJECT_DIR) && docker compose restart"
	@echo "✅ Deploy rápido concluído"

# Deploy completo — git pull + rebuild (igual ao GitHub Actions)
deploy:
	ssh $(SERVER) "cd $(PROJECT_DIR) && \
	  git fetch origin main && git reset --hard origin/main && \
	  docker compose down && docker compose up -d --build"

# SSH direto no servidor
ssh:
	ssh $(SERVER)

.PHONY: test logs jlogs status clear-session deploy-fast deploy ssh
