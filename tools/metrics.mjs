import {
  appError,
  assertKnownFlags,
  failJson,
  isMain,
  isValidDateString,
  outputJson,
  parseArgs,
  parseCSV,
  readTextIfExists,
  resolveWorkspace,
  workspacePath,
  writeTextAtomic
} from './lib.mjs';
import { LEDGER_COLUMNS, LEDGER_FULL_COLUMNS, LEDGER_PATH, stageForStatus } from './ledger.mjs';
import { readRoleIndex, resolveRawRole } from './role-model.mjs';
import { SEEN_PATH } from './seen.mjs';

export const BOARD_DIR = 'runtime/board';
export const BOARD_HTML_PATH = `${BOARD_DIR}/board.html`;
export const BOARD_JSON_PATH = `${BOARD_DIR}/board.json`;

export const PLATFORMS = [
  { id: 'boss', label: 'BOSS直聘' },
  { id: 'liepin', label: '猎聘' },
  { id: 'zhaopin', label: '智联招聘' },
  { id: '51job', label: '前程无忧' }
];
const PLATFORM_IDS = PLATFORMS.map(item => item.id);

// 合格 = 通过初筛及之后；screen（待初筛/未初筛）与 ended（初筛不合适/已排除）不算，
// decision（待确认/观望）单列，不计入合格。
const QUALIFIED_STAGES = new Set(['contact', 'talking', 'interview', 'offer', 'joined']);

export const DEFINITIONS = {
  channel: '渠道取自「来源轮次」后缀：收件 / 寻源；缺后缀时回退看 source_detail（inbox→收件，keyword=/recommend→寻源）',
  date: '日期取自「来源轮次」的 YYYYMMDD（如 20261228寻源）；缺失时回退 qualified_at；周为周一开头的 ISO 周',
  platform: '平台取自 platform_candidate_id 前缀（boss:/liepin:/zhaopin:/51job:）；裸 ID 按 seen.card_key 反查；为空或仍未知时：recommend 归 boss，其余按 seen.csv 的 姓名+岗位 唯一平台回填，仍不行时用 岗位+去括号姓名+source_detail+日期 在 seen.csv 推断（唯一平台才算）；仍无则记「未知平台」',
  qualified: '合格 = 台账状态处于「初筛通过 / 已收藏 / 已打招呼 / 已回复 / 已约谈 / 面试中 / offer / 入职」；待初筛、初筛不合适、已排除不算；待确认单列不计入合格',
  received: '收件总数 = 渠道为收件的台账行数；收件合格数 = 其中状态合格的行数',
  sourcing: '寻源合格数 = 渠道为寻源且状态合格的行数',
  beisen: '推北森数 = 台账 beisen_sync_id 或 beisen_pushed_at 有值的行数（推送北森成功后写入）；日期取「来源轮次」日期，随日期/岗位/平台/渠道筛选联动',
  keywords: '寻源关键词：关键词取自 source_detail 的 keyword=；keyword=search 是未标注占位符，不计入关键词表和零合格榜，只在健康检查里单列；扫卡数取自 seen.csv 对应日期×岗位×平台×关键词的去重卡片数；入账数/合格数取自台账'
};

function normalizeName(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function isValidDateValue(value) {
  return isValidDateString(String(value ?? '').trim());
}

function dateFromRound(round) {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(round ?? '').trim());
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  return isValidDateValue(date) ? date : null;
}

function channelFromRound(round) {
  const value = String(round ?? '');
  if (value.includes('收件')) return '收件';
  if (value.includes('寻源')) return '寻源';
  return null;
}

function channelFromSourceDetail(sourceDetail) {
  const value = String(sourceDetail ?? '').trim().toLowerCase();
  if (value === 'inbox') return '收件';
  if (value.startsWith('keyword=') || value === 'recommend') return '寻源';
  return null;
}

function isPlaceholderKeywordDetail(sourceDetail) {
  return /^keyword=search$/i.test(String(sourceDetail ?? '').trim());
}

function keywordFromSourceDetail(sourceDetail) {
  const value = String(sourceDetail ?? '').trim();
  if (/^keyword=/i.test(value)) {
    const keyword = value.slice(value.indexOf('=') + 1).trim();
    if (keyword && keyword.toLowerCase() !== 'search') return { keyword, kind: 'keyword' };
    return null;
  }
  if (value.toLowerCase() === 'recommend') return { keyword: '推荐页', kind: 'recommend' };
  return null;
}

function platformFromPid(pid) {
  const prefix = String(pid ?? '').trim().split(':')[0].toLowerCase();
  return PLATFORM_IDS.includes(prefix) ? prefix : null;
}

function readCsvRows(text, label) {
  try {
    return parseCSV(text);
  } catch (error) {
    throw appError('CSV_INVALID', `${label} 解析失败：${error.message}`);
  }
}

