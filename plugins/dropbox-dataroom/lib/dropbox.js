import { Dropbox } from "dropbox";

// ─── Cliente singleton ────────────────────────────────────────────────────────
let _client = null;

export function getClient() {
  if (_client) return _client;

  const required = ["DROPBOX_APP_KEY", "DROPBOX_APP_SECRET", "DROPBOX_REFRESH_TOKEN"];
  for (const key of required) {
    if (!process.env[key]) {
      throw new Error(`Variável de ambiente obrigatória não definida: ${key}`);
    }
  }

  _client = new Dropbox({
    clientId:     process.env.DROPBOX_APP_KEY,
    clientSecret: process.env.DROPBOX_APP_SECRET,
    refreshToken: process.env.DROPBOX_REFRESH_TOKEN,
  });

  return _client;
}

// ─── Raiz do dataroom — lida do env para ser genérica por cliente ─────────────
export const DATAROOM_ROOT = (process.env.DATAROOM_ROOT || "/Dataroom").replace(/\/$/, "");

// ─── listFolder ───────────────────────────────────────────────────────────────
// Recebe path RELATIVO (sem DATAROOM_ROOT).
// Use "" para listar a raiz.
// ATENÇÃO: nunca passe path absoluto aqui — causará double-prepend (erro 409).

export async function listFolder(relativePath = "") {
  const dbx      = getClient();
  const fullPath = relativePath
    ? `${DATAROOM_ROOT}/${relativePath.replace(/^\//, "")}`
    : DATAROOM_ROOT;

  const response = await dbx.filesListFolder({
    path:      fullPath,
    recursive: false,
  });

  return response.result.entries.map((entry) => ({
    name:     entry.name,
    type:     entry[".tag"],
    path:     entry.path_display,
    size:     entry.size          ?? null,
    modified: entry.client_modified ?? null,
  }));
}

// ─── readFile ─────────────────────────────────────────────────────────────────
// Recebe path ABSOLUTO (com DATAROOM_ROOT).
// Se receber path relativo, adiciona DATAROOM_ROOT automaticamente.
// NUNCA escreve no disco — conteúdo vive em RAM.

export async function readFile(dropboxPath) {
  const dbx = getClient();

  const fullPath = dropboxPath.startsWith(DATAROOM_ROOT)
    ? dropboxPath
    : `${DATAROOM_ROOT}/${dropboxPath.replace(/^\//, "")}`;

  const response = await dbx.filesDownload({ path: fullPath });

  let buffer;
  if (response.result.fileBinary) {
    buffer = Buffer.isBuffer(response.result.fileBinary)
      ? response.result.fileBinary
      : Buffer.from(response.result.fileBinary);
  } else if (response.result.fileBlob) {
    buffer = Buffer.from(await response.result.fileBlob.arrayBuffer());
  } else {
    throw new Error(`filesDownload não retornou conteúdo para: ${dropboxPath}`);
  }

  return {
    name:     response.result.name,
    path:     response.result.path_display,
    buffer,
    mimeType: detectMime(response.result.name),
    size:     buffer.length,
  };
}

// ─── helpers ──────────────────────────────────────────────────────────────────

function detectMime(filename) {
  const ext = filename.split(".").pop().toLowerCase();
  const map = {
    pdf:  "application/pdf",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xls:  "application/vnd.ms-excel",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    doc:  "application/msword",
    txt:  "text/plain",
    csv:  "text/csv",
    md:   "text/markdown",
    json: "application/json",
    png:  "image/png",
    jpg:  "image/jpeg",
    jpeg: "image/jpeg",
  };
  return map[ext] ?? "application/octet-stream";
}
