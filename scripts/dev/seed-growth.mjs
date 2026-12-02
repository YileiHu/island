#!/usr/bin/env node
// Dev-only: fill the growth capability scale with a rich test set.
//
//   node scripts/dev/seed-growth.mjs
//
// Targets the development profile (%APPDATA%/island-dev/app.db) unless
// ISLAND_USER_DATA points elsewhere. Safe to rerun:
// capabilities are matched by
// domain + name, and seeded capabilities only get evidence when they have none.
// Pass `--update` to sync the levels/targets of existing seeded capabilities to
// this file (useful after the seed levels were deliberately changed).
// Each capability gets evidence because the overview radar only plots
// evidenced capabilities.
//
// better-sqlite3 is built for Electron's ABI, so the script relaunches itself
// with ELECTRON_RUN_AS_NODE when started from plain Node.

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
const UPDATE_EXISTING = process.argv.includes("--update");

// Default domains the app seeds on first open; missing ones are created here so
// the script also works against a partially initialised profile.
const DOMAINS = [
  { name: "认知", weight: 0.15 },
  { name: "情绪", weight: 0.1 },
  { name: "表达", weight: 0.1 },
  { name: "人际", weight: 0.1 },
  { name: "执行", weight: 0.15 },
  { name: "体能", weight: 0.1 },
  { name: "生活", weight: 0.1 },
  { name: "专业", weight: 0.2 },
];