function parseLedger(root, text) {
  const parsed = readCsvRows(text, LEDGER_PATH);
  if (!parsed.length) throw appError('LEDGER_CSV_INVALID', '台账缺少表头');
  const header = parsed[0].map(cell => cell.trim());
  const key = header.join(',');
  let columns;
  if (key === LEDGER_FULL_COLUMNS.join(',')) columns = LEDGER_FULL_COLUMNS;
  else if (key === LEDGER_COLUMNS.join(',')) columns = LEDGER_COLUMNS;
  else throw appError('LEDGER_CSV_INVALID', '台账表头不符合约定（9 列或 9+5 列）');
  const at = name => columns.indexOf(name);
  const i = {
    name: at('姓名'), role: at('应聘岗位'), status: at('状态'), round: at('来源轮次'),
    note: at('备注'), pid: at('platform_candidate_id'), source: at('source_detail'), qualifiedAt: at('qualified_at'),
    beisenSync: at('beisen_sync_id'), beisenPushed: at('beisen_pushed_at')
  };
  const rows = [];
  parsed.slice(1).forEach((cells, index) => {
    if (cells.length !== columns.length) {
      throw appError('LEDGER_CSV_INVALID', `台账第 ${index + 2} 行不是 ${columns.length} 列`);
    }
    if (!cells[i.name].trim() || !cells[i.role].trim()) {
      throw appError('LEDGER_CSV_INVALID', `台账第 ${index + 2} 行缺少姓名或应聘岗位`);
    }
    rows.push({
      name: cells[i.name].trim(),
      rawRole: cells[i.role].trim(),
      status: cells[i.status].trim(),
      round: cells[i.round].trim(),
      note: (i.note >= 0 ? cells[i.note] : '').trim(),
      pid: (i.pid >= 0 ? cells[i.pid] : '').trim(),
      sourceDetail: (i.source >= 0 ? cells[i.source] : '').trim(),
      qualifiedAt: (i.qualifiedAt >= 0 ? cells[i.qualifiedAt] : '').trim(),
      beisenPushed: Boolean((i.beisenSync >= 0 ? cells[i.beisenSync] : '').trim() || (i.beisenPushed >= 0 ? cells[i.beisenPushed] : '').trim())
    });
  });
  return rows;
}

function parseSeen(text) {
  const parsed = readCsvRows(text, SEEN_PATH);
  if (!parsed.length) return [];
  const header = parsed[0].map(cell => cell.trim());
  const legacy = header.length === 7;
  if (!legacy && header.length !== 9) throw appError('SEEN_FILE_INVALID', 'seen.csv 表头不符合约定');
  const rows = [];
  for (const cells of parsed.slice(1)) {
    if (cells.length < 7) continue;
    const seenAt = String(cells[0] ?? '').trim();
    const date = seenAt.slice(0, 10);
    const platform = String(cells[2] ?? '').trim().toLowerCase();
    rows.push({
      date: isValidDateValue(date) ? date : null,
      roleId: String(cells[1] ?? '').trim(),
      platform: PLATFORM_IDS.includes(platform) ? platform : (platform || 'unknown'),
      cardKey: String(cells[3] ?? '').trim(),
      name: String(cells[5] ?? '').trim(),
      sourceDetail: String(cells[6] ?? '').trim()
    });
  }
  return rows;
}

function bump(map, key, init, fn) {
  let value = map.get(key);
  if (!value) {
    value = init();
    map.set(key, value);
  }
  fn(value);
  return value;
}

