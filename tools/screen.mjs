import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  appError,
  assertKnownFlags,
  cardIdentity,
  failJson,
  isMain,
  outputJson,
  parseArgs,
  readStdin,
  resolveWorkspace
} from './lib.mjs';
import { loadSeenRows } from './seen.mjs';
import { getRoleContext } from './role-context.mjs';

const SCHOOL_211 = new Set(`北京大学 清华大学 中国人民大学 北京航空航天大学 北京理工大学 中国农业大学 北京师范大学 中央民族大学 北京交通大学 北京工业大学 北京科技大学 北京化工大学 北京邮电大学 北京林业大学 北京中医药大学 北京外国语大学 中国传媒大学 中央财经大学 对外经济贸易大学 北京体育大学 中央音乐学院 中国政法大学 华北电力大学 中国矿业大学 中国石油大学 中国地质大学 复旦大学 上海交通大学 同济大学 华东师范大学 上海外国语大学 东华大学 上海财经大学 上海大学 华东理工大学 南开大学 天津大学 天津医科大学 河北工业大学 太原理工大学 内蒙古大学 大连理工大学 东北大学 辽宁大学 大连海事大学 吉林大学 东北师范大学 延边大学 哈尔滨工业大学 哈尔滨工程大学 东北农业大学 东北林业大学 南京大学 东南大学 南京航空航天大学 南京理工大学 河海大学 南京农业大学 中国药科大学 南京师范大学 苏州大学 江南大学 南京邮电大学 浙江大学 中国科学技术大学 合肥工业大学 安徽大学 厦门大学 福州大学 南昌大学 山东大学 中国海洋大学 郑州大学 武汉大学 华中科技大学 武汉理工大学 华中师范大学 华中农业大学 中南财经政法大学 湖南大学 中南大学 湖南师范大学 中山大学 华南理工大学 暨南大学 华南师范大学 广西大学 海南大学 四川大学 电子科技大学 西南交通大学 西南财经大学 四川农业大学 贵州大学 云南大学 西藏大学 西安交通大学 西北工业大学 西北农林科技大学 西安电子科技大学 长安大学 陕西师范大学 西北大学 兰州大学 青海大学 宁夏大学 新疆大学 石河子大学 国防科技大学`.split(/\s+/));
const SCHOOL_985 = new Set(`北京大学 清华大学 中国人民大学 北京航空航天大学 北京理工大学 中国农业大学 北京师范大学 中央民族大学 南开大学 天津大学 大连理工大学 东北大学 吉林大学 哈尔滨工业大学 复旦大学 上海交通大学 同济大学 华东师范大学 南京大学 东南大学 浙江大学 中国科学技术大学 厦门大学 山东大学 中国海洋大学 武汉大学 华中科技大学 湖南大学 中南大学 中山大学 华南理工大学 四川大学 电子科技大学 重庆大学 西安交通大学 西北工业大学 西北农林科技大学 兰州大学 国防科技大学`.split(/\s+/));
const DOUBLE_FIRST_EXTRA = new Set(`北京协和医学院 首都师范大学 外交学院 中国人民公安大学 上海海洋大学 上海中医药大学 上海体育学院 上海音乐学院 上海科技大学 天津工业大学 天津中医药大学 山西大学 南京林业大学 南京信息工程大学 南京医科大学 南京中医药大学 中国美术学院 宁波大学 福建师范大学 河南大学 湘潭大学 华南农业大学 广州医科大学 广州中医药大学 南方科技大学 成都理工大学 西南石油大学 成都中医药大学 昆明理工大学 延边大学 东北农业大学 东北林业大学 海南大学 广西大学 贵州大学 云南大学 西藏大学 青海大学 宁夏大学 新疆大学 石河子大学`.split(/\s+/));
const EQUIV_211 = new Set(['广东工业大学', '桂林电子科技大学', '南京邮电大学', '西安邮电大学', '重庆邮电大学', '深圳大学']);
const EQUIV_985 = new Set(['西安电子科技大学', '中国科学院大学', '国防科技大学']);
const BAD_WORDS = ['专升本', '自考', '成考', '网络教育', '开放大学', '非全日制', '成人教育', '独立学院'];
const BAD_SCHOOL_PARTS = ['信息科技学院', '移通学院', '华立学院', '继续教育学院', '城市学院', '城南学院', '理工学院', '武昌分校', '新华学院', '珠海学院', '广州学院', '工程技术学院', '文理学院', '鹿山学院', '广陵学院'];
const DEGREE_RANK = { '高中': 1, '中专': 1, '大专': 2, '本科': 3, '硕士': 4, '博士': 5 };
const SCHOOL_TIERS = ['none', '211', '985', 'doublefirst'];

