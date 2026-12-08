/*
 * apply-all.js — 幂等修复构建器（物理工作台）
 *
 * 设计原则（回应代码审查中「补丁脚本非幂等、长区间 slice 替换」的问题）：
 *   1. 唯一输入永远是 fixes/baseline.html，输出覆盖主 HTML；可无限次重复运行、结果一致。
 *   2. 所有替换以「精确锚点 + 命中次数断言」表达，写在可读的规则文本文件里。
 *   3. 任一规则未命中即报错并中止，绝不静默跳过、绝不写坏文件。
 *   4. 生成后立刻做 JS 语法自检（vm.Script 编译全部 <script> 块）。
 *
 * 用法：node apply-all.js [--check]
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const HERE = __dirname;
const ROOT = path.resolve(HERE, "..", "..");
const BASELINE = path.join(HERE, "baseline.html");
const TARGET = path.join(ROOT, "物理工作台（手机单文件版）.html");
const RULE_FILES = [
  "rules-engine.txt", "rules-ui.txt",                       // 正确性修复
  "rules-feature-engine.txt", "rules-feature-ui.txt", "rules-feature-sheet.txt", // 功能升级一
  "rules-feature2.txt",                                       // 功能升级二：考试模式/闪卡/笔记/报告
  "rules-exams.txt",                                          // 真题扩充（2024广东 / 2023湖南 / 2025广东）
  "rules-exams2.txt",                                         // 补充 2025 广东实验/计算题
  "rules-exams3.txt",                                         // 补充 2021 广东真题（选择/实验/计算）
  "rules-exams4.txt",                                         // 补充 2022 全国甲卷 / 2022 广东可文字化题
  "rules-questionfix.txt",                                    // 题目修正：补参数 / 文字自洽 / 标记需配图
  "rules-figui.txt",                                          // 配图题过滤 / fig 渲染 / 列表标注
  "rules-prune.txt",                                          // 删除学考/自编题，只保留高考真题
  "rules-kpdiagram.txt", "rules-kpfig.txt", "rules-kpdetail.txt", // 知识点 SVG 图解 + 要点分组
  "rules-mathfix.txt", "rules-mathfix2.txt",                    // 裸上下标 / \frac12 渲染修复
  "rules-scan.txt",                                            // 拍照题扫描件化（边框检测/透视矫正/去阴影）
  "rules-scroll.txt",                                          // 弹层滚动与 AI 输出可读性（粘底/固定输入/富文本溢出）
  "rules-md.txt",                                              // Markdown 表格与代码块渲染
  "rules-idfix.txt",                                           // 修正重复考点 ID（测电阻率）
  "rules-klass.txt",                                           // 彩色标注改用不被 CSS 覆盖的类
  "rules-pf.txt",                                              // 要点梳理分组图解
  "rules-mathfix3.txt",                                        // LaTeX 短别名与常用符号（\le / \sum 等）
  "rules-pfall.txt",                                           // 要点图解批量覆盖（图式库生成）
  "rules-pfgap.txt",                                            // 剩余 36 个考点：机制型教学图解
  "rules-audit-upgrade.txt",                                   // 全面审计加固：存储/复习/草稿/导入/无障碍
  "rules-formula.txt",                                         // 公式排版：轻量 TeX 引擎 / AI 公式 / 多行环境
  "rules-mathunicode.txt",                                     // Unicode 公式（√ ½ 上下标）与闪卡公式渲染
  "rules-vision.txt",                                          // 识图答疑：视觉转写 + DeepSeek 文本解析
  "rules-deepseek-vision.txt",                                 // 识图切回 DeepSeek 原生视觉（deepseek-flash）
  "rules-study-timing.txt",                                    // 答题节奏计时 + 错题 Markdown 导出
  "rules-learning-quality.txt",                                // 学习质量：订正率/正确率着色/错因专项/更清晰拍照
  "rules-cn-platform.txt",                                     // 国内刷题 App 借鉴：同类题/考点跳转/学习时长/周报
  "rules-font.txt",                                            // 内嵌 KaTeX 数学字体（跨机型公式一致）
  "rules-mockpaper.txt",                                       // 模拟卷含实验/计算题 + 主观题自评结算
  "rules-questions.txt",                                       // 原创仿真题（含 SVG 配图）
  "rules-onboarding.txt",                                      // 首次基础检测 + 可编辑复习计划
  "rules-onboarding2.txt",                                     // 诊断扩到 30 题（考点覆盖组卷）+ AI 按考点正确率排计划
  "rules-nav.txt",                                             // 返回键逐级回退（视图入栈）
  "rules-sheet-ux.txt",                                        // 弹层开关按钮统一（✕ 尺寸与「关闭」文案）
  "rules-state.txt",                                           // 设置字段白名单 / 迁移保留 / 字号缩放
  "rules-backup.txt",                                          // 备份提醒 + 导入导出条数对比
  "rules-mistakes.txt",                                        // 错题按考点错因筛选 + 手动已掌握
  "rules-plan-adaptive.txt",                                   // 计划自适应（顺延/减量/达标升级/整卷进阶）
  "rules-print.txt",                                           // 可打印试卷（A4 HTML）
  "rules-kpgraph.txt",                                         // 同单元考点链路
  "rules-notify.txt",                                          // 每日复习提醒（系统通知）
  "rules-autobackup.txt",                                      // 每周自动本地备份（保留 4 份）
  "rules-rom.txt",                                             // 国产 ROM 后台限制引导
  "rules-compat.txt",                                          // 老 WebView 闸门 + 启动耗时
  "rules-goal.txt",                                            // 每日目标跟随计划题量
  "rules-rubric.txt",                                          // 主观题按要点给分
  "rules-examtimer.txt",                                       // 考试剩余时间与到时自动交卷
  "rules-backupverify.txt",                                    // 备份校验和
  "rules-poster.txt",                                          // 周报图片版
  "rules-remindermeta.txt",                                    // 待复习数量同步到通知
  "rules-p1.txt",                                              // 计划自动完成 / 错题打印 / CSV / 通知权限状态
  "rules-subs.txt",                                            // 计算题分问作答与打印
  "rules-adaptive.txt",                                        // 按掌握度自适应组卷
  "rules-keystore.txt",                                        // API Key Keystore 加密
  "rules-questions2.txt",                                      // 扩展原创仿真题（含 SVG 配图）
  "rules-mobile2.txt",                                         // 手机适配：安全区/触控/窄屏/横屏/键盘/搜索加固
  "rules-anim.txt",                                            // 经典例题动态演示（11 个模型）
  "rules-ai-hub.txt",                                          // 首页 AI 助手聚合入口
  "rules-ai-intro.txt",                                        // 未配 Key 时的 AI 能力介绍 + 示例
  "rules-ai-memory.txt",                                       // AI 对话/报告留档与续聊
  "rules-ai-practice.txt",                                     // AI 变式题结构化并可直接作答
  "rules-ai-compare.txt",                                      // AI 学情报告快照对比
  "rules-ai-practice2.txt",                                    // 变式题重开时恢复可练习卡片
  "rules-ai-feynman.txt",                                      // 费曼反讲 + 一题多解
  "rules-data-exit.txt",                                       // 笔记与变式题列表（数据出口）
  "rules-format-division.txt",                                  // 公式除法规范化（脚本生成）
  "rules-format-division2.txt",                                 // 公式除法规范化补充
  "rules-format-division3.txt",                                 // 公式除法规范化（仿真题）
  "rules-coach.txt",                                            // 逐步高亮新手引导
  "rules-layout.txt",                                           // 窄屏布局优化
  "rules-v39-engine.txt",                                       // v3.9 引擎（前置图谱/ROI/自信度/错因/分步/提示/分享码）
  "rules-v39-generators.txt",                                   // v3.9 参数化出题器与找茬训练库
  "rules-v39-anim.txt",                                         // v3.9 先猜后看、实时滑块、真题动画扩展与物理修复
  "rules-v39-labs.txt",                                         // v3.9 语音/传感器/受力作图/实验误差/仪器读数/找茬交互
  "rules-v39-ui.txt",                                           // v3.9 UI 集成与版本同步
  "rules-v39-katex.txt",                                        // 官方 KaTeX v0.16.11 全离线字体内嵌与公式抽取重排
  "rules-v40-innovations.txt",                                  // v4.0 电学接线 / 磁场探索 / 秒杀过程 / 离线二维码 / 节奏散点
  "rules-v41-diagrams-circuits.txt",                            // v4.1 标准电路图实验台 / 修复电路与电磁 SVG / 恢复真题题干选项
  "rules-v41-realfigs.txt",                                     // v4.1 全量高考真题原卷配图离线内嵌
  "rules-v42-concepts.txt",                                     // v4.2 概念理解工坊（图像联动/等效电路/临界显微/公式沙盘/能量账本）
  "rules-v43-qbank-elite.txt",                                  // v4.3 各省名校模拟题扩充至 1,174 题（覆盖全部 111 考点 ≥6 题）
  "rules-v43-essay-photo-ai.txt",                               // v4.3 纸面手写解答拍照 + AI 识图分步判分
  "rules-v44-innovations.txt",                                  // v5.0 六大核心交互与提分模块
  "rules-v45-diag.txt",                                         // v6.0 参数联动 SVG 自动配图引擎 (PhysDiag)
  "rules-v45-labs-a.txt",                                       // v6.0 高阶实验台（一）：方程快训 / 错步微特训 / 故障反推 / 因果多米诺
  "rules-v45-labs-b.txt",                                       // v6.0 高阶实验台（二）：7大实验室与护眼双栏二维码A4闭环卷
  "rules-v46-frac.txt"                                          // v6.0.1 知识点与全库公式竖式分数 (\frac) 排版全面升级
];
const CHECK_ONLY = process.argv.indexOf("--check") >= 0;

function fail(msg) { console.error("\n[FATAL] " + msg + "\n"); process.exit(1); }

/* ---------- 规则文件解析 ----------
   格式（一个文件可含多条规则）：
     @@@ RULE <name>
     @@@ COUNT <n>            (可选，默认 1；n 为 -1 表示替换全部)
     @@@ FROM
     <原始精确文本>
     @@@ TO
     <替换文本>
     @@@ END
*/
function parseRules(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const rules = [];
  let cur = null, mode = null, buf = [];
  const flush = () => {
    if (mode === "FROM") cur.from = buf.join("\n");
    else if (mode === "TO") cur.to = buf.join("\n");
    buf = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.indexOf("@@@ RULE ") === 0) {
      if (cur) fail(file + ": 上一条规则缺少 @@@ END（第 " + i + " 行）");
      cur = { name: l.slice(9).trim(), count: 1, from: "", to: "", file: path.basename(file) };
      mode = null; buf = [];
    } else if (l.indexOf("@@@ COUNT ") === 0) {
      if (!cur) fail(file + ": @@@ COUNT 出现在规则外（第 " + (i + 1) + " 行）");
      cur.count = parseInt(l.slice(10).trim(), 10);
      if (isNaN(cur.count)) fail(file + ": 非法 COUNT（第 " + (i + 1) + " 行）");
    } else if (l === "@@@ FROM") {
      if (!cur || mode) fail(file + ": 非法的 @@@ FROM（第 " + (i + 1) + " 行）");
      mode = "FROM"; buf = [];
    } else if (l === "@@@ TO") {
      if (!cur || mode !== "FROM") fail(file + ": 非法的 @@@ TO（第 " + (i + 1) + " 行）");
      flush(); mode = "TO";
    } else if (l === "@@@ END") {
      if (!cur || mode !== "TO") fail(file + ": 非法的 @@@ END（第 " + (i + 1) + " 行）");
      flush();
      if (!cur.from) fail("规则 [" + cur.name + "] 的 FROM 为空");
      rules.push(cur); cur = null; mode = null;
    } else {
      if (mode) buf.push(l);
      else if (l.trim() !== "") fail(file + ": 规则外存在杂散文本（第 " + (i + 1) + " 行）: " + l.slice(0, 60));
    }
  }
  if (cur) fail(file + ": 文件末尾缺少 @@@ END");
  return rules;
}

