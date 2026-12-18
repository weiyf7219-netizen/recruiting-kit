import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { makeWorkspace } from './helpers.mjs';

test('boss blue-collar invite scaffold: default-off policy, CONTEXT switch and inbox reference are copied', async t => {
  const ws = await makeWorkspace(t, 'boss-invite');

  const context = await readFile(path.join(ws, 'CONTEXT.md'), 'utf8');
  assert.match(context, /boss:\s*\n\s+interview_invite:\s*false/);
  assert.match(context, /boss-invite-policy\.yaml/);

  const policy = await readFile(path.join(ws, 'roles', 'boss-invite-policy.yaml'), 'utf8');
  assert.match(policy, /^schema_version:\s*1/m);
  assert.match(policy, /^enabled:\s*false/m);
  assert.match(policy, /^roles:\s*\[\]/m);
  assert.match(policy, /^notify:\s*\n\s+enabled:\s*false/m);
  assert.match(policy, /per_run:\s*5/);
  assert.match(policy, /daily:\s*20/);

  const reference = await readFile(path.join(ws, 'skills', 'recruit-inbox', 'references', 'boss-auto-invite.md'), 'utf8');
  assert.match(reference, /BOSS 蓝领自动约面/);
  assert.match(reference, /SKIP_ALREADY_INVITED/);
  assert.match(reference, /SKIP_NOT_COMMUNICATED/);
  assert.match(reference, /读不到上下文、看不清状态或无法判断是否发过/);
  assert.match(reference, /绝不重复发送/);
  assert.match(reference, /不新增主 Skill/);

  const inbox = await readFile(path.join(ws, 'skills', 'recruit-inbox', 'SKILL.md'), 'utf8');
  assert.match(inbox, /references\/boss-auto-invite\.md/);

  const agents = await readFile(path.join(ws, 'AGENTS.md'), 'utf8');
  assert.match(agents, /boss-invite-policy\.yaml/);
});
