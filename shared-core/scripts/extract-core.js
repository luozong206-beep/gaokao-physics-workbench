"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..", "..");
const HTML_PATH = path.join(ROOT, "物理工作台（手机单文件版）.html");
const CORE_DIR = path.resolve(__dirname, "..");
const DB_DIR = path.join(CORE_DIR, "db");
const FIGS_DIR = path.join(DB_DIR, "figs");
const KATEX_DIR = path.join(CORE_DIR, "assets", "katex");
const FONTS_DIR = path.join(KATEX_DIR, "fonts");
const STAGE_DIR = path.join(CORE_DIR, "physics-stage");

for (const d of [DB_DIR, FIGS_DIR, KATEX_DIR, FONTS_DIR, STAGE_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

const html = fs.readFileSync(HTML_PATH, "utf8").replace(/\r\n/g, "\n");
const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
if (styles.length < 6 || scripts.length < 4) {
  throw new Error(`Unexpected HTML layout: styles=${styles.length}, scripts=${scripts.length}`);
}

function writeJson(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2), "utf8");
}

function sliceBetween(src, startMarker, endMarker, includeEnd = true) {
  const sIdx = src.indexOf(startMarker);
  if (sIdx < 0) throw new Error(`Start marker not found: ${startMarker}`);
  const eIdx = src.indexOf(endMarker, sIdx + startMarker.length);
  if (eIdx < 0) throw new Error(`End marker not found: ${endMarker}`);
  return src.slice(sIdx, includeEnd ? eIdx + endMarker.length : eIdx);
}

// ---------------------------------------------------------------------------
// 1. Extract DB JSON + binary figs from script[0]
// ---------------------------------------------------------------------------
const sb0 = { window: {}, console };
sb0.window = sb0;
vm.createContext(sb0);
new vm.Script(scripts[0], { filename: "script0.js" }).runInContext(sb0);

const D = sb0.PHYS_DATA;
const qReal = D.questions || [];
const qExtra = D.extraQuestions || [];
const qSim2 = sb0.PHYS_Q2 || [];
const qElite = sb0.PHYS_QM || [];

function extFromMime(mime) {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  return "jpg";
}

function extractImageDataUrl(prefix, q) {
  if (typeof q.fig !== "string" || !q.fig.startsWith("data:image/")) return q;
  const m = /^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(q.fig);
  if (!m) return q;
  const ext = extFromMime(m[1]);
  const fname = `${prefix}.${ext}`;
  const outPath = path.join(FIGS_DIR, fname);
  fs.writeFileSync(outPath, Buffer.from(m[2].replace(/\s+/g, ""), "base64"));
  const copy = Object.assign({}, q);
  delete copy.fig;
  copy.figAsset = `figs/${fname}`;
  return copy;
}

const unifiedQuestions = [];
let figCount = 0;
for (const [bucket, list] of [
  ["real", qReal],
  ["sim", qExtra],
  ["sim", qSim2],
  ["elite", qElite],
]) {
  for (const raw of list) {
    const clean = extractImageDataUrl(raw.id, raw);
    if (clean.figAsset) figCount++;
    clean.sourceBucket = bucket;
    unifiedQuestions.push(clean);
  }
}

writeJson(path.join(DB_DIR, "meta.json"), D.meta);
writeJson(path.join(DB_DIR, "causes.json"), D.causes);
writeJson(path.join(DB_DIR, "intervals.json"), D.intervals);
writeJson(path.join(DB_DIR, "books.json"), D.books);
writeJson(path.join(DB_DIR, "formulas.json"), D.formulas);
writeJson(path.join(DB_DIR, "experiments.json"), D.experiments);
writeJson(path.join(DB_DIR, "handbooks.json"), D.handbooks);
writeJson(path.join(DB_DIR, "questions.json"), unifiedQuestions);