function parseCardsPayload(text, label = '输入') {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw appError('INPUT_INVALID', `${label}必须是合法 JSON`);
  }
  const cards = Array.isArray(value) ? value : (value?.cards ?? value?.candidates ?? value?.items ?? value?.hits);
  if (!Array.isArray(cards)) throw appError('INPUT_INVALID', `${label}必须是卡片数组，或包含 cards/candidates/items/hits 数组的对象`);
  return cards;
}

function globToRegExp(pattern) {
  let out = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        out += '.*';
        i += 1;
        if (pattern[i + 1] === '/') i += 1;
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else {
      const SPECIAL = new Set(['.', '+', '^', '$', '{', '}', '(', ')', '|', '[', ']', String.fromCharCode(92)]);
      out += SPECIAL.has(ch) ? String.fromCharCode(92) + ch : ch;
    }
  }
  return new RegExp(`${out}$`);
}

async function walkFiles(dir, out) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) await walkFiles(abs, out);
    else if (entry.isFile()) out.push(abs);
  }
}

async function resolveInputFiles(root, rawPatterns) {
  const files = [];
  for (const raw of rawPatterns.split(',').map(s => s.trim()).filter(Boolean)) {
    const normalized = raw.split(String.fromCharCode(92)).join('/');
    if (path.isAbsolute(raw)) {
      throw appError('ARGS_INVALID', `--files 请使用工作区相对路径：${raw}`);
    }
    if (!/[*?]/.test(normalized)) {
      const abs = path.join(root, normalized);
      try {
        const text = await readFile(abs, 'utf8');
        if (!text.trim()) continue;
        files.push({ abs, text });
      } catch {
        throw appError('INPUT_INVALID', `无法读取文件：${raw}`);
      }
      continue;
    }
    const segments = normalized.split('/');
    const staticParts = [];
    for (const seg of segments) {
      if (/[*?]/.test(seg)) break;
      staticParts.push(seg);
    }
    const base = path.join(root, ...staticParts);
    const all = [];
    await walkFiles(base, all);
    const re = globToRegExp(normalized);
    const matched = all
      .map(abs => ({ abs, rel: path.relative(root, abs).split(path.sep).join('/') }))
      .filter(item => re.test(item.rel))
      .sort((a, b) => a.rel.localeCompare(b.rel));
    if (!matched.length) throw appError('INPUT_INVALID', `--files 未匹配到文件：${raw}`);
    for (const item of matched) {
      const text = await readFile(item.abs, 'utf8');
      if (!text.trim()) continue;
      files.push({ abs: item.abs, text });
    }
  }
  return files;
}

function firstText(...values) {
  for (const value of values) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return '';
}

function parseAge(card) {
  for (const value of [card.age, card.ageShow, card.baseInfo, card.meta]) {
    if (value === undefined || value === null) continue;
    const m = String(value).match(/(\d{2})\s*岁?/);
    if (m) return Number(m[1]);
  }
  return null;
}

function parseYears(card) {
  if (typeof card.exp === 'number' && Number.isFinite(card.exp)) return card.exp;
  for (const value of [card.experience, card.exp, card.baseInfo, card.meta]) {
    if (value === undefined || value === null) continue;
    const text = String(value);
    if (/1年以下/.test(text)) return 0.5;
    if (/应届|毕业/.test(text) && !/\d+\s*年/.test(text)) return 0;
    const m = text.match(/(\d+)\s*年/);
    if (m) return Number(m[1]);
  }
  return null;
}

