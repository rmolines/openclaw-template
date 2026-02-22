import { listFolder, readFile, DATAROOM_ROOT } from "./lib/dropbox.js";
import { extractText }                         from "./lib/parsers.js";
import { get, set, invalidate, stats }         from "./lib/cache.js";

// ─── Logging estruturado ──────────────────────────────────────────────────────
// Emite JSON para stdout — filtrável com: docker logs | grep '^{' | jq .
function log(tool, meta) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), tool, ...meta }));
}

// ─── Plugin OpenClaw: Dropbox Dataroom ───────────────────────────────────────
// Expõe 3 tools para o agente:
//   dataroom_list    → lista arquivos/pastas (só metadados)
//   dataroom_read    → lê e extrai texto (com suporte a sheet targeting)
//   dataroom_cache   → utilitário: ver ou limpar o cache
//
// Segurança:
//   - Acesso read-only (token Dropbox com escopo files.content.read apenas)
//   - Nenhum arquivo é escrito em disco
//   - Conteúdo vive em RAM com TTL curto

export default function (api) {

  // ── Tool 1: listar pasta ─────────────────────────────────────────────────
  api.registerTool(
    {
      name: "dataroom_list",
      description:
        "Lista arquivos e pastas do dataroom. " +
        "Use path='' para ver a estrutura raiz. " +
        "Para navegar subpastas, use EXATAMENTE o 'path_relativo' mostrado na listagem anterior. " +
        "Retorna apenas metadados — nunca o conteúdo dos arquivos. " +
        "Para ler um arquivo, use dataroom_read com o 'path_completo' mostrado na listagem.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "Caminho relativo dentro do dataroom (sem barra inicial, sem o prefixo raiz). " +
              "Use '' para raiz. " +
              "Copie EXATAMENTE o 'path_relativo' da listagem anterior.",
          },
        },
        required: [],
      },

      async execute(_id, params) {
        const path     = params.path ?? "";
        const cacheKey = `list:${path}`;
        const cached   = get(cacheKey);

        if (cached) {
          log("dataroom_list", { path, cache: true });
          return { content: [{ type: "text", text: `[cache] ${cached}` }] };
        }

        const t0      = Date.now();
        const entries = await listFolder(path);
        const text    = formatListing(entries, path);
        const ms      = Date.now() - t0;

        set(cacheKey, text, "list");
        log("dataroom_list", { path, entries: entries.length, duration_ms: ms });
        return { content: [{ type: "text", text }] };
      },
    },
    { optional: true },
  );

  // ── Tool 2: ler arquivo ──────────────────────────────────────────────────
  api.registerTool(
    {
      name: "dataroom_read",
      description:
        "Lê e extrai o conteúdo textual de um arquivo do dataroom. " +
        "Suporta PDF, Excel (.xlsx/.xls), CSV e arquivos de texto. " +
        "Para arquivos Excel grandes, use o parâmetro 'sheet' para ler apenas uma aba específica (muito mais rápido). " +
        "O conteúdo é processado em memória — nada é salvo em disco. " +
        "Use dataroom_list primeiro para descobrir o caminho correto do arquivo.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "Caminho completo do arquivo no Dropbox (com o prefixo raiz do dataroom). " +
              "Copie o 'path_completo' retornado por dataroom_list.",
          },
          sheet: {
            type: "string",
            description:
              "Nome da aba a ler (somente para arquivos Excel). " +
              "Se omitido, lê todas as abas. " +
              "Use quando o arquivo for grande e você souber qual aba contém os dados.",
          },
        },
        required: ["path"],
      },

      async execute(_id, params) {
        if (!params.path) {
          return { content: [{ type: "text", text: "Erro: parâmetro 'path' é obrigatório." }] };
        }

        const cacheKey = `read:${params.path}:${params.sheet ?? ""}`;
        const cached   = get(cacheKey);

        if (cached) {
          log("dataroom_read", { path: params.path, sheet: params.sheet, cache: true });
          return { content: [{ type: "text", text: `[cache] ${cached}` }] };
        }

        const t0   = Date.now();
        const file = await readFile(params.path);
        const text = await extractText(file, { sheet: params.sheet });
        const ms   = Date.now() - t0;

        const result =
          `📄 **${file.name}** (${(file.size / 1024).toFixed(1)} KB)\n` +
          `📁 \`${file.path}\`\n` +
          (params.sheet ? `📋 Aba: \`${params.sheet}\`\n` : "") +
          `\n---\n\n${text}`;

        set(cacheKey, result, "file");
        log("dataroom_read", {
          path:        params.path,
          sheet:       params.sheet ?? null,
          size_kb:     (file.size / 1024).toFixed(1),
          chars:       text.length,
          truncated:   text.length >= 79_000,
          duration_ms: ms,
        });
        return { content: [{ type: "text", text: result }] };
      },
    },
    { optional: true },
  );

  // ── Tool 3: cache utils ──────────────────────────────────────────────────
  api.registerTool(
    {
      name: "dataroom_cache",
      description:
        "Utilitário de cache do dataroom. " +
        "Use action='stats' para ver o que está cacheado, " +
        "'clear' para limpar tudo (força re-fetch do Dropbox na próxima chamada).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["stats", "clear"],
          },
        },
        required: ["action"],
      },

      async execute(_id, params) {
        if (params.action === "clear") {
          invalidate();
          log("dataroom_cache", { action: "clear" });
          return { content: [{ type: "text", text: "Cache limpo. Próximas leituras irão ao Dropbox." }] };
        }

        const s    = stats();
        const text =
          `Cache: ${s.entries} entrada(s)\n` +
          (s.entries > 0 ? s.keys.map((k) => `  • ${k}`).join("\n") : "  (vazio)");

        return { content: [{ type: "text", text }] };
      },
    },
    { optional: true },
  );
}

// ─── helpers de formatação ────────────────────────────────────────────────────

function toRelativePath(fullPath) {
  const prefix = DATAROOM_ROOT + "/";
  if (fullPath.startsWith(prefix)) return fullPath.slice(prefix.length);
  return fullPath.replace(/^\//, "");
}

function formatListing(entries, path) {
  const location = path || "(raiz do dataroom)";

  if (entries.length === 0) {
    return `📁 ${location}\n\nPasta vazia.`;
  }

  const folders = entries.filter((e) => e.type === "folder");
  const files   = entries.filter((e) => e.type === "file");

  let out = `📁 **${location}**\n\n`;

  if (folders.length) {
    out += `**Pastas (${folders.length}):**\n`;
    out += folders.map((f) => {
      const rel = toRelativePath(f.path);
      return `  📁 ${f.name}\n     path_relativo: "${rel}"`;
    }).join("\n");
    out += "\n\n";
  }

  if (files.length) {
    out += `**Arquivos (${files.length}):**\n`;
    out += files.map((f) => {
      const size = f.size != null ? ` — ${(f.size / 1024).toFixed(1)} KB` : "";
      const date = f.modified ? ` (${f.modified.split("T")[0]})` : "";
      return `  📄 ${f.name}${size}${date}\n     path_completo: "${f.path}"`;
    }).join("\n");
  }

  return out;
}
