"use strict";
/**
 * Textbook-grade Question Bank SVG Diagram & Data Accuracy Upgrader (v7.0.3).
 *
 * Fixes:
 *  1. Replaces 13 truncated / illegible / missing-component / crooked raster scans
 *     (R012, R013, R014, R015, R016, R017, R025, R102, R106, R107, R114, R139, R141)
 *     with crisp, textbook-accurate vector `figSvg` diagrams (light & dark theme compatible).
 *  2. Overhauls all defective inline `figSvg` diagrams across Real (R003, R007, R108, R109,
 *     R124, R140), Simulation (S001..S046), and Elite Mock (M0825, M0892) items:
 *     - Eliminates reversed `marker-start` arrowheads (API 24 WebView safe dedicated markers)
 *     - Eliminates raw underscore subscripts (v_A, v_B, R_g, I_g)
 *     - Fixes upside-down total internal reflection media (S035), backwards projectile slope (S017),
 *       straight-line horizontal throw (S002), radially-inward circular velocity (S029),
 *       false answer-spoiling rebound caption (S037) & Coulomb equilibrium spoiler (S023),
 *       missing outward B-field dots (S031), upside-down magnet labels (S030), non-uniform v-t axis (S011),
 *       8N < 6N vector inversion (S016), open switch on "closed switch" problem (S025),
 *       missing switch/battery/lamp symbols (S005, S026, S038, S043), floating blocks & pulley secants
 *       (S001, S010, S015, S019, S022), missing wave x-scale (S034), 90-degree bent paper tape (S041),
 *       sealed piston box (S046), bleeding equipotential circles & non-radial force (M0825), etc.
 *  3. Adds missing graph `figSvg` diagrams for M0352 (x-t graph) & M0502 (y-t & wave graph)
 *     so A4 PDF preflight has ZERO missing-figure warnings across all playable questions.
 *  4. Fixes verified question-data defects uncovered during audit:
 *     - R101: completes missing sub-answer (4) `U/(I₂−I₁)` alongside (3) `无`
 *     - R102: supplies standard 1-yuan coin mass `（m₀ = 6.0 g）` required to compute `127 g`
 *     - R106: fixes inverted `(1-λ)/(1+λ)` in (1) and provides exact closed-form N-bounce impulse in (2)
 *     - R004: removes stray trailing `t` typo in Faraday's law explanation
 *  5. Enforces globally unique `q_<ID>_*` SVG `<marker>` IDs disjoint from `books.json`.
 */
const fs = require("fs");
const path = require("path");

const Q_PATH = path.resolve(__dirname, "..", "db", "questions.json");

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const COLORS = {
  pri: "var(--primary)",
  ok: "var(--ok)",
  err: "var(--err)",
  wrn: "var(--warn)",
  acc: "var(--accent)",
  mut: "var(--muted)",
  fg: "var(--fg)",
};

const fmt = (n) => Number(n).toFixed(1).replace(/\.0$/, "");

function markerDefs(uid, endCols = [], startCols = []) {
  const out = [];
  for (const c of new Set(endCols)) {
    const col = COLORS[c] || c;
    out.push(
      `<marker id="m_${uid}_${c}" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="6.5" refY="4" orient="auto"><path d="M0.5 1 L7 4 L0.5 7 z" fill="${col}"/></marker>`
    );
  }
  for (const c of new Set(startCols)) {
    const col = COLORS[c] || c;
    out.push(
      `<marker id="ms_${uid}_${c}" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="1.5" refY="4" orient="auto"><path d="M7.5 1 L1 4 L7.5 7 z" fill="${col}"/></marker>`
    );
  }
  return out.length ? `<defs>${out.join("")}</defs>` : "";
}

function wrap(qid, h, aria, body, endCols = [], startCols = [], w = 360) {
  const uid = `q_${qid}`;
  return (
    `<svg class="kpfig" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(aria)}">` +
    body +
    markerDefs(uid, endCols, startCols) +
    `</svg>`
  );
}

function arrow(qid, x1, y1, x2, y2, colKey, sw = 2, dash = "") {
  const dAttr = dash ? ` stroke-dasharray="${dash}"` : "";
  return `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${COLORS[colKey]}" stroke-width="${sw}"${dAttr} marker-end="url(#m_q_${qid}_${colKey})"/>`;
}

function dimLine(qid, x1, y1, x2, y2, colKey = "mut", sw = 1.4) {
  return `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${COLORS[colKey]}" stroke-width="${sw}" marker-start="url(#ms_q_${qid}_${colKey})" marker-end="url(#m_q_${qid}_${colKey})"/>`;
}

function ground(x1, y, x2, step = 12) {
  let s = `<line x1="${fmt(x1)}" y1="${fmt(y)}" x2="${fmt(x2)}" y2="${fmt(y)}" stroke="var(--fg)" stroke-width="1.5"/>`;
  for (let x = x1 + 6; x <= x2 - 4; x += step) {
    s += `<line x1="${fmt(x)}" y1="${fmt(y)}" x2="${fmt(x - 5)}" y2="${fmt(y + 6)}" stroke="var(--muted)" stroke-width="1"/>`;
  }
  return s;
}

function wallLeft(x, y1, y2, step = 11) {
  let s = `<line x1="${fmt(x)}" y1="${fmt(y1)}" x2="${fmt(x)}" y2="${fmt(y2)}" stroke="var(--fg)" stroke-width="1.8"/>`;
  for (let y = y1 + 5; y <= y2 - 3; y += step) {
    s += `<line x1="${fmt(x)}" y1="${fmt(y)}" x2="${fmt(x - 6)}" y2="${fmt(y + 5)}" stroke="var(--muted)" stroke-width="1"/>`;
  }
  return s;
}

function springPath(x1, y, x2, coils = 6, amp = 7) {
  const lead = 8;
  const span = x2 - x1 - lead * 2;
  if (span <= 8) return `<line x1="${fmt(x1)}" y1="${fmt(y)}" x2="${fmt(x2)}" y2="${fmt(y)}" stroke="var(--primary)" stroke-width="1.8"/>`;
  let d = `M${fmt(x1)} ${fmt(y)} L${fmt(x1 + lead)} ${fmt(y)}`;
  const step = span / (coils * 2);
  for (let i = 0; i < coils * 2; i++) {
    const px = x1 + lead + step * (i + 0.5);
    const py = y + (i % 2 === 0 ? -amp : amp);
    d += ` L${fmt(px)} ${fmt(py)}`;
  }
  d += ` L${fmt(x2 - lead)} ${fmt(y)} L${fmt(x2)} ${fmt(y)}`;
  return `<path d="${d}" fill="none" stroke="var(--primary)" stroke-width="1.8" stroke-linejoin="round"/>`;
}

// DC battery centered at (x, y) on a vertical wire (long thin + on top, short thick - on bottom)
function batteryV(x, y, label = "E") {
  return (
    `<rect x="${x - 14}" y="${y - 6}" width="28" height="12" fill="var(--card)" stroke="none"/>` +
    `<line x1="${x - 11}" y1="${y - 5}" x2="${x + 11}" y2="${y - 5}" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<line x1="${x - 6}" y1="${y + 5}" x2="${x + 6}" y2="${y + 5}" stroke="var(--fg)" stroke-width="3.2"/>` +
    (label ? `<text x="${x - 16}" y="${y + 4}" text-anchor="end" class="lbl">${esc(label)}</text>` : "")
  );
}

// DC battery centered at (x, y) on a horizontal wire (long thin + on left, short thick - on right)
function batteryH(x, y, label = "E") {
  return (
    `<rect x="${x - 6}" y="${y - 14}" width="12" height="28" fill="var(--card)" stroke="none"/>` +
    `<line x1="${x - 5}" y1="${y - 11}" x2="${x - 5}" y2="${y + 11}" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<line x1="${x + 5}" y1="${y - 6}" x2="${x + 5}" y2="${y + 6}" stroke="var(--fg)" stroke-width="3.2"/>` +
    (label ? `<text x="${x}" y="${y + 24}" text-anchor="middle" class="lbl">${esc(label)}</text>` : "")
  );
}

function lampCircle(cx, cy, r, label) {
  const d = fmt(r * 0.7);
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--card)" stroke="var(--warn)" stroke-width="1.8"/>` +
    `<line x1="${fmt(cx - r * 0.68)}" y1="${fmt(cy - r * 0.68)}" x2="${fmt(cx + r * 0.68)}" y2="${fmt(cy + r * 0.68)}" stroke="var(--warn)" stroke-width="1.4"/>` +
    `<line x1="${fmt(cx - r * 0.68)}" y1="${fmt(cy + r * 0.68)}" x2="${fmt(cx + r * 0.68)}" y2="${fmt(cy - r * 0.68)}" stroke="var(--warn)" stroke-width="1.4"/>` +
    (label ? `<text x="${cx}" y="${cy - r - 5}" text-anchor="middle" class="lbl">${label}</text>` : "")
  );
}

function meterCircle(cx, cy, r, sym, col = "var(--primary)") {
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--card)" stroke="${col}" stroke-width="1.8"/>` +
    `<text x="${cx}" y="${cy + 4}" text-anchor="middle" class="lbl" fill="${col}">${esc(sym)}</text>`
  );
}

// =========================================================================
// 1. REAL EXAM VECTOR DIAGRAMS (19 items)
// =========================================================================
const SVGS = {};

// R003 [2022·广东] 滑雪道 M->N->P 飞出抛物线至斜坡 Q + A/B/C/D 四幅 v-t / a-t 图
SVGS.R003 = (() => {
  const top =
    `<line x1="48" y1="20" x2="118" y2="62" stroke="var(--fg)" stroke-width="2"/>` +
    `<line x1="118" y1="62" x2="166" y2="62" stroke="var(--fg)" stroke-width="2"/>` +
    `<line x1="166" y1="62" x2="296" y2="132" stroke="var(--fg)" stroke-width="2"/>` +
    // Hatching along MN, NP, PQ
    `<line x1="64" y1="30" x2="59" y2="36" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="88" y1="44" x2="83" y2="50" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="110" y1="57" x2="105" y2="63" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="134" y1="62" x2="129" y2="68" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="154" y1="62" x2="149" y2="68" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="190" y1="75" x2="185" y2="81" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="222" y1="92" x2="217" y2="98" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="254" y1="109" x2="249" y2="115" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="284" y1="125" x2="279" y2="131" stroke="var(--muted)" stroke-width="1"/>` +
    // Airborne parabolic trajectory from P(166,62) landing at Q(276,121)
    `<path d="M166 62 Q232 62 276 121" fill="none" stroke="var(--primary)" stroke-width="1.8" stroke-dasharray="5 3"/>` +
    `<circle cx="54" cy="23.5" r="3.5" fill="var(--primary)"/>` +
    `<circle cx="276" cy="121" r="2.8" fill="var(--err)"/>` +
    `<text x="60" y="19" class="lbl">M</text>` +
    `<text x="112" y="77" class="lbl">N</text>` +
    `<text x="163" y="77" class="lbl">P</text>` +
    `<text x="282" y="119" class="lbl">Q</text>`;

  function axes(ox, oy, yLbl, letter) {
    return (
      `<text x="${ox - 24}" y="${oy - 36}" class="lbl">${letter}.</text>` +
      arrow("R003", ox, oy, ox, oy - 76, "fg", 1.3) +
      arrow("R003", ox, oy, ox + 114, oy, "fg", 1.3) +
      `<text x="${ox - 11}" y="${oy - 70}" class="lbl">${yLbl}</text>` +
      `<text x="${ox + 108}" y="${oy + 13}" class="lbl">t</text>` +
      `<text x="${ox - 10}" y="${oy + 12}" class="kl" fill="var(--muted)">O</text>`
    );
  }

  // A: v-t straight rise -> flat -> straight rise (steeper)
  const gA =
    axes(54, 236, "v", "A") +
    `<polyline points="54,236 86,204 114,204 150,174" fill="none" stroke="var(--primary)" stroke-width="2"/>` +
    `<line x1="86" y1="204" x2="86" y2="236" stroke="var(--muted)" stroke-dasharray="3 2"/>` +
    `<line x1="114" y1="204" x2="114" y2="236" stroke="var(--muted)" stroke-dasharray="3 2"/>` +
    `<line x1="150" y1="174" x2="150" y2="236" stroke="var(--muted)" stroke-dasharray="3 2"/>`;

  // B: v-t straight rise -> flat -> curved rise (concave up hyperbola, matching 2022 GD option B / or concave down)
  const gB =
    axes(226, 236, "v", "B") +
    `<path d="M226 236 L258 200 L284 200 Q306 202 324 236" fill="none" stroke="var(--primary)" stroke-width="2"/>` +
    `<line x1="258" y1="200" x2="258" y2="236" stroke="var(--muted)" stroke-dasharray="3 2"/>` +
    `<line x1="284" y1="200" x2="284" y2="236" stroke="var(--muted)" stroke-dasharray="3 2"/>`;

  // C (Correct): a-t step a1 -> 0 -> g (> a1)
  const gC =
    axes(54, 344, "a", "C") +
    `<line x1="54" y1="312" x2="86" y2="312" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="86" y1="344" x2="114" y2="344" stroke="var(--primary)" stroke-width="2.6"/>` +
    `<line x1="114" y1="286" x2="150" y2="286" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="86" y1="312" x2="86" y2="344" stroke="var(--muted)" stroke-dasharray="3 2"/>` +
    `<line x1="114" y1="286" x2="114" y2="344" stroke="var(--muted)" stroke-dasharray="3 2"/>` +
    `<line x1="150" y1="286" x2="150" y2="344" stroke="var(--muted)" stroke-dasharray="3 2"/>`;

  // D: a-t step a1 -> non-zero a2 -> g
  const gD =
    axes(226, 344, "a", "D") +
    `<line x1="226" y1="308" x2="258" y2="308" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="258" y1="324" x2="286" y2="324" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="286" y1="286" x2="322" y2="286" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="258" y1="308" x2="258" y2="344" stroke="var(--muted)" stroke-dasharray="3 2"/>` +
    `<line x1="286" y1="286" x2="286" y2="344" stroke="var(--muted)" stroke-dasharray="3 2"/>` +
    `<line x1="322" y1="286" x2="322" y2="344" stroke="var(--muted)" stroke-dasharray="3 2"/>`;

  return wrap("R003", 365, "滑雪道运动示意图与四个选项图像", top + gA + gB + gC + gD, ["fg"]);
})();

// R007 [2022·广东] 立方体对角平面 MNPQ 正反匀强磁场 + 四个坐标平面轨迹投影
SVGS.R007 = (() => {
  // Cube: Front-left-bottom O(110, 138), x->right (196,138), y->up-right (148,104), z->up (110,52)
  // Front face (y=0): O(110,138), P(196,138), TopFrontRight(196,52), M_topFrontLeft(110,52)
  // Back face (y=L): BackLeftBot(148,104), BackRightBot(234,104), N(234,18), BackLeftTop(148,18)
  // Diagonal plane MNPQ splits cube from front-left edge M(110,52)-O(110,138)?
  // Wait: in R007.jpg: O is front-bottom-left (110,138), P is front-bottom-right (196,138),
  // Q is back-bottom-left? Look at R007.jpg: M is top-front-left(110,52), O is bottom-front-left(110,138),
  // N is top-back-right(234,18), Q is bottom-back-right(234,104)! Plane M-N-Q-O (or MNPQ) is the diagonal vertical plane!
  const cube =
    // Shaded diagonal plane M(110,52) - N(234,18) - Q(234,104) - O(110,138)
    `<polygon points="110,52 234,18 234,104 110,138" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    // Hidden back edges
    `<line x1="110" y1="138" x2="148" y2="104" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    `<line x1="148" y1="104" x2="234" y2="104" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    `<line x1="148" y1="104" x2="148" y2="18" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    // Visible outer cube edges
    `<polygon points="110,52 196,52 196,138 110,138" fill="none" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="110" y1="52" x2="148" y2="18" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="196" y1="52" x2="234" y2="18" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="234" y1="18" x2="234" y2="104" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="148" y1="18" x2="234" y2="18" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="196" y1="138" x2="234" y2="104" stroke="var(--fg)" stroke-width="1.5"/>` +
    // Coordinate axes from O(110,138)
    arrow("R007", 110, 138, 250, 138, "fg", 1.5) +
    arrow("R007", 110, 138, 110, 22, "fg", 1.5) +
    arrow("R007", 148, 104, 166, 88, "fg", 1.4) +
    `<text x="254" y="142" class="lbl">x</text>` +
    `<text x="97" y="24" class="lbl">z</text>` +
    `<text x="169" y="86" class="lbl">y</text>` +
    `<text x="96" y="148" class="lbl">O</text>` +
    `<text x="114" y="47" class="lbl">M</text>` +
    `<text x="238" y="20" class="lbl">N</text>` +
    `<text x="196" y="151" class="lbl">P</text>` +
    `<text x="238" y="108" class="lbl">Q</text>` +
    // Two opposite B arrows parallel to z in the two regions (cleanly separated!)
    arrow("R007", 142, 66, 142, 38, "pri", 1.8) +
    `<text x="128" y="46" class="kl" fill="var(--primary)">B</text>` +
    arrow("R007", 206, 66, 206, 96, "acc", 1.8) +
    `<text x="211" y="92" class="kl" fill="var(--accent)">B</text>` +
    // Proton incident from left perpendicular to Oyz face
    `<circle cx="72" cy="96" r="3.2" fill="var(--ok)"/>` +
    arrow("R007", 75, 96, 122, 96, "ok", 2) +
    `<text x="42" y="100" class="kl" fill="var(--ok)">质子 v</text>`;

  function pAxes(ox, oy, yLbl, letter) {
    return (
      `<text x="${ox - 24}" y="${oy - 34}" class="lbl">${letter}.</text>` +
      arrow("R007", ox, oy, ox, oy - 68, "fg", 1.3) +
      arrow("R007", ox, oy, ox + 110, oy, "fg", 1.3) +
      `<text x="${ox + 5}" y="${oy - 60}" class="lbl">${yLbl}</text>` +
      `<text x="${ox + 104}" y="${oy + 13}" class="lbl">x</text>` +
      `<text x="${ox - 11}" y="${oy + 12}" class="kl" fill="var(--muted)">O</text>`
    );
  }

  // A (Correct): xOy S-inflection curve starting tangent to +x, bending +y, then bending back to exit tangent to +x
  const pA = pAxes(56, 246, "y", "A") + `<path d="M56 246 C86 246 92 224 104 214 C116 204 126 188 154 188" fill="none" stroke="var(--primary)" stroke-width="2.2"/>`;
  // B: xOy arch curve returning back down to x-axis
  const pB = pAxes(226, 246, "y", "B") + `<path d="M226 246 C250 246 258 196 276 196 C294 196 302 246 326 246" fill="none" stroke="var(--primary)" stroke-width="2.2"/>`;
  // C: xOz straight incline then horizontal
  const pC = pAxes(56, 348, "z", "C") + `<polyline points="56,314 104,294 152,294" fill="none" stroke="var(--primary)" stroke-width="2.2"/>`;
  // D: xOz V-deflection
  const pD = pAxes(226, 348, "z", "D") + `<polyline points="226,300 274,334 322,308" fill="none" stroke="var(--primary)" stroke-width="2.2"/>`;

  return wrap("R007", 368, "立方体对角平面磁场与四幅轨迹投影图", cube + pA + pB + pC + pD, ["fg", "pri", "acc", "ok"]);
})();

