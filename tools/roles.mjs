import { readFile, stat } from 'node:fs/promises';
import {
  appError,
  assertKnownFlags,
  failJson,
  formatLocalDate,
  isMain,
  isValidDateString,
  outputJson,
  parseArgs,
  readTextIfExists,
  resolveWorkspace,
  withLock,
  writeTextAtomic,
  workspacePath
} from './lib.mjs';
import {
  ROLE_ID_PATTERN,
  ROLE_PRIORITIES,
  ROLE_STATUSES,
  internalPathFor,
  logPathForInternal,
  parseLastLogDate,
  parseRoleProfile,
  readRoleIndex,
  readRoleInternal,
  replaceRoleTable,
  resolveRole
} from './role-model.mjs';

const CONTEXT_MAX_BYTES = 32 * 1024;
const CONTEXT_WARN_BYTES = 16 * 1024;
const INTERNAL_WARN_BYTES = 20 * 1024;

function cleanInternal(value) {
  const text = String(value ?? '').trim().replaceAll('\\', '/');
  if (!text || text === '—' || text === '-' || text === '（待梳理）') return '';
  return text;
}

async function appendChangelog(root, line) {
  const path = 'docs/CHANGELOG.md';
  const existing = (await readTextIfExists(root, path)) ?? '# 变更日志\n';
  const prefix = existing.endsWith('\n') ? existing : `${existing}\n`;
  await writeTextAtomic(root, path, `${prefix}${line}\n`);
}

async function mutateRoles(root, mutator) {
  return withLock(root, 'context', async () => {
    const index = await readRoleIndex(root);
    const { rows, changes, result } = await mutator(index.rows);
    const nextText = replaceRoleTable(index.text, rows);
    await writeTextAtomic(root, 'CONTEXT.md', nextText);
    for (const change of changes) await appendChangelog(root, change);
    return result;
  });
}

async function listRoles(workspace) {
  const root = await resolveWorkspace(workspace);
  const index = await readRoleIndex(root);
  return { ok: true, count: index.rows.length, roles: index.rows };
}

async function upsertRole({ workspace, roleId, name, priority, status, internal, reason, date }) {
  const root = await resolveWorkspace(workspace);
  const id = String(roleId ?? '').trim();
  const roleName = String(name ?? '').trim();
  if (!ROLE_ID_PATTERN.test(id)) throw appError('ROLE_INPUT_INVALID', 'role_id 只允许 2–24 位大写字母、数字和连字符，如 ROLE-01');
  if (!roleName) throw appError('ROLE_INPUT_INVALID', '必须提供 --name');
  const nextPriority = priority === undefined ? undefined : String(priority).trim();
  if (nextPriority !== undefined && !ROLE_PRIORITIES.includes(nextPriority)) {
    throw appError('ROLE_INPUT_INVALID', `优先级只能是：${ROLE_PRIORITIES.join(' / ')}`);
  }
  const nextStatus = status === undefined ? undefined : String(status).trim();
  if (nextStatus !== undefined && !ROLE_STATUSES.includes(nextStatus)) {
    throw appError('ROLE_INPUT_INVALID', `状态只能是：${ROLE_STATUSES.join(' / ')}`);
  }
  const day = date ?? formatLocalDate();
  if (!isValidDateString(day)) throw appError('ROLE_INPUT_INVALID', '--date 必须是 YYYY-MM-DD');
  const nextInternal = internal === undefined ? undefined : cleanInternal(internal);
  const note = reason === undefined ? '' : String(reason).trim();

  return mutateRoles(root, async rows => {
    const existing = rows.find(row => row.roleId === id);
    const duplicateName = rows.find(row => row.roleId !== id && row.name === roleName);
    if (duplicateName) throw appError('ROLE_DUPLICATE_NAME', `岗位名「${roleName}」已被 ${duplicateName.roleId} 使用`);
    if (existing) {
      const previous = { ...existing };
      existing.name = roleName;
      if (nextPriority !== undefined) existing.priority = nextPriority;
      if (nextStatus !== undefined) existing.status = nextStatus;
      if (nextInternal !== undefined) existing.internal = nextInternal;
      existing.recent = [day, note].filter(Boolean).join(' ');
      const changes = [`- ${day} | ${id} ${roleName} | 更新岗位（${note || '无说明'}）`];
      return {
        rows,
        changes,
        result: { ok: true, action: 'update', role: existing, previous }
      };
    }
    const row = {
      roleId: id,
      name: roleName,
      priority: nextPriority ?? '常规',
      status: nextStatus ?? '待梳理',
      internal: nextInternal ?? '',
      recent: [day, note].filter(Boolean).join(' '),
      order: rows.length
    };
    rows.push(row);
    return {
      rows,
      changes: [`- ${day} | ${id} ${roleName} | 新建岗位（${note || '无说明'}）`],
      result: { ok: true, action: 'insert', role: row }
    };
  });
}

