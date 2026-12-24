import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { addRole, makeWorkspace, runTool } from './helpers.mjs';

test('sourcing-queue: priority, cold-log age, low-priority 7-day rule, today exclusion and limit', async t => {
  const ws = await makeWorkspace(t, 'queue');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', logDates: [] });
  await addRole(ws, { id: 'ROLE-B', name: 'B岗', priority: '急岗', slug: 'b', logDates: ['2026-12-10'] });
  await addRole(ws, { id: 'ROLE-C', name: 'C岗', priority: '常规', slug: 'c', logDates: ['2026-12-01'] });
  await addRole(ws, { id: 'ROLE-D', name: 'D岗', priority: '常规', slug: 'd', logDates: [] });
  await addRole(ws, { id: 'ROLE-E', name: 'E岗', priority: '常规', slug: 'e', logDates: ['2026-12-17'] });
  await addRole(ws, { id: 'ROLE-F', name: 'F岗', priority: '低', slug: 'f', logDates: ['2026-12-15'] });
  await addRole(ws, { id: 'ROLE-G', name: 'G岗', priority: '低', slug: 'g', logDates: ['2026-12-01'] });
  await addRole(ws, { id: 'ROLE-H', name: 'H岗', priority: '常规', slug: 'h', logDates: [] });
  await addRole(ws, { id: 'ROLE-I', name: 'I岗', priority: '常规', slug: 'i', emptyKeywords: true });
  await addRole(ws, { id: 'ROLE-J', name: 'J岗', priority: '常规', slug: 'j', status: '暂停' });
  await addRole(ws, { id: 'ROLE-K', name: 'K岗', priority: '常规', slug: 'k', status: '待梳理', writeFiles: false });

  let result = runTool(ws, 'sourcing-queue.mjs', ['--workspace', ws, '--date', '2026-12-17', '--limit', '5']);
  assert.equal(result.status, 0, result.stderr);
  const queue = result.json;
  assert.equal(queue.eligibleTotal, 6);
  assert.equal(queue.queueCount, 5);
  assert.equal(queue.remainingEligible, 1);
  assert.deepEqual(queue.queue.map(item => item.roleId), ['ROLE-A', 'ROLE-B', 'ROLE-D', 'ROLE-H', 'ROLE-C']);
  assert.deepEqual(queue.queue[0].keywords, ['Java后端', '高并发']);
  assert.deepEqual(queue.queue[0].roundKeywords, ['Java后端', '高并发']);
  assert.deepEqual(queue.queue[1].roundKeywords, ['高并发', 'Java后端']);
  assert.equal(queue.queue[0].batchIndex, 1);
  assert.equal(queue.queue[4].batchIndex, 5);

  const skipReasons = Object.fromEntries(queue.skipped.map(item => [item.roleId, item.reason]));
  assert.equal(skipReasons['ROLE-E'], 'sourced_today');
  assert.equal(skipReasons['ROLE-F'], 'low_priority_recent');
  assert.equal(skipReasons['ROLE-I'], 'no_keywords');
  assert.equal(skipReasons['ROLE-J'], 'not_active');
  assert.equal(skipReasons['ROLE-K'], 'not_active');

  const tooMany = runTool(ws, 'sourcing-queue.mjs', ['--workspace', ws, '--date', '2026-12-17', '--limit', '6']);
  assert.notEqual(tooMany.status, 0);
  assert.match(tooMany.stderr, /每批最多 5 个岗位/);

  // 同一天已寻源的岗位被排除：把 ROLE-A 写一行今天的日志，再取队列
  const logPath = path.join(ws, 'roles', 'a-sourcing-log.md');
  const log = await readFile(logPath, 'utf8');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(logPath, `${log}| 2026-12-17 | R2 | boss | Java后端 | 5 | 1 | 0 | 无 | 测试 |\n`, 'utf8');
  result = runTool(ws, 'sourcing-queue.mjs', ['--workspace', ws, '--date', '2026-12-17', '--limit', '5']);
  assert.equal(result.json.queueCount, 5);
  assert.deepEqual(result.json.queue.map(item => item.roleId), ['ROLE-B', 'ROLE-D', 'ROLE-H', 'ROLE-C', 'ROLE-G']);
  assert.ok(!result.json.queue.some(item => item.roleId === 'ROLE-A'));
  assert.equal(result.json.skipped.find(item => item.roleId === 'ROLE-A').reason, 'sourced_today');
});