// R012 [2022·湖南] 长方体四条对称长边 a, b, c, d 带正电绝缘棒与几何中心 O
SVGS.R012 = (() => {
  // Square cross-section prism:
  // Back-top: a (96,38)->(274,38); Front-top: b (62,74)->(240,74)
  // Front-bottom: c (62,138)->(240,138); Back-bottom: d (96,102)->(274,102)
  // Center O is midpoint of all 4: x = (62+274)/2 = 168, y = (38+138)/2 = 88
  const body =
    // Dashed rear/diagonal helper lines
    `<line x1="96" y1="102" x2="96" y2="38" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="62" y1="138" x2="96" y2="102" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    // Cross-section diagonals at center plane x=168 showing symmetry around O(168,88)
    `<line x1="185" y1="38" x2="151" y2="138" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="151" y1="74" x2="185" y2="102" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    // Side square faces
    `<polygon points="62,74 96,38 96,102 62,138" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `<polygon points="240,74 274,38 274,102 240,138" fill="none" stroke="var(--fg)" stroke-width="1.3"/>` +
    `<line x1="62" y1="74" x2="62" y2="138" stroke="var(--fg)" stroke-width="1.3"/>` +
    // 4 charged insulating rods a, b, c, d
    `<line x1="96" y1="38" x2="274" y2="38" stroke="var(--err)" stroke-width="3.6" stroke-linecap="round"/>` +
    `<line x1="62" y1="74" x2="240" y2="74" stroke="var(--primary)" stroke-width="3.6" stroke-linecap="round"/>` +
    `<line x1="62" y1="138" x2="240" y2="138" stroke="var(--primary)" stroke-width="3.6" stroke-linecap="round"/>` +
    `<line x1="96" y1="102" x2="274" y2="102" stroke="var(--primary)" stroke-width="3.2" stroke-linecap="round" opacity="0.85"/>` +
    // Center point O
    `<circle cx="168" cy="88" r="3.8" fill="var(--fg)"/>` +
    `<text x="176" y="89" class="lbl">O</text>` +
    `<text x="185" y="29" text-anchor="middle" class="lbl" fill="var(--err)">a (+)</text>` +
    `<text x="142" y="68" text-anchor="middle" class="lbl" fill="var(--primary)">b (+)</text>` +
    `<text x="150" y="154" text-anchor="middle" class="lbl" fill="var(--primary)">c (+)</text>` +
    `<text x="204" y="97" text-anchor="middle" class="lbl" fill="var(--primary)">d (+)</text>` +
    `<text x="20" y="174" class="kl" fill="var(--muted)">四根全同均匀带正电长棒对称置于长方体四条长边，O 为几何中心</text>`;
  return wrap("R012", 184, "长方体四条长边带正电长棒对称分布示意图", body);
})();

// R013 [2022·湖南] 双联图：图(a) 悬线直导线 MN 于轴 OO' 下 + 图(b) 径向指向 OO' 的磁场截面图
SVGS.R013 = (() => {
  // Panel (a): x=14..198
  const pa =
    // Top axis OO'
    `<line x1="36" y1="36" x2="152" y2="20" stroke="var(--fg)" stroke-width="2.6" stroke-linecap="round"/>` +
    `<text x="24" y="39" class="lbl">O</text><text x="156" y="23" class="lbl">O′</text>` +
    // Vertical dashed reference lines
    `<line x1="54" y1="34" x2="54" y2="122" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="136" y1="22" x2="136" y2="108" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    // Left dashed symmetrical swing position
    `<line x1="54" y1="34" x2="30" y2="114" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<line x1="30" y1="114" x2="112" y2="100" stroke="var(--muted)" stroke-width="2" stroke-dasharray="4 3"/>` +
    // Right equilibrium strings & rod MN
    `<line x1="54" y1="34" x2="84" y2="118" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="136" y1="22" x2="166" y2="104" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="80" y1="120" x2="172" y2="102" stroke="var(--primary)" stroke-width="3.6" stroke-linecap="round"/>` +
    `<text x="76" y="135" class="lbl">M</text><text x="174" y="108" class="lbl">N</text>` +
    `<text x="130" y="126" class="kl" fill="var(--primary)">I</text>` +
    // Radial B arrows pointing up toward OO'
    arrow("R013", 40, 92, 50, 56, "acc", 1.5) +
    arrow("R013", 104, 96, 97, 60, "acc", 1.5) +
    `<text x="103" y="84" class="kl" fill="var(--accent)">B</text>` +
    `<text x="24" y="132" class="kl" fill="var(--muted)">左</text><text x="58" y="136" class="kl" fill="var(--muted)">右</text>` +
    `<text x="98" y="166" text-anchor="middle" class="lbl">图 (a)</text>`;

  // Panel (b): cross section centered at pivot O(O') = (276, 32)
  const pb =
    `<circle cx="276" cy="32" r="3" fill="var(--fg)"/>` +
    `<text x="276" y="21" text-anchor="middle" class="lbl">O(O′)</text>` +
    // Vertical dashed reference
    `<line x1="276" y1="32" x2="276" y2="132" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    // Left dashed string
    `<line x1="276" y1="32" x2="238" y2="120" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    `<circle cx="238" cy="120" r="4" fill="none" stroke="var(--muted)" stroke-width="1.2"/>` +
    // Right active string at angle theta
    `<line x1="276" y1="32" x2="314" y2="120" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Angle arc theta
    `<path d="M276 64 A32 32 0 0 0 288.6 61.4" fill="none" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<text x="282" y="76" class="lbl">θ</text>` +
    // Radial B arrows pointing directly toward O(O')
    arrow("R013", 252, 88, 267, 53, "acc", 1.6) +
    arrow("R013", 302, 92, 287, 57, "acc", 1.6) +
    `<text x="256" y="96" class="kl" fill="var(--accent)">B</text>` +
    `<circle cx="314" cy="120" r="4.5" fill="var(--primary)"/>` +
    `<text x="322" y="124" class="lbl">M(N)</text>` +
    `<text x="230" y="138" class="kl" fill="var(--muted)">左</text><text x="306" y="138" class="kl" fill="var(--muted)">右</text>` +
    `<text x="276" y="166" text-anchor="middle" class="lbl">图 (b)</text>`;

  return wrap("R013", 178, "悬线通电直导线在径向磁场中的立体图与截面图", pa + pb, ["acc"]);
})();

// R014 [2022·湖南] 中子以速度 v0 分别弹性正碰静止氢核(v_H)与静止氮核(v_N)
SVGS.R014 = (() => {
  const body =
    // Top channel: Neutron -> Hydrogen nucleus
    `<line x1="26" y1="58" x2="334" y2="58" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    `<circle cx="58" cy="58" r="6.5" fill="var(--primary)"/>` +
    `<text x="58" y="44" text-anchor="middle" class="kl" fill="var(--primary)">中子</text>` +
    arrow("R014", 68, 58, 112, 58, "pri", 2) +
    `<text x="90" y="50" text-anchor="middle" class="lbl">v₀</text>` +
    `<circle cx="196" cy="58" r="8" fill="var(--ok)" fill-opacity="0.22" stroke="var(--ok)" stroke-width="2"/>` +
    `<text x="196" y="62" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--ok)">H</text>` +
    `<text x="196" y="80" text-anchor="middle" class="kl" fill="var(--fg)">静止氢核 (m)</text>` +
    arrow("R014", 210, 58, 272, 58, "ok", 2) +
    `<text x="246" y="49" text-anchor="middle" class="lbl" fill="var(--ok)">碰后 v<tspan dy="3" font-size="9">H</tspan></text>` +
    // Bottom channel: Neutron -> Nitrogen nucleus (14m)
    `<line x1="26" y1="132" x2="334" y2="132" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    `<circle cx="58" cy="132" r="6.5" fill="var(--primary)"/>` +
    `<text x="58" y="118" text-anchor="middle" class="kl" fill="var(--primary)">中子</text>` +
    arrow("R014", 68, 132, 112, 132, "pri", 2) +
    `<text x="90" y="124" text-anchor="middle" class="lbl">v₀</text>` +
    `<circle cx="196" cy="132" r="14" fill="var(--warn)" fill-opacity="0.22" stroke="var(--warn)" stroke-width="2"/>` +
    `<text x="196" y="136" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--warn)">¹⁴N</text>` +
    `<text x="196" y="162" text-anchor="middle" class="kl" fill="var(--fg)">静止氮核 (14m)</text>` +
    arrow("R014", 214, 132, 254, 132, "wrn", 2) +
    `<text x="248" y="122" text-anchor="middle" class="lbl" fill="var(--warn)">碰后 v<tspan dy="3" font-size="9">N</tspan></text>`;
  return wrap("R014", 176, "中子分别弹性正碰静止氢核与静止氮核示意图", body, ["pri", "ok", "wrn"]);
})();

// R015 [2022·湖南] 理想变压器原副线圈总匝数相同 + 滑动变阻器 R2(P2) 并联 V + 串联电流表 A + 副边滑动触头 P1 接 R1
SVGS.R015 = (() => {
  // Primary coil x=196, y=42..152; core x=206,212; Secondary coil x=222, y=42..152
  const coilL = `<path d="M196 42 Q184 48 196 55 Q184 62 196 69 Q184 76 196 83 Q184 90 196 97 Q184 104 196 111 Q184 118 196 125 Q184 132 196 139 Q184 146 196 152" fill="none" stroke="var(--fg)" stroke-width="1.8"/>`;
  const coilR = `<path d="M222 42 Q234 48 222 55 Q234 62 222 69 Q234 76 222 83 Q234 90 222 97 Q234 104 222 111 Q234 118 222 125 Q234 132 222 139 Q234 146 222 152" fill="none" stroke="var(--fg)" stroke-width="1.8"/>`;
  const core =
    `<line x1="206" y1="40" x2="206" y2="154" stroke="var(--muted)" stroke-width="1.6"/>` +
    `<line x1="212" y1="40" x2="212" y2="154" stroke="var(--muted)" stroke-width="1.6"/>`;

  const body =
    // Left AC input terminals (x=42, y=104 and y=136) + Ammeter A on left vertical branch
    `<circle cx="42" cy="112" r="3" fill="var(--card)" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<circle cx="42" cy="136" r="3" fill="var(--card)" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<text x="27" y="128" class="lbl">~</text>` +
    `<line x1="42" y1="112" x2="42" y2="86" stroke="var(--fg)" stroke-width="1.6"/>` +
    meterCircle(42, 72, 13, "A", "var(--ok)") +
    `<line x1="42" y1="59" x2="42" y2="42" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Top branch with rheostat R2 (x=88..148, y=35..49), left wire connects to left end of R2, right end goes to slider P2 (initially at right end x=144) -> primary top!
    `<line x1="42" y1="42" x2="88" y2="42" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="88" y="35" width="60" height="14" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="118" y="61" text-anchor="middle" class="lbl" fill="var(--primary)">R₂</text>` +
    // Wiper P2 on top of R2 (at right side, connected to node x=162 -> primary top x=196)
    `<line x1="138" y1="20" x2="162" y2="20" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="162" y1="20" x2="162" y2="42" stroke="var(--fg)" stroke-width="1.5"/>` +
    arrow("R015", 138, 20, 138, 34, "err", 1.7) +
    `<text x="126" y="17" class="lbl" fill="var(--err)">P₂</text>` +
    `<line x1="162" y1="42" x2="196" y2="42" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Voltmeter V in parallel across active R2 (from x=72 to x=162 at y=84)
    `<line x1="72" y1="42" x2="72" y2="84" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="162" y1="42" x2="162" y2="84" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="72" y1="84" x2="104" y2="84" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="130" y1="84" x2="162" y2="84" stroke="var(--fg)" stroke-width="1.4"/>` +
    meterCircle(117, 84, 13, "V", "var(--primary)") +
    `<circle cx="72" cy="42" r="2.3" fill="var(--fg)"/><circle cx="162" cy="42" r="2.3" fill="var(--fg)"/>` +
    // Bottom primary return wire
    `<line x1="42" y1="136" x2="42" y2="152" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="42" y1="152" x2="196" y2="152" stroke="var(--fg)" stroke-width="1.6"/>` +
    coilL + core + coilR +
    // Secondary tap P1 at midpoint (y=97) -> R1 (x=296, y=106..142) -> bottom of secondary (y=152)
    arrow("R015", 258, 97, 232, 97, "err", 1.8) +
    `<text x="252" y="89" class="lbl" fill="var(--err)">P₁</text>` +
    `<line x1="258" y1="97" x2="302" y2="97" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="302" y1="97" x2="302" y2="108" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="294" y="108" width="16" height="34" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="318" y="129" class="lbl" fill="var(--primary)">R₁</text>` +
    `<line x1="302" y1="142" x2="302" y2="152" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="222" y1="152" x2="302" y2="152" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="24" y="176" class="kl" fill="var(--muted)">原、副线圈总匝数相等；P₁ 初始在副线圈正中间，P₂ 初始在最右端</text>`;
  return wrap("R015", 186, "理想变压器含副边抽头P1与原边变阻器R2动态电路图", body, ["err"]);
})();

// R016 [2022·湖南] 神舟十三号返回舱开伞减速 v-t 图像 (0 ~ t1 ~ t2 ~ t3)
SVGS.R016 = (() => {
  const body =
    arrow("R016", 52, 146, 52, 18, "fg", 1.5) +
    arrow("R016", 52, 146, 338, 146, "fg", 1.5) +
    `<text x="36" y="24" class="lbl">v</text>` +
    `<text x="334" y="162" class="lbl">t</text>` +
    `<text x="39" y="160" class="lbl">O</text>` +
    // 0..t1(136): steep concave-up deceleration from (52,28) to (136,86)
    // t1..t2(236): second concave-up deceleration from (136,86) to (236,124)
    // t2..t3(302): constant terminal velocity (236,124) to (302,124)
    `<path d="M52 28 Q78 82 136 86 Q172 122 236 124 L302 124" fill="none" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<line x1="136" y1="86" x2="136" y2="146" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="236" y1="124" x2="236" y2="146" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="302" y1="124" x2="302" y2="146" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="52" y1="86" x2="136" y2="86" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="52" y1="124" x2="236" y2="124" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<text x="136" y="162" text-anchor="middle" class="lbl">t₁</text>` +
    `<text x="236" y="162" text-anchor="middle" class="lbl">t₂</text>` +
    `<text x="302" y="162" text-anchor="middle" class="lbl">t₃</text>` +
    `<text x="44" y="90" text-anchor="end" class="kl" fill="var(--muted)">v₁</text>` +
    `<text x="44" y="128" text-anchor="end" class="kl" fill="var(--muted)">v₂</text>`;
  return wrap("R016", 174, "返回舱开伞减速过程 v-t 图像", body, ["fg"]);
})();

// R017 [2022·湖南] 火星冲日与恒星背景顺行/逆行示意图
SVGS.R017 = (() => {
  // Sun at (266, 98), Earth r=32 -> top at (266, 66), Mars r=52 -> top at (266, 46)
  // Wait: in R017.jpg, Sun is at right center (272, 98), Earth at top (272, 68), Mars at top (272, 46),
  // and the distant starry background arc/line extends to the left ("东 .... 恒星背景 .... 西") above!
  const body =
    // Starry background reference curve at top-left to top-center
    `<path d="M24 54 Q126 36 226 44" fill="none" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="2 5"/>` +
    `<text x="26" y="72" class="lbl">东</text>` +
    `<text x="126" y="34" text-anchor="middle" class="kl" fill="var(--fg)">恒星背景</text>` +
    `<text x="212" y="61" class="lbl">西</text>` +
    // Mars & Earth concentric circular orbits around Sun (276, 94) -> Mars bottom y=144 (well clear of caption y=166!)
    `<circle cx="276" cy="94" r="50" fill="none" stroke="var(--err)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<circle cx="276" cy="94" r="31" fill="none" stroke="var(--primary)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    // Opposition alignment dashed ray upward from Sun through Earth to Mars
    `<line x1="276" y1="94" x2="276" y2="30" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    // Sun, Earth, Mars
    `<circle cx="276" cy="94" r="8" fill="var(--warn)" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<text x="276" y="114" text-anchor="middle" class="kl" fill="var(--fg)">太阳</text>` +
    `<circle cx="276" cy="63" r="4.5" fill="var(--primary)"/>` +
    `<text x="294" y="69" class="kl" fill="var(--primary)">地球</text>` +
    `<circle cx="276" cy="44" r="4" fill="var(--err)"/>` +
    `<text x="294" y="45" class="kl" fill="var(--err)">火星</text>` +
    // Same-direction revolution arrows (counter-clockwise: leftward at top)
    arrow("R017", 270, 63, 248, 63, "pri", 1.6) +
    arrow("R017", 270, 44, 254, 44, "err", 1.6) +
    `<text x="180" y="166" text-anchor="middle" class="kl" fill="var(--muted)">火星轨道半径 ≈ 地球 1.5 倍，绕太阳同向圆周运动（冲日位置）</text>`;
  return wrap("R017", 174, "火星冲日与恒星背景观测示意图", body, ["pri", "err"]);
})();

// R025 & R107 [2023·广东] 圆弧卸货滑道 P(A) -> Q(B), h=4 m, R=4 m
const arcChuteSvg = (qid) => {
  // Center of 1/4 circle O'(224, 34), radius R = 112 px -> P(A) = (112, 34), Q(B) = (224, 146)
  const body =
    ground(56, 34, 112, 10) +
    `<line x1="112" y1="34" x2="112" y2="146" stroke="var(--fg)" stroke-width="1.4"/>` +
    ground(96, 146, 310, 12) +
    // Quarter-circle chute arc from P(112,34) to Q(224,146)
    `<path d="M112 34 A112 112 0 0 0 224 146" fill="none" stroke="var(--primary)" stroke-width="2.6"/>` +
    // Center O' & dashed radius R
    `<circle cx="224" cy="34" r="2.5" fill="var(--muted)"/>` +
    `<line x1="224" y1="34" x2="112" y2="34" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    `<line x1="224" y1="34" x2="224" y2="146" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    `<line x1="224" y1="34" x2="152" y2="120" stroke="var(--accent)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    `<text x="192" y="82" class="lbl" fill="var(--accent)">R = 4 m</text>` +
    // Height h dimension on left
    dimLine(qid, 82, 34, 82, 146, "fg", 1.3) +
    `<text x="74" y="94" text-anchor="end" class="lbl">h = 4 m</text>` +
    // Cargo block on chute at 42 deg from horizontal
    `<g transform="translate(148,113) rotate(40)"><rect x="-11" y="-14" width="22" height="14" rx="2" fill="var(--warn)" stroke="var(--fg)" stroke-width="1.3"/></g>` +
    `<text x="114" y="25" class="lbl">P (A)</text>` +
    `<text x="228" y="140" class="lbl">Q (B)</text>` +
    arrow(qid, 224, 146, 272, 146, "ok", 2) +
    `<text x="276" y="142" class="kl" fill="var(--ok)">v = 6 m/s</text>`;
  return wrap(qid, 174, "四分之一圆弧卸货滑道示意图", body, ["fg", "ok"], ["fg"]);
};
SVGS.R025 = arcChuteSvg("R025");
SVGS.R107 = arcChuteSvg("R107");

// R102 [2022·湖南] 橡皮筋+硬币测冰墩墩质量装置与 15.35 cm 刻度尺放大读数图
SVGS.R102 = (() => {
  // Left panel: stand, rubber band, bag, vertical ruler, coin stack
  let ticks = "";
  // Right zoom panel (x=236..336, y=22..154): ruler from 14.8 cm to 16.1 cm (100 px = 1.25 cm -> 8 px per mm!)
  // Let 15.0 cm be at y=46, 16.0 cm at y=126 (8 px per 0.1 cm = 1 mm!)
  // Then 15.35 cm is at y = 46 + 3.5 * 8 = 74!
  for (let mm = -2; mm <= 12; mm++) {
    const yy = 46 + mm * 8;
    const len = mm % 10 === 0 ? 18 : mm % 5 === 0 ? 13 : 8;
    ticks += `<line x1="276" y1="${yy}" x2="${276 + len}" y2="${yy}" stroke="var(--fg)" stroke-width="${mm % 5 === 0 ? 1.4 : 1}"/>`;
  }
  const body =
    ground(20, 154, 210, 10) +
    // Stand
    `<rect x="34" y="149" width="38" height="5" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<line x1="53" y1="18" x2="53" y2="149" stroke="var(--fg)" stroke-width="2.6"/>` +
    `<line x1="46" y1="26" x2="146" y2="26" stroke="var(--fg)" stroke-width="2.4"/>` +
    `<text x="36" y="88" class="kl" fill="var(--muted)">支架</text>` +
    // Rubber band & bag
    `<line x1="104" y1="26" x2="104" y2="42" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<rect x="101" y="42" width="6" height="52" rx="2" fill="var(--warn)" fill-opacity="0.35" stroke="var(--warn)" stroke-width="1.6"/>` +
    `<text x="93" y="72" text-anchor="end" class="kl" fill="var(--fg)">橡皮筋</text>` +
    `<line x1="104" y1="94" x2="104" y2="112" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<path d="M104 112 L90 140 Q104 146 118 140 Z" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.5"/>` +
    `<text x="86" y="138" text-anchor="end" class="kl" fill="var(--primary)">塑料袋</text>` +
    // Full vertical ruler next to rubber band
    `<rect x="142" y="26" width="14" height="116" fill="var(--card)" stroke="var(--fg)" stroke-width="1.3"/>` +
    `<text x="162" y="64" class="kl" fill="var(--muted)">刻度尺</text>` +
    // Coin stack
    `<rect x="174" y="142" width="24" height="5" rx="1.5" fill="var(--card-alt)" stroke="var(--fg)" stroke-width="1.1"/>` +
    `<rect x="174" y="136" width="24" height="5" rx="1.5" fill="var(--card-alt)" stroke="var(--fg)" stroke-width="1.1"/>` +
    `<rect x="174" y="130" width="24" height="5" rx="1.5" fill="var(--card-alt)" stroke="var(--fg)" stroke-width="1.1"/>` +
    `<text x="186" y="124" text-anchor="middle" class="kl" fill="var(--fg)">一元硬币</text>` +
    // Right zoom callout circle/box for 15.35 cm reading
    `<rect x="234" y="16" width="110" height="140" rx="10" fill="var(--card)" stroke="var(--primary)" stroke-width="1.5"/>` +
    `<line x1="156" y1="94" x2="234" y2="74" stroke="var(--primary)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<rect x="276" y="34" width="48" height="114" fill="var(--card-alt)" stroke="var(--fg)" stroke-width="1.3"/>` +
    ticks +
    `<text x="303" y="50" class="lbl">15</text>` +
    `<text x="303" y="130" class="lbl">16</text>` +
    `<text x="300" y="29" text-anchor="middle" class="kl" fill="var(--muted)">cm</text>` +
    // Pointer line at exact 15.35 cm (y = 74)
    `<line x1="244" y1="74" x2="288" y2="74" stroke="var(--err)" stroke-width="1.8"/>` +
    `<circle cx="244" cy="74" r="2.5" fill="var(--err)"/>` +
    `<text x="288" y="170" text-anchor="middle" class="kl" fill="var(--err)">冰墩墩稳定读数 15.35 cm</text>`;
  return wrap("R102", 180, "橡皮筋测质量实验装置与刻度尺 15.35 cm 放大读数图", body);
})();