async function setRoleStatus({ workspace, role, status, reason, date }) {
  const root = await resolveWorkspace(workspace);
  const nextStatus = String(status ?? '').trim();
  if (!ROLE_STATUSES.includes(nextStatus)) throw appError('ROLE_INPUT_INVALID', `状态只能是：${ROLE_STATUSES.join(' / ')}`);
  const day = date ?? formatLocalDate();
  if (!isValidDateString(day)) throw appError('ROLE_INPUT_INVALID', '--date 必须是 YYYY-MM-DD');
  const note = reason === undefined ? '' : String(reason).trim();
  return mutateRoles(root, async rows => {
    const target = resolveRole(role, rows);
    const previousStatus = target.status;
    target.status = nextStatus;
    target.recent = [day, note].filter(Boolean).join(' ');
    return {
      rows,
      changes: [`- ${day} | ${target.roleId} ${target.name} | 状态：${previousStatus} → ${nextStatus}（${note || '无说明'}）`],
      result: { ok: true, action: 'set-status', previousStatus, role: target }
    };
  });
}

async function validateWorkspace(workspace) {
  const root = await resolveWorkspace(workspace);
  const errors = [];
  const warnings = [];
  const contextFile = workspacePath(root, 'CONTEXT.md');
  const contextBytes = (await readFile(contextFile)).length;
  if (contextBytes > CONTEXT_MAX_BYTES) errors.push(`CONTEXT.md 超过 ${CONTEXT_MAX_BYTES / 1024} KB`);
  else if (contextBytes > CONTEXT_WARN_BYTES) warnings.push(`CONTEXT.md 超过 ${CONTEXT_WARN_BYTES / 1024} KB，建议精简`);

  let index;
  try {
    index = await readRoleIndex(root);
  } catch (error) {
    return { ok: false, errors: [error.message], warnings, roles: [] };
  }

  const ids = new Set();
  const names = new Set();
  const roles = [];
  for (const role of index.rows) {
    const item = { roleId: role.roleId, name: role.name, status: role.status, priority: role.priority, internal: role.internal };
    if (ids.has(role.roleId)) errors.push(`role_id 重复：${role.roleId}`);
    ids.add(role.roleId);
    if (!role.name) errors.push(`${role.roleId} 缺少岗位名`);
    if (names.has(role.name)) errors.push(`岗位名重复：${role.name}`);
    names.add(role.name);
    if (!ROLE_PRIORITIES.includes(role.priority)) errors.push(`${role.roleId} 优先级无效：${role.priority}`);
    if (!ROLE_STATUSES.includes(role.status)) errors.push(`${role.roleId} 状态无效：${role.status}`);

    const internalPath = internalPathFor(role);
    if (!internalPath) {
      if (role.status !== '待梳理') errors.push(`${role.roleId} 状态为「${role.status}」但没有对内档案路径`);
      roles.push(item);
      continue;
    }
    try {
      workspacePath(root, internalPath);
    } catch (error) {
      errors.push(`${role.roleId} 对内档案路径无效：${internalPath}`);
      roles.push(item);
      continue;
    }
    const internalText = await readTextIfExists(root, internalPath);
    if (internalText === null) {
      if (role.status === '在招' || role.status === '暂停' || role.status === '待核') {
        errors.push(`${role.roleId} 对内档案不存在：${internalPath}`);
      } else {
        warnings.push(`${role.roleId} 对内档案不存在：${internalPath}`);
      }
      roles.push(item);
      continue;
    }
    const internalBytes = Buffer.byteLength(internalText, 'utf8');
    if (internalBytes > INTERNAL_WARN_BYTES) warnings.push(`${role.roleId} 对内档案超过 ${INTERNAL_WARN_BYTES / 1024} KB`);
    const profile = parseRoleProfile(internalText);
    if (!profile.hotCard.found) errors.push(`${role.roleId} 对内档案缺少「## 当前搜索词卡片」`);
    if (role.status === '在招') {
      if (!profile.hotCard.keywords.length) errors.push(`${role.roleId} 在招但没有有效搜索词`);
      if (!profile.workCity) errors.push(`${role.roleId} 在招但缺少工作城市（应在「## 岗位地点」小节写一行「- 工作城市：…」）`);
      if (!profile.targetCompanies.length) warnings.push(`${role.roleId} 未填写目标公司（mapping 会受影响）`);
      const logPath = logPathForInternal(internalPath);
      const logText = await readTextIfExists(root, logPath);
      if (logText === null) warnings.push(`${role.roleId} 缺少寻源冷日志：${logPath}`);
      item.lastSourced = parseLastLogDate(logText);
    }
    item.hotCard = {
      keywords: profile.hotCard.keywords,
      updated: profile.hotCard.updated
    };
    item.targetCompanies = profile.targetCompanies;
    roles.push(item);
  }
  return { ok: errors.length === 0, errors, warnings, roles };
}

