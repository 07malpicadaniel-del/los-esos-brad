#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webUiRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webUiRoot, '..');
const dataDir = path.join(webUiRoot, 'src', 'data');
const publicEvidenciasDir = path.join(webUiRoot, 'public', 'evidencias');

fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(publicEvidenciasDir, { recursive: true });

function readNormalizedUtf8(filePath) {
  return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

// ---------------------------------------------------------------------------
// 1. Parser RFC-4180 CSV -> src/data/matriz.json
// ---------------------------------------------------------------------------
function parseCsv(content) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        if (ch === '\r') i++;
        row.push(field);
        if (row.some((cell) => cell.trim() !== '')) {
          rows.push(row);
        }
        row = [];
        field = '';
      } else if (ch !== '\r') {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) {
      rows.push(row);
    }
  }
  return rows;
}

const matrizCsvPath = path.join(repoRoot, 'docs', 'matriz_cumplimiento.csv');
const matrizRows = parseCsv(readNormalizedUtf8(matrizCsvPath));
const matrizData = matrizRows.slice(1).map((cols) => ({
  id: cols[0] ?? '',
  control: cols[1] ?? '',
  entrega: cols[2] ?? '',
  iso27001: cols[3] ?? '',
  nist80053: cols[4] ?? '',
  hipaa: cols[5] ?? '',
  lfpdppp: cols[6] ?? '',
  criterio: cols[7] ?? '',
  evidencias: (cols[8] ?? '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean),
  resultado: cols[9] ?? ''
}));

fs.writeFileSync(path.join(dataDir, 'matriz.json'), JSON.stringify(matrizData, null, 2) + '\n', 'utf8');

// ---------------------------------------------------------------------------
// 2. Evidencias 01..14 -> public/evidencias/ + src/data/evidencias_status.json
// ---------------------------------------------------------------------------
const readmeContent = readNormalizedUtf8(path.join(repoRoot, 'README.md'));
const guiaContent = readNormalizedUtf8(path.join(repoRoot, 'docs', 'guia_laboratorio.md'));
const evidenciasSourceDir = path.join(repoRoot, 'evidencias');

// Indice case-insensitive de archivos fisicos en evidencias/ (soporta .PNG en Windows/Linux)
const existingFilesByLower = new Map();
if (fs.existsSync(evidenciasSourceDir)) {
  for (const entry of fs.readdirSync(evidenciasSourceDir, { withFileTypes: true })) {
    if (entry.isFile()) {
      existingFilesByLower.set(entry.name.toLowerCase(), path.join(evidenciasSourceDir, entry.name));
    }
  }
}

const guiaMap = new Map();
const guiaRegex = /^\|\s*(\d{2})\s*\|\s*`(evidencias\/\d{2}_[a-z0-9_]+\.png)`\s*\|\s*(.+?)\s*\|$/gm;
let gm;
while ((gm = guiaRegex.exec(guiaContent)) !== null) {
  guiaMap.set(gm[2], gm[3].trim());
}

const readmeEvRegex = /^- \[[ xX]\]\s*`(evidencias\/(\d{2})_([a-z0-9_]+\.png))`\s*—\s*(.+)$/gm;
const evidenciasCatalog = [];
let rm;
while ((rm = readmeEvRegex.exec(readmeContent)) !== null) {
  const relPath = rm[1];
  const numero = rm[2];
  const filename = `${numero}_${rm[3]}`;
  const descripcion = rm[4].trim();
  const matchedSourceFile = existingFilesByLower.get(filename.toLowerCase()) ?? null;
  const destFile = path.join(publicEvidenciasDir, filename);

  let status = 'pendiente';
  let sizeBytes = 0;

  if (matchedSourceFile && fs.existsSync(matchedSourceFile) && fs.statSync(matchedSourceFile).isFile()) {
    fs.copyFileSync(matchedSourceFile, destFile);
    status = 'disponible';
    sizeBytes = fs.statSync(matchedSourceFile).size;
  } else if (fs.existsSync(destFile)) {
    fs.unlinkSync(destFile);
  }

  evidenciasCatalog.push({
    id: numero,
    numero,
    filename,
    repoPath: relPath,
    publicUrl: `./evidencias/${filename}`,
    descripcion,
    bloqueGuia: guiaMap.get(relPath) ?? 'Ver docs/guia_laboratorio.md',
    status,
    sizeBytes
  });
}

if (evidenciasCatalog.length !== 14) {
  throw new Error(`Se esperaban 14 evidencias en README.md, se encontraron ${evidenciasCatalog.length}`);
}

const evidenciasPayload = {
  generatedAt: new Date().toISOString(),
  total: evidenciasCatalog.length,
  disponibles: evidenciasCatalog.filter((e) => e.status === 'disponible').length,
  pendientes: evidenciasCatalog.filter((e) => e.status === 'pendiente').length,
  items: evidenciasCatalog
};

fs.writeFileSync(
  path.join(dataDir, 'evidencias_status.json'),
  JSON.stringify(evidenciasPayload, null, 2) + '\n',
  'utf8'
);

// ---------------------------------------------------------------------------
// 3. Reglas Snort -> src/data/snort_rules.json
// ---------------------------------------------------------------------------
const snortPath = path.join(repoRoot, 'soc-defensa', 'snort-elk', 'snort', 'local.rules');
const snortContent = readNormalizedUtf8(snortPath);
const snortRules = snortContent
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l.startsWith('alert '))
  .map((raw) => {
    const sid = Number(raw.match(/\bsid:(\d+);/)?.[1] ?? 0);
    const msg = raw.match(/\bmsg:"([^"]+)";/)?.[1] ?? '';
    const classtype = raw.match(/\bclasstype:([^;]+);/)?.[1] ?? '';
    const metadata = raw.match(/\bmetadata:([^;]+);/)?.[1] ?? '';
    const header = raw.split('(')[0].trim();
    return { sid, msg, classtype, metadata, header, raw };
  });