test('sourcing-queue: low priority becomes eligible after 7 days', async t => {
  const ws = await makeWorkspace(t, 'low');
  await addRole(ws, { id: 'ROLE-L', name: '低优先级岗', priority: '低', slug: 'l', logDates: ['2026-12-01'] });
  const result = runTool(ws, 'sourcing-queue.mjs', ['--workspace', ws, '--date', '2026-12-05', '--limit', '5']);
  assert.equal(result.json.queueCount, 0);
  assert.equal(result.json.skipped[0].reason, 'low_priority_recent');
  const later = runTool(ws, 'sourcing-queue.mjs', ['--workspace', ws, '--date', '2026-12-08', '--limit', '5']);
  assert.equal(later.json.queueCount, 1);
});

test('role-context parses hot card, target companies, sections and last sourcing date', async t => {
  const ws = await makeWorkspace(t, 'context');
  await addRole(ws, {
    id: 'ROLE-01', name: '后端工程师', slug: 'backend', keywords: ['Java后端', '高并发', 'Go'],
    target: '字节跳动（别名：字节、ByteDance）、腾讯（别名：鹅厂）', logDates: ['2026-12-10', '2026-12-17'], logKeywordText: 'Java后端、高并发'
  });
  const result = runTool(ws, 'role-context.mjs', ['--workspace', ws, '--role', '后端工程师']);
  assert.equal(result.status, 0, result.stderr);
  const context = result.json;
  assert.equal(context.role.roleId, 'ROLE-01');
  assert.equal(context.files.log, 'roles/backend-sourcing-log.md');
  assert.equal(context.files.logExists, true);
  assert.equal(context.lastSourced, '2026-12-17');
  assert.deepEqual(context.hotCard.keywords, ['Java后端', '高并发', 'Go']);
  assert.equal(context.workCity, '深圳');
  assert.equal(context.filters.city, '深圳');
  assert.deepEqual(context.roundKeywords, ['Go', 'Java后端', '高并发']);
  assert.deepEqual(context.hotCard.positiveSignals, ['开源项目']);
  assert.deepEqual(context.hotCard.rejectPatterns, ['外包驻场']);
  assert.equal(context.hotCard.updated, '2026-12-17');
  assert.deepEqual(context.targetCompanies, ['字节跳动（别名：字节、ByteDance）', '腾讯（别名：鹅厂）']);
  assert.match(context.sections.hardConstraints, /5 年以上经验/);
  assert.equal(context.hardSkills, '5 年以上经验');
  assert.equal(context.sections.hardSkills, '5 年以上经验');
  assert.match(context.sections.vitalSkills, /高并发/);
});

