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
  readStdin,
  readTextIfExists,
  resolveWorkspace,
  writeTextAtomic
} from './lib.mjs';
import {
  logPathForInternal,
  parseLastLogDate,
  parseRoleProfile,
  readRoleIndex,
  readRoleInternal,
  resolveRole,
  selectRoundKeywords
} from './role-model.mjs';
import { analyzeRoleCandidates } from './sourcing-queue.mjs';

const MAX_ROLES = 5;
const MAX_KEYWORDS_PER_ROLE = 3;
const DEFAULT_GREET_TARGET = 10;
const DEFAULT_BOSS_FAVORITE_TARGET = 10;
const FILTER_KEYS = ['city', 'degree', 'experience', 'age', 'gender', 'active'];
const DEFAULT_PLATFORMS = ['boss', 'liepin', 'zhaopin', '51job'];
const PLATFORM_OPTIONS = [
  { id: 'boss', label: 'BOSS' },
  { id: 'liepin', label: '猎聘' },
  { id: 'zhaopin', label: '智联' },
  { id: '51job', label: '前程' }
];
const PLATFORM_ALIASES = new Map([
  ['boss', 'boss'],
  ['liepin', 'liepin'],
  ['猎聘', 'liepin'],
  ['zhaopin', 'zhaopin'],
  ['智联', 'zhaopin'],
  ['51job', '51job'],
  ['前程', '51job'],
  ['前程无忧', '51job']
]);
const WARNING_LABELS = {
  sourced_today: '今日已寻过',
  low_priority_recent: '低优先级 7 天内已寻过'
};

function warningTexts(warnings) {
  return warnings.map(code => WARNING_LABELS[code] ?? code);
}

function normalizePlatforms(raw) {
  if (raw === undefined || raw === null) {
    return { platforms: [...DEFAULT_PLATFORMS], edited: false };
  }
  if (!Array.isArray(raw)) {
    throw appError('PLAN_INVALID', 'platforms 必须是字符串数组，如 ["boss","zhaopin"]');
  }
  if (!raw.length) throw appError('PLAN_INVALID', '至少选择 1 个平台');
  const selected = new Set();
  const unknown = [];
  for (const item of raw) {
    const key = String(item ?? '').trim().toLowerCase();
    if (!key) continue;
    const normalized = PLATFORM_ALIASES.get(key);
    if (!normalized) {
      unknown.push(String(item ?? '').trim() || '(空)');
      continue;
    }
    selected.add(normalized);
  }
  if (unknown.length) {
    throw appError('PLAN_INVALID', `platforms 含不支持的平台：${unknown.join('、')}；可选：${DEFAULT_PLATFORMS.join('、')}`);
  }
  if (!selected.size) throw appError('PLAN_INVALID', '至少选择 1 个平台');
  const platforms = DEFAULT_PLATFORMS.filter(id => selected.has(id));
  return { platforms, edited: JSON.stringify(platforms) !== JSON.stringify(DEFAULT_PLATFORMS) };
}

export async function getPlanDraft(workspace, { date } = {}) {
  const { today, candidates, skipped } = await analyzeRoleCandidates(workspace, { date });
  let suggestedCount = 0;
  const roles = candidates.map(candidate => {
    const eligible = candidate.warnings.length === 0;
    const suggested = eligible && suggestedCount < MAX_ROLES;
    if (suggested) suggestedCount++;
    return {
      roleId: candidate.roleId,
      name: candidate.name,
      priority: candidate.priority,
      internal: candidate.internal,
      lastSourced: candidate.lastSourced,
      suggested,
      warnings: candidate.warnings,
      warningTexts: warningTexts(candidate.warnings),
      defaultKeywords: candidate.roundKeywords,
      keywords: candidate.keywords,
      workCity: candidate.workCity,
      filters: candidate.filters,
      targetCompanies: candidate.targetCompanies,
      greetTarget: Object.fromEntries(DEFAULT_PLATFORMS.map(platform => [platform, DEFAULT_GREET_TARGET])),
      bossFavoriteTarget: DEFAULT_BOSS_FAVORITE_TARGET
    };
  });
  // 推荐岗位置前，方便对话里展示；其余保留脚本的优先级/冷日志排序
  roles.sort((a, b) => Number(b.suggested) - Number(a.suggested));
  return {
    ok: true,
    mode: 'draft',
    date: today,
    platforms: [...DEFAULT_PLATFORMS],
    platformOptions: PLATFORM_OPTIONS.map(option => ({ ...option })),
    rules: { maxRoles: MAX_ROLES, maxKeywordsPerRole: MAX_KEYWORDS_PER_ROLE },
    suggestedCount,
    suggestedRoleIds: roles.filter(role => role.suggested).map(role => role.roleId),
    roles,
    unavailable: skipped.filter(item => item.reason !== 'not_active'),
    note: '这是寻源计划草案。必须在对话中交给用户确认/修改本轮 platforms 和 roles；每岗 greetTarget 为每岗×各平台目标成功打招呼数（默认各 10），bossFavoriteTarget 为每岗 BOSS 搜索页目标成功收藏数（默认 10）；目标是计划目标，不是平台限额。用户确认后把最终 platforms 和 roles 通过 stdin JSON 传给 sourcing-plan.mjs confirm。用户取消则不执行 confirm、不搜索、不写日志。'
  };
}