// R106 [2022·湖南] 小球含空气阻力下落 H、反弹 h 及最高点向下拍击冲量 I 示意图
SVGS.R106 = (() => {
  const body =
    ground(30, 148, 330, 12) +
    // Stage 1: Initial release at height H (y=32)
    `<line x1="56" y1="32" x2="128" y2="32" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    dimLine("R106", 68, 32, 68, 148, "fg", 1.3) +
    `<text x="54" y="94" text-anchor="middle" class="lbl">H</text>` +
    `<circle cx="114" cy="32" r="9" fill="var(--primary)" fill-opacity="0.22" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="114" y="19" text-anchor="middle" class="kl" fill="var(--primary)">静止下落</text>` +
    arrow("R106", 114, 45, 114, 134, "pri", 1.8, "4 3") +
    `<text x="122" y="94" class="kl" fill="var(--muted)">f = λmg</text>` +
    // Stage 2: Rebound to height h (y=72) & slap impulse I downward
    `<line x1="176" y1="72" x2="254" y2="72" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    dimLine("R106", 242, 72, 242, 148, "fg", 1.3) +
    `<text x="255" y="114" class="lbl">h</text>` +
    arrow("R106", 196, 138, 196, 86, "ok", 1.8, "4 3") +
    `<circle cx="196" cy="72" r="9" fill="var(--warn)" fill-opacity="0.28" stroke="var(--warn)" stroke-width="1.8"/>` +
    arrow("R106", 196, 36, 196, 59, "err", 2.4) +
    `<text x="196" y="29" text-anchor="middle" class="lbl" fill="var(--err)">拍击冲量 I ↓</text>` +
    // Stage 3: After N slaps reaches H again
    `<text x="278" y="88" class="lbl">……</text>` +
    `<circle cx="312" cy="32" r="9" fill="var(--ok)" fill-opacity="0.25" stroke="var(--ok)" stroke-width="1.8"/>` +
    `<line x1="292" y1="32" x2="332" y2="32" stroke="var(--ok)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<text x="312" y="19" text-anchor="middle" class="kl" fill="var(--ok)">N 次后达 H</text>` +
    arrow("R106", 312, 138, 312, 46, "ok", 1.8) +
    `<text x="24" y="172" class="kl" fill="var(--muted)">每次触地碰后与碰前速率比均为 k；空气阻力大小恒为 f = λmg</text>`;
  return wrap("R106", 182, "含空气阻力小球下落反弹与最高点拍击冲量示意图", body, ["fg", "pri", "ok", "err"], ["fg"]);
})();

// R108 [2022·湖南] 定值电阻 R1、R2 分压供电平行板电容器 + 匀强磁场匀速圆周轨迹
SVGS.R108 = (() => {
  // Capacitor plates: x=176..296 (length sqrt(3)d = 120 px => d = 69.3 px! Let d = 69.3 px: yTop=44, yBot=113.3)
  // Check circular arc: enters at bottom-left A(176, 113.3) horizontally (tangent horizontal => center at (176, 113.3 - R))
  // With R = 2d = 138.6: center = (176, -25.3). At x=296 (dx = 120 = sqrt(3)d): y = -25.3 + sqrt(138.6^2 - 120^2) = -25.3 + 69.3 = 44 = yTop!!
  // EXACT GEOMETRIC MATCH (60 deg circular arc)!
  const body =
    // Left DC loop: E0 at (46, 86), bottom fixed resistor R1 at (92, 142), middle vertical fixed resistor R2 at (136, 78)
    `<line x1="46" y1="44" x2="176" y2="44" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="46" y1="44" x2="46" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    batteryV(46, 88, "E₀") +
    `<line x1="46" y1="142" x2="74" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="74" y="135" width="38" height="14" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="93" y="163" text-anchor="middle" class="lbl" fill="var(--primary)">R₁</text>` +
    `<line x1="112" y1="142" x2="136" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="136" y1="44" x2="136" y2="62" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="129" y="62" width="14" height="38" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="123" y="85" text-anchor="end" class="lbl" fill="var(--primary)">R₂</text>` +
    `<line x1="136" y1="100" x2="136" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="136" y1="113.3" x2="176" y2="113.3" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="136" cy="44" r="2.4" fill="var(--fg)"/><circle cx="136" cy="113.3" r="2.4" fill="var(--fg)"/>` +
    // Parallel capacitor plates (x=176..296, y=44 and y=113.3)
    `<line x1="176" y1="44" x2="296" y2="44" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="176" y1="113.3" x2="296" y2="113.3" stroke="var(--fg)" stroke-width="3"/>` +
    // Uniform B field (x) inside plates
    `<g fill="var(--primary)" font-size="12" font-weight="700" opacity="0.75">` +
    `<text x="194" y="68">×</text><text x="232" y="68">×</text><text x="270" y="68">×</text>` +
    `<text x="194" y="98">×</text><text x="232" y="98">×</text><text x="270" y="98">×</text>` +
    `</g>` +
    `<text x="252" y="84" class="lbl" fill="var(--primary)">B</text>` +
    // Exact circular arc R = 138.6 from A(176, 113.3) to top-right (296, 44)
    `<path d="M176 113.3 A138.6 138.6 0 0 0 296 44" fill="none" stroke="var(--err)" stroke-width="2.2" stroke-dasharray="5 3"/>` +
    `<circle cx="176" cy="113.3" r="3.8" fill="var(--err)"/>` +
    `<text x="166" y="108" class="lbl" fill="var(--err)">A</text>` +
    arrow("R108", 176, 113.3, 210, 113.3, "ok", 2) +
    `<text x="213" y="108" class="kl" fill="var(--ok)">v₀</text>` +
    // Dimensions d and sqrt(3)d
    dimLine("R108", 316, 44, 316, 113.3, "mut", 1.2) +
    `<text x="326" y="83" class="lbl">d</text>` +
    dimLine("R108", 176, 134, 296, 134, "mut", 1.2) +
    `<text x="236" y="150" text-anchor="middle" class="lbl">√3 d</text>`;
  return wrap("R108", 174, "定值电阻分压供电电容器与复合场圆周运动示意图", body, ["ok", "mut"], ["mut"]);
})();

// R109 [2023·广东] 防窥屏透明介质与平行吸光屏障可视角 θ 光路图
SVGS.R109 = (() => {
  // Top surface y=64, bottom surface y=140 (d = 76 px); barriers at x=64, 132, 200, 268 (gap a=L=68 px)
  // Center cell: x=132..200, glowing pixel at bottom center (166, 140)
  // Boundary rays go from (166, 140) to top corners (132, 64) and (200, 64), then refract wider into air!
  // Wait: in R109.jpg, the viewing angle cone V with angle θ is shown above the top interface (two symmetric refracted rays meeting/extended at top interface or emerging from a cell)!
  // Let's draw BOTH the cell rays from pixel (166,140) -> (132,64) -> refracted left-up (98,18) AND (166,140) -> (200,64) -> refracted right-up (234,18), plus dashed angle cone θ between the two outgoing ray directions!
  const body =
    `<rect x="38" y="64" width="262" height="76" fill="var(--primary-soft)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<text x="54" y="48" class="lbl">空气</text>` +
    `<text x="68" y="82" class="kl" fill="var(--primary)">透明介质</text>` +
    `<text x="68" y="96" class="kl" fill="var(--primary)">n = 1.5</text>` +
    // Absorbing barriers (x = 56, 132, 208, 284; gap L = a = 76 px)
    `<line x1="56" y1="64" x2="56" y2="140" stroke="var(--fg)" stroke-width="4"/>` +
    `<line x1="132" y1="64" x2="132" y2="140" stroke="var(--fg)" stroke-width="4"/>` +
    `<line x1="208" y1="64" x2="208" y2="140" stroke="var(--fg)" stroke-width="4"/>` +
    `<line x1="284" y1="64" x2="284" y2="140" stroke="var(--fg)" stroke-width="4"/>` +
    // Glowing pixel source at bottom center (170, 140)
    `<rect x="163" y="136" width="14" height="5" rx="1.5" fill="var(--warn)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="170" y="156" text-anchor="middle" class="kl" fill="var(--err)">发光像素</text>` +
    // Inside-medium boundary rays from pixel center (170,138) grazing top barrier tips (134,64) and (206,64)
    `<line x1="170" y1="138" x2="134" y2="64" stroke="var(--warn)" stroke-width="1.9"/>` +
    `<line x1="170" y1="138" x2="206" y2="64" stroke="var(--warn)" stroke-width="1.9"/>` +
    // Refracted rays in air (bending wider away from vertical normals at x=134 and x=206)
    `<line x1="134" y1="40" x2="134" y2="90" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="206" y1="40" x2="206" y2="90" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    arrow("R109", 134, 64, 94, 20, "wrn", 2) +
    arrow("R109", 206, 64, 246, 20, "wrn", 2) +
    // Parallel viewing angle cone indicator θ in air at center (170, 56)
    `<line x1="170" y1="56" x2="140" y2="23" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    `<line x1="170" y1="56" x2="200" y2="23" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    `<path d="M155 39.5 A22 22 0 0 1 185 39.5" fill="none" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<text x="170" y="34" text-anchor="middle" class="lbl">θ</text>` +
    // Dimensions a (L = 2 mm) and height d
    dimLine("R109", 132, 168, 208, 168, "pri", 1.3) +
    `<text x="170" y="182" text-anchor="middle" class="kl" fill="var(--primary)">屏障间隙 a (L = 2 mm)</text>` +
    dimLine("R109", 316, 64, 316, 140, "fg", 1.3) +
    `<text x="326" y="106" class="lbl">d</text>` +
    `<text x="342" y="88" class="kl" fill="var(--muted)">防</text>` +
    `<text x="342" y="104" class="kl" fill="var(--muted)">窥</text>` +
    `<text x="342" y="120" class="kl" fill="var(--muted)">屏</text>`;
  return wrap("R109", 190, "防窥屏屏障结构与极限可视角光路示意图", body, ["wrn", "pri", "fg"], ["pri", "fg"]);
})();

// R114 [2024·广东] 光滑斜坡双滑块乙(H乙)、甲(H甲)下滑衔接水平面 O 点（补全右侧被截断的 O 点与粗糙水平面）
SVGS.R114 = (() => {
  // Slope from (28, 26) down-right to O(198, 134), horizontal rough track from O(198, 134) to (340, 134)
  // Slope angle = atan2(108, 170) = 32.43 deg
  const body =
    `<line x1="26" y1="134" x2="198" y2="134" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    ground(198, 134, 342, 12) +
    `<line x1="28" y1="26" x2="198" y2="134" stroke="var(--fg)" stroke-width="2.2"/>` +
    // Smooth arc fillet marker at O(198,134)
    `<circle cx="198" cy="134" r="3" fill="var(--primary)"/>` +
    `<text x="198" y="152" text-anchor="middle" class="lbl" fill="var(--primary)">O</text>` +
    `<text x="272" y="154" text-anchor="middle" class="kl" fill="var(--muted)">粗糙水平面 (μ)</text>` +
    // Block 乙 higher on slope: point on slope at u=0.30 -> x = 28 + 51 = 79, y = 26 + 32.4 = 58.4
    `<g transform="translate(79,58.4) rotate(32.4)"><rect x="-15" y="-20" width="30" height="20" rx="2.5" fill="var(--warn)" fill-opacity="0.35" stroke="var(--fg)" stroke-width="1.5"/><text x="0" y="-6" text-anchor="middle" class="lbl">乙</text></g>` +
    dimLine("R114", 79, 59, 79, 134, "fg", 1.3) +
    `<text x="72" y="102" text-anchor="end" class="lbl">H<tspan dy="3" font-size="9">乙</tspan></text>` +
    // Block 甲 lower on slope: u=0.66 -> x = 28 + 112.2 = 140.2, y = 26 + 71.3 = 97.3
    `<g transform="translate(140.2,97.3) rotate(32.4)"><rect x="-15" y="-20" width="30" height="20" rx="2.5" fill="var(--warn)" fill-opacity="0.35" stroke="var(--fg)" stroke-width="1.5"/><text x="0" y="-6" text-anchor="middle" class="lbl">甲</text></g>` +
    dimLine("R114", 140.2, 98, 140.2, 134, "fg", 1.3) +
    `<text x="133" y="121" text-anchor="end" class="lbl">H<tspan dy="3" font-size="9">甲</tspan></text>`;
  return wrap("R114", 168, "光滑斜坡双滑块下滑经O点进入粗糙水平面示意图", body, ["fg"], ["fg"]);
})();

// R124 [2025·广东] 光伏电站升压变压器与输电线等效电阻 R=5 Ω
SVGS.R124 = (() => {
  const coilL = `<path d="M138 56 Q128 63 138 70 Q128 77 138 84 Q128 91 138 98 Q128 105 138 112 Q128 119 138 126" fill="none" stroke="var(--fg)" stroke-width="1.8"/>`;
  const coilR = `<path d="M162 48 Q174 54 162 60 Q174 66 162 72 Q174 78 162 84 Q174 90 162 96 Q174 102 162 108 Q174 114 162 120 Q174 126 162 132" fill="none" stroke="var(--primary)" stroke-width="1.8"/>`;
  const body =
    `<rect x="24" y="48" width="52" height="84" rx="6" fill="var(--card)" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="50" y="78" text-anchor="middle" class="lbl">光伏</text>` +
    `<text x="50" y="96" text-anchor="middle" class="lbl">电站</text>` +
    `<text x="50" y="116" text-anchor="middle" class="kl" fill="var(--muted)">400 V</text>` +
    `<line x1="76" y1="56" x2="138" y2="56" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="76" y1="126" x2="138" y2="126" stroke="var(--fg)" stroke-width="1.6"/>` +
    coilL +
    `<line x1="147" y1="46" x2="147" y2="134" stroke="var(--muted)" stroke-width="1.6"/>` +
    `<line x1="153" y1="46" x2="153" y2="134" stroke="var(--muted)" stroke-width="1.6"/>` +
    coilR +
    `<text x="150" y="34" text-anchor="middle" class="lbl">升压变压器</text>` +
    `<line x1="162" y1="48" x2="284" y2="48" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="224" y="38" text-anchor="middle" class="kl" fill="var(--primary)">输电线 (10 kV)</text>` +
    `<line x1="162" y1="132" x2="204" y2="132" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="204" y="124" width="40" height="16" rx="2" fill="var(--warn)" fill-opacity="0.25" stroke="var(--err)" stroke-width="1.8"/>` +
    `<text x="224" y="117" text-anchor="middle" class="lbl" fill="var(--err)">R = 5 Ω</text>` +
    `<line x1="244" y1="132" x2="284" y2="132" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="284" y="48" width="52" height="84" rx="6" fill="var(--card)" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="310" y="86" text-anchor="middle" class="lbl">变电</text>` +
    `<text x="310" y="104" text-anchor="middle" class="lbl">站</text>` +
    `<text x="24" y="160" class="kl" fill="var(--muted)">输出功率 P = 1000 kW，经理想变压器升压至 10 kV 远距离输送</text>`;
  return wrap("R124", 172, "光伏电站经理想变压器升压远距离输电示意图", body);
})();

// R139 [2021·广东] 注射器向密封药瓶注入理想气体示意图
SVGS.R139 = (() => {
  const body =
    // Sealed medicine vial on left-center (x=76..148, y=28..126)
    `<rect x="76" y="28" width="72" height="84" rx="8" fill="var(--card)" stroke="var(--fg)" stroke-width="1.8"/>` +
    // Liquid 0.5 mL in upper/lower half (vial inverted or upright: upright liquid at bottom y=68..112, gas at top y=28..68; or inverted like R139.jpg!)
    // Match R139.jpg (inverted vial at top, syringe pushing upward from bottom, OR horizontal clear layout with inverted vial + syringe):
    // Let's draw upright/horizontal clear scientific diagram: Vial on right (x=200..274, y=34..136) with rubber stopper at left/bottom, or vertical side-by-side!
    // Actually horizontal needle injection into upright sealed vial is super spacious in 360x175!
    "";
  const hBody =
    // Syringe on left (x=28..164, y=72..104) injecting right through needle into sealed vial (x=196..286, y=32..142)
    // Plunger handle & rod
    `<line x1="34" y1="74" x2="34" y2="102" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="34" y1="88" x2="78" y2="88" stroke="var(--fg)" stroke-width="2.6"/>` +
    arrow("R139", 24, 60, 62, 60, "ok", 1.8) +
    `<text x="44" y="53" text-anchor="middle" class="kl" fill="var(--ok)">推入气体</text>` +
    // Syringe barrel (x=64..154, y=72..104) & piston at x=78..84
    `<rect x="64" y="72" width="90" height="32" rx="3" fill="var(--card)" stroke="var(--fg)" stroke-width="1.7"/>` +
    `<rect x="78" y="73.5" width="7" height="29" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.2"/>` +
    // Gas column inside syringe (x=85..154)
    `<rect x="85" y="74" width="68" height="28" fill="var(--primary-soft)"/>` +
    `<text x="119" y="64" text-anchor="middle" class="kl" fill="var(--primary)">S = 0.3 cm²</text>` +
    `<text x="119" y="92" text-anchor="middle" class="kl" fill="var(--primary)">气体</text>` +
    dimLine("R139", 85, 118, 154, 118, "pri", 1.2) +
    `<text x="119" y="132" text-anchor="middle" class="kl" fill="var(--primary)">L = 0.4 cm (p₀)</text>` +
    // Needle piercing rubber septum into gas space of vial
    `<rect x="154" y="84" width="10" height="8" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<line x1="164" y1="88" x2="212" y2="62" stroke="var(--fg)" stroke-width="1.8"/>` +
    // Sealed medicine vial (x=204..294, y=28..142), rubber stopper on left-top neck
    `<rect x="204" y="28" width="90" height="114" rx="10" fill="var(--card)" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<rect x="198" y="50" width="8" height="24" rx="2" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.2"/>` +
    // Liquid 0.5 mL in bottom (y=80..140)
    `<path d="M205 82 L293 82 L293 133 Q293 141 285 141 L213 141 Q205 141 205 133 Z" fill="var(--accent)" fill-opacity="0.18"/>` +
    `<line x1="205" y1="82" x2="293" y2="82" stroke="var(--accent)" stroke-width="1.4"/>` +
    `<text x="249" y="56" text-anchor="middle" class="kl" fill="var(--primary)">瓶内气体 0.4 mL</text>` +
    `<text x="249" y="71" text-anchor="middle" class="kl" fill="var(--muted)">p₀ = 1.0×10⁵ Pa</text>` +
    `<text x="249" y="114" text-anchor="middle" class="kl" fill="var(--accent)">药液 0.5 mL</text>` +
    `<text x="249" y="160" text-anchor="middle" class="kl" fill="var(--fg)">药瓶总容积 0.9 mL（等温注气）</text>`;
  return wrap("R139", 174, "注射器向密封药瓶等温注入气体示意图", hBody, ["ok", "pri"], ["pri"]);
})();

