#!/usr/bin/env node
// Dev-only: fill the 2026 chronicle with a rich demo set.
//
//   node scripts/dev/seed-chronicle-2026.mjs
//
// Targets the development profile (%APPDATA%/island-dev/app.db) unless
// ISLAND_USER_DATA points elsewhere. It backs up
// the database first, then adds:
// seasons, challenges, works, chronicle moments, completed tasks, monthly
// snapshots and (only when the existing summary is still a template) a 2026
// annual summary. It does not touch the diary vault.
//
// Safe to rerun after restoring the backup; the seed marker season aborts a
// second run. better-sqlite3 is built for Electron's ABI, so the script
// relaunches itself with ELECTRON_RUN_AS_NODE when started from plain Node.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(import.meta.url);

if (!process.versions.electron) {
  const root = path.resolve(path.dirname(SCRIPT), "..", "..");
  const electron = process.platform === "win32"
    ? path.join(root, "node_modules", "electron", "dist", "electron.exe")
    : path.join(root, "node_modules", ".bin", "electron");
  const result = spawnSync(electron, [SCRIPT, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
  if (result.error) {
    console.error(`Cannot launch Electron: ${result.error.message}`);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

// Same location Electron derives in `configureUserDataProfile()`.
const appData = process.platform === "win32"
  ? process.env.APPDATA
  : process.platform === "darwin"
    ? path.join(os.homedir(), "Library", "Application Support")
    : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
const userData =
  process.env.ISLAND_USER_DATA?.trim() ||
  path.join(appData, "island-dev");
const dbPath = path.join(userData, "app.db");

if (!fs.existsSync(dbPath)) {
  console.error(`No development database at ${dbPath}`);
  console.error("Run `npm run electron:dev` once so the schema and default domains exist.");
  process.exit(1);
}

const Database = (await import("better-sqlite3")).default;
const db = new Database(dbPath);
db.pragma("busy_timeout = 5000");
db.pragma("foreign_keys = ON");

const MARKER_TITLE = "2026 · 春";
if (db.prepare("SELECT 1 FROM growth_seasons WHERE title = ?").get(MARKER_TITLE)) {
  console.log("2026 chronicle demo already seeded; restore the backup first to reseed.");
  process.exit(0);
}
if (!db.prepare("SELECT 1 FROM growth_capabilities LIMIT 1").get()) {
  console.error("No capabilities found; run scripts/dev/seed-growth.mjs first.");
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = path.join(userData, `before-chronicle-2026-${stamp}.db`);
await db.backup(backupPath);
console.log(`Backup → ${backupPath}`);

/** Resolve a seeded capability by name; fall back to the first active row. */
const findCapability = db.prepare(`
  SELECT id FROM growth_capabilities
  WHERE name = ? AND status != 'archived'
  ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, id
  LIMIT 1
`);
const firstActive = db.prepare(
  "SELECT id FROM growth_capabilities WHERE status = 'active' ORDER BY id LIMIT 1",
);
function capabilityId(name) {
  return Number((findCapability.get(name) ?? firstActive.get()).id);
}

const insertSeason = db.prepare(`
  INSERT INTO growth_seasons (title, start_date, end_date, theme, closed_at, outcome, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);
const insertChallenge = db.prepare(`
  INSERT INTO growth_challenges
    (capability_id, season_id, title, description, criteria, reflection, body,
     difficulty_level, status, resolved_on, created_at, sort_order)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const insertArtifact = db.prepare(`
  INSERT INTO growth_artifacts
    (capability_id, challenge_id, title, kind, url, note, body, created_on, ended_on, created_at)
  VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?)
`);
const insertEntry = db.prepare(`
  INSERT INTO growth_chronicle_entries (entry_month, text, created_at, updated_at)
  VALUES (?, ?, ?, ?)
`);
const insertTask = db.prepare(`
  INSERT INTO growth_tasks
    (title, notes, capability_id, challenge_id, scheduled_date, due_date, completed_at, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
const insertSnapshot = db.prepare(`
  INSERT INTO growth_snapshots (capability_id, level, note, taken_at)
  VALUES (?, ?, ?, ?)
`);

const SEASONS = [
  {
    key: "spring",
    title: "2026 · 春",
    start: "2026-01-05",
    end: "2026-03-29",
    theme: "green",
    closedAt: "2026-03-29 20:00:00",
    outcome: "在阅读、写作和知识体系上完成第一轮重建。",
    createdAt: "2026-01-02 09:00:00",
  },
  {
    key: "summer",
    title: "2026 · 夏",
    start: "2026-04-06",
    end: "2026-06-28",
    theme: "gold",
    closedAt: "2026-06-28 20:00:00",
    outcome: "用实习、Demo 和公开分享验证了表达能力。",
    createdAt: "2026-04-03 09:00:00",
  },
  {
    key: "autumn",
    title: "2026 · 秋",
    start: "2026-07-06",
    end: "2026-09-27",
    theme: "violet",
    closedAt: "2026-09-27 20:00:00",
    outcome: "把项目、协作与复盘串成了一条线。",
    createdAt: "2026-07-03 09:00:00",
  },
];

const CHALLENGES = [
  {
    key: "spring_knowledge",
    season: "spring",
    cap: "知识体系构建",
    title: "建立个人知识地图",
    description: "把一年读过的书、课程和项目整理成一张可导航的知识地图。",
    criteria: "输出一张覆盖 4 个领域的地图，并能用 10 分钟讲清结构。",
    reflection: "第一次把零散笔记连成结构，发现真正的缺口在「连接」而不是「收集」。",
    body: "过程：先按领域列节点，再补连接，最后做一次公开讲解。",
    difficulty: 5,
    status: "passed",
    resolvedOn: "2026-03-15",
    sort: 0,
    createdAt: "2026-01-06 09:00:00",
  },
  {
    key: "spring_writing",
    season: "spring",
    cap: "技术写作",
    title: "连续 30 天写作",
    description: "每天写一点，把表达从「想清楚」推进到「写清楚」。",
    criteria: "30 天每天至少 300 字，最后一次复盘。",
    reflection: "第 18 天最想放弃，撑过去之后手感明显稳定了。",
    body: "每天一个主题，第二天早上回看前一天的内容。",
    difficulty: 4,
    status: "passed",
    resolvedOn: "2026-02-20",
    sort: 1,
    createdAt: "2026-01-20 09:00:00",
  },
  {
    key: "spring_reading",
    season: "spring",
    cap: "结构化阅读",
    title: "搭建阅读工作流",
    description: "让「读完就忘」变成「读完能用」。",
    criteria: "连续 8 周每周完成一篇结构化笔记，并至少引用一次。",
    reflection: "把笔记模板从摘抄改成论证链之后，回看频率高了。",
    body: "每本书只留一页结构图，再挑一个观点写成短文。",
    difficulty: 4,
    status: "passed",
    resolvedOn: "2026-03-05",
    sort: 2,
    createdAt: "2026-01-08 09:00:00",
  },
  {
    key: "spring_emotion",
    season: "spring",
    cap: "情绪命名",
    title: "情绪日志 60 天",
    description: "记录触发点，而不是只记录心情好坏。",
    criteria: "连续 60 天每天记录一次，至少区分 3 种相近感受。",
    reflection: "坚持到第 41 天后中断，发现触发点主要是睡眠不足。",
    body: "先写事件，再写身体感受，最后写一个可执行的动作。",
    difficulty: 3,
    status: "failed",
    resolvedOn: "2026-03-28",
    sort: 3,
    createdAt: "2026-01-26 09:00:00",
  },
  {
    key: "summer_demo",
    season: "summer",
    cap: "产品思维",
    title: "发布可玩的游戏 Demo",
    description: "做一个 3 分钟能玩完、能发给别人试玩的切片。",
    criteria: "3 分钟可玩循环 + 一次外部试玩 + 一份复盘。",
    reflection: "最花时间的不是玩法，而是让第一次打开的人知道该做什么。",
    body: "先做垂直切片，再补音效和引导；每周一次试玩。",
    difficulty: 5,
    status: "passed",
    resolvedOn: "2026-06-08",
    sort: 0,
    createdAt: "2026-04-08 09:00:00",
  },
  {
    key: "summer_talk",
    season: "summer",
    cap: "公开演讲",
    title: "完成一次公开技术分享",
    description: "把实习里做的东西讲给不在场的人听。",
    criteria: "40 分钟分享 + 10 分钟问答，至少 3 个外部反馈。",
    reflection: "开场 30 秒说结论之后，现场明显更专注。",
    body: "先写一页纸的结论，再反推内容和例子。",
    difficulty: 4,
    status: "passed",
    resolvedOn: "2026-05-18",
    sort: 1,
    createdAt: "2026-04-20 09:00:00",
  },
  {
    key: "summer_sysdesign",
    season: "summer",
    cap: "系统设计",
    title: "系统设计模拟 10 场",
    description: "用模拟把设计取舍练成肌肉记忆。",
    criteria: "10 场模拟，至少 7 场达到通过标准。",
    reflection: "从「堆技术」转向「先说约束和取舍」，通过率才稳定。",
    body: "每场先写非目标和容量假设，再画组件图。",
    difficulty: 5,
    status: "passed",
    resolvedOn: "2026-06-20",
    sort: 2,
    createdAt: "2026-05-02 09:00:00",
  },
  {
    key: "summer_strength",
    season: "summer",
    cap: "力量训练",
    title: "力量训练稳定 8 周",
    description: "把训练从「有空就去」变成固定节奏。",
    criteria: "连续 8 周每周 2 次，记录重量和主观强度。",
    reflection: "固定周一/周四之后，缺席次数明显下降。",
    body: "每次只练三个动作，先保证动作质量。",
    difficulty: 3,
    status: "passed",
    resolvedOn: "2026-06-15",
    sort: 3,
    createdAt: "2026-04-16 09:00:00",
  },
  {
    key: "summer_phone",
    season: "summer",
    cap: "睡眠规律",
    title: "戒掉睡前刷手机",
    description: "把睡前的一小时还给自己。",
    criteria: "连续 21 天睡前 1 小时不碰手机。",
    reflection: "第 12 天破功，改成把手机放到客厅后才稳定。",
    body: "先换床头闹钟，再把充电器移出卧室。",
    difficulty: 2,
    status: "failed",
    resolvedOn: "2026-06-30",
    sort: 4,
    createdAt: "2026-06-09 09:00:00",
  },
  {
    key: "autumn_fullstack",
    season: "autumn",
    cap: "执行系统设计",
    title: "独立完成一个全栈项目",
    description: "从需求、设计到部署，完整跑一遍。",
    criteria: "可部署、有真实用户、能演示完整链路。",
    reflection: "真正拖慢进度的是部署和错误处理，不是功能本身。",
    body: "先做最小可用版本，再补监控和错误处理。",
    difficulty: 5,
    status: "passed",
    resolvedOn: "2026-09-10",
    sort: 0,
    createdAt: "2026-07-07 09:00:00",
  },
  {
    key: "autumn_collab",
    season: "autumn",
    cap: "团队协作",
    title: "组织一次多人协作复盘",
    description: "让复盘从互相解释变成共同改进。",
    criteria: "完成一次 6 人以上复盘，产出 3 条可执行改动。",
    reflection: "提前发材料之后，现场不再花时间同步背景。",
    body: "会前收事实，会上只讨论取舍和下一步。",
    difficulty: 4,
    status: "passed",
    resolvedOn: "2026-08-22",
    sort: 1,
    createdAt: "2026-07-20 09:00:00",
  },
  {
    key: "autumn_review",
    season: "autumn",
    cap: "复盘习惯",
    title: "把月度复盘变成习惯",
    description: "每月留一个小时，看看哪些动作值得继续。",
    criteria: "连续 3 个月完成复盘并写下下一步。",
    reflection: "复盘只写可改变的部分之后，执行率提高了。",
    body: "固定每月最后一个周五，先写事实再写判断。",
    difficulty: 3,
    status: "passed",
    resolvedOn: "2026-09-15",
    sort: 2,
    createdAt: "2026-07-01 09:00:00",
  },
  {
    key: "autumn_run",
    season: "autumn",
    cap: "有氧耐力",
    title: "完成半程马拉松",
    description: "用 12 周训练完成一次半马。",
    criteria: "完成一次半马，配速不低于 6:30。",
    reflection: "训练到第 10 周因膝伤放弃，决定明年再来。",
    body: "前 8 周堆有氧，后面加一次长距离。",
    difficulty: 4,
    status: "abandoned",
    resolvedOn: "2026-09-27",
    sort: 3,
    createdAt: "2026-07-06 09:00:00",
  },
  {
    key: "winter_review",
    season: "current",
    cap: "复盘习惯",
    title: "秋招复盘与方向确定",
    description: "把这一轮秋招整理成可复用的经验。",
    criteria: "整理投递 / 面试 / 反馈，写下明年要补的两项能力。",
    reflection: "把失败样本和通过样本放在一起看，方向清楚了很多。",
    body: "先统计，再分类，最后只留三条行动。",
    difficulty: 4,
    status: "passed",
    resolvedOn: "2026-11-30",
    sort: 3,
    createdAt: "2026-11-29 09:00:00",
  },
  {
    key: "winter_talk",
    season: "current",
    cap: "公开演讲",
    title: "年度总结演讲",
    description: "用 20 分钟把 2026 年讲成一个完整的故事。",
    criteria: "20 分钟年度复盘 + 一页明年计划。",
    reflection: "",
    body: "准备中：先写提纲，再做一次内部试讲。",
    difficulty: 3,
    status: "open",
    resolvedOn: null,
    sort: 4,
    createdAt: "2026-11-29 09:00:00",
  },
];

const ARTIFACTS = [
  { title: "个人知识库 v2", kind: "doc", createdOn: "2026-01-20", cap: "知识体系构建", challenge: "spring_knowledge", note: "把零散笔记收成可检索的知识网络。", body: "从目录式笔记改成概念—关系式结构，并补了一层索引页。\n\n（2026 编年史演示数据）" },
  { title: "2026 年度阅读清单", kind: "doc", createdOn: "2026-02-03", cap: "结构化阅读", challenge: "spring_reading", note: "全年精读与泛读的取舍清单。", body: "按主题和难度分层，每本书只留一条可执行的观点。\n\n（2026 编年史演示数据）" },
  { title: "双人开发原型《夜航》", kind: "demo", createdOn: "2026-02-18", cap: "产品思维", challenge: null, note: "两个人用周末做出来的第一个可玩原型。", body: "一个关于夜班列车的小型叙事原型，验证了核心交互。\n\n（2026 编年史演示数据）" },
  { title: "写作训练营结营作品集", kind: "doc", createdOn: "2026-03-12", cap: "技术写作", challenge: "spring_writing", note: "30 天写作训练中挑出的 8 篇。", body: "从 30 篇里保留 8 篇，按「观察—论证—行动」重排。\n\n（2026 编年史演示数据）" },
  { title: "情绪日志模板", kind: "other", createdOn: "2026-03-22", cap: "情绪命名", challenge: "spring_emotion", note: "一页纸记录触发点与恢复动作。", body: "事件、身体感受、需要、下一步，四栏足够。\n\n（2026 编年史演示数据）" },
  { title: "春赛季复盘长文", kind: "doc", createdOn: "2026-03-29", cap: "复盘习惯", challenge: null, note: "把第一赛季的得失写清楚。", body: "赛季目标、实际完成、意外收获和下次调整。\n\n（2026 编年史演示数据）" },
  { title: "晨间 routine 看板", kind: "other", createdOn: "2026-04-10", cap: "习惯维持", challenge: null, note: "把起床后的 90 分钟固定下来。", body: "读书、训练、早餐三块，只追踪是否发生，不追踪时长。\n\n（2026 编年史演示数据）" },
  { title: "系统设计评审记录", kind: "doc", createdOn: "2026-04-18", cap: "系统设计", challenge: null, note: "一次真实评审里的取舍与反例。", body: "记录容量假设、失败模式和被否决的方案。\n\n（2026 编年史演示数据）" },
  { title: "游戏垂直切片《回声》", kind: "demo", createdOn: "2026-05-02", cap: "产品思维", challenge: "summer_demo", note: "3 分钟可玩循环的第一个切片。", body: "核心玩法、引导和音效的第一版组合。\n\n（2026 编年史演示数据）" },
  { title: "公开技术分享《前端性能的 10 个细节》", kind: "doc", createdOn: "2026-05-18", cap: "公开演讲", challenge: "summer_talk", note: "第一次对外分享的完整讲稿。", body: "10 个细节各配一个真实案例和一条可执行建议。\n\n（2026 编年史演示数据）" },
  { title: "实习复盘手册", kind: "doc", createdOn: "2026-05-29", cap: "前端架构", challenge: null, note: "把实习中踩过的坑整理成手册。", body: "按需求、协作、发布和排查四类整理。\n\n（2026 编年史演示数据）" },
  { title: "独立游戏 Demo v0.3", kind: "demo", createdOn: "2026-06-08", cap: "产品思维", challenge: "summer_demo", note: "可对外试玩的版本。", body: "补完引导和第一个关卡，收集了 12 份试玩反馈。\n\n（2026 编年史演示数据）" },
  { title: "半马训练日志", kind: "doc", createdOn: "2026-06-15", cap: "力量训练", challenge: "summer_strength", note: "8 周训练的重量与配速记录。", body: "每周两次力量加两次有氧，记录疲劳和睡眠。\n\n（2026 编年史演示数据）" },
  { title: "夏赛季复盘", kind: "doc", createdOn: "2026-06-28", cap: "复盘习惯", challenge: null, note: "把实习与 Demo 两条线合在一起看。", body: "赛季目标、完成度、最大的意外和下一步。\n\n（2026 编年史演示数据）" },
  { title: "个人财务看板", kind: "software", createdOn: "2026-07-18", cap: "个人财务", challenge: null, note: "只看大类和趋势的记账看板。", body: "自动汇总三类支出，月度复盘只看变化。\n\n（2026 编年史演示数据）" },
  { title: "《系统之美》读书笔记", kind: "doc", createdOn: "2026-07-20", cap: "结构化阅读", challenge: null, note: "一本系统思考书的 8 页结构图。", body: "存量、流量、反馈回路各配一个生活例子。\n\n（2026 编年史演示数据）" },
  { title: "协作复盘模板 v1", kind: "other", createdOn: "2026-07-25", cap: "团队协作", challenge: "autumn_collab", note: "会前收事实、会上谈取舍的模板。", body: "一页事实、一页取舍、一页下一步。\n\n（2026 编年史演示数据）" },
  { title: "白板工作流模板", kind: "other", createdOn: "2026-08-02", cap: "生活系统设计", challenge: null, note: "把白板从草图工具变成工作流。", body: "收集、连接、输出、归档四个区域。\n\n（2026 编年史演示数据）" },
  { title: "NS2 游戏体验笔记", kind: "doc", createdOn: "2026-08-14", cap: "产品思维", challenge: null, note: "从玩家视角记录交互与节奏。", body: "按引导、反馈、难度和重复性四个维度记录。\n\n（2026 编年史演示数据）" },
  { title: "全栈项目「Island 助手」", kind: "software", createdOn: "2026-09-05", cap: "执行系统设计", challenge: "autumn_fullstack", note: "从需求到部署完整跑通的项目。", body: "包含前端、API、数据库和部署脚本。\n\n（2026 编年史演示数据）" },
  { title: "秋赛季复盘", kind: "doc", createdOn: "2026-09-27", cap: "复盘习惯", challenge: null, note: "项目、协作与训练的合并复盘。", body: "把三条线的投入和产出放在一张表里看。\n\n（2026 编年史演示数据）" },
  { title: "秋招作品集 v1", kind: "doc", createdOn: "2026-10-08", cap: "前端架构", challenge: null, note: "把项目讲成问题—取舍—结果。", body: "每个项目只保留一个最关键的取舍。\n\n（2026 编年史演示数据）" },
  { title: "知识库迁移记录", kind: "doc", createdOn: "2026-10-18", cap: "知识体系构建", challenge: null, note: "一次结构迁移的完整记录。", body: "旧目录到新索引的映射，以及迁移后的检索效果。\n\n（2026 编年史演示数据）" },
  { title: "年度大事时间线", kind: "other", createdOn: "2026-11-20", cap: "复盘习惯", challenge: null, note: "把 2026 年按月整理成一条时间线。", body: "每个月两到三件大事，用于年度回顾和演讲。\n\n（2026 编年史演示数据）" },
];

const ENTRIES = [
  ["01", "03", "把 2026 年的主题定为「重建」"],
  ["01", "12", "重新整理了阅读清单，开始每周精读一篇长文"],
  ["01", "26", "第一次用白板把全年目标拆成四个赛季"],
  ["02", "02", "报名了写作训练营，决定先把表达练扎实"],
  ["02", "11", "和大学同学一起做了双人开发的项目原型"],
  ["02", "21", "开始记录情绪日志，发现焦虑多发生在周日晚上"],
  ["03", "03", "完成第一张个人知识地图"],
  ["03", "14", "连续写作 30 天，第一次觉得表达不是负担"],
  ["03", "27", "春赛季结算：完成 3 个挑战，放弃 1 个"],
  ["04", "05", "把晨间 routine 改成读书 + 力量训练"],
  ["04", "16", "第一次独立做系统设计评审"],
  ["04", "28", "开始准备游戏 Demo 的垂直切片"],
  ["05", "06", "去游戏公司实习，第一次进真实项目组"],
  ["05", "18", "做了一次公开技术分享，现场比想象中稳"],
  ["05", "29", "把实习中的问题整理成一份复盘文档"],
  ["06", "08", "游戏 Demo 完成可玩版本"],
  ["06", "15", "半程马拉松训练进入第 8 周"],
  ["06", "28", "夏赛季结算：通过 4 个挑战，失败 1 个"],
  ["07", "04", "开始搭建个人财务看板"],
  ["07", "13", "读完《系统之美》，做了 8 页笔记"],
  ["07", "25", "第一次带队做跨组协作复盘"],
  ["08", "02", "把白板工作流整理成一套模板"],
  ["08", "10", "收到 NS2，开始记录游戏体验"],
  ["08", "22", "组织了一次多人协作复盘，反馈比预期好"],
  ["08", "30", "个人财务系统上线，开始自动记账"],
  ["09", "05", "独立全栈项目立项"],
  ["09", "15", "月度复盘变成固定习惯"],
  ["09", "27", "秋赛季结算：通过 4 个挑战，放弃 1 个"],
  ["10", "08", "开始准备秋招作品集"],
  ["10", "18", "把知识库迁移到新的笔记结构"],
  ["10", "29", "第一次做年度总结的提纲"],
  ["11", "05", "收到第一个 offer"],
  ["11", "12", "完成秋招复盘，确定明年的方向"],
  ["11", "20", "把年度大事补到 11 月"],
  ["11", "29", "冬赛季开始，主题是「收束与发布」"],
];

const TASKS = [
  ["整理 1 月阅读书单", "结构化阅读", null, "2026-01-05", "2026-01-08", "2026-01-08"],
  ["写 300 字情绪日志", "情绪命名", null, "2026-02-10", "2026-02-12", "2026-02-12"],
  ["完成写作训练营第 1 周", "技术写作", "spring_writing", "2026-02-10", "2026-02-15", "2026-02-15"],
  ["画知识地图初稿", "知识体系构建", "spring_knowledge", "2026-02-25", "2026-03-02", "2026-03-02"],
  ["复盘春赛季", "复盘习惯", null, "2026-03-26", "2026-03-29", "2026-03-29"],
  ["晨间训练 30 分钟", "力量训练", null, "2026-04-08", "2026-04-10", "2026-04-10"],
  ["准备公开分享大纲", "公开演讲", "summer_talk", "2026-05-06", "2026-05-10", "2026-05-10"],
  ["Demo 垂直切片冲刺", "产品思维", "summer_demo", "2026-05-25", "2026-06-01", "2026-06-01"],
  ["系统设计模拟 1 场", "系统设计", "summer_sysdesign", "2026-06-10", "2026-06-12", "2026-06-12"],
  ["半马 10km 配速跑", "有氧耐力", "autumn_run", "2026-06-18", "2026-06-20", "2026-06-20"],
  ["财务看板需求梳理", "个人财务", null, "2026-07-05", "2026-07-08", "2026-07-08"],
  ["读《系统之美》第 3 章", "结构化阅读", null, "2026-07-12", "2026-07-15", "2026-07-15"],
  ["协作复盘会准备", "团队协作", "autumn_collab", "2026-08-18", "2026-08-20", "2026-08-20"],
  ["知识库迁移第 1 批", "知识体系构建", null, "2026-08-25", "2026-08-28", "2026-08-28"],
  ["全栈项目脚手架", "执行系统设计", "autumn_fullstack", "2026-08-31", "2026-09-03", "2026-09-03"],
  ["月度复盘", "复盘习惯", "autumn_review", "2026-09-12", "2026-09-15", "2026-09-15"],
  ["秋招作品集封面", "前端架构", null, "2026-10-08", "2026-10-10", "2026-10-10"],
  ["投递 10 家公司", "前端架构", null, "2026-10-18", "2026-10-20", "2026-10-20"],
  ["准备面试题库", "系统设计", null, "2026-10-22", "2026-10-25", "2026-10-25"],
  ["完成年度总结提纲", "复盘习惯", null, "2026-10-30", "2026-11-02", "2026-11-02"],
  ["秋招复盘文档", "复盘习惯", "winter_review", "2026-11-10", "2026-11-12", "2026-11-12"],
  ["整理年度大事", "复盘习惯", null, "2026-11-18", "2026-11-20", "2026-11-20"],
  ["冬赛季计划", "复盘习惯", null, "2026-11-27", "2026-11-29", "2026-11-29"],
  ["更新知识库索引", "知识体系构建", null, "2026-11-28", "2026-11-30", "2026-11-30"],
];

const COHORT_MONTHS = new Map([
  ...["结构化阅读", "信息检索", "逻辑与谬误识别", "论证写作", "技术写作", "主动倾听", "深度工作", "力量训练"]
    .map((name) => [name, "03"]),
  ...["情绪命名", "公开演讲", "冲突沟通", "优先级判断", "有氧耐力", "居住整理", "前端架构", "代码评审"]
    .map((name) => [name, "06"]),
  ...["烹饪基础", "系统设计", "知识体系构建", "情绪调节体系", "表达框架", "执行系统设计", "生活系统设计", "技术标准制定"]
    .map((name) => [name, "09"]),
]);

const DEMO_SUMMARY =
  "2026 年是我把「输入」变成「输出」的一年。上半年重建了阅读、写作和知识体系，第一次连续 30 天写作；夏天去游戏公司实习，做出可玩的 Demo，也完成了第一次公开技术分享；秋天把全栈项目、协作复盘和月度复盘串成一条线。年末回看，最大的变化不是多学了几项技能，而是开始用赛季和作品来验证自己，而不是只靠感觉。明年想继续把「做完并发布」变成默认动作。";

const currentSeason = db.prepare(
  "SELECT id FROM growth_seasons WHERE closed_at IS NULL ORDER BY start_date DESC LIMIT 1",
).get();
if (!currentSeason) {
  console.error("No open season found; open one in the app before rerunning.");
  process.exit(1);
}

const counts = {
  seasons: 0,
  challenges: 0,
  artifacts: 0,
  entries: 0,
  tasks: 0,
  snapshots: 0,
  summary: "kept",
};
let fkProblems = [];

db.transaction(() => {
  const seasonIds = new Map();
  for (const season of SEASONS) {
    const id = Number(insertSeason.run(
      season.title,
      season.start,
      season.end,
      season.theme,
      season.closedAt,
      season.outcome,
      season.createdAt,
    ).lastInsertRowid);
    seasonIds.set(season.key, id);
    counts.seasons += 1;
  }
  seasonIds.set("current", Number(currentSeason.id));

  const challengeIds = new Map();
  for (const challenge of CHALLENGES) {
    const id = Number(insertChallenge.run(
      capabilityId(challenge.cap),
      seasonIds.get(challenge.season),
      challenge.title,
      challenge.description,
      challenge.criteria,
      challenge.reflection,
      challenge.body,
      challenge.difficulty,
      challenge.status,
      challenge.resolvedOn,
      challenge.createdAt,
      challenge.sort,
    ).lastInsertRowid);
    challengeIds.set(challenge.key, id);
    counts.challenges += 1;
  }

  for (const artifact of ARTIFACTS) {
    insertArtifact.run(
      capabilityId(artifact.cap),
      artifact.challenge ? challengeIds.get(artifact.challenge) ?? null : null,
      artifact.title,
      artifact.kind,
      artifact.note,
      artifact.body,
      artifact.createdOn,
      null,
      `${artifact.createdOn} 10:00:00`,
    );
    counts.artifacts += 1;
  }

  for (const [month, day, text] of ENTRIES) {
    const stampText = `2026-${month}-${day} 20:00:00`;
    insertEntry.run(`2026-${month}`, text, stampText, stampText);
    counts.entries += 1;
  }

  for (const [title, cap, challengeKey, scheduled, due, completed] of TASKS) {
    insertTask.run(
      title,
      "2026 编年史演示数据",
      capabilityId(cap),
      challengeKey ? challengeIds.get(challengeKey) ?? null : null,
      scheduled,
      due,
      `${completed} 04:00:00`,
      `${scheduled} 01:00:00`,
    );
    counts.tasks += 1;
  }

  const capabilities = db.prepare(
    "SELECT id, name, level FROM growth_capabilities ORDER BY id",
  ).all();
  for (const cap of capabilities) {
    const jumpMonth = COHORT_MONTHS.get(cap.name);
    const base = jumpMonth ? Math.max(1, cap.level - 1) : cap.level;
    insertSnapshot.run(
      cap.id,
      base,
      "2026 编年史演示 · 起点",
      "2026-01-25 04:00:00",
    );
    counts.snapshots += 1;
    if (jumpMonth && base < cap.level) {
      insertSnapshot.run(
        cap.id,
        cap.level,
        "2026 编年史演示 · 年中提升",
        `2026-${jumpMonth}-25 04:00:00`,
      );
      counts.snapshots += 1;
    }
  }

  const note = db.prepare("SELECT summary FROM growth_annual_notes WHERE year = 2026").get();
  if (!note) {
    db.prepare("INSERT INTO growth_annual_notes (year, summary) VALUES (2026, ?)").run(DEMO_SUMMARY);
    counts.summary = "inserted";
  } else if (String(note.summary ?? "").includes("XX")) {
    db.prepare("UPDATE growth_annual_notes SET summary = ?, updated_at = datetime('now') WHERE year = 2026")
      .run(DEMO_SUMMARY);
    counts.summary = "replaced template";
  }

  fkProblems = db.pragma("foreign_key_check");
  if (fkProblems.length) {
    throw new Error("Foreign key check failed");
  }
})();
db.close();

console.log(`2026 chronicle demo seeded → ${dbPath}`);
console.log(
  `  seasons ${counts.seasons}, challenges ${counts.challenges}, works ${counts.artifacts}, ` +
  `moments ${counts.entries}, completed tasks ${counts.tasks}, snapshots ${counts.snapshots}`,
);
console.log(`  annual summary: ${counts.summary}`);
if (fkProblems.length) {
  console.error(`Foreign key problems: ${JSON.stringify(fkProblems)}`);
  console.error(`Restore from ${backupPath} if needed.`);
  process.exit(1);
}
console.log(`  backup: ${backupPath}`);
console.log("Reload the window (Ctrl+R) or restart the app to see the data.");