// ---------------------------------------------------------------------------
// 2. Extract KaTeX CSS + 20 woff2 fonts from style[5]
// ---------------------------------------------------------------------------
const rawKatexCss = styles[5];
const usedFontFiles = new Set();
let extractedFonts = 0;
const cleanKatexCss = rawKatexCss.replace(
  /@font-face\{([^}]*?)src:url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)([^}]*?)\}/g,
  (_, pre, b64, post) => {
    const fam = ((pre.match(/font-family:\s*"?([^";]+)"?/) || [])[1] || "Font").replace(/[^A-Za-z0-9_-]/g, "");
    const wt = ((pre.match(/font-weight:\s*([0-9]+)/) || [])[1] || "400");
    const st = ((pre.match(/font-style:\s*([a-z]+)/) || [])[1] || "normal");
    let fname = `${fam}-${wt}-${st}.woff2`;
    let n = 2;
    while (usedFontFiles.has(fname)) fname = `${fam}-${wt}-${st}-${n++}.woff2`;
    usedFontFiles.add(fname);
    fs.writeFileSync(path.join(FONTS_DIR, fname), Buffer.from(b64, "base64"));
    extractedFonts++;
    return `@font-face{${pre}src:url("./fonts/${fname}")${post}}`;
  }
);
fs.writeFileSync(path.join(KATEX_DIR, "katex.min.css"), cleanKatexCss.trim() + "\n", "utf8");

// ---------------------------------------------------------------------------
// 3. Extract script[1] modular components (KaTeX JS, math-render, PhysScan, JSON maps, PhysGen, NumericGrader)
// ---------------------------------------------------------------------------
const s1 = scripts[1];

const katexSrc = sliceBetween(s1, "const _katex=(function()", "})(m,m.exports,d);return m.exports;})();");
fs.writeFileSync(
  path.join(KATEX_DIR, "katex.min.js"),
  `/* KaTeX v0.16.11 offline bundle */\n(function(g){\n  ${katexSrc}\n  g.katex = _katex;\n  if (typeof module !== "undefined" && module.exports) module.exports = _katex;\n})(typeof globalThis !== "undefined" ? globalThis : window);\n`,
  "utf8"
);

// Extract math-render.js (esc..renderRich + mdSplitRow..renderMd)
const escHead = sliceBetween(s1, "const esc = s =>", "const stripTex = s =>", false);
const stripLine = sliceBetween(s1, "const stripTex = s =>", "\n", true);
const texBody = sliceBetween(s1, "const U_SUP=", "function renderRich(", false);
const renderRichFn = sliceBetween(s1, "function renderRich(md){", "\n  }\n", true);
const mdFns = sliceBetween(s1, "function mdSplitRow(line){", "  function parseSseAll(", false);

const mathRenderCode = `/* Standalone Paper & Ink LaTeX / Markdown / Math Renderer */
(function (global) {
  "use strict";
  const _katex = global.katex;
  ${escHead}
  ${stripLine}
  ${texBody}
  ${renderRichFn}
  ${mdFns}
  const PhysRender = {
    esc: esc,
    safeId: safeId,
    safeImg: safeImg,
    stripTex: stripTex,
    toKatexTex: toKatexTex,
    texToHtml: texToHtml,
    latexToHtml: latexToHtml,
    renderEq: renderEq,
    renderMathText: renderMathText,
    renderRich: renderRich,
    renderMd: renderMd
  };
  global.PhysRender = PhysRender;
  if (typeof module !== "undefined" && module.exports) module.exports = PhysRender;
})(typeof globalThis !== "undefined" ? globalThis : window);
`;
fs.writeFileSync(path.join(STAGE_DIR, "math-render.js"), mathRenderCode, "utf8");

// Extract static JSON maps from script[1]: PHYS_PREREQ, PHYS_MISCONCEPTIONS, PHYS_HINTS, PhysFlaws
const prereqBlock = sliceBetween(s1, "const PHYS_PREREQ = {", "\n  };\n", true);
const miscBlock = sliceBetween(s1, "const PHYS_MISCONCEPTIONS={", "\n  };\n", true);
const hintsBlock = sliceBetween(s1, "const PHYS_HINTS={", "\n  };\n", true);
const flawsBlock = sliceBetween(s1, "const PhysFlaws = [", "\n  ];\n", true);