function parsePlanPayload(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw appError('INPUT_INVALID', 'stdin 必须是 JSON');
  }
  if (Array.isArray(value)) return { roles: value };
  if (value && Array.isArray(value.roles)) return value;
  throw appError('INPUT_INVALID', '输入必须是 { roles: [...] } 或岗位选择数组');
}

function normalizeKeywords(raw, defaultKeywords) {
  if (raw === undefined || raw === null) {
    if (!defaultKeywords.length) throw appError('PLAN_INVALID', '该岗位没有可用的默认搜索词，请至少提供 1 个关键词');
    return { keywords: defaultKeywords, edited: false };
  }
  if (!Array.isArray(raw)) throw appError('PLAN_INVALID', '每个岗位的 keywords 必须是字符串数组');
  const keywords = [];
  const seen = new Set();
  for (const item of raw) {
    const keyword = String(item ?? '').trim();
    if (!keyword || seen.has(keyword)) continue;
    seen.add(keyword);
    keywords.push(keyword);
  }
  if (!keywords.length) throw appError('PLAN_INVALID', '每个岗位至少需要 1 个关键词');
  if (keywords.length > MAX_KEYWORDS_PER_ROLE) {
    throw appError('PLAN_INVALID', `每个岗位最多 ${MAX_KEYWORDS_PER_ROLE} 个关键词，当前有 ${keywords.length} 个`);
  }
  const edited = keywords.length !== defaultKeywords.length || keywords.some((keyword, index) => keyword !== defaultKeywords[index]);
  return { keywords, edited };
}

function normalizeFilters(raw, defaults) {
  const base = {};
  for (const key of FILTER_KEYS) base[key] = defaults[key] ?? null;
  if (raw === undefined || raw === null) return { filters: { ...base }, edited: false };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw appError('PLAN_INVALID', '每个岗位的 filters 必须是对象，如 { "city": "广州", "active": "近30日活跃" }');
  }
  const unknown = Object.keys(raw).filter(key => !FILTER_KEYS.includes(key));
  if (unknown.length) throw appError('PLAN_INVALID', `filters 含不支持的键：${unknown.join('、')}`);
  const filters = { ...base };
  for (const key of FILTER_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key] === null || raw[key] === undefined ? '' : String(raw[key]).trim();
    if (key === 'city' && !value) throw appError('PLAN_INVALID', 'filters.city 不能为空；明确全国不限请写「不限」');
    filters[key] = value || null;
  }
  if (!filters.city) throw appError('PLAN_INVALID', '缺少城市：filters.city 不能为空；明确全国不限请写「不限」');
  return { filters, edited: JSON.stringify(filters) !== JSON.stringify(base) };
}

function normalizePositiveInt(raw, label, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isInteger(value) || value <= 0) {
    throw appError('PLAN_INVALID', `${label} 必须是正整数`);
  }
  return value;
}

