import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  appError,
  assertKnownFlags,
  failJson,
  isMain,
  outputJson,
  parseArgs,
  parseCSV,
  readStdin,
  readTextIfExists,
  resolveWorkspace,
  serializeCSV,
  withLock,
  writeTextAtomic,
  workspacePath
} from './lib.mjs';
import { readRoleIndex, resolveRawRole, resolveRole, ROLE_ID_PATTERN } from './role-model.mjs';

export const LEDGER_COLUMNS = ['序号', '姓名', '应聘岗位', '现职/背景', '评级', '状态', '来源轮次', '简历路径', '备注'];
export const LEDGER_EXTENSION_COLUMNS = ['platform_candidate_id', 'source_detail', 'qualified_at', 'beisen_sync_id', 'beisen_pushed_at'];
export const LEDGER_FULL_COLUMNS = [...LEDGER_COLUMNS, ...LEDGER_EXTENSION_COLUMNS];
export const LEDGER_PATH = 'data/ledger.csv';

export const STAGES = [
  { id: 'screen', label: '待初筛', statuses: ['未初筛', '待初筛'] },
  { id: 'contact', label: '待沟通', statuses: ['初筛通过', '已收藏'] },
  { id: 'talking', label: '沟通中', statuses: ['已打招呼', '已回复'] },
  { id: 'decision', label: '待决策', statuses: ['待确认', '观望'] },
  { id: 'interview', label: '面试', statuses: ['已约谈', '面试中'] },
  { id: 'offer', label: 'Offer', statuses: ['offer', '已发offer', '已接受offer'] },
  { id: 'joined', label: '入职', statuses: ['入职', '已入职'] },
  { id: 'ended', label: '已结束', statuses: ['初筛不合适', '已拒', '已排除'] }
];
export const CANONICAL_STATUSES = STAGES.flatMap(stage => stage.statuses);
export const TERMINAL_STAGES = ['ended', 'joined'];
const CONTACTED_STAGES = new Set(['talking', 'decision', 'interview', 'offer', ...TERMINAL_STAGES]);
const statusStage = new Map(STAGES.flatMap(stage => stage.statuses.map(status => [status.toLowerCase(), stage.id])));

export function stageForStatus(status) {
  return statusStage.get(String(status ?? '').trim().toLowerCase()) ?? 'unclassified';
}

