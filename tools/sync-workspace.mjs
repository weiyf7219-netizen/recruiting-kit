import { copyFile, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appError, assertKnownFlags, failJson, isMain, outputJson, parseArgs, resolveWorkspace } from './lib.mjs';

const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SYNC_DIRS = ['skills', 'tools'];
const TEMPLATE_FILES = ['AGENTS.md', 'roles/_role-template.md', 'roles/_sourcing-log-template.md'];

async function pathKind(fullPath) {
  try {
    const info = await stat(fullPath);
    if (info.isFile()) return 'file';
    if (info.isDirectory()) return 'dir';
    return 'other';
  } catch {
    return null;
  }
}

async function listFiles(dir, prefix = '') {
  const kind = await pathKind(dir);
  if (kind !== 'dir') return [];
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.test-tmp') continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listFiles(full, rel)));
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

async function sameContent(a, b) {
  try {
    const [left, right] = await Promise.all([readFile(a), readFile(b)]);
    return left.equals(right);
  } catch {
    return false;
  }
}

export async function syncWorkspace({ workspace, source = KIT_ROOT, apply = false } = {}) {
  if (typeof workspace !== 'string' || !workspace.trim()) throw appError('WORKSPACE_REQUIRED', '必须显式指定 --workspace');
  const root = await resolveWorkspace(path.resolve(workspace));
  const kitRoot = path.resolve(source);
  if (kitRoot === root) {
    throw appError('SOURCE_INVALID', '同步源不能是工作区自身；请用 recruiting-kit/tools/sync-workspace.mjs 运行，或传 --source <recruiting-kit 路径>');
  }
  const missing = [];
  const changed = [];
  const extra = [];
  const copied = [];

  for (const dirName of SYNC_DIRS) {
    const kitDir = path.join(kitRoot, dirName);
    const wsDir = path.join(root, dirName);
    const kitFiles = await listFiles(kitDir);
    const kitSet = new Set(kitFiles);
    for (const rel of kitFiles) {
      const destRel = `${dirName}/${rel}`;
      const src = path.join(kitDir, rel);
      const dest = path.join(wsDir, rel);
      const destKind = await pathKind(dest);
      if (destKind === null) {
        missing.push(destRel);
        if (apply) {
          await mkdir(path.dirname(dest), { recursive: true });
          await copyFile(src, dest);
          copied.push(destRel);
        }
        continue;
      }
      if (destKind !== 'file' || !(await sameContent(src, dest))) {
        changed.push(destRel);
        if (apply) {
          await copyFile(src, dest);
          copied.push(destRel);
        }
      }
    }
    const wsFiles = await listFiles(wsDir);
    for (const rel of wsFiles) {
      if (!kitSet.has(rel)) extra.push(`${dirName}/${rel}`);
    }
  }

  for (const rel of TEMPLATE_FILES) {
    const src = path.join(kitRoot, 'templates', 'workspace', rel);
    const dest = path.join(root, rel);
    const destKind = await pathKind(dest);
    if (destKind === null) {
      missing.push(rel);
      if (apply) {
        await mkdir(path.dirname(dest), { recursive: true });
        await copyFile(src, dest);
        copied.push(rel);
      }
      continue;
    }
    if (destKind !== 'file' || !(await sameContent(src, dest))) {
      changed.push(rel);
      if (apply) {
        await copyFile(src, dest);
        copied.push(rel);
      }
    }
  }

  return {
    ok: true,
    workspace: root,
    source: kitRoot,
    apply,
    drift: missing.length + changed.length > 0,
    missing,
    changed,
    extra,
    copied
  };
}

async function main(argv) {
  const flags = parseArgs(argv, { booleans: ['apply'] });
  assertKnownFlags(flags, ['workspace', 'source', 'apply']);
  if (!flags.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace <工作区目录>');
  return syncWorkspace({
    workspace: String(flags.workspace),
    source: flags.source ?? KIT_ROOT,
    apply: Boolean(flags.apply)
  });
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await main(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