const mapSb = {};
vm.createContext(mapSb);
new vm.Script(`${prereqBlock}\n${miscBlock}\n${hintsBlock}\n${flawsBlock}\nthis.OUT = { PHYS_PREREQ, PHYS_MISCONCEPTIONS, PHYS_HINTS, PhysFlaws };`, { filename: "maps.js" }).runInContext(mapSb);
writeJson(path.join(DB_DIR, "prereq.json"), mapSb.OUT.PHYS_PREREQ);
writeJson(path.join(DB_DIR, "misconceptions.json"), mapSb.OUT.PHYS_MISCONCEPTIONS);
writeJson(path.join(DB_DIR, "hints.json"), mapSb.OUT.PHYS_HINTS);
writeJson(path.join(DB_DIR, "flaws.json"), mapSb.OUT.PhysFlaws);

// Extract PhysScan
const scanBlock = sliceBetween(s1, "const PhysScan=(function(){", "global.PhysScan=PhysScan;", true);
fs.writeFileSync(
  path.join(STAGE_DIR, "phys-scan.js"),
  `(function(global){\n  "use strict";\n  ${scanBlock}\n  if (typeof module !== "undefined" && module.exports) module.exports = PhysScan;\n})(typeof globalThis !== "undefined" ? globalThis : window);\n`,
  "utf8"
);

// Extract PhysGen
const genBlock = sliceBetween(s1, "const PhysGen = (function(){", "global.PhysGen = PhysGen;", true);
fs.writeFileSync(
  path.join(STAGE_DIR, "phys-gen.js"),
  `(function(global){\n  "use strict";\n  ${genBlock}\n  if (typeof module !== "undefined" && module.exports) module.exports = PhysGen;\n})(typeof globalThis !== "undefined" ? globalThis : window);\n`,
  "utf8"
);

// ---------------------------------------------------------------------------
// 4. Extract script[2] modules: PhysDiag, PhysQR, NumericGrader, and PhysLabs
// ---------------------------------------------------------------------------
const s2 = scripts[2];

const physDiagBlock = sliceBetween(s2, "const PhysDiag=(function(){", "global.PhysDiag=PhysDiag;", true);
fs.writeFileSync(
  path.join(STAGE_DIR, "phys-diag.js"),
  `(function(global){\n  "use strict";\n  const esc = (global.PhysRender && global.PhysRender.esc) || function(s){ return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); };\n  ${physDiagBlock}\n  if (typeof module !== "undefined" && module.exports) module.exports = PhysDiag;\n})(typeof globalThis !== "undefined" ? globalThis : window);\n`,
  "utf8"
);

const qrBlock = sliceBetween(s2, "const encodeQrSvg=(function(){", "global.PhysQR=encodeQrSvg;", true);
fs.writeFileSync(
  path.join(STAGE_DIR, "phys-qr.js"),
  `(function(global){\n  "use strict";\n  ${qrBlock}\n  if (typeof module !== "undefined" && module.exports) module.exports = encodeQrSvg;\n})(typeof globalThis !== "undefined" ? globalThis : window);\n`,
  "utf8"
);

const graderBlock = sliceBetween(s2, "const NumericGrader=(function(){", "global.PhysGrader=NumericGrader;", true);
fs.writeFileSync(
  path.join(STAGE_DIR, "numeric-grader.js"),
  `(function(global){\n  "use strict";\n  ${graderBlock}\n  if (typeof module !== "undefined" && module.exports) module.exports = NumericGrader;\n})(typeof globalThis !== "undefined" ? globalThis : window);\n`,
  "utf8"
);

