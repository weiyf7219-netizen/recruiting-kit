import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { addRole, makeWorkspace, runTool } from './helpers.mjs';

const ROLE_MD = `# 测试工程师 — 对内档案

## 硬约束

- 学历要求：本科及以上（统招全日制，不含专升本）
- 经验要求：3年及以上
- 年龄要求：35岁及以下
- 院校要求：双一流及以上
- 硬性技能：测试

## 岗位地点

- 工作城市：深圳

## 命脉技能

- 测试

## 目标公司锚点

- **目标公司**：测试公司

## 当前搜索词卡片

- **当前有效词**：测试
- **已证无效词**：（暂无）
- **最近更新**：2026-12-29（轮次：R1 初始化）
`;

async function makeRoleWorkspace(t) {
  const ws = await makeWorkspace(t, 'screen');
  await addRole(ws, { id: 'ROLE-01', name: '测试工程师', slug: 'test-role', keywords: ['测试'] });
  await writeFile(path.join(ws, 'roles', 'test-role.md'), ROLE_MD, 'utf8');
  return ws;
}

const goodLiepin = {
  platform: 'liepin', resume_id: 'r1', name: '张三', age: '28岁', degree: '本科',
  school: '深圳大学', city: '深圳', want_city: '深圳', experience: '5年'
};
const skipCity = {
  platform: 'liepin', resume_id: 'r2', name: '李四', age: '30岁', degree: '本科',
  school: '深圳大学', city: '北京', want_city: '北京', experience: '5年'
};
const skipDegree = {
  platform: 'liepin', resume_id: 'r3', name: '王五', age: '30岁', degree: '本科',
  school: '深圳大学', city: '深圳', want_city: '深圳', experience: '5年 专升本'
};
const skipAgeExp = {
  platform: 'liepin', resume_id: 'r4', name: '赵六', age: '40岁', degree: '本科',
  school: '深圳大学', city: '深圳', want_city: '深圳', experience: '1年'
};
const missingInfo = { platform: 'liepin', resume_id: 'r5', name: '钱七', city: '深圳' };

test('screen: 合并多文件、去重、按岗位硬约束输出 cards/skip', async t => {
  const ws = await makeRoleWorkspace(t);
  await mkdir(path.join(ws, '.tmp'), { recursive: true });
  await writeFile(path.join(ws, '.tmp', 'lp_k1_p1.json'), JSON.stringify([goodLiepin, skipCity]), 'utf8');
  await writeFile(path.join(ws, '.tmp', 'lp_k1_p2.json'), JSON.stringify({ cards: [goodLiepin, skipDegree, skipAgeExp, missingInfo] }), 'utf8');

  const result = runTool(ws, 'screen.mjs', [
    '--workspace', ws, '--role', 'ROLE-01', '--files', '.tmp/lp_*.json'
  ]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.input_count, 6);
  assert.equal(result.json.filtered_count, 0);
  assert.equal(result.json.duplicate_count, 1);
  assert.equal(result.json.applied.city, '深圳');
  assert.equal(result.json.applied.maxAge, 35);
  assert.equal(result.json.applied.minExp, 3);
  assert.equal(result.json.applied.minDegree, '本科');
  assert.equal(result.json.applied.schoolTier, 'doublefirst');
  assert.equal(result.json.applied.requireFulltime, true);

  const passNames = result.json.cards.map(card => card.name).sort();
  assert.deepEqual(passNames, ['张三', '钱七']);
  const missing = result.json.cards.find(card => card.name === '钱七');
  assert.ok(missing.screen.missing.includes('age'));
  assert.ok(missing.screen.missing.includes('exp'));
  assert.ok(missing.screen.missing.includes('degree'));

  const skipByName = Object.fromEntries(result.json.skip.map(card => [card.name, card]));
  assert.equal(skipByName['李四'].verdict, 'card_skip');
  assert.equal(skipByName['李四'].reason, 'city');
  assert.equal(skipByName['王五'].reason, 'degree');
  assert.deepEqual(skipByName['赵六'].skip_reasons, ['age', 'exp']);
});

test('screen: 兼容 BOSS/51job 卡字段格式，且已 seen 的卡被过滤', async t => {
  const ws = await makeRoleWorkspace(t);
  const cards = [
    {
      platform: 'boss', encryptGeekId: 'g1', name: '孙二', expect: '深圳',
      baseInfo: '30岁 / 5年 / 本科', experience: '教育：深圳大学 计算机 本科'
    },
    {
      platform: '51job', platformCandidateId: '51-1', name: '周八', city: '深圳市',
      expectCity: '深圳', age: '29', exp: 6, edu: '本科', school: '深圳大学'
    },
    { platform: 'liepin', resume_id: 'seen1', name: '已看', age: '28', degree: '本科', school: '深圳大学', city: '深圳', experience: '5年' }
  ];
  const seen = runTool(ws, 'record.mjs', ['--workspace', ws, '--role', 'ROLE-01', '--source-detail', 'keyword=测试'], JSON.stringify([
    { platform: 'liepin', resume_id: 'seen1', name: '已看', verdict: 'card_skip', reason: 'city' }
  ]));
  assert.equal(seen.status, 0, seen.stderr || seen.stdout);

  const result = runTool(ws, 'screen.mjs', ['--workspace', ws, '--role', 'ROLE-01'], JSON.stringify(cards));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.json.filtered_count, 1);
  assert.equal(result.json.skip.length, 0);
  assert.deepEqual(result.json.cards.map(card => card.name).sort(), ['周八', '孙二']);

  const stdin = runTool(ws, 'screen.mjs', ['--workspace', ws, '--platform', 'liepin'], JSON.stringify([
    { resume_id: 'p1', name: '平台补齐', age: '28', degree: '本科', school: '深圳大学', city: '深圳', experience: '5年' }
  ]));
  assert.equal(stdin.status, 0, stdin.stderr || stdin.stdout);
  assert.equal(stdin.json.cards[0].platform, 'liepin');
});

test('screen: 接受 BOSS recommend --json 的 candidates 包装', async t => {
  const ws = await makeRoleWorkspace(t);
  const payload = {
    kind: 'recommend-list',
    count: 1,
    candidates: [{
      platform: 'boss', geekId: 'rec-1', index: 1, name: '推荐卡', baseInfo: '30岁 / 5年 / 本科',
      expect: '深圳', experience: '教育: 深圳大学 本科', advantage: '硬件测试'
    }]
  };
  const result = runTool(ws, 'screen.mjs', ['--workspace', ws, '--role', 'ROLE-01'], JSON.stringify(payload));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.json.input_count, 1);
  assert.equal(result.json.cards[0].name, '推荐卡');
});

test('screen: 参数与文件错误直接报错', async t => {
  const ws = await makeRoleWorkspace(t);
  const badTier = runTool(ws, 'screen.mjs', ['--workspace', ws, '--school-tier', 'x'], '[]');
  assert.notEqual(badTier.status, 0);
  assert.match(badTier.stderr, /ARGS_INVALID/);

  const missingFile = runTool(ws, 'screen.mjs', ['--workspace', ws, '--files', '.tmp/nope_*.json']);
  assert.notEqual(missingFile.status, 0);
  assert.match(missingFile.stderr, /INPUT_INVALID/);
});
