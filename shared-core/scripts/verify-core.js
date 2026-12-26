"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const CORE = path.resolve(__dirname, "..");
const DB = path.join(CORE, "db");
const KATEX = path.join(CORE, "assets", "katex");
const STAGE = path.join(CORE, "physics-stage");

let pass = 0, fail = 0;
function check(label, cond, extra = "") {
  if (cond) {
    pass++;
    console.log("  OK  ", label);
  } else {
    fail++;
    console.error("  FAIL", label, extra ? `(${extra})` : "");
  }
}

console.log("=== 1. Verify Structured DB & Assets ===");
const meta = JSON.parse(fs.readFileSync(path.join(DB, "meta.json"), "utf8"));
const books = JSON.parse(fs.readFileSync(path.join(DB, "books.json"), "utf8"));
const formulas = JSON.parse(fs.readFileSync(path.join(DB, "formulas.json"), "utf8"));
const exps = JSON.parse(fs.readFileSync(path.join(DB, "experiments.json"), "utf8"));
const handbooks = JSON.parse(fs.readFileSync(path.join(DB, "handbooks.json"), "utf8"));
const questions = JSON.parse(fs.readFileSync(path.join(DB, "questions.json"), "utf8"));
const prereq = JSON.parse(fs.readFileSync(path.join(DB, "prereq.json"), "utf8"));
const misconceptions = JSON.parse(fs.readFileSync(path.join(DB, "misconceptions.json"), "utf8"));
const hints = JSON.parse(fs.readFileSync(path.join(DB, "hints.json"), "utf8"));
const flaws = JSON.parse(fs.readFileSync(path.join(DB, "flaws.json"), "utf8"));

const kpList = [];
books.forEach((b) => (b.u || []).forEach((u) => (u.s || []).forEach((s) => (s.k || []).forEach((k) => kpList.push(k)))));
check("Meta subject & exam present", meta.subject === "物理" && !!meta.exam);
check("Books=6 & KnowledgePoints=111", books.length === 6 && kpList.length === 111, `b=${books.length}, kp=${kpList.length}`);
check("Formulas=47 & Experiments=16 & Handbooks=6", formulas.length === 47 && exps.length === 16 && handbooks.length === 6);
check("Questions=1174 with unique IDs", questions.length === 1174 && new Set(questions.map((q) => q.id)).size === 1174);
check("Zero inline base64 fig left in questions.json", questions.every((q) => !q.fig || !String(q.fig).startsWith("data:image/")));
const figsWithAsset = questions.filter((q) => q.figAsset);
const figFilesOnDisk = fs.readdirSync(path.join(DB, "figs")).filter((f) => fs.statSync(path.join(DB, "figs", f)).size > 100);
check("All referenced fig binaries exist on disk (>=49 linked, 54 stored)", figsWithAsset.length >= 49 && figFilesOnDisk.length >= 54 && figsWithAsset.every((q) => fs.existsSync(path.join(DB, q.figAsset)) && fs.statSync(path.join(DB, q.figAsset)).size > 100), `linked=${figsWithAsset.length}, disk=${figFilesOnDisk.length}`);
check("Prereq=111 & Flaws=10 & Misconceptions & Hints loaded", Object.keys(prereq).length === 111 && flaws.length === 10 && Object.keys(misconceptions).length >= 20 && Object.keys(hints).length >= 5);