fs.writeFileSync(path.join(dataDir, 'snort_rules.json'), JSON.stringify(snortRules, null, 2) + '\n', 'utf8');

// ---------------------------------------------------------------------------
// 4. Controles de Auditar-Politicas.ps1 -> src/data/audit_controls.json
// ---------------------------------------------------------------------------
const auditPs1Path = path.join(repoRoot, 'iac', 'compliance-local', 'Auditar-Politicas.ps1');
const auditPs1Content = readNormalizedUtf8(auditPs1Path);
const controlRegex = /-Id\s+'([A-Z]+-\d{2})'\s+-Control\s+(?:'([^']+)'|"([^"]+)")\s+-ISO27001\s+'([^']+)'\s+-NIST80053\s+'([^']+)'/g;
const controlsMap = new Map();
let cm;
while ((cm = controlRegex.exec(auditPs1Content)) !== null) {
  const id = cm[1];
  if (!controlsMap.has(id)) {
    const controlName = (cm[2] ?? cm[3] ?? '').replace(/\$TestDirectory/g, 'C:\\Clinica\\Expedientes_Test');
    controlsMap.set(id, {
      id,
      control: controlName,
      iso27001: cm[4],
      nist80053: cm[5]
    });
  }
}

fs.writeFileSync(
  path.join(dataDir, 'audit_controls.json'),
  JSON.stringify(Array.from(controlsMap.values()), null, 2) + '\n',
  'utf8'
);

// ---------------------------------------------------------------------------
// 5. Slides ejecutivas Marp -> src/data/slides.json
// ---------------------------------------------------------------------------
const slidesPath = path.join(repoRoot, 'presentacion', 'slides_ejecutivas.md');
const slidesRaw = readNormalizedUtf8(slidesPath);
const slidesBody = slidesRaw.replace(/^---[\s\S]*?---\s*/, '');
const rawSlides = slidesBody.split(/\n---\n/);

const parsedSlides = rawSlides.map((block, index) => {
  const noteMatch = block.match(/<!--([\s\S]*?)-->/);
  const notesRaw = noteMatch ? noteMatch[1].trim() : '';
  const visible = block.replace(/<!--[\s\S]*?-->/g, '').trim();

  const duration = notesRaw.match(/Duración sugerida:\s*([^\n]+)/)?.[1]?.trim() ?? '1:00 min';
  const presenterA = notesRaw.match(/-\s*Presentador A[^:]*:\s*([^\n]+)/)?.[1]?.trim() ?? '';
  const presenterB = notesRaw.match(/-\s*Presentador B[^:]*:\s*([^\n]+)/)?.[1]?.trim() ?? '';

  const rawLines = visible.split('\n').filter((l) => l.trim().length > 0);
  let title = '';
  let subtitle = '';
  const bullets = [];
  const tableHeaders = [];
  const tableRows = [];
  const paragraphs = [];
  const evidenceRefs = [];

  for (const rawLine of rawLines) {
    const isIndented = /^\s{2,}/.test(rawLine);
    const line = rawLine.trim();

    if (line.startsWith('# ')) {
      title = line.slice(2).trim();
    } else if (line.startsWith('## ')) {
      title = line.slice(3).trim();
    } else if (line.startsWith('### ')) {
      subtitle = line.slice(4).trim();
    } else if (line.startsWith('<p class="evidencia">')) {
      const matches = [...line.matchAll(/evidencias\/(\d{2}_[a-z0-9_]+\.png)/g)].map((m) => `evidencias/${m[1]}`);
      evidenceRefs.push(...matches);
    } else if (line.startsWith('|')) {
      if (/^\|[\s-|]+\|$/.test(line)) continue;
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (tableHeaders.length === 0) {
        tableHeaders.push(...cells);
      } else {
        tableRows.push(cells);
      }
    } else if (isIndented && (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) && bullets.length > 0) {
      const subText = line.replace(/^([-*]|\d+\.)\s+/, '').trim();
      bullets[bullets.length - 1] += `\n• ${subText}`;
    } else if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      bullets.push(line.replace(/^([-*]|\d+\.)\s+/, '').trim());
    } else {
      paragraphs.push(line);
    }
  }

  return {
    index: index + 1,
    title,
    subtitle,
    bullets,
    table: tableHeaders.length > 0 ? { headers: tableHeaders, rows: tableRows } : null,
    paragraphs,
    evidenceRefs: [...new Set(evidenceRefs)],
    notes: {
      duration,
      presenterA,
      presenterB
    }
  };
});

fs.writeFileSync(path.join(dataDir, 'slides.json'), JSON.stringify(parsedSlides, null, 2) + '\n', 'utf8');

console.log(
  `[sync-repo-data] OK -> matriz: ${matrizData.length} controles | evidencias: ${evidenciasPayload.disponibles}/${evidenciasPayload.total} disponibles | snort: ${snortRules.length} reglas | audit: ${controlsMap.size} controles | slides: ${parsedSlides.length} diapositivas`
);