// R140 [2021·广东] 挡风玻璃光学雨量传感器折射与全反射光路（补全角度圆弧 α, β, θ）
SVGS.R140 = (() => {
  // Top outer boundary y=58, bottom inner boundary y=126
  // P at (74, 126), M at (114, 58) [dx=40, dy=68 -> alpha = 30.5 deg], refracted to (156, 16) [dx=42, dy=42 -> beta = 45 deg]
  // Ray 2 from P(74, 126) to N(176, 58) [dx=102, dy=68 -> theta = 56.3 deg], TIR reflected to Q(278, 126)
  const body =
    `<rect x="28" y="58" width="304" height="68" fill="var(--primary-soft)"/>` +
    `<line x1="28" y1="58" x2="332" y2="58" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<line x1="28" y1="126" x2="332" y2="126" stroke="var(--fg)" stroke-width="1.8"/>` +
    // Normals at M(114,58) and N(176,58)
    `<line x1="114" y1="16" x2="114" y2="116" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="176" y1="26" x2="176" y2="118" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    // Ray 1: P -> M -> air
    arrow("R140", 74, 126, 112, 61, "pri", 2) +
    arrow("R140", 114, 58, 154, 18, "pri", 2) +
    // Angle arcs alpha (between M->P and M-down-normal) & beta (between M-up-normal and refracted ray)
    `<path d="M102 78.4 A24 24 0 0 0 114 82" fill="none" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="99" y="93" class="lbl" fill="var(--primary)">α</text>` +
    `<path d="M114 34 A24 24 0 0 1 131 41" fill="none" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="120" y="31" class="lbl" fill="var(--primary)">β</text>` +
    // Ray 2: P -> N -> Q (critical TIR)
    arrow("R140", 74, 126, 173, 60, "ok", 2.1) +
    arrow("R140", 176, 58, 275, 124, "ok", 2.1) +
    `<path d="M156 71.3 A24 24 0 0 0 176 82" fill="none" stroke="var(--ok)" stroke-width="1.3"/>` +
    `<text x="157" y="91" class="lbl" fill="var(--ok)">θ</text>` +
    // Source P & Receiver Q markers
    `<circle cx="74" cy="126" r="3.2" fill="var(--fg)"/>` +
    `<rect x="271" y="124" width="14" height="5" rx="1.5" fill="var(--ok)"/>` +
    `<text x="101" y="52" class="lbl">M</text>` +
    `<text x="179" y="52" class="lbl">N</text>` +
    `<text x="54" y="144" class="kl" fill="var(--fg)">光源 P</text>` +
    `<text x="252" y="144" class="kl" fill="var(--ok)">接收器 Q</text>` +
    `<text x="258" y="46" class="kl" fill="var(--muted)">外侧（空气）</text>` +
    `<text x="266" y="96" class="kl" fill="var(--primary)">挡风玻璃</text>` +
    `<text x="302" y="144" class="kl" fill="var(--muted)">内侧</text>`;
  return wrap("R140", 160, "挡风玻璃光学传感器折射与全反射光路图", body, ["pri", "ok"]);
})();

// R141 [2022·全国甲卷] 分压法 + 微安表 G 并联定值电阻 R0 + 串联电流表 A 测微安表内阻标准原理图
SVGS.R141 = (() => {
  const body =
    // Bottom voltage-divider main loop: E(1.5V) at x=126, y=150; switch S at x=214, y=150; rheostat R at x=110..230, y=106
    `<line x1="68" y1="106" x2="68" y2="150" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="68" y1="150" x2="120" y2="150" stroke="var(--fg)" stroke-width="1.6"/>` +
    batteryH(126, 150, "E") +
    `<line x1="132" y1="150" x2="196" y2="150" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Closed switch S symbol (with clear switch terminals & closed blade)
    `<circle cx="198" cy="150" r="2.5" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<circle cx="226" cy="150" r="2.5" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="200" y1="149" x2="225" y2="143" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<text x="212" y="169" text-anchor="middle" class="lbl">S</text>` +
    `<line x1="228" y1="150" x2="292" y2="150" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="292" y1="106" x2="292" y2="150" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Voltage divider rheostat R across x=116..224 at y=106
    `<line x1="68" y1="106" x2="116" y2="106" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="116" y="99" width="108" height="14" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="170" y="127" text-anchor="middle" class="lbl" fill="var(--primary)">R (0~10 Ω)</text>` +
    `<line x1="224" y1="106" x2="292" y2="106" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Upper measurement sub-circuit tapped from left end (x=68, y=106) and rheostat wiper (x=184, y=99)
    `<line x1="68" y1="106" x2="68" y2="50" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="68" cy="106" r="2.5" fill="var(--fg)"/>` +
    // Parallel block (G on top y=28, R0 on bottom y=72, between x=96 and x=196)
    `<line x1="68" y1="50" x2="96" y2="50" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="96" y1="28" x2="96" y2="72" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="196" y1="28" x2="196" y2="72" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="96" cy="50" r="2.4" fill="var(--fg)"/><circle cx="196" cy="50" r="2.4" fill="var(--fg)"/>` +
    // Top parallel arm: microammeter G (R_g)
    `<line x1="96" y1="28" x2="132" y2="28" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="160" y1="28" x2="196" y2="28" stroke="var(--fg)" stroke-width="1.6"/>` +
    meterCircle(146, 28, 13, "G", "var(--accent)") +
    // Bottom parallel arm: fixed shunt resistor R0 (10 Ω)
    `<line x1="96" y1="72" x2="124" y2="72" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="124" y="65" width="44" height="14" fill="var(--card)" stroke="var(--ok)" stroke-width="1.8"/>` +
    `<text x="146" y="76" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ok)">R₀</text>` +
    `<line x1="168" y1="72" x2="196" y2="72" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Series milliammeter A (x=244, y=50) returning down to rheostat slider at x=184? Put wiper at x=204 or route cleanly from x=272 down to wiper at x=184!
    `<line x1="196" y1="50" x2="230" y2="50" stroke="var(--fg)" stroke-width="1.6"/>` +
    meterCircle(244, 50, 13, "A", "var(--primary)") +
    `<line x1="257" y1="50" x2="274" y2="50" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="274" y1="50" x2="274" y2="86" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="274" y1="86" x2="184" y2="86" stroke="var(--fg)" stroke-width="1.6"/>` +
    arrow("R141", 184, 86, 184, 98, "err", 1.7);
  return wrap("R141", 182, "分压接法与并联定值电阻R0测量微安表G内阻电路图", body, ["err"]);
})();

// =========================================================================
// 2. SIMULATION VECTOR DIAGRAMS (S001..S046 — fix all geometric/physics flaws)
// =========================================================================

// S001 [仿真·斜面连接体] 30° 光滑斜面 A(2kg) 经顶端定滑轮连悬挂 B(3kg)
SVGS.S001 = (() => {
  // 30 deg incline: base (36, 150) to (226, 150), apex (226, 40.3) [dx=190, dy=109.7 -> exact 30 deg!]
  // Pulley center at (238, 34), r = 11. Top-left tangent perpendicular to 30 deg slope: (-11*sin30, -11*cos30) = (-5.5, -9.5) -> (232.5, 24.5)
  // Block A center on slope at u=0.52 -> (134.8, 93.0), offset perpendicular by 10px -> (129.8, 84.3), rotated -30 deg
  const body =
    ground(22, 150, 320, 14) +
    `<polygon points="36,150 226,150 226,40.3" fill="var(--card)" stroke="var(--fg)" stroke-width="1.7"/>` +
    `<path d="M72 150 A36 36 0 0 0 67.2 132" fill="none" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<text x="77" y="145" class="lbl">30°</text>` +
    // Pulley mount & wheel
    `<line x1="226" y1="40.3" x2="238" y2="34" stroke="var(--fg)" stroke-width="2.2"/>` +
    `<circle cx="238" cy="34" r="11" fill="var(--card)" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<circle cx="238" cy="34" r="2.2" fill="var(--fg)"/>` +
    // String tangent along 30 deg slope to pulley groove & vertical tangent from x=249 down to B
    `<line x1="146" y1="75" x2="232.5" y2="24.5" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="249" y1="34" x2="249" y2="92" stroke="var(--fg)" stroke-width="1.5"/>` +
    // Block A flush on 30 deg incline
    `<g transform="translate(134.8,93) rotate(-30)"><rect x="-19" y="-22" width="38" height="22" rx="3" fill="var(--primary)"/><text x="0" y="-7" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">A</text></g>` +
    `<text x="88" y="62" class="kl" fill="var(--primary)">A (2 kg)</text>` +
    // Hanging block B
    `<rect x="234" y="92" width="30" height="32" rx="3" fill="var(--ok)"/>` +
    `<text x="249" y="112" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">B</text>` +
    `<text x="270" y="112" class="kl" fill="var(--ok)">B (3 kg)</text>` +
    `<text x="24" y="174" class="kl" fill="var(--muted)">斜面光滑，滑轮与轻绳质量不计，由静止释放</text>`;
  return wrap("S001", 184, "30度光滑斜面定滑轮连接体示意图", body);
})();

// S002 [仿真·平抛] 真实抛物线轨迹（修复原直线对角线错误）
SVGS.S002 = (() => {
  // Cliff top y=48 (x=28..92), ground y=148 (h=1.8m -> 100px). Launch at (92, 48) -> lands at (268, 148).
  // Exact parabola y = 48 + 100 * ((x-92)/176)^2 -> quadratic Bezier control point at (92 + 88, 48) = (180, 48)!
  const body =
    `<rect x="28" y="48" width="64" height="100" fill="var(--card)" stroke="var(--fg)" stroke-width="1.6"/>` +
    ground(22, 148, 336, 14) +
    `<path d="M92 48 Q180 48 268 148" fill="none" stroke="var(--primary)" stroke-width="2.2" stroke-dasharray="5 3"/>` +
    `<circle cx="92" cy="44" r="5" fill="var(--primary)"/>` +
    arrow("S002", 97, 44, 156, 44, "ok", 2.1) +
    `<text x="128" y="35" text-anchor="middle" class="kl" fill="var(--ok)">v₀ = 5 m/s</text>` +
    dimLine("S002", 304, 48, 304, 148, "err", 1.3) +
    `<line x1="92" y1="48" x2="310" y2="48" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<text x="312" y="102" class="kl" fill="var(--err)">h = 1.8 m</text>` +
    `<circle cx="268" cy="148" r="3.2" fill="var(--err)"/>` +
    `<text x="24" y="172" class="kl" fill="var(--muted)">水平抛出，不计空气阻力，g 取 10 m/s²</text>`;
  return wrap("S002", 182, "水平桌面边缘平抛运动抛物线轨迹图", body, ["ok", "err"], ["err"]);
})();

// S003 [仿真·拱桥] 汽车过凸形桥最高点
SVGS.S003 = (() => {
  // Arch center at (180, 218), radius R_px = 148 -> apex at (180, 70), left (64, 126), right (296, 126)
  const body =
    `<path d="M52 144 A148 148 0 0 1 308 144" fill="none" stroke="var(--fg)" stroke-width="2.6"/>` +
    `<line x1="180" y1="70" x2="180" y2="152" stroke="var(--err)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    `<circle cx="180" cy="152" r="2.5" fill="var(--err)"/>` +
    `<text x="188" y="122" class="lbl" fill="var(--err)">R = 50 m</text>` +
    // Car at apex (180, 70)
    `<rect x="160" y="50" width="40" height="15" rx="4" fill="var(--primary)"/>` +
    `<circle cx="170" cy="67" r="4" fill="var(--fg)"/><circle cx="190" cy="67" r="4" fill="var(--fg)"/>` +
    arrow("S003", 204, 57, 258, 57, "ok", 2.1) +
    `<text x="234" y="49" text-anchor="middle" class="kl" fill="var(--ok)">v = 10 m/s</text>` +
    `<text x="24" y="172" class="kl" fill="var(--muted)">汽车质量 m = 1000 kg，通过半径 R = 50 m 的凸形桥最高点</text>`;
  return wrap("S003", 182, "汽车通过凸形拱桥最高点示意图", body, ["ok"]);
})();

// S004 [仿真·传送带] 物块无初速放于水平传送带左端
SVGS.S004 = (() => {
  const body =
    // Rollers at x=66 and x=294, y=102, r=18 -> top belt y=84, bottom belt y=120
    `<line x1="66" y1="84" x2="294" y2="84" stroke="var(--fg)" stroke-width="2.2"/>` +
    `<line x1="66" y1="120" x2="294" y2="120" stroke="var(--fg)" stroke-width="2.2"/>` +
    `<circle cx="66" cy="102" r="18" fill="var(--card)" stroke="var(--fg)" stroke-width="2"/>` +
    `<circle cx="66" cy="102" r="3" fill="var(--muted)"/>` +
    `<circle cx="294" cy="102" r="18" fill="var(--card)" stroke="var(--fg)" stroke-width="2"/>` +
    `<circle cx="294" cy="102" r="3" fill="var(--muted)"/>` +
    // Block placed RIGHT AT LEFT END (x=66) with v0 = 0
    `<rect x="54" y="60" width="28" height="24" rx="3" fill="var(--primary)"/>` +
    `<text x="68" y="53" text-anchor="middle" class="kl" fill="var(--primary)">v₀ = 0</text>` +
    // Belt clockwise speed arrow on top belt
    arrow("S004", 150, 74, 218, 74, "ok", 2.1) +
    `<text x="184" y="66" text-anchor="middle" class="kl" fill="var(--ok)">带速 v = 2 m/s</text>` +
    // Distance L = 3 m between roller centers
    dimLine("S004", 66, 142, 294, 142, "mut", 1.3) +
    `<text x="180" y="157" text-anchor="middle" class="lbl">L = 3 m</text>` +
    `<text x="24" y="176" class="kl" fill="var(--muted)">物块无初速放于左端，动摩擦因数 μ = 0.2，g 取 10 m/s²</text>`;
  return wrap("S004", 184, "水平传送带左端无初速释放物块示意图", body, ["ok", "mut"], ["mut"]);
})();

// S005 [仿真·电路动态] E,r + R1 + R2(滑片右移阻值增大) + V测R2 + A测总电流 + 闭合开关 S
SVGS.S005 = (() => {
  const body =
    // Outer loop: x=56..296, y=50..146
    `<line x1="56" y1="50" x2="104" y2="50" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="104" y="43" width="44" height="14" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="126" y="37" text-anchor="middle" class="lbl" fill="var(--primary)">R₁</text>` +
    `<line x1="148" y1="50" x2="196" y2="50" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Sliding rheostat R2 (x=196..266, left end connected at x=196, wiper P connected from top down to R2 and routed to right branch x=296 -> moving P RIGHT increases active length!)
    `<rect x="196" y="43" width="70" height="14" fill="var(--card)" stroke="var(--err)" stroke-width="1.8"/>` +
    `<text x="231" y="72" text-anchor="middle" class="lbl" fill="var(--err)">R₂</text>` +
    `<line x1="234" y1="26" x2="296" y2="26" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="296" y1="26" x2="296" y2="146" stroke="var(--fg)" stroke-width="1.6"/>` +
    arrow("S005", 234, 26, 234, 42, "err", 1.7) +
    arrow("S005", 242, 20, 266, 20, "err", 1.5) +
    `<text x="224" y="22" class="kl" fill="var(--err)">P</text>` +
    // Voltmeter V across active R2 (x=180 to x=296 at y=96)
    `<line x1="180" y1="50" x2="180" y2="96" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="180" y1="96" x2="225" y2="96" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="251" y1="96" x2="296" y2="96" stroke="var(--fg)" stroke-width="1.4"/>` +
    meterCircle(238, 96, 13, "V", "var(--ok)") +
    `<circle cx="180" cy="50" r="2.3" fill="var(--fg)"/><circle cx="296" cy="96" r="2.3" fill="var(--fg)"/>` +
    // Left battery E, r
    `<line x1="56" y1="50" x2="56" y2="146" stroke="var(--fg)" stroke-width="1.6"/>` +
    batteryV(56, 98, "E, r") +
    // Bottom branch: closed switch S (x=114..142) & Ammeter A (x=216)
    `<line x1="56" y1="146" x2="112" y2="146" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="114" cy="146" r="2.4" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<circle cx="142" cy="146" r="2.4" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="116" y1="145" x2="141" y2="140" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<text x="128" y="135" text-anchor="middle" class="lbl">S</text>` +
    `<line x1="144" y1="146" x2="203" y2="146" stroke="var(--fg)" stroke-width="1.6"/>` +
    meterCircle(216, 146, 13, "A", "var(--primary)") +
    `<line x1="229" y1="146" x2="296" y2="146" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="24" y="176" class="kl" fill="var(--muted)">闭合开关 S，滑片 P 向右移动使 R₂ 接入电路的阻值增大</text>`;
  return wrap("S005", 184, "闭合电路滑动变阻器动态分析电路图", body, ["err"]);
})();

// S006 [仿真·理想变压器] 闭合铁芯理想变压器 n1:n2 = 10:1 降压接 R=22 Ω
SVGS.S006 = (() => {
  // Iron core frame x=136..214, y=34..138 with inner window x=152..198, y=50..122
  const coil1 = `<path d="M136 52 Q124 57 136 62 Q124 67 136 72 Q124 77 136 82 Q124 87 136 92 Q124 97 136 102 Q124 107 136 112 Q124 117 136 122" fill="none" stroke="var(--primary)" stroke-width="2"/>`;
  const coil2 = `<path d="M214 68 Q226 76 214 84 Q226 92 214 100 Q226 108 214 116" fill="none" stroke="var(--ok)" stroke-width="2"/>`;
  const body =
    `<rect x="136" y="34" width="78" height="104" rx="3" fill="var(--card-alt)" stroke="var(--muted)" stroke-width="1.6"/>` +
    `<rect x="152" y="50" width="46" height="72" rx="2" fill="var(--card)" stroke="var(--muted)" stroke-width="1.3"/>` +
    // Primary AC 220V
    `<line x1="66" y1="52" x2="136" y2="52" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="66" y1="122" x2="136" y2="122" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="66" y1="52" x2="66" y2="73" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="66" y1="101" x2="66" y2="122" stroke="var(--fg)" stroke-width="1.6"/>` +
    meterCircle(66, 87, 14, "~", "var(--primary)") +
    `<text x="66" y="42" text-anchor="middle" class="kl" fill="var(--primary)">U₁ = 220 V</text>` +
    coil1 +
    `<text x="166" y="90" class="lbl" fill="var(--primary)">n₁</text>` +
    // Secondary R = 22 Ω
    coil2 +
    `<text x="184" y="90" class="lbl" fill="var(--ok)">n₂</text>` +
    `<line x1="214" y1="68" x2="288" y2="68" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="214" y1="116" x2="288" y2="116" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="288" y1="68" x2="288" y2="76" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="280" y="76" width="16" height="32" fill="var(--card)" stroke="var(--ok)" stroke-width="1.8"/>` +
    `<line x1="288" y1="108" x2="288" y2="116" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="304" y="96" class="lbl" fill="var(--ok)">R = 22 Ω</text>` +
    `<text x="24" y="166" class="kl" fill="var(--muted)">理想变压器原、副线圈匝数比 n₁ : n₂ = 10 : 1</text>`;
  return wrap("S006", 176, "理想变压器降压接负载电阻示意图", body);
})();

