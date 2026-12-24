import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { addRole, makeWorkspace, runTool } from './helpers.mjs';

test('sourcing-plan draft: lists selectable roles, suggested roles, default keywords and warnings', async t => {
  const ws = await makeWorkspace(t, 'plan-draft');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', keywords: ['Java后端', '高并发', 'Go', 'MySQL'], logDates: [] });
  await addRole(ws, { id: 'ROLE-B', name: 'B岗', priority: '急岗', slug: 'b', keywords: ['前端', 'React'], logDates: [] });
  await addRole(ws, { id: 'ROLE-C', name: 'C岗', priority: '常规', slug: 'c', keywords: ['测试', '自动化'], logDates: ['2026-12-17'] });
  await addRole(ws, { id: 'ROLE-D', name: 'D岗', priority: '低', slug: 'd', keywords: ['运维', 'K8s'], logDates: ['2026-12-15'] });
  await addRole(ws, { id: 'ROLE-E', name: 'E岗', priority: '常规', slug: 'e', emptyKeywords: true });
  await addRole(ws, { id: 'ROLE-F', name: 'F岗', priority: '常规', slug: 'f', status: '暂停' });

  const result = runTool(ws, 'sourcing-plan.mjs', ['draft', '--workspace', ws, '--date', '2026-12-17']);
  assert.equal(result.status, 0, result.stderr);
  const draft = result.json;
  assert.equal(draft.ok, true);
  assert.equal(draft.mode, 'draft');
  assert.equal(draft.date, '2026-12-17');
  assert.deepEqual(draft.platforms, ['boss', 'liepin', 'zhaopin', '51job']);
  assert.deepEqual(draft.platformOptions, [
    { id: 'boss', label: 'BOSS' },
    { id: 'liepin', label: '猎聘' },
    { id: 'zhaopin', label: '智联' },
    { id: '51job', label: '前程' }
  ]);
  assert.deepEqual(draft.rules, { maxRoles: 5, maxKeywordsPerRole: 3 });
  assert.deepEqual(draft.suggestedRoleIds, ['ROLE-A', 'ROLE-B']);
  assert.equal(draft.suggestedCount, 2);

  const byId = Object.fromEntries(draft.roles.map(role => [role.roleId, role]));
  assert.ok(byId['ROLE-A']);
  assert.equal(byId['ROLE-A'].suggested, true);
  assert.equal(byId['ROLE-A'].workCity, '深圳');
  assert.deepEqual(byId['ROLE-A'].defaultKeywords, ['Java后端', '高并发', 'Go']);
  assert.deepEqual(byId['ROLE-A'].keywords, ['Java后端', '高并发', 'Go', 'MySQL']);
  assert.deepEqual(byId['ROLE-A'].greetTarget, { boss: 10, liepin: 10, zhaopin: 10, '51job': 10 });
  assert.equal(byId['ROLE-A'].bossFavoriteTarget, 10);
  assert.deepEqual(byId['ROLE-B'].defaultKeywords, ['前端', 'React']);
  assert.equal(byId['ROLE-B'].suggested, true);
  assert.equal(byId['ROLE-C'].suggested, false);
  assert.deepEqual(byId['ROLE-C'].warnings, ['sourced_today']);
  assert.deepEqual(byId['ROLE-C'].warningTexts, ['今日已寻过']);
  assert.deepEqual(byId['ROLE-D'].warnings, ['low_priority_recent']);
  assert.ok(!byId['ROLE-F']);
  assert.deepEqual(
    draft.unavailable.find(item => item.roleId === 'ROLE-E')?.reason,
    'no_keywords'
  );
});