export async function buildMetrics({ workspace } = {}) {
  const root = await resolveWorkspace(workspace);
  const { rows: roleRows } = await readRoleIndex(root);
  const ledgerText = await readTextIfExists(root, LEDGER_PATH);
  if (ledgerText === null) throw appError('LEDGER_MISSING', `未找到 ${LEDGER_PATH}`);
  const seenText = (await readTextIfExists(root, SEEN_PATH)) ?? '';

  const ledgerRows = parseLedger(root, ledgerText);
  const seenRows = parseSeen(seenText);

  const roleNames = new Map(roleRows.map(row => [row.roleId, row.name]));

  // seen.csv 用于三件事：扫卡数统计、台账缺平台时的唯一平台回填、裸 ID 回填。
  const seenByNameRole = new Map();
  const seenByName = new Map();
  const seenPlatformByRawId = new Map();
  const seenByDetailKey = new Map();
  for (const row of seenRows) {
    if (row.cardKey) {
      const index = row.cardKey.indexOf(':');
      const rawId = index > 0 ? row.cardKey.slice(index + 1) : '';
      if (rawId && PLATFORM_IDS.includes(row.platform) && !seenPlatformByRawId.has(rawId)) {
        seenPlatformByRawId.set(rawId, row.platform);
      }
    }
    if (!row.platform || row.platform === 'unknown') continue;
    if (row.name) {
      const nameKey = normalizeName(row.name);
      if (!seenByName.has(nameKey)) seenByName.set(nameKey, new Set());
      seenByName.get(nameKey).add(row.platform);
      if (row.roleId) {
        const key = `${nameKey}|${row.roleId}`;
        if (!seenByNameRole.has(key)) seenByNameRole.set(key, new Set());
        seenByNameRole.get(key).add(row.platform);
        if (row.date) {
          // 详情组用：岗位 + 姓（掩码名）+ source_detail + 日期 唯一确定平台
          const detailKey = `${row.roleId}|${nameKey}|${row.sourceDetail}|${row.date}`;
          if (!seenByDetailKey.has(detailKey)) seenByDetailKey.set(detailKey, new Set());
          seenByDetailKey.get(detailKey).add(row.platform);
        }
      }
    }
  }

  const platformSourceCount = { id: 0, recommend: 0, seen: 0, inferred: 0, unknown: 0 };
  const health = {
    ledgerRows: ledgerRows.length,
    seenRows: seenRows.length,
    unknownPlatform: 0,
    platformSource: platformSourceCount,
    unknownChannel: 0,
    unknownDate: 0,
    unknownRole: 0,
    unclassifiedStatus: 0,
    decisionRows: 0,
    qualifiedMissingQualifiedAt: 0,
    seenUnknownDate: 0,
    seenUnlabeledKeyword: 0,
    ledgerUnlabeledKeyword: 0
  };

  const dayMap = new Map();
  const keywordMap = new Map();
  const roleExtras = new Map();
  const pendingRows = [];
  const toScreenRows = [];
  const unlabeledCards = new Set();
  let minDate = '';
  let maxDate = '';

  const noteDate = date => {
    if (!date) return;
    if (!minDate || date < minDate) minDate = date;
    if (!maxDate || date > maxDate) maxDate = date;
  };

  for (const row of ledgerRows) {
    const resolved = resolveRawRole(row.rawRole, roleRows);
    const roleName = resolved.canonicalRole;
    const roleId = resolved.roleId ?? '';
    if (!roleId) {
      health.unknownRole++;
      roleExtras.set(roleName, roleName);
    }
    const roundDate = dateFromRound(row.round);
    const date = roundDate ?? (isValidDateValue(row.qualifiedAt) ? row.qualifiedAt : null);
    if (!date) health.unknownDate++;
    noteDate(date);

    let channel = channelFromRound(row.round) ?? channelFromSourceDetail(row.sourceDetail);
    if (!channel) {
      channel = '未知';
      health.unknownChannel++;
    }

    let platform = platformFromPid(row.pid);
    let platformSource = 'id';
    if (!platform && row.pid) {
      // 台账写了裸 ID（漏了平台前缀）：按 seen.card_key 的 raw id 反查平台
      const rawPlatform = seenPlatformByRawId.get(row.pid);
      if (rawPlatform) {
        platform = rawPlatform;
        platformSource = 'seen';
      }
    }
    if (!platform) {
      if (String(row.sourceDetail).trim().toLowerCase() === 'recommend') {
        platform = 'boss';
        platformSource = 'recommend';
      } else {
        const nameKey = normalizeName(row.name);
        let set = roleId ? seenByNameRole.get(`${nameKey}|${roleId}`) : null;
        if (!set || set.size === 0) set = seenByName.get(nameKey);
        if (set && set.size === 1) {
          platform = [...set][0];
          platformSource = 'seen';
        } else if (roleId && date) {
          // 姓名带括号备注（如 李**（某公司））对不上 seen：去掉括号后按 岗位+姓+source_detail+日期 推断
          const baseName = normalizeName(String(row.name).replace(/[（(].*$/, ''));
          const detailKey = `${roleId}|${baseName}|${String(row.sourceDetail).trim()}|${date}`;
          const inferred = seenByDetailKey.get(detailKey);
          if (inferred && inferred.size === 1) {
            platform = [...inferred][0];
            platformSource = 'inferred';
          } else {
            platform = 'unknown';
            platformSource = 'unknown';
            health.unknownPlatform++;
          }
        } else {
          platform = 'unknown';
          platformSource = 'unknown';
          health.unknownPlatform++;
        }
      }
    }
    platformSourceCount[platformSource]++;

    const stage = stageForStatus(row.status);
    if (stage === 'unclassified') health.unclassifiedStatus++;
    if (stage === 'decision') health.decisionRows++;
    const qualified = QUALIFIED_STAGES.has(stage);
    if (qualified && !isValidDateValue(row.qualifiedAt)) health.qualifiedMissingQualifiedAt++;

    if (date) {
      const roleKey = roleId || roleName;
      const key = `${date}|${roleKey}|${platform}|${channel}`;
      bump(dayMap, key, () => ({
        date, roleId, roleName, platform, channel,
        total: 0, qualified: 0, beisenPushed: 0, pending: 0, decision: 0, rejected: 0, unclassified: 0
      }), item => {
        item.total++;
        if (qualified) item.qualified++;
        if (row.beisenPushed) item.beisenPushed++;
        if (stage === 'screen') item.pending++;
        else if (stage === 'decision') item.decision++;
        else if (stage === 'ended') item.rejected++;
        else if (stage === 'unclassified') item.unclassified++;
      });
    }

    const sourceKw = keywordFromSourceDetail(row.sourceDetail);
    if (stage === 'decision' || stage === 'screen') {
      const item = {
        name: row.name, roleId, roleName, status: row.status, date: date ?? '',
        platform, channel, keyword: sourceKw ? sourceKw.keyword : '',
        note: row.note.length > 120 ? `${row.note.slice(0, 120)}…` : row.note
      };
      if (stage === 'decision') pendingRows.push(item);
      else toScreenRows.push(item);
    }
    if (channel === '寻源' && !sourceKw && isPlaceholderKeywordDetail(row.sourceDetail)) {
      health.ledgerUnlabeledKeyword++;
    }
    if (channel === '寻源' && sourceKw) {
      const roleKey = roleId || roleName;
      const key = `${date ?? ''}|${roleKey}|${platform}|${sourceKw.kind}|${sourceKw.keyword}`;
      bump(keywordMap, key, () => ({
        date: date ?? '', roleId, roleName, platform, keyword: sourceKw.keyword, kind: sourceKw.kind,
        scanned: 0, ledgerTotal: 0, qualified: 0, _cards: null
      }), item => {
        item.ledgerTotal++;
        if (qualified) item.qualified++;
      });
    }
  }

  for (const row of seenRows) {
    if (!row.date) {
      health.seenUnknownDate++;
      continue;
    }
    const sourceKw = keywordFromSourceDetail(row.sourceDetail);
    if (!sourceKw) {
      if (isPlaceholderKeywordDetail(row.sourceDetail)) {
        if (row.cardKey) unlabeledCards.add(row.cardKey);
      }
      continue;
    }
    const roleKey = row.roleId || '';
    if (!roleKey) continue;
    const roleName = roleNames.get(row.roleId) ?? row.roleId;
    const key = `${row.date}|${roleKey}|${row.platform}|${sourceKw.kind}|${sourceKw.keyword}`;
    const item = bump(keywordMap, key, () => ({
      date: row.date, roleId: row.roleId, roleName, platform: row.platform, keyword: sourceKw.keyword, kind: sourceKw.kind,
      scanned: 0, ledgerTotal: 0, qualified: 0, _cards: null
    }), () => {});
    if (!item._cards) item._cards = new Set();
    if (row.cardKey) item._cards.add(row.cardKey);
    noteDate(row.date);
  }

  for (const item of keywordMap.values()) {
    item.scanned = item._cards ? item._cards.size : 0;
    delete item._cards;
  }
  health.seenUnlabeledKeyword = unlabeledCards.size;

  const days = [...dayMap.values()].sort((a, b) => (
    (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
    a.roleName.localeCompare(b.roleName) ||
    a.platform.localeCompare(b.platform) ||
    a.channel.localeCompare(b.channel)
  ));
  const keywords = [...keywordMap.values()].sort((a, b) => (
    (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
    a.roleName.localeCompare(b.roleName) ||
    a.platform.localeCompare(b.platform) ||
    (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) ||
    a.keyword.localeCompare(b.keyword)
  ));

  const roles = roleRows.map(row => ({ roleId: row.roleId, name: row.name, status: row.status }));
  for (const name of roleExtras.keys()) {
    if (!roles.some(role => role.name === name)) roles.push({ roleId: '', name, status: '未在岗位表' });
  }

  const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) ||
    a.roleName.localeCompare(b.roleName) || a.name.localeCompare(b.name);
  pendingRows.sort(byDateDesc);
  toScreenRows.sort(byDateDesc);

  return {
    generatedAt: new Date().toISOString(),
    range: { from: minDate, to: maxDate },
    definitions: DEFINITIONS,
    platforms: PLATFORMS,
    roles,
    days,
    keywords,
    pending: pendingRows,
    toScreen: toScreenRows,
    health
  };
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}

export function renderBoardHtml(metrics) {
  const dataJson = JSON.stringify(metrics).replace(/</g, '\\u003c');
  const generated = escapeHtml(metrics.generatedAt.replace('T', ' ').slice(0, 19));
  const rangeText = metrics.range?.from ? `${escapeHtml(metrics.range.from)} ~ ${escapeHtml(metrics.range.to)}` : '无数据';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>招聘数据看板</title>
<style>
:root{--bg:#f6f7f9;--panel:#fff;--ink:#1c2430;--muted:#6b7686;--line:#e2e7ee;--accent:#2563eb;--good:#16a34a;--warn:#b45309;--bar1:#3b82f6;--bar2:#22c55e;--bar3:#f59e0b}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:1280px;margin:0 auto;padding:20px 18px 48px}
header.top{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;margin-bottom:14px}
header.top h1{font-size:20px;margin:0}
header.top .meta{color:var(--muted);font-size:12px}
.filters{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin-bottom:14px}
.filters label{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--muted)}
.filters select,.filters input{font:inherit;color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:4px 6px;background:#fff}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:7px;overflow:hidden}
.seg button{border:0;background:#fff;padding:5px 14px;font:inherit;cursor:pointer;color:var(--muted)}
.seg button.on{background:var(--accent);color:#fff}
button.link{border:0;background:none;color:var(--accent);cursor:pointer;font:inherit;padding:0}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:14px}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.kpi .label{color:var(--muted);font-size:12px}
.kpi .value{font-size:26px;font-weight:600;margin-top:2px}
.kpi .sub{font-size:12px;color:var(--muted);margin-top:2px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin-bottom:14px}
.panel h2{font-size:15px;margin:0 0 10px}
.panel .legend{font-size:12px;color:var(--muted);margin-bottom:-4px}
.table-wrap{overflow:auto;max-height:520px}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;white-space:nowrap}
th{position:sticky;top:0;background:var(--panel);color:var(--muted);font-weight:500}
td.role-cell{font-weight:500}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
tr.clickable td{cursor:pointer}
tr.clickable:hover td{background:#f3f7ff}
.trend{display:flex;align-items:flex-end;gap:10px;overflow-x:auto;min-height:180px;padding-top:8px}
.bucket{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:52px}
.bars{display:flex;align-items:flex-end;gap:2px;height:130px}
.bar{width:10px;border-radius:2px 2px 0 0;min-height:1px}
.bar.b1{background:var(--bar1)}.bar.b2{background:var(--bar2)}.bar.b3{background:var(--bar3)}
.bucket .lbl{font-size:11px;color:var(--muted);white-space:nowrap}
.legend-dot{display:inline-block;width:9px;height:9px;border-radius:2px;margin:0 4px 0 10px}
.hint{font-size:12px;color:var(--muted)}
.health li{margin:2px 0}
.warn{color:var(--warn)}
details.def{margin-top:8px;font-size:12px;color:var(--muted)}
details.def div{margin:2px 0}
@media (max-width:640px){.wrap{padding:12px 10px 32px}.filters{gap:8px}.bucket{min-width:44px}}
</style>
</head>
<body>
<div class="wrap">
<header class="top">
  <h1>招聘数据看板</h1>
  <span class="meta">只读 · 生成于 ${generated} · 数据范围 ${rangeText}</span>
</header>

<div class="filters">
  <div class="seg" id="granularity">
    <button type="button" data-v="day" class="on">日</button><button type="button" data-v="week">周</button>
  </div>
  <label>从 <input type="date" id="from"></label>
  <label>到 <input type="date" id="to"></label>
  <label>岗位 <select id="role"></select></label>
  <label>平台 <select id="platform"></select></label>
  <label>渠道 <select id="channel"><option value="all">全部</option><option value="收件">收件</option><option value="寻源">寻源</option></select></label>
  <button type="button" class="link" id="reset">重置</button>
</div>

<section class="kpis" id="kpis"></section>

<section class="panel">
  <h2>趋势（按<span id="granLabel">日</span>）</h2>
  <div class="legend"><span class="legend-dot" style="background:var(--bar1)"></span>收件总数<span class="legend-dot" style="background:var(--bar2)"></span>收件合格数<span class="legend-dot" style="background:var(--bar3)"></span>寻源合格数</div>
  <div class="trend" id="trend"></div>
</section>

<section class="panel">
  <h2>岗位 × 平台</h2>
  <div class="legend">收 = 收件总数（合 = 收件合格数）；寻 = 寻源合格数。点击格子可筛选该岗位与平台。</div>
  <div class="table-wrap"><table id="matrix"></table></div>
</section>

<section class="panel">
  <h2>平台效能</h2>
  <div class="legend">扫卡数 = seen.csv 去重卡片数（含推荐页）；每合格扫卡 = 扫卡数 / 寻源合格数（越小越省力）；忽略渠道筛选。</div>
  <div class="table-wrap"><table id="platforms"></table></div>
</section>

<section class="panel">
  <h2>寻源搜索关键词</h2>
  <div class="legend">按岗位聚合（不分平台），按合格数倒序；扫卡数来自 seen.csv 去重卡片，入账数/合格数来自台账；每合格扫卡 = 扫卡数 / 合格数。</div>
  <div class="hint" id="keywordHint"></div>
  <div class="table-wrap"><table id="keywords"></table></div>
</section>

<section class="panel" id="zeroPanel">
  <h2>零合格关键词（建议淘汰 / 调整）</h2>
  <div class="legend">按岗位聚合，本期有扫卡或入账但合格数为 0 的关键词，按扫卡数倒序；可同步更新岗位的「当前搜索词卡片」。</div>
  <div class="table-wrap"><table id="zeroKeywords"></table></div>
</section>

<section class="panel" id="recommendPanel">
  <h2>推荐页（无关键词）</h2>
  <div class="table-wrap"><table id="recommend"></table></div>
</section>

<section class="panel" id="pendingPanel">
  <h2>待确认（需要拍板）<span class="hint" id="pendingCount"></span></h2>
  <div class="table-wrap"><table id="pending"></table></div>
</section>

<section class="panel" id="screenPanel">
  <h2>待初筛（还没处理）<span class="hint" id="screenCount"></span></h2>
  <div class="table-wrap"><table id="toScreen"></table></div>
</section>

<section class="panel">
  <h2>数据健康检查</h2>
  <ul class="health" id="health"></ul>
  <details class="def"><summary>口径说明</summary><div id="definitions"></div></details>
</section>
</div>

<script id="metrics-data" type="application/json">${dataJson}</script>
<script>
(function(){
  const DATA = JSON.parse(document.getElementById('metrics-data').textContent);
  const PLATFORMS = DATA.platforms || [];
  const platformLabel = id => (PLATFORMS.find(p => p.id === id) || {}).label || (id === 'unknown' ? '未知平台' : id);
  const $ = id => document.getElementById(id);
  const state = {
    gran: 'day',
    from: (DATA.range && DATA.range.from) || '',
    to: (DATA.range && DATA.range.to) || '',
    role: 'all',
    platform: 'all',
    channel: 'all'
  };

  function initFilters() {
    const roleNames = new Set();
    (DATA.roles || []).forEach(r => roleNames.add(r.name));
    (DATA.days || []).forEach(r => roleNames.add(r.roleName));
    const roleSel = $('role');
    roleSel.innerHTML = '<option value="all">全部岗位</option>' + [...roleNames].sort((a,b)=>a.localeCompare(b,'zh')).map(n => '<option>' + esc(n) + '</option>').join('');
    const platformSel = $('platform');
    platformSel.innerHTML = '<option value="all">全部平台</option>' + PLATFORMS.map(p => '<option value="' + esc(p.id) + '">' + esc(p.label) + '</option>').join('') + '<option value="unknown">未知平台</option>';
    $('from').value = state.from;
    $('to').value = state.to;
    ['from','to','role','platform','channel'].forEach(id => $(id).addEventListener('change', () => {
      state.from = $('from').value; state.to = $('to').value;
      state.role = $('role').value; state.platform = $('platform').value; state.channel = $('channel').value;
      renderAll();
    }));
    $('granularity').addEventListener('click', e => {
      const btn = e.target.closest('button[data-v]');
      if (!btn || state.gran === btn.dataset.v) return;
      state.gran = btn.dataset.v;
      [...$('granularity').children].forEach(b => b.classList.toggle('on', b === btn));
      $('granLabel').textContent = state.gran === 'day' ? '日' : '周';
      renderAll();
    });
    $('reset').addEventListener('click', () => {
      state.from = (DATA.range && DATA.range.from) || '';
      state.to = (DATA.range && DATA.range.to) || '';
      state.role = 'all'; state.platform = 'all'; state.channel = 'all';
      $('from').value = state.from; $('to').value = state.to;
      $('role').value = 'all'; $('platform').value = 'all'; $('channel').value = 'all';
      renderAll();
    });
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function inRange(d) { return d && (!state.from || d >= state.from) && (!state.to || d <= state.to); }
  function matchRole(name) { return state.role === 'all' || name === state.role; }
  function matchPlatform(p) { return state.platform === 'all' || p === state.platform; }
  function matchChannel(c) { return state.channel === 'all' || c === state.channel; }
  function dayMatches(r) { return inRange(r.date) && matchRole(r.roleName) && matchPlatform(r.platform) && matchChannel(r.channel); }
  function kwMatches(r) { return inRange(r.date) && matchRole(r.roleName) && matchPlatform(r.platform); }

  function weekKey(d) {
    const dt = new Date(d + 'T00:00:00Z');
    if (Number.isNaN(dt.getTime())) return d;
    const wd = (dt.getUTCDay() + 6) % 7;
    dt.setUTCDate(dt.getUTCDate() - wd);
    return dt.toISOString().slice(0, 10);
  }
  function weekLabel(mon) {
    const end = new Date(mon + 'T00:00:00Z');
    end.setUTCDate(end.getUTCDate() + 6);
    return mon.slice(5) + '~' + end.toISOString().slice(5, 10);
  }

  function renderKpis(rows, kwRows) {
    const recv = rows.filter(r => r.channel === '收件');
    const src = rows.filter(r => r.channel === '寻源');
    const recvTotal = recv.reduce((s, r) => s + r.total, 0);
    const recvQual = recv.reduce((s, r) => s + r.qualified, 0);
    const srcTotal = src.reduce((s, r) => s + r.total, 0);
    const srcQual = src.reduce((s, r) => s + r.qualified, 0);
    const pushed = rows.reduce((s, r) => s + (r.beisenPushed || 0), 0);
    const pushedRecv = recv.reduce((s, r) => s + (r.beisenPushed || 0), 0);
    const pushedSrc = src.reduce((s, r) => s + (r.beisenPushed || 0), 0);
    const kwCount = new Set(kwRows.filter(r => r.kind === 'keyword').map(r => r.keyword)).size;
    const pct = (a, b) => b > 0 ? (a / b * 100).toFixed(1) + '%' : '—';
    const allTotal = rows.reduce((s, r) => s + r.total, 0);
    const cards = [
      { label: '收件总数', value: recvTotal, sub: '台账共 ' + allTotal + ' 行 · 占 ' + pct(recvTotal, allTotal) },
      { label: '收件合格数', value: recvQual, sub: '收件合格率 ' + pct(recvQual, recvTotal) },
      { label: '寻源合格数', value: srcQual, sub: '寻源总数 ' + srcTotal + ' · 合格率 ' + pct(srcQual, srcTotal) },
      { label: '推北森数', value: pushed, sub: '收件 ' + pushedRecv + ' · 寻源 ' + pushedSrc },
      { label: '寻源搜索关键词', value: kwCount, sub: '本期去重关键词数' }
    ];
    $('kpis').innerHTML = cards.map(c =>
      '<div class="kpi"><div class="label">' + esc(c.label) + '</div><div class="value">' + esc(c.value) + '</div><div class="sub">' + esc(c.sub) + '</div></div>'
    ).join('');
  }

  function renderTrend(rows) {
    const buckets = new Map();
    for (const r of rows) {
      const key = state.gran === 'week' ? weekKey(r.date) : r.date;
      let b = buckets.get(key);
      if (!b) { b = { key, recvTotal: 0, recvQual: 0, srcQual: 0 }; buckets.set(key, b); }
      if (r.channel === '收件') { b.recvTotal += r.total; b.recvQual += r.qualified; }
      if (r.channel === '寻源') { b.srcQual += r.qualified; }
    }
    const list = [...buckets.values()].sort((a, b) => a.key < b.key ? -1 : 1);
    const target = $('trend');
    if (!list.length) { target.innerHTML = '<div class="hint">当前筛选无数据</div>'; return; }
    const max = Math.max(1, ...list.map(b => Math.max(b.recvTotal, b.recvQual, b.srcQual)));
    target.innerHTML = list.map(b => {
      const h = v => v > 0 ? Math.max(2, Math.round(v / max * 130)) + 'px' : '1px';
      const label = state.gran === 'week' ? weekLabel(b.key) : b.key.slice(5);
      return '<div class="bucket" title="' + esc(label) + ' 收件总数 ' + b.recvTotal + ' / 收件合格 ' + b.recvQual + ' / 寻源合格 ' + b.srcQual + '">' +
        '<div class="bars">' +
        '<div class="bar b1" style="height:' + h(b.recvTotal) + '"></div>' +
        '<div class="bar b2" style="height:' + h(b.recvQual) + '"></div>' +
        '<div class="bar b3" style="height:' + h(b.srcQual) + '"></div>' +
        '</div><div class="lbl">' + esc(label) + '</div></div>';
    }).join('');
  }

  function renderMatrix(rows) {
    const roleOrder = new Map((DATA.roles || []).map(r => [r.name, r.roleId || '']));
    const roleNames = new Set();
    rows.forEach(r => roleNames.add(r.roleName));
    const roleList = [...roleNames].sort((a, b) => (roleOrder.get(a) || 'zzz').localeCompare(roleOrder.get(b) || 'zzz'));
    const colList = state.platform === 'all' ? PLATFORMS.map(p => p.id).concat(rows.some(r => r.platform === 'unknown') ? ['unknown'] : []) : [state.platform];
    const agg = new Map();
    for (const r of rows) {
      const k = r.roleName + '|' + r.platform;
      let v = agg.get(k);
      if (!v) { v = { recvTotal: 0, recvQual: 0, srcQual: 0 }; agg.set(k, v); }
      if (r.channel === '收件') { v.recvTotal += r.total; v.recvQual += r.qualified; }
      if (r.channel === '寻源') v.srcQual += r.qualified;
    }
    const table = $('matrix');
    if (!roleList.length) { table.innerHTML = '<tr><td class="hint">当前筛选无数据</td></tr>'; return; }
    let html = '<thead><tr><th>岗位</th>' + colList.map(p => '<th class="num">' + esc(platformLabel(p)) + '</th>').join('') + '</tr></thead><tbody>';
    for (const roleName of roleList) {
      html += '<tr><td class="role-cell">' + esc(roleName) + '</td>';
      for (const p of colList) {
        const v = agg.get(roleName + '|' + p) || { recvTotal: 0, recvQual: 0, srcQual: 0 };
        const empty = !v.recvTotal && !v.recvQual && !v.srcQual;
        html += '<td class="num' + (empty ? '' : ' clickable') + '" data-role="' + esc(roleName) + '" data-platform="' + esc(p) + '">' +
          (empty ? '<span class="hint">—</span>' : '收 ' + v.recvTotal + '（合 ' + v.recvQual + '）<br>寻 ' + v.srcQual) + '</td>';
      }
      html += '</tr>';
    }
    html += '</tbody>';
    table.innerHTML = html;
    [...table.querySelectorAll('td.clickable')].forEach(td => td.addEventListener('click', () => {
      $('role').value = td.dataset.role;
      $('platform').value = td.dataset.platform;
      state.role = $('role').value;
      state.platform = $('platform').value;
      renderAll();
    }));
  }

  function platformAgg(rowsAll, kwRows) {
    const base = rowsAll.filter(r => inRange(r.date) && matchRole(r.roleName) && matchPlatform(r.platform));
    const agg = new Map();
    const get = p => {
      let v = agg.get(p);
      if (!v) { v = { recvTotal: 0, recvQual: 0, srcTotal: 0, srcQual: 0, scanned: 0 }; agg.set(p, v); }
      return v;
    };
    for (const r of base) {
      const v = get(r.platform);
      if (r.channel === '收件') { v.recvTotal += r.total; v.recvQual += r.qualified; }
      if (r.channel === '寻源') { v.srcTotal += r.total; v.srcQual += r.qualified; }
    }
    for (const k of kwRows) get(k.platform).scanned += k.scanned;
    const cols = state.platform === 'all' ? PLATFORMS.map(p => p.id).concat(agg.has('unknown') ? ['unknown'] : []) : [state.platform];
    return { agg, cols };
  }

  function renderPlatforms(rowsAll, kwRows) {
    const { agg, cols } = platformAgg(rowsAll, kwRows);
    const table = $('platforms');
    const pct = (a, b) => b > 0 ? (a / b * 100).toFixed(1) + '%' : '—';
    let html = '<thead><tr><th>平台</th><th class="num">收件数</th><th class="num">收件合格</th><th class="num">收件合格率</th>' +
      '<th class="num">寻源入账</th><th class="num">寻源合格</th><th class="num">寻源合格率</th><th class="num">扫卡数</th><th class="num">每合格扫卡</th></tr></thead><tbody>';
    for (const p of cols) {
      const v = agg.get(p) || { recvTotal: 0, recvQual: 0, srcTotal: 0, srcQual: 0, scanned: 0 };
      const scanPer = v.srcQual > 0 ? (v.scanned / v.srcQual).toFixed(1) : '—';
      html += '<tr><td>' + esc(platformLabel(p)) + '</td>' +
        '<td class="num">' + v.recvTotal + '</td><td class="num">' + v.recvQual + '</td><td class="num">' + pct(v.recvQual, v.recvTotal) + '</td>' +
        '<td class="num">' + v.srcTotal + '</td><td class="num">' + v.srcQual + '</td><td class="num">' + pct(v.srcQual, v.srcTotal) + '</td>' +
        '<td class="num">' + v.scanned + '</td><td class="num">' + scanPer + '</td></tr>';
    }
    html += '</tbody>';
    table.innerHTML = html;
  }

  function keywordGroups(kwRows) {
    const groups = new Map();
    for (const r of kwRows) {
      if (r.kind !== 'keyword') continue;
      const key = r.roleName + '|' + r.keyword;
      let g = groups.get(key);
      if (!g) { g = { roleName: r.roleName, keyword: r.keyword, scanned: 0, ledgerTotal: 0, qualified: 0 }; groups.set(key, g); }
      g.scanned += r.scanned; g.ledgerTotal += r.ledgerTotal; g.qualified += r.qualified;
    }
    return [...groups.values()];
  }

  function renderKeywords(kwRows) {
    const table = $('keywords');
    const list = keywordGroups(kwRows).sort((a, b) => b.qualified - a.qualified || b.ledgerTotal - a.ledgerTotal || b.scanned - a.scanned);
    const hint = document.getElementById('keywordHint');
    if (hint) hint.textContent = list.length > 150 ? '共 ' + list.length + ' 条，仅显示前 150 条' : '';
    if (!list.length) { table.innerHTML = '<tr><td class="hint">当前筛选无关键词数据</td></tr>'; return; }
    let html = '<thead><tr><th>岗位</th><th>关键词</th><th class="num">扫卡数</th><th class="num">入账数</th><th class="num">合格数</th><th class="num">合格率</th><th class="num">每合格扫卡</th></tr></thead><tbody>';
    for (const g of list.slice(0, 150)) {
      const rate = g.ledgerTotal > 0 ? (g.qualified / g.ledgerTotal * 100).toFixed(1) + '%' : '—';
      const scanPer = g.qualified > 0 ? (g.scanned / g.qualified).toFixed(1) : '—';
      html += '<tr><td>' + esc(g.roleName) + '</td><td>' + esc(g.keyword) + '</td>' +
        '<td class="num">' + g.scanned + '</td><td class="num">' + g.ledgerTotal + '</td><td class="num">' + g.qualified + '</td><td class="num">' + rate + '</td><td class="num">' + scanPer + '</td></tr>';
    }
    html += '</tbody>';
    table.innerHTML = html;
  }

  function renderZeroKeywords(kwRows) {
    const list = keywordGroups(kwRows)
      .filter(g => g.qualified === 0 && (g.scanned > 0 || g.ledgerTotal > 0))
      .sort((a, b) => b.scanned - a.scanned || b.ledgerTotal - a.ledgerTotal);
    const panel = $('zeroPanel');
    const table = $('zeroKeywords');
    if (!list.length) { panel.style.display = 'none'; return; }
    panel.style.display = '';
    let html = '<thead><tr><th>岗位</th><th>关键词</th><th class="num">扫卡数</th><th class="num">入账数</th><th class="num">合格数</th></tr></thead><tbody>';
    for (const g of list.slice(0, 80)) {
      html += '<tr><td>' + esc(g.roleName) + '</td><td>' + esc(g.keyword) + '</td>' +
        '<td class="num">' + g.scanned + '</td><td class="num">' + g.ledgerTotal + '</td><td class="num">0</td></tr>';
    }
    table.innerHTML = html + '</tbody>';
  }

  function renderList(listId, countId, rows, emptyText) {
    const table = $(listId);
    $(countId).textContent = rows.length ? '（' + rows.length + ' 条）' : '';
    if (!rows.length) { table.innerHTML = '<tr><td class="hint">' + emptyText + '</td></tr>'; return; }
    let html = '<thead><tr><th>岗位</th><th>姓名</th><th>平台</th><th>日期</th><th>渠道</th><th>关键词</th><th>状态</th><th>备注</th></tr></thead><tbody>';
    for (const r of rows.slice(0, 200)) {
      html += '<tr><td>' + esc(r.roleName) + '</td><td>' + esc(r.name) + '</td><td>' + esc(platformLabel(r.platform)) + '</td>' +
        '<td>' + esc(r.date) + '</td><td>' + esc(r.channel) + '</td><td>' + esc(r.keyword || '') + '</td><td>' + esc(r.status) + '</td>' +
        '<td style="white-space:normal;min-width:260px">' + esc(r.note || '') + '</td></tr>';
    }
    if (rows.length > 200) html += '<tr><td colspan="8" class="hint">共 ' + rows.length + ' 条，仅显示前 200 条</td></tr>';
    table.innerHTML = html + '</tbody>';
  }

  function renderLists() {
    const filter = r => inRange(r.date) && matchRole(r.roleName) && matchPlatform(r.platform) && matchChannel(r.channel);
    const pending = (DATA.pending || []).filter(filter);
    const toScreen = (DATA.toScreen || []).filter(filter);
    renderList('pending', 'pendingCount', pending, '当前筛选没有待确认事项');
    renderList('toScreen', 'screenCount', toScreen, '当前筛选没有待初筛的人');
  }
  function renderRecommend(kwRows) {
    const panel = $('recommendPanel');
    const table = $('recommend');
    const list = kwRows.filter(r => r.kind === 'recommend');
    if (!list.length) { panel.style.display = 'none'; return; }
    panel.style.display = '';
    const groups = new Map();
    for (const r of list) {
      const key = r.roleName + '|' + r.platform;
      let g = groups.get(key);
      if (!g) { g = { roleName: r.roleName, platform: r.platform, scanned: 0, ledgerTotal: 0, qualified: 0 }; groups.set(key, g); }
      g.scanned += r.scanned; g.ledgerTotal += r.ledgerTotal; g.qualified += r.qualified;
    }
    const rows = [...groups.values()].sort((a, b) => b.qualified - a.qualified || b.ledgerTotal - a.ledgerTotal);
    let html = '<thead><tr><th>岗位</th><th>平台</th><th class="num">扫卡数</th><th class="num">入账数</th><th class="num">合格数</th></tr></thead><tbody>';
    for (const g of rows) {
      html += '<tr><td>' + esc(g.roleName) + '</td><td>' + esc(platformLabel(g.platform)) + '</td><td class="num">' + g.scanned + '</td><td class="num">' + g.ledgerTotal + '</td><td class="num">' + g.qualified + '</td></tr>';
    }
    table.innerHTML = html + '</tbody>';
  }

  function renderHealth() {
    const h = DATA.health || {};
    const src = h.platformSource || {};
    const items = [
      '台账 ' + (h.ledgerRows || 0) + ' 行；seen ' + (h.seenRows || 0) + ' 行；合计 ' + ((h.ledgerRows || 0) + (h.seenRows || 0)) + ' 行',
      '平台来源：ID 前缀 ' + (src.id || 0) + ' · 推荐页归 BOSS ' + (src.recommend || 0) + ' · seen 回填 ' + (src.seen || 0) + ' · seen 推断 ' + (src.inferred || 0) + ' · 未知平台 ' + (h.unknownPlatform || 0),
      '渠道未知 ' + (h.unknownChannel || 0) + ' · 日期未知 ' + (h.unknownDate || 0) + ' · 岗位未在表 ' + (h.unknownRole || 0),
      '状态未识别 ' + (h.unclassifiedStatus || 0) + ' · 待确认（未计入合格）' + (h.decisionRows || 0) + ' · 合格但缺 qualified_at ' + (h.qualifiedMissingQualifiedAt || 0),
      'seen 无有效日期 ' + (h.seenUnknownDate || 0) + ' · 未标注关键词（keyword=search）扫卡 ' + (h.seenUnlabeledKeyword || 0) + ' 张 / 台账 ' + (h.ledgerUnlabeledKeyword || 0) + ' 条（不计入关键词表）'
    ];
    $('health').innerHTML = items.map(t => '<li>' + esc(t) + '</li>').join('');
    const defs = DATA.definitions || {};
    $('definitions').innerHTML = Object.keys(defs).map(k => '<div><b>' + esc(k) + '</b>：' + esc(defs[k]) + '</div>').join('');
  }

  function renderAll() {
    const rows = (DATA.days || []).filter(dayMatches);
    const kwRows = (DATA.keywords || []).filter(kwMatches);
    renderKpis(rows, kwRows);
    renderTrend(rows);
    renderMatrix(rows);
    renderPlatforms(DATA.days || [], kwRows);
    renderKeywords(kwRows);
    renderZeroKeywords(kwRows);
    renderRecommend(kwRows);
    renderLists();
  }

  initFilters();
  renderHealth();
  renderAll();
})();
</script>
</body>
</html>
`;
}

export async function generateBoard({ workspace, out, json = false } = {}) {
  const root = await resolveWorkspace(workspace);
  const metrics = await buildMetrics({ workspace: root });
  const html = renderBoardHtml(metrics);
  const outRel = out ? String(out) : BOARD_HTML_PATH;
  await writeTextAtomic(root, outRel, html);
  const written = [outRel];
  if (json) {
    const jsonRel = outRel === BOARD_HTML_PATH ? BOARD_JSON_PATH : outRel.replace(/\.html?$/i, '') + '.json';
    await writeTextAtomic(root, jsonRel, `${JSON.stringify(metrics, null, 2)}\n`);
    written.push(jsonRel);
  }
  return { root, metrics, written };
}

export async function metricsCLI(argv) {
  const flags = parseArgs(argv, { booleans: ['json'] });
  assertKnownFlags(flags, ['workspace', 'out', 'json']);
  if (!flags.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace');
  const { metrics, written } = await generateBoard({
    workspace: flags.workspace,
    out: flags.out,
    json: Boolean(flags.json)
  });
  return {
    ok: true,
    out: written[0],
    written,
    range: metrics.range,
    ledgerRows: metrics.health.ledgerRows,
    seenRows: metrics.health.seenRows,
    dayRows: metrics.days.length,
    keywordRows: metrics.keywords.length,
    health: metrics.health
  };
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await metricsCLI(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