// `evidenceDefinition` is the observable behaviour standard ("what counts as
// evidence"); `notes` holds the practical caveat worth remembering.
const CAPABILITIES = {
  认知: [
    {
      name: "结构化阅读",
      level: 4,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-03-31",
      evidenceDefinition: "读完一本非虚构书后画出一章的结构图，标出作者论证链、关键前提和一个反例。",
      notes: "先从方法论类开始，小说暂不套这个标准；图存白板库，方便回看。",
    },
    {
      name: "论证写作",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-06-30",
      evidenceDefinition: "发布一篇 2000 字以上的论证文章，至少引用 3 个来源并正面回应一个反方观点。",
      notes: "动笔前先列断言—证据表；没有反方观点就不发。",
    },
    {
      name: "信息检索",
      level: 3,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: null,
      evidenceDefinition: "30 分钟内为一个陌生问题找到 3 个一手来源，并记录检索路径和排除二手摘要的理由。",
      notes: "先英文后中文；注意区分一手资料与转述。",
    },
    {
      name: "概念建模",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: "2027-09-30",
      evidenceDefinition: "把一个模糊问题画成实体—关系图，并为每条边界的取舍写一句理由。",
      notes: "图要能直接嵌进文章；建模前先写非目标。",
    },
    {
      name: "逻辑与谬误识别",
      level: 5,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: null,
      evidenceDefinition: "在一次真实讨论中指出至少两个具体谬误，并给出修正后的表述。",
      notes: "「我不同意」不算谬误；先复述对方立场再指出问题。",
    },
    {
      name: "第二语言阅读",
      level: 1,
      halfLife: "long",
      portability: "high",
      status: "observe",
      targetLevel: 4,
      targetDate: "2027-12-31",
      evidenceDefinition: "连续 4 周每周读完一篇英文长文，并用 100 字中文摘要说出主旨和论证缺口。",
      notes: "暂缓：等中文阅读节奏稳定后再启动，避免两套阅读习惯互相打断。",
    },
    {
      name: "知识体系构建",
      level: 6,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: null,
      targetDate: null,
      evidenceDefinition: "发布一套可复用的知识地图或术语体系，至少被 2 位同行在真实项目中引用，并能指出一次因它避免的重复劳动。",
      notes: "不是目录，是判断标准；先从一个团队最常吵的概念开始。",
    },
  ],
  情绪: [
    {
      name: "情绪命名",
      level: 4,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: null,
      evidenceDefinition: "每天记录一次情绪时能区分至少 3 种相近感受（如烦躁 / 焦虑 / 疲惫），并写出触发事件。",
      notes: "用笔记里的每日一行，不追求连续打卡；重点是词汇变细。",
    },
    {
      name: "压力恢复",
      level: 5,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-03-31",
      evidenceDefinition: "连续两周在高强度工作后能在 24 小时内恢复到可工作的状态，并记录恢复手段。",
      notes: "睡眠和散步是主要手段；先如实记录，再谈优化。",
    },
    {
      name: "冲动延迟",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: null,
      evidenceDefinition: "一周内至少 3 次在冲动消费或发火前暂停 10 分钟，并记录暂停后的决定。",
      notes: "重点不是忍住，而是识别触发点；记录比意志力可靠。",
    },
    {
      name: "自我同情",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "observe",
      targetLevel: 3,
      targetDate: "2027-06-30",
      evidenceDefinition: "在失败记录里用第三人称写一段不评判的复盘，而不是自我攻击，并能指出一个可改的动作。",
      notes: "和「降低标准」区分开；同情不取消行动。",
    },
    {
      name: "情绪表达",
      level: 3,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-02-28",
      evidenceDefinition: "在一次真实对话中清楚说出「我现在感到…因为…我需要…」，且对方能准确复述。",
      notes: "先对安全的人练；不要在情绪峰值时开新话题。",
    },
    {
      name: "正念练习",
      level: 1,
      halfLife: "short",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: "2027-01-31",
      evidenceDefinition: "连续 10 天完成 10 分钟呼吸练习，并在笔记里记一句身体感受。",
      notes: "从短时开始，不追求时长；断一天就从当天重算。",
    },
    {
      name: "情绪调节体系",
      level: 6,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: null,
      targetDate: null,
      evidenceDefinition: "设计一套个人或团队的情绪调节协议，在至少 3 次高压事件中稳定执行，并让另一位成员能独立照做。",
      notes: "协议要短到压力下还能执行；先写触发—动作—复盘三步。",
    },
  ],
  表达: [
    {
      name: "技术写作",
      level: 4,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-06-30",
      evidenceDefinition: "发布一篇能被同事独立照做的教程，包含环境、步骤和失败排查。",
      notes: "每篇至少经过一次外部试读；读者卡住的地方就是缺的证据。",
    },
    {
      name: "公开演讲",
      level: 5,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-05-31",
      evidenceDefinition: "完成一次 15 分钟线下分享并录像回看，列出 3 个具体改进点并在下一次分享中验证。",
      notes: "先小范围内部分享；开场 30 秒必须说清结论。",
    },
    {
      name: "结构化表达",
      level: 3,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: null,
      evidenceDefinition: "在一次会议中用「结论—理由—行动」讲完一个议题，并得到明确决策。",
      notes: "事前写三行提纲；超过三行说明还没想清楚。",
    },
    {
      name: "故事叙述",
      level: 1,
      halfLife: "long",
      portability: "high",
      status: "observe",
      targetLevel: 3,
      targetDate: "2027-12-31",
      evidenceDefinition: "写一篇 800 字的小故事，包含冲突、转折和一个能看见的具体细节。",
      notes: "暂列观察：先把技术写作练稳，故事当作调剂。",
    },
    {
      name: "视觉表达",
      level: 2,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-04-30",
      evidenceDefinition: "为一篇文章做一张没有多余装饰的信息图，朋友能只看图复述要点。",
      notes: "用白板画草稿再导出；一张图只回答一个问题。",
    },
    {
      name: "英语口语",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-09-30",
      evidenceDefinition: "连续 4 周每周完成 2 次 20 分钟英语对话，并记录 5 个卡住的表达。",
      notes: "优先真实对话，不刷单词；卡住的表达事后查，不打断对话。",
    },
    {
      name: "表达框架",
      level: 6,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: null,
      targetDate: null,
      evidenceDefinition: "提出一个被同行在两次以上分享或文档中复用的表达框架，并能说明它在什么情况下不适用。",
      notes: "框架的名字要能被记住；别把模板当思想。",
    },
  ],
  人际: [
    {
      name: "主动倾听",
      level: 4,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: null,
      evidenceDefinition: "在一次对话后能准确复述对方的三个关键点，且对方确认没有曲解。",
      notes: "练习时不急着给建议；先把对方的话说完。",
    },
    {
      name: "冲突沟通",
      level: 5,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-06-30",
      evidenceDefinition: "处理一次真实分歧时能陈述事实、影响和请求，且对话没有升级为争吵。",
      notes: "先写下来再谈；避免使用「你总是」。",
    },
    {
      name: "边界表达",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: "2027-03-31",
      evidenceDefinition: "一周内至少一次在不解释过多的情况下拒绝不合理请求，并保持关系正常。",
      notes: "拒绝不需要长篇理由；越解释越像可以商量。",
    },
    {
      name: "反馈给予",
      level: 1,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: null,
      evidenceDefinition: "给同事一次具体、可执行的正向或改进反馈，对方能说出下一步动作。",
      notes: "用 SBI（情境—行为—影响）；一次只谈一件事。",
    },
    {
      name: "关系维护",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: "2027-12-31",
      evidenceDefinition: "连续 6 周每周主动联系一位久未联系的朋友或前同事，并留下一次真实交流。",
      notes: "不把维护关系做成任务清单；从分享一条有用信息开始。",
    },
    {
      name: "团队协作",
      level: 3,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-02-28",
      evidenceDefinition: "在一个跨职能项目中主动澄清接口和依赖，项目按期交付且没有因协作返工。",
      notes: "记录每次协作的摩擦点；把口头约定落成文字。",
    },
    {
      name: "共同体营造",
      level: 6,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: null,
      targetDate: null,
      evidenceDefinition: "发起并维持一个 6 个月以上的小型共同体，成员能自发组织活动、维护规则，且新成员能说清它存在的理由。",
      notes: "先服务一个具体问题，不先建群；规则不超过三条。",
    },
  ],
  执行: [
    {
      name: "深度工作",
      level: 4,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-06-30",
      evidenceDefinition: "连续 2 周每天有 2 小时无通知的深度工作块，并留下可检查的产出。",
      notes: "上午优先；手机放到另一个房间，不靠意志力。",
    },
    {
      name: "任务拆解",
      level: 3,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: null,
      evidenceDefinition: "把一个模糊目标拆成 5–8 个能在 1–2 天内完成、且每个都可验收的任务。",
      notes: "拆到「下一步动作」为止；拆完先做第一个，不继续优化列表。",
    },
    {
      name: "优先级判断",
      level: 5,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-03-31",
      evidenceDefinition: "一周内至少 3 次主动砍掉低价值任务，并写下取舍标准。",
      notes: "记录「没做什么」比记录「做了什么」更能校准取舍。",
    },
    {
      name: "习惯维持",
      level: 2,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-09-30",
      evidenceDefinition: "连续 8 周保持一项每周 3 次的固定习惯，缺一次后能在 48 小时内恢复。",
      notes: "不追求全勤，关注恢复速度；固定时间比固定时长重要。",
    },
    {
      name: "复盘习惯",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: null,
      evidenceDefinition: "连续 4 周每周写一次 15 分钟复盘，包含一个下一次的具体调整。",
      notes: "只写可改变的部分；不把复盘写成情绪日记。",
    },
    {
      name: "拖延干预",
      level: 1,
      halfLife: "long",
      portability: "high",
      status: "observe",
      targetLevel: 3,
      targetDate: "2027-06-30",
      evidenceDefinition: "记录 2 周拖延触发点，并对最常见的一类设计一个降低启动成本的动作。",
      notes: "先观察再动手；不要用新工具替代面对任务。",
    },
    {
      name: "执行系统设计",
      level: 6,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: null,
      targetDate: null,
      evidenceDefinition: "设计一套团队级执行系统（目标、节奏、复盘），连续两个季度运行后交付可预测性有可对比的改善，并被另一个团队采用。",
      notes: "系统要能承受成员离开；先减少会议，再谈工具。",
    },
  ],
  体能: [
    {
      name: "力量训练",
      level: 4,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-06-30",
      evidenceDefinition: "连续 12 周每周 2 次力量训练，深蹲 / 硬拉 / 卧推有可对比的重量记录。",
      notes: "先保证动作质量再加重；每次记录组数和主观强度。",
    },
    {
      name: "有氧耐力",
      level: 5,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-05-31",
      evidenceDefinition: "连续 8 周每周 2 次 30 分钟以上有氧，配速或心率有记录。",
      notes: "以能说话的强度为主；疲劳日改快走而不是硬顶。",
    },
    {
      name: "睡眠规律",
      level: 3,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: null,
      evidenceDefinition: "连续 14 天在固定时间上床，并记录入睡时间与起床时间。",
      notes: "先把起床时间固定；周末偏差不超过 1 小时。",
    },
    {
      name: "柔韧与活动度",
      level: 2,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: "2027-03-31",
      evidenceDefinition: "连续 6 周每周 3 次 10 分钟拉伸，并有一次动作幅度的前后对比。",
      notes: "训练后做，不单独占时间；拍照记录幅度。",
    },
    {
      name: "饮食结构",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-09-30",
      evidenceDefinition: "连续 2 周记录三餐，蛋白质和蔬菜达到预设下限的天数 ≥ 10 天。",
      notes: "不计算热量，只看结构；外食日也照记。",
    },
    {
      name: "户外活动",
      level: 1,
      halfLife: "mid",
      portability: "high",
      status: "observe",
      targetLevel: 3,
      targetDate: "2027-12-31",
      evidenceDefinition: "连续 4 周每周至少一次 60 分钟户外活动，并记录地点和体感。",
      notes: "作为长线补充；天气好时优先，不与其他习惯抢时间。",
    },
    {
      name: "训练体系设计",
      level: 6,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: null,
      targetDate: null,
      evidenceDefinition: "建立一套可被他人复用的训练与恢复体系，至少带一位训练伙伴稳定执行 12 周，并留下双方的可对比记录。",
      notes: "先固定频率和动作模式；不要把自己的计划直接套给别人。",
    },
  ],
  生活: [
    {
      name: "个人财务",
      level: 3,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-03-31",
      evidenceDefinition: "连续 3 个月记账并完成一次月度预算复盘，能说出最大三类支出的变化。",
      notes: "只记大类，不记每一笔；复盘看趋势不看单笔。",
    },
    {
      name: "居住整理",
      level: 4,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: null,
      evidenceDefinition: "完成一次全屋物品盘点，并为每类物品设定固定位置，之后一个月不产生临时堆放。",
      notes: "目标是减少寻找时间，不是把家变成样板间。",
    },
    {
      name: "烹饪基础",
      level: 5,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-06-30",
      evidenceDefinition: "不看菜谱独立做出 5 道家常菜，并记录一次失败的原因和改进。",
      notes: "先练刀工和火候；同一道菜做三次再换。",
    },
    {
      name: "健康管理",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: "2027-12-31",
      evidenceDefinition: "完成年度体检，并把异常项整理成有复诊时间点的跟进清单。",
      notes: "和体能区分：这里指就医、指标和随访。",
    },
    {
      name: "旅行规划",
      level: 1,
      halfLife: "mid",
      portability: "high",
      status: "observe",
      targetLevel: 3,
      targetDate: "2027-08-31",
      evidenceDefinition: "独立完成一次 5 天以上旅行的行程、预算和应急方案，回来后复盘实际偏差。",
      notes: "暂列观察；先把日常秩序稳住。",
    },
    {
      name: "家务系统",
      level: 2,
      halfLife: "short",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: null,
      evidenceDefinition: "连续 4 周保持每周一次 30 分钟的家务块，家中没有形成堆积。",
      notes: "用固定时段，不靠心情；做不完也只做 30 分钟。",
    },
    {
      name: "生活系统设计",
      level: 6,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: null,
      targetDate: null,
      evidenceDefinition: "设计一套可迁移的生活秩序系统（财务、家务、健康或旅行中的两类），在换城市 / 换工作后仍能运行，并被一位朋友照着搭建。",
      notes: "系统要能在忙季降级；先写最小可运行版本。",
    },
  ],
  专业: [
    {
      name: "前端架构",
      level: 4,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-06-30",
      evidenceDefinition: "主导一次前端模块拆分，交付设计文档并在两个迭代内落地，回归缺陷可控。",
      notes: "关注边界与回归成本；拆之前先写清楚不拆的理由。",
    },
    {
      name: "代码评审",
      level: 3,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: null,
      evidenceDefinition: "连续 4 周每周完成 3 次有实质建议的代码评审，其中至少 1 次阻止了缺陷。",
      notes: "先问意图再评实现；把风格问题交给工具。",
    },
    {
      name: "系统设计",
      level: 5,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 6,
      targetDate: "2027-09-30",
      evidenceDefinition: "完成一次包含容量、失败模式和取舍说明的系统设计评审，并记录被采纳的决定。",
      notes: "每次设计先写非目标；容量估算允许粗糙但必须写假设。",
    },
    {
      name: "性能优化",
      level: 2,
      halfLife: "mid",
      portability: "high",
      status: "active",
      targetLevel: 4,
      targetDate: "2027-03-31",
      evidenceDefinition: "定位并修复一次可复现的性能问题，附修改前后的指标对比。",
      notes: "先测量再改；没有基线就不算优化。",
    },
    {
      name: "产品思维",
      level: 2,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: 3,
      targetDate: null,
      evidenceDefinition: "为一个功能写出用户问题、成功指标和不做清单，并被团队采纳为范围依据。",
      notes: "多问「为谁解决什么」；不做的清单和要做的同样重要。",
    },
    {
      name: "技术演讲",
      level: 1,
      halfLife: "mid",
      portability: "high",
      status: "archived",
      targetLevel: 3,
      targetDate: "2027-12-31",
      evidenceDefinition: "完成一次 10 分钟技术分享，听众能复述核心结论。",
      notes: "与「表达」里的公开演讲区分；当前优先级低，先归档。",
    },
    {
      name: "技术标准制定",
      level: 6,
      halfLife: "long",
      portability: "high",
      status: "active",
      targetLevel: null,
      targetDate: null,
      evidenceDefinition: "主导制定一项被两个以上团队沿用的技术标准或架构决策，附采用记录、迁移成本和一个被否决的替代方案。",
      notes: "标准要写清何时不该用；先找第二个愿意试点的团队。",
    },
  ],
};