console.log("\n=== 2. Verify KaTeX Fonts & CSS ===");
const katexCss = fs.readFileSync(path.join(KATEX, "katex.min.css"), "utf8");
const fontRefs = [...katexCss.matchAll(/url\("\.\/(fonts\/[^"]+\.woff2)"\)/g)].map((m) => m[1]);
check("KaTeX CSS extracted 20 local woff2 font refs & zero data URIs", fontRefs.length === 20 && !katexCss.includes("data:font/woff2"));
check("All 20 woff2 files exist on disk", fontRefs.every((f) => fs.existsSync(path.join(KATEX, f)) && fs.statSync(path.join(KATEX, f)).size > 1000));

console.log("\n=== 3. Verify All JS Modules Compile & Run ===");
const jsModules = [
  path.join(KATEX, "katex.min.js"),
  path.join(STAGE, "math-render.js"),
  path.join(STAGE, "phys-diag.js"),
  path.join(STAGE, "phys-anim.js"),
  path.join(STAGE, "phys-qr.js"),
  path.join(STAGE, "phys-gen.js"),
  path.join(STAGE, "phys-scan.js"),
  path.join(STAGE, "phys-labs.js"),
  path.join(STAGE, "stage-bootstrap.js"),
];
for (const file of jsModules) {
  const code = fs.readFileSync(file, "utf8");
  let ok = false, err = "";
  try { new vm.Script(code, { filename: path.basename(file) }); ok = true; }
  catch (e) { err = e.message; }
  check(`Compile ${path.basename(file)}`, ok, err);
}

// Runtime verification in sandbox
const noop = () => {};
const mockEl = () => ({ innerHTML: "", style: {}, textContent: "", setAttribute: noop, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getContext: () => ({ clearRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fillRect: noop }) });
const sb = {
  window: null,
  document: { getElementById: () => mockEl(), querySelector: () => null, querySelectorAll: () => [], documentElement: { setAttribute: noop } },
  navigator: {},
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  setTimeout: () => 0,
  clearTimeout: noop,
  setInterval: () => 0,
  clearInterval: noop,
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: noop,
  console,
  Math, Date, JSON, Number, String, Array, Object, Map, Set, RegExp, Error, Promise
};
sb.window = sb;
sb.globalThis = sb;
vm.createContext(sb);
for (const file of jsModules) {
  new vm.Script(fs.readFileSync(file, "utf8"), { filename: path.basename(file) }).runInContext(sb);
}

const mathHtml = sb.PhysRender.renderMathText("动能 $E_k = \\frac{1}{2}mv^2$ 且 v = u + a×t");
check("PhysRender produces KaTeX mfrac without katex-error", mathHtml.includes("mfrac") && !mathHtml.includes("katex-error"));
const qrSvg = sb.PhysQR("PHYSQ1:test");
check("PhysQR generates SVG", typeof qrSvg === "string" && qrSvg.includes("<svg"));
const mockSvgQ = questions.find((q) => {
  if (q.sourceBucket !== "elite") return false;
  const r = sb.PhysDiag.forQuestion(q);
  return Boolean(r && typeof r.svg === "string" && r.svg.includes("<svg"));
});
check("PhysDiag generates parametric SVG", Boolean(mockSvgQ));

const labBundle = sb.createPhysLabs({
  D: { books, formulas, experiments: exps, handbooks, questions },
  E: { kpList, getKp: (id) => kpList.find((k) => k.id === id), getQuestion: (id) => questions.find((q) => q.id === id), filterQuestions: () => questions, computeMastery: () => ({ gapList: [], kpStatus: {} }) },
  S: {
    getStateSync: () => ({ fbdDone: {}, flawDone: {}, circuitDone: {}, methodDone: {}, conceptDone: {}, attempts: [] }),
    getSettingsSync: () => ({ theme: "light" }),
    getModelStats: () => ({}),
    getErrorSteps: () => ({}),
    getScratchpad: () => [],
    saveScratchpad: noop,
    addLabLog: noop,
    recordFbd: noop,
    recordFlaw: noop,
    recordModelStat: noop,
    recordAttempt: noop,
    recordConcept: noop,
    recordCircuit: noop,
    recordMethod: noop,
    recordModelFlash: noop
  },
  R: sb.PhysRender,
  UI: { tab: "lab", lab: { mode: "fbd", sensorExp: "pendulum", expSimId: "tape", meterKind: "vernier" } },
  App: { navBack: noop, navPush: noop, startSingle: noop, startCustomSet: noop, aiReady: () => false },
  PhysAI: { chat: async () => "{}" },
  PhysDiag: sb.PhysDiag,
  PhysFlaws: flaws,
  PhysAudio: { speakOne: noop, stop: noop },
  renderView: noop,
  toast: noop,
});
const renderFns = [
  "renderSensor","renderFbd","renderExpSim","renderMeter","renderFlaw",
  "renderCircuit","renderBField","renderMethod","renderGraph","renderEqCir",
  "renderBoundary","renderSandbox","renderModelFlash","renderInfoExtract",
  "renderApparatus","renderTimeline","renderEqBuild","renderMicroDrill",
  "renderFault","renderDomino","renderVarDial","renderRefFrame","renderWaveOpt",
  "renderMathBridge","renderTrapSetter","renderTriage","renderFermi"
];
let allLabsOk = true;
for (const fn of renderFns) {
  try {
    const out = labBundle.PhysLabs[fn]();
    if (typeof out !== "string" || out.length < 40) {
      allLabsOk = false;
      console.error(`  Lab ${fn} output too short`);
    }
  } catch (e) {
    allLabsOk = false;
    console.error(`  Lab ${fn} threw:`, e.message);
  }
}
check(`All ${renderFns.length} interactive lab modes render cleanly`, allLabsOk);
check("NumericGrader grades scientific notation", labBundle.NumericGrader.grade("1.5×10^3 m/s", { val: 1500, unit: "m/s", tol: 0.02 }).ok === true);

console.log("\n=== 4. Verify All 130 KP Concept SVGs ===");
let kpSvgList = [];
let kpsWithoutSvg = 0;
books.forEach((b) => (b.u || []).forEach((u) => (u.s || []).forEach((s) => (s.k || []).forEach((k) => {
  let c = 0;
  if (typeof k.diagram === "string" && k.diagram.includes("<svg")) { kpSvgList.push({ id: k.id, loc: "diagram", svg: k.diagram }); c++; }
  if (k.pf && typeof k.pf === "object") {
    for (const [grp, arr] of Object.entries(k.pf)) {
      if (Array.isArray(arr)) arr.forEach((v, idx) => {
        if (typeof v === "string" && v.includes("<svg")) { kpSvgList.push({ id: k.id, loc: `pf.${grp}[${idx}]`, svg: v }); c++; }
      });
    }
  }
  if (c === 0) kpsWithoutSvg++;
}))));
check("All 111 KPs have >=1 SVG & total >=130", kpsWithoutSvg === 0 && kpSvgList.length >= 130, `missing=${kpsWithoutSvg}, total=${kpSvgList.length}`);
const badVb = kpSvgList.filter((it) => !/viewBox="0 0 360 \d+"/.test(it.svg));
check("All KP SVGs have valid viewBox=0 0 360 H", badVb.length === 0, badVb.map((x) => x.id).join(","));
const badLatex = kpSvgList.filter((it) => /\\(text|mathrm|frac|sqrt|cdot|times|vec|alpha|beta|theta|omega|Delta|Sigma|Omega|mu|lambda|pi|phi)|\\[,;!]/.test(it.svg));
check("Zero raw LaTeX leaks in KP SVGs", badLatex.length === 0, badLatex.map((x) => x.id).join(","));
const badRawSub = kpSvgList.filter((it) => /\b(f_max|I_g|R_g)\b/.test(it.svg));
check("Zero raw underscore subscripts (f_max/I_g/R_g) in KP SVGs", badRawSub.length === 0, badRawSub.map((x) => x.id).join(","));
const badDur = kpSvgList.filter((it) => (it.svg.match(/dur="([^"]+)"/g) || []).some((dm) => !/^dur="\d+(\.\d+)?(s|ms)"$/.test(dm)));
check("All animateMotion/animate dur attributes valid", badDur.length === 0, badDur.map((x) => x.id).join(","));
const allLocalIds = new Set();
let dupGlobalId = 0, missRef = 0, hasLegacyCard = 0;
for (const it of kpSvgList) {
  const defs = [...it.svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const defSet = new Set(defs);
  const refs = [...it.svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
  if (refs.some((r) => !defSet.has(r))) missRef++;
  for (const d of defs) {
    if (allLocalIds.has(d)) dupGlobalId++;
    allLocalIds.add(d);
  }
  if (it.svg.includes('stroke-width="2.2" opacity=".3"') && it.svg.includes('rx="12"')) hasLegacyCard++;
}
check("Zero missing local marker refs & globally unique SVG IDs", missRef === 0 && dupGlobalId === 0, `miss=${missRef}, dup=${dupGlobalId}`);
check("Zero legacy 2-box pulsing text-card placeholders", hasLegacyCard === 0, `left=${hasLegacyCard}`);
const byId = (id, loc) => (kpSvgList.find((x) => x.id === id && (!loc || x.loc === loc)) || {}).svg || "";
check("Physics regression guards pass (Bohr/Dipole/Prism/Brownian/Shield/Uncertainty)",
  !byId("X3U3SX2K3").includes(">1</text>") &&
  !byId("X3U1S1K1").includes("活塞") &&
  !byId("B3U1SX3K1").includes('<ellipse cx="180"') &&
  byId("X1U4SX2K2").includes("<polygon") &&
  byId("B3U1SX3K2").includes("E内 = 0") &&
  !byId("B1U3S1K2", "diagram").includes("f_max")
);

console.log("\n----------------------------------------");
console.log(fail ? `FAILED: ${fail} / PASS: ${pass}` : `ALL PASS: ${pass} / ${pass}`);
console.log("----------------------------------------");
process.exit(fail ? 1 : 0);