function applyRule(content, r) {
  const parts = content.split(r.from);
  const hits = parts.length - 1;
  if (hits === 0) fail("规则 [" + r.name + "] 未命中任何内容（FROM 首行: " + r.from.split("\n")[0].slice(0, 70) + "）");
  if (r.count !== -1 && hits !== r.count) {
    fail("规则 [" + r.name + "] 期望命中 " + r.count + " 次，实际 " + hits + " 次 —— 基线可能已变更，请核对");
  }
  return r.count === -1 ? parts.join(r.to) : parts[0] + r.to + parts.slice(1).join(r.from);
}

/* ---------- 语法自检：编译全部内联 <script> ---------- */
function syntaxCheck(html) {
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m, n = 0, bad = 0;
  while ((m = re.exec(html))) {
    n++;
    const code = m[1];
    if (!code.trim()) continue;
    try { new vm.Script(code, { filename: "inline-script-" + n + ".js" }); }
    catch (e) {
      bad++;
      console.error("  [语法错误] script#" + n + ": " + e.message);
      const dbg = path.join(HERE, "debug-script-" + n + ".js");
      fs.writeFileSync(dbg, code, "utf8");
      console.error("  已导出 " + dbg + " 供定位");
    }
  }
  if (bad) fail("共 " + bad + " 个 <script> 块存在语法错误");
  console.log("  语法自检通过：编译 " + n + " 个内联 script 块");
}

