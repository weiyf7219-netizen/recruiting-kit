import { readTextIfExists, resolveWorkspace, splitList, workspacePath, appError, isValidDateString } from './lib.mjs';

export const ROLE_COLUMNS = ['role_id', '岗位', '优先级', '状态', '对内档案', '最近变更'];
export const ROLE_PRIORITIES = ['最高', '急岗', '常规', '低', '停'];
export const ROLE_STATUSES = ['在招', '待梳理', '暂停', '已关闭', '已下架', '待核'];
export const ROLE_ID_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,23}$/;

export function splitTableRow(line) {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|')) text = text.slice(0, -1);
  const cells = [];
  let current = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && text[i + 1] === '|') {
      current += '|';
      i++;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell.trim()));
}

function stripCode(value) {
  return String(value ?? '').trim().replace(/^`+|`+$/g, '').trim();
}

export function parseRoleTable(contextText) {
  const lines = String(contextText ?? '').split(/\r?\n/);
  let headerIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('|')) continue;
    const cells = splitTableRow(lines[i]);
    if (cells.length === ROLE_COLUMNS.length && cells[0].toLowerCase() === 'role_id') {
      headerIndex = i;
      break;
    }
  }
  if (headerIndex < 0) {
    return { found: false, rows: [], lineStart: -1, lineEnd: -1, header: null };
  }
  const rows = [];
  let i = headerIndex + 1;
  if (i < lines.length && lines[i].trim().startsWith('|') && isSeparatorRow(splitTableRow(lines[i]))) i++;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim().startsWith('|')) break;
    const cells = splitTableRow(line);
    if (isSeparatorRow(cells)) continue;
    if (cells.length !== ROLE_COLUMNS.length) {
      throw appError('CONTEXT_INVALID', `CONTEXT.md 岗位表第 ${i + 1} 行不是 ${ROLE_COLUMNS.length} 列`);
    }
    const roleId = stripCode(cells[0]);
    if (!roleId || roleId === 'role_id') continue;
    if (!ROLE_ID_PATTERN.test(roleId)) {
      throw appError('CONTEXT_INVALID', `CONTEXT.md 岗位表存在无效 role_id：${roleId}`);
    }
    rows.push({
      roleId,
      name: cells[1].trim(),
      priority: cells[2].trim(),
      status: cells[3].trim(),
      internal: stripCode(cells[4]),
      recent: cells[5].trim(),
      order: rows.length
    });
  }
  return { found: true, rows, header: ROLE_COLUMNS, lineStart: headerIndex, lineEnd: i };
}

export function replaceRoleTable(contextText, rows) {
  const lines = String(contextText ?? '').split(/\r?\n/);
  const found = parseRoleTable(contextText);
  const escapeCell = value => String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const tableLines = [
    `| ${ROLE_COLUMNS.join(' | ')} |`,
    `|${ROLE_COLUMNS.map(() => '---').join('|')}|`,
    ...rows.map(row => `| ${[
      row.roleId,
      row.name,
      row.priority,
      row.status,
      row.internal || '—',
      row.recent || '—'
    ].map(escapeCell).join(' | ')} |`)
  ];
  if (!found.found) {
    const prefix = contextText.endsWith('\n') ? contextText : `${contextText}\n`;
    return `${prefix}\n${tableLines.join('\n')}\n`;
  }
  const nextLines = [
    ...lines.slice(0, found.lineStart),
    ...tableLines,
    ...lines.slice(found.lineEnd)
  ];
  return nextLines.join('\n');
}

export async function readRoleIndex(root) {
  const contextText = await readTextIfExists(root, 'CONTEXT.md');
  if (contextText === null) throw appError('CONTEXT_MISSING', '未找到 CONTEXT.md');
  const table = parseRoleTable(contextText);
  if (!table.found) throw appError('CONTEXT_INVALID', 'CONTEXT.md 中未找到六列岗位表（表头需以 role_id 开头）');
  return { text: contextText, rows: table.rows, table };
}

export async function readRoleIndexFromWorkspace(workspace) {
  const root = await resolveWorkspace(workspace);
  return { root, ...(await readRoleIndex(root)) };
}

export function resolveRole(query, rows) {
  const q = String(query ?? '').trim();
  if (!q) throw appError('ROLE_UNKNOWN', '岗位参数不能为空');
  const byId = rows.find(row => row.roleId === q) || rows.find(row => row.roleId.toLowerCase() === q.toLowerCase());
  if (byId) return byId;
  const byName = rows.find(row => row.name === q);
  if (byName) return byName;
  throw appError('ROLE_UNKNOWN', `未找到岗位「${q}」，请使用 CONTEXT.md 中的 role_id 或岗位名`);
}