const findDomain = db.prepare("SELECT id FROM growth_domains WHERE name = ?");
const nextDomainSort = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS next FROM growth_domains");
const insertDomain = db.prepare(
  "INSERT INTO growth_domains (name, weight, theme, sort_order) VALUES (?, ?, 'violet', ?)",
);
const findCapability = db.prepare(
  "SELECT id, level, target_level FROM growth_capabilities WHERE domain_id = ? AND name = ?",
);
const updateCapabilityScale = db.prepare(
  "UPDATE growth_capabilities SET level = ?, target_level = ?, updated_at = datetime('now') WHERE id = ?",
);
const nextCapabilitySort = db.prepare(
  "SELECT COALESCE(MAX(sort_order) + 1, 0) AS next FROM growth_capabilities WHERE domain_id = ?",
);
const insertCapability = db.prepare(`
  INSERT INTO growth_capabilities
    (domain_id, name, level, half_life, portability, status,
     target_level, target_date, evidence_definition, notes, sort_order)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const insertSnapshot = db.prepare(
  "INSERT INTO growth_snapshots (capability_id, level, note) VALUES (?, ?, '')",
);
const countEvidence = db.prepare(
  "SELECT COUNT(*) AS n FROM growth_evidence WHERE capability_id = ?",
);
const insertEvidence = db.prepare(`
  INSERT INTO growth_evidence (capability_id, kind, title, detail, url, happened_on, created_at)
  VALUES (?, ?, ?, ?, '', ?, ?)
`);
const setLastEvidence = db.prepare(
  "UPDATE growth_capabilities SET last_evidence_at = ?, updated_at = datetime('now') WHERE id = ?",
);

const DAY_MS = 86_400_000;
// One stale row per domain (> 90 days) so the "待验证" marker is visible too.
const EVIDENCE_AGE_DAYS = [8, 24, 45, 62, 120, 15];
const EVIDENCE_KINDS = ["artifact", "metric", "feedback", "usage"];
const EVIDENCE_LABELS = {
  artifact: "阶段产出",
  metric: "指标记录",
  feedback: "外部反馈",
  usage: "实际使用",
};

/** UTC timestamp in SQLite's `strftime('%Y-%m-%d %H:%M:%f', 'now')` shape. */
function sqliteStamp(daysAgo) {
  return `${new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 19).replace("T", " ")}.000`;
}

/** Local calendar date for `happened_on`. */
function localDateKey(daysAgo) {
  const date = new Date(Date.now() - daysAgo * DAY_MS);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function seedEvidence(capabilityId, cap, index, daysAgo) {
  const kind = EVIDENCE_KINDS[index % EVIDENCE_KINDS.length];
  insertEvidence.run(
    capabilityId,
    kind,
    `${EVIDENCE_LABELS[kind]}：${cap.name}`,
    `对照行为标准完成的一次记录：${cap.evidenceDefinition}`,
    localDateKey(daysAgo),
    sqliteStamp(daysAgo),
  );
  // Some capabilities carry a second, older record so evidence counts vary.
  if (index % 3 === 0) {
    const olderKind = EVIDENCE_KINDS[(index + 1) % EVIDENCE_KINDS.length];
    const olderDays = daysAgo + 30;
    insertEvidence.run(
      capabilityId,
      olderKind,
      `早期${EVIDENCE_LABELS[olderKind]}：${cap.name}`,
      `上一次同类记录，用于对比这次是否真的进步。`,
      localDateKey(olderDays),
      sqliteStamp(olderDays),
    );
  }
  setLastEvidence.run(sqliteStamp(daysAgo), capabilityId);
}

let inserted = 0;
let skipped = 0;
let updated = 0;
let evidenceAdded = 0;
const summary = [];

db.transaction(() => {
  for (const domain of DOMAINS) {
    let domainId = findDomain.get(domain.name)?.id;
    if (domainId === undefined) {
      domainId = insertDomain.run(domain.name, domain.weight, nextDomainSort.get().next)
        .lastInsertRowid;
    }
    const entries = CAPABILITIES[domain.name] ?? [];
    let added = 0;
    for (const [index, cap] of entries.entries()) {
      const existing = findCapability.get(domainId, cap.name);
      let capabilityId;
      if (existing) {
        skipped += 1;
        capabilityId = existing.id;
        if (
          UPDATE_EXISTING &&
          (existing.level !== cap.level || (existing.target_level ?? null) !== (cap.targetLevel ?? null))
        ) {
          const levelChanged = existing.level !== cap.level;
          updateCapabilityScale.run(cap.level, cap.targetLevel ?? null, existing.id);
          if (levelChanged) insertSnapshot.run(capabilityId, cap.level);
          updated += 1;
        }
      } else {
        const sortOrder = nextCapabilitySort.get(domainId).next;
        capabilityId = insertCapability.run(
          domainId,
          cap.name,
          cap.level,
          cap.halfLife,
          cap.portability,
          cap.status,
          cap.targetLevel,
          cap.targetDate,
          cap.evidenceDefinition,
          cap.notes,
          sortOrder,
        ).lastInsertRowid;
        // Same first point createGrowthCapability writes, so the level bar and
        // chronicle curve have a starting snapshot.
        insertSnapshot.run(capabilityId, cap.level);
        inserted += 1;
        added += 1;
      }
      // The overview radar skips never-evidenced capabilities, so every seeded
      // capability needs at least one evidence row.
      if (countEvidence.get(capabilityId).n === 0) {
        const daysAgo = EVIDENCE_AGE_DAYS[index % EVIDENCE_AGE_DAYS.length];
        seedEvidence(capabilityId, cap, index, daysAgo);
        evidenceAdded += 1;
      }
    }
    summary.push(`${domain.name}: +${added}/${entries.length}`);
  }
})();

console.log(`Growth seed complete → ${dbPath}`);
console.log(
  `  capabilities inserted ${inserted}, skipped ${skipped} existing, updated ${updated} scale rows`,
);
console.log(`  evidence seeded for ${evidenceAdded} capabilities`);
console.log(`  ${summary.join("  ·  ")}`);
console.log("Reload the window (Ctrl+R) or restart the app to see the new data.");