/* ---------- 主流程 ---------- */
if (!fs.existsSync(BASELINE)) fail("找不到基线文件 " + BASELINE);
let content = fs.readFileSync(BASELINE, "utf8");
const baseLen = content.length;
console.log("基线: " + BASELINE + " (" + baseLen + " 字节)");

let all = [];
for (const f of RULE_FILES) {
  const p = path.join(HERE, f);
  if (!fs.existsSync(p)) fail("找不到规则文件 " + p);
  const rs = parseRules(p);
  console.log("载入 " + f + ": " + rs.length + " 条规则");
  all = all.concat(rs);
}

for (const r of all) content = applyRule(content, r);
console.log("已应用 " + all.length + " 条替换规则，输出 " + content.length + " 字节（基线 " + baseLen + "）");

syntaxCheck(content);

/* ES5 兼容扫描：可选链 / 空值合并属于解析期语法错误，老 WebView 会直接白屏 */
const legacy = [];
if (/\?\./.test(content)) legacy.push("可选链 ?.");
if (/\?\?/.test(content)) legacy.push("空值合并 ??");
if (/window\.scrollTo\(\s*\{/.test(content)) legacy.push("scrollTo(对象参数)");
if (legacy.length) fail("仍存在旧 WebView 不兼容的语法: " + legacy.join("、"));
console.log("  兼容扫描通过：无 ?. / ?? / scrollTo(对象)");

if (CHECK_ONLY) { console.log("\n[--check] 仅校验，未写入文件。\n"); process.exit(0); }

/* 原子写入：先写临时文件，校验后再替换，避免中途失败留下半截文件 */
const tmp = TARGET + ".tmp";
fs.writeFileSync(tmp, content, "utf8");
if (fs.readFileSync(tmp, "utf8") !== content) fail("临时文件回读不一致");
fs.renameSync(tmp, TARGET);
console.log("\n已写入: " + TARGET);
console.log("SHA-256: " + require("crypto").createHash("sha256").update(content).digest("hex"));
