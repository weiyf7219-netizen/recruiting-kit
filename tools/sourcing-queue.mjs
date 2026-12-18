import {
  appError,
  assertKnownFlags,
  daysBetweenDates,
  failJson,
  formatLocalDate,
  isMain,
  isValidDateString,
  outputJson,
  parseArgs,
  readTextIfExists,
  resolveWorkspace
} from './lib.mjs';
import {
  internalPathFor,
  logPathForInternal,
  parseLastLogDate,
  parseRoleProfile,
  readRoleIndex,
  readRoleInternal,
  selectRoundKeywords
} from './role-model.mjs';

const PRIORITY_RANK = { '最高': 0, '急岗': 0, '常规': 1, '低': 2 };

export async function analyzeRoleCandidates(workspace, { date } = {}) {
  const root = await resolveWorkspace(workspace);
  const today = date ?? formatLocalDate();
  if (!isValidDateString(today)) throw appError('ARGS_INVALID', '--date 必须是 YYYY-MM-DD');
  const index = await readRoleIndex(root);

  const candidates = [];
  const skipped = [];
  for (const role of index.rows) {
    const skip = reason => skipped.push({ roleId: role.roleId, name: role.name, priority: role.priority, reason });
    if (role.status !== '在招') {
      skip('not_active');
      continue;
    }
    const rank = PRIORITY_RANK[role.priority];
    if (rank === undefined) {
      skip('priority_not_schedulable');
      continue;
    }
    const internal = await readRoleInternal(root, role);
    if (!internal.text) {
      skip('internal_missing');
      continue;
    }
    const profile = parseRoleProfile(internal.text);
    if (!profile.hotCard.keywords.length) {
      skip('no_keywords');
      continue;
    }
    const logPath = logPathForInternal(internal.path);
    const logText = logPath ? await readTextIfExists(root, logPath) : null;
    const lastSourced = parseLastLogDate(logText);
    const warnings = [];
    if (lastSourced === today) warnings.push('sourced_today');
    if (rank === 2 && lastSourced && daysBetweenDates(today, lastSourced) < 7) warnings.push('low_priority_recent');
    candidates.push({
      roleId: role.roleId,
      name: role.name,
      priority: role.priority,
      internal: internalPathFor(role),
      lastSourced,
      order: role.order,
      keywords: profile.hotCard.keywords,
      roundKeywords: selectRoundKeywords(profile.hotCard.keywords, logText, 3),
      workCity: profile.workCity,
      filters: profile.filters,
      targetCompanies: profile.targetCompanies,
      warnings
    });
  }

  candidates.sort((a, b) => {
    const rankA = PRIORITY_RANK[a.priority];
    const rankB = PRIORITY_RANK[b.priority];
    if (rankA !== rankB) return rankA - rankB;
    if (a.lastSourced !== b.lastSourced) {
      if (!a.lastSourced) return -1;
      if (!b.lastSourced) return 1;
      return a.lastSourced.localeCompare(b.lastSourced);
    }
    return a.order - b.order;
  });

  return { root, today, candidates, skipped };
}

export async function computeQueue(workspace, { limit = 5, date } = {}) {
  const max = Number(limit);
  if (!Number.isInteger(max) || max < 1 || max > 5) throw appError('ARGS_INVALID', '--limit 必须是 1–5 的整数（每批最多 5 个岗位）');
  const { today, candidates, skipped } = await analyzeRoleCandidates(workspace, { date });

  const eligible = [];
  for (const candidate of candidates) {
    if (candidate.warnings.includes('sourced_today')) {
      skipped.push({ roleId: candidate.roleId, name: candidate.name, priority: candidate.priority, reason: 'sourced_today' });
      continue;
    }
    if (candidate.warnings.includes('low_priority_recent')) {
      skipped.push({ roleId: candidate.roleId, name: candidate.name, priority: candidate.priority, reason: 'low_priority_recent' });
      continue;
    }
    eligible.push(candidate);
  }

  const queue = eligible.slice(0, max).map(({ order, warnings, ...item }, indexInBatch) => ({
    batchIndex: indexInBatch + 1,
    ...item
  }));
  return {
    ok: true,
    date: today,
    limit: max,
    eligibleTotal: eligible.length,
    queueCount: queue.length,
    remainingEligible: eligible.length - queue.length,
    queue,
    skipped,
    note: queue.length < eligible.length ? '完成本批并写冷日志后，再运行本命令取下一批；同一天已寻源的岗位会自动排除' : '本批已覆盖当前可排岗位'
  };
}

async function main(argv) {
  const flags = parseArgs(argv);
  assertKnownFlags(flags, ['workspace', 'limit', 'date']);
  if (!flags.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace');
  return computeQueue(flags.workspace, { limit: flags.limit ?? 5, date: flags.date });
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await main(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
