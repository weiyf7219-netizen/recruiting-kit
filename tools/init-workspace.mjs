import { copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appError, assertKnownFlags, failJson, isMain, outputJson, parseArgs, resolveWorkspace } from './lib.mjs';

const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_DIRS = ['docs', 'roles', 'data', 'runtime/reports', 'runtime/plans', 'skills', 'tools'];

async function exists(fullPath) {
  try {
    await stat(fullPath);
    return true;
  } catch {
    return false;
  }
}

async function copyTreeIfMissing(srcDir, destDir, { prefix = '', copied, skipped } = {}) {
  let entries;
  try {
    entries = await readdir(srcDir, { withFileTypes: true });
  } catch {
    return;
  }
  await mkdir(destDir, { recursive: true });
  for (const entry of entries) {
    if (entry.name === '.test-tmp' || entry.name === 'node_modules') continue;
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await copyTreeIfMissing(src, dest, { prefix: rel, copied, skipped });
      continue;
    }
    if (!entry.isFile()) continue;
    if (await exists(dest)) {
      skipped.push(rel);
      continue;
    }
    await copyFile(src, dest);
    copied.push(rel);
  }
}

export async function initWorkspace({ workspace, source = KIT_ROOT } = {}) {
  if (typeof workspace !== 'string' || !workspace.trim()) throw appError('WORKSPACE_REQUIRED', '必须显式指定 --workspace');
  const workspaceRoot = path.resolve(workspace);
  await mkdir(workspaceRoot, { recursive: true });
  const root = await resolveWorkspace(workspaceRoot);
  const kitRoot = path.resolve(source);
  const templateRoot = path.join(kitRoot, 'templates', 'workspace');
  if (!(await exists(templateRoot))) {
    if ((await exists(path.join(root, 'CONTEXT.md'))) && (await exists(path.join(root, 'skills')))) {
      return {
        ok: true,
        workspace: root,
        source: null,
        copiedCount: 0,
        skippedCount: 0,
        copied: [],
        skipped: [],
        note: '工作区已初始化；如需补缺请从 recruiting-kit 目录运行，或加 --source <recruiting-kit路径>'
      };
    }
    throw appError('KIT_SOURCE_INVALID', `未找到模板目录：${templateRoot}。请从 recruiting-kit 目录运行，或传 --source <recruiting-kit路径>`);
  }
  const copied = [];
  const skipped = [];
  for (const dir of REQUIRED_DIRS) await mkdir(path.join(root, dir), { recursive: true });
  await copyTreeIfMissing(path.join(kitRoot, 'templates', 'workspace'), root, { prefix: '', copied, skipped });
  await mkdir(path.join(root, 'skills'), { recursive: true });
  await copyTreeIfMissing(path.join(kitRoot, 'skills'), path.join(root, 'skills'), { prefix: 'skills', copied, skipped });
  await mkdir(path.join(root, 'tools'), { recursive: true });
  for (const entry of await readdir(path.join(kitRoot, 'tools'), { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.mjs')) continue;
    const dest = path.join(root, 'tools', entry.name);
    const rel = `tools/${entry.name}`;
    if (await exists(dest)) {
      skipped.push(rel);
      continue;
    }
    await copyFile(path.join(kitRoot, 'tools', entry.name), dest);
    copied.push(rel);
  }
  return {
    ok: true,
    workspace: root,
    source: kitRoot,
    copiedCount: copied.length,
    skippedCount: skipped.length,
    copied,
    skipped
  };
}

async function main(argv) {
  const flags = parseArgs(argv);
  assertKnownFlags(flags, ['workspace', 'source']);
  if (!flags.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace <新的工作区目录>');
  return initWorkspace({ workspace: flags.workspace, source: flags.source ?? KIT_ROOT });
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await main(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