test('sourcing-plan confirm: saves edited selection and keeps default keywords when omitted', async t => {
  const ws = await makeWorkspace(t, 'plan-confirm');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', keywords: ['Java后端', '高并发', 'Go', 'MySQL'], logDates: [] });
  await addRole(ws, { id: 'ROLE-B', name: 'B岗', priority: '急岗', slug: 'b', keywords: ['前端', 'React'], logDates: [] });
  await addRole(ws, { id: 'ROLE-C', name: 'C岗', priority: '常规', slug: 'c', keywords: ['测试', '自动化'], logDates: ['2026-12-17'] });

  const payload = {
    date: '2026-12-17',
    roles: [
      { roleId: 'ROLE-B' },
      { roleId: 'ROLE-A', keywords: ['Go', 'MySQL', 'Go'], greetTarget: { boss: 12, zhaopin: 5 }, bossFavoriteTarget: 6 },
      { roleId: 'ROLE-C', keywords: ['测试'] }
    ]
  };
  const result = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify(payload));
  assert.equal(result.status, 0, result.stderr);
  const confirmed = result.json;
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.mode, 'confirmed');
  assert.match(confirmed.planPath, /^runtime\/plans\/sourcing-.+\.json$/);
  assert.equal(confirmed.roleCount, 3);
  assert.deepEqual(confirmed.roles.map(role => role.roleId), ['ROLE-B', 'ROLE-A', 'ROLE-C']);

  const roleA = confirmed.roles.find(role => role.roleId === 'ROLE-A');
  assert.deepEqual(roleA.keywords, ['Go', 'MySQL']);
  assert.deepEqual(roleA.defaultKeywords, ['Java后端', '高并发', 'Go']);
  assert.equal(roleA.workCity, '深圳');
  assert.equal(roleA.keywordsEdited, true);
  assert.deepEqual(roleA.greetTarget, { boss: 12, liepin: 10, zhaopin: 5, '51job': 10 });
  assert.equal(roleA.greetTargetEdited, true);
  assert.equal(roleA.bossFavoriteTarget, 6);
  assert.equal(roleA.bossFavoriteTargetEdited, true);

  const roleB = confirmed.roles.find(role => role.roleId === 'ROLE-B');
  assert.deepEqual(roleB.keywords, ['前端', 'React']);
  assert.equal(roleB.keywordsEdited, false);
  assert.deepEqual(roleB.greetTarget, { boss: 10, liepin: 10, zhaopin: 10, '51job': 10 });
  assert.equal(roleB.bossFavoriteTarget, 10);

  const roleC = confirmed.roles.find(role => role.roleId === 'ROLE-C');
  assert.deepEqual(roleC.warnings, ['sourced_today']);
  assert.ok(confirmed.warnings.some(item => item.roleId === 'ROLE-C' && item.code === 'sourced_today'));

  const saved = JSON.parse(await readFile(path.join(ws, confirmed.planPath), 'utf8'));
  assert.equal(saved.planId, confirmed.planId);
  assert.equal(saved.date, '2026-12-17');
  assert.deepEqual(saved.roles.map(role => role.roleId), ['ROLE-B', 'ROLE-A', 'ROLE-C']);
  assert.deepEqual(saved.roles.find(role => role.roleId === 'ROLE-A').keywords, ['Go', 'MySQL']);
  assert.equal(saved.roles.find(role => role.roleId === 'ROLE-A').workCity, '深圳');
});

test('sourcing-plan confirm: rejects invalid greetTarget and bossFavoriteTarget', async t => {
  const ws = await makeWorkspace(t, 'plan-targets');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', keywords: ['Java后端'], logDates: [] });

  for (const payload of [
    { roles: [{ roleId: 'ROLE-A', greetTarget: { boss: 0 } }] },
    { roles: [{ roleId: 'ROLE-A', greetTarget: { boss: 1.5 } }] },
    { roles: [{ roleId: 'ROLE-A', greetTarget: { unknown: 10 } }] },
    { roles: [{ roleId: 'ROLE-A', bossFavoriteTarget: -1 }] }
  ]) {
    const result = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify(payload));
    assert.notEqual(result.status, 0);
  }
});

test('sourcing-plan confirm: allows per-run filter overrides without changing role defaults', async t => {
  const ws = await makeWorkspace(t, 'plan-filters');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', keywords: ['Java后端'], logDates: [] });
  const payload = {
    date: '2026-12-18',
    roles: [{
      roleId: 'ROLE-A',
      keywords: ['Java后端'],
      filters: { city: '广州', active: '近30日活跃', degree: '本科及以上', gender: '女' }
    }]
  };
  const result = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify(payload));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.roles[0].workCity, '广州');
  assert.equal(result.json.roles[0].filtersEdited, true);
  assert.deepEqual(result.json.roles[0].filters, {
    city: '广州',
    degree: '本科及以上',
    experience: null,
    age: null,
    gender: '女',
    active: '近30日活跃'
  });
  const saved = JSON.parse(await readFile(path.join(ws, result.json.planPath), 'utf8'));
  assert.deepEqual(saved.roles[0].filters, result.json.roles[0].filters);

  const badCity = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({ roles: [{ roleId: 'ROLE-A', filters: { city: '' } }] }));
  assert.notEqual(badCity.status, 0);
  assert.match(badCity.stderr, /filters\.city 不能为空/);

  const badKey = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({ roles: [{ roleId: 'ROLE-A', filters: { activeDays: 30 } }] }));
  assert.notEqual(badKey.status, 0);
  assert.match(badKey.stderr, /filters 含不支持的键/);
});

