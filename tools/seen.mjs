import {
  appError,
  cardIdentity,
  parseCSV,
  readTextIfExists,
  resolveWorkspace,
  serializeCSV,
  writeTextAtomic
} from './lib.mjs';

export const SEEN_PATH = 'data/seen.csv';
export const SEEN_HEADER = ['seen_at', 'role_id', 'platform', 'card_key', 'candidate_id', 'name', 'source_detail', 'verdict', 'reason'];
export const LEGACY_SEEN_HEADER = SEEN_HEADER.slice(0, 7);
export const SEEN_VERDICTS = ['card_skip', 'card_qualified', 'detail_done'];
export const SKIP_REASONS = ['city', 'degree', 'exp', 'age', 'gender', 'active', 'excluded_signal'];

function headerKind(header) {
  if (!Array.isArray(header)) return null;
  if (header.length === SEEN_HEADER.length && header.every((cell, index) => cell === SEEN_HEADER[index])) return 'current';
  if (header.length === LEGACY_SEEN_HEADER.length && header.every((cell, index) => cell === LEGACY_SEEN_HEADER[index])) return 'legacy';
  return null;
}

function normalizeCardVerdict(card, index) {
  const verdict = String(card?.verdict ?? '').trim();
  if (verdict === 'pass_to_detail') {
    throw appError('INPUT_INVALID', `第 ${index + 1} 张卡（${card?.name ?? '未命名'}）的 verdict 不能是 pass_to_detail；未实际打开详情不得写入 seen，请改为 card_skip / card_qualified / detail_done`);
  }
  if (!SEEN_VERDICTS.includes(verdict)) {
    throw appError('INPUT_INVALID', `第 ${index + 1} 张卡（${card?.name ?? '未命名'}）缺少合法 verdict，必须是 ${SEEN_VERDICTS.join(' 或 ')}`);
  }
  const reason = String(card?.reason ?? '').trim();
  if (verdict === 'card_skip') {
    if (!reason) throw appError('INPUT_INVALID', `第 ${index + 1} 张卡（${card?.name ?? '未命名'}）为 card_skip 但缺少 reason`);
    if (!SKIP_REASONS.includes(reason)) {
      throw appError('INPUT_INVALID', `第 ${index + 1} 张卡（${card?.name ?? '未命名'}）的 reason 不在固定原因码内：${SKIP_REASONS.join('/')}`);
    }
  }
  return { verdict, reason: verdict === 'card_skip' ? reason : '' };
}

export async function loadSeenRows(root, { days = 90, now = Date.now() } = {}) {
  const text = await readTextIfExists(root, SEEN_PATH);
  if (text === null) return { rows: [], active: new Map(), total: 0, legacyCount: 0 };
  let parsed;
  try {
    parsed = parseCSV(text);
  } catch (error) {
    throw appError('SEEN_FILE_INVALID', `${SEEN_PATH} 解析失败：${error.message}`);
  }
  if (!parsed.length) return { rows: [], active: new Map(), total: 0, legacyCount: 0 };
  const kind = headerKind(parsed[0]);
  if (!kind) throw appError('SEEN_FILE_INVALID', `${SEEN_PATH} 表头不符合约定`);
  const width = kind === 'legacy' ? LEGACY_SEEN_HEADER.length : SEEN_HEADER.length;
  const rows = parsed.slice(1)
    .filter(row => row.length === width)
    .map(row => (kind === 'legacy' ? [...row, '', ''] : row));
  let legacyCount = 0;
  const cutoff = Number(now) - days * 24 * 60 * 60 * 1000;
  const active = new Map();
  for (const row of rows) {
    if (!row[7]) legacyCount++;
    // 历史 pass_to_detail 只保留作审计，不再参与去重；未打开详情的卡不应挡人。
    if (row[7] === 'pass_to_detail') continue;
    const timestamp = Date.parse(row[0]);
    if (!Number.isFinite(timestamp) || timestamp < cutoff) continue;
    active.set(row[3], row);
  }
  return { rows, active, total: rows.length, legacyCount };
}

export async function markSeen({ workspace, roleId, cards, sourceDetail = '', now } = {}) {
  const root = await resolveWorkspace(workspace);
  if (!Array.isArray(cards)) throw appError('INPUT_INVALID', '输入必须是卡片数组，或包含 cards 数组的对象');
  if (!cards.length) return { ok: true, added: 0, duplicates: 0, rejected: 0, total: 0, path: SEEN_PATH };
  const verdicts = cards.map((card, index) => normalizeCardVerdict(card, index));
  const timestampDate = now ? new Date(now) : new Date();
  if (!Number.isFinite(timestampDate.getTime())) throw appError('ARGS_INVALID', '--now 必须是有效时间');
  const existing = await loadSeenRows(root, { days: 36500, now: timestampDate.getTime() });
  const byKey = new Map(existing.rows.map(row => [row[3], row]));
  let added = 0;
  let duplicates = 0;
  for (let index = 0; index < cards.length; index++) {
    const card = cards[index];
    const identity = cardIdentity(card);
    const existingRow = byKey.get(identity.seen_key);
    if (existingRow && existingRow[7] !== 'pass_to_detail') {
      duplicates++;
      continue;
    }
    const row = [
      timestampDate.toISOString(),
      String(roleId ?? card.role_id ?? card.roleId ?? ''),
      identity.platform,
      identity.seen_key,
      identity.id,
      String(card.name ?? card.candidate_name ?? '').trim(),
      String(card.source_detail ?? card.sourceDetail ?? sourceDetail ?? '').trim(),
      verdicts[index].verdict,
      verdicts[index].reason
    ];
    byKey.set(identity.seen_key, row);
    added++;
  }
  const rows = [...byKey.values()];
  await writeTextAtomic(root, SEEN_PATH, serializeCSV(SEEN_HEADER, rows, { bom: false, eol: '\r\n' }));
  return { ok: true, added, duplicates, rejected: 0, total: rows.length, path: SEEN_PATH };
}