export function resolveRawRole(rawRole, rows) {
  const value = String(rawRole ?? '').trim();
  const byId = rows.find(row => row.roleId === value) || rows.find(row => row.roleId.toLowerCase() === value.toLowerCase());
  if (byId) return { canonicalRole: byId.name, roleId: byId.roleId };
  const byName = rows.find(row => row.name === value);
  if (byName) return { canonicalRole: byName.name, roleId: byName.roleId };
  return { canonicalRole: value, roleId: null };
}

export function internalPathFor(role) {
  const raw = String(role?.internal ?? '').trim();
  if (!raw || raw === '—' || raw === '-' || raw === '（待梳理）') return null;
  return raw.replaceAll('\\', '/');
}

export function logPathForInternal(internalPath) {
  if (!internalPath) return null;
  return internalPath.endsWith('.md')
    ? `${internalPath.slice(0, -3)}-sourcing-log.md`
    : `${internalPath}-sourcing-log.md`;
}

export async function readRoleInternal(root, role) {
  const rel = internalPathFor(role);
  if (!rel) return { path: null, text: null };
  workspacePath(root, rel);
  const text = await readTextIfExists(root, rel);
  return { path: rel, text };
}

export function extractSection(markdown, keyword) {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const start = lines.findIndex(line => /^##\s+/.test(line) && line.includes(keyword));
  if (start < 0) return '';
  const out = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join('\n').trim();
}

export function parseHotCard(markdown) {
  const section = extractSection(markdown, '当前搜索词卡片');
  const card = {
    keywords: [],
    invalidKeywords: [],
    positiveSignals: [],
    rejectPatterns: [],
    updated: '',
    found: Boolean(section)
  };
  if (!section) return card;
  const labels = [
    ['keywords', /当前有效词/],
    ['invalidKeywords', /已证无效词/],
    ['positiveSignals', /积极信号/],
    ['rejectPatterns', /拒绝模式/],
    ['updated', /最近更新/]
  ];
  for (const line of section.split(/\r?\n/)) {
    const match = line.match(/^\s*[-*]\s*(?:\*\*)?([^：:*]+?)(?:\*\*)?\s*[：:]\s*(.*)$/);
    if (!match) continue;
    const label = match[1].trim();
    const value = match[2].trim();
    const entry = labels.find(([, pattern]) => pattern.test(label));
    if (!entry) continue;
    const [key] = entry;
    if (key === 'updated') {
      const date = value.match(/\d{4}-\d{2}-\d{2}/);
      card.updated = date ? date[0] : value;
    } else {
      card[key] = splitList(value);
    }
  }
  return card;
}

export function parseTargetCompanies(markdown) {
  const match = String(markdown ?? '').match(/^\s*[-*]\s*(?:\*\*)?目标公司(?:\*\*)?\s*[：:]\s*(.*)$/m);
  if (!match) return [];
  return splitList(match[1]).map(item => item.replace(/^[〔【\[]|[〕】\]]$/g, '').trim()).filter(Boolean);
}

export function parseWorkCity(markdown) {
  // 工作城市属于岗位坐班地/寻源筛选值，单独放在「## 岗位地点」小节，不放在「硬约束」里
  const section = extractSection(markdown, '岗位地点');
  if (!section) return null;
  const labels = new Set(['工作城市', '坐班城市', '工作地点', '坐班地点', '必须坐班', '坐班要求', '坐班']);
  for (const line of section.split(/\r?\n/)) {
    let value = null;
    const labelled = line.match(/^\s*[-*]\s*(?:\*\*)?([^：:*]+?)(?:\*\*)?\s*[：:]\s*(.*)$/);
    if (labelled && labels.has(labelled[1].trim())) {
      value = labelled[2];
    } else {
      const inline = line.match(/^\s*[-*]\s*(?:必须)?坐班(?:在|于)?\s*([\u4e00-\u9fa5]{2,8})\s*(?:[（(].*)?$/);
      if (inline) value = inline[1];
    }
    if (value === null) continue;
    const cleaned = String(value)
      .replace(/\*\*/g, '')
      .replace(/[（(].*$/, '')
      .replace(/[。；;，,]+$/, '')
      .trim();
    if (!cleaned || /^[〔\[【]/.test(cleaned) || /待填写|待确认|待补充|请填写|例如/.test(cleaned)) return null;
    return cleaned;
  }
  return null;
}

function cleanHardFilterValue(raw) {
  const cleaned = String(raw ?? '')
    .replace(/\*\*/g, '')
    .replace(/[（(].*$/, '')
    .replace(/[。；;，,]+$/, '')
    .trim();
  if (!cleaned || /^[〔\[【]/.test(cleaned) || /待填写|待确认|待补充|请填写|例如/.test(cleaned)) return null;
  return cleaned;
}

export function parseHardSkills(markdown) {
  const section = extractSection(markdown, '硬约束');
  if (!section) return '';
  for (const line of section.split(/\r?\n/)) {
    const match = line.match(/^\s*[-*]\s*(?:\*\*)?硬性技能(?:\*\*)?\s*[：:]\s*(.*)$/);
    if (!match) continue;
    const value = String(match[1] ?? '').replace(/\*\*/g, '').trim();
    if (!value || /^[〔\[【]/.test(value) || /待填写|待补充|请填写|例如/.test(value)) return '';
    return value;
  }
  return '';
}

export function parseHardFilters(markdown) {
  const section = extractSection(markdown, '硬约束');
  const filters = {
    city: parseWorkCity(markdown),
    degree: null,
    experience: null,
    age: null,
    gender: null,
    active: null
  };
  if (!section) return filters;
  const fieldLabels = {
    degree: ['学历要求', '学历'],
    experience: ['经验要求', '经验'],
    age: ['年龄要求', '年龄'],
    gender: ['性别要求', '性别'],
    active: ['活跃度要求', '活跃度']
  };
  for (const line of section.split(/\r?\n/)) {
    const labelled = line.match(/^\s*[-*]\s*(?:\*\*)?([^：:*]+?)(?:\*\*)?\s*[：:]\s*(.*)$/);
    if (!labelled) continue;
    const label = labelled[1].trim();
    const field = Object.entries(fieldLabels).find(([, labels]) => labels.includes(label));
    if (!field) continue;
    filters[field[0]] = cleanHardFilterValue(labelled[2]);
  }
  return filters;
}

export function parseRoleProfile(markdown) {
  return {
    hotCard: parseHotCard(markdown),
    workCity: parseWorkCity(markdown),
    filters: parseHardFilters(markdown),
    hardSkills: parseHardSkills(markdown),
    targetCompanies: parseTargetCompanies(markdown),
    hardConstraints: extractSection(markdown, '硬约束'),
    vitalSkills: extractSection(markdown, '命脉技能'),
    referenceSignals: extractSection(markdown, '参考简历信号'),
    exclusionSignals: extractSection(markdown, '排除信号')
  };
}

export function parseLastLogDate(logText) {
  if (logText === null || logText === undefined) return null;
  let latest = null;
  for (const line of String(logText).split(/\r?\n/)) {
    const trimmed = line.trim();
    let candidate = null;
    if (trimmed.startsWith('|')) {
      const cells = splitTableRow(trimmed);
      if (cells.length && isValidDateString(cells[0])) candidate = cells[0];
    } else {
      const match = trimmed.match(/^[-*]\s*(\d{4}-\d{2}-\d{2})\b/);
      if (match && isValidDateString(match[1])) candidate = match[1];
    }
    if (candidate && (!latest || candidate > latest)) latest = candidate;
  }
  return latest;
}

/**
 * 从冷日志中按「最久未用优先、同时间按词卡顺序」选出本轮的 N 个关键词。
 * 日志里每行第 4 列是本轮关键词（顿号/逗号分隔）。
 */
export function selectRoundKeywords(keywords, logText, limit = 3) {
  const valid = [];
  const seen = new Set();
  for (const raw of keywords ?? []) {
    const keyword = String(raw ?? '').trim();
    if (!keyword || seen.has(keyword)) continue;
    seen.add(keyword);
    valid.push(keyword);
  }
  if (!valid.length || limit <= 0) return [];
  const lastUsed = new Map();
  let rowIndex = 0;
  for (const line of String(logText ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = splitTableRow(trimmed);
    if (cells.length < 4 || !isValidDateString(cells[0])) continue;
    for (const keyword of splitList(cells[3])) lastUsed.set(keyword, rowIndex);
    rowIndex++;
  }
  const ordered = valid.map((keyword, index) => ({
    keyword,
    index,
    last: lastUsed.has(keyword) ? lastUsed.get(keyword) : -1
  }));
  ordered.sort((a, b) => (a.last - b.last) || (a.index - b.index));
  return ordered.slice(0, limit).map(item => item.keyword);
}