function normalizeName(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function detectFormat(text) {
  const bom = text.length > 0 && text.charCodeAt(0) === 0xfeff;
  const firstNewline = text.indexOf('\n');
  const eol = firstNewline > 0 && text[firstNewline - 1] === '\r' ? '\r\n' : '\n';
  return { bom, eol };
}

async function readLedger(root) {
  const file = workspacePath(root, LEDGER_PATH);
  const text = await readTextIfExists(root, LEDGER_PATH);
  if (text === null) {
    return { exists: false, columns: LEDGER_FULL_COLUMNS, rows: [], bom: false, eol: '\r\n', file };
  }
  const { bom, eol } = detectFormat(text);
  let parsed;
  try {
    parsed = parseCSV(text);
  } catch (error) {
    throw appError('LEDGER_CSV_INVALID', error.message);
  }
  if (!parsed.length) throw appError('LEDGER_CSV_INVALID', '台账缺少表头');
  const header = parsed[0].map(cell => cell.trim());
  const headerKey = header.join(',');
  let columns;
  if (headerKey === LEDGER_FULL_COLUMNS.join(',')) columns = LEDGER_FULL_COLUMNS;
  else if (headerKey === LEDGER_COLUMNS.join(',')) columns = LEDGER_COLUMNS;
  else throw appError('LEDGER_CSV_INVALID', '台账表头不符合约定（9 列或 9+5 列）');
  const rows = parsed.slice(1).map((cells, index) => {
    if (cells.length !== columns.length) {
      throw appError('LEDGER_CSV_INVALID', `台账第 ${index + 2} 行不是 ${columns.length} 列`);
    }
    if (!cells[1].trim() || !cells[2].trim()) {
      throw appError('LEDGER_CSV_INVALID', `台账第 ${index + 2} 行缺少姓名或应聘岗位`);
    }
    return cells;
  });
  return { exists: true, columns, rows, bom, eol, file };
}

function formatRow(cells, rowNum, index = 0) {
  const rawRole = cells[2].trim();
  return {
    index,
    rowNum,
    seq: cells[0].trim(),
    name: cells[1].trim(),
    rawRole,
    bg: cells[3].trim(),
    rating: cells[4].trim(),
    status: cells[5].trim(),
    stage: stageForStatus(cells[5].trim()),
    terminal: TERMINAL_STAGES.includes(stageForStatus(cells[5].trim())),
    round: cells[6].trim(),
    resume: cells[7].trim(),
    note: cells[8].trim(),
    platformCandidateId: (cells[9] ?? '').trim(),
    sourceDetail: (cells[10] ?? '').trim(),
    qualifiedAt: (cells[11] ?? '').trim(),
    beisenSyncId: (cells[12] ?? '').trim(),
    beisenPushedAt: (cells[13] ?? '').trim()
  };
}

async function roleIndex(root) {
  return readRoleIndex(root);
}

export async function listStatuses(workspace) {
  await resolveWorkspace(workspace);
  return {
    ok: true,
    statuses: CANONICAL_STATUSES.map(status => {
      const stage = stageForStatus(status);
      return { status, stage, terminal: TERMINAL_STAGES.includes(stage) };
    })
  };
}

export async function lookupCandidates({ workspace, name, role } = {}) {
  const root = await resolveWorkspace(workspace);
  const nameQuery = typeof name === 'string' && name.trim() ? name.trim() : null;
  const roleQuery = typeof role === 'string' && role.trim() ? role.trim() : null;
  if (!nameQuery && !roleQuery) throw appError('LEDGER_INPUT_INVALID', 'lookup 必须至少提供 --name 或 --role');
  const index = await roleIndex(root);
  const targetRole = roleQuery ? resolveRole(roleQuery, index.rows) : null;
  const ledger = await readLedger(root);
  const normalizedQuery = nameQuery ? normalizeName(nameQuery) : null;
  const matches = [];
  for (let i = 0; i < ledger.rows.length; i++) {
    const item = formatRow(ledger.rows[i], i + 2, i);
    const resolved = resolveRawRole(item.rawRole, index.rows);
    item.canonicalRole = resolved.canonicalRole;
    item.roleId = resolved.roleId;
    if (normalizedQuery && !normalizeName(item.name).includes(normalizedQuery)) continue;
    if (targetRole && resolved.canonicalRole !== targetRole.name) continue;
    matches.push(item);
  }
  return {
    ok: true,
    query: {
      name: nameQuery,
      roleId: targetRole?.roleId ?? null,
      canonicalRole: targetRole?.name ?? null
    },
    count: matches.length,
    hasTerminalOrContacted: matches.some(item => item.terminal || CONTACTED_STAGES.has(item.stage)),
    matches
  };
}

export async function upsertCandidate({
  workspace,
  role,
  name,
  status,
  bg,
  rating,
  round,
  resume,
  note,
  replaceNote = false,
  forceUpdate = false,
  dryRun = false,
  platformCandidateId,
  sourceDetail,
  qualifiedAt,
  beisenSyncId,
  beisenPushedAt
} = {}) {
  const root = await resolveWorkspace(workspace);
  const candidateName = typeof name === 'string' ? name.trim() : '';
  if (!candidateName) throw appError('LEDGER_INPUT_INVALID', '必须提供非空候选人姓名 (--name)');
  const trimmedStatus = typeof status === 'string' ? status.trim() : '';
  if (!CANONICAL_STATUSES.includes(trimmedStatus)) {
    throw appError(
      'LEDGER_STATUS_INVALID',
      `无效状态「${trimmedStatus}」，请使用标准状态（${CANONICAL_STATUSES.join('、')}），细节写入 --note`
    );
  }
  const index = await roleIndex(root);
  const targetRole = resolveRole(role, index.rows);

  const optionalString = value => (value === undefined || value === null ? undefined : String(value).trim());
  const nextBg = optionalString(bg);
  const nextRating = optionalString(rating);
  const nextRound = optionalString(round);
  const nextResume = optionalString(resume);
  const nextNote = optionalString(note);
  const nextPlatformCandidateId = optionalString(platformCandidateId);
  if (nextPlatformCandidateId && !/^(boss|liepin|zhaopin|51job):\S+$/i.test(nextPlatformCandidateId)) {
    throw appError(
      'LEDGER_PLATFORM_ID_INVALID',
      `platform_candidate_id 必须带平台前缀（boss:/liepin:/zhaopin:/51job:）：收到「${nextPlatformCandidateId}」；推荐页无 ID 时留空或写 <平台>:recommend:<hash>`
    );
  }
  const nextSourceDetail = optionalString(sourceDetail);
  const nextQualifiedAt = optionalString(qualifiedAt);
  const nextBeisenSyncId = optionalString(beisenSyncId);
  const nextBeisenPushedAt = optionalString(beisenPushedAt);
  const extensionValues = [nextPlatformCandidateId, nextSourceDetail, nextQualifiedAt, nextBeisenSyncId, nextBeisenPushedAt];
  const hasExtensionInput = extensionValues.some(value => value !== undefined);

  const execute = async () => {
    const ledger = await readLedger(root);
    const sameRoleMatches = [];
    const otherRoleMatches = [];

    for (let i = 0; i < ledger.rows.length; i++) {
      const cells = ledger.rows[i];
      const formatted = formatRow(cells, i + 2, i);
      if (formatted.name !== candidateName) continue;
      const resolved = resolveRawRole(formatted.rawRole, index.rows);
      if (resolved.canonicalRole === targetRole.name) {
        sameRoleMatches.push({ index: i, cells, formatted });
      } else {
        otherRoleMatches.push({
          name: formatted.name,
          rawRole: formatted.rawRole,
          canonicalRole: resolved.canonicalRole,
          status: formatted.status
        });
      }
    }

    if (sameRoleMatches.length > 1) {
      throw appError(
        'LEDGER_DUPLICATE_EXISTS',
        `台账中已存在 ${sameRoleMatches.length} 条「${candidateName} / ${targetRole.name}」重复记录，请先人工核对合并`,
        2
      );
    }

    const useFullColumns = ledger.columns.length === LEDGER_FULL_COLUMNS.length || hasExtensionInput;
    const nextColumns = useFullColumns ? LEDGER_FULL_COLUMNS : LEDGER_COLUMNS;
    let action;
    let nextRow;
    let targetRowNum;
    let previousStatus = null;
    let nextRows;

    if (sameRoleMatches.length === 1) {
      action = 'update';
      const match = sameRoleMatches[0];
      const prev = match.cells;
      previousStatus = match.formatted.status;
      if (match.formatted.terminal && !forceUpdate) {
        throw appError(
          'LEDGER_TERMINAL_BLOCKED',
          `候选人「${candidateName}」当前处于终态「${previousStatus}」，已阻止覆盖；如确需修改请传 --force-update`,
          3
        );
      }
      let mergedNote = prev[8];
      if (nextNote !== undefined) {
        if (replaceNote || !prev[8].trim()) mergedNote = nextNote;
        else if (nextNote) mergedNote = `${prev[8]}；${nextNote}`;
      }
      const baseRow = [
        prev[0],
        prev[1].trim(),
        prev[2],
        nextBg !== undefined ? nextBg : prev[3],
        nextRating !== undefined ? nextRating : prev[4],
        trimmedStatus,
        nextRound !== undefined ? nextRound : prev[6],
        nextResume !== undefined ? nextResume : prev[7],
        mergedNote
      ];
      const prevExt = prev.length === LEDGER_FULL_COLUMNS.length ? prev.slice(9) : ['', '', '', '', ''];
      const nextExt = [
        nextPlatformCandidateId !== undefined ? nextPlatformCandidateId : prevExt[0],
        nextSourceDetail !== undefined ? nextSourceDetail : prevExt[1],
        nextQualifiedAt !== undefined ? nextQualifiedAt : prevExt[2],
        nextBeisenSyncId !== undefined ? nextBeisenSyncId : prevExt[3],
        nextBeisenPushedAt !== undefined ? nextBeisenPushedAt : prevExt[4]
      ];
      nextRow = useFullColumns ? [...baseRow, ...nextExt] : baseRow;
      targetRowNum = match.formatted.rowNum;
      nextRows = ledger.rows.map((row, index) => {
        if (index === match.index) return nextRow;
        return useFullColumns && row.length !== LEDGER_FULL_COLUMNS.length ? [...row, '', '', '', '', ''] : row;
      });
    } else {
      action = 'insert';
      if (!nextBg) throw appError('LEDGER_INPUT_INVALID', '新增候选人必须提供 --bg（现职/背景）');
      let maxSeq = 0;
      for (const row of ledger.rows) {
        const value = Number.parseInt(row[0].trim(), 10);
        if (Number.isSafeInteger(value) && value > maxSeq) maxSeq = value;
      }
      const seq = String(maxSeq + 1);
      const baseRow = [
        seq,
        candidateName,
        targetRole.name,
        nextBg,
        nextRating ?? '',
        trimmedStatus,
        nextRound ?? '',
        nextResume ?? '',
        nextNote ?? ''
      ];
      const ext = [
        nextPlatformCandidateId ?? '',
        nextSourceDetail ?? '',
        nextQualifiedAt ?? '',
        nextBeisenSyncId ?? '',
        nextBeisenPushedAt ?? ''
      ];
      nextRow = useFullColumns ? [...baseRow, ...ext] : baseRow;
      targetRowNum = ledger.rows.length + 2;
      const normalized = ledger.rows.map(row => (useFullColumns && row.length !== LEDGER_FULL_COLUMNS.length ? [...row, '', '', '', '', ''] : row));
      nextRows = [...normalized, nextRow];
    }

    const nextText = serializeCSV(nextColumns, nextRows, { bom: ledger.bom, eol: ledger.eol });
    let verified;
    try {
      verified = parseCSV(nextText);
    } catch (error) {
      throw appError('LEDGER_CSV_VERIFY_FAILED', `写入前 CSV 校验失败：${error.message}`, 5);
    }
    const exact = verified.length === nextRows.length + 1 &&
      verified.every((row, i) => row.length === nextColumns.length && row.every((cell, j) => cell === (i === 0 ? nextColumns[j] : nextRows[i - 1][j])));
    if (!exact) throw appError('LEDGER_CSV_VERIFY_FAILED', '写入前 CSV 校验发现内容不一致，已中止写入', 5);

    const stage = stageForStatus(trimmedStatus);
    const result = {
      ok: true,
      dryRun: Boolean(dryRun),
      action,
      rowNum: targetRowNum,
      seq: nextRow[0].trim(),
      name: nextRow[1].trim(),
      rawRole: nextRow[2].trim(),
      roleId: targetRole.roleId,
      canonicalRole: targetRole.name,
      previousStatus,
      status: trimmedStatus,
      stage,
      terminal: TERMINAL_STAGES.includes(stage),
      row: {
        seq: nextRow[0],
        name: nextRow[1],
        rawRole: nextRow[2],
        bg: nextRow[3],
        rating: nextRow[4],
        status: nextRow[5],
        round: nextRow[6],
        resume: nextRow[7],
        note: nextRow[8],
        platformCandidateId: nextRow[9] ?? '',
        sourceDetail: nextRow[10] ?? '',
        qualifiedAt: nextRow[11] ?? '',
        beisenSyncId: nextRow[12] ?? '',
        beisenPushedAt: nextRow[13] ?? ''
      },
      otherRoleMatches,
      backup: null,
      totalRows: nextRows.length
    };

    if (dryRun) return result;

    if (ledger.exists) {
      const original = await readFile(ledger.file);
      const backupDir = path.join(root, 'runtime', 'backups');
      await mkdir(backupDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFile = path.join(backupDir, `ledger-${stamp}-${randomUUID()}.csv`);
      await writeFile(backupFile, original);
      result.backup = path.relative(root, backupFile).split(path.sep).join('/');
    }
    await writeTextAtomic(root, LEDGER_PATH, nextText);
    return result;
  };

  if (dryRun) return execute();
  return withLock(root, 'ledger', execute);
}

function normalizeBatchItem(item, index) {
  const label = `第 ${index + 1} 条`;
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw appError('LEDGER_INPUT_INVALID', `${label}必须是对象`);
  }
  const pick = (...keys) => keys.map(key => item[key]).find(value => value !== undefined);
  const role = pick('role', 'roleId', 'role_id', 'role-id');
  const name = pick('name');
  const status = pick('status');
  if (role === undefined || role === null || !String(role).trim()) throw appError('LEDGER_INPUT_INVALID', `${label}缺少 role/roleId`);
  if (name === undefined || name === null || !String(name).trim()) throw appError('LEDGER_INPUT_INVALID', `${label}缺少 name`);
  if (status === undefined || status === null || !String(status).trim()) throw appError('LEDGER_INPUT_INVALID', `${label}缺少 status`);
  const trimmedStatus = String(status).trim();
  if (!CANONICAL_STATUSES.includes(trimmedStatus)) {
    throw appError(
      'LEDGER_STATUS_INVALID',
      `${label}：无效状态「${trimmedStatus}」，请使用标准状态（${CANONICAL_STATUSES.join('、')}），细节写入 note`
    );
  }
  return {
    role: String(role).trim(),
    name: String(name).trim(),
    status: trimmedStatus,
    bg: pick('bg'),
    rating: pick('rating'),
    round: pick('round'),
    resume: pick('resume'),
    note: pick('note'),
    platformCandidateId: pick('platformCandidateId', 'platform_candidate_id', 'platform-candidate-id'),
    sourceDetail: pick('sourceDetail', 'source_detail', 'source-detail'),
    qualifiedAt: pick('qualifiedAt', 'qualified_at', 'qualified-at'),
    beisenSyncId: pick('beisenSyncId', 'beisen_sync_id', 'beisen-sync-id'),
    beisenPushedAt: pick('beisenPushedAt', 'beisen_pushed_at', 'beisen-pushed-at'),
    replaceNote: Boolean(pick('replaceNote', 'replace_note', 'replace-note')),
    forceUpdate: Boolean(pick('forceUpdate', 'force_update', 'force-update'))
  };
}

export async function upsertCandidatesBatch({ workspace, items, dryRun = false } = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw appError('LEDGER_INPUT_INVALID', 'upsert-batch 需要非空 JSON 数组');
  }
  const normalized = items.map(normalizeBatchItem);
  const results = [];
  for (const item of normalized) {
    results.push(await upsertCandidate({ workspace, ...item, dryRun: Boolean(dryRun) }));
  }
  return { ok: true, count: results.length, dryRun: Boolean(dryRun), results };
}