test('sourcing-plan: parses 性别要求 from role profile and allows per-run override', async t => {
  const ws = await makeWorkspace(t, 'plan-gender');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', keywords: ['Java后端'], logDates: [] });
  const rolePath = path.join(ws, 'roles', 'a.md');
  const text = await readFile(rolePath, 'utf8');
  await writeFile(rolePath, text.replace('- 薪资带宽：30-50K', '- 性别要求：女\n- 薪资带宽：30-50K'), 'utf8');
  const draft = runTool(ws, 'sourcing-plan.mjs', ['draft', '--workspace', ws, '--date', '2026-12-18']);
  assert.equal(draft.status, 0, draft.stderr);
  assert.equal(draft.json.roles.find(role => role.roleId === 'ROLE-A').filters.gender, '女');
  const confirmed = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({ date: '2026-12-18', roles: [{ roleId: 'ROLE-A', filters: { city: '深圳' } }] }));
  assert.equal(confirmed.status, 0, confirmed.stderr);
  assert.equal(confirmed.json.roles[0].filters.gender, '女');
  const overridden = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({ date: '2026-12-18', roles: [{ roleId: 'ROLE-A', filters: { city: '深圳', gender: '男' } }] }));
  assert.equal(overridden.status, 0, overridden.stderr);
  assert.equal(overridden.json.roles[0].filters.gender, '男');
});

test('sourcing-plan confirm: uses one shared filters config and rejects per-platform overrides', async t => {
  const ws = await makeWorkspace(t, 'plan-shared-filters');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', keywords: ['Java后端'], logDates: [] });
  const result = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({
    date: '2026-12-18',
    roles: [{ roleId: 'ROLE-A', keywords: ['Java后端'], filters: { city: '广州', active: '近30日活跃' } }]
  }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.roles[0].workCity, '广州');
  assert.equal(result.json.roles[0].filters.city, '广州');
  assert.equal(result.json.roles[0].filters.active, '近30日活跃');
  assert.equal(Object.prototype.hasOwnProperty.call(result.json.roles[0].filters, 'platforms'), false);
  const saved = JSON.parse(await readFile(path.join(ws, result.json.planPath), 'utf8'));
  assert.deepEqual(saved.roles[0].filters, result.json.roles[0].filters);

  const badPlatform = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({
    roles: [{ roleId: 'ROLE-A', filters: { platforms: { boss: { city: '广州' } } } }]
  }));
  assert.notEqual(badPlatform.status, 0);
  assert.match(badPlatform.stderr, /filters 含不支持的键：platforms/);
});

test('sourcing-plan confirm: selects platforms and normalizes order and aliases', async t => {
  const ws = await makeWorkspace(t, 'plan-platforms');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', keywords: ['Java后端'], logDates: [] });

  const result = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({
    date: '2026-12-18',
    platforms: ['智联', 'BOSS', 'boss', '前程无忧'],
    roles: [{ roleId: 'ROLE-A' }]
  }));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.json.platforms, ['boss', 'zhaopin', '51job']);
  assert.equal(result.json.platformsEdited, true);
  assert.equal(result.json.platformCount, 3);

  const saved = JSON.parse(await readFile(path.join(ws, result.json.planPath), 'utf8'));
  assert.deepEqual(saved.platforms, ['boss', 'zhaopin', '51job']);
  assert.equal(saved.platformCount, 3);
});