// S007 [仿真·光的折射] 空气以入射角 60° 射入 n=√3 玻璃（补齐法线夹角 60° 与折射角 r 圆弧）
SVGS.S007 = (() => {
  // O at (180, 98); incident at 60 deg from normal: dx = -80*sin60 = -69.3, dy = -80*cos60 = -40 -> (110.7, 58)
  // refracted at 30 deg from normal: dx = +68*sin30 = +34, dy = +68*cos30 = +58.9 -> (214, 156.9)
  const body =
    `<rect x="24" y="98" width="312" height="62" fill="var(--primary-soft)"/>` +
    `<line x1="24" y1="98" x2="336" y2="98" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="180" y1="22" x2="180" y2="164" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    arrow("S007", 93.4, 48, 176, 95.7, "ok", 2.1) +
    arrow("S007", 180, 98, 212, 153.4, "acc", 2.1) +
    // Incident angle arc 60 deg with normal
    `<path d="M180 70 A28 28 0 0 0 155.8 84" fill="none" stroke="var(--ok)" stroke-width="1.3"/>` +
    `<text x="152" y="67" class="lbl" fill="var(--ok)">60°</text>` +
    // Refraction angle arc r with normal
    `<path d="M180 126 A28 28 0 0 0 194 122.2" fill="none" stroke="var(--accent)" stroke-width="1.3"/>` +
    `<text x="188" y="139" class="lbl" fill="var(--accent)">r</text>` +
    `<text x="42" y="88" class="kl" fill="var(--muted)">空气</text>` +
    `<text x="42" y="120" class="kl" fill="var(--primary)">玻璃 (n = √3)</text>` +
    `<text x="222" y="148" class="kl" fill="var(--accent)">折射光</text>` +
    `<text x="24" y="178" class="kl" fill="var(--muted)">入射角 i = 60°（光线与法线夹角），玻璃折射率 n = √3</text>`;
  return wrap("S007", 188, "光从空气射入玻璃的折射光路图", body, ["ok", "acc"]);
})();

// S008 [仿真·机械波] 修复双向箭头 marker-start 反向错误
SVGS.S008 = (() => {
  const body =
    arrow("S008", 24, 96, 338, 96, "mut", 1.3) +
    arrow("S008", 36, 150, 36, 30, "mut", 1.3) +
    `<text x="332" y="112" class="lbl">x</text><text x="24" y="36" class="lbl">y</text>` +
    `<path d="M36 96 Q66 42 96 96 T156 96 T216 96 T276 96 T326 96" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    // Exact full wavelength from x=96 to x=216 (120 px = 1 full cycle)
    `<line x1="96" y1="44" x2="96" y2="96" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="216" y1="44" x2="216" y2="96" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    dimLine("S008", 96, 50, 216, 50, "ok", 1.6) +
    `<text x="156" y="42" text-anchor="middle" class="lbl" fill="var(--ok)">λ = 4 m</text>` +
    arrow("S008", 262, 42, 314, 42, "acc", 1.8) +
    `<text x="288" y="34" text-anchor="middle" class="kl" fill="var(--accent)">波速 v</text>` +
    `<text x="24" y="174" class="kl" fill="var(--muted)">简谐横波波长 λ = 4 m，周期 T = 0.2 s</text>`;
  return wrap("S008", 184, "简谐横波波长标注示意图", body, ["mut", "ok", "acc"], ["ok"]);
})();

// S010 [仿真·弹簧做功] 补齐光滑水平面地线与正确压缩量双向箭头
SVGS.S010 = (() => {
  const body =
    wallLeft(42, 54, 134) +
    ground(36, 134, 330, 14) +
    springPath(42, 112, 142, 5, 8) +
    `<rect x="142" y="90" width="40" height="44" rx="4" fill="var(--primary)"/>` +
    `<text x="162" y="82" text-anchor="middle" class="kl" fill="var(--primary)">m = 0.5 kg</text>` +
    // Original natural length O at x=214
    `<line x1="182" y1="68" x2="182" y2="156" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="234" y1="68" x2="234" y2="156" stroke="var(--ok)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `<text x="234" y="61" text-anchor="middle" class="kl" fill="var(--ok)">原长 O</text>` +
    dimLine("S010", 182, 152, 234, 152, "err", 1.5) +
    `<text x="208" y="168" text-anchor="middle" class="kl" fill="var(--err)">压缩 x = 0.1 m</text>` +
    `<text x="24" y="186" class="kl" fill="var(--muted)">劲度系数 k = 200 N/m，水平面光滑</text>`;
  return wrap("S010", 194, "轻弹簧压缩释放物块做功示意图", body, ["err"], ["err"]);
})();

// S011 [仿真·v-t 图像] 修复非等比例时间轴（0-4s : 4-6s : 6-8s 严格按 2:1:1 比例）与悬空虚线
SVGS.S011 = (() => {
  // x0=52; 30 px/s -> t=4 at 172, t=6 at 232, t=8 at 292! y0=138, v=8 at y=50
  const body =
    arrow("S011", 52, 138, 52, 24, "fg", 1.4) +
    arrow("S011", 52, 138, 324, 138, "fg", 1.4) +
    `<text x="58" y="28" class="kl" fill="var(--fg)">v/(m·s⁻¹)</text>` +
    `<text x="318" y="154" class="lbl">t/s</text>` +
    `<text x="40" y="152" class="lbl">0</text>` +
    `<polyline points="52,138 172,50 232,50 292,138" fill="none" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<line x1="52" y1="50" x2="172" y2="50" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="172" y1="50" x2="172" y2="138" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="232" y1="50" x2="232" y2="138" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<text x="42" y="54" text-anchor="end" class="lbl">8</text>` +
    `<text x="172" y="154" text-anchor="middle" class="lbl">4</text>` +
    `<text x="232" y="154" text-anchor="middle" class="lbl">6</text>` +
    `<text x="292" y="154" text-anchor="middle" class="lbl">8</text>`;
  return wrap("S011", 172, "梯形 v-t 图像（严格等比例时间轴）", body, ["fg"]);
})();

// S012 [仿真·追及相遇] 消除裸 v_A / v_B 下划线并修正间距双向箭头
SVGS.S012 = (() => {
  const body =
    ground(22, 114, 338, 16) +
    // Rear car B (x=52..102)
    `<rect x="52" y="86" width="50" height="22" rx="4" fill="var(--primary)"/>` +
    `<circle cx="64" cy="110" r="4" fill="var(--fg)"/><circle cx="90" cy="110" r="4" fill="var(--fg)"/>` +
    `<text x="77" y="101" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">B</text>` +
    arrow("S012", 104, 96, 160, 96, "pri", 2.1) +
    `<text x="116" y="78" class="kl" fill="var(--primary)">v<tspan dy="3" font-size="9">B</tspan><tspan dy="-3"> = 20 m/s</tspan></text>` +
    // Front car A (x=214..264)
    `<rect x="214" y="86" width="50" height="22" rx="4" fill="var(--ok)"/>` +
    `<circle cx="226" cy="110" r="4" fill="var(--fg)"/><circle cx="252" cy="110" r="4" fill="var(--fg)"/>` +
    `<text x="239" y="101" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">A</text>` +
    arrow("S012", 266, 96, 306, 96, "ok", 2.1) +
    `<text x="274" y="78" class="kl" fill="var(--ok)">v<tspan dy="3" font-size="9">A</tspan><tspan dy="-3"> = 10 m/s</tspan></text>` +
    // Separation 25 m
    `<line x1="102" y1="114" x2="102" y2="144" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<line x1="214" y1="114" x2="214" y2="144" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    dimLine("S012", 102, 138, 214, 138, "err", 1.4) +
    `<text x="158" y="132" text-anchor="middle" class="kl" fill="var(--err)">Δx = 25 m</text>` +
    `<text x="24" y="168" class="kl" fill="var(--muted)">A 匀速行驶；B 立即以 a = −2 m/s² 匀减速</text>`;
  return wrap("S012", 178, "两车同向追及相遇示意图", body, ["pri", "ok", "err"], ["err"]);
})();

// S015 [仿真·连接体] 修复物块 A 悬空与细绳穿过滑轮轴心错误
SVGS.S015 = (() => {
  // Table top y=88, x=36..244; pulley center at (255, 88), r=11 -> top tangent y=77!
  // Block A sits flush on table y=62..88 (height 26), horizontal rope at y=77 tangent to top of pulley!
  const body =
    `<line x1="36" y1="88" x2="244" y2="88" stroke="var(--fg)" stroke-width="2"/>` +
    `<line x1="244" y1="88" x2="244" y2="154" stroke="var(--fg)" stroke-width="2"/>` +
    `<line x1="62" y1="88" x2="62" y2="154" stroke="var(--muted)" stroke-width="2"/>` +
    // Pulley at corner (255, 88), r=11 -> top tangent y=77, right tangent x=266
    `<line x1="244" y1="88" x2="255" y2="88" stroke="var(--fg)" stroke-width="2"/>` +
    `<circle cx="255" cy="88" r="11" fill="var(--card)" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<circle cx="255" cy="88" r="2.2" fill="var(--fg)"/>` +
    // Block A flush on y=88
    `<rect x="98" y="62" width="46" height="26" rx="3" fill="var(--primary)"/>` +
    `<text x="121" y="54" text-anchor="middle" class="kl" fill="var(--primary)">A (2 kg)</text>` +
    // Horizontal rope at y=77 (exact top tangent of pulley!) & vertical rope at x=266 (exact right tangent!)
    `<line x1="144" y1="77" x2="255" y2="77" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="266" y1="88" x2="266" y2="116" stroke="var(--fg)" stroke-width="1.5"/>` +
    // Hanging block B
    `<rect x="251" y="116" width="30" height="30" rx="3" fill="var(--ok)"/>` +
    `<text x="288" y="135" class="kl" fill="var(--ok)">B (3 kg)</text>` +
    `<text x="24" y="172" class="kl" fill="var(--muted)">水平桌面光滑，滑轮与轻绳质量不计，g 取 10 m/s²</text>`;
  return wrap("S015", 180, "光滑水平桌面定滑轮连接体示意图", body);
})();

// S016 [仿真·力的合成] 严格按 6 N : 8 N : 10 N = 3 : 4 : 5 比例绘制平行四边形（修复原 8 N 比 6 N 短的错误）
SVGS.S016 = (() => {
  // Origin O(106, 134); 6N horizontal = 72 px -> (178, 134); 8N vertical = 96 px -> (106, 38); Resultant 10N -> (178, 38)
  const body =
    `<line x1="106" y1="38" x2="178" y2="38" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `<line x1="178" y1="134" x2="178" y2="38" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    // Right angle box
    `<polyline points="106,122 118,122 118,134" fill="none" stroke="var(--muted)" stroke-width="1.1"/>` +
    arrow("S016", 106, 134, 178, 134, "pri", 2.3) +
    arrow("S016", 106, 134, 106, 38, "ok", 2.3) +
    arrow("S016", 106, 134, 176, 40.5, "err", 2.4) +
    `<circle cx="106" cy="134" r="3.2" fill="var(--fg)"/>` +
    `<text x="142" y="152" text-anchor="middle" class="kl" fill="var(--primary)">F₁ = 6 N</text>` +
    `<text x="96" y="88" text-anchor="end" class="kl" fill="var(--ok)">F₂ = 8 N</text>` +
    `<text x="156" y="86" class="lbl" fill="var(--err)">F<tspan dy="3" font-size="9">合</tspan></text>` +
    `<text x="24" y="172" class="kl" fill="var(--muted)">两共点力互相垂直，大小分别为 6 N 和 8 N（按 3 : 4 比例绘制）</text>`;
  return wrap("S016", 180, "互相垂直的6N与8N共点力合成平行四边形", body, ["pri", "ok", "err"]);
})();

// S017 [仿真·斜面上的平抛] 修复斜面朝向相反的严重错误：顶端在左上、斜面向右下倾 37°，向右水平抛出落在斜面上
SVGS.S017 = (() => {
  // Top-left apex (68, 38), base bottom-left (68, 146), bottom-right (212, 146) -> dy=108, dx=144 -> exact tan 37° = 3/4!!
  // Ball thrown right at (68, 38) lands on incline at u=0.80 -> x = 68 + 115.2 = 183.2, y = 38 + 86.4 = 124.4!
  // Exact parabola y = 38 + 86.4 * ((x-68)/115.2)^2 -> Bezier control point at (68 + 57.6, 38) = (125.6, 38)!
  const body =
    `<polygon points="68,38 68,146 212,146" fill="var(--card)" stroke="var(--fg)" stroke-width="1.8"/>` +
    ground(44, 146, 296, 14) +
    `<path d="M176 146 A36 36 0 0 1 183.2 124.4" fill="none" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<text x="150" y="141" class="lbl">37°</text>` +
    // Parabolic trajectory landing strictly ON the incline at (183.2, 124.4)
    `<path d="M68 38 Q125.6 38 183.2 124.4" fill="none" stroke="var(--err)" stroke-width="2.2" stroke-dasharray="5 3"/>` +
    `<circle cx="68" cy="38" r="4.5" fill="var(--primary)"/>` +
    arrow("S017", 73, 38, 134, 38, "ok", 2.1) +
    `<text x="114" y="29" class="kl" fill="var(--ok)">v₀ = 5 m/s</text>` +
    `<circle cx="183.2" cy="124.4" r="3.5" fill="var(--err)"/>` +
    `<text x="24" y="170" class="kl" fill="var(--muted)">从倾角 37° 的斜面顶端水平向右抛出，最终落在斜面上</text>`;
  return wrap("S017", 178, "斜面顶端水平抛出落在37度斜面上示意图", body, ["ok"]);
})();

// S019 [仿真·皮带传动] 严格外公切线连接大轮 r 与小轮 r/2（修复皮带割入大轮内部的错误）
SVGS.S019 = (() => {
  // Big wheel C1(106, 88), R1 = 44; Small wheel C2(256, 88), R2 = 22. d = 150.
  // sin(alpha) = (R1 - R2)/d = 22/150 = 0.1467, cos(alpha) = 0.9892.
  // Top tangent points: T1(106 + 44*0.1467, 88 - 44*0.9892) = (112.5, 44.5), T2(256 + 22*0.1467, 88 - 22*0.9892) = (259.2, 66.2)
  // Bottom tangent points: B1(112.5, 131.5), B2(259.2, 109.8)
  const body =
    `<circle cx="106" cy="88" r="44" fill="var(--card)" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<circle cx="106" cy="88" r="3" fill="var(--fg)"/>` +
    `<circle cx="256" cy="88" r="22" fill="var(--card)" stroke="var(--ok)" stroke-width="2.2"/>` +
    `<circle cx="256" cy="88" r="2.6" fill="var(--fg)"/>` +
    // Exact external tangent belt segments
    `<line x1="112.5" y1="44.5" x2="259.2" y2="66.2" stroke="var(--fg)" stroke-width="2"/>` +
    `<line x1="112.5" y1="131.5" x2="259.2" y2="109.8" stroke="var(--fg)" stroke-width="2"/>` +
    // Radii r and r/2
    `<line x1="106" y1="88" x2="62" y2="88" stroke="var(--primary)" stroke-width="1.3" stroke-dasharray="3 2"/>` +
    `<text x="84" y="82" text-anchor="middle" class="lbl" fill="var(--primary)">r</text>` +
    `<line x1="256" y1="88" x2="278" y2="88" stroke="var(--ok)" stroke-width="1.3" stroke-dasharray="3 2"/>` +
    `<text x="266" y="82" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--ok)">r/2</text>` +
    // Rim points A and B
    `<circle cx="106" cy="44" r="3.6" fill="var(--err)"/>` +
    `<text x="102" y="36" class="lbl" fill="var(--err)">A</text>` +
    `<circle cx="256" cy="110" r="3.6" fill="var(--err)"/>` +
    `<text x="256" y="127" text-anchor="middle" class="lbl" fill="var(--err)">B</text>` +
    `<text x="24" y="166" class="kl" fill="var(--muted)">皮带传动不打滑：A 在大轮(r)边缘，B 在小轮(r/2)边缘</text>`;
  return wrap("S019", 176, "不打滑大小轮皮带传动外公切线示意图", body);
})();

// S022 [仿真·机械能守恒] 物块贴合光滑斜面由顶端 h=1.8 m 静止下滑
SVGS.S022 = (() => {
  // Top-left apex (74, 44), bottom-left (74, 142), bottom-right (246, 142) -> slope angle = atan2(98, 172) = 29.67 deg
  const body =
    `<polygon points="74,44 74,142 246,142" fill="var(--card)" stroke="var(--fg)" stroke-width="1.7"/>` +
    ground(34, 142, 316, 14) +
    `<g transform="translate(106,62.2) rotate(29.7)"><rect x="-15" y="-18" width="30" height="18" rx="3" fill="var(--primary)"/></g>` +
    arrow("S022", 125, 62, 166, 85.4, "ok", 2) +
    `<text x="150" y="65" class="kl" fill="var(--ok)">静止下滑</text>` +
    `<line x1="36" y1="44" x2="74" y2="44" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    dimLine("S022", 48, 44, 48, 142, "err", 1.3) +
    `<text x="48" y="37" text-anchor="middle" class="kl" fill="var(--err)">h = 1.8 m</text>` +
    `<text x="24" y="168" class="kl" fill="var(--muted)">光滑斜面，物体从高 h = 1.8 m 处由静止滑到底端，g 取 10 m/s²</text>`;
  return wrap("S022", 176, "光滑斜面机械能守恒下滑示意图", body, ["ok", "err"], ["err"]);
})();

// S023 [仿真·库仑平衡] 标清 A(+q)、B(+4q) 与距离 L，移除剧透答案的 P 点提示
SVGS.S023 = (() => {
  const body =
    `<line x1="28" y1="78" x2="332" y2="78" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="5 3"/>` +
    `<circle cx="96" cy="78" r="10" fill="var(--primary)"/>` +
    `<text x="96" y="82" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">+</text>` +
    `<text x="96" y="58" text-anchor="middle" class="lbl" fill="var(--primary)">A (+q)</text>` +
    `<circle cx="264" cy="78" r="13" fill="var(--ok)"/>` +
    `<text x="264" y="82" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">+</text>` +
    `<text x="264" y="55" text-anchor="middle" class="lbl" fill="var(--ok)">B (+4q)</text>` +
    `<line x1="96" y1="92" x2="96" y2="128" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<line x1="264" y1="94" x2="264" y2="128" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    dimLine("S023", 96, 122, 264, 122, "fg", 1.4) +
    `<text x="180" y="115" text-anchor="middle" class="lbl">L</text>` +
    `<text x="24" y="162" class="kl" fill="var(--muted)">点电荷 +q、+4q 分别固定在相距为 L 的 A、B 两点</text>`;
  return wrap("S023", 174, "固定在A、B两点的两正点电荷库仑平衡示意图", body, ["fg"], ["fg"]);
})();

// S024 [仿真·电势能] 匀强电场水平向右，负电荷从 A 移到右侧 B（消除文字重叠）
SVGS.S024 = (() => {
  const body =
    arrow("S024", 54, 42, 304, 42, "pri", 1.5) +
    arrow("S024", 54, 86, 304, 86, "pri", 1.5) +
    arrow("S024", 54, 130, 304, 130, "pri", 1.5) +
    `<text x="312" y="46" class="lbl" fill="var(--primary)">E</text>` +
    // A(-q) at (114, 86) moving right to B(242, 86)
    `<circle cx="114" cy="86" r="8" fill="var(--err)"/>` +
    `<text x="114" y="90" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">−</text>` +
    `<text x="114" y="69" text-anchor="middle" class="lbl" fill="var(--err)">A (−q)</text>` +
    `<circle cx="242" cy="86" r="8" fill="var(--card)" stroke="var(--ok)" stroke-width="1.8" stroke-dasharray="3 2"/>` +
    `<text x="242" y="69" text-anchor="middle" class="lbl" fill="var(--ok)">B</text>` +
    arrow("S024", 128, 104, 228, 104, "ok", 1.8, "4 3") +
    `<text x="178" y="120" text-anchor="middle" class="kl" fill="var(--ok)">位移方向 A → B</text>` +
    `<text x="24" y="164" class="kl" fill="var(--muted)">匀强电场方向水平向右，负电荷仅在电场力作用下从 A 移至 B</text>`;
  return wrap("S024", 174, "负电荷在水平向右匀强电场中从A移到B示意图", body, ["pri", "ok"]);
})();

