import { createHash } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function appError(code, message, exitCode = 1) {
  return Object.assign(new Error(message), { code, exitCode });
}

export async function resolveWorkspace(workspace) {
  if (typeof workspace !== 'string' || !workspace.trim()) {
    throw appError('WORKSPACE_REQUIRED', '必须显式指定 --workspace');
  }
  const root = path.resolve(workspace);
  let info;
  try {
    info = await stat(root);
  } catch {
    throw appError('WORKSPACE_INVALID', '工作区目录不存在');
  }
  if (!info.isDirectory()) throw appError('WORKSPACE_INVALID', '工作区必须是目录');
  return root;
}

export function workspacePath(root, relativePath) {
  if (typeof relativePath !== 'string' || !relativePath.trim()) {
    throw appError('PATH_INVALID', '工作区相对路径不能为空');
  }
  if (path.isAbsolute(relativePath)) throw appError('PATH_INVALID', '只允许工作区内的相对路径');
  const full = path.resolve(root, relativePath);
  const rel = path.relative(root, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw appError('PATH_INVALID', '路径超出工作区范围');
  }
  return full;
}

export async function readTextIfExists(root, relativePath) {
  const full = workspacePath(root, relativePath);
  try {
    return await readFile(full, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export async function writeTextAtomic(root, relativePath, text) {
  const full = workspacePath(root, relativePath);
  await mkdir(path.dirname(full), { recursive: true });
  const temp = `${full}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  await writeFile(temp, text, 'utf8');
  try {
    await rename(temp, full);
  } catch (error) {
    if (error?.code === 'EPERM' || error?.code === 'EEXIST') {
      await rm(full, { force: true });
      await rename(temp, full);
    } else {
      await rm(temp, { force: true }).catch(() => {});
      throw error;
    }
  }
}

export function normalizeText(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');
}

export function shortHash(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 16);
}

export function cardIdentity(card) {
  const platform = normalizeText(card?.platform).toLowerCase();
  if (!platform) throw appError('CARD_INVALID', '候选人卡片缺少 platform');
  const rawId =
    card.platformCandidateId ??
    card.platform_candidate_id ??
    card.candidate_id ??
    card.candidateId ??
    card.resume_id ??
    card.resumeId ??
    card.geekId ??
    card.id ??
    '';
  const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';
  if (id) return { platform, id, id_quality: 'strong', seen_key: `${platform}:${id}` };
  const weakSeed = [
    platform,
    normalizeText(card.name).toLowerCase(),
    normalizeText(card.job).toLowerCase(),
    normalizeText(card.company).toLowerCase()
  ].join('|');
  return {
    platform,
    id: '',
    id_quality: 'weak',
    seen_key: `${platform}:weak:${shortHash(weakSeed)}`
  };
}

export function parseCSV(text) {
  if (typeof text !== 'string') throw appError('CSV_INVALID', 'CSV 内容必须是文本');
  const source = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;
  let rowPresent = false;
  let line = 1;

  const fieldEnd = () => {
    row.push(field);
    field = '';
    closed = false;
  };
  const rowEnd = () => {
    fieldEnd();
    if (rowPresent || row.length > 1 || row.some(cell => cell !== '')) rows.push(row);
    row = [];
    rowPresent = false;
  };

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch !== '\r' && ch !== '\n') rowPresent = true;
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        field += ch;
        if (ch === '\n') line++;
      }
    } else if (ch === ',') {
      fieldEnd();
    } else if (ch === '\n' || ch === '\r') {
      rowEnd();
      if (ch === '\r' && source[i + 1] === '\n') i++;
      line++;
    } else if (ch === '"' && field === '' && !closed) {
      quoted = true;
    } else {
      if (closed || ch === '"') throw appError('CSV_INVALID', `CSV 第 ${line} 行引号格式错误`);
      field += ch;
    }
  }
  if (quoted) throw appError('CSV_INVALID', `CSV 第 ${line} 行引号未闭合`);
  if (row.length || field !== '' || closed) rowEnd();
  return rows;
}

function detectCsvFormat(text) {
  const bom = text.length > 0 && text.charCodeAt(0) === 0xfeff;
  const body = bom ? text.slice(1) : text;
  const firstNewline = body.indexOf('\n');
  const eol = firstNewline > 0 && body[firstNewline - 1] === '\r' ? '\r\n' : '\n';
  return { bom, eol };
}

export function serializeCSV(header, rows, { bom = false, eol = '\r\n' } = {}) {
  const escape = value => {
    const str = String(value ?? '');
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [header, ...rows].map(row => row.map(escape).join(','));
  return `${bom ? '\uFEFF' : ''}${lines.join(eol)}${eol}`;
}

export function readCsvWithMeta(text, expectedHeader, label = 'CSV') {
  const { bom, eol } = detectCsvFormat(text);
  const rows = parseCSV(text);
  if (!rows.length) throw appError('CSV_INVALID', `${label} 缺少表头`);
  const header = rows[0].map(cell => cell.trim());
  if (header.length !== expectedHeader.length || header.some((cell, index) => cell !== expectedHeader[index])) {
    throw appError('CSV_INVALID', `${label} 表头不符合约定，需要：${expectedHeader.join(',')}`);
  }
  const data = rows.slice(1).map((cells, index) => {
    if (cells.length !== expectedHeader.length) {
      throw appError('CSV_INVALID', `${label} 第 ${index + 2} 行不是 ${expectedHeader.length} 列`);
    }
    return cells;
  });
  return { header, rows: data, bom, eol };
}

export function splitList(value) {
  const text = String(value ?? '').trim();
  if (!text || /^[（(]?\s*暂无\s*[）)]?$/.test(text) || text === '—' || text === '-') return [];
  const out = [];
  let current = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '（' || ch === '(' || ch === '[' || ch === '【' || ch === '〔') depth++;
    if (ch === '）' || ch === ')' || ch === ']' || ch === '】' || ch === '〕') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[、,，;；]/.test(ch)) {
      if (current.trim()) out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out.filter(item => !/^〔.*〕$/.test(item.trim()));
}

export function parseArgs(argv, { booleans = [] } = {}) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) throw appError('ARGS_INVALID', `无效参数：${token}`);
    const key = token.slice(2);
    if (!key) throw appError('ARGS_INVALID', `无效参数：${token}`);
    if (Object.hasOwn(args, key)) throw appError('ARGS_INVALID', `重复参数：${token}`);
    if (booleans.includes(key)) {
      args[key] = true;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      throw appError('ARGS_INVALID', `参数 ${token} 缺少取值`);
    }
    args[key] = next;
    i++;
  }
  return args;
}

export function assertKnownFlags(args, allowed) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) throw appError('ARGS_INVALID', `未知参数：--${key}`);
  }
}

export async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

export function outputJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export function failJson(error, argv = []) {
  const code = typeof error?.code === 'string' && /^[A-Z_]+$/.test(error.code) ? error.code : 'FAILED';
  let message = String(error?.message ?? '操作失败');
  const wsIndex = argv.indexOf('--workspace');
  if (wsIndex >= 0 && argv[wsIndex + 1]) {
    const raw = argv[wsIndex + 1];
    const resolved = path.resolve(raw);
    for (const candidate of new Set([raw, resolved, resolved.replaceAll('\\', '/')])) {
      if (candidate) message = message.split(candidate).join('<workspace>');
    }
  }
  message = message.replace(/[A-Za-z]:\\[^\s'"]+/g, '<path>');
  process.stderr.write(`${JSON.stringify({ error: { code, message } })}\n`);
  process.exitCode = typeof error?.exitCode === 'number' ? error.exitCode : 1;
}

export function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function daysBetweenDates(later, earlier) {
  const a = Date.parse(`${later}T00:00:00Z`);
  const b = Date.parse(`${earlier}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Infinity;
  return Math.round((a - b) / 86400000);
}

export async function withLock(root, name, fn) {
  const lockPath = workspacePath(root, `runtime/locks/${name}.lock`);
  await mkdir(path.dirname(lockPath), { recursive: true });
  let handle;
  try {
    handle = await open(lockPath, 'wx');
    await handle.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  } catch (error) {
    if (error?.code === 'EEXIST') {
      throw appError('LOCKED', `操作正在执行或存在未释放的锁：${name}，请稍后重试`);
    }
    throw error;
  }
  try {
    return await fn();
  } finally {
    await handle.close().catch(() => {});
    await rm(lockPath, { force: true }).catch(() => {});
  }
}

export function isMain(moduleUrl) {
  return Boolean(process.argv[1]) && moduleUrl === pathToFileURL(path.resolve(process.argv[1])).href;
}