function normalizeGreetTarget(raw) {
  const defaults = Object.fromEntries(DEFAULT_PLATFORMS.map(platform => [platform, DEFAULT_GREET_TARGET]));
  if (raw === undefined || raw === null) return { greetTarget: defaults, edited: false };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw appError('PLAN_INVALID', 'greetTarget 必须是按平台的对象，如 { "boss": 10, "liepin": 10, "zhaopin": 10, "51job": 10 }');
  }
  const greetTarget = { ...defaults };
  for (const [rawKey, rawValue] of Object.entries(raw)) {
    const platform = PLATFORM_ALIASES.get(String(rawKey).trim().toLowerCase());
    if (!platform) throw appError('PLAN_INVALID', `greetTarget 含不支持的平台：${rawKey}`);
    greetTarget[platform] = normalizePositiveInt(rawValue, `greetTarget.${platform}`, DEFAULT_GREET_TARGET);
  }
  return { greetTarget, edited: JSON.stringify(greetTarget) !== JSON.stringify(defaults) };
}

function normalizeBossFavoriteTarget(raw) {
  const value = normalizePositiveInt(raw, 'bossFavoriteTarget', DEFAULT_BOSS_FAVORITE_TARGET);
  return { bossFavoriteTarget: value, edited: value !== DEFAULT_BOSS_FAVORITE_TARGET };
}