// S025 [仿真·电容器动态] 修复开关画成断开的矛盾：保持开关 S 闭合，两板间距 d 增大
SVGS.S025 = (() => {
  const body =
    `<line x1="68" y1="42" x2="132" y2="42" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Closed switch S (blade resting closed on right contact)
    `<circle cx="134" cy="42" r="2.4" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<circle cx="164" cy="42" r="2.4" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="136" y1="41" x2="163" y2="39" stroke="var(--ok)" stroke-width="2.1"/>` +
    `<text x="149" y="31" text-anchor="middle" class="kl" fill="var(--ok)">S（闭合）</text>` +
    `<line x1="166" y1="42" x2="242" y2="42" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="242" y1="42" x2="242" y2="74" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Parallel plates at y=74 and y=106
    `<line x1="196" y1="74" x2="288" y2="74" stroke="var(--primary)" stroke-width="3.2"/>` +
    `<line x1="196" y1="106" x2="288" y2="106" stroke="var(--primary)" stroke-width="3.2"/>` +
    `<text x="296" y="78" class="kl" fill="var(--primary)">上板 +</text>` +
    `<text x="296" y="110" class="kl" fill="var(--primary)">下板 −</text>` +
    // Downward motion arrow on lower plate / upward on upper showing d increases
    arrow("S025", 182, 74, 182, 54, "err", 1.7) +
    `<text x="150" y="95" class="lbl" fill="var(--err)">d 增大</text>` +
    `<line x1="242" y1="106" x2="242" y2="138" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="68" y1="138" x2="242" y2="138" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="68" y1="42" x2="68" y2="138" stroke="var(--fg)" stroke-width="1.6"/>` +
    batteryV(68, 90, "U") +
    `<text x="24" y="166" class="kl" fill="var(--muted)">保持开关 S 闭合（电容器两板电压 U 恒定），将板间距 d 增大</text>`;
  return wrap("S025", 176, "开关闭合状态下平行板电容器间距增大示意图", body, ["err"]);
})();

// S026 [仿真·电路故障] 规范灯泡 L1/L2 叉号符号、直流电源极板与闭合开关 S
SVGS.S026 = (() => {
  const body =
    `<line x1="64" y1="48" x2="120" y2="48" stroke="var(--fg)" stroke-width="1.6"/>` +
    lampCircle(134, 48, 13, "L₁") +
    `<line x1="147" y1="48" x2="215" y2="48" stroke="var(--fg)" stroke-width="1.6"/>` +
    lampCircle(228, 48, 13, "L₂") +
    `<line x1="241" y1="48" x2="296" y2="48" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Voltmeter V across L2 (x=186 to x=270 at y=94)
    `<line x1="186" y1="48" x2="186" y2="94" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="270" y1="48" x2="270" y2="94" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="186" y1="94" x2="215" y2="94" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="241" y1="94" x2="270" y2="94" stroke="var(--fg)" stroke-width="1.4"/>` +
    meterCircle(228, 94, 13, "V", "var(--primary)") +
    `<circle cx="186" cy="48" r="2.3" fill="var(--fg)"/><circle cx="270" cy="48" r="2.3" fill="var(--fg)"/>` +
    // Outer return with DC battery E on bottom-left & closed switch S on bottom-right
    `<line x1="64" y1="48" x2="64" y2="140" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="296" y1="48" x2="296" y2="140" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="64" y1="140" x2="114" y2="140" stroke="var(--fg)" stroke-width="1.6"/>` +
    batteryH(120, 140, "E") +
    `<line x1="126" y1="140" x2="202" y2="140" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="204" cy="140" r="2.4" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<circle cx="234" cy="140" r="2.4" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="206" y1="139" x2="233" y2="136" stroke="var(--ok)" stroke-width="2"/>` +
    `<text x="219" y="158" text-anchor="middle" class="lbl">S</text>` +
    `<line x1="236" y1="140" x2="296" y2="140" stroke="var(--fg)" stroke-width="1.6"/>`;
  return wrap("S026", 172, "两串联灯泡与并联电压表电路故障排查图", body);
})();

// S020 [仿真·万有引力圆周] 修复轨道圆底部溢出 viewBox 与文字重叠
SVGS.S020 = (() => {
  const body =
    `<circle cx="176" cy="82" r="24" fill="var(--primary)" fill-opacity="0.24" stroke="var(--primary)" stroke-width="1.3"/>` +
    `<text x="176" y="86" text-anchor="middle" class="lbl" fill="var(--primary)">地球</text>` +
    `<circle cx="176" cy="82" r="56" fill="none" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="5 4"/>` +
    `<line x1="176" y1="82" x2="232" y2="82" stroke="var(--err)" stroke-width="1.4" stroke-dasharray="3 3"/>` +
    `<text x="206" y="76" text-anchor="middle" class="lbl" fill="var(--err)">r</text>` +
    `<circle cx="232" cy="82" r="5.5" fill="var(--accent)"/>` +
    arrow("S020", 232, 76, 232, 42, "ok", 2) +
    `<text x="240" y="56" class="lbl" fill="var(--ok)">v</text>` +
    `<text x="180" y="164" text-anchor="middle" class="kl" fill="var(--muted)">卫星绕地球做匀速圆周运动，轨道半径为 r</text>`;
  return wrap("S020", 175, "卫星绕地球做匀速圆周运动示意图", body, ["ok"]);
})();

// S027 [仿真·电表改装] 消除 R_g / I_g 裸下划线
SVGS.S027 = (() => {
  const body =
    // Dashed voltmeter enclosure
    `<rect x="64" y="34" width="232" height="86" rx="10" fill="var(--primary-soft)" fill-opacity="0.35" stroke="var(--primary)" stroke-width="1.2" stroke-dasharray="5 3"/>` +
    `<text x="180" y="26" text-anchor="middle" class="kl" fill="var(--primary)">改装后电压表（量程 U = 3 V）</text>` +
    `<circle cx="38" cy="73" r="3.2" fill="var(--card)" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="38" y="92" text-anchor="middle" class="lbl">A</text>` +
    `<line x1="41" y1="73" x2="96" y2="73" stroke="var(--fg)" stroke-width="1.7"/>` +
    meterCircle(116, 73, 20, "G", "var(--primary)") +
    `<text x="116" y="109" text-anchor="middle" class="kl" fill="var(--fg)">I<tspan dy="3" font-size="9">g</tspan><tspan dy="-3">, R</tspan><tspan dy="3" font-size="9">g</tspan></text>` +
    `<line x1="136" y1="73" x2="186" y2="73" stroke="var(--fg)" stroke-width="1.7"/>` +
    `<rect x="186" y="61" width="76" height="24" rx="3" fill="var(--card)" stroke="var(--warn)" stroke-width="1.8"/>` +
    `<text x="224" y="77" text-anchor="middle" class="kl" fill="var(--warn)">分压电阻 R</text>` +
    `<line x1="262" y1="73" x2="319" y2="73" stroke="var(--fg)" stroke-width="1.7"/>` +
    `<circle cx="322" cy="73" r="3.2" fill="var(--card)" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="322" y="92" text-anchor="middle" class="lbl">B</text>` +
    `<text x="24" y="158" class="kl" fill="var(--muted)">已知表头满偏电流 I<tspan dy="3" font-size="9">g</tspan><tspan dy="-3"> = 1 mA，内阻 R</tspan><tspan dy="3" font-size="9">g</tspan><tspan dy="-3"> = 100 Ω</tspan></text>`;
  return wrap("S027", 172, "表头串联分压电阻改装电压表原理图", body);
})();

// S028 [仿真·安培力左手定则] 修复严重左手定则方向错误：B向里(×)且F向右(→)时，电流 I 必须向下(↓)
SVGS.S028 = (() => {
  const body =
    `<line x1="40" y1="62" x2="320" y2="62" stroke="var(--muted)" stroke-width="1.6"/>` +
    `<line x1="40" y1="126" x2="320" y2="126" stroke="var(--muted)" stroke-width="1.6"/>` +
    `<g fill="var(--muted)" font-size="12" font-weight="700" opacity="0.72">` +
    `<text x="72" y="82">×</text><text x="72" y="114">×</text>` +
    `<text x="128" y="82">×</text><text x="128" y="114">×</text>` +
    `<text x="234" y="82">×</text><text x="234" y="114">×</text>` +
    `<text x="288" y="82">×</text><text x="288" y="114">×</text>` +
    `</g>` +
    `<line x1="176" y1="54" x2="176" y2="134" stroke="var(--warn)" stroke-width="3.6" stroke-linecap="round"/>` +
    // Left-Hand Rule: B(× into page) + F(right) => I MUST point DOWN!
    arrow("S028", 176, 72, 176, 114, "acc", 2.2) +
    `<text x="163" y="99" text-anchor="end" class="lbl" fill="var(--accent)">I</text>` +
    arrow("S028", 180, 94, 240, 94, "ok", 2.2) +
    `<text x="210" y="86" text-anchor="middle" class="lbl" fill="var(--ok)">F</text>` +
    dimLine("S028", 142, 62, 142, 126, "mut", 1.1) +
    `<text x="176" y="150" text-anchor="middle" class="lbl">L = 0.5 m</text>` +
    `<text x="180" y="168" text-anchor="middle" class="kl" fill="var(--muted)">磁场垂直纸面向里 B = 0.4 T，电流 I = 2 A（向下），F 水平向右</text>`;
  return wrap("S028", 176, "导体棒在匀强磁场中受安培力左手定则示意图", body, ["acc", "ok", "mut"], ["mut"]);
})();

// S029 [仿真·磁场中的圆周] 修复速度矢量指向圆心的严重物理错误：速度严格沿切线，洛伦兹力指向圆心（左手定则 +q 在 × 场逆时针旋转）
SVGS.S029 = (() => {
  // B field into page (x); circle center O(186, 86), r=46.
  // At bottom point P(186, 132) moving right (v -> +x): for +q in B(x), v x B points UP toward O(186, 86)! Counter-clockwise!
  const body =
    `<rect x="64" y="18" width="236" height="132" rx="6" fill="var(--primary-soft)" fill-opacity="0.35" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<g fill="var(--muted)" font-size="12" font-weight="700" opacity="0.7">` +
    `<text x="84" y="42">×</text><text x="134" y="42">×</text><text x="234" y="42">×</text><text x="276" y="42">×</text>` +
    `<text x="84" y="88">×</text><text x="122" y="88">×</text><text x="248" y="88">×</text><text x="276" y="88">×</text>` +
    `<text x="84" y="134">×</text><text x="134" y="134">×</text><text x="276" y="134">×</text>` +
    `</g>` +
    `<circle cx="186" cy="84" r="46" fill="none" stroke="var(--primary)" stroke-width="2" stroke-dasharray="5 3"/>` +
    `<circle cx="186" cy="84" r="2.6" fill="var(--fg)"/>` +
    `<text x="193" y="82" class="lbl">O</text>` +
    // Dashed radius r to top-left
    `<line x1="186" y1="84" x2="153.5" y2="51.5" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="3 2"/>` +
    `<text x="160" y="74" class="lbl">r</text>` +
    // Particle +q at bottom (186, 130) with TANGENTIAL velocity v -> right, radial Lorentz force F -> up to O!
    `<circle cx="186" cy="130" r="5" fill="var(--err)"/>` +
    `<text x="172" y="143" class="kl" fill="var(--err)">+q</text>` +
    arrow("S029", 191, 130, 240, 130, "ok", 2.2) +
    `<text x="244" y="134" class="lbl" fill="var(--ok)">v</text>` +
    arrow("S029", 186, 125, 186, 95, "err", 2) +
    `<text x="192" y="112" class="kl" fill="var(--err)">F<tspan dy="3" font-size="9">洛</tspan></text>` +
    `<text x="24" y="170" class="kl" fill="var(--muted)">正粒子垂直射入匀强磁场 B（×）：速度沿切线，洛伦兹力指向圆心</text>`;
  return wrap("S029", 180, "带正电粒子在匀强磁场中做匀速圆周运动示意图", body, ["ok", "err"]);
})();

// S030 [仿真·楞次定律] 修复条形磁铁 S/N 标签悬空错位与水平线圈立体透视
SVGS.S030 = (() => {
  const body =
    // Top observer viewpoint indicator ("从上往下看")
    `<text x="48" y="34" class="kl" fill="var(--muted)">俯视方向</text>` +
    arrow("S030", 72, 40, 72, 68, "mut", 1.5) +
    // Vertical bar magnet: top half blue S (y=20..52), bottom half red N (y=52..84)
    `<rect x="166" y="20" width="28" height="32" rx="2" fill="var(--primary)" stroke="var(--fg)" stroke-width="1.3"/>` +
    `<text x="180" y="41" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">S</text>` +
    `<rect x="166" y="52" width="28" height="32" rx="2" fill="var(--err)" stroke="var(--fg)" stroke-width="1.3"/>` +
    `<text x="180" y="73" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">N</text>` +
    // Downward motion arrow v
    arrow("S030", 212, 44, 212, 78, "ok", 2) +
    `<text x="220" y="66" class="lbl" fill="var(--ok)">v ↓</text>` +
    // Diverging downward B field lines from N pole through horizontal elliptical coil (cx=180, cy=128, rx=74, ry=20)
    `<line x1="180" y1="84" x2="180" y2="144" stroke="var(--err)" stroke-width="1.3" stroke-dasharray="3 3"/>` +
    `<path d="M172 84 Q162 110 148 136" fill="none" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    `<path d="M188 84 Q198 110 212 136" fill="none" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    // Back half of horizontal circular coil (dashed/lighter) + front half bold for clear 3D perspective
    `<path d="M106 126 A74 20 0 0 1 254 126" fill="none" stroke="var(--fg)" stroke-width="1.8" stroke-dasharray="5 3"/>` +
    `<path d="M106 126 A74 20 0 0 0 254 126" fill="none" stroke="var(--fg)" stroke-width="2.6"/>` +
    `<text x="262" y="130" class="lbl">水平线圈</text>` +
    `<text x="24" y="168" class="kl" fill="var(--muted)">条形磁铁 N 极竖直向下靠近水平线圈（穿过线圈向下的磁通量增大）</text>`;
  return wrap("S030", 178, "条形磁铁N极向下靠近水平线圈的楞次定律立体图", body, ["mut", "ok"]);
})();

// S031 [仿真·动生电动势] 补齐题干要求的垂直纸面向外匀强磁场 B（· 点阵）
SVGS.S031 = (() => {
  let dots = "";
  for (const y of [68, 96, 124]) {
    for (const x of [86, 126, 166, 236, 276]) {
      dots += `<circle cx="${x}" cy="${y}" r="2.2" fill="var(--primary)" opacity="0.8"/>`;
    }
  }
  const body =
    // Parallel horizontal rails closed on left (or with resistor)
    `<line x1="56" y1="52" x2="314" y2="52" stroke="var(--fg)" stroke-width="2"/>` +
    `<line x1="56" y1="140" x2="314" y2="140" stroke="var(--fg)" stroke-width="2"/>` +
    `<line x1="56" y1="52" x2="56" y2="140" stroke="var(--fg)" stroke-width="2"/>` +
    dots +
    `<circle cx="96" cy="36" r="5.5" fill="none" stroke="var(--primary)" stroke-width="1.3"/>` +
    `<circle cx="96" cy="36" r="1.8" fill="var(--primary)"/>` +
    `<text x="108" y="40" class="kl" fill="var(--primary)">B = 0.4 T（垂直纸面向外）</text>` +
    // Conducting rod L = 0.5 m at x=198
    `<rect x="194" y="46" width="8" height="100" rx="2" fill="var(--warn)" stroke="var(--fg)" stroke-width="1.4"/>` +
    arrow("S031", 206, 96, 258, 96, "ok", 2.2) +
    `<text x="234" y="87" text-anchor="middle" class="kl" fill="var(--ok)">v = 2 m/s</text>` +
    dimLine("S031", 326, 52, 326, 140, "mut", 1.2) +
    `<text x="334" y="100" class="lbl">L</text>` +
    `<text x="24" y="168" class="kl" fill="var(--muted)">导轨间距 L = 0.5 m，导体棒向右匀速切割磁感线</text>`;
  return wrap("S031", 178, "导体棒在垂直纸面向外匀强磁场中切割磁感线示意图", body, ["ok", "mut"], ["mut"]);
})();

