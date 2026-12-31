import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TMP_ROOT = path.join(KIT_ROOT, '.test-tmp');

export async function makeWorkspace(t, prefix = 'ws') {
  await mkdir(TMP_ROOT, { recursive: true });
  const workspace = await mkdtemp(path.join(TMP_ROOT, `${prefix}-`));
  const result = spawnSync(process.execPath, [
    path.join(KIT_ROOT, 'tools', 'init-workspace.mjs'),
    '--workspace', workspace
  ], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`init workspace failed: ${result.stderr || result.stdout}`);
  }
  t.after(async () => {
    const { rm } = await import('node:fs/promises');
    await rm(workspace, { recursive: true, force: true });
  });
  return workspace;
}

export function runTool(workspace, tool, args = [], input) {
  const result = spawnSync(process.execPath, [path.join(workspace, 'tools', tool), ...args], {
    encoding: 'utf8',
    input
  });
  let json = null;
  try {
    json = result.stdout ? JSON.parse(result.stdout) : null;
  } catch {
    json = null;
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, json };
}

export function roleMarkdown({ name, keywords = ['Java后端', '高并发'], target = '字节跳动（别名：字节）、腾讯（别名：鹅厂）', emptyKeywords = false, workCity = '深圳' }) {
  return `# ${name} — 对内档案

## 硬约束

- 硬性技能：5 年以上经验
- 薪资带宽：30-50K

## 岗位地点

- 工作城市：${workCity}

## 命脉技能

- 高并发 — 看分布式项目证据

## 目标公司锚点

- **目标公司**：${target}
- 字节跳动 — 技术栈接近

## 参考简历信号

- 有开源项目

## 排除信号

- 只做外包驻场

## 当前搜索词卡片

- **当前有效词**：${emptyKeywords ? '（暂无）' : keywords.join('、')}
- **已证无效词**：（暂无）
- **积极信号**：开源项目
- **拒绝模式**：外包驻场
- **最近更新**：2026-12-17（轮次：R1 初始化）
`;
}

export function logMarkdown(name, dates = [], keywordText = 'Java后端') {
  const rows = dates.map((date, index) =>
    `| ${date} | R${index + 1} | boss | ${keywordText} | 10 | 2 | 1 | 收藏成功1 | 测试 |`
  );
  return `# ${name} — 寻源冷日志

| 日期 | 轮次 | 平台 | 本轮关键词 | 新卡片 | 详情 | 合格 | 写链结果 | 备注 |
|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}${rows.length ? '\n' : ''}`;
}

export async function writeRoleFiles(workspace, { slug, name, keywords, target, emptyKeywords = false, workCity = '深圳', logDates = [], logKeywordText = 'Java后端' }) {
  await writeFile(
    path.join(workspace, 'roles', `${slug}.md`),
    roleMarkdown({ name, keywords, target, emptyKeywords, workCity }),
    'utf8'
  );
  await writeFile(
    path.join(workspace, 'roles', `${slug}-sourcing-log.md`),
    logMarkdown(name, logDates, logKeywordText),
    'utf8'
  );
}

export async function addRole(workspace, {
  id,
  name,
  priority = '常规',
  status = '在招',
  slug = id.toLowerCase(),
  keywords,
  target,
  emptyKeywords = false,
  workCity = '深圳',
  logDates = [],
  logKeywordText = 'Java后端',
  writeFiles = true
}) {
  if (writeFiles) {
    await writeRoleFiles(workspace, { slug, name, keywords, target, emptyKeywords, workCity, logDates, logKeywordText });
  }
  const args = [
    'upsert', '--workspace', workspace,
    '--role-id', id, '--name', name,
    '--priority', priority, '--status', status,
    '--reason', '测试建岗'
  ];
  if (writeFiles) args.push('--internal', `roles/${slug}.md`);
  const result = runTool(workspace, 'roles.mjs', args);
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout);
  }
  return result;
}
