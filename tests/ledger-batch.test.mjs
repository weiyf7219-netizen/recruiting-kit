import assert from 'node:assert/strict';
import test from 'node:test';
import { addRole, makeWorkspace, runTool } from './helpers.mjs';

test('ledger upsert-batch: 批量新增、更新、dry-run 与校验', async t => {
  const ws = await makeWorkspace(t, 'ledger-batch');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师', keywords: ['Java后端'] });

  let result = runTool(ws, 'ledger.mjs', ['upsert-batch', '--workspace', ws], JSON.stringify([
    {
      roleId: 'ROLE-01', name: '张三', status: '初筛通过', bg: '30岁/本科',
      note: '首批', platformCandidateId: 'liepin:1', sourceDetail: 'keyword=Java后端', qualifiedAt: '2026-12-29'
    },
    { role: 'ROLE-01', name: '李四', status: '初筛不合适', bg: '31岁/本科', note: '技能不符' }
  ]));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.count, 2);
  assert.deepEqual(result.json.results.map(item => item.action), ['insert', 'insert']);
  assert.equal(result.json.results[0].row.platformCandidateId, 'liepin:1');
  assert.equal(result.json.results[0].row.sourceDetail, 'keyword=Java后端');

  let lookup = runTool(ws, 'ledger.mjs', ['lookup', '--workspace', ws, '--name', '张三', '--role', 'ROLE-01']);
  assert.equal(lookup.json.matches[0].status, '初筛通过');

  result = runTool(ws, 'ledger.mjs', ['upsert-batch', '--workspace', ws, '--dry-run'], JSON.stringify([
    { role: 'ROLE-01', name: '张三', status: '已打招呼', note: '已联系' }
  ]));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.json.dryRun, true);
  assert.equal(result.json.results[0].action, 'update');
  lookup = runTool(ws, 'ledger.mjs', ['lookup', '--workspace', ws, '--name', '张三', '--role', 'ROLE-01']);
  assert.equal(lookup.json.matches[0].status, '初筛通过', 'dry-run 不应写入');

  result = runTool(ws, 'ledger.mjs', ['upsert-batch', '--workspace', ws], JSON.stringify([
    { role: 'ROLE-01', name: '张三', status: '已打招呼' },
    { role: 'ROLE-01', name: '王五', status: '初筛通过', bg: '28岁/硕士', note: '新增' }
  ]));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.json.results.length, 2);
  lookup = runTool(ws, 'ledger.mjs', ['lookup', '--workspace', ws, '--name', '张三', '--role', 'ROLE-01']);
  assert.equal(lookup.json.matches[0].status, '已打招呼');
  lookup = runTool(ws, 'ledger.mjs', ['lookup', '--workspace', ws, '--name', '王五', '--role', 'ROLE-01']);
  assert.equal(lookup.json.matches[0].status, '初筛通过');

  const invalid = runTool(ws, 'ledger.mjs', ['upsert-batch', '--workspace', ws], JSON.stringify([
    { role: 'ROLE-01', name: '赵六', status: '不存在的状态', bg: 'x' }
  ]));
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /LEDGER_STATUS_INVALID/);
  lookup = runTool(ws, 'ledger.mjs', ['lookup', '--workspace', ws, '--name', '赵六', '--role', 'ROLE-01']);
  assert.equal(lookup.json.matches.length, 0, '校验失败不应写入');

  const malformed = runTool(ws, 'ledger.mjs', ['upsert-batch', '--workspace', ws], '{}');
  assert.notEqual(malformed.status, 0);
  assert.match(malformed.stderr, /LEDGER_INPUT_INVALID/);
});