// S033 [仿真·简谐运动] 连接弹簧与物块（无断口），消除坐标刻度线刺穿 -A / O / +A 文字
SVGS.S033 = (() => {
  const body =
    wallLeft(44, 52, 118) +
    arrow("S033", 38, 118, 326, 118, "fg", 1.5) +
    `<text x="330" y="122" class="lbl">x</text>` +
    // Spring seamlessly attached from wall x=44 to block left face x=162 (block centered at O x=180, width 36)
    springPath(44, 98, 162, 6, 8) +
    `<rect x="162" y="78" width="36" height="40" rx="4" fill="var(--primary)"/>` +
    arrow("S033", 202, 96, 246, 96, "ok", 2.1) +
    `<text x="224" y="87" text-anchor="middle" class="lbl" fill="var(--ok)">v</text>` +
    // Clean tick marks ABOVE/AT axis (y=113..123) and labels cleanly BELOW at y=138
    `<line x1="116" y1="113" x2="116" y2="123" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="180" y1="66" x2="180" y2="123" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    `<line x1="244" y1="113" x2="244" y2="123" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<text x="116" y="139" text-anchor="middle" class="lbl">−A</text>` +
    `<text x="180" y="139" text-anchor="middle" class="lbl">O</text>` +
    `<text x="244" y="139" text-anchor="middle" class="lbl">+A</text>` +
    `<text x="24" y="166" class="kl" fill="var(--muted)">光滑水平面弹簧振子，图示时刻正经过平衡位置 O 向右运动</text>`;
  return wrap("S033", 176, "水平弹簧振子简谐运动平衡位置示意图", body, ["fg", "ok"]);
})();

// S034 [仿真·波的图像] 补齐精确 x=0,1,2,3,4 m 刻度并保证 x=2 m 处质点 P 满足波沿 +x 传播时向上(+y)振动（答案 A）
SVGS.S034 = (() => {
  // Origin O at (52, 94). Scale: 1 m = 56 px -> x=1 at 108, x=2 at 164, x=3 at 220, x=4 at 276!
  // y(x) = A sin(pi*x/2): at x=0 -> 0, x=1 -> crest (108, 44), x=2 -> 0 (164, 94) with falling slope dy/dx < 0!
  // Since wave moves in +x direction, crest at x=1 moves right toward x=2, so P(x=2) moves UPWARD (+y)! Matches ANS = A!
  let pts = "";
  for (let i = 0; i <= 90; i++) {
    const xm = (i / 90) * 4.5;
    const px = 52 + xm * 56;
    const py = 94 - 46 * Math.sin((Math.PI / 2) * xm);
    pts += `${i === 0 ? "M" : "L"}${fmt(px)} ${fmt(py)} `;
  }
  const body =
    arrow("S034", 52, 152, 52, 24, "fg", 1.4) +
    arrow("S034", 40, 94, 326, 94, "fg", 1.4) +
    `<text x="59" y="30" class="lbl">y/cm</text>` +
    `<text x="318" y="112" class="lbl">x/m</text>` +
    `<text x="41" y="109" class="lbl">0</text>` +
    `<path d="${pts.trim()}" fill="none" stroke="var(--primary)" stroke-width="2.3"/>` +
    // Ticks at 1, 2, 3, 4 m
    `<line x1="108" y1="90" x2="108" y2="98" stroke="var(--fg)" stroke-width="1.3"/><text x="108" y="112" text-anchor="middle" class="lbl">1</text>` +
    `<line x1="164" y1="90" x2="164" y2="98" stroke="var(--fg)" stroke-width="1.3"/><text x="164" y="114" text-anchor="middle" class="lbl" fill="var(--err)">2</text>` +
    `<line x1="220" y1="90" x2="220" y2="98" stroke="var(--fg)" stroke-width="1.3"/><text x="220" y="112" text-anchor="middle" class="lbl">3</text>` +
    `<line x1="276" y1="90" x2="276" y2="98" stroke="var(--fg)" stroke-width="1.3"/><text x="276" y="112" text-anchor="middle" class="lbl">4</text>` +
    // Point P at (164, 94)
    `<circle cx="164" cy="94" r="4.2" fill="var(--err)"/>` +
    `<text x="172" y="86" class="lbl" fill="var(--err)">P</text>` +
    // Wave propagation direction +x
    arrow("S034", 232, 38, 290, 38, "ok", 2) +
    `<text x="261" y="30" text-anchor="middle" class="kl" fill="var(--ok)">波传播方向 v</text>` +
    `<text x="24" y="170" class="kl" fill="var(--muted)">简谐横波沿 x 轴正方向传播，质点 P 位于 x = 2 m 处</text>`;
  return wrap("S034", 180, "简谐横波波形图（含x轴米制刻度与P点位置）", body, ["fg", "ok"]);
})();

// S035 [仿真·全反射] 修复介质上下颠倒错误：光从下方玻璃(n=√2)以 45° 入射射向上方空气界面！
SVGS.S035 = (() => {
  // Interface at y=86: TOP = 空气, BOTTOM = 玻璃 (n = √2).
  // Normal at x=180. Incident ray comes FROM BOTTOM-LEFT inside GLASS at 45 deg: (116, 150) -> (180, 86)!
  const body =
    `<rect x="24" y="86" width="312" height="72" fill="var(--primary-soft)"/>` +
    `<line x1="24" y1="86" x2="336" y2="86" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<line x1="180" y1="22" x2="180" y2="162" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `<text x="42" y="54" class="lbl">空气 (n₀ = 1)</text>` +
    `<text x="42" y="110" class="kl" fill="var(--primary)">玻璃 (n = √2)</text>` +
    // Incident ray inside glass (bottom-left -> O(180,86)) at exact 45 deg
    arrow("S035", 116, 150, 176.5, 89.5, "ok", 2.3) +
    `<path d="M160.2 105.8 A28 28 0 0 0 180 114" fill="none" stroke="var(--ok)" stroke-width="1.3"/>` +
    `<text x="155" y="128" class="lbl" fill="var(--ok)">45°</text>` +
    `<text x="86" y="146" class="kl" fill="var(--ok)">入射光</text>` +
    `<circle cx="180" cy="86" r="3" fill="var(--err)"/>` +
    `<text x="192" y="76" class="kl" fill="var(--muted)">界面点 O（待判断出射情况）</text>` +
    `<text x="24" y="176" class="kl" fill="var(--muted)">光由玻璃 (n = √2) 射向空气，入射角 i = 45°</text>`;
  return wrap("S035", 184, "光从玻璃以45度入射角射向空气界面的全反射判断图", body, ["ok"]);
})();

// S037 [仿真·弹性碰撞] 移除错误的底部剧透文字（"碰撞后仍沿原方向运动" 与实际反弹 -2 m/s 相反！）
SVGS.S037 = (() => {
  const body =
    ground(24, 128, 336, 14) +
    `<circle cx="96" cy="110" r="18" fill="var(--primary)"/>` +
    `<text x="96" y="114" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">A</text>` +
    `<text x="96" y="84" text-anchor="middle" class="kl" fill="var(--primary)">m<tspan dy="3" font-size="9">A</tspan><tspan dy="-3"> = 2 kg</tspan></text>` +
    arrow("S037", 118, 110, 174, 110, "ok", 2.2) +
    `<text x="146" y="101" text-anchor="middle" class="kl" fill="var(--ok)">v₀ = 6 m/s</text>` +
    `<circle cx="228" cy="106" r="22" fill="var(--warn)"/>` +
    `<text x="228" y="111" text-anchor="middle" font-size="11.5" font-weight="700" fill="#fff">B</text>` +
    `<text x="228" y="76" text-anchor="middle" class="kl" fill="var(--warn)">m<tspan dy="3" font-size="9">B</tspan><tspan dy="-3"> = 4 kg（静止）</tspan></text>` +
    `<text x="24" y="162" class="kl" fill="var(--muted)">光滑水平面上，球 A 与静止的球 B 发生一维弹性正碰</text>`;
  return wrap("S037", 174, "两球一维弹性正碰碰前状态示意图", body, ["ok"]);
})();

// S038 [仿真·光电效应] 规范光电管阴极 K / 阳极 A、入射光束照射阴极 K、分压变阻器与电源符号
SVGS.S038 = (() => {
  const body =
    // Evacuated glass phototube (cx=156, cy=52, rx=46, ry=26)
    `<ellipse cx="156" cy="52" rx="46" ry="26" fill="var(--card)" stroke="var(--fg)" stroke-width="1.7"/>` +
    // Curved cathode K on right-inner or left-inner: put K arc on left (x=124..132, y=36..68) and anode rod A on right (x=182, y=42..62)
    `<path d="M134 36 A20 20 0 0 0 134 68" fill="none" stroke="var(--primary)" stroke-width="3"/>` +
    `<text x="139" y="56" class="lbl" fill="var(--primary)">K</text>` +
    `<line x1="180" y1="40" x2="180" y2="64" stroke="var(--fg)" stroke-width="2.6"/>` +
    `<text x="168" y="56" class="lbl">A</text>` +
    // Incident light rays hν passing cleanly into glass hitting cathode K!
    arrow("S038", 74, 20, 125, 44, "ok", 1.8) +
    arrow("S038", 68, 32, 123, 55, "ok", 1.8) +
    `<text x="48" y="24" class="kl" fill="var(--ok)">hν 光束</text>` +
    // Circuit wires from K(126, 52) left to x=68, and from A(180, 52) right to microammeter G(276, 86)
    `<line x1="68" y1="52" x2="126" y2="52" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="180" y1="52" x2="276" y2="52" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="276" y1="52" x2="276" y2="73" stroke="var(--fg)" stroke-width="1.6"/>` +
    meterCircle(276, 86, 13, "G", "var(--ok)") +
    `<line x1="276" y1="99" x2="276" y2="118" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Voltmeter V across K-A (at y=96, x=96..216)
    `<line x1="96" y1="52" x2="96" y2="92" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="216" y1="52" x2="216" y2="92" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="96" y1="92" x2="143" y2="92" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="169" y1="92" x2="216" y2="92" stroke="var(--fg)" stroke-width="1.4"/>` +
    meterCircle(156, 92, 13, "V", "var(--primary)") +
    `<circle cx="96" cy="52" r="2.3" fill="var(--fg)"/><circle cx="216" cy="52" r="2.3" fill="var(--fg)"/>` +
    // Voltage divider rheostat at y=126 (x=108..216) + wiper at x=182 connected from x=276
    `<line x1="68" y1="52" x2="68" y2="156" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="68" y1="126" x2="108" y2="126" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="68" cy="126" r="2.3" fill="var(--fg)"/>` +
    `<rect x="108" y="119" width="108" height="14" fill="var(--card)" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="276" y1="118" x2="276" y2="110" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="184" y1="110" x2="276" y2="110" stroke="var(--fg)" stroke-width="1.5"/>` +
    arrow("S038", 184, 110, 184, 118, "err", 1.6) +
    `<line x1="216" y1="126" x2="246" y2="126" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="246" y1="126" x2="246" y2="156" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Bottom battery
    `<line x1="68" y1="156" x2="150" y2="156" stroke="var(--fg)" stroke-width="1.6"/>` +
    batteryH(156, 156, "") +
    `<line x1="162" y1="156" x2="246" y2="156" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="24" y="180" class="kl" fill="var(--muted)">保持入射光强度不变，仅增大入射光频率 ν</text>`;
  return wrap("S038", 188, "光电效应实验研究电路示意图", body, ["ok", "err"]);
})();

// S039 [仿真·能级跃迁] 真实玻尔能级间距比例（ΔE12 = 10.2 eV >> ΔE23 = 1.89 eV）且跃迁箭头完整抵达 n=2 能级线
SVGS.S039 = (() => {
  // n=3 (-1.51 eV) at y=34; n=2 (-3.40 eV) at y=66 (gap=32 px for 1.89 eV); n=1 (-13.6 eV) at y=144 (gap=78 px for 10.2 eV!)
  const body =
    `<line x1="56" y1="34" x2="236" y2="34" stroke="var(--primary)" stroke-width="2"/>` +
    `<text x="246" y="38" class="kl" fill="var(--fg)">n = 3　−1.51 eV</text>` +
    `<line x1="56" y1="66" x2="236" y2="66" stroke="var(--primary)" stroke-width="2"/>` +
    `<text x="246" y="70" class="kl" fill="var(--fg)">n = 2　−3.40 eV</text>` +
    `<line x1="56" y1="144" x2="236" y2="144" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<text x="246" y="148" class="kl" fill="var(--fg)">n = 1　−13.6 eV</text>` +
    // Full transition arrow from n=3 (y=34) reaching n=2 (y=65) + emitted wavy photon hν
    `<circle cx="128" cy="34" r="3.5" fill="var(--err)"/>` +
    arrow("S039", 128, 34, 128, 64.5, "err", 2.2) +
    `<path d="M138 50 Q144 43 150 50 T162 50 T174 50" fill="none" stroke="var(--warn)" stroke-width="1.8"/>` +
    arrow("S039", 174, 50, 196, 50, "wrn", 1.8) +
    `<text x="200" y="54" class="kl" fill="var(--warn)">hν</text>` +
    `<text x="24" y="170" class="kl" fill="var(--muted)">氢原子从 n = 3 能级跃迁到 n = 2 能级辐射光子</text>`;
  return wrap("S039", 180, "氢原子玻尔能级n=3向n=2跃迁示意图", body, ["err", "wrn"]);
})();

// S041 [仿真·验证机械能守恒] 修复悬空90度折弯纸带错误：打点计时器竖直固定，纸带竖直穿过计时器下挂重物自由下落
SVGS.S041 = (() => {
  const body =
    // Iron stand vertical clamp on left + vertical timer + straight vertical paper tape + heavy bob
    ground(44, 156, 156, 12) +
    `<rect x="64" y="150" width="44" height="6" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<line x1="86" y1="16" x2="86" y2="150" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="86" y1="42" x2="148" y2="42" stroke="var(--fg)" stroke-width="2.4"/>` +
    // Vertically mounted ticker timer (x=148..178, y=30..66)
    `<rect x="148" y="30" width="30" height="36" rx="3" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="20" y="21" class="kl" fill="var(--primary)">打点计时器（竖直安装）</text>` +
    // Straight vertical paper tape passing through x=163 from y=12 down to bob at y=118!
    `<rect x="159" y="12" width="8" height="106" fill="var(--card)" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<circle cx="163" cy="20" r="1.2" fill="var(--fg)"/>` +
    `<circle cx="163" cy="27" r="1.2" fill="var(--fg)"/>` +
    `<circle cx="163" cy="70" r="1.2" fill="var(--fg)"/>` +
    `<circle cx="163" cy="82" r="1.2" fill="var(--fg)"/>` +
    `<circle cx="163" cy="98" r="1.2" fill="var(--fg)"/>` +
    `<text x="174" y="84" class="kl" fill="var(--muted)">纸带</text>` +
    // Falling heavy bob at (151..175, y=118..146)
    `<rect x="151" y="118" width="24" height="26" rx="3" fill="var(--primary)"/>` +
    `<text x="182" y="135" class="lbl" fill="var(--primary)">重物 m</text>` +
    arrow("S041", 163, 146, 163, 166, "ok", 1.8) +
    // Right inset: zoomed horizontal paper tape strip showing O -> A -> B -> C with distance h!
    `<rect x="218" y="54" width="122" height="44" rx="4" fill="var(--card)" stroke="var(--muted)" stroke-width="1.3"/>` +
    `<text x="279" y="46" text-anchor="middle" class="kl" fill="var(--muted)">纸带点迹放大</text>` +
    `<circle cx="232" cy="72" r="2" fill="var(--fg)"/><text x="232" y="65" text-anchor="middle" font-size="9.5" fill="var(--fg)">O</text>` +
    `<circle cx="268" cy="72" r="2" fill="var(--fg)"/>` +
    `<circle cx="294" cy="72" r="2.2" fill="var(--err)"/><text x="294" y="65" text-anchor="middle" font-size="9.5" fill="var(--err)">P</text>` +
    `<circle cx="324" cy="72" r="2" fill="var(--fg)"/>` +
    dimLine("S041", 232, 82, 294, 82, "err", 1.2) +
    `<text x="263" y="94" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--err)">h = 0.50 m</text>`;
  return wrap("S041", 176, "重物自由落体法验证机械能守恒竖直装置与纸带图", body, ["ok", "err"], ["err"]);
})();

// S042 [仿真·测电动势与内阻] 修复刻度线刺穿 1.0/2.0 数字并补齐虚线坐标投影 (0,1.5) 与 (2.0,0.5)
SVGS.S042 = (() => {
  // Origin (58, 136): y=0 is 136, y=0.5 is 106, y=1.0 is 76, y=1.5 is 46.
  // x=0 is 58, x=1.0 is 158, x=2.0 is 258. Line from (58, 46) to (258, 106)!
  const body =
    arrow("S042", 58, 136, 58, 22, "fg", 1.4) +
    arrow("S042", 58, 136, 316, 136, "fg", 1.4) +
    `<text x="64" y="26" class="lbl">U/V</text>` +
    `<text x="312" y="152" class="lbl">I/A</text>` +
    `<text x="45" y="150" class="lbl">0</text>` +
    // Ticks & non-overlapping labels
    `<line x1="54" y1="46" x2="62" y2="46" stroke="var(--fg)" stroke-width="1.3"/><text x="48" y="50" text-anchor="end" class="lbl">1.5</text>` +
    `<line x1="54" y1="76" x2="62" y2="76" stroke="var(--fg)" stroke-width="1.3"/><text x="48" y="80" text-anchor="end" class="lbl">1.0</text>` +
    `<line x1="54" y1="106" x2="62" y2="106" stroke="var(--fg)" stroke-width="1.3"/><text x="48" y="110" text-anchor="end" class="lbl">0.5</text>` +
    `<line x1="158" y1="132" x2="158" y2="140" stroke="var(--fg)" stroke-width="1.3"/><text x="158" y="155" text-anchor="middle" class="lbl">1.0</text>` +
    `<line x1="258" y1="132" x2="258" y2="140" stroke="var(--fg)" stroke-width="1.3"/><text x="258" y="155" text-anchor="middle" class="lbl">2.0</text>` +
    // Dashed projections for (1.0, 1.0) and (2.0, 0.5)
    `<line x1="58" y1="76" x2="158" y2="76" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="158" y1="76" x2="158" y2="136" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="58" y1="106" x2="258" y2="106" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="258" y1="106" x2="258" y2="136" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    // U-I line & data dots
    `<line x1="58" y1="46" x2="258" y2="106" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<circle cx="58" cy="46" r="3.2" fill="var(--err)"/>` +
    `<circle cx="158" cy="76" r="3" fill="var(--primary)"/>` +
    `<circle cx="258" cy="106" r="3.2" fill="var(--err)"/>`;
  return wrap("S042", 172, "测量干电池电动势和内阻的 U-I 图像", body, ["fg"]);
})();

// S043 [仿真·测金属丝电阻率] 规范伏安法外接+限流变阻器电路，消除 Rp 文字重叠与开关缺失
SVGS.S043 = (() => {
  const body =
    // Top待测金属丝 Rx (x=104..204, y=46)
    `<line x1="62" y1="46" x2="104" y2="46" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="104" y="40" width="100" height="12" rx="2" fill="var(--warn)" fill-opacity="0.35" stroke="var(--warn)" stroke-width="1.8"/>` +
    `<text x="154" y="32" text-anchor="middle" class="kl" fill="var(--warn)">待测金属丝 Rₓ</text>` +
    `<line x1="204" y1="46" x2="298" y2="46" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Voltmeter V across Rx (x=86..222 at y=88)
    `<line x1="86" y1="46" x2="86" y2="88" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="222" y1="46" x2="222" y2="88" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="86" y1="88" x2="141" y2="88" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="167" y1="88" x2="222" y2="88" stroke="var(--fg)" stroke-width="1.4"/>` +
    meterCircle(154, 88, 13, "V", "var(--primary)") +
    `<circle cx="86" cy="46" r="2.3" fill="var(--fg)"/><circle cx="222" cy="46" r="2.3" fill="var(--fg)"/>` +
    // Right vertical branch: Ammeter A at (298, 92)
    `<line x1="298" y1="46" x2="298" y2="79" stroke="var(--fg)" stroke-width="1.6"/>` +
    meterCircle(298, 92, 13, "A", "var(--ok)") +
    `<line x1="298" y1="105" x2="298" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    // Bottom branch: E (x=96), closed switch S (x=142..168), rheostat Rp (x=204..268) cleanly wired via slider!
    `<line x1="62" y1="46" x2="62" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="62" y1="142" x2="90" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    batteryH(96, 142, "E") +
    `<line x1="102" y1="142" x2="138" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="140" cy="142" r="2.4" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<circle cx="168" cy="142" r="2.4" fill="var(--card)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="142" y1="141" x2="167" y2="136" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<text x="154" y="160" text-anchor="middle" class="lbl">S</text>` +
    `<line x1="170" y1="142" x2="204" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="204" y="135" width="60" height="14" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="234" y="164" text-anchor="middle" class="lbl" fill="var(--primary)">R<tspan dy="3" font-size="9">p</tspan></text>` +
    `<line x1="238" y1="122" x2="298" y2="122" stroke="var(--fg)" stroke-width="1.5"/>` +
    arrow("S043", 238, 122, 238, 134, "err", 1.6) +
    `<circle cx="298" cy="122" r="2.3" fill="var(--fg)"/>` +
    `<line x1="298" y1="122" x2="298" y2="142" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="24" y="182" class="kl" fill="var(--muted)">L = 1.00 m，直径 d = 0.500 mm，测得电阻 Rₓ = 5.0 Ω</text>`;
  return wrap("S043", 190, "伏安法测量金属丝电阻率实验电路图", body, ["err"]);
})();