test('sourcing-plan confirm: defaults to all platforms and rejects invalid platform selections', async t => {
  const ws = await makeWorkspace(t, 'plan-platforms-invalid');
  await addRole(ws, { id: 'ROLE-A', name: 'A岗', priority: '最高', slug: 'a', keywords: ['Java后端'], logDates: [] });

  const defaultResult = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({
    date: '2026-12-18',
    roles: ['ROLE-A']
  }));
  assert.equal(defaultResult.status, 0, defaultResult.stderr);
  assert.deepEqual(defaultResult.json.platforms, ['boss', 'liepin', 'zhaopin', '51job']);
  assert.equal(defaultResult.json.platformsEdited, false);

  const arrayPayload = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify([{ roleId: 'ROLE-A' }]));
  assert.equal(arrayPayload.status, 0, arrayPayload.stderr);
  assert.deepEqual(arrayPayload.json.platforms, ['boss', 'liepin', 'zhaopin', '51job']);

  const cases = [
    { platforms: [], pattern: /至少选择 1 个平台/ },
    { platforms: 'boss', pattern: /platforms 必须是字符串数组/ },
    { platforms: ['boss', 'unknown'], pattern: /platforms 含不支持的平台：unknown/ },
    { platforms: ['', '  '], pattern: /至少选择 1 个平台/ }
  ];
  for (const { platforms, pattern } of cases) {
    const result = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({
      date: '2026-12-18',
      platforms,
      roles: ['ROLE-A']
    }));
    assert.notEqual(result.status, 0, JSON.stringify(platforms));
    assert.match(result.stderr, pattern, JSON.stringify(platforms));
  }
});

test('sourcing-plan confirm: rejects missing workCity and parses natural 坐班城市 wording', async t => {
  const ws = await makeWorkspace(t, 'plan-city');
  await addRole(ws, { id: 'ROLE-NOCITY', name: '缺城市岗', priority: '常规', slug: 'nocity', keywords: ['关键词'], workCity: '〔待填写〕' });
  await addRole(ws, { id: 'ROLE-CITY', name: '坐班岗', priority: '常规', slug: 'city', keywords: ['关键词'], workCity: '深圳' });
  const rolePath = path.join(ws, 'roles', 'city.md');
  const { readFile, writeFile } = await import('node:fs/promises');
  const text = await readFile(rolePath, 'utf8');
  await writeFile(rolePath, text.replace('- 工作城市：深圳', '- 必须坐班深圳'), 'utf8');

  const missing = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({ roles: ['ROLE-NOCITY'] }));
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /缺少工作城市/);

  const ok = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify({ roles: ['ROLE-CITY'] }));
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.json.roles[0].workCity, '深圳');
});

test('sourcing-plan confirm: rejects invalid selections', async t => {
  const ws = await makeWorkspace(t, 'plan-invalid');
  for (const id of ['ROLE-A', 'ROLE-B', 'ROLE-C', 'ROLE-D', 'ROLE-E', 'ROLE-F']) {
    await addRole(ws, { id, name: `${id}岗`, priority: '常规', slug: id.toLowerCase(), keywords: ['关键词', '备用'], logDates: [] });
  }
  await addRole(ws, { id: 'ROLE-G', name: '暂停岗', priority: '常规', slug: 'g', status: '暂停', keywords: ['关键词'], logDates: [] });
  await addRole(ws, { id: 'ROLE-H', name: '缺档案岗', priority: '常规', slug: 'h', status: '在招', writeFiles: false });
  await addRole(ws, { id: 'ROLE-I', name: '无词岗', priority: '常规', slug: 'i', emptyKeywords: true });

  const cases = [
    { payload: { roles: [] }, pattern: /至少选择 1 个/ },
    { payload: { roles: ['ROLE-A', 'ROLE-B', 'ROLE-C', 'ROLE-D', 'ROLE-E', 'ROLE-F'] }, pattern: /最多选择 5 个岗位/ },
    { payload: { roles: [{ roleId: 'ROLE-A', keywords: ['一', '二', '三', '四'] }] }, pattern: /最多 3 个关键词/ },
    { payload: { roles: [{ roleId: 'ROLE-A', keywords: [''] }] }, pattern: /至少需要 1 个关键词/ },
    { payload: { roles: ['ROLE-A', 'ROLE-A'] }, pattern: /重复选择/ },
    { payload: { roles: ['ROLE-G'] }, pattern: /不是在招状态/ },
    { payload: { roles: ['ROLE-H'] }, pattern: /缺少对内档案/ },
    { payload: { roles: ['ROLE-I'] }, pattern: /没有有效搜索词/ },
    { payload: { roles: ['ROLE-X'] }, pattern: /未找到岗位/ }
  ];

  for (const { payload, pattern } of cases) {
    const result = runTool(ws, 'sourcing-plan.mjs', ['confirm', '--workspace', ws], JSON.stringify(payload));
    assert.notEqual(result.status, 0, JSON.stringify(payload));
    assert.match(result.stderr, pattern, JSON.stringify(payload));
  }
});