function degreeFromText(text) {
  if (!text) return null;
  if (/博士/.test(text)) return '博士';
  if (/硕士|MBA|EMBA/.test(text)) return '硕士';
  if (/本科|Bachelor|学士/.test(text)) return '本科';
  if (/大专|专科/.test(text)) return '大专';
  if (/高中|中专/.test(text)) return '高中';
  return null;
}

function parseDegree(card) {
  const direct = firstText(card.degree, card.edu, card.educationLevel, card.eduLevel);
  if (direct) {
    const parsed = degreeFromText(direct);
    if (parsed) return parsed;
  }
  for (const value of [card.baseInfo, card.meta]) {
    const parsed = degreeFromText(firstText(value));
    if (parsed) return parsed;
  }
  if (Array.isArray(card.education)) {
    for (const item of card.education) {
      const parsed = degreeFromText(firstText(item?.degree, item?.degree_value, item?.name));
      if (parsed) return parsed;
    }
  }
  return null;
}

function cleanSchool(name) {
  return String(name ?? '').replace(/[（(].*?[）)]/g, '').replace(/·.*$/, '').trim();
}

function parseSchools(card) {
  const result = [];
  const add = value => {
    const cleaned = cleanSchool(value);
    if (cleaned && cleaned.length >= 4) result.push(cleaned);
  };
  if (typeof card.school === 'string') add(card.school);
  if (Array.isArray(card.schools)) card.schools.forEach(add);
  if (Array.isArray(card.education_list)) card.education_list.forEach(e => add(e?.school));
  if (Array.isArray(card.education)) {
    card.education.forEach(e => add(typeof e === 'string' ? e : e?.school));
  }
  for (const value of [card.experience, card.educationText, card.eduExp]) {
    if (!value) continue;
    const matches = String(value).match(/[\u4e00-\u9fa5A-Za-z（）()·]+?(?:大学|学院|学校|研究院|研究所|科学院)/g) || [];
    matches.forEach(add);
  }
  return [...new Set(result)];
}

function parseCities(card) {
  return [card.city, card.want_city, card.expectCity, card.expect, card.resDqName, card.workCity, card.location, card.area]
    .map(value => (value === undefined || value === null ? '' : String(value).trim()))
    .filter(Boolean);
}

function schoolMatchesTier(schools, tier) {
  if (tier === 'none') return true;
  return schools.some(s => {
    if (tier === '985') return SCHOOL_985.has(s) || EQUIV_985.has(s);
    if (tier === '211') return SCHOOL_211.has(s) || SCHOOL_985.has(s) || EQUIV_211.has(s) || EQUIV_985.has(s);
    if (tier === 'doublefirst') {
      return SCHOOL_211.has(s) || SCHOOL_985.has(s) || EQUIV_211.has(s) || EQUIV_985.has(s) || DOUBLE_FIRST_EXTRA.has(s);
    }
    return false;
  });
}

function parseDegreeFilter(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  if (!text) return null;
  if (/不限|无要求/.test(text) && !/本科|硕士|博士|大专/.test(text)) return null;
  return degreeFromText(text);
}

function parseYearsFilter(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  if (!text || /不限/.test(text)) return null;
  const range = text.match(/(\d+)\s*[-~至到]\s*\d+\s*年/);
  if (range) return Number(range[1]);
  const above = text.match(/(\d+)\s*年(?:及)?以?上/);
  if (above) return Number(above[1]);
  return null;
}

function parseAgeFilter(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  if (!text || /不限/.test(text)) return null;
  const below = text.match(/(\d+)\s*岁(?:及)?以?下|(\d+)\s*岁以内/);
  if (below) return Number(below[1] ?? below[2]);
  const range = text.match(/\d+\s*[-~至到]\s*(\d+)\s*岁/);
  if (range) return Number(range[1]);
  return null;
}

