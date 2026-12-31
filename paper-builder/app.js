"use strict";
(function () {
  const QUARANTINED = new Set([
    "M0176","M0181","M0182","M0189","M0200","M0201","M0203","M0267","M0452","M0549",
    "M0309","S044","M0356","M0388","M0478"
  ]);
  const TYPE_LABELS = { single: "单选题", multi: "多选题", experiment: "实验题", calculation: "计算题" };
  const TYPE_SHORT = { single: "单选", multi: "多选", experiment: "实验", calculation: "计算" };
  const TYPE_ORDER = ["single", "multi", "experiment", "calculation"];
  const DRAFT_KEY = "phys_paper_builder_v1";

  const state = {
    questions: [],
    qMap: new Map(),
    books: [],
    kpToBook: new Map(),
    selectedIds: [],
    settings: {
      title: "高三物理随堂精练卷",
      subtitle: "物理工作台开源题库 · 建议用时 40 分钟",
      minutes: 40,
      score: 100,
      printMode: "both",
      columnMode: "2",
      blankMode: "normal",
      showId: true,
      showQr: true,
      showSource: true
    }
  };

  // ---------- IEEE 802.3 CRC-32 & Base64URL (100% compatible with Android QuestionQueueEngine) ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32Hex(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
  }

  function bytesToBase64Url(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function base64UrlToBytes(str) {
    const norm = String(str || "").trim().replace(/-/g, "+").replace(/_/g, "/");
    const pad = norm.length % 4 === 0 ? "" : "=".repeat(4 - (norm.length % 4));
    const bin = atob(norm + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function encodeShareCode(title, qids) {
    const cleanTitle = String(title || "物理练习卷").slice(0, 36).replace(/"/g, "");
    const ids = qids.slice(0, 60);
    const payload = JSON.stringify({ v: 1, t: cleanTitle, q: ids });
    const bytes = new TextEncoder().encode(payload);
    return `PHYSQ1:${bytesToBase64Url(bytes)}:${crc32Hex(bytes)}`;
  }

  function decodeShareCode(raw) {
    const cleaned = String(raw || "").trim();
    if (!cleaned.startsWith("PHYSQ1:")) return null;
    const parts = cleaned.split(":");
    if (parts.length < 2) return null;
    let bytes;
    try { bytes = base64UrlToBytes(parts[1]); } catch { return null; }
    const expected = crc32Hex(bytes);
    const crcValid = parts.length < 3 || parts[2].toLowerCase() === expected;
    let obj;
    try { obj = JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
    const qids = Array.isArray(obj.q) ? obj.q.map(String).filter(Boolean) : [];
    if (!qids.length) return null;
    return { v: obj.v || 1, title: String(obj.t || "导入练习卷"), qids, crcValid };
  }

  // Expose codec cleanly for automated Node round-trip verification
  if (typeof window !== "undefined") {
    window.PhysShareCodec = { encodeShareCode, decodeShareCode, crc32Hex };
  }

  // ---------- Helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const renderMath = (s) => {
    if (!s) return "";
    if (window.PhysRender && typeof window.PhysRender.renderMathText === "function") {
      return window.PhysRender.renderMathText(String(s));
    }
    return esc(s);
  };
  const plainSummary = (s) => {
    const raw = window.PhysRender && window.PhysRender.stripTex ? window.PhysRender.stripTex(s) : String(s || "");
    return raw.replace(/\s+/g, " ").trim();
  };
  const hasFigure = (q) => Boolean(q.figSvg || q.figAsset);
  const isPlayable = (q) => q && !QUARANTINED.has(q.id);
  const isLongOpts = (opts) => opts.some((o) => String(o || "").length > 18);

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add("hidden"), 2400);
  }

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        selectedIds: state.selectedIds,
        settings: state.settings
      }));
    } catch { /* ignore storage errors */ }
  }

  function loadDraft() {
    try {
      const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (raw && raw.settings) Object.assign(state.settings, raw.settings);
      if (raw && Array.isArray(raw.selectedIds)) {
        state.selectedIds = raw.selectedIds.filter((id) => state.qMap.has(id) && !QUARANTINED.has(id));
      }
    } catch { /* ignore */ }
  }

  function syncSettingsToUi() {
    $("paperTitle").value = state.settings.title;
    $("paperSubtitle").value = state.settings.subtitle;
    $("paperMinutes").value = state.settings.minutes;
    $("paperScore").value = state.settings.score;
    $("printMode").value = state.settings.printMode;
    $("columnMode").value = state.settings.columnMode;
    $("blankMode").value = state.settings.blankMode;
    $("optShowId").checked = Boolean(state.settings.showId);
    $("optShowQr").checked = Boolean(state.settings.showQr);
    $("optShowSource").checked = Boolean(state.settings.showSource);
  }

  // ---------- Preflight ----------
  function checkQuestionPreflight(q) {
    const issues = [];
    if (QUARANTINED.has(q.id)) issues.push("争议隔离题");
    if (!q.stem || !String(q.stem).trim()) issues.push("题干为空");
    if ((q.type === "single" || q.type === "multi") && (!Array.isArray(q.opts) || q.opts.length < 2)) {
      issues.push("选项不足");
    }
    if ((q.needsFig || /如图|如图所示|图中/.test(q.stem || "")) && !hasFigure(q)) {
      issues.push("含图示引用但缺配图");
    }
    return issues;
  }

  // ---------- Presets ----------
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pickBy(pool, predicate, count, usedSet) {
    const cands = shuffle(pool.filter((q) => !usedSet.has(q.id) && predicate(q)));
    const picked = cands.slice(0, count);
    picked.forEach((q) => usedSet.add(q.id));
    return picked;
  }

  function applyPreset(name) {
    const playable = state.questions.filter((q) => isPlayable(q) && checkQuestionPreflight(q).length === 0);
    const used = new Set();
    let picks = [];
    const realFirst = (q) => q.sourceBucket === "real" || q.sourceBucket === "sim";
    const inBooks = (q, prefixes) => (q.k || []).some((k) => prefixes.some((p) => k.startsWith(p)));

    if (name === "gd14") {
      const fillType = (type, need, preferFig) => {
        const start = picks.length;
        if (preferFig) picks.push(...pickBy(playable, (q) => q.type === type && realFirst(q) && hasFigure(q), preferFig, used));
        let got = picks.length - start;
        if (got < need) picks.push(...pickBy(playable, (q) => q.type === type && realFirst(q), need - got, used));
        got = picks.length - start;
        if (got < need) picks.push(...pickBy(playable, (q) => q.type === type && hasFigure(q), need - got, used));
        got = picks.length - start;
        if (got < need) picks.push(...pickBy(playable, (q) => q.type === type, need - got, used));
      };
      fillType("single", 7, 4);
      fillType("multi", 3, 1);
      fillType("experiment", 2, 2);
      fillType("calculation", 2, 1);
      state.settings.title = "广东高考物理 14 题仿真模考卷";
      state.settings.subtitle = "7 单选 · 3 多选 · 2 实验 · 2 计算（已自动排除隔离题）";
      state.settings.minutes = 75;
      state.settings.score = 100;
    } else if (name === "mech8") {
      picks.push(...pickBy(playable, (q) => inBooks(q, ["B1", "B2"]) && q.type === "single" && hasFigure(q), 4, used));
      if (picks.length < 4) picks.push(...pickBy(playable, (q) => inBooks(q, ["B1", "B2"]) && q.type === "single", 4 - picks.length, used));
      const mStart = picks.length;
      picks.push(...pickBy(playable, (q) => inBooks(q, ["B1", "B2"]) && q.type === "multi", 2, used));
      if (picks.length - mStart < 2) picks.push(...pickBy(playable, (q) => q.type === "multi", 2 - (picks.length - mStart), used));
      const cStart = picks.length;
      picks.push(...pickBy(playable, (q) => inBooks(q, ["B1", "B2"]) && q.type === "calculation", 2, used));
      if (picks.length - cStart < 2) picks.push(...pickBy(playable, (q) => q.type === "calculation", 2 - (picks.length - cStart), used));
      state.settings.title = "高中物理力学高频精练（8 题）";
      state.settings.subtitle = "覆盖必修一 · 必修二核心模型";
      state.settings.minutes = 35;
      state.settings.score = 60;
    } else if (name === "em8") {
      picks.push(...pickBy(playable, (q) => inBooks(q, ["B3", "X2"]) && q.type === "single" && hasFigure(q), 4, used));
      if (picks.length < 4) picks.push(...pickBy(playable, (q) => inBooks(q, ["B3", "X2"]) && q.type === "single", 4 - picks.length, used));
      const mStart = picks.length;
      picks.push(...pickBy(playable, (q) => inBooks(q, ["B3", "X2"]) && q.type === "multi", 2, used));
      if (picks.length - mStart < 2) picks.push(...pickBy(playable, (q) => q.type === "multi", 2 - (picks.length - mStart), used));
      const cStart = picks.length;
      picks.push(...pickBy(playable, (q) => inBooks(q, ["B3", "X2"]) && q.type === "calculation", 2, used));
      if (picks.length - cStart < 2) picks.push(...pickBy(playable, (q) => q.type === "calculation", 2 - (picks.length - cStart), used));
      state.settings.title = "电磁学综合突破卷（8 题）";
      state.settings.subtitle = "覆盖必修三 · 选择性必修二核心题型";
      state.settings.minutes = 35;
      state.settings.score = 60;
    } else if (name === "exp6") {
      picks.push(...pickBy(playable, (q) => q.type === "experiment" && q.sourceBucket === "real" && hasFigure(q), 4, used));
      if (picks.length < 6) picks.push(...pickBy(playable, (q) => q.type === "experiment", 6 - picks.length, used));
      state.settings.title = "高考物理实验专项突破（6 题）";
      state.settings.subtitle = "含电路连线、游标卡尺与打点纸带";
      state.settings.minutes = 30;
      state.settings.score = 50;
    } else {
      picks = pickBy(playable, (q) => realFirst(q) || hasFigure(q), 10, used);
      state.settings.title = "随堂物理快速检测（10 题）";
      state.settings.subtitle = "随机精选真题、仿真与名校好题";
      state.settings.minutes = 30;
      state.settings.score = 60;
    }

    picks.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
    state.selectedIds = picks.map((q) => q.id);
    syncSettingsToUi();
    saveDraft();
    renderAll();
    showToast(`已生成「${state.settings.title}」（共 ${state.selectedIds.length} 题）`);
  }

  // ---------- Rendering: Left Pool & Selected List ----------
  function getFilteredPool() {
    const query = $("filterQuery").value.trim().toLowerCase();
    const bucket = $("filterBucket").value;
    const type = $("filterType").value;
    const book = $("filterBook").value;
    const onlyFig = $("filterHasFig").checked;

    return state.questions.filter((q) => {
      if (!isPlayable(q)) return false;
      if (bucket !== "all" && q.sourceBucket !== bucket) return false;
      if (type !== "all" && q.type !== type) return false;
      if (book !== "all" && !(q.k || []).some((k) => k.startsWith(book))) return false;
      if (onlyFig && !hasFigure(q)) return false;
      if (query) {
        const hay = `${q.id} ${q.src || ""} ${q.stem || ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function renderPool() {
    const list = getFilteredPool();
    $("poolCount").textContent = `${list.length} 题`;
    const selectedSet = new Set(state.selectedIds);
    const slice = list.slice(0, 80);
    if (!slice.length) {
      $("poolList").innerHTML = `<div class="empty-hint">无匹配题目，请放宽筛选条件</div>`;
      return;
    }
    $("poolList").innerHTML = slice.map((q) => {
      const picked = selectedSet.has(q.id);
      const srcTag = q.sourceBucket === "real" ? "tag-real" : q.sourceBucket === "sim" ? "tag-sim" : "";
      const figBadge = hasFigure(q) ? `<span class="tag tag-fig">${q.figSvg ? "SVG图" : "原卷图"}</span>` : "";
      return `<div class="pool-item ${picked ? "picked" : ""}">
        <div style="min-width:0;flex:1">
          <div class="item-meta">
            <b>${esc(q.id)}</b>
            <span class="tag ${srcTag}">${esc(TYPE_SHORT[q.type] || q.type)}</span>
            ${figBadge}
            <span style="color:var(--pb-muted)">${esc((q.src || "").slice(0, 12))}</span>
          </div>
          <div class="item-stem">${esc(plainSummary(q.stem).slice(0, 76))}</div>
        </div>
        <button class="btn btn-sm ${picked ? "btn-ghost" : "btn-outline"}" data-toggle="${esc(q.id)}" type="button">${picked ? "移除" : "加入"}</button>
      </div>`;
    }).join("") + (list.length > 80 ? `<div class="empty-hint">仅展示前 80 条，请输入关键词或册别缩小范围</div>` : "");
  }

  function renderSelectedList() {
    $("selectedCount").textContent = `${state.selectedIds.length} 题`;
    if (!state.selectedIds.length) {
      $("selectedList").innerHTML = `<div class="empty-hint">尚未选题，可点击上方「一键套卷模板」或从题库加入</div>`;
      return;
    }
    $("selectedList").innerHTML = state.selectedIds.map((id, idx) => {
      const q = state.qMap.get(id);
      if (!q) return "";
      return `<div class="sel-item">
        <div style="min-width:0;flex:1">
          <div class="item-meta"><b>${idx + 1}. ${esc(q.id)}</b><span class="tag">${esc(TYPE_SHORT[q.type] || q.type)}</span></div>
          <div class="item-stem">${esc(plainSummary(q.stem).slice(0, 44))}</div>
        </div>
        <div class="sel-actions">
          <button class="icon-btn" title="上移" data-move="${idx}:-1" type="button">↑</button>
          <button class="icon-btn" title="下移" data-move="${idx}:1" type="button">↓</button>
          <button class="icon-btn del" title="移除" data-remove="${esc(q.id)}" type="button">×</button>
        </div>
      </div>`;
    }).join("");
  }

  // ---------- Rendering: Printable A4 Paper Preview ----------
  function renderFigureHtml(q) {
    if (q.figSvg && q.figSvg.includes("<svg")) {
      return `<div class="q-fig">${q.figSvg}</div>`;
    }
    if (q.figAsset) {
      return `<div class="q-fig"><img src="../shared-core/db/${esc(q.figAsset)}" alt="${esc(q.id)} 配图" loading="eager" /></div>`;
    }
    return "";
  }

  function renderStudentQuestion(q, num) {
    const metaParts = [];
    if (state.settings.showId) metaParts.push(q.id);
    if (state.settings.showSource && q.src) metaParts.push(q.src);
    const metaHtml = metaParts.length ? `<span class="q-meta">[${esc(metaParts.join(" · "))}]</span>` : "";

    let bodyHtml = `<span class="q-head">${num}.</span>${metaHtml}<span class="q-stem">${renderMath(q.stem)}</span>`;
    bodyHtml += renderFigureHtml(q);

    if (Array.isArray(q.opts) && q.opts.length) {
      const cls = isLongOpts(q.opts) ? "opts-grid opts-stack" : "opts-grid";
      bodyHtml += `<div class="${cls}">` +
        q.opts.map((opt, idx) => `<div class="opt-item"><b>${String.fromCharCode(65 + idx)}.</b> ${renderMath(opt)}</div>`).join("") +
        `</div>`;
    }
    if (Array.isArray(q.subs) && q.subs.length) {
      bodyHtml += `<ul class="subs-list">` +
        q.subs.map((s, idx) => {
          const txt = typeof s === "string" ? s : (s && s.text ? s.text : "");
          const hasNum = /^\s*[（(]\s*\d+\s*[）)]/.test(txt);
          return `<li>${hasNum ? "" : `(${idx + 1}) `}${renderMath(txt)}</li>`;
        }).join("") + `</ul>`;
    }
    if (q.type === "calculation" || q.type === "experiment") {
      const wsCls = state.settings.blankMode === "compact" ? "ws-compact" : state.settings.blankMode === "generous" ? "ws-generous" : "ws-normal";
      bodyHtml += `<div class="workspace-box ${wsCls}">作答区</div>`;
    }
    return `<article class="q-item">${bodyHtml}</article>`;
  }

  function renderPaper() {
    const qs = state.selectedIds.map((id) => state.qMap.get(id)).filter(Boolean);
    const preflightIssues = [];
    qs.forEach((q) => {
      const iss = checkQuestionPreflight(q);
      if (iss.length) preflightIssues.push(`${q.id}: ${iss.join("、")}`);
    });

    const pfBadge = $("preflightBadge");
    const pfBox = $("preflightDetail");
    if (!qs.length) {
      pfBadge.className = "status-pill status-warn";
      pfBadge.textContent = "等待选题";
      pfBox.classList.add("hidden");
    } else if (preflightIssues.length === 0) {
      pfBadge.className = "status-pill status-ok";
      pfBadge.textContent = `预检通过 · ${qs.length} 题 · 0 缺图`;
      pfBox.classList.add("hidden");
    } else {
      pfBadge.className = "status-pill status-warn";
      pfBadge.textContent = `发现 ${preflightIssues.length} 项提醒`;
      pfBox.textContent = `预检提醒：${preflightIssues.join("；")}`;
      pfBox.classList.remove("hidden");
    }

    if (!qs.length) {
      $("qrStatusText").textContent = "";
      $("printRoot").innerHTML = `<div class="sheet"><div class="empty-hint" style="padding:48px 16px">请从左侧点击「一键套卷模板」或筛选加入题目，即可实时生成双栏 A4 试卷与 PHYSQ1 二维码。</div></div>`;
      return;
    }

    const shareCode = encodeShareCode(state.settings.title, qs.map((q) => q.id));
    let qrSvg = "";
    if (state.settings.showQr && typeof window.PhysQR === "function") {
      qrSvg = window.PhysQR(shareCode);
    }
    const qrStatus = !state.settings.showQr
      ? ""
      : qrSvg
        ? "二维码与 Android App 完全互通"
        : `题量较大（${shareCode.length} 字符超出 QR v12 容量），仍可复制完整文字口令`;
    $("qrStatusText").textContent = qrStatus;

    const colCls = state.settings.columnMode === "1" ? "cols-1" : "cols-2";
    const numbered = qs.map((q, idx) => ({ q, num: idx + 1 }));
    const groupedHtml = [];
    for (const t of TYPE_ORDER) {
      const grp = numbered.filter((it) => it.q.type === t);
      if (!grp.length) continue;
      groupedHtml.push(`<div class="sec-heading">${TYPE_LABELS[t]}（共 ${grp.length} 题）</div>`);
      grp.forEach((it) => groupedHtml.push(renderStudentQuestion(it.q, it.num)));
    }
    const others = numbered.filter((it) => !TYPE_ORDER.includes(it.q.type));
    if (others.length) {
      groupedHtml.push(`<div class="sec-heading">其他题目（共 ${others.length} 题）</div>`);
      others.forEach((it) => groupedHtml.push(renderStudentQuestion(it.q, it.num)));
    }

    const parts = [];
    if (state.settings.printMode === "both" || state.settings.printMode === "student") {
      const qrBlock = (state.settings.showQr && qrSvg)
        ? `<div class="qr-box">${qrSvg}<div class="qr-caption">扫码/录入口令<br>在 App 内离线做题</div></div>`
        : "";
      parts.push(`<section class="sheet student-sheet">
        <div class="sheet-header">
          <div class="sheet-title-block">
            <div class="sheet-kicker">PHYSICS WORKBENCH · A4 离线打印卷</div>
            <h2 class="sheet-title">${esc(state.settings.title)}</h2>
            <p class="sheet-sub">${esc(state.settings.subtitle)} · 时长 ${Number(state.settings.minutes) || 40} 分钟 · 满分 ${Number(state.settings.score) || 100} 分 · 共 ${qs.length} 题</p>
            <div class="student-line">班级：______________　　姓名：______________　　学号：____________　　得分：________</div>
          </div>
          ${qrBlock}
        </div>
        ${state.settings.showQr ? `<div class="share-code-strip"><b>App 导入完整口令：</b>${esc(shareCode)}</div>` : ""}
        <div class="paper-cols ${colCls}">${groupedHtml.join("\n")}</div>
      </section>`);
    }

    if (state.settings.printMode === "both" || state.settings.printMode === "teacher") {
      const ansItems = numbered.map(({ q, num }) => {
        const ansHtml = renderMath(q.ans || "见解析");
        const expHtml = q.exp ? `<div class="ans-exp"><b>解析：</b>${renderMath(q.exp)}</div>` : "";
        return `<article class="ans-item">
          <div><b>${num}.</b> <span class="q-meta">[${esc(q.id)}]</span> <span class="ans-key">答案：${ansHtml}</span></div>
          ${expHtml}
        </article>`;
      }).join("\n");
      const quickItems = numbered.map(({ q, num }) => `<div><b>${num}.</b> [${esc(q.id)}] ${esc(plainSummary(q.ans || "见解析").slice(0, 26))}</div>`).join("");
      const cls = state.settings.printMode === "both" ? "sheet teacher-sheet" : "sheet";
      parts.push(`<section class="${cls}">
        <div class="sheet-header">
          <div class="sheet-title-block">
            <div class="sheet-kicker">TEACHER ANSWER &amp; RUBRIC · 仅供教师讲评核对</div>
            <h2 class="sheet-title">${esc(state.settings.title)} · 答案与解析</h2>
            <p class="sheet-sub">共 ${qs.length} 题 · 学生卷独立分页打印，无答案泄露</p>
          </div>
        </div>
        <div class="paper-cols ${colCls}">${ansItems}</div>
        <div class="quick-card">
          <h4>速查答案卡</h4>
          <div class="quick-grid">${quickItems}</div>
        </div>
      </section>`);
    }

    $("printRoot").innerHTML = parts.join("\n");
  }

  function renderAll() {
    renderPool();
    renderSelectedList();
    renderPaper();
  }

  // ---------- Events ----------
  function bindEvents() {
    const syncField = (id, key, isCheckbox = false) => {
      $(id).addEventListener(isCheckbox ? "change" : "input", () => {
        state.settings[key] = isCheckbox ? $(id).checked : $(id).value;
        saveDraft();
        renderPaper();
      });
    };
    syncField("paperTitle", "title");
    syncField("paperSubtitle", "subtitle");
    syncField("paperMinutes", "minutes");
    syncField("paperScore", "score");
    syncField("printMode", "printMode");
    syncField("columnMode", "columnMode");
    syncField("blankMode", "blankMode");
    syncField("optShowId", "showId", true);
    syncField("optShowQr", "showQr", true);
    syncField("optShowSource", "showSource", true);

    ["filterQuery", "filterBucket", "filterType", "filterBook", "filterHasFig"].forEach((id) => {
      const ev = id === "filterQuery" ? "input" : "change";
      $(id).addEventListener(ev, renderPool);
    });

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
    });

    $("poolList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-toggle]");
      if (!btn) return;
      const id = btn.dataset.toggle;
      const idx = state.selectedIds.indexOf(id);
      if (idx >= 0) state.selectedIds.splice(idx, 1);
      else state.selectedIds.push(id);
      saveDraft();
      renderAll();
    });

    $("selectedList").addEventListener("click", (e) => {
      const rm = e.target.closest("[data-remove]");
      if (rm) {
        state.selectedIds = state.selectedIds.filter((x) => x !== rm.dataset.remove);
        saveDraft();
        renderAll();
        return;
      }
      const mv = e.target.closest("[data-move]");
      if (mv) {
        const [iStr, dStr] = mv.dataset.move.split(":");
        const i = Number(iStr);
        const j = i + Number(dStr);
        if (j >= 0 && j < state.selectedIds.length) {
          const tmp = state.selectedIds[i];
          state.selectedIds[i] = state.selectedIds[j];
          state.selectedIds[j] = tmp;
          saveDraft();
          renderAll();
        }
      }
    });

    $("btnClearPaper").addEventListener("click", () => {
      state.selectedIds = [];
      saveDraft();
      renderAll();
    });

    $("btnCopyCode").addEventListener("click", async () => {
      if (!state.selectedIds.length) { showToast("请先选题再复制口令"); return; }
      const code = encodeShareCode(state.settings.title, state.selectedIds);
      try {
        await navigator.clipboard.writeText(code);
        showToast("已复制完整 PHYSQ1 口令（可在 Android App 直接导入）");
      } catch {
        $("importInput").value = code;
        $("importModal").classList.remove("hidden");
        $("importError").textContent = "剪贴板受限，请直接全选复制下方口令。";
        $("importError").classList.remove("hidden");
      }
    });

    $("btnPrintPdf").addEventListener("click", () => {
      if (!state.selectedIds.length) { showToast("请先选择至少 1 道题"); return; }
      const origTitle = document.title;
      document.title = state.settings.title || origTitle;
      window.print();
      setTimeout(() => { document.title = origTitle; }, 400);
    });

    // Import Modal
    $("btnOpenImport").addEventListener("click", () => {
      $("importError").classList.add("hidden");
      $("importModal").classList.remove("hidden");
      $("importInput").focus();
    });
    $("btnCloseImport").addEventListener("click", () => $("importModal").classList.add("hidden"));
    $("btnConfirmImport").addEventListener("click", () => {
      const res = decodeShareCode($("importInput").value);
      if (!res) {
        $("importError").textContent = "口令格式无效，请粘贴完整的 PHYSQ1:... 字符串。";
        $("importError").classList.remove("hidden");
        return;
      }
      if (!res.crcValid) {
        $("importError").textContent = "CRC-32 校验未通过，口令可能被截断或修改。";
        $("importError").classList.remove("hidden");
        return;
      }
      const valid = res.qids.filter((id) => state.qMap.has(id) && !QUARANTINED.has(id));
      const skipped = res.qids.length - valid.length;
      if (!valid.length) {
        $("importError").textContent = "未匹配到可用题号（可能属于旧版或隔离题）。";
        $("importError").classList.remove("hidden");
        return;
      }
      state.settings.title = res.title;
      state.selectedIds = valid;
      syncSettingsToUi();
      saveDraft();
      renderAll();
      $("importModal").classList.add("hidden");
      showToast(`已导入 ${valid.length} 题${skipped > 0 ? `（跳过 ${skipped} 道无效/隔离题）` : ""}`);
    });

    // File fallback for file:// CORS
    $("fileFallbackInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const qs = JSON.parse(String(reader.result));
          initData(qs, []);
          $("loadBanner").classList.add("hidden");
        } catch {
          showToast("JSON 解析失败，请选择 shared-core/db/questions.json");
        }
      };
      reader.readAsText(file, "utf-8");
    });
  }

  function initData(questions, books) {
    state.questions = Array.isArray(questions) ? questions : [];
    state.qMap = new Map(state.questions.map((q) => [q.id, q]));
    state.books = Array.isArray(books) ? books : [];

    const bookSel = $("filterBook");
    bookSel.innerHTML = `<option value="all">全部册别</option>` +
      state.books.map((b) => `<option value="${esc(b.id)}">${esc(b.short || b.title || b.id)}</option>`).join("");

    loadDraft();
    syncSettingsToUi();
    if (!state.selectedIds.length) {
      applyPreset("gd14");
    } else {
      renderAll();
    }
  }

  async function boot() {
    bindEvents();
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
    try {
      const [qRes, bRes] = await Promise.all([
        fetch("../shared-core/db/questions.json"),
        fetch("../shared-core/db/books.json")
      ]);
      if (!qRes.ok) throw new Error(`HTTP ${qRes.status}`);
      const [qs, bs] = await Promise.all([qRes.json(), bRes.ok ? bRes.json() : Promise.resolve([])]);
      initData(qs, bs);
    } catch {
      $("loadMsg").textContent = "本地直接打开受浏览器跨域限制，请使用在线版（自动缓存离线可用）或手动选择 questions.json。";
      $("fileFallbackLabel").classList.remove("hidden");
      $("loadBanner").classList.remove("hidden");
    }
  }

  boot();
})();
