import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { addRole, KIT_ROOT, makeWorkspace, runTool, writeRoleFiles } from './helpers.mjs';

test('init workspace: copies skeleton, skills and tools; rerun is repair-only', async t => {
  const ws = await makeWorkspace(t, 'init');
  const context = await readFile(path.join(ws, 'CONTEXT.md'), 'utf8');
  assert.match(context, /\| role_id \| 岗位 \| 优先级 \| 状态 \| 对内档案 \| 最近变更 \|/);
  const ledger = await readFile(path.join(ws, 'data', 'ledger.csv'), 'utf8');
  assert.match(ledger, /^序号,姓名,应聘岗位,现职\/背景,评级,状态,来源轮次,简历路径,备注,platform_candidate_id,source_detail,qualified_at,beisen_sync_id,beisen_pushed_at/);
  assert.ok(runTool(ws, 'ledger.mjs', ['statuses', '--workspace', ws]).json.statuses.some(s => s.status === '已收藏'));

  const validate = runTool(ws, 'roles.mjs', ['validate', '--workspace', ws]);
  assert.equal(validate.status, 0);
  assert.equal(validate.json.ok, true);
  assert.equal(validate.json.roles.length, 0);

  const rerun = runTool(ws, 'init-workspace.mjs', ['--workspace', ws, '--source', KIT_ROOT]);
  assert.equal(rerun.status, 0);
  assert.equal(rerun.json.copiedCount, 0);
  assert.ok(rerun.json.skippedCount > 0);
});

test('roles: upsert, set-status, internal pointer and validate', async t => {
  const ws = await makeWorkspace(t, 'roles');
  let result = runTool(ws, 'roles.mjs', [
    'upsert', '--workspace', ws, '--role-id', 'ROLE-01', '--name', '后端工程师',
    '--priority', '常规', '--status', '待梳理', '--reason', '初始化登记', '--date', '2026-12-17'
  ]);
  assert.equal(result.status, 0);
  assert.equal(result.json.action, 'insert');

  let validate = runTool(ws, 'roles.mjs', ['validate', '--workspace', ws]);
  assert.equal(validate.json.ok, true);

  // 改成在招但还没写对内档案，校验应报错
  result = runTool(ws, 'roles.mjs', ['set-status', '--workspace', ws, '--role', 'ROLE-01', '--status', '在招', '--reason', '急招', '--date', '2026-12-17']);
  assert.equal(result.status, 0);
  validate = runTool(ws, 'roles.mjs', ['validate', '--workspace', ws]);
  assert.equal(validate.json.ok, false);
  assert.ok(validate.json.errors.some(error => error.includes('没有对内档案路径')));

  await writeRoleFiles(ws, { slug: 'backend', name: '后端工程师', logDates: [] });
  result = runTool(ws, 'roles.mjs', [
    'upsert', '--workspace', ws, '--role-id', 'ROLE-01', '--name', '后端工程师',
    '--priority', '急岗', '--status', '在招', '--internal', 'roles/backend.md', '--reason', '完成梳理', '--date', '2026-12-18'
  ]);
  assert.equal(result.status, 0);
  assert.equal(result.json.action, 'update');
  assert.equal(result.json.role.priority, '急岗');

  validate = runTool(ws, 'roles.mjs', ['validate', '--workspace', ws]);
  assert.equal(validate.status, 0);
  assert.equal(validate.json.ok, true, JSON.stringify(validate.json.errors));
  assert.equal(validate.json.roles[0].status, '在招');

  const list = runTool(ws, 'roles.mjs', ['list', '--workspace', ws]);
  assert.equal(list.json.count, 1);
  const context = await readFile(path.join(ws, 'CONTEXT.md'), 'utf8');
  assert.match(context, /\| ROLE-01 \| 后端工程师 \| 急岗 \| 在招 \| roles\/backend\.md \|/);
  const changelog = await readFile(path.join(ws, 'docs', 'CHANGELOG.md'), 'utf8');
  assert.match(changelog, /新建岗位/);
  assert.match(changelog, /状态：待梳理 → 在招/);
  assert.match(changelog, /更新岗位/);
});

test('roles validate: active role without keywords or hot card fails', async t => {
  const ws = await makeWorkspace(t, 'validate');
  await addRole(ws, { id: 'ROLE-01', name: '无词岗位', slug: 'nokw', emptyKeywords: true });
  let validate = runTool(ws, 'roles.mjs', ['validate', '--workspace', ws]);
  assert.equal(validate.json.ok, false);
  assert.ok(validate.json.errors.some(error => error.includes('没有有效搜索词')));

  const ws2 = await makeWorkspace(t, 'validate2');
  await addRole(ws2, { id: 'ROLE-01', name: '坏档案', slug: 'bad' });
  await writeFile(path.join(ws2, 'roles', 'bad.md'), '# 缺搜索词卡\n\n只有正文\n', 'utf8');
  validate = runTool(ws2, 'roles.mjs', ['validate', '--workspace', ws2]);
  assert.equal(validate.json.ok, false);
  assert.ok(validate.json.errors.some(error => error.includes('缺少「## 当前搜索词卡片」')));
});

