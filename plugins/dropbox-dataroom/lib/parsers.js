import pdfParse from "pdf-parse";
import ExcelJS  from "exceljs";
import { createRequire } from "module";
import { Readable } from "stream";

// xlsx (SheetJS) é CommonJS — usa createRequire para funcionar em ESM
const require = createRequire(import.meta.url);
const XLSX    = require("xlsx");

const MAX_CHARS = 80_000;

// ─── extractText ──────────────────────────────────────────────────────────────
// Recebe { buffer, mimeType, name } e opções opcionais { sheet }.
// sheet: nome da aba a ler (só para xlsx/xls) — se omitido, lê todas as abas.

export async function extractText({ buffer, mimeType, name }, { sheet } = {}) {
  try {
    if (mimeType === "application/pdf") {
      return await parsePDF(buffer, name);
    }

    if (mimeType.includes("spreadsheetml")) {
      return await parseExcel(buffer, name, sheet);
    }

    if (mimeType.includes("ms-excel") || name.toLowerCase().endsWith(".xls")) {
      return parseXls(buffer, name, sheet);
    }

    if (mimeType === "text/csv") {
      return parseCSV(buffer, name);
    }

    if (mimeType.startsWith("text/") || mimeType === "application/json") {
      return buffer.toString("utf-8").slice(0, MAX_CHARS);
    }

    return `[Arquivo não legível: ${name} — tipo ${mimeType}. Use dataroom_list para ver outros arquivos disponíveis.]`;

  } catch (err) {
    return `[Erro ao processar "${name}": ${err.message}]`;
  }
}

// ─── parsers internos ─────────────────────────────────────────────────────────

async function parsePDF(buffer, name) {
  const data = await pdfParse(buffer);

  if (!data.text || data.text.trim().length < 100) {
    return `[PDF "${name}" parece ser um PDF escaneado (< 100 chars extraídos). Sem OCR, o conteúdo não é legível.]`;
  }

  const header = `# ${name}\n(${data.numpages} página${data.numpages !== 1 ? "s" : ""})\n\n`;
  return (header + data.text).slice(0, MAX_CHARS);
}

// parseExcel: lê .xlsx via ExcelJS
// targetSheet: se fornecido, lê apenas aquela aba (muito mais rápido para arquivos grandes)
async function parseExcel(buffer, name, targetSheet = null) {
  const workbook = new ExcelJS.Workbook();
  const stream   = Readable.from(buffer);
  await workbook.xlsx.read(stream);

  let result = `# ${name}\n\n`;

  workbook.eachSheet((sheet) => {
    if (result.length >= MAX_CHARS) return;
    if (targetSheet && sheet.name !== targetSheet) return;  // sheet targeting

    const rows = [];
    sheet.eachRow((row) => {
      const values = row.values
        .slice(1)
        .map((v) => {
          if (v === null || v === undefined) return "";
          if (typeof v === "object" && v.text)        return v.text;
          if (typeof v === "object" && v.result != null) return v.result;
          return String(v);
        });
      rows.push(values.join(","));
    });

    if (rows.length === 0) return;
    result += `## Aba: ${sheet.name}\n\`\`\`csv\n${rows.join("\n")}\n\`\`\`\n\n`;
  });

  if (result.trim() === `# ${name}`) {
    const hint = targetSheet
      ? `[Excel "${name}": aba "${targetSheet}" não encontrada ou vazia.]`
      : `[Excel "${name}" não contém dados em nenhuma aba.]`;
    return hint;
  }

  return result.slice(0, MAX_CHARS);
}

// parseXls: lê .xls legado via SheetJS (CommonJS via createRequire)
function parseXls(buffer, name, targetSheet = null) {
  const workbook = XLSX.read(buffer, { type: "buffer" });

  let result = `# ${name}\n\n`;

  for (const sheetName of workbook.SheetNames) {
    if (result.length >= MAX_CHARS) break;
    if (targetSheet && sheetName !== targetSheet) continue;  // sheet targeting

    const sheet = workbook.Sheets[sheetName];
    const csv   = XLSX.utils.sheet_to_csv(sheet);

    if (!csv.trim()) continue;
    result += `## Aba: ${sheetName}\n\`\`\`csv\n${csv}\n\`\`\`\n\n`;
  }

  if (result.trim() === `# ${name}`) {
    const hint = targetSheet
      ? `[Excel "${name}": aba "${targetSheet}" não encontrada ou vazia.]`
      : `[Excel "${name}" não contém dados em nenhuma aba.]`;
    return hint;
  }

  return result.slice(0, MAX_CHARS);
}

function parseCSV(buffer, name) {
  const text = buffer.toString("utf-8");
  return `# ${name}\n\`\`\`csv\n${text}\n\`\`\``.slice(0, MAX_CHARS);
}
