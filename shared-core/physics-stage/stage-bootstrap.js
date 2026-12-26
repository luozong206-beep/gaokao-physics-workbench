(function (global) {
 "use strict";

 var stageRoot = null;
 var activeMode = "";
 var activeQid = "";
 var dbReady = false;
 var hostState = {
  conceptDone: {},
  circuitDone: {},
  methodDone: {},
  fbdDone: {},
  flawDone: {},
  errorSteps: {},
  scratchpad: {},
  labLogs: [],
  modelStats: {},
  modelFlashStats: { seen: 0, ok: 0, bestMs: 0 },
  attempts: [],
  reviews: {},
  notes: {}
 };
 var mockUi = {
  tab: "lab",
  lab: {
   mode: "fbd",
   sensorExp: "pendulum",
   expSimId: "tape",
   meterKind: "vernier",
   formulaCat: "全部",
   expCat: "全部",
   hbId: "H1"
  },
  sessionSaved: false
 };

 function bridge() {
  return global.PhysStageBridge || null;
 }

 function showToast(msg) {
  var b = bridge();
  if (b && b.showToast) {
   b.showToast(String(msg || ""));
  }
 }

 async function loadDatabase(baseUrl) {
  if (dbReady) return;
  var base = baseUrl || "../db";
  async function loadJson(name) {
   var res = await fetch(base + "/" + name);
   if (!res.ok) throw new Error("Failed to load " + name);
   return await res.json();
  }
  var parts = await Promise.all([
   loadJson("meta.json"),
   loadJson("causes.json"),
   loadJson("intervals.json"),
   loadJson("books.json"),
   loadJson("formulas.json"),
   loadJson("experiments.json"),
   loadJson("handbooks.json"),
   loadJson("questions.json"),
   loadJson("flaws.json")
  ]);
  var D = {
   meta: parts[0],
   causes: parts[1],
   intervals: parts[2],
   books: parts[3],
   formulas: parts[4],
   experiments: parts[5],
   handbooks: parts[6],
   questions: parts[7]
  };
  var kpMap = new Map(), kpList = [], qMap = new Map(), expMap = new Map(), formulaByKp = new Map();
  D.books.forEach(function (b) {
   (b.u || []).forEach(function (u) {
    (u.s || []).forEach(function (s) {
     (s.k || []).forEach(function (k) {
      var entry = Object.assign({}, k, { bookId: b.id, bookShort: b.short, unitId: u.id, unitTitle: u.t });
      kpMap.set(k.id, entry);
      kpList.push(entry);
     });
    });
   });
  });
  D.questions.forEach(function (q) { qMap.set(q.id, q); });
  D.experiments.forEach(function (e) { expMap.set(e.id, e); });
  D.formulas.forEach(function (f) {
   if (!f.k) return;
   if (!formulaByKp.has(f.k)) formulaByKp.set(f.k, []);
   formulaByKp.get(f.k).push(f);
  });

  global.PHYS_DATA = D;
  global.PhysFlaws = parts[8];

  var E = {
   kpMap: kpMap,
   kpList: kpList,
   qMap: qMap,
   expMap: expMap,
   formulaByKp: formulaByKp,
   getKp: function (id) { return kpMap.get(id) || null; },
   getQuestion: function (id) { return qMap.get(id) || null; },
   getExp: function (id) { return expMap.get(id) || null; },
   computeMastery: function () {
    var kpStatus = {};
    kpList.forEach(function (k) { kpStatus[k.id] = { status: "new", pct: 0, count: 0 }; });
    return { overallPct: 0, testedCount: 0, totalKps: kpList.length, gapCount: 0, gapList: [], kpStatus: kpStatus, bookStats: {} };
   },
   filterQuestions: function (f) {
    f = f || {};
    return D.questions.filter(function (q) {
     if (f.kpId && !(q.k || []).includes(f.kpId)) return false;
     return true;
    });
   }
  };

  var S = {
   getStateSync: function () { return hostState; },
   getSettingsSync: function () { return { theme: document.documentElement.getAttribute("data-theme") || "light" }; },
   recordConcept: function (key, ok) {
    hostState.conceptDone[key] = !!ok;
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("concept", key, ok ? 1 : 0);
   },
   recordCircuit: function (id, score) {
    hostState.circuitDone[id] = Math.max(hostState.circuitDone[id] || 0, Number(score) || 0);
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("circuit", id, Number(score) || 0);
   },
   recordMethod: function (id, ok) {
    hostState.methodDone[id] = !!ok;
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("method", id, ok ? 1 : 0);
   },
   recordModelFlash: function (ok, ms) {
    hostState.modelFlashStats.seen = (hostState.modelFlashStats.seen || 0) + 1;
    if (ok) hostState.modelFlashStats.ok = (hostState.modelFlashStats.ok || 0) + 1;
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("modelflash", ok ? "ok" : "err", Number(ms) || 0);
   },
   recordModelStat: function (key, ok) {
    var cur = hostState.modelStats[key] || { seen: 0, ok: 0 };
    cur.seen++;
    if (ok) cur.ok++;
    hostState.modelStats[key] = cur;
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("modelstat", String(key || ""), ok ? 1 : 0);
   },
   getModelStats: function () { return hostState.modelStats || {}; },
   recordFbd: function (id, ok) {
    hostState.fbdDone[id] = !!ok;
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("fbd", String(id || ""), ok ? 1 : 0);
   },
   recordFlaw: function (id, ok) {
    hostState.flawDone[id] = !!ok;
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("flaw", String(id || ""), ok ? 1 : 0);
   },
   addLabLog: function (entry) {
    hostState.labLogs.push(entry);
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("lablog", JSON.stringify(entry || {}), 1);
   },
   getErrorSteps: function () { return hostState.errorSteps || {}; },
   getScratchpad: function (id) { return (hostState.scratchpad && hostState.scratchpad[id]) || []; },
   saveScratchpad: function (id, strokes) {
    hostState.scratchpad[id] = Array.isArray(strokes) ? strokes : [];
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("scratchpad", String(id || ""), 1);
   },
   recordAttempt: function () {},
   setNote: function (id, txt) {
    hostState.notes[id] = String(txt || "");
    var b = bridge();
    if (b && b.onLabProgress) b.onLabProgress("note", id, 1);
   }
  };

  var App = {
   navBack: function () { var b = bridge(); if (b && b.navigateBack) b.navigateBack(); },
   navPush: function () {},
   startSingle: function (qid) { var b = bridge(); if (b && b.startSingleQuestion) b.startSingleQuestion(String(qid || "")); },
   startCustomSet: function (qids, title) {
    var b = bridge();
    if (b && b.startCustomSet) b.startCustomSet(JSON.stringify(qids || []), String(title || ""));
   },
   aiReady: function () {
    var b = bridge();
    if (b && b.isAiReady) return !!b.isAiReady();
    showToast("请在设置中配置 AI 密钥后使用智能拓展");
    return false;
   },
   parsePhotoJson: function (raw) {
    try { return JSON.parse(String(raw || "{}").replace(/```json|```/g, "").trim()); } catch (_) { return null; }
   }
  };

  var PhysAI = {
   chat: function (messages) {
    return new Promise(function (resolve, reject) {
     var b = bridge();
     if (!b || !b.requestAiChat) return reject(new Error("AI 服务未就绪"));
     var cid = "ai_" + Date.now();
     global.__stageAiCb = global.__stageAiCb || {};
     global.__stageAiCb[cid] = function (ok, text) {
      delete global.__stageAiCb[cid];
      if (ok) resolve(text);
      else reject(new Error(text || "AI 请求失败"));
     };
     b.requestAiChat(cid, JSON.stringify(messages));
    });
   }
  };

  // Bridge SensorLab & PhysAudio hardware calls to Android native bridge if present
  global.PhysNative = global.PhysNative || bridge();

  var bundle = global.createPhysLabs({
   D: D,
   E: E,
   S: S,
   R: global.PhysRender,
   UI: mockUi,
   App: App,
   PhysAI: PhysAI,
   PhysDiag: global.PhysDiag,
   PhysFlaws: global.PhysFlaws,
   PhysAudio: {
    speakOne: function (t) { var b = bridge(); if (b && b.speakText) b.speakText(String(t || ""), 1.0); },
    stop: function () { var b = bridge(); if (b && b.stopSpeak) b.stopSpeak(); }
   },
   renderView: function () {
    renderActiveStage();
   },
   toast: showToast
  });

  global.PhysLabs = bundle.PhysLabs;
  global.PhysGrader = bundle.NumericGrader;
  global.__stageBundle = bundle;
  dbReady = true;
 }

 function renderActiveStage() {
  if (!stageRoot || !global.PhysLabs) return;
  var labs = global.PhysLabs;
  var mode = activeMode;
  var html = "";
  if (mode === "anim" && global.PhysAnim && activeQid) {
   html = '<div class="card">' + global.PhysAnim.html(activeQid) + '</div>';
   stageRoot.innerHTML = html;
   global.PhysAnim.mount(activeQid);
   return;
  }
  if (mode === "diag" && global.PhysDiag && activeQid) {
   var q = global.PHYS_DATA && global.PHYS_DATA.questions.find(function (x) { return x.id === activeQid; });
   var d = q ? global.PhysDiag.forQuestion(q) : null;
   html = '<div class="card">' + (d && d.svg ? d.svg : '<div class="center-empty">该题暂无动态示意图</div>') + '</div>';
   stageRoot.innerHTML = html;
   return;
  }
  var map = {
   sensor: "renderSensor",
   fbd: "renderFbd",
   expsim: "renderExpSim",
   meter: "renderMeter",
   flaw: "renderFlaw",
   circuit: "renderCircuit",
   bfield: "renderBField",
   method: "renderMethod",
   graph: "renderGraph",
   eqcir: "renderEqCir",
   boundary: "renderBoundary",
   sandbox: "renderSandbox",
   modelflash: "renderModelFlash",
   infoext: "renderInfoExtract",
   apparatus: "renderApparatus",
   timeline: "renderTimeline",
   eqbuild: "renderEqBuild",
   microdrill: "renderMicroDrill",
   fault: "renderFault",
   domino: "renderDomino",
   vardial: "renderVarDial",
   refframe: "renderRefFrame",
   waveopt: "renderWaveOpt",
   mathbridge: "renderMathBridge",
   trapsetter: "renderTrapSetter",
   triage: "renderTriage",
   fermi: "renderFermi"
  };
  var fnName = map[mode];
  if (fnName && typeof labs[fnName] === "function") {
   mockUi.lab.mode = mode;
   stageRoot.innerHTML = labs[fnName]();
   if (mode === "fbd" && global.__stageBundle && global.__stageBundle.FbdLab) {
    // FbdLab binds SVG pointer listeners on mount
    if (typeof global.__stageBundle.FbdLab.mount === "function") global.__stageBundle.FbdLab.mount();
   }
   return;
  }
  stageRoot.innerHTML = '<div class="center-empty">未找到实验模式：' + mode + '</div>';
 }

 global.StageHost = {
  init: async function (opts) {
   opts = opts || {};
   stageRoot = document.getElementById("stage-root");
   document.documentElement.setAttribute("data-theme", opts.dark ? "dark" : "light");
   if (opts.state) Object.assign(hostState, opts.state);
   await loadDatabase(opts.dbBaseUrl || "../db");
   if (opts.mode) {
    activeMode = String(opts.mode);
    activeQid = String(opts.qid || "");
    renderActiveStage();
   }
  },
  setMode: function (mode, qid) {
   activeMode = String(mode || "");
   activeQid = String(qid || "");
   if (global.PhysAnim) global.PhysAnim.stop();
   if (dbReady) renderActiveStage();
  },
  setDark: function (dark) {
   document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  },
  syncState: function (partial) {
   if (partial && typeof partial === "object") {
    Object.assign(hostState, partial);
    if (dbReady) renderActiveStage();
   }
  }
 };
})(typeof globalThis !== "undefined" ? globalThis : window);
