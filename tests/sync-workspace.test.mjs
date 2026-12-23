import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { KIT_ROOT, makeWorkspace, runTool } from './helpers.mjs';

test('sync-workspace: reports drift and --apply restores kit copies without deleting extras', async t => {
  const ws = await makeWorkspace(t, 'sync-drift');
  const clean = runTool(ws, 'sync-workspace.mjs', ['--workspace', ws, '--source', KIT_ROOT]);
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(clean.json.drift, false);

  const skillPath = path.join(ws, 'skills', 'recruit-sourcing', 'SKILL.md');
  const original = await readFile(skillPath, 'utf8');
  await writeFile(skillPath, `${original}\n本地改动\n`, 'utf8');
  const extraPath = path.join(ws, 'skills', 'local-only.md');
  await writeFile(extraPath, 'keep me', 'utf8');
  const agentsPath = path.join(ws, 'AGENTS.md');
  const originalAgents = await readFile(agentsPath, 'utf8');
  await writeFile(agentsPath, `${originalAgents}
本地改动
`, 'utf8');

  const drift = runTool(ws, 'sync-workspace.mjs', ['--workspace', ws, '--source', KIT_ROOT]);
  assert.equal(drift.status, 0, drift.stderr);
  assert.equal(drift.json.drift, true);
  assert.deepEqual(drift.json.changed, ['skills/recruit-sourcing/SKILL.md', 'AGENTS.md']);
  assert.deepEqual(drift.json.extra, ['skills/local-only.md']);

  const applied = runTool(ws, 'sync-workspace.mjs', ['--workspace', ws, '--source', KIT_ROOT, '--apply']);
  assert.equal(applied.status, 0, applied.stderr);
  assert.deepEqual(applied.json.copied, ['skills/recruit-sourcing/SKILL.md', 'AGENTS.md']);
  assert.equal(await readFile(skillPath, 'utf8'), original);
  assert.equal(await readFile(agentsPath, 'utf8'), originalAgents);
  assert.equal(await readFile(extraPath, 'utf8'), 'keep me');
});