test('seen: filter and record use data/seen.csv and dedupe strong + weak identities', async t => {
  const ws = await makeWorkspace(t, 'seen');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师', slug: 'backend' });

  const cards = [
    { platform: 'boss', platformCandidateId: 'c1', name: '张三', job: '后端', company: 'A' },
    { platform: 'boss', resume_id: 'r2', name: '李四', job: '后端', company: 'B' },
    { platform: 'liepin', id: 'l3', name: '王五', job: '后端', company: 'C' },
    { platform: 'boss', name: '赵六', job: '后端', company: 'D' }
  ];
  let result = runTool(ws, 'filter.mjs', ['--workspace', ws, '--now', '2026-12-17T00:00:00Z'], JSON.stringify(cards));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.input_count, 4);
  assert.equal(result.json.new_count, 4);
  assert.equal(result.json.filtered_count, 0);
  assert.equal(result.json.cards[0].seen_key, 'boss:c1');
  assert.equal(result.json.cards[0].id_quality, 'strong');
  assert.equal(result.json.cards[1].seen_key, 'boss:r2');
  assert.equal(result.json.cards[2].seen_key, 'liepin:l3');
  assert.equal(result.json.cards[3].id_quality, 'weak');

  result = runTool(ws, 'record.mjs', [
    '--workspace', ws, '--role', 'ROLE-01', '--source-detail', 'keyword=Java后端', '--now', '2026-12-17T00:00:00Z'
  ], JSON.stringify(cards.slice(0, 2).map(card => ({ ...card, verdict: 'card_skip', reason: 'degree' }))));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.added, 2);
  assert.equal(result.json.duplicates, 0);

  const seen = await readFile(path.join(ws, 'data', 'seen.csv'), 'utf8');
  const lines = seen.trim().split(/\r?\n/);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^seen_at,role_id,platform,card_key,candidate_id,name,source_detail/);
  assert.match(lines[1], /^2026-12-17T00:00:00.000Z,ROLE-01,boss,boss:c1,c1,张三,keyword=Java后端/);

  result = runTool(ws, 'filter.mjs', ['--workspace', ws, '--now', '2026-12-17T00:00:00Z'], JSON.stringify(cards));
  assert.equal(result.json.new_count, 2);
  assert.equal(result.json.filtered_count, 2);
  assert.deepEqual(result.json.cards.map(card => card.name), ['王五', '赵六']);
  assert.deepEqual(result.json.filtered.map(card => card.name), ['张三', '李四']);

  // 弱ID同人同岗位同公司再次出现时也应被去重
  const again = [{ platform: 'boss', name: '赵六', job: '后端', company: 'D' }];
  runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01', '--source-detail', 'keyword=Java后端', '--now', '2026-12-17T00:00:00Z'], JSON.stringify(again.map(card => ({ ...card, verdict: 'card_qualified' }))));
  result = runTool(ws, 'filter.mjs', ['--workspace', ws, '--now', '2026-12-17T00:00:00Z'], JSON.stringify(again));
  assert.equal(result.json.new_count, 0);
  assert.equal(result.json.filtered_count, 1);
});

test('seen: filter accepts job51 search payload ({hits}) with strong identity', async t => {
  const ws = await makeWorkspace(t, 'seen-hits');
  await addRole(ws, { id: 'ROLE-02', name: '审计岗', slug: 'audit' });
  const payload = {
    platform: '51job',
    count: 1,
    hits: [
      { platform: '51job', platformCandidateId: '403140622', resumeId: '403140622', name: '盘女士', job: '审计经理', company: '某公司' }
    ]
  };
  const result = runTool(ws, 'filter.mjs', ['--workspace', ws, '--now', '2026-12-17T00:00:00Z'], JSON.stringify(payload));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.input_count, 1);
  assert.equal(result.json.new_count, 1);
  assert.equal(result.json.cards[0].seen_key, '51job:403140622');
  assert.equal(result.json.cards[0].id_quality, 'strong');
});