async function rolesCLI(argv) {
  const [command, ...rest] = argv;
  if (!['list', 'upsert', 'set-status', 'validate'].includes(command)) {
    throw appError('ROLE_INPUT_INVALID', '用法：roles.mjs list|upsert|set-status|validate --workspace <目录> [参数]');
  }
  const booleans = command === 'validate' ? [] : [];
  const flags = parseArgs(rest, { booleans });
  const allowed = command === 'list' || command === 'validate'
    ? ['workspace']
    : command === 'upsert'
      ? ['workspace', 'role-id', 'name', 'priority', 'status', 'internal', 'reason', 'date']
      : ['workspace', 'role', 'status', 'reason', 'date'];
  assertKnownFlags(flags, allowed);
  if (!flags.workspace) throw appError('ROLE_INPUT_INVALID', '必须显式指定 --workspace');
  if (command === 'list') return listRoles(flags.workspace);
  if (command === 'validate') return validateWorkspace(flags.workspace);
  if (command === 'upsert') {
    if (!flags['role-id']) throw appError('ROLE_INPUT_INVALID', 'upsert 必须指定 --role-id');
    if (!flags.name) throw appError('ROLE_INPUT_INVALID', 'upsert 必须指定 --name');
    return upsertRole({
      workspace: flags.workspace,
      roleId: flags['role-id'],
      name: flags.name,
      priority: flags.priority,
      status: flags.status,
      internal: flags.internal,
      reason: flags.reason,
      date: flags.date
    });
  }
  if (!flags.role) throw appError('ROLE_INPUT_INVALID', 'set-status 必须指定 --role');
  if (!flags.status) throw appError('ROLE_INPUT_INVALID', 'set-status 必须指定 --status');
  return setRoleStatus({
    workspace: flags.workspace,
    role: flags.role,
    status: flags.status,
    reason: flags.reason,
    date: flags.date
  });
}

export { listRoles, upsertRole, setRoleStatus, validateWorkspace };

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    const result = await rolesCLI(argv);
    outputJson(result);
    if (result && result.ok === false) process.exitCode = 1;
  } catch (error) {
    failJson(error, argv);
  }
}