const VALUE_FLAGS = {
  statuses: ['workspace'],
  lookup: ['workspace', 'name', 'role', 'role-id'],
  upsert: [
    'workspace', 'role', 'role-id', 'name', 'status', 'bg', 'rating', 'round', 'resume', 'note',
    'platform-candidate-id', 'source-detail', 'qualified-at', 'beisen-sync-id', 'beisen-pushed-at'
  ],
  'upsert-batch': ['workspace']
};
const BOOL_FLAGS = {
  statuses: [],
  lookup: [],
  upsert: ['replace-note', 'force-update', 'dry-run'],
  'upsert-batch': ['dry-run']
};

export async function ledgerCLI(argv) {
  const [command, ...rest] = argv;
  if (!VALUE_FLAGS[command]) throw appError('LEDGER_INPUT_INVALID', '用法：ledger.mjs statuses|lookup|upsert|upsert-batch --workspace <目录> [参数]');
  const flags = parseArgs(rest, { booleans: BOOL_FLAGS[command] });
  assertKnownFlags(flags, [...VALUE_FLAGS[command], ...BOOL_FLAGS[command]]);
  if (!flags.workspace) throw appError('LEDGER_INPUT_INVALID', '必须显式指定 --workspace');
  if (flags.role !== undefined && flags['role-id'] !== undefined) {
    throw appError('LEDGER_INPUT_INVALID', '不能同时指定 --role 和 --role-id');
  }
  const role = flags.role ?? flags['role-id'];
  if (command === 'statuses') return listStatuses(flags.workspace);
  if (command === 'lookup') return lookupCandidates({ workspace: flags.workspace, name: flags.name, role });
  if (command === 'upsert-batch') {
    const text = await readStdin();
    if (!text.trim()) throw appError('LEDGER_INPUT_INVALID', 'upsert-batch 请通过 stdin 提供 JSON 数组');
    let items;
    try {
      items = JSON.parse(text);
    } catch {
      throw appError('LEDGER_INPUT_INVALID', 'upsert-batch 的 stdin 必须是合法 JSON 数组');
    }
    return upsertCandidatesBatch({ workspace: flags.workspace, items, dryRun: Boolean(flags['dry-run']) });
  }
  if (command === 'upsert') {
    if (!role) throw appError('LEDGER_INPUT_INVALID', 'upsert 必须指定 --role 或 --role-id');
    if (!flags.name) throw appError('LEDGER_INPUT_INVALID', 'upsert 必须指定 --name');
    if (!flags.status) throw appError('LEDGER_INPUT_INVALID', 'upsert 必须指定 --status');
    return upsertCandidate({
      workspace: flags.workspace,
      role,
      name: flags.name,
      status: flags.status,
      bg: flags.bg,
      rating: flags.rating,
      round: flags.round,
      resume: flags.resume,
      note: flags.note,
      platformCandidateId: flags['platform-candidate-id'],
      sourceDetail: flags['source-detail'],
      qualifiedAt: flags['qualified-at'],
      beisenSyncId: flags['beisen-sync-id'],
      beisenPushedAt: flags['beisen-pushed-at'],
      replaceNote: Boolean(flags['replace-note']),
      forceUpdate: Boolean(flags['force-update']),
      dryRun: Boolean(flags['dry-run'])
    });
  }
  throw appError('LEDGER_INPUT_INVALID', `未知子命令：${command ?? ''}`);
}

export { ROLE_ID_PATTERN };

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await ledgerCLI(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