export async function confirmPlan(workspace, { date, roles, platforms } = {}) {
  const root = await resolveWorkspace(workspace);
  const today = date ?? formatLocalDate();
  if (!isValidDateString(today)) throw appError('ARGS_INVALID', '--date 必须是 YYYY-MM-DD');
  if (!Array.isArray(roles) || roles.length === 0) throw appError('PLAN_INVALID', '至少选择 1 个要寻源的岗位');
  if (roles.length > MAX_ROLES) throw appError('PLAN_INVALID', `每批最多选择 ${MAX_ROLES} 个岗位，当前有 ${roles.length} 个`);
  const platformSelection = normalizePlatforms(platforms);

  const index = await readRoleIndex(root);
  const confirmedRoles = [];
  const usedRoleIds = new Set();

  for (const selection of roles) {
    const rawRole = typeof selection === 'string' ? selection : selection?.roleId;
    if (!rawRole || !String(rawRole).trim()) throw appError('PLAN_INVALID', '每个岗位选择必须包含 roleId');
    const role = resolveRole(String(rawRole), index.rows);
    if (usedRoleIds.has(role.roleId)) throw appError('PLAN_INVALID', `岗位「${role.roleId}」被重复选择`);
    usedRoleIds.add(role.roleId);
    if (role.status !== '在招') throw appError('PLAN_INVALID', `岗位「${role.roleId}」不是在招状态（当前：${role.status}）`);

    const internal = await readRoleInternal(root, role);
    if (!internal.text) throw appError('PLAN_INVALID', `岗位「${role.roleId}」缺少对内档案：${role.internal || '未配置'}`);
    const profile = parseRoleProfile(internal.text);
    if (!profile.hotCard.keywords.length) throw appError('PLAN_INVALID', `岗位「${role.roleId}」没有有效搜索词，不能加入寻源计划`);
    if (!profile.workCity) {
      throw appError('PLAN_INVALID', `岗位「${role.roleId}」缺少工作城市：请在 ${internal.path} 的「岗位地点」小节中补一行「- 工作城市：深圳」（明确全国不限才写「不限」）`);
    }

    const logPath = logPathForInternal(internal.path);
    const logText = logPath ? await readTextIfExists(root, logPath) : null;
    const lastSourced = parseLastLogDate(logText);
    const defaultKeywords = selectRoundKeywords(profile.hotCard.keywords, logText, MAX_KEYWORDS_PER_ROLE);
    const rawKeywords = typeof selection === 'string' ? undefined : selection?.keywords;
    const { keywords, edited } = normalizeKeywords(rawKeywords, defaultKeywords);
    const defaults = { ...profile.filters, city: profile.workCity };
    const rawFilters = typeof selection === 'string' ? undefined : selection?.filters;
    const { filters, edited: filtersEdited } = normalizeFilters(rawFilters, defaults);
    const rawGreetTarget = typeof selection === 'string' ? undefined : selection?.greetTarget;
    const { greetTarget, edited: greetTargetEdited } = normalizeGreetTarget(rawGreetTarget);
    const rawBossFavoriteTarget = typeof selection === 'string' ? undefined : selection?.bossFavoriteTarget;
    const { bossFavoriteTarget, edited: bossFavoriteTargetEdited } = normalizeBossFavoriteTarget(rawBossFavoriteTarget);

    const warnings = [];
    if (lastSourced === today) warnings.push('sourced_today');
    if (role.priority === '低' && lastSourced && daysBetweenDates(today, lastSourced) < 7) warnings.push('low_priority_recent');

    confirmedRoles.push({
      roleId: role.roleId,
      name: role.name,
      priority: role.priority,
      internal: internal.path,
      lastSourced,
      keywords,
      defaultKeywords,
      workCity: filters.city,
      filters,
      keywordsEdited: edited,
      filtersEdited,
      greetTarget,
      greetTargetEdited,
      bossFavoriteTarget,
      bossFavoriteTargetEdited,
      warnings,
      warningTexts: warningTexts(warnings)
    });
  }

  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[-:.TZ]/g, '').slice(0, 15);
  const planId = `${today.replaceAll('-', '')}-${stamp}-${Math.random().toString(16).slice(2, 8)}`;
  const planPath = `runtime/plans/sourcing-${planId}.json`;
  const plan = {
    schemaVersion: 1,
    planId,
    createdAt,
    date: today,
    rules: { maxRoles: MAX_ROLES, maxKeywordsPerRole: MAX_KEYWORDS_PER_ROLE },
    platforms: platformSelection.platforms,
    platformCount: platformSelection.platforms.length,
    roleCount: confirmedRoles.length,
    roles: confirmedRoles
  };
  await writeTextAtomic(root, planPath, `${JSON.stringify(plan, null, 2)}\n`);

  const warnings = confirmedRoles.flatMap(role =>
    role.warnings.map(code => ({ roleId: role.roleId, code, text: WARNING_LABELS[code] ?? code }))
  );
  return {
    ok: true,
    mode: 'confirmed',
    planId,
    planPath,
    date: today,
    rules: plan.rules,
    platforms: platformSelection.platforms,
    platformsEdited: platformSelection.edited,
    platformCount: platformSelection.platforms.length,
    roleCount: confirmedRoles.length,
    roles: confirmedRoles,
    warnings,
    note: '计划已保存。请严格按 platforms 中的平台及固定顺序（BOSS→猎聘→智联→51job）执行，严格按 roles 顺序、roles[].keywords、roles[].filters、roles[].greetTarget 和 roles[].bossFavoriteTarget 执行（一套 filters 应用到所有选中平台，各平台只取自身支持的字段，见 SKILL 第 3 节）；greetTarget 按岗位×平台统计成功打招呼数，bossFavoriteTarget 只统计每岗 BOSS 搜索页成功收藏数且不计入 greetTarget.boss，两个目标独立计数、各自达标后停止该岗该平台后续处理；未选中的平台不调用；不要再用 roundKeywords 或自动队列改岗位/改词/改筛选；完成后写台账、seen、冷日志和摘要。'
  };
}

async function planCLI(argv) {
  const [command, ...rest] = argv;
  if (!['draft', 'confirm'].includes(command)) {
    throw appError('ARGS_INVALID', '用法：sourcing-plan.mjs draft|confirm --workspace <目录> [--date YYYY-MM-DD]');
  }
  const flags = parseArgs(rest);
  assertKnownFlags(flags, ['workspace', 'date']);
  if (!flags.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace');
  if (command === 'draft') return getPlanDraft(flags.workspace, { date: flags.date });
  const text = await readStdin();
  if (!text.trim()) throw appError('INPUT_INVALID', 'confirm 需要通过 stdin 提供 JSON：{ "platforms": ["boss","zhaopin"], "roles": [{ "roleId": "...", "keywords": ["..."] }] }');
  const payload = parsePlanPayload(text);
  return confirmPlan(flags.workspace, { date: flags.date ?? payload.date, roles: payload.roles, platforms: payload.platforms });
}

export { MAX_ROLES, MAX_KEYWORDS_PER_ROLE, DEFAULT_PLATFORMS, PLATFORM_OPTIONS };

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await planCLI(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