test('ledger: insert, lookup, update, extension columns, dry-run and terminal guard', async t => {
  const ws = await makeWorkspace(t, 'ledger');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师', slug: 'backend' });

  let result = runTool(ws, 'ledger.mjs', [
    'upsert', '--workspace', ws, '--role', 'ROLE-01', '--name', '张三', '--status', '待初筛',
    '--bg', '某厂后端 5 年', '--rating', '⭐⭐', '--round', '20261217寻源', '--note', '初步符合',
    '--platform-candidate-id', 'boss:abc', '--source-detail', 'keyword=Java后端', '--dry-run'
  ]);
  assert.equal(result.status, 0);
  assert.equal(result.json.action, 'insert');
  assert.equal(result.json.dryRun, true);
  assert.equal(result.json.row.sourceDetail, 'keyword=Java后端');
  assert.equal((await readFile(path.join(ws, 'data', 'ledger.csv'), 'utf8')).trim().split(/\r?\n/).length, 1);

  result = runTool(ws, 'ledger.mjs', [
    'upsert', '--workspace', ws, '--role-id', 'ROLE-01', '--name', '张三', '--status', '待初筛',
    '--bg', '某厂后端 5 年', '--round', '20261217寻源', '--note', '初步符合',
    '--platform-candidate-id', 'boss:abc', '--source-detail', 'keyword=Java后端'
  ]);
  assert.equal(result.status, 0);
  assert.equal(result.json.action, 'insert');
  assert.ok(typeof result.json.backup === 'string' && result.json.backup.startsWith('runtime/backups/'));

  let lookup = runTool(ws, 'ledger.mjs', ['lookup', '--workspace', ws, '--name', '张']);
  assert.equal(lookup.json.count, 1);
  assert.equal(lookup.json.matches[0].roleId, 'ROLE-01');
  assert.equal(lookup.json.matches[0].status, '待初筛');
  assert.equal(lookup.json.hasTerminalOrContacted, false);

  result = runTool(ws, 'ledger.mjs', [
    'upsert', '--workspace', ws, '--role', '后端工程师', '--name', '张三', '--status', '已收藏',
    '--note', '收藏成功', '--qualified-at', '2026-12-17'
  ]);
  assert.equal(result.status, 0);
  assert.equal(result.json.action, 'update');
  assert.equal(result.json.previousStatus, '待初筛');
  assert.equal(result.json.row.note, '初步符合；收藏成功');
  assert.equal(result.json.row.qualifiedAt, '2026-12-17');
  assert.equal(result.json.row.platformCandidateId, 'boss:abc');
  assert.ok(result.json.backup);

  result = runTool(ws, 'ledger.mjs', [
    'upsert', '--workspace', ws, '--role', 'ROLE-01', '--name', '张三', '--status', '已排除', '--note', '不合适'
  ]);
  assert.equal(result.status, 0);
  assert.equal(result.json.terminal, true);

  const blocked = runTool(ws, 'ledger.mjs', [
    'upsert', '--workspace', ws, '--role', 'ROLE-01', '--name', '张三', '--status', '已打招呼', '--note', '不应覆盖'
  ]);
  assert.equal(blocked.status, 3);
  assert.match(blocked.stderr, /LEDGER_TERMINAL_BLOCKED/);

  const forced = runTool(ws, 'ledger.mjs', [
    'upsert', '--workspace', ws, '--role', 'ROLE-01', '--name', '张三', '--status', '已打招呼', '--note', '人工确认覆盖', '--force-update'
  ]);
  assert.equal(forced.status, 0);

  const badStatus = runTool(ws, 'ledger.mjs', [
    'upsert', '--workspace', ws, '--role', 'ROLE-01', '--name', '李四', '--status', '随便写', '--bg', 'x'
  ]);
  assert.notEqual(badStatus.status, 0);
  assert.match(badStatus.stderr, /LEDGER_STATUS_INVALID/);

  const csv = await readFile(path.join(ws, 'data', 'ledger.csv'), 'utf8');
  const lines = csv.trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /platform_candidate_id/);
  assert.match(lines[1], /^1,张三,后端工程师,某厂后端 5 年/);
});