test('seen: record rejects cards without verdict or with invalid skip reason, writing nothing', async t => {
  const ws = await makeWorkspace(t, 'seen-verdict');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师', slug: 'backend' });
  const base = { platform: 'boss', platformCandidateId: 'x1', name: '张三', job: '后端', company: 'A' };

  let result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01'], JSON.stringify([{ ...base, verdict: 'card_skip', reason: 'degree' }, { ...base, platformCandidateId: 'x2' }]));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /verdict/);

  result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01'], JSON.stringify([{ ...base, verdict: 'card_skip' }]));
  assert.notEqual(result.status, 0);

  result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01'], JSON.stringify([{ ...base, verdict: 'card_skip', reason: 'no_evidence' }]));
  assert.notEqual(result.status, 0);

  result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01'], JSON.stringify([{ ...base, verdict: 'card_skip', reason: '瞎写' }]));
  assert.notEqual(result.status, 0);

  const untouched = await readFile(path.join(ws, 'data', 'seen.csv'), 'utf8');
  assert.doesNotMatch(untouched, /张三/);
  assert.equal(untouched.trim().split(String.fromCharCode(10)).length, 1);

  result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01', '--source-detail', 'recommend', '--now', '2026-12-17T00:00:00Z'], JSON.stringify([{ ...base, verdict: 'pass_to_detail' }]));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /pass_to_detail/);

  result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01', '--source-detail', 'recommend', '--now', '2026-12-17T00:00:00Z'], JSON.stringify([{ ...base, verdict: 'card_qualified' }]));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.added, 1);
  const lines = (await readFile(path.join(ws, 'data', 'seen.csv'), 'utf8')).trim().split(/\r?\n/);
  assert.equal(lines[0], 'seen_at,role_id,platform,card_key,candidate_id,name,source_detail,verdict,reason');
  assert.match(lines[1], /,card_qualified,$/);

  result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01', '--source-detail', 'recommend', '--now', '2026-12-17T00:00:00Z'], JSON.stringify([{ ...base, platformCandidateId: 'x3', name: '李四', verdict: 'detail_done' }]));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.added, 1);
});

test('seen: legacy pass_to_detail rows do not block and can be overwritten by a terminal verdict', async t => {
  const ws = await makeWorkspace(t, 'seen-old-pass');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师', slug: 'backend' });
  await writeFile(path.join(ws, 'data', 'seen.csv'), [
    'seen_at,role_id,platform,card_key,candidate_id,name,source_detail,verdict,reason',
    '2026-12-16T00:00:00.000Z,ROLE-01,boss,boss:oldp,oldp,旧卡片,recommend,pass_to_detail,'
  ].join('\r\n') + '\r\n', 'utf8');

  let result = runTool(ws, 'filter.mjs', ['--workspace', ws, '--now', '2026-12-17T00:00:00Z'], JSON.stringify([{ platform: 'boss', platformCandidateId: 'oldp', name: '旧卡片' }]));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.new_count, 1);
  assert.equal(result.json.filtered_count, 0);

  result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01', '--source-detail', 'recommend', '--now', '2026-12-17T00:00:00Z'], JSON.stringify([{ platform: 'boss', platformCandidateId: 'oldp', name: '旧卡片', verdict: 'detail_done' }]));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.added, 1);
  const lines = (await readFile(path.join(ws, 'data', 'seen.csv'), 'utf8')).trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  assert.match(lines[1], /,detail_done,$/);
  assert.doesNotMatch(lines[1], /pass_to_detail/);
});

test('seen: legacy 7-column seen.csv stays readable and is upgraded on write', async t => {
  const ws = await makeWorkspace(t, 'seen-legacy');
  await addRole(ws, { id: 'ROLE-01', name: '后端工程师', slug: 'backend' });
  await mkdir(path.join(ws, 'data'), { recursive: true });
  await writeFile(path.join(ws, 'data', 'seen.csv'), [
    'seen_at,role_id,platform,card_key,candidate_id,name,source_detail',
    '2026-12-16T00:00:00.000Z,ROLE-01,boss,boss:old1,old1,旧人,keyword=Java后端'
  ].join('\r\n') + '\r\n', 'utf8');

  let result = runTool(ws, 'filter.mjs', ['--workspace', ws, '--now', '2026-12-17T00:00:00Z'], JSON.stringify([{ platform: 'boss', platformCandidateId: 'old1', name: '旧人' }]));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.new_count, 0);

  result = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01', '--now', '2026-12-17T00:00:00Z'], JSON.stringify([{ platform: 'boss', platformCandidateId: 'new1', name: '新人', verdict: 'card_skip', reason: 'city' }]));
  assert.equal(result.status, 0, result.stderr);
  const lines = (await readFile(path.join(ws, 'data', 'seen.csv'), 'utf8')).trim().split(/\r?\n/);
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'seen_at,role_id,platform,card_key,candidate_id,name,source_detail,verdict,reason');
  assert.match(lines[1], /,旧人,.*,,$/);
  assert.match(lines[2], /,city$/);
});