function tierFromHardConstraints(text) {
  if (!text) return null;
  if (/双一流/.test(text)) return 'doublefirst';
  if (/985/.test(text)) return '985';
  if (/211/.test(text)) return '211';
  // 一本无法从平台标签自动判定（如 51job 只标 211/985/双一流），不自动套 211 过滤，交详情人工核验
  if (/一本/.test(text)) return null;
  return null;
}
function screenCard(card, opts) {
  const missing = [];
  const reasons = [];
  if (opts.city && !/不限|全国/.test(opts.city)) {
    const cities = parseCities(card);
    const want = opts.city.replace(/市$/, '');
    if (!cities.length) missing.push('city');
    else if (!cities.some(value => value.replace(/市$/, '').includes(want) || value.includes(opts.city))) {
      reasons.push('city');
    }
  }
  const age = parseAge(card);
  if (opts.maxAge !== null) {
    if (age === null) missing.push('age');
    else if (age > opts.maxAge) reasons.push('age');
  }
  const years = parseYears(card);
  if (opts.minExp !== null) {
    if (years === null) missing.push('exp');
    else if (years < opts.minExp) reasons.push('exp');
  }
  const degree = parseDegree(card);
  const eduText = [card.experience, card.educationText, firstText(card.degree, card.edu, card.baseInfo, card.meta)]
    .filter(Boolean).join(' ');
  const schools = parseSchools(card);
  const hasBad = BAD_WORDS.some(word => eduText.includes(word)) || BAD_SCHOOL_PARTS.some(part => schools.some(school => school.includes(part)));
  if (opts.requireFulltime && hasBad) reasons.push('degree');
  if (opts.minDegree) {
    if (!degree) missing.push('degree');
    else if ((DEGREE_RANK[degree] ?? 0) < (DEGREE_RANK[opts.minDegree] ?? 0)) reasons.push('degree');
  }
  if (opts.schoolTier !== 'none') {
    if (hasBad) reasons.push('degree');
    else if (!schools.length) missing.push('degree');
    else if (!schoolMatchesTier(schools, opts.schoolTier)) reasons.push('degree');
  }
  return {
    reasons: [...new Set(reasons)],
    missing: [...new Set(missing)],
    age,
    years,
    degree,
    schools
  };
}

