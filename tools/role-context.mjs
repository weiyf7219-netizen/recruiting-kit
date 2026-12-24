import { appError, assertKnownFlags, failJson, isMain, outputJson, parseArgs, readTextIfExists, resolveWorkspace } from './lib.mjs';
import { internalPathFor, logPathForInternal, parseLastLogDate, parseRoleProfile, readRoleIndex, readRoleInternal, resolveRole, selectRoundKeywords } from './role-model.mjs';

export async function getRoleContext(workspace, roleQuery) {
  const root = await resolveWorkspace(workspace);
  const index = await readRoleIndex(root);
  const role = resolveRole(roleQuery, index.rows);
  const internal = await readRoleInternal(root, role);
  if (!internal.text) throw appError('ROLE_INTERNAL_MISSING', `岗位「${role.roleId}」的对内档案不存在：${internalPathFor(role) ?? '未配置'}`);
  const profile = parseRoleProfile(internal.text);
  const logPath = logPathForInternal(internal.path);
  const logText = logPath ? await readTextIfExists(root, logPath) : null;
  return {
    ok: true,
    role: {
      roleId: role.roleId,
      name: role.name,
      priority: role.priority,
      status: role.status,
      internal: internal.path,
      recent: role.recent
    },
    files: {
      internal: internal.path,
      log: logPath,
      logExists: logText !== null
    },
    lastSourced: parseLastLogDate(logText),
    roundKeywords: selectRoundKeywords(profile.hotCard.keywords, logText, 3),
    workCity: profile.workCity,
    filters: profile.filters,
    hardSkills: profile.hardSkills,
    targetCompanies: profile.targetCompanies,
    hotCard: profile.hotCard,
    sections: {
      hardConstraints: profile.hardConstraints,
      hardSkills: profile.hardSkills,
      vitalSkills: profile.vitalSkills,
      referenceSignals: profile.referenceSignals,
      exclusionSignals: profile.exclusionSignals
    }
  };
}

async function main(argv) {
  const flags = parseArgs(argv);
  assertKnownFlags(flags, ['workspace', 'role', 'role-id']);
  if (!flags.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace');
  const role = flags.role ?? flags['role-id'];
  if (!role) throw appError('ARGS_INVALID', '必须指定 --role');
  return getRoleContext(flags.workspace, role);
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await main(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