// Extract PhysLabs cleanly as an injectable factory so Android StageHost & Web PWA can both run all 25 interactive labs cleanly!
// Strip duplicate PhysDiag IIFE from labsBlock so phys-diag.js remains the single source of truth.
const rawLabsBlock = sliceBetween(s2, "const SensorLab=(function(){", "global.PhysLabs=PhysLabs;", true);
const labsBlock = rawLabsBlock.replace(/const PhysDiag=\(function\(\)\{[\s\S]*?global\.PhysDiag=PhysDiag;/, "// PhysDiag injected via deps");
const labsWrapped = `/* Extracted 25+ Interactive Physics Labs (Adapter-driven, decoupled from monolithic HTML UI) */
(function(root){
  "use strict";
  root.createPhysLabs = function(deps){
    const global = root;
    const document = root.document;
    const D = deps.D;
    const E = deps.E;
    const S = deps.S;
    const PhysStore = deps.S;
    global.PhysStore = deps.S;
    const R = deps.R;
    const UI = deps.UI;
    const esc = R.esc;
    const rmt = R.renderMathText;
    const renderView = deps.renderView;
    const toast = deps.toast;
    const App = deps.App;
    const PhysAI = deps.PhysAI;
    const PhysAudio = deps.PhysAudio;
    const PhysDiag = deps.PhysDiag || root.PhysDiag;
    const PhysFlaws = deps.PhysFlaws || [];
    if (!global.PhysFlaws && PhysFlaws.length) global.PhysFlaws = PhysFlaws;
    ${labsBlock}
    return {
      PhysLabs: PhysLabs,
      SensorLab: SensorLab,
      FbdLab: FbdLab,
      ExpSimLab: ExpSimLab,
      MeterLab: MeterLab,
      FlawLab: FlawLab,
      CircuitLab: CircuitLab,
      BFieldLab: BFieldLab,
      MethodLab: MethodLab,
      GraphMotionLab: GraphMotionLab,
      EqCircuitLab: EqCircuitLab,
      BoundaryLab: BoundaryLab,
      FormulaSandboxLab: FormulaSandboxLab,
      DiagramPad: DiagramPad,
      NumericGrader: NumericGrader,
      ModelFlashLab: ModelFlashLab,
      InfoExtractLab: InfoExtractLab,
      ApparatusLab: ApparatusLab,
      TimelineLab: TimelineLab,
      EqBuilderLab: EqBuilderLab,
      MicroDrillLab: MicroDrillLab,
      FaultLab: FaultLab,
      CausalDominoLab: CausalDominoLab,
      VariantDialLab: VariantDialLab,
      RefFrameLab: RefFrameLab,
      WaveOpticsLab: WaveOpticsLab,
      MathBridgeLab: MathBridgeLab,
      TrapSetterLab: TrapSetterLab,
      TriageArenaLab: TriageArenaLab,
      FermiLab: FermiLab
    };
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
`;
fs.writeFileSync(path.join(STAGE_DIR, "phys-labs.js"), labsWrapped, "utf8");

// ---------------------------------------------------------------------------
// 5. Extract script[3]: PhysAnim
// ---------------------------------------------------------------------------
fs.writeFileSync(path.join(STAGE_DIR, "phys-anim.js"), scripts[3].trim() + "\n", "utf8");

// ---------------------------------------------------------------------------
// 6. Write manifest for parity verification
// ---------------------------------------------------------------------------
let kpTotal = 0;
for (const b of D.books) {
  for (const u of b.u || []) {
    for (const s of u.s || []) kpTotal += (s.k || []).length;
  }
}

const manifest = {
  extractedAt: new Date().toISOString(),
  sourceFile: "物理工作台（手机单文件版）.html",
  counts: {
    books: D.books.length,
    knowledgePoints: kpTotal,
    formulas: D.formulas.length,
    experiments: D.experiments.length,
    handbooks: D.handbooks.length,
    questionsTotal: unifiedQuestions.length,
    questionsByBucket: {
      real: unifiedQuestions.filter((q) => q.sourceBucket === "real").length,
      sim: unifiedQuestions.filter((q) => q.sourceBucket === "sim").length,
      elite: unifiedQuestions.filter((q) => q.sourceBucket === "elite").length,
    },
    extractedFigFiles: figCount,
    katexWoff2Fonts: extractedFonts,
    flaws: mapSb.OUT.PhysFlaws.length,
    prereqNodes: Object.keys(mapSb.OUT.PHYS_PREREQ).length,
    misconceptionItems: Object.keys(mapSb.OUT.PHYS_MISCONCEPTIONS).length,
    hintItems: Object.keys(mapSb.OUT.PHYS_HINTS).length,
  },
};
writeJson(path.join(DB_DIR, "manifest.json"), manifest);
console.log("EXTRACTED SHARED CORE OK:", JSON.stringify(manifest.counts, null, 2));
