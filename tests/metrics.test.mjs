import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { addRole, makeWorkspace, runTool } from './helpers.mjs';

const LEDGER_HEADER = '序号,姓名,应聘岗位,现职/背景,评级,状态,来源轮次,简历路径,备注,platform_candidate_id,source_detail,qualified_at,beisen_sync_id,beisen_pushed_at';

function ledgerLine(seq, name, status, round, pid, source, qualifiedAt = '') {
  return [seq, name, '后端工程师', '背景', '', status, round, '', '', pid, source, qualifiedAt, '', ''].join(',');
}

test('metrics: 只读生成看板，按渠道/岗位/平台/关键词统计', async t => {
  const ws = await makeWorkspace(t, 'metrics');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师' });

  const ledger = [
    LEDGER_HEADER,
    ledgerLine(1, '张三', '初筛通过', '20261220收件', 'boss:abc', 'inbox', '2026-12-20'),
    ledgerLine(2, '李四', '初筛不合适', '20261220收件', 'zhaopin:def', 'inbox'),
    ledgerLine(3, '王五', '已打招呼', '20261221寻源', '51job:ghi', 'keyword=Java后端', '2026-12-21'),
    ledgerLine(4, '赵六', '已收藏', '20261221寻源', '', 'recommend', '2026-12-21'),
    ledgerLine(5, '孙七', '初筛通过', '20261222寻源', '', 'keyword=Go', '2026-12-22'),
    ledgerLine(6, '周八', '待确认', '20261222收件', 'liepin:jkl', 'inbox')
  ].join('\r\n') + '\r\n';
  await writeFile(path.join(ws, 'data', 'ledger.csv'), ledger, 'utf8');

  const seen = [
    'seen_at,role_id,platform,card_key,candidate_id,name,source_detail,verdict,reason',
    '2026-12-21T03:00:00.000Z,ROLE-01,51job,51job:ghi,ghi,王五,keyword=Java后端,detail_done,',
    '2026-12-21T03:00:00.000Z,ROLE-01,51job,51job:xxx,x,陈九,keyword=Java后端,card_skip,degree',
    '2026-12-22T03:00:00.000Z,ROLE-01,liepin,liepin:jkl,jkl,孙七,keyword=Go,detail_done,',
    '2026-12-22T04:00:00.000Z,ROLE-01,boss,boss:weak:aaaa,aaaa,赵六,recommend,detail_done,'
  ].join('\r\n') + '\r\n';
  await writeFile(path.join(ws, 'data', 'seen.csv'), seen, 'utf8');

  const result = runTool(ws, 'metrics.mjs', ['--workspace', ws, '--json']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.out, 'runtime/board/board.html');

  const html = await readFile(path.join(ws, 'runtime', 'board', 'board.html'), 'utf8');
  assert.match(html, /招聘数据看板/);
  assert.match(html, /metrics-data/);

  const metrics = JSON.parse(await readFile(path.join(ws, 'runtime', 'board', 'board.json'), 'utf8'));
  const sum = (rows, fn) => rows.reduce((acc, row) => acc + fn(row), 0);
  assert.equal(sum(metrics.days, r => r.total), 6);
  assert.equal(sum(metrics.days, r => r.qualified), 4);
  const received = metrics.days.filter(r => r.channel === '收件');
  const sourced = metrics.days.filter(r => r.channel === '寻源');
  assert.equal(sum(received, r => r.total), 3);
  assert.equal(sum(received, r => r.qualified), 1);
  assert.equal(sum(sourced, r => r.total), 3);
  assert.equal(sum(sourced, r => r.qualified), 3);

  // 平台：id 前缀 4 条、recommend 归 boss 1 条、seen 回填 liepin 1 条
  assert.deepEqual(metrics.health.platformSource, { id: 4, recommend: 1, seen: 1, inferred: 0, unknown: 0 });
  assert.equal(metrics.health.unknownPlatform, 0);
  assert.equal(metrics.health.decisionRows, 1);
  assert.equal(metrics.pending.length, 1);
  assert.equal(metrics.pending[0].name, '周八');
  assert.equal(metrics.toScreen.length, 0);

  const java = metrics.keywords.find(k => k.kind === 'keyword' && k.keyword === 'Java后端');
  assert.equal(java.scanned, 2);
  assert.equal(java.ledgerTotal, 1);
  assert.equal(java.qualified, 1);
  const go = metrics.keywords.find(k => k.kind === 'keyword' && k.keyword === 'Go');
  assert.equal(go.scanned, 1);
  assert.equal(go.qualified, 1);
  const recommends = metrics.keywords.filter(k => k.kind === 'recommend');
  assert.ok(recommends.length >= 1);
  assert.ok(recommends.every(k => k.platform === 'boss'));
  assert.equal(recommends.reduce((s, k) => s + k.scanned, 0), 1);
  assert.equal(recommends.reduce((s, k) => s + k.qualified, 0), 1);
});

test('metrics: 姓名带括号备注时按 岗位+去括号姓名+关键词+日期 唯一平台推断', async t => {
  const ws = await makeWorkspace(t, 'metrics-infer');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师' });

  const ledger = [
    LEDGER_HEADER,
    ledgerLine(1, '王五（某公司）', '初筛通过', '20261221寻源', '', 'keyword=Java后端', '2026-12-21')
  ].join('\r\n') + '\r\n';
  await writeFile(path.join(ws, 'data', 'ledger.csv'), ledger, 'utf8');
  const seen = [
    'seen_at,role_id,platform,card_key,candidate_id,name,source_detail,verdict,reason',
    '2026-12-21T03:00:00.000Z,ROLE-01,51job,51job:w1,w1,王五,keyword=Java后端,detail_done,'
  ].join('\r\n') + '\r\n';
  await writeFile(path.join(ws, 'data', 'seen.csv'), seen, 'utf8');

  const result = runTool(ws, 'metrics.mjs', ['--workspace', ws, '--json']);
  assert.equal(result.status, 0, result.stderr);
  const metrics = JSON.parse(await readFile(path.join(ws, 'runtime', 'board', 'board.json'), 'utf8'));
  assert.equal(metrics.health.platformSource.inferred, 1);
  assert.equal(metrics.health.unknownPlatform, 0);
  assert.equal(metrics.days[0].platform, '51job');
});

test('ledger: platform_candidate_id 必须带平台前缀', async t => {
  const ws = await makeWorkspace(t, 'pid-prefix');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师' });
  const baseArgs = ['upsert', '--workspace', ws, '--role', 'ROLE-01', '--name', '张三', '--status', '待初筛', '--bg', '背景'];

  const bare = runTool(ws, 'ledger.mjs', [...baseArgs, '--platform-candidate-id', 'abc123']);
  assert.notEqual(bare.status, 0);
  assert.match(bare.stderr, /LEDGER_PLATFORM_ID_INVALID/);

  const ok = runTool(ws, 'ledger.mjs', [...baseArgs, '--platform-candidate-id', 'boss:abc123']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.json.row.platformCandidateId, 'boss:abc123');
});
