import { appError, assertKnownFlags, failJson, isMain, outputJson, parseArgs, readStdin } from './lib.mjs';
import { markSeen } from './seen.mjs';

function parseCardsPayload(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw appError('INPUT_INVALID', 'stdin 必须是 JSON');
  }
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.cards)) return value.cards;
  throw appError('INPUT_INVALID', '输入必须是卡片数组，或包含 cards 数组的对象');
}

export async function recordCLI(argv) {
  const flags = parseArgs(argv);
  assertKnownFlags(flags, ['workspace', 'role', 'role-id', 'source-detail', 'now']);
  if (!flags.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace');
  const role = flags.role ?? flags['role-id'];
  if (!role) throw appError('ARGS_INVALID', '必须指定 --role');
  const text = await readStdin();
  if (!text.trim()) throw appError('INPUT_INVALID', '请通过 stdin 提供卡片 JSON');
  const cards = parseCardsPayload(text);
  return markSeen({
    workspace: flags.workspace,
    roleId: role,
    cards,
    sourceDetail: flags['source-detail'] ?? '',
    now: flags.now
  });
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await recordCLI(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