export async function screenCards({
  workspace,
  text,
  files,
  days = 90,
  now,
  platform,
  city = '',
  maxAge = null,
  minExp = null,
  minDegree = null,
  schoolTier = 'none',
  requireFulltime = false,
  role = null
} = {}) {
  const root = await resolveWorkspace(workspace);
  const nowMs = now ? Date.parse(now) : Date.now();
  if (!Number.isFinite(nowMs)) throw appError('ARGS_INVALID', '--now 必须是有效时间');
  let cards = [];
  if (files) {
    const list = await resolveInputFiles(root, files);
    for (const file of list) {
      const label = `文件 ${path.relative(root, file.abs)} `;
      cards.push(...parseCardsPayload(file.text, label));
    }
  } else {
    if (!text || !text.trim()) throw appError('INPUT_INVALID', '请通过 stdin 提供卡片 JSON，或用 --files 指定文件');
    cards = parseCardsPayload(text);
  }
  if (platform) {
    cards = cards.map(card => (card && typeof card === 'object' && !card.platform ? { ...card, platform } : card));
  }
  let roleApplied = null;
  if (role) {
    const ctx = await getRoleContext(workspace, role);
    const hc = ctx.sections?.hardConstraints ?? '';
    roleApplied = {
      roleId: ctx.role.roleId,
      city: ctx.filters?.city ?? '',
      degree: ctx.filters?.degree ?? null,
      experience: ctx.filters?.experience ?? null,
      age: ctx.filters?.age ?? null,
      schoolTier: tierFromHardConstraints(hc),
      requireFulltime: /统招|全日制|不含.*(?:自考|成考|专升本|非全日制)|统招全日制/.test(hc)
    };
    if (!city && roleApplied.city) city = roleApplied.city;
    if (maxAge === null) maxAge = parseAgeFilter(roleApplied.age);
    if (minExp === null) minExp = parseYearsFilter(roleApplied.experience);
    if (!minDegree) minDegree = parseDegreeFilter(roleApplied.degree);
    if (schoolTier === 'none' && roleApplied.schoolTier) schoolTier = roleApplied.schoolTier;
    if (!requireFulltime && roleApplied.requireFulltime) requireFulltime = true;
  }
  const opts = { city, maxAge, minExp, minDegree, schoolTier, requireFulltime };
  const { active } = await loadSeenRows(root, { days, now: nowMs });
  const filtered = [];
  const duplicates = [];
  const fresh = [];
  const seenFresh = new Set();
  for (const card of cards) {
    const identity = cardIdentity(card);
    if (active.has(identity.seen_key)) {
      filtered.push({ seen_key: identity.seen_key, name: card.name ?? '', platform: identity.platform });
      continue;
    }
    if (seenFresh.has(identity.seen_key)) {
      duplicates.push({ seen_key: identity.seen_key, name: card.name ?? '', platform: identity.platform });
      continue;
    }
    seenFresh.add(identity.seen_key);
    fresh.push({ ...card, seen_key: identity.seen_key, id_quality: identity.id_quality });
  }
  const passCards = [];
  const skipCards = [];
  for (const card of fresh) {
    const result = screenCard(card, opts);
    if (result.reasons.length) {
      skipCards.push({
        ...card,
        verdict: 'card_skip',
        reason: result.reasons[0],
        skip_reasons: result.reasons,
        screen: { missing: result.missing }
      });
    } else {
      passCards.push({ ...card, screen: { missing: result.missing } });
    }
  }
  return {
    ok: true,
    input_count: cards.length,
    new_count: fresh.length,
    filtered_count: filtered.length,
    duplicate_count: duplicates.length,
    counts: {
      pass: passCards.length,
      skip: skipCards.length,
      review: passCards.filter(card => card.screen.missing.length > 0).length
    },
    applied: {
      role: roleApplied,
      platform: platform ?? null,
      city: city || null,
      maxAge,
      minExp,
      minDegree,
      schoolTier,
      requireFulltime
    },
    cards: passCards,
    skip: skipCards,
    filtered,
    duplicates
  };
}

async function main(argv) {
  const flags = parseArgs(argv);
  assertKnownFlags(flags, [
    'workspace', 'days', 'now', 'files', 'platform', 'role',
    'city', 'max-age', 'min-exp', 'min-degree', 'school-tier', 'require-fulltime'
  ]);
  if (!flags.workspace) throw appError('ARGS_INVALID', '必须指定 --workspace');
  const days = flags.days === undefined ? 90 : Number(flags.days);
  if (!Number.isFinite(days) || days < 0) throw appError('ARGS_INVALID', '--days 必须是非负数');
  const parseNumber = (value, name) => {
    if (value === undefined) return null;
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) throw appError('ARGS_INVALID', `--${name} 必须是非负数`);
    return num;
  };
  const maxAge = parseNumber(flags['max-age'], 'max-age');
  const minExp = parseNumber(flags['min-exp'], 'min-exp');
  const minDegree = flags['min-degree'] ? parseDegreeFilter(flags['min-degree']) : null;
  if (flags['min-degree'] && !minDegree) throw appError('ARGS_INVALID', '--min-degree 必须是 大专/本科/硕士/博士');
  const schoolTier = flags['school-tier'] ?? 'none';
  if (!SCHOOL_TIERS.includes(schoolTier)) throw appError('ARGS_INVALID', `--school-tier 必须是 ${SCHOOL_TIERS.join('/')}`);
  const requireFulltime = flags['require-fulltime'] === 'true' || flags['require-fulltime'] === '1';
  const text = flags.files ? '' : await readStdin();
  return screenCards({
    workspace: flags.workspace,
    text,
    files: flags.files,
    days,
    now: flags.now,
    platform: flags.platform,
    role: flags.role,
    city: flags.city ?? '',
    maxAge,
    minExp,
    minDegree,
    schoolTier,
    requireFulltime
  });
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    outputJson(await main(argv));
  } catch (error) {
    failJson(error, argv);
  }
}