// S044 [仿真·带电粒子偏转] 修复加速电场空框与偏转轨迹撞上 L 标签的问题，标清偏移量 y
SVGS.S044 = (() => {
  // Accelerating plates U1: vertical slotted plates at x=56 (-) and x=104 (+)
  // Deflecting plates U2: horizontal plates x=142..262 (L), yTop=48 (+), yBot=128 (-), center line y=88 (d=80px -> d/2=40px)
  // Since y = 6.25 mm < d/2 = 10 mm (y / (d/2) = 0.625 -> 25 px upward!), electron exits at (262, 88 - 25) = (262, 63), well below top plate y=48!
  const body =
    // Slotted accelerating plates U1
    `<line x1="56" y1="52" x2="56" y2="80" stroke="var(--fg)" stroke-width="2.6"/>` +
    `<line x1="56" y1="96" x2="56" y2="124" stroke="var(--fg)" stroke-width="2.6"/>` +
    `<line x1="104" y1="52" x2="104" y2="80" stroke="var(--primary)" stroke-width="2.6"/>` +
    `<line x1="104" y1="96" x2="104" y2="124" stroke="var(--primary)" stroke-width="2.6"/>` +
    `<text x="56" y="44" text-anchor="middle" class="lbl">−</text>` +
    `<text x="104" y="44" text-anchor="middle" class="lbl" fill="var(--primary)">+</text>` +
    dimLine("S044", 56, 138, 104, 138, "mut", 1.2) +
    `<text x="80" y="155" text-anchor="middle" class="kl" fill="var(--muted)">U₁ = 500 V</text>` +
    // Center axis y=88
    `<line x1="36" y1="88" x2="316" y2="88" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    // Deflecting plates U2 (x=142..262, y=48 and y=128)
    `<line x1="142" y1="48" x2="262" y2="48" stroke="var(--err)" stroke-width="3"/>` +
    `<line x1="142" y1="128" x2="262" y2="128" stroke="var(--primary)" stroke-width="3"/>` +
    `<text x="202" y="38" text-anchor="middle" class="kl" fill="var(--err)">+ 偏转电场 U₂ = 100 V</text>` +
    `<text x="202" y="143" text-anchor="middle" class="kl" fill="var(--primary)">−</text>` +
    dimLine("S044", 142, 154, 262, 154, "mut", 1.2) +
    `<text x="202" y="168" text-anchor="middle" class="kl" fill="var(--fg)">L = 0.05 m</text>` +
    dimLine("S044", 322, 48, 322, 128, "mut", 1.2) +
    `<text x="336" y="92" class="lbl">d</text>` +
    // Electron trajectory: straight along y=88 from x=46 to x=142, then true parabola to (262, 63), then tangent straight out
    `<circle cx="46" cy="88" r="3.6" fill="var(--ok)"/>` +
    `<text x="44" y="76" class="kl" fill="var(--ok)">e⁻</text>` +
    `<line x1="46" y1="88" x2="142" y2="88" stroke="var(--ok)" stroke-width="2"/>` +
    `<path d="M142 88 Q202 88 262 63" fill="none" stroke="var(--ok)" stroke-width="2.2"/>` +
    arrow("S044", 262, 63, 296, 48.8, "ok", 2) +
    // Deflection offset y at right edge x=262 (from y=88 to y=63)
    dimLine("S044", 276, 63, 276, 88, "err", 1.2) +
    `<text x="288" y="79" class="lbl" fill="var(--err)">y</text>`;
  return wrap("S044", 178, "电子经加速电场U1进入平行板偏转电场U2轨迹图", body, ["mut", "ok", "err"], ["mut", "err"]);
})();

// S046 [仿真·气体等压变化] 修复四面封死矩形气缸与反向箭头错误：改为右端开口气缸 + 自由移动活塞
SVGS.S046 = (() => {
  const body =
    // Right-open horizontal cylinder: left inner wall at x=82, top y=42, bottom y=126, open at x=286
    `<path d="M286 42 L82 42 L82 126 L286 126" fill="none" stroke="var(--fg)" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<rect x="83" y="43" width="139" height="82" fill="var(--primary-soft)"/>` +
    // Piston at x=222..234 sealing top-to-bottom + handle rod to right
    `<rect x="222" y="43" width="12" height="82" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="234" y1="84" x2="294" y2="84" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="294" y1="70" x2="294" y2="98" stroke="var(--fg)" stroke-width="3"/>` +
    `<text x="262" y="74" text-anchor="middle" class="kl" fill="var(--fg)">活塞</text>` +
    `<text x="152" y="82" text-anchor="middle" class="lbl" fill="var(--primary)">理想气体</text>` +
    `<text x="152" y="100" text-anchor="middle" class="kl" fill="var(--muted)">p₁, V₁, T₁</text>` +
    // Volume V1 span strictly from inner left wall x=82 to piston inner face x=222
    `<line x1="82" y1="126" x2="82" y2="148" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<line x1="222" y1="126" x2="222" y2="148" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    dimLine("S046", 82, 142, 222, 142, "err", 1.4) +
    `<text x="152" y="156" text-anchor="middle" class="lbl" fill="var(--err)">V₁</text>` +
    `<text x="24" y="174" class="kl" fill="var(--muted)">气缸导热良好且右端开口通大气，活塞无摩擦自由移动（等压升温）</text>`;
  return wrap("S046", 182, "右端开口气缸活塞等压升温膨胀示意图", body, ["err"], ["err"]);
})();

// =========================================================================
// 3. ELITE MOCK DIAGRAMS (M0352, M0502, M0825, M0892)
// =========================================================================

// M0352 [2025·雅礼中学月考] x-t 图中经 (0, 4 m) 和 (3 s, -2 m) 的倾斜直线（消除 PDF 预检缺图）
SVGS.M0352 = (() => {
  // Origin (0,0) at (78, 96). y scale: 1 m = 13 px -> +4 m at y=44, +2 m at y=70, -2 m at y=122.
  // x scale: 1 s = 62 px -> 1 s at 140, 2 s at 202 (x=0 intercept!), 3 s at 264!
  // Line passes cleanly through (78, 44) [t=0, x=4], (202, 96) [t=2, x=0], (264, 122) [t=3, x=-2]!
  const body =
    arrow("M0352", 78, 148, 78, 20, "fg", 1.4) +
    arrow("M0352", 56, 96, 316, 96, "fg", 1.4) +
    `<text x="84" y="26" class="lbl">x/m</text>` +
    `<text x="312" y="112" class="lbl">t/s</text>` +
    `<text x="67" y="110" class="lbl">0</text>` +
    // Ticks
    `<line x1="74" y1="44" x2="82" y2="44" stroke="var(--fg)" stroke-width="1.3"/><text x="68" y="48" text-anchor="end" class="lbl">4</text>` +
    `<line x1="74" y1="122" x2="82" y2="122" stroke="var(--fg)" stroke-width="1.3"/><text x="68" y="126" text-anchor="end" class="lbl">−2</text>` +
    `<line x1="202" y1="92" x2="202" y2="100" stroke="var(--fg)" stroke-width="1.3"/><text x="202" y="112" text-anchor="middle" class="kl" fill="var(--muted)">2</text>` +
    `<line x1="264" y1="92" x2="264" y2="100" stroke="var(--fg)" stroke-width="1.3"/><text x="264" y="88" text-anchor="middle" class="lbl">3</text>` +
    // Dashed projection for (3 s, -2 m)
    `<line x1="78" y1="122" x2="264" y2="122" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<line x1="264" y1="96" x2="264" y2="122" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    // Straight x-t line
    `<line x1="78" y1="44" x2="282" y2="129.5" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<circle cx="78" cy="44" r="3.4" fill="var(--err)"/>` +
    `<circle cx="264" cy="122" r="3.4" fill="var(--err)"/>`;
  return wrap("M0352", 164, "经过(0,4m)与(3s,-2m)的质点x-t图像", body, ["fg"]);
})();

// M0502 [2025·石家庄二中模拟] 双联图：振动图像 y-t (T=0.2 s) 与波形图 y-x (λ=0.6 m)（消除 PDF 预检缺图）
SVGS.M0502 = (() => {
  // Left graph: y-t with 1 cycle from x=36 to x=140 (T=0.2 s)
  // Right graph: y-x with 1 cycle from x=212 to x=316 (λ=0.6 m)
  const body =
    // Left: y-t
    arrow("M0502", 36, 134, 36, 26, "fg", 1.3) +
    arrow("M0502", 26, 84, 174, 84, "fg", 1.3) +
    `<text x="42" y="30" class="kl" fill="var(--fg)">y/cm</text>` +
    `<text x="166" y="76" class="kl" fill="var(--fg)">t/s</text>` +
    `<path d="M36 84 Q62 36 88 84 T140 84" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="88" y1="81" x2="88" y2="87" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<line x1="140" y1="81" x2="140" y2="87" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<text x="84" y="100" text-anchor="end" font-size="10" fill="var(--muted)">0.1</text>` +
    `<text x="142" y="100" text-anchor="start" font-size="10" font-weight="700" fill="var(--primary)">0.2</text>` +
    `<text x="98" y="154" text-anchor="middle" class="kl" fill="var(--primary)">振动图像 (T = 0.2 s)</text>` +
    // Right: y-x
    arrow("M0502", 212, 134, 212, 26, "fg", 1.3) +
    arrow("M0502", 202, 84, 350, 84, "fg", 1.3) +
    `<text x="218" y="30" class="kl" fill="var(--fg)">y/cm</text>` +
    `<text x="342" y="76" class="kl" fill="var(--fg)">x/m</text>` +
    `<path d="M212 84 Q238 36 264 84 T316 84" fill="none" stroke="var(--ok)" stroke-width="2.2"/>` +
    `<line x1="264" y1="81" x2="264" y2="87" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<line x1="316" y1="81" x2="316" y2="87" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<text x="260" y="100" text-anchor="end" font-size="10" fill="var(--muted)">0.3</text>` +
    `<text x="318" y="100" text-anchor="start" font-size="10" font-weight="700" fill="var(--ok)">0.6</text>` +
    `<text x="274" y="154" text-anchor="middle" class="kl" fill="var(--ok)">波形图 (λ = 0.6 m)</text>`;
  return wrap("M0502", 168, "振动图像y-t与机械波波形图y-x对照图", body, ["fg"]);
})();

// M0825 [2025·衡水中学模拟] 修复等势圆弧越界溢出与电场力 F 未沿径向电场线的错误
SVGS.M0825 = (() => {
  // Source charge Q at (54, 92). Keep all equipotential arcs strictly within viewBox (0..360, 0..180) using SVG <path> circular arcs!
  // Arcs centered at (54, 92) with r = 38, 72, 112, 156 spanning angles -42 deg to +42 deg (y stays strictly within 92 +- 104 -> 16..168!)
  function eqArc(r) {
    const a = (36 * Math.PI) / 180;
    const x1 = 54 + r * Math.cos(a);
    const y1 = 92 - r * Math.sin(a);
    const x2 = 54 + r * Math.cos(a);
    const y2 = 92 + r * Math.sin(a);
    return `<path d="M${fmt(x1)} ${fmt(y1)} A${r} ${r} 0 0 1 ${fmt(x2)} ${fmt(y2)}" fill="none" stroke="var(--primary)" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.8"/>`;
  }
  let radials = "";
  for (const deg of [-30, -15, 0, 15, 30]) {
    const rad = (deg * Math.PI) / 180;
    radials += `<line x1="${fmt(54 + 13 * Math.cos(rad))}" y1="${fmt(92 + 13 * Math.sin(rad))}" x2="${fmt(54 + 184 * Math.cos(rad))}" y2="${fmt(92 + 184 * Math.sin(rad))}" stroke="var(--muted)" stroke-width="1.2"/>`;
  }
  // Particle at P(166, 92) RIGHT ON THE 0-DEGREE RADIAL FIELD LINE!
  // Trajectory curves concave-right (repelled away from Q, or concave-left attracted toward Q):
  // Let trajectory pass through P(166, 92) curving RIGHT (concave side away from Q): M 224 148 Q 108 92 224 36 -> at t=0.5: x = 0.25*224 + 0.5*108 + 0.25*224 = 112 + 54 = 166, y = 92!!
  // Tangent at t=0.5: dx/dt = 224 - 224 = 0, dy/dt = 36 - 148 = -112 (strictly vertical upward v!), or tilted:
  // M 198 150 Q 118 92 246 34 -> at t=0.5: x = 0.25*(198+246) + 0.5*118 = 111 + 59 = 170, y = 0.25*184 + 46 = 92!!
  // At P(170, 92) (on the horizontal 0-deg radial line y=92!):
  //   - Tangent velocity v direction = (246 - 198, 34 - 150) = (48, -116) -> unit (0.382, -0.924) -> arrow (170,92) to (187, 51)!
  //   - Radial electric force F lies STRICTLY ALONG the radial field line y=92 pointing RIGHT (toward concave side!): (170,92) to (216, 92)!
  const body =
    radials +
    eqArc(42) + eqArc(78) + eqArc(116) + eqArc(156) +
    `<circle cx="54" cy="92" r="10" fill="var(--err)"/>` +
    `<text x="54" y="96" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">Q</text>` +
    `<path d="M198 150 Q118 92 246 34" fill="none" stroke="var(--warn)" stroke-width="2.5"/>` +
    `<circle cx="170" cy="92" r="4.2" fill="var(--warn)"/>` +
    arrow("M0825", 170, 92, 187, 51, "ok", 2.1) +
    `<text x="192" y="53" class="lbl" fill="var(--ok)">v</text>` +
    arrow("M0825", 170, 92, 218, 92, "err", 2.2) +
    `<text x="223" y="96" class="lbl" fill="var(--err)">F</text>` +
    `<text x="24" y="170" class="kl" fill="var(--muted)">实线为点电荷电场线，虚线为等差等势面，橙色曲线为粒子运动轨迹</text>`;
  return wrap("M0825", 180, "点电荷电场线、等差等势面与带电粒子弯曲轨迹示意图", body, ["ok", "err"]);
})();

// M0892 [2024·浙江名校联盟] 统一深浅色 CSS 变量与标准 360x180 视口
SVGS.M0892 = (() => {
  const body =
    `<circle cx="106" cy="88" r="62" fill="none" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<circle cx="106" cy="88" r="34" fill="var(--err)" fill-opacity="0.12" stroke="var(--err)" stroke-width="2"/>` +
    `<g fill="var(--err)" font-size="12.5" font-weight="700">` +
    `<text x="91" y="79">×</text><text x="113" y="79">×</text>` +
    `<text x="91" y="103">×</text><text x="113" y="103">×</text>` +
    `</g>` +
    // Optional reverse field dots in outer annulus
    `<circle cx="150" cy="64" r="2.4" fill="var(--ok)"/>` +
    `<circle cx="150" cy="112" r="2.4" fill="var(--ok)"/>` +
    `<circle cx="62" cy="64" r="2.4" fill="var(--ok)"/>` +
    `<circle cx="62" cy="112" r="2.4" fill="var(--ok)"/>` +
    `<text x="186" y="48" class="kl" fill="var(--primary)">大环（外环无磁场，</text>` +
    `<text x="186" y="65" class="kl" fill="var(--ok)">或含反向 · 磁场 Φ₂）</text>` +
    `<text x="186" y="96" class="kl" fill="var(--err)">小环（向里 × 磁场 Φ₁）</text>` +
    `<text x="186" y="126" class="lbl" fill="var(--fg)">Φ<tspan dy="3" font-size="9">合</tspan><tspan dy="-3"> = Φ₁ − Φ₂</tspan></text>` +
    `<text x="24" y="168" class="kl" fill="var(--muted)">同心大小闭合圆环穿过向里与向外磁感线的合磁通量对比</text>`;
  return wrap("M0892", 178, "同心大小圆环磁通量与反向磁场抵消示意图", body);
})();

// =========================================================================
// 4. APPLY UPGRADES, UNIQUIFY REMAINING MARKER IDS & FIX DATA DEFECTS
// =========================================================================
const questions = JSON.parse(fs.readFileSync(Q_PATH, "utf8"));

// Questions converted from degraded/cropped raster figAsset -> crisp vector figSvg
const CONVERTED_FROM_ASSET = new Set([
  "R012", "R013", "R014", "R015", "R016", "R017",
  "R025", "R102", "R106", "R107", "R114", "R139", "R141",
]);

let upgradedSvgCount = 0;
let convertedAssetCount = 0;
let uniquifiedKeptSvgCount = 0;
let dataFixedCount = 0;

for (const q of questions) {
  if (Object.prototype.hasOwnProperty.call(SVGS, q.id)) {
    q.figSvg = SVGS[q.id];
    upgradedSvgCount++;
    if (CONVERTED_FROM_ASSET.has(q.id) && q.figAsset) {
      delete q.figAsset;
      convertedAssetCount++;
    }
  } else if (typeof q.figSvg === "string" && q.figSvg.includes("<svg")) {
    // Uniquify marker IDs on kept S-questions (e.g. S009, S013, S014, S018, S020, S021, S028, S032, S036, S040, S045)
    // so zero marker IDs can ever collide globally across books.json & questions.json!
    let s = q.figSvg;
    const ids = [...s.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    for (const oldId of ids) {
      if (!oldId.startsWith(`m_q_${q.id}_`) && !oldId.startsWith(`q_${q.id}_`)) {
        const newId = `q_${q.id}_${oldId}`;
        s = s.split(`id="${oldId}"`).join(`id="${newId}"`);
        s = s.split(`url(#${oldId})`).join(`url(#${newId})`);
      }
    }
    if (s !== q.figSvg) {
      q.figSvg = s;
      uniquifiedKeptSvgCount++;
    }
  }

  // Fix verified question data defects:
  if (q.id === "R101") {
    // Stem asks BOTH (3) 有/无影响 and (4) R_x = ____ (in terms of I1, I2, U)
    q.ans = "（3）无；（4）U/(I₂−I₁)";
    dataFixedCount++;
  } else if (q.id === "R102") {
    // Supply standard 1-yuan coin mass m0 = 6.0 g required to obtain numerical 127 g
    if (!q.stem.includes("6.0")) {
      q.stem = q.stem.replace("已知每枚硬币质量为 m₀；", "已知每枚硬币质量为 m₀ = 6.0 g；");
      dataFixedCount++;
    }
  } else if (q.id === "R106") {
    // Fix inverted (1-λ)/(1+λ) in (1) and exact closed-form N-slap impulse in (2)
    q.ans = "（1）k=\\sqrt{\\frac{(1+\\lambda)h}{(1-\\lambda)H}}；（2）I=m\\sqrt{\\frac{2(1-\\lambda)g(H-h)(H^{N+1}-h^{N+1})}{h(H^{N}-h^{N})}}";
    q.exp = "（1）下降过程由牛顿第二定律 a_{下}=(1-\\lambda)g，落地速率满足 v_{下}^{2}=2(1-\\lambda)gH；反弹上升过程 a_{上}=(1+\\lambda)g，初速率满足 v_{上}^{2}=2(1+\\lambda)gh。故碰后与碰前速率之比 k=\\frac{v_{上}}{v_{下}}=\\sqrt{\\frac{(1+\\lambda)h}{(1-\\lambda)H}}。（2）首次反弹至 h_{0}=h 处，每次在最高点拍击赋予向下初速度 v_{0}=\\frac{I}{m}（初动能 E_{0}=\\frac{I^{2}}{2m}），则触地前 \\frac{1}{2}mv_{下,n}^{2}=E_{0}+(1-\\lambda)mgh_{n-1}，反弹后 (1+\\lambda)mgh_{n}=k^{2}[E_{0}+(1-\\lambda)mgh_{n-1}]。代入 k^{2}=\\frac{(1+\\lambda)h}{(1-\\lambda)H} 得递推关系 h_{n}=\\frac{h}{H}h_{n-1}+\\frac{h}{(1-\\lambda)H}\\cdot\\frac{I^{2}}{2m^{2}g}。经 N 次拍击由 h_{0}=h 恰好达 h_{N}=H，等比求和解得 I=m\\sqrt{\\frac{2(1-\\lambda)g(H-h)(H^{N+1}-h^{N+1})}{h(H^{N}-h^{N})}}。";
    dataFixedCount++;
  } else if (q.id === "R004") {
    if (q.exp.includes("\\Delta t} t 知")) {
      q.exp = q.exp.replace("\\Delta t} t 知", "\\Delta t} 知");
      dataFixedCount++;
    }
  }
}

fs.writeFileSync(Q_PATH, JSON.stringify(questions, null, 2) + "\n", "utf8");
console.log(
  `Upgraded ${upgradedSvgCount} question SVGs (${convertedAssetCount} converted from defective raster scans), uniquified ${uniquifiedKeptSvgCount} kept SVGs, fixed ${dataFixedCount} question data items.`
);
