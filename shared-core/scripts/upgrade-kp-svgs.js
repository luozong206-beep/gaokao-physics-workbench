"use strict";
/**
 * Textbook-grade KP SVG concept diagram generator & patcher (v7.0.2).
 * Conventions synthesized from open-source physics diagram libraries:
 *   - syed-nazmus-sakib/PhysDraw: exact trig incline/block/force vectors, hatched surfaces
 *   - liangdabiao/stem-illustration-skill (16-physics-schematic): IEC/ANSI circuits, optical rays
 *   - amv213/ComponentLibrary & ZaninDavide/patatrac: 2D lenses, prisms, connected bodies
 *   - janosh/diagrams: Bohr levels, Maxwell-Boltzmann, binding energy, scattering, wave packets
 *
 * Guarantees:
 *   - Strict valid XML (all text & attr chars escaped)
 *   - Globally unique, color-matched <marker> IDs (no context-stroke / auto-start-reverse for API 24 WebView)
 *   - Light & dark theme CSS vars only (matching stage-theme.css)
 *   - Idempotent: re-running produces identical books.json
 */
const fs = require("fs");
const path = require("path");

const BOOKS_PATH = path.resolve(__dirname, "..", "db", "books.json");

const escXml = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const COLOR_MAP = {
  pri: "var(--primary)",
  ok: "var(--ok)",
  err: "var(--err)",
  wrn: "var(--warn)",
  acc: "var(--accent)",
  mut: "var(--muted)",
  fg: "var(--fg)",
};

function fmt(n) {
  return Number(n).toFixed(1).replace(/\.0$/, "");
}

function markerDefs(uid, endColors = [], startColors = []) {
  const parts = [];
  for (const c of new Set(endColors)) {
    const col = COLOR_MAP[c] || c;
    parts.push(
      `<marker id="m_${uid}_${c}" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="6.5" refY="4" orient="auto"><path d="M0.5 1 L7 4 L0.5 7 z" fill="${col}"/></marker>`
    );
  }
  for (const c of new Set(startColors)) {
    const col = COLOR_MAP[c] || c;
    parts.push(
      `<marker id="ms_${uid}_${c}" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="1.5" refY="4" orient="auto"><path d="M7.5 1 L1 4 L7.5 7 z" fill="${col}"/></marker>`
    );
  }
  return parts.length ? `<defs>${parts.join("")}</defs>` : "";
}

function svgWrap(uid, h, aria, body, endColors = [], startColors = []) {
  return (
    `<svg class="kpfig" viewBox="0 0 360 ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escXml(aria)}">` +
    body +
    markerDefs(uid, endColors, startColors) +
    `</svg>`
  );
}

function titleText(s, y = 18) {
  return `<text x="14" y="${y}" class="lbl">${escXml(s)}</text>`;
}

function capText(s, y = 178) {
  return `<text x="14" y="${y}" class="kl" fill="var(--fg)">${escXml(s)}</text>`;
}

function hatchedLine(x1, y1, x2, y2, dir = "down", step = 10, len = 6) {
  const parts = [
    `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="var(--fg)" stroke-width="1.5"/>`,
  ];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = Math.hypot(dx, dy);
  if (L < 1) return parts.join("");
  const ux = dx / L;
  const uy = dy / L;
  const sgn = dir === "up" ? -1 : 1;
  for (let d = step * 0.5; d < L; d += step) {
    const px = x1 + ux * d;
    const py = y1 + uy * d;
    if (Math.abs(dy) < 0.01) {
      // horizontal ground or ceiling
      parts.push(
        `<line x1="${fmt(px)}" y1="${fmt(py)}" x2="${fmt(px - len * 0.7)}" y2="${fmt(py + sgn * len)}" stroke="var(--muted)" stroke-width="0.9" opacity="0.7"/>`
      );
    } else if (Math.abs(dx) < 0.01) {
      // vertical wall
      const ws = dir === "left" ? -1 : 1;
      parts.push(
        `<line x1="${fmt(px)}" y1="${fmt(py)}" x2="${fmt(px + ws * len)}" y2="${fmt(py + len * 0.7)}" stroke="var(--muted)" stroke-width="0.9" opacity="0.7"/>`
      );
    }
  }
  return parts.join("");
}

function arrow(uid, x1, y1, x2, y2, colorKey, width = 2.2, extra = "") {
  const col = COLOR_MAP[colorKey] || colorKey;
  return `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${col}" stroke-width="${width}" marker-end="url(#m_${uid}_${colorKey})"${extra}/>`;
}

function dimLine(uid, x1, y1, x2, y2, colorKey = "mut", width = 1.3) {
  const col = COLOR_MAP[colorKey] || colorKey;
  return `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${col}" stroke-width="${width}" marker-start="url(#ms_${uid}_${colorKey})" marker-end="url(#m_${uid}_${colorKey})"/>`;
}

function axes(uid, x0, y0, x1, y1, xLbl, yLbl, showOrigin = true) {
  let s =
    arrow(uid, x0, y0, x1, y0, "mut", 1.3) +
    arrow(uid, x0, y0, x0, y1, "mut", 1.3) +
    `<text x="${fmt(x1 - 2)}" y="${fmt(y0 + 14)}" text-anchor="end" class="lbl">${escXml(xLbl)}</text>` +
    `<text x="${fmt(x0 - 6)}" y="${fmt(y1 + 6)}" text-anchor="end" class="lbl">${escXml(yLbl)}</text>`;
  if (showOrigin) {
    s += `<text x="${fmt(x0 - 5)}" y="${fmt(y0 + 13)}" text-anchor="end" class="lbl">O</text>`;
  }
  return s;
}

function springUnitPath(length, coils = 6, amp = 7) {
  const lead = 8;
  const body = length - 2 * lead;
  const step = body / (coils * 2);
  let d = `M0 0 L${fmt(lead)} 0`;
  for (let i = 0; i < coils * 2; i++) {
    const x = lead + (i + 0.5) * step;
    const y = i % 2 === 0 ? -amp : amp;
    d += ` L${fmt(x)} ${fmt(y)}`;
  }
  d += ` L${fmt(length - lead)} 0 L${fmt(length)} 0`;
  return d;
}

function curvePath(fn, xStart, xEnd, steps = 48) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const x = xStart + ((xEnd - xStart) * i) / steps;
    pts.push(`${i === 0 ? "M" : "L"}${fmt(x)} ${fmt(fn(x))}`);
  }
  return pts.join(" ");
}

function wavyPhotonPath(x1, y1, x2, y2, waves = 5, amp = 4) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = Math.hypot(dx, dy);
  const ux = dx / L;
  const uy = dy / L;
  const nx = -uy;
  const ny = ux;
  const steps = waves * 8;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const env = i === 0 || i === steps ? 0 : Math.sin(Math.PI * t);
    const off = Math.sin(t * waves * 2 * Math.PI) * amp * Math.min(1, env * 4);
    pts.push(`${i === 0 ? "M" : "L"}${fmt(x1 + dx * t + nx * off)} ${fmt(y1 + dy * t + ny * off)}`);
  }
  return pts.join(" ");
}

function inclineParts(toeX, toeY, baseW, deg) {
  const rad = (deg * Math.PI) / 180;
  const apexX = toeX + baseW;
  const apexY = toeY - baseW * Math.tan(rad);
  const cornerX = apexX;
  const cornerY = toeY;
  // Unit vectors along slope (upslope) and outward normal (up-left)
  const ux = Math.cos(rad);
  const uy = -Math.sin(rad);
  const nx = -Math.sin(rad);
  const ny = -Math.cos(rad);
  return { rad, toeX, toeY, apexX, apexY, cornerX, cornerY, ux, uy, nx, ny };
}

function resistorRect(cx, cy, w, h, stroke = "var(--primary)", label = "R", lblColor = "var(--primary)") {
  return (
    `<rect x="${fmt(cx - w / 2)}" y="${fmt(cy - h / 2)}" width="${fmt(w)}" height="${fmt(h)}" fill="var(--card)" stroke="${stroke}" stroke-width="1.8"/>` +
    (label
      ? `<text x="${fmt(cx)}" y="${fmt(cy + 4)}" text-anchor="middle" class="kl" fill="${lblColor}" font-weight="700">${escXml(label)}</text>`
      : "")
  );
}

// =====================================================================
// Exact replacements keyed by `${kpId}|${slot}` where slot is "diagram" or `pf.${grp}[${idx}]`
// =====================================================================
const REPLACEMENTS = {};

// ---------------- BOOK 1: 必修一 ----------------

REPLACEMENTS["B1U1S1K1|pf.要点[0]"] = () => {
  const uid = "b1u1s1k1";
  const body =
    titleText("能不能看作质点，取决于所研究的问题") +
    // Left panel: Earth orbiting Sun -> point mass
    `<rect x="14" y="30" width="160" height="122" rx="10" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="94" y="47" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">研究地球公转</text>` +
    `<ellipse cx="94" cy="94" rx="58" ry="28" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `<circle cx="94" cy="94" r="10" fill="var(--warn)" opacity="0.9"/>` +
    `<text x="94" y="98" text-anchor="middle" class="kl" fill="var(--card)" font-size="9">太阳</text>` +
    `<circle r="3.6" fill="var(--primary)"><animateMotion dur="5s" repeatCount="indefinite" path="M152 94 A58 28 0 1 1 36 94 A58 28 0 1 1 152 94"/></circle>` +
    `<text x="94" y="141" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">直径 ≪ 轨道 → 可看作质点</text>` +
    // Right panel: Earth rotating -> NOT point mass
    `<rect x="186" y="30" width="160" height="122" rx="10" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="266" y="47" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">研究地球自转</text>` +
    `<line x1="252" y1="126" x2="280" y2="58" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="3 2"/>` +
    `<circle cx="266" cy="92" r="26" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<ellipse cx="266" cy="92" rx="26" ry="7" fill="none" stroke="var(--primary)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    `<path d="M244 82 Q266 72 288 82" fill="none" stroke="var(--err)" stroke-width="1.8" marker-end="url(#m_${uid}_err)"/>` +
    `<circle cx="290" cy="84" r="2.8" fill="var(--err)"/>` +
    `<text x="266" y="141" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">形状不可忽略 → 不能看作质点</text>` +
    capText("标准：不是看物体绝对大小，而是看形状大小对研究有无影响", 174);
  return svgWrap(uid, 188, "质点判断标准：公转与自转对比", body, ["err"]);
};

REPLACEMENTS["B1U1S1KX1|pf.要点[1]"] = () => {
  const uid = "b1u1s1kx1";
  const ticks = [0, 1, 2, 3, 4];
  const labels = ["0", "n−2", "n−1", "n", "n+1"];
  const tx = (i) => 42 + i * 68;
  let marks = "";
  for (let i = 0; i < ticks.length; i++) {
    const x = tx(i);
    marks +=
      `<line x1="${x}" y1="84" x2="${x}" y2="96" stroke="var(--fg)" stroke-width="1.6"/>` +
      `<text x="${x}" y="110" text-anchor="middle" class="lbl">${labels[i]}</text>`;
  }
  const body =
    titleText("时刻是数轴上的点，时间间隔是数轴上的线段") +
    arrow(uid, 26, 90, 338, 90, "mut", 1.6) +
    `<text x="338" y="106" text-anchor="end" class="lbl">t/s</text>` +
    marks +
    // Points for instants n-1, n, n+1
    `<circle cx="${tx(2)}" cy="90" r="4.5" fill="var(--err)"/>` +
    `<circle cx="${tx(3)}" cy="90" r="4.5" fill="var(--err)"/>` +
    `<circle cx="${tx(4)}" cy="90" r="4.5" fill="var(--err)"/>` +
    `<line x1="${tx(2)}" y1="84" x2="${tx(2)}" y2="56" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<line x1="${tx(3)}" y1="84" x2="${tx(3)}" y2="56" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<line x1="${tx(4)}" y1="84" x2="${tx(4)}" y2="56" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<text x="${tx(2)}" y="50" text-anchor="middle" class="kl" fill="var(--err)">第 n−1 秒末</text>` +
    `<text x="${tx(3)}" y="50" text-anchor="middle" class="kl" fill="var(--err)">第 n 秒末</text>` +
    `<text x="${tx(4)}" y="50" text-anchor="middle" class="kl" fill="var(--err)">第 n+1 秒末</text>` +
    // Interval bracket for 第 n 秒 (n-1 -> n)
    `<path d="M${tx(2)} 122 L${tx(2)} 130 L${tx(3)} 130 L${tx(3)} 122" fill="none" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="${(tx(2) + tx(3)) / 2}" y="146" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">第 n 秒内 (1 s)</text>` +
    // Interval bracket for 第 n+1 秒 (n -> n+1)
    `<path d="M${tx(3)} 122 L${tx(3)} 130 L${tx(4)} 130 L${tx(4)} 122" fill="none" stroke="var(--ok)" stroke-width="1.8"/>` +
    `<text x="${(tx(3) + tx(4)) / 2}" y="146" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">第 n+1 秒内 (1 s)</text>` +
    `<circle r="3.5" fill="var(--accent)"><animateMotion dur="4.2s" repeatCount="indefinite" path="M${tx(0)} 90 L${tx(4)} 90"/></circle>` +
    capText("第 n 秒末 ＝ 第 n+1 秒初（同一时刻）", 174);
  return svgWrap(uid, 188, "时刻与时间间隔数轴图", body, ["mut"]);
};

const parallelogramSvg = (uid) => {
  const body =
    titleText("矢量合成：平行四边形定则") +
    arrow(uid, 58, 150, 198, 150, "ok", 2.6) +
    `<text x="128" y="164" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">F₁</text>` +
    arrow(uid, 58, 150, 132, 68, "wrn", 2.6) +
    `<text x="80" y="102" class="kl" fill="var(--warn)" font-weight="700">F₂</text>` +
    `<line x1="198" y1="150" x2="272" y2="68" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="5 4"><animate attributeName="stroke-dashoffset" from="0" to="-18" dur="1.6s" repeatCount="indefinite"/></line>` +
    `<line x1="132" y1="68" x2="272" y2="68" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="5 4"><animate attributeName="stroke-dashoffset" from="0" to="-18" dur="1.6s" repeatCount="indefinite"/></line>` +
    arrow(uid, 58, 150, 272, 68, "pri", 2.8) +
    `<text x="180" y="96" class="kl" fill="var(--primary)" font-weight="700">F合</text>` +
    `<path d="M88 150 A30 30 0 0 0 78 128" fill="none" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<text x="94" y="139" class="lbl">θ</text>` +
    `<circle cx="58" cy="150" r="3.2" fill="var(--fg)"/>` +
    capText("合力范围：|F₁−F₂| ≤ F合 ≤ F₁+F₂，夹角 θ 越大合力越小", 184);
  return svgWrap(uid, 196, "平行四边形定则", body, ["ok", "wrn", "pri"]);
};

REPLACEMENTS["B1U1S1KX2|pf.要点[0]"] = () => parallelogramSvg("b1u1s1kx2");
REPLACEMENTS["B1U3S2K1|pf.规律[1]"] = () => parallelogramSvg("b1u3s2k1");

REPLACEMENTS["B1U1S2K1|pf.易错[0]"] = () => {
  const uid = "b1u1s2k1err";
  const body =
    titleText("匀速圆周运动：速率不变，速度方向时刻沿切线变化") +
    `<circle cx="122" cy="96" r="46" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="5 4"/>` +
    `<circle cx="122" cy="96" r="3" fill="var(--fg)"/>` +
    `<text x="112" y="108" class="lbl">O</text>` +
    // Rotating ball + STRICTLY TANGENTIAL clockwise arrow (+x at top)
    `<g><animateTransform attributeName="transform" type="rotate" from="0 122 96" to="360 122 96" dur="4.2s" repeatCount="indefinite"/>` +
    `<line x1="122" y1="50" x2="174" y2="50" stroke="var(--ok)" stroke-width="2.4" marker-end="url(#m_${uid}_ok)"/>` +
    `<circle cx="122" cy="50" r="6" fill="var(--primary)"/>` +
    `</g>` +
    `<text x="206" y="74" class="kl" fill="var(--ok)" font-weight="700">箭头长度不变（速率恒定）</text>` +
    `<text x="206" y="96" class="kl" fill="var(--err)" font-weight="700">方向时刻沿切线改变</text>` +
    arrow(uid, 206, 118, 244, 118, "ok", 2.2) +
    `<text x="252" y="122" class="lbl">切向速度 v</text>` +
    capText("速度是矢量，方向变了就是变速运动（变加速曲线运动）", 174);
  return svgWrap(uid, 188, "匀速圆周运动的切向速度变化", body, ["ok"]);
};

REPLACEMENTS["B1U1S2K2|pf.概念[0]"] = () => {
  const uid = "b1u1s2k2";
  // Upward-sloping v-t lines: a1 (solid primary) and a2 > a1 (dashed accent)
  const body =
    titleText("v-t 图像：斜率就是加速度 a = Δv/Δt") +
    axes(uid, 52, 148, 326, 36, "t", "v") +
    `<line x1="52" y1="136" x2="292" y2="56" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<line x1="52" y1="136" x2="210" y2="42" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="5 3"/>` +
    `<text x="216" y="47" class="kl" fill="var(--accent)" font-weight="700">a₂（更陡更大）</text>` +
    `<text x="296" y="60" class="kl" fill="var(--primary)" font-weight="700">a₁</text>` +
    // Slope triangle on a1: (112,116) -> (202,116) -> (202,86)
    `<line x1="112" y1="116" x2="202" y2="116" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    `<line x1="202" y1="116" x2="202" y2="86" stroke="var(--ok)" stroke-width="1.6" stroke-dasharray="3 2"/>` +
    `<text x="157" y="130" text-anchor="middle" class="lbl">Δt</text>` +
    `<text x="208" y="104" class="kl" fill="var(--ok)" font-weight="700">Δv</text>` +
    `<circle r="4" fill="var(--primary)"><animateMotion dur="3.4s" repeatCount="indefinite" path="M52 136 L292 56"/></circle>` +
    capText("斜率为正表示加速度沿正方向，斜率越大速度变化越快", 174);
  return svgWrap(uid, 186, "v-t 图像斜率表示加速度", body, ["mut"]);
};

REPLACEMENTS["B1U1S2K3|pf.规律[0]"] = () => {
  const uid = "b1u1s2k3";
  // t-axis in middle (y=102) to show positive area ABOVE and negative area BELOW
  const body =
    titleText("v-t 图像：图线与 t 轴围成的面积就是位移") +
    `<polygon points="52,102 82,56 162,56 208,102" fill="var(--ok)" opacity="0.22"/>` +
    `<polygon points="208,102 276,144 306,102" fill="var(--err)" opacity="0.22"/>` +
    axes(uid, 52, 102, 330, 34, "t", "v") +
    `<line x1="52" y1="102" x2="82" y2="56" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="82" y1="56" x2="162" y2="56" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="162" y1="56" x2="276" y2="144" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<line x1="276" y1="144" x2="306" y2="102" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<text x="122" y="84" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">+x₁（正向）</text>` +
    `<text x="266" y="122" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">−x₂（反向）</text>` +
    `<circle r="3.8" fill="var(--accent)"><animateMotion dur="4s" repeatCount="indefinite" path="M52 102 L82 56 L162 56 L276 144 L306 102"/></circle>` +
    capText("总位移 x = x₁ − x₂；总路程 s = x₁ + x₂", 174);
  return svgWrap(uid, 186, "v-t 图像正负面积表示位移", body, ["mut"]);
};

REPLACEMENTS["B1U2S2K1|pf.要点[2]"] = () => {
  const uid = "b1u2s2k1";
  const body =
    titleText("匀变速直线运动：梯形面积求位移 x = (v₀+v)t/2") +
    // True trapezoid DOWN to t-axis (y=146): (52,110) -> (268,52) -> (268,146) -> (52,146)
    `<polygon points="52,110 268,52 268,146 52,146" fill="var(--primary)" opacity="0.18"/>` +
    axes(uid, 52, 146, 326, 34, "t", "v") +
    `<line x1="52" y1="110" x2="268" y2="52" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<line x1="268" y1="52" x2="268" y2="146" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    // Midline at t/2 (x=160, y=81)
    `<line x1="52" y1="81" x2="268" y2="81" stroke="var(--ok)" stroke-width="1.6" stroke-dasharray="5 3"/>` +
    `<circle cx="160" cy="81" r="3.6" fill="var(--ok)"/>` +
    `<text x="46" y="114" text-anchor="end" class="lbl">v₀</text>` +
    `<text x="46" y="85" text-anchor="end" class="kl" fill="var(--ok)" font-weight="700">v̄</text>` +
    `<text x="46" y="56" text-anchor="end" class="lbl">v</text>` +
    `<text x="160" y="160" text-anchor="middle" class="lbl">t/2</text>` +
    `<text x="268" y="160" text-anchor="middle" class="lbl">t</text>` +
    `<line x1="160" y1="81" x2="160" y2="146" stroke="var(--ok)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<text x="214" y="118" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">面积 = 位移 x</text>` +
    capText("平均速度 v̄ = (v₀+v)/2 ＝ 中间时刻瞬时速度", 174);
  return svgWrap(uid, 186, "匀变速运动梯形面积求位移", body, ["mut"]);
};

REPLACEMENTS["B1U2S2K2|pf.概念[1]"] = () => {
  const uid = "b1u2s2k2";
  // Left: strobe free-fall 1:3:5; Right: symmetric vertical throw
  const body =
    titleText("自由落体（频闪 1:3:5）与竖直上抛（对称性）") +
    // Left box
    `<rect x="14" y="28" width="158" height="128" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="93" y="44" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">自由落体 (v₀=0, a=g↓)</text>` +
    `<line x1="56" y1="54" x2="56" y2="144" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 3"/>` +
    `<circle cx="56" cy="56" r="4.5" fill="var(--primary)"/>` +
    `<circle cx="56" cy="66" r="4.5" fill="var(--primary)"/>` +
    `<circle cx="56" cy="96" r="4.5" fill="var(--primary)"/>` +
    `<circle cx="56" cy="144" r="4.5" fill="var(--primary)"/>` +
    `<text x="70" y="64" class="lbl">1</text><text x="70" y="84" class="lbl">3</text><text x="70" y="124" class="lbl">5</text>` +
    arrow(uid, 118, 66, 118, 128, "err", 2.2) +
    `<text x="126" y="100" class="kl" fill="var(--err)" font-weight="700">g</text>` +
    // Right box
    `<rect x="188" y="28" width="158" height="128" rx="9" fill="var(--card-alt)" stroke="var(--accent)" stroke-width="1.2"/>` +
    `<text x="267" y="44" text-anchor="middle" class="kl" fill="var(--accent)" font-weight="700">竖直上抛（上下对称）</text>` +
    `<line x1="212" y1="142" x2="322" y2="142" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<path d="M236 142 L236 66 Q267 52 298 66 L298 142" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="4 3"/>` +
    `<circle cx="267" cy="59" r="4.5" fill="var(--err)"/>` +
    arrow(uid, 267, 64, 267, 94, "err", 2.0) +
    `<text x="275" y="88" class="kl" fill="var(--err)" font-weight="700">a=g</text>` +
    `<text x="267" y="53" text-anchor="middle" class="lbl">v=0</text>` +
    arrow(uid, 224, 134, 224, 98, "ok", 1.8) +
    `<text x="210" y="120" class="lbl">v₀</text>` +
    arrow(uid, 310, 98, 310, 134, "ok", 1.8) +
    `<text x="315" y="120" class="lbl">v₀</text>` +
    capText("最高点瞬间 v = 0，但重力仍在、a = g 向下，并非平衡态", 176);
  return svgWrap(uid, 190, "自由落体与竖直上抛对比", body, ["err", "ok"]);
};

REPLACEMENTS["B1U2SX3K2|pf.要点[1]"] = () => {
  const uid = "b1u2sx3k2";
  // A constant velocity: x_A(t) = 104 - 0.16*(t-52) -> at t=292, y=65.6
  // B accelerating from origin: y = 146 - 0.0018*(t-52)^2 -> meets A around t=236
  // Let's compute exact intersection: A line (52,102)->(292,70), slope=-32/240=-0.1333
  // B parabola y = 146 - a*(x-52)^2; at dx=170 (x=222): y_A = 102 - 22.67 = 79.33
  // a = (146-79.33)/170^2 = 0.002307
  const a = 66.67 / (170 * 170);
  const fB = (x) => 146 - a * Math.pow(x - 52, 2);
  const fA = (x) => 102 - (32 / 240) * (x - 52);
  const meetX = 222;
  const meetY = fA(meetX);
  // Equal slope point: 2*a*dx = 32/240 => dx = (32/240)/(2*a) = 28.9 px (wait too close)
  // Better: choose A slope steeper so equal-v occurs clearly at dx=100!
  // Let A: (52, 118) -> (292, 74), slope_A = -44/240 = -0.1833 (magnitude)
  // At dx=120 (x=172): slope_B = 2*a*120 = 0.1833 => a = 0.000764? Then at dx=220, drop = 37, doesn't cross.
  // So start B at (52,146), A at (52, 112), slope_A = -0.22 => y_A(52+dx) = 112 - 0.22*dx
  // Wait we just want B meeting A at x=228:
  const yA = (x) => 106 - 0.12 * (x - 52);
  const kB = (146 - yA(232)) / Math.pow(180, 2); // meets at x=232
  const yB = (x) => 146 - kB * Math.pow(x - 52, 2);
  const eqDx = 0.12 / (2 * kB); // where slopes match
  const eqX = 52 + eqDx;
  const body =
    titleText("追及相遇：x-t 图交点即相遇，切线平行即共速") +
    axes(uid, 52, 146, 326, 34, "t", "x") +
    `<line x1="52" y1="${fmt(yA(52))}" x2="300" y2="${fmt(yA(300))}" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<path d="${curvePath(yB, 52, 272, 36)}" fill="none" stroke="var(--ok)" stroke-width="2.2"/>` +
    `<text x="304" y="${fmt(yA(300) + 4)}" class="kl" fill="var(--primary)" font-weight="700">A</text>` +
    `<text x="276" y="${fmt(yB(272) + 2)}" class="kl" fill="var(--ok)" font-weight="700">B</text>` +
    `<circle cx="232" cy="${fmt(yA(232))}" r="4.5" fill="var(--warn)"/>` +
    `<text x="239" y="${fmt(yA(232) + 16)}" class="kl" fill="var(--warn)" font-weight="700">相遇</text>` +
    // Vertical dashed guide for max gap (equal velocity)
    `<line x1="${fmt(eqX)}" y1="${fmt(yA(eqX))}" x2="${fmt(eqX)}" y2="${fmt(yB(eqX))}" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<text x="${fmt(eqX)}" y="${fmt(yB(eqX) + 12)}" text-anchor="middle" class="kl" fill="var(--err)">共速(最远)</text>` +
    `<circle r="3.5" fill="var(--ok)"><animateMotion dur="3.6s" repeatCount="indefinite" path="${curvePath(yB, 52, 272, 24)}"/></circle>` +
    capText("交点表示同一时刻同一位置；斜率相等时相距最远/最近", 174);
  return svgWrap(uid, 186, "追及与相遇 x-t 图像", body, ["mut"]);
};

REPLACEMENTS["B1U2SX3K3|pf.要点[0]"] = () => {
  const uid = "b1u2sx3k3";
  const body =
    titleText("刹车陷阱：速度减为零后保持静止，不会反向加速") +
    axes(uid, 52, 126, 326, 32, "t", "v") +
    // Decelerates linearly to t_stop ON the t-axis (206, 126), then flat!
    `<polyline points="52,48 206,126 308,126" fill="none" stroke="var(--primary)" stroke-width="2.6"/>` +
    // Forbidden continuation below t-axis
    `<line x1="206" y1="126" x2="278" y2="162" stroke="var(--err)" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.8"/>` +
    `<text x="278" y="150" text-anchor="end" class="kl" fill="var(--err)">× 不倒车</text>` +
    `<circle cx="206" cy="126" r="4.5" fill="var(--ok)"/>` +
    `<text x="206" y="114" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">t停（v=0）</text>` +
    `<text x="46" y="52" text-anchor="end" class="lbl">v₀</text>` +
    `<circle r="4" fill="var(--accent)"><animateMotion dur="3.6s" repeatCount="indefinite" path="M52 48 L206 126 L308 126"/></circle>` +
    capText("先求停止时间 t停 = v₀/a；若 t > t停，代入 t停 计算位移", 174);
  return svgWrap(uid, 186, "刹车问题 v-t 图像", body, ["mut"]);
};

REPLACEMENTS["B1U3S1K1|pf.概念[1]"] = () => {
  const uid = "b1u3s1k1";
  const body =
    titleText("重力 G、支持力 N 与弹簧弹力 F弹") +
    hatchedLine(28, 120, 336, 120, "down") +
    hatchedLine(328, 66, 328, 120, "right") +
    // Block resting on ground
    `<rect x="118" y="84" width="64" height="36" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="150" y="106" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">m</text>` +
    // Spring attached to right face -> right wall
    `<g transform="translate(182, 102)"><path d="${springUnitPath(146, 7, 6)}" fill="none" stroke="var(--accent)" stroke-width="1.6"/></g>` +
    // Force vectors from CM / contact
    arrow(uid, 150, 102, 150, 156, "err", 2.2) +
    `<text x="158" y="152" class="kl" fill="var(--err)" font-weight="700">G</text>` +
    arrow(uid, 150, 120, 150, 44, "ok", 2.2) +
    `<text x="158" y="54" class="kl" fill="var(--ok)" font-weight="700">N</text>` +
    arrow(uid, 182, 102, 236, 102, "wrn", 2.4) +
    `<text x="210" y="91" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">F弹</text>` +
    capText("弹力垂直于接触面指向恢复形变方向；绳拉力沿绳收缩方向", 176);
  return svgWrap(uid, 188, "重力支持力与弹力示意图", body, ["err", "ok", "wrn"]);
};

REPLACEMENTS["B1U3S1K2|diagram"] = () => {
  const uid = "b1u3s1k2diag";
  const body =
    hatchedLine(20, 108, 340, 108, "down") +
    `<rect x="142" y="76" width="66" height="32" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="175" y="96" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">m</text>` +
    arrow(uid, 208, 92, 276, 92, "ok", 2.4) +
    `<text x="242" y="83" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">F（拉/运动趋势）</text>` +
    arrow(uid, 142, 104, 78, 104, "err", 2.4) +
    `<text x="108" y="95" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">f（阻碍相对运动）</text>` +
    `<text x="26" y="138" class="kl" fill="var(--fg)">静摩擦：0 ≤ f ≤ fₘₐₓ，随外力与运动状态变化</text>` +
    `<text x="26" y="156" class="kl" fill="var(--fg)">滑动摩擦：f = μN，方向与相对运动方向相反</text>`;
  return svgWrap(uid, 168, "摩擦力示意图", body, ["ok", "err"]);
};

REPLACEMENTS["B1U3S1K2|pf.要点[2]"] = () => {
  const uid = "b1u3s1k2pf";
  const body =
    titleText("先判相对静止还是相对滑动，再选静/滑动摩擦") +
    // Left: Static friction
    `<rect x="14" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="94" y="47" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">静摩擦（相对静止）</text>` +
    hatchedLine(28, 112, 160, 112, "down", 9, 5) +
    `<rect x="70" y="86" width="48" height="26" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.5"/>` +
    arrow(uid, 118, 99, 152, 99, "ok", 2.0) +
    `<text x="136" y="91" text-anchor="middle" class="kl" fill="var(--ok)">F</text>` +
    arrow(uid, 70, 108, 36, 108, "err", 2.0) +
    `<text x="52" y="100" text-anchor="middle" class="kl" fill="var(--err)">f静</text>` +
    `<text x="94" y="141" text-anchor="middle" class="kl" fill="var(--muted)">f静 = F（0 ≤ f静 ≤ fₘₐₓ）</text>` +
    // Right: Kinetic friction
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="266" y="47" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">滑动摩擦（相对滑动）</text>` +
    hatchedLine(200, 112, 332, 112, "down", 9, 5) +
    `<rect x="242" y="86" width="48" height="26" rx="3" fill="var(--primary-soft)" stroke="var(--err)" stroke-width="1.5"/>` +
    arrow(uid, 242, 74, 294, 74, "acc", 1.8) +
    `<text x="268" y="68" text-anchor="middle" class="kl" fill="var(--accent)">v相对 →</text>` +
    arrow(uid, 242, 108, 206, 108, "err", 2.2) +
    `<text x="224" y="100" text-anchor="middle" class="kl" fill="var(--err)">f滑</text>` +
    `<text x="266" y="141" text-anchor="middle" class="kl" fill="var(--muted)">f滑 = μN（与 v相对 反向）</text>` +
    capText("“静”指接触面间相对静止，物体本身可以对地运动", 174);
  return svgWrap(uid, 188, "静摩擦与滑动摩擦对比", body, ["ok", "err", "acc"]);
};

REPLACEMENTS["B1U3S2K1|pf.规律[0]"] = () => {
  const uid = "b1u3s2k1n3";
  const body =
    titleText("牛顿第三定律：A 推 B 的同时，B 也推 A") +
    hatchedLine(32, 128, 328, 128, "down") +
    // Two touching blocks A & B at x=180
    `<rect x="114" y="74" width="66" height="54" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="147" y="106" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700" font-size="13">A</text>` +
    `<rect x="180" y="74" width="66" height="54" rx="4" fill="var(--card-alt)" stroke="var(--ok)" stroke-width="1.8"/>` +
    `<text x="213" y="106" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700" font-size="13">B</text>` +
    // Forces drawn clearly ABOVE blocks from contact plane x=180
    arrow(uid, 180, 56, 258, 56, "err", 2.4) +
    `<text x="222" y="47" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">F（A 对 B）</text>` +
    arrow(uid, 180, 56, 102, 56, "wrn", 2.4) +
    `<text x="138" y="47" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">F′（B 对 A）</text>` +
    `<line x1="180" y1="50" x2="180" y2="74" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    capText("等大、反向、共线、异体（作用在两个物体上，不能抵消）", 174);
  return svgWrap(uid, 188, "作用力与反作用力示意图", body, ["err", "wrn"]);
};

REPLACEMENTS["B1U3SX3K1|pf.要点[0]"] = () => {
  const uid = "b1u3sx3k1";
  // PhysDraw-exact inclined plane geometry: theta = 28 deg
  const g = inclineParts(68, 146, 196, 28);
  const cx = 172;
  // Block center sitting flush on slope (half-height = 13 along outward normal)
  const t = (cx - g.toeX) / (g.apexX - g.toeX);
  const sx = g.toeX + t * (g.apexX - g.toeX);
  const sy = g.toeY + t * (g.apexY - g.toeY);
  const bx = sx + g.nx * 13;
  const by = sy + g.ny * 13;
  const G = 52;
  const G1 = G * Math.sin(g.rad);
  const G2 = G * Math.cos(g.rad);
  const gx2 = bx;
  const gy2 = by + G; // STRICTLY VERTICAL!
  const nx2 = bx + g.nx * G2;
  const ny2 = by + g.ny * G2;
  const fx2 = bx + g.ux * 36;
  const fy2 = by + g.uy * 36;
  const g1x = bx - g.ux * G1;
  const g1y = by - g.uy * G1;
  const g2x = bx - g.nx * G2;
  const g2y = by - g.ny * G2;

  const body =
    titleText("斜面受力分析：先重力、再弹力与摩擦，可正交分解") +
    // Wedge & hatched ground
    `<polygon points="${fmt(g.toeX)},${fmt(g.toeY)} ${fmt(g.cornerX)},${fmt(g.cornerY)} ${fmt(g.apexX)},${fmt(g.apexY)}" fill="var(--card-alt)" stroke="var(--fg)" stroke-width="1.5"/>` +
    hatchedLine(40, g.toeY, 290, g.toeY, "down") +
    // Angle arc theta at toe
    `<path d="M${fmt(g.toeX + 34)} ${fmt(g.toeY)} A34 34 0 0 0 ${fmt(g.toeX + 34 * g.ux)} ${fmt(g.toeY + 34 * g.uy)}" fill="none" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<text x="${fmt(g.toeX + 42)}" y="${fmt(g.toeY - 7)}" class="lbl">θ</text>` +
    // Rotated block flush with slope
    `<g transform="translate(${fmt(bx)},${fmt(by)}) rotate(-28)">` +
    `<rect x="-22" y="-13" width="44" height="26" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `</g>` +
    // Dashed gravity decomposition rectangle
    `<line x1="${fmt(bx)}" y1="${fmt(by)}" x2="${fmt(g1x)}" y2="${fmt(g1y)}" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="3 2"/>` +
    `<line x1="${fmt(bx)}" y1="${fmt(by)}" x2="${fmt(g2x)}" y2="${fmt(g2y)}" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="3 2"/>` +
    `<line x1="${fmt(g1x)}" y1="${fmt(g1y)}" x2="${fmt(gx2)}" y2="${fmt(gy2)}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 2"/>` +
    `<line x1="${fmt(g2x)}" y1="${fmt(g2y)}" x2="${fmt(gx2)}" y2="${fmt(gy2)}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 2"/>` +
    // True vertical G, perpendicular N, upslope f
    arrow(uid, bx, by, gx2, gy2, "err", 2.4) +
    arrow(uid, bx, by, nx2, ny2, "ok", 2.3) +
    arrow(uid, bx, by, fx2, fy2, "wrn", 2.3) +
    `<circle cx="${fmt(bx)}" cy="${fmt(by)}" r="2.6" fill="var(--fg)"/>` +
    `<text x="${fmt(gx2 + 6)}" y="${fmt(gy2 - 2)}" class="kl" fill="var(--err)" font-weight="700">G</text>` +
    `<text x="${fmt(nx2 - 14)}" y="${fmt(ny2 + 4)}" class="kl" fill="var(--ok)" font-weight="700">N</text>` +
    `<text x="${fmt(fx2 + 4)}" y="${fmt(fy2 - 4)}" class="kl" fill="var(--warn)" font-weight="700">f</text>` +
    `<text x="${fmt(g1x - 36)}" y="${fmt(g1y + 12)}" class="lbl" fill="var(--accent)">mg sinθ</text>` +
    `<text x="278" y="88" class="kl" fill="var(--fg)">N = mg cosθ</text>` +
    `<text x="278" y="106" class="kl" fill="var(--fg)">G₁ = mg sinθ</text>` +
    capText("重力 G 竖直向下，N 垂直斜面向上，f 沿斜面阻碍相对滑动", 180);
  return svgWrap(uid, 192, "斜面上物体受力分析与重力分解", body, ["err", "ok", "wrn"]);
};

REPLACEMENTS["B1U3SX3K2|pf.要点[0]"] = () => {
  const uid = "b1u3sx3k2";
  const body =
    titleText("两力合成范围：合力夹在 |F₁−F₂| 与 F₁+F₂ 之间") +
    `<line x1="68" y1="142" x2="296" y2="142" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="68" y1="142" x2="68" y2="48" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    // Parallelogram dashed sides
    `<line x1="184" y1="142" x2="246" y2="74" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    `<line x1="130" y1="74" x2="246" y2="74" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    // Angle arc
    `<path d="M98 142 A30 30 0 0 0 88 120" fill="none" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<text x="103" y="131" class="lbl">θ</text>` +
    arrow(uid, 68, 142, 184, 142, "pri", 2.4) +
    `<text x="188" y="156" class="kl" fill="var(--primary)" font-weight="700">F₁</text>` +
    arrow(uid, 68, 142, 130, 74, "acc", 2.4) +
    `<text x="116" y="68" class="kl" fill="var(--accent)" font-weight="700">F₂</text>` +
    arrow(uid, 68, 142, 246, 74, "wrn", 2.6) +
    `<text x="252" y="72" class="kl" fill="var(--warn)" font-weight="700">F合</text>` +
    `<circle cx="68" cy="142" r="3" fill="var(--fg)"/>` +
    capText("θ=0° 时最大 (F₁+F₂)；θ=180° 时最小 |F₁−F₂|", 178);
  return svgWrap(uid, 190, "两力合成范围与平行四边形", body, ["pri", "acc", "wrn"]);
};

REPLACEMENTS["B1U3SX3K3|pf.要点[1]"] = () => {
  const uid = "b1u3sx3k3";
  // Classic textbook f-F friction curve!
  const body =
    titleText("外力增大过程：静摩擦突变到滑动摩擦 (f-F 图)") +
    axes(uid, 52, 146, 326, 34, "外力 F", "摩擦力 f") +
    // Static stage: 45 deg line (52,146) -> (164, 52)
    `<line x1="52" y1="146" x2="164" y2="52" stroke="var(--primary)" stroke-width="2.6"/>` +
    // Vertical drop to kinetic friction level y=70
    `<line x1="164" y1="52" x2="164" y2="70" stroke="var(--err)" stroke-width="2" stroke-dasharray="3 2"/>` +
    // Kinetic horizontal line
    `<line x1="164" y1="70" x2="312" y2="70" stroke="var(--ok)" stroke-width="2.6"/>` +
    `<circle cx="164" cy="52" r="4" fill="var(--err)"/>` +
    `<text x="164" y="43" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">fₘₐₓ</text>` +
    `<line x1="52" y1="70" x2="164" y2="70" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<text x="47" y="74" text-anchor="end" class="lbl">μN</text>` +
    `<text x="96" y="90" text-anchor="end" class="kl" fill="var(--primary)" font-weight="700">静摩擦 f=F</text>` +
    `<text x="242" y="62" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">滑动摩擦 f=μN（略小于 fₘₐₓ）</text>` +
    `<line x1="164" y1="70" x2="164" y2="146" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<text x="164" y="160" text-anchor="middle" class="lbl">刚要滑动</text>` +
    capText("突变点需重新判断静/动类型与相对运动方向", 176);
  return svgWrap(uid, 188, "摩擦力随外力变化的 f-F 图像", body, ["mut"]);
};

REPLACEMENTS["B1U3SX3KD1|pf.条件[0]"] = () => {
  const uid = "b1u3sx3kd1";
  // Left: Ceiling + two strings meeting at knot O + hanging mass
  // Right: Closed force triangle (T1 + T2 + G = 0)
  const body =
    titleText("三力平衡：必共点，矢量首尾相连构成闭合三角形") +
    hatchedLine(26, 36, 184, 36, "up") +
    `<line x1="48" y1="36" x2="108" y2="92" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="168" y1="36" x2="108" y2="92" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="108" y1="92" x2="108" y2="112" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<rect x="92" y="112" width="32" height="22" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.6"/>` +
    arrow(uid, 108, 92, 66, 53, "ok", 2.2) +
    `<text x="58" y="76" class="kl" fill="var(--ok)" font-weight="700">T₁</text>` +
    arrow(uid, 108, 92, 150, 53, "wrn", 2.2) +
    `<text x="148" y="76" class="kl" fill="var(--warn)" font-weight="700">T₂</text>` +
    arrow(uid, 108, 123, 108, 158, "err", 2.2) +
    `<text x="115" y="156" class="kl" fill="var(--err)" font-weight="700">G</text>` +
    `<circle cx="108" cy="92" r="3" fill="var(--fg)"/>` +
    // Closed triangle on right
    `<text x="274" y="42" text-anchor="middle" class="kl" fill="var(--muted)" font-weight="700">闭合矢量三角形</text>` +
    arrow(uid, 240, 56, 240, 140, "err", 2.2) +
    arrow(uid, 240, 140, 312, 98, "wrn", 2.2) +
    arrow(uid, 312, 98, 240, 56, "ok", 2.2) +
    `<text x="227" y="102" class="kl" fill="var(--err)" font-weight="700">G</text>` +
    `<text x="284" y="130" class="kl" fill="var(--warn)" font-weight="700">T₂</text>` +
    `<text x="284" y="72" class="kl" fill="var(--ok)" font-weight="700">T₁</text>` +
    capText("任意两力的合力与第三力等大、反向、共线", 176);
  return svgWrap(uid, 188, "共点力三力平衡与闭合三角形", body, ["ok", "wrn", "err"]);
};

REPLACEMENTS["B1U4S1K1|diagram"] = () => {
  const uid = "b1u4s1k1diag";
  const body =
    `<text x="180" y="24" text-anchor="middle" class="key">F合 = ma（加速度方向与合力同向）</text>` +
    hatchedLine(24, 118, 336, 118, "down") +
    `<rect x="148" y="84" width="58" height="34" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="177" y="105" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">m</text>` +
    arrow(uid, 206, 101, 282, 101, "ok", 2.4) +
    `<text x="246" y="92" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">F</text>` +
    arrow(uid, 148, 109, 86, 109, "err", 2.2) +
    `<text x="116" y="100" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">f</text>` +
    arrow(uid, 177, 118, 177, 158, "acc", 2.0) +
    `<text x="185" y="156" class="kl" fill="var(--accent)" font-weight="700">G</text>` +
    arrow(uid, 177, 84, 177, 42, "pri", 2.0) +
    `<text x="185" y="52" class="kl" fill="var(--primary)" font-weight="700">N</text>` +
    arrow(uid, 212, 68, 266, 68, "wrn", 2.0) +
    `<text x="239" y="60" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">a</text>`;
  return svgWrap(uid, 174, "牛顿第二定律受力图", body, ["ok", "err", "acc", "pri", "wrn"]);
};

REPLACEMENTS["B1U4S1K1|pf.概念[0]"] = () => {
  const uid = "b1u4s1k1pf";
  const body =
    titleText("牛顿第一、二定律：力是改变运动状态的原因") +
    `<rect x="14" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="94" y="47" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">不受力 / F合 = 0</text>` +
    hatchedLine(28, 114, 160, 114, "down", 9, 5) +
    `<rect x="66" y="88" width="42" height="26" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.5"/>` +
    arrow(uid, 66, 72, 128, 72, "ok", 2.0) +
    `<text x="97" y="66" text-anchor="middle" class="kl" fill="var(--ok)">v 恒定（或 0）</text>` +
    `<text x="94" y="140" text-anchor="middle" class="kl" fill="var(--muted)">保持静止或匀速直线</text>` +
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="266" y="47" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">受合力 F合 ≠ 0</text>` +
    hatchedLine(200, 114, 332, 114, "down", 9, 5) +
    `<rect x="228" y="88" width="42" height="26" rx="3" fill="var(--primary-soft)" stroke="var(--err)" stroke-width="1.5"/>` +
    arrow(uid, 270, 101, 318, 101, "err", 2.4) +
    `<text x="294" y="92" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">F合</text>` +
    arrow(uid, 240, 72, 304, 72, "wrn", 2.0) +
    `<text x="272" y="66" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">a = F合/m</text>` +
    `<text x="266" y="140" text-anchor="middle" class="kl" fill="var(--muted)">速度随时间不断改变</text>` +
    capText("质量 m 是惯性大小的唯一量度，与速度大小无关", 176);
  return svgWrap(uid, 188, "牛顿第一和第二定律对比", body, ["ok", "err", "wrn"]);
};

REPLACEMENTS["B1U4S2K1|pf.原理[0]"] = () => {
  const uid = "b1u4s2k1";
  const body =
    titleText("控制变量法探究 a 与 F、m 的关系") +
    // Left graph: a-F
    `<text x="92" y="37" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">保持 M 不变：a ∝ F</text>` +
    axes(uid, 32, 142, 160, 44, "F", "a") +
    `<line x1="32" y1="142" x2="144" y2="54" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<text x="116" y="102" class="lbl" fill="var(--primary)">斜率=1/M</text>` +
    // Right graph: a-1/M
    `<text x="270" y="37" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">保持 F 不变：a ∝ 1/M</text>` +
    axes(uid, 204, 142, 336, 44, "1/M", "a") +
    `<line x1="204" y1="142" x2="318" y2="54" stroke="var(--ok)" stroke-width="2.4"/>` +
    `<text x="288" y="102" class="lbl" fill="var(--ok)">斜率=F</text>` +
    capText("须平衡摩擦力，且满足砝码质量 m ≪ 小车质量 M", 176);
  return svgWrap(uid, 188, "控制变量法探究加速度图像", body, ["mut"]);
};

REPLACEMENTS["B1U4SX3K1|pf.要点[0]"] = () => {
  const uid = "b1u4sx3k1";
  const body =
    titleText("瞬时性问题：剪断瞬间，轻绳可突变，弹簧不能突变") +
    hatchedLine(24, 38, 168, 38, "up") +
    hatchedLine(196, 38, 336, 38, "up") +
    // Left: string cut
    `<line x1="96" y1="38" x2="96" y2="70" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<line x1="96" y1="80" x2="96" y2="104" stroke="var(--fg)" stroke-width="1.8" stroke-dasharray="3 2"/>` +
    `<line x1="82" y1="75" x2="110" y2="75" stroke="var(--err)" stroke-width="1.8"/>` +
    `<text x="116" y="79" class="kl" fill="var(--err)" font-weight="700">剪断</text>` +
    `<circle cx="96" cy="116" r="12" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.6"/>` +
    `<text x="96" y="148" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">轻绳：T 瞬间 → 0</text>` +
    // Right: vertical spring
    `<g transform="translate(266, 38) rotate(90)"><path d="${springUnitPath(66, 6, 7)}" fill="none" stroke="var(--accent)" stroke-width="1.8"/></g>` +
    `<circle cx="266" cy="116" r="12" fill="var(--primary-soft)" stroke="var(--accent)" stroke-width="1.6"/>` +
    arrow(uid, 266, 104, 266, 76, "ok", 2.0) +
    `<text x="275" y="92" class="kl" fill="var(--ok)" font-weight="700">F弹不变</text>` +
    `<text x="266" y="148" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">弹簧：形变需时间，不突变</text>` +
    capText("技巧：剪断前先算弹簧弹力，剪断瞬间该弹力大小方向保留", 176);
  return svgWrap(uid, 188, "轻绳与弹簧瞬时性对比", body, ["ok"]);
};

REPLACEMENTS["B1U4SX3K2|pf.要点[0]"] = () => {
  const uid = "b1u4sx3k2";
  const body =
    titleText("连接体：整体法求加速度 a，隔离法求内力 T") +
    // Left: Whole system dashed envelope
    hatchedLine(16, 118, 174, 118, "down", 9, 5) +
    `<rect x="24" y="66" width="122" height="58" rx="8" fill="none" stroke="var(--primary)" stroke-width="1.6" stroke-dasharray="5 3"/>` +
    `<rect x="34" y="84" width="38" height="34" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.5"/>` +
    `<text x="53" y="105" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">A</text>` +
    `<line x1="72" y1="101" x2="98" y2="101" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<rect x="98" y="84" width="38" height="34" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.5"/>` +
    `<text x="117" y="105" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">B</text>` +
    arrow(uid, 136, 101, 174, 101, "ok", 2.2) +
    `<text x="160" y="92" class="kl" fill="var(--ok)" font-weight="700">F</text>` +
    `<text x="90" y="54" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">整体法：F=(mA+mB)a</text>` +
    // Right: Isolated A
    hatchedLine(196, 118, 344, 118, "down", 9, 5) +
    `<rect x="226" y="84" width="46" height="34" rx="3" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.8"/>` +
    `<text x="249" y="105" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">A</text>` +
    arrow(uid, 272, 101, 326, 101, "wrn", 2.4) +
    `<text x="302" y="91" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">T</text>` +
    `<text x="270" y="54" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">隔离 A：T = mA·a</text>` +
    capText("共加速度时先整体求 a，求绳拉力/弹力时必须隔离", 176);
  return svgWrap(uid, 188, "连接体整体法与隔离法", body, ["ok", "wrn"]);
};

// ---------------- BOOK 2: 必修二 ----------------

REPLACEMENTS["B2U1S1K1|pf.条件[0]"] = () => {
  const uid = "b2u1s1k1";
  // Single smooth concave-down curve: M44 138 Q180 26 316 138
  // At t=0.35: P = (1-t)^2*(44,138) + 2t(1-t)*(180,26) + t^2*(316,138)
  const t = 0.32;
  const mt = 1 - t;
  const px = mt * mt * 44 + 2 * t * mt * 180 + t * t * 316;
  const py = mt * mt * 138 + 2 * t * mt * 26 + t * t * 138;
  // Tangent vector dB/dt = 2(1-t)(P1-P0) + 2t(P2-P1)
  const tx = 2 * mt * (180 - 44) + 2 * t * (316 - 180);
  const ty = 2 * mt * (26 - 138) + 2 * t * (138 - 26);
  const tL = Math.hypot(tx, ty);
  const vx = px + (tx / tL) * 62;
  const vy = py + (ty / tL) * 62;
  // Net force strictly toward concave (inside/below) side!
  const fx = px + 26;
  const fy = py + 50;
  const body =
    titleText("曲线运动条件：合力 F合 与速度 v 不共线") +
    `<path d="M44 138 Q180 26 316 138" fill="none" stroke="var(--primary)" stroke-width="2" stroke-dasharray="5 4"/>` +
    arrow(uid, px, py, vx, vy, "ok", 2.4) +
    `<text x="${fmt(vx + 6)}" y="${fmt(vy + 2)}" class="kl" fill="var(--ok)" font-weight="700">v（切线）</text>` +
    arrow(uid, px, py, fx, fy, "err", 2.4) +
    `<text x="${fmt(fx + 6)}" y="${fmt(fy + 4)}" class="kl" fill="var(--err)" font-weight="700">F合（指向凹侧）</text>` +
    `<circle cx="${fmt(px)}" cy="${fmt(py)}" r="5" fill="var(--accent)"/>` +
    `<circle r="3.6" fill="var(--primary)"><animateMotion dur="3.6s" repeatCount="indefinite" path="M44 138 Q180 26 316 138"/></circle>` +
    `<text x="180" y="138" text-anchor="middle" class="lbl" fill="var(--muted)">凹侧（轨迹弯向合力一侧）</text>` +
    capText("轨迹永远夹在速度 v 与合力 F合 之间，并向 F合 一侧弯曲", 174);
  return svgWrap(uid, 188, "曲线运动条件：合力与速度不共线", body, ["ok", "err"]);
};

REPLACEMENTS["B2U1S1K2|diagram"] = () => {
  const uid = "b2u1s1k2diag";
  const pathD = curvePath((x) => 34 + 0.00205 * (x - 44) * (x - 44), 44, 290, 28);
  const body =
    arrow(uid, 44, 34, 330, 34, "mut", 1.3) +
    arrow(uid, 44, 34, 44, 166, "mut", 1.3) +
    `<text x="330" y="26" text-anchor="end" class="lbl">x</text>` +
    `<text x="30" y="164" class="lbl">y</text>` +
    `<path d="${pathD}" fill="none" stroke="var(--primary)" stroke-width="2" stroke-dasharray="5 4"/>` +
    `<circle r="5" fill="var(--accent)"><animateMotion dur="3s" repeatCount="indefinite" path="${pathD}"/></circle>` +
    arrow(uid, 44, 34, 114, 34, "ok", 2.4) +
    `<text x="79" y="26" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">v₀</text>` +
    `<line x1="290" y1="34" x2="290" y2="158" stroke="var(--err)" stroke-width="1.3" stroke-dasharray="3 2"/>` +
    `<text x="298" y="98" class="kl" fill="var(--err)" font-weight="700">h=½gt²</text>` +
    `<text x="168" y="24" text-anchor="middle" class="lbl">水平匀速：x = v₀t</text>` +
    capText("竖直自由落体：y = ½gt²；飞行时间仅由高度 h 决定", 180);
  return svgWrap(uid, 192, "平抛运动分解示意图", body, ["mut", "ok"]);
};

REPLACEMENTS["B2U1S1K2|pf.原理[0]"] = () => {
  const uid = "b2u1s1k2pf";
  // Exact downward parabola: y = 44 + 0.0022*(x-48)^2
  const a = 0.0021;
  const f = (x) => 44 + a * (x - 48) * (x - 48);
  const pathD = curvePath(f, 48, 286, 30);
  const px = 172;
  const py = f(px); // 44 + 0.0021*124^2 = 76.29
  const vx = 52;
  const vy = 2 * a * (px - 48) * vx; // exact tangent vertical component!
  const body =
    titleText("平抛速度合成：任意时刻 v 由水平 v₀ 与竖直 gt 合成") +
    `<path d="${pathD}" fill="none" stroke="var(--primary)" stroke-width="2" stroke-dasharray="5 4"/>` +
    arrow(uid, 48, 44, 100, 44, "ok", 2.0) +
    `<text x="74" y="37" text-anchor="middle" class="lbl" fill="var(--ok)">v₀</text>` +
    // Velocity triangle at P on parabola
    arrow(uid, px, py, px + vx, py, "ok", 2.2) +
    `<text x="${fmt(px + vx + 4)}" y="${fmt(py + 4)}" class="kl" fill="var(--ok)" font-weight="700">v₀</text>` +
    arrow(uid, px, py, px, py + vy, "err", 2.2) +
    `<text x="${fmt(px - 18)}" y="${fmt(py + vy / 2 + 4)}" class="kl" fill="var(--err)" font-weight="700">gt</text>` +
    `<line x1="${fmt(px + vx)}" y1="${fmt(py)}" x2="${fmt(px + vx)}" y2="${fmt(py + vy)}" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    `<line x1="${fmt(px)}" y1="${fmt(py + vy)}" x2="${fmt(px + vx)}" y2="${fmt(py + vy)}" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    arrow(uid, px, py, px + vx, py + vy, "wrn", 2.5) +
    `<text x="${fmt(px + vx + 5)}" y="${fmt(py + vy + 6)}" class="kl" fill="var(--warn)" font-weight="700">v</text>` +
    `<circle cx="${fmt(px)}" cy="${fmt(py)}" r="4.5" fill="var(--primary)"/>` +
    `<circle r="3.4" fill="var(--accent)"><animateMotion dur="3.4s" repeatCount="indefinite" path="${pathD}"/></circle>` +
    capText("v = √(v₀² + (gt)²)；tanθ = gt/v₀ = 2tanα（位移角 α）", 190);
  return svgWrap(uid, 204, "平抛运动速度合成与切线", body, ["ok", "err", "wrn"]);
};

REPLACEMENTS["B2U1SX2K1|pf.方法[0]"] = () => {
  const uid = "b2u1sx2k1";
  const body =
    titleText("运动的合成与分解：分速度按平行四边形定则合成") +
    `<line x1="68" y1="142" x2="296" y2="142" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="68" y1="142" x2="68" y2="48" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="186" y1="142" x2="236" y2="70" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    `<line x1="118" y1="70" x2="236" y2="70" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    arrow(uid, 68, 142, 186, 142, "pri", 2.4) +
    `<text x="127" y="156" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">v₁</text>` +
    arrow(uid, 68, 142, 118, 70, "acc", 2.4) +
    `<text x="82" y="104" class="kl" fill="var(--accent)" font-weight="700">v₂</text>` +
    arrow(uid, 68, 142, 236, 70, "wrn", 2.6) +
    `<text x="242" y="68" class="kl" fill="var(--warn)" font-weight="700">v合</text>` +
    `<circle r="3.6" fill="var(--accent)"><animateMotion dur="3.2s" repeatCount="indefinite" path="M68 142 L236 70"/></circle>` +
    capText("合运动与分运动满足：等时性、独立性、等效性", 178);
  return svgWrap(uid, 190, "运动合成平行四边形", body, ["pri", "acc", "wrn"]);
};

REPLACEMENTS["B2U1SX2K2|pf.要点[0]"] = () => {
  const uid = "b2u1sx2k2";
  const body =
    titleText("小船渡河：船头垂直河岸时渡河时间最短 t = d/v船") +
    `<rect x="18" y="48" width="324" height="96" fill="var(--primary-soft)"/>` +
    `<line x1="18" y1="48" x2="342" y2="48" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<line x1="18" y1="144" x2="342" y2="144" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<text x="24" y="42" class="lbl">对岸</text>` +
    `<text x="24" y="158" class="lbl">出发岸</text>` +
    // River current arrows
    arrow(uid, 236, 74, 290, 74, "acc", 1.5) +
    arrow(uid, 246, 114, 300, 114, "acc", 1.5) +
    `<text x="266" y="68" text-anchor="middle" class="kl" fill="var(--accent)">水流 v水</text>` +
    // Boat heading perpendicular from (92, 140)
    `<line x1="92" y1="54" x2="178" y2="54" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `<line x1="178" y1="140" x2="178" y2="54" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    arrow(uid, 92, 140, 92, 54, "ok", 2.3) +
    `<text x="72" y="96" text-anchor="end" class="kl" fill="var(--ok)" font-weight="700">v船</text>` +
    arrow(uid, 92, 140, 178, 140, "acc", 2.3) +
    `<text x="135" y="156" text-anchor="middle" class="kl" fill="var(--accent)" font-weight="700">v水</text>` +
    arrow(uid, 92, 140, 178, 54, "wrn", 2.5) +
    `<text x="148" y="98" class="kl" fill="var(--warn)" font-weight="700">v实际</text>` +
    `<circle r="4" fill="var(--warn)"><animateMotion dur="3.4s" repeatCount="indefinite" path="M92 140 L178 54"/></circle>` +
    // Width d dimension
    dimLine(uid, 322, 50, 322, 142, "mut") +
    `<text x="330" y="99" class="lbl">d</text>` +
    capText("最短时间 t = d/v船；最短位移需看 v船 与 v水 的大小关系", 176);
  return svgWrap(uid, 188, "小船渡河速度合成示意图", body, ["acc", "ok", "wrn", "mut"], ["mut"]);
};

REPLACEMENTS["B2U2S1K1|diagram"] = () => {
  const uid = "b2u2s1k1diag";
  const body =
    `<circle cx="176" cy="94" r="56" fill="none" stroke="var(--primary)" stroke-width="1.6" stroke-dasharray="5 4"/>` +
    `<circle cx="176" cy="94" r="3.2" fill="var(--fg)"/>` +
    `<text x="166" y="106" class="lbl">O</text>` +
    `<g><animateTransform attributeName="transform" type="rotate" from="0 176 94" to="360 176 94" dur="3.6s" repeatCount="indefinite"/>` +
    arrow(uid, 232, 94, 182, 94, "err", 2.2) +
    arrow(uid, 232, 94, 232, 46, "ok", 2.2) +
    `<circle cx="232" cy="94" r="6" fill="var(--accent)"/>` +
    `</g>` +
    `<text x="206" y="84" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">F向</text>` +
    `<text x="242" y="54" class="kl" fill="var(--ok)" font-weight="700">v（切线）</text>` +
    `<text x="180" y="176" text-anchor="middle" class="key">v = ωr，a = v²/r = ω²r，F向 = mv²/r</text>`;
  return svgWrap(uid, 188, "匀速圆周运动示意图", body, ["err", "ok"]);
};

REPLACEMENTS["B2U2S1K1|pf.公式[1]"] = () => {
  const uid = "b2u2s1k1pf";
  const body =
    titleText("匀速圆周：速度 v 沿切线，加速度 a 指向圆心（v ⊥ a）") +
    `<circle cx="144" cy="96" r="50" fill="none" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="5 4"/>` +
    `<circle cx="144" cy="96" r="3.2" fill="var(--fg)"/>` +
    `<text x="134" y="109" class="lbl">O</text>` +
    // Right-angle symbol at top (144,46)
    `<polyline points="144,54 152,54 152,46" fill="none" stroke="var(--muted)" stroke-width="1.2"/>` +
    // STRICTLY horizontal tangent v at top!
    arrow(uid, 144, 46, 206, 46, "ok", 2.4) +
    `<text x="212" y="50" class="kl" fill="var(--ok)" font-weight="700">v（切线）</text>` +
    // Strictly radial inward a!
    arrow(uid, 144, 46, 144, 88, "err", 2.4) +
    `<text x="152" y="76" class="kl" fill="var(--err)" font-weight="700">a向</text>` +
    `<circle cx="144" cy="46" r="6" fill="var(--primary)"/>` +
    `<circle r="3.5" fill="var(--accent)"><animateMotion dur="4s" repeatCount="indefinite" path="M94 96 A50 50 0 1 1 194 96 A50 50 0 1 1 94 96"/></circle>` +
    capText("向心力是按效果命名的力，受力分析时不能重复画", 176);
  return svgWrap(uid, 188, "匀速圆周运动 v 与 a 垂直", body, ["ok", "err"]);
};

REPLACEMENTS["B2U2S1K2|pf.要点[0]"] = () => {
  const uid = "b2u2s1k2";
  // Actual arched bridge! Center O at (130, 178), radius r = 114
  const body =
    titleText("拱桥最高点：重力与支持力的合力提供向心力") +
    `<path d="M40 120 Q130 34 220 120" fill="none" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="130" y1="77" x2="130" y2="152" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<text x="136" y="148" class="lbl">r（至圆心 O）</text>` +
    `<rect x="112" y="61" width="36" height="16" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.6"/>` +
    arrow(uid, 130, 69, 130, 120, "err", 2.3) +
    `<text x="108" y="114" class="kl" fill="var(--err)" font-weight="700">mg</text>` +
    arrow(uid, 130, 77, 130, 40, "ok", 2.3) +
    `<text x="137" y="48" class="kl" fill="var(--ok)" font-weight="700">N</text>` +
    `<text x="234" y="76" class="kl" fill="var(--fg)">mg − N = mv²/r</text>` +
    `<text x="234" y="96" class="kl" fill="var(--muted)">v 越大，N 越小</text>` +
    `<text x="234" y="116" class="kl" fill="var(--err)">v = √(gr) 时 N = 0</text>` +
    capText("汽车过拱桥最高点速度超过 √(gr) 将腾空脱离桥面", 174);
  return svgWrap(uid, 186, "拱桥最高点受力分析", body, ["err", "ok"]);
};

REPLACEMENTS["B2U2SX2K1|pf.要点[0]"] = () => {
  const uid = "b2u2sx2k1";
  const body =
    titleText("传动问题：同轴转动 ω 相同，皮带/齿轮不打滑 v 相同") +
    // Left: Coaxial wheels
    `<rect x="14" y="30" width="154" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="91" y="46" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">同轴转动（ω 相同）</text>` +
    `<circle cx="91" cy="96" r="36" fill="none" stroke="var(--primary)" stroke-width="2"/>` +
    `<circle cx="91" cy="96" r="18" fill="none" stroke="var(--accent)" stroke-width="2"/>` +
    `<circle cx="91" cy="96" r="3" fill="var(--fg)"/>` +
    `<g><animateTransform attributeName="transform" type="rotate" from="0 91 96" to="360 91 96" dur="4s" repeatCount="indefinite"/>` +
    `<line x1="91" y1="96" x2="127" y2="96" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<circle cx="109" cy="96" r="3.5" fill="var(--accent)"/>` +
    `<circle cx="127" cy="96" r="3.5" fill="var(--primary)"/>` +
    `</g>` +
    `<text x="91" y="146" text-anchor="middle" class="lbl">v = ωr（v ∝ r）</text>` +
    // Right: Belt-driven pulleys
    `<rect x="184" y="30" width="162" height="122" rx="9" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="265" y="46" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">皮带传动（边缘 v 相同）</text>` +
    `<circle cx="228" cy="96" r="24" fill="var(--card)" stroke="var(--err)" stroke-width="1.8"/>` +
    `<circle cx="308" cy="96" r="14" fill="var(--card)" stroke="var(--ok)" stroke-width="1.8"/>` +
    `<line x1="230" y1="72" x2="309" y2="82" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="230" y1="120" x2="309" y2="110" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="228" y="100" text-anchor="middle" class="lbl">R</text>` +
    `<text x="308" y="100" text-anchor="middle" class="lbl">r</text>` +
    `<text x="265" y="146" text-anchor="middle" class="lbl">ω = v/r（ω ∝ 1/r）</text>` +
    capText("解题顺序：先锁定同轴 ω 或皮带 v，再用 v = ωr 传递", 176);
  return svgWrap(uid, 188, "同轴转动与皮带传动对比", body, []);
};

REPLACEMENTS["B2U2SX2K2|pf.要点[0]"] = () => {
  const uid = "b2u2sx2k2";
  const body =
    titleText("竖直面圆周运动：最高点速度最小，最低点拉力最大") +
    `<circle cx="118" cy="92" r="50" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="5 4"/>` +
    `<circle cx="118" cy="92" r="3" fill="var(--fg)"/>` +
    `<text x="108" y="96" class="lbl">O</text>` +
    // Top ball
    `<line x1="118" y1="92" x2="118" y2="42" stroke="var(--muted)" stroke-width="1.3"/>` +
    arrow(uid, 118, 42, 118, 72, "err", 2.2) +
    `<text x="124" y="66" class="kl" fill="var(--err)">mg+T</text>` +
    arrow(uid, 118, 42, 162, 42, "ok", 2.0) +
    `<text x="166" y="45" class="kl" fill="var(--ok)">v₁</text>` +
    `<circle cx="118" cy="42" r="5.5" fill="var(--primary)"/>` +
    // Bottom ball
    `<line x1="118" y1="92" x2="118" y2="142" stroke="var(--muted)" stroke-width="1.3"/>` +
    arrow(uid, 118, 142, 118, 108, "ok", 2.2) +
    `<text x="124" y="118" class="kl" fill="var(--ok)">T底</text>` +
    `<circle cx="118" cy="142" r="5.5" fill="var(--accent)"/>` +
    `<text x="196" y="66" class="kl" fill="var(--fg)">绳模型最高点：v ≥ √(gr)</text>` +
    `<text x="196" y="88" class="kl" fill="var(--fg)">杆模型最高点：v ≥ 0</text>` +
    `<text x="196" y="110" class="kl" fill="var(--muted)">最低点：T底 − mg = mv²/r</text>` +
    `<text x="196" y="132" class="kl" fill="var(--muted)">T底 − T顶 = 6mg（绳模型）</text>` +
    capText("从低到高重力做负功，故最高点最容易脱轨/松弛", 174);
  return svgWrap(uid, 186, "竖直面圆周运动模型", body, ["err", "ok"]);
};

REPLACEMENTS["B2U2SX2K3|pf.要点[1]"] = () => {
  const uid = "b2u2sx2k3";
  const body =
    titleText("离心现象：提供的向心力不足时，逐渐远离圆心") +
    `<circle cx="112" cy="100" r="46" fill="none" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<circle cx="112" cy="100" r="3" fill="var(--fg)"/>` +
    // Straight tangent (F=0)
    arrow(uid, 112, 54, 244, 54, "ok", 2.2) +
    `<text x="250" y="57" class="kl" fill="var(--ok)" font-weight="700">F=0 → 沿切线飞出</text>` +
    // Outward curve (F insufficient)
    `<path d="M112 54 Q174 54 226 98" fill="none" stroke="var(--err)" stroke-width="2.2" marker-end="url(#m_${uid}_err)"/>` +
    `<text x="232" y="102" class="kl" fill="var(--err)" font-weight="700">F不足 → 离心运动</text>` +
    // Continued circle label
    `<text x="172" y="132" class="kl" fill="var(--muted)">F = mv²/r（圆周）</text>` +
    `<circle cx="112" cy="54" r="5.5" fill="var(--primary)"/>` +
    `<circle r="3.4" fill="var(--ok)"><animateMotion dur="3.2s" repeatCount="indefinite" path="M112 54 L244 54"/></circle>` +
    capText("离心运动并非受到“离心力”，而是合外力不足以维持圆周", 174);
  return svgWrap(uid, 186, "离心现象三种轨迹对比", body, ["ok", "err"]);
};

REPLACEMENTS["B2U2SX2KD1|pf.规律[0]"] = () => {
  const uid = "b2u2sx2kd1";
  const body =
    titleText("向心加速度 a向 = v²/r = ω²r：方向始终指向圆心") +
    `<circle cx="114" cy="96" r="46" fill="none" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<circle cx="114" cy="96" r="3" fill="var(--fg)"/>` +
    // Point 1 at top
    arrow(uid, 114, 50, 158, 50, "ok", 2.0) +
    `<text x="148" y="42" class="lbl" fill="var(--ok)">v₁</text>` +
    arrow(uid, 114, 50, 114, 78, "err", 2.0) +
    // Point 2 at right-top (45 deg)
    arrow(uid, 146.5, 63.5, 174, 91, "ok", 2.0) +
    `<text x="176" y="96" class="lbl" fill="var(--ok)">v₂</text>` +
    arrow(uid, 146.5, 63.5, 126.7, 83.3, "err", 2.0) +
    `<circle cx="114" cy="50" r="4.5" fill="var(--primary)"/>` +
    `<circle cx="146.5" cy="63.5" r="4.5" fill="var(--primary)"/>` +
    // Right: Vector triangle Δv = v2 - v1
    `<text x="266" y="44" text-anchor="middle" class="kl" fill="var(--muted)" font-weight="700">矢量差 Δv（指向圆心）</text>` +
    arrow(uid, 224, 68, 290, 68, "ok", 2.0) +
    `<text x="256" y="61" text-anchor="middle" class="lbl" fill="var(--ok)">v₁</text>` +
    arrow(uid, 224, 68, 271, 115, "ok", 2.0) +
    `<text x="234" y="102" class="lbl" fill="var(--ok)">v₂</text>` +
    arrow(uid, 290, 68, 271, 115, "err", 2.2) +
    `<text x="292" y="98" class="kl" fill="var(--err)" font-weight="700">Δv</text>` +
    capText("向心加速度只改变速度方向，不改变速度大小（速率）", 174);
  return svgWrap(uid, 186, "向心加速度与速度矢量差", body, ["ok", "err"]);
};

REPLACEMENTS["B2U3S1K1|diagram"] = () => {
  const uid = "b2u3s1k1diag";
  const body =
    `<circle cx="170" cy="96" r="24" fill="var(--accent)"/>` +
    `<text x="170" y="101" text-anchor="middle" class="key" fill="var(--card)">M</text>` +
    `<circle cx="170" cy="96" r="66" fill="none" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 4"/>` +
    `<line x1="170" y1="96" x2="236" y2="96" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<text x="212" y="110" class="lbl">r</text>` +
    arrow(uid, 236, 96, 198, 96, "err", 2.2) +
    `<text x="208" y="88" class="kl" fill="var(--err)" font-weight="700">F引</text>` +
    arrow(uid, 236, 96, 236, 52, "ok", 2.2) +
    `<text x="244" y="60" class="kl" fill="var(--ok)" font-weight="700">v</text>` +
    `<circle cx="236" cy="96" r="6.5" fill="var(--primary)"/>` +
    `<text x="180" y="180" text-anchor="middle" class="lbl">GMm/r² = mv²/r = mω²r = m(2π/T)²r</text>`;
  return svgWrap(uid, 192, "卫星绕中心天体运动", body, ["err", "ok"]);
};

REPLACEMENTS["B2U3S1K1|pf.模型[0]"] = () => {
  const uid = "b2u3s1k1pf";
  const body =
    titleText("卫星模型：万有引力提供向心力 (v 沿切线)") +
    `<circle cx="136" cy="96" r="50" fill="none" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="5 4"/>` +
    `<circle cx="136" cy="96" r="16" fill="var(--accent)"/>` +
    `<text x="136" y="100" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">M</text>` +
    `<polyline points="136,54 144,54 144,46" fill="none" stroke="var(--muted)" stroke-width="1.1"/>` +
    arrow(uid, 136, 46, 198, 46, "ok", 2.3) +
    `<text x="206" y="50" class="kl" fill="var(--ok)" font-weight="700">v = √(GM/r)</text>` +
    arrow(uid, 136, 46, 136, 78, "err", 2.3) +
    `<text x="144" y="70" class="kl" fill="var(--err)" font-weight="700">F引</text>` +
    `<circle cx="136" cy="46" r="5.5" fill="var(--primary)"/>` +
    `<text x="210" y="88" class="kl" fill="var(--fg)">T = 2π√(r³/GM)</text>` +
    `<text x="210" y="110" class="kl" fill="var(--muted)">高轨、低速、大周期</text>` +
    capText("r 越大，v、ω、a 越小，而周期 T 越大", 176);
  return svgWrap(uid, 188, "万有引力提供向心力", body, ["ok", "err"]);
};

REPLACEMENTS["B2U3S1K2|pf.公式[0]"] = () => {
  const uid = "b2u3s1k2";
  const body =
    titleText("人造卫星轨道比较：低轨快，高轨慢，周期长") +
    `<circle cx="130" cy="96" r="18" fill="var(--primary)" opacity="0.9"/>` +
    `<text x="130" y="100" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">M</text>` +
    // Low orbit r1=34
    `<circle cx="130" cy="96" r="34" fill="none" stroke="var(--ok)" stroke-width="1.6" stroke-dasharray="4 3"/>` +
    `<circle r="4.5" fill="var(--ok)"><animateMotion dur="2.6s" repeatCount="indefinite" path="M164 96 A34 34 0 1 1 96 96 A34 34 0 1 1 164 96"/></circle>` +
    // High orbit r2=58
    `<circle cx="130" cy="96" r="58" fill="none" stroke="var(--warn)" stroke-width="1.6" stroke-dasharray="5 3"/>` +
    `<circle r="4.5" fill="var(--warn)"><animateMotion dur="6s" repeatCount="indefinite" path="M188 96 A58 58 0 1 1 72 96 A58 58 0 1 1 188 96"/></circle>` +
    `<text x="208" y="64" class="kl" fill="var(--ok)" font-weight="700">低轨 r₁：v₁ 大，T₁ 短</text>` +
    `<text x="208" y="88" class="kl" fill="var(--warn)" font-weight="700">高轨 r₂：v₂ 小，T₂ 长</text>` +
    `<text x="208" y="114" class="kl" fill="var(--fg)">v₁ = √(GM/R) ≈ 7.9 km/s</text>` +
    `<text x="208" y="134" class="lbl">第一宇宙速度＝最大环绕速度</text>` +
    capText("7.9 km/s 是最小发射速度，也是近地最大环绕速度", 174);
  return svgWrap(uid, 186, "高低轨道卫星速度与周期比较", body, []);
};

REPLACEMENTS["B2U3S1KD1|pf.规律[0]"] = () => {
  const uid = "b2u3s1kd1";
  // Kepler's Laws: TRUE FOCUS of ellipse!
  // Center (180, 96), rx=104, ry=56 => c = sqrt(104^2 - 56^2) = 87.64
  // Pick gentler eccentricity: rx=104, ry=72? Better rx=106, ry=58 => focus offset ~ 88 is too close to edge.
  // Pick rx=98, ry=64 => c = sqrt(9604 - 4096) = sqrt(5508) = 74.2 -> left focus at 180-74.2 = 105.8, perihelion at 82 (distance 23.8), aphelion at 278 (distance 172.2)!
  const cx = 180, cy = 96, rx = 98, ry = 56;
  const c = Math.sqrt(rx * rx - ry * ry); // 80.4
  const fx = cx - c; // 99.6 (TRUE LEFT FOCUS)
  // Equal-area-looking sectors: wide angle near perihelion, narrow near aphelion
  const p = (ang) => [cx + rx * Math.cos(ang), cy + ry * Math.sin(ang)];
  const [x1, y1] = p(Math.PI - 0.55);
  const [x2, y2] = p(Math.PI + 0.55);
  const [x3, y3] = p(-0.18);
  const [x4, y4] = p(0.18);
  const body =
    titleText("开普勒定律：太阳位于椭圆的一个焦点上，面积速度不变") +
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="var(--primary)" stroke-width="1.8" stroke-dasharray="5 3"/>` +
    // Shaded perihelion sector
    `<path d="M${fmt(fx)} ${cy} L${fmt(x1)} ${fmt(y1)} A${rx} ${ry} 0 0 1 ${fmt(x2)} ${fmt(y2)} Z" fill="var(--err)" opacity="0.22"/>` +
    // Shaded aphelion sector
    `<path d="M${fmt(fx)} ${cy} L${fmt(x3)} ${fmt(y3)} A${rx} ${ry} 0 0 1 ${fmt(x4)} ${fmt(y4)} Z" fill="var(--ok)" opacity="0.22"/>` +
    // Sun at true left focus
    `<circle cx="${fmt(fx)}" cy="${cy}" r="11" fill="var(--warn)"/>` +
    `<text x="${fmt(fx)}" y="${cy + 4}" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700" font-size="9">M</text>` +
    `<text x="108" y="42" class="kl" fill="var(--err)" font-weight="700">近日点快</text>` +
    `<text x="272" y="42" text-anchor="end" class="kl" fill="var(--ok)" font-weight="700">远日点慢</text>` +
    `<text x="186" y="100" text-anchor="middle" class="lbl">S₁ = S₂（等时扫过面积）</text>` +
    `<circle r="4.2" fill="var(--accent)"><animateMotion dur="5s" repeatCount="indefinite" path="M${cx - rx} ${cy} A${rx} ${ry} 0 1 1 ${cx + rx} ${cy} A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}"/></circle>` +
    capText("开普勒第三定律：a³/T² = k（k 仅由中心天体质量 M 决定）", 174);
  return svgWrap(uid, 186, "开普勒定律椭圆焦点与等面积", body, []);
};

REPLACEMENTS["B2U3SX2K1|pf.要点[0]"] = () => {
  const uid = "b2u3sx2k1";
  // Double star: SAME angular velocity & period, opposite through COM (126, 96)!
  const body =
    titleText("双星系统：绕共同质心做匀速圆周运动（ω 与 T 相同）") +
    `<circle cx="126" cy="96" r="24" fill="none" stroke="var(--err)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    `<circle cx="126" cy="96" r="46" fill="none" stroke="var(--ok)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    `<g><animateTransform attributeName="transform" type="rotate" from="0 126 96" to="360 126 96" dur="5s" repeatCount="indefinite"/>` +
    `<line x1="102" y1="96" x2="172" y2="96" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="3 2"/>` +
    `<circle cx="102" cy="96" r="11" fill="var(--err)"/>` +
    `<text x="102" y="100" text-anchor="middle" class="kl" fill="var(--card)" font-size="9">m₁</text>` +
    `<circle cx="172" cy="96" r="6.5" fill="var(--ok)"/>` +
    `<text x="172" y="114" text-anchor="middle" class="lbl" fill="var(--ok)">m₂</text>` +
    `</g>` +
    `<circle cx="126" cy="96" r="2.8" fill="var(--fg)"/>` +
    `<text x="126" y="110" text-anchor="middle" class="lbl">质心 O</text>` +
    `<text x="206" y="72" class="kl" fill="var(--fg)">r₁ + r₂ = L</text>` +
    `<text x="206" y="94" class="kl" fill="var(--fg)">m₁r₁ = m₂r₂</text>` +
    `<text x="206" y="116" class="kl" fill="var(--muted)">m₁ &gt; m₂ ⇒ r₁ &lt; r₂</text>` +
    capText("万有引力为两者共同向心力，始终与质心三点共线", 174);
  return svgWrap(uid, 186, "双星系统共质心同周期旋转", body, []);
};

REPLACEMENTS["B2U3SX2K2|pf.要点[1]"] = () => {
  const uid = "b2u3sx2k2";
  // Exact Hohmann transfer ellipse!
  // Planet M at (114, 96), inner circle r1=26, outer circle r2=60
  // Transfer ellipse tangent at P=(88,96) [perigee] and Q=(174,96) [apogee]:
  // Center = (88+174)/2 = 131, a = (174-88)/2 = 43, c = 131 - 114 = 17, b = sqrt(43^2 - 17^2) = 39.5
  const Mx = 114, My = 96;
  const r1 = 26, r2 = 60;
  const ecx = 131, ea = 43, eb = Math.sqrt(43 * 43 - 17 * 17);
  const body =
    titleText("卫星变轨（霍曼转移）：低轨切点加速抬升至高轨") +
    `<circle cx="${Mx}" cy="${My}" r="${r2}" fill="none" stroke="var(--primary)" stroke-width="1.5" stroke-dasharray="5 3"/>` +
    `<circle cx="${Mx}" cy="${My}" r="${r1}" fill="none" stroke="var(--ok)" stroke-width="1.5" stroke-dasharray="4 3"/>` +
    `<ellipse cx="${ecx}" cy="${My}" rx="${ea}" ry="${fmt(eb)}" fill="none" stroke="var(--warn)" stroke-width="2"/>` +
    `<circle cx="${Mx}" cy="${My}" r="11" fill="var(--primary)"/>` +
    `<text x="${Mx}" y="${My + 4}" text-anchor="middle" class="kl" fill="var(--card)" font-size="9">M</text>` +
    `<circle cx="${Mx - r1}" cy="${My}" r="4.2" fill="var(--err)"/>` +
    `<text x="${Mx - r1 - 6}" y="${My - 8}" text-anchor="end" class="kl" fill="var(--err)" font-weight="700">P 加速₁</text>` +
    `<circle cx="${Mx + r2}" cy="${My}" r="4.2" fill="var(--ok)"/>` +
    `<text x="${Mx + r2 + 6}" y="${My + 4}" class="kl" fill="var(--ok)" font-weight="700">Q 加速₂</text>` +
    `<text x="206" y="54" class="kl" fill="var(--warn)">① P 点加速 → 椭圆轨道</text>` +
    `<text x="206" y="74" class="kl" fill="var(--ok)">② Q 点再加速 → 高圆轨</text>` +
    `<text x="206" y="138" class="kl" fill="var(--muted)">切点加速度 a 相同</text>` +
    capText("高轨道稳定运行速度更小，但总机械能更大", 174);
  return svgWrap(uid, 186, "卫星霍曼变轨切线转移轨道", body, []);
};

REPLACEMENTS["B2U4S1K1|pf.公式[0]"] = () => {
  const uid = "b2u4s1k1";
  const body =
    titleText("恒力做功：W = Fl cosα（α 为力与位移的夹角）") +
    hatchedLine(24, 128, 336, 128, "down") +
    `<rect x="64" y="96" width="54" height="32" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="91" y="116" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">m</text>` +
    // Force F at 35 deg above horizontal
    arrow(uid, 118, 108, 198, 52, "err", 2.5) +
    `<text x="204" y="52" class="kl" fill="var(--err)" font-weight="700">F</text>` +
    // Dashed horizontal projection F cos alpha
    `<line x1="198" y1="52" x2="198" y2="108" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    arrow(uid, 118, 108, 198, 108, "ok", 2.0) +
    `<text x="160" y="122" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">F cosα</text>` +
    // Angle arc alpha
    `<path d="M148 108 A30 30 0 0 0 142 91" fill="none" stroke="var(--fg)" stroke-width="1.2"/>` +
    `<text x="150" y="100" class="lbl">α</text>` +
    // Displacement arrow l
    arrow(uid, 91, 146, 268, 146, "pri", 2.0) +
    `<text x="180" y="160" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">位移 l</text>` +
    capText("α &lt; 90° 做正功；α = 90° 不做功；α &gt; 90° 做负功", 176);
  return svgWrap(uid, 188, "恒力做功分解与夹角示意", body, ["err", "ok", "pri"]);
};

REPLACEMENTS["B2U4S2K1|diagram"] = () => {
  const uid = "b2u4s2k1diag";
  const body =
    `<text x="180" y="26" text-anchor="middle" class="key">W合 = F合·s = ΔEₖ = ½mv² − ½mv₀²</text>` +
    hatchedLine(22, 114, 338, 114, "down") +
    `<rect x="64" y="84" width="44" height="30" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<rect x="234" y="84" width="44" height="30" rx="4" fill="none" stroke="var(--primary)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    arrow(uid, 108, 96, 166, 96, "ok", 2.3) +
    `<text x="137" y="87" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">F</text>` +
    arrow(uid, 64, 106, 24, 106, "err", 2.2) +
    `<text x="44" y="97" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">f</text>` +
    dimLine(uid, 86, 138, 256, 138, "mut", 1.4) +
    `<text x="171" y="153" text-anchor="middle" class="lbl">位移 s</text>` +
    `<text x="86" y="76" text-anchor="middle" class="lbl">v₀</text>` +
    `<text x="256" y="76" text-anchor="middle" class="lbl">v</text>`;
  return svgWrap(uid, 170, "动能定理受力与位移", body, ["ok", "err", "mut"], ["mut"]);
};

REPLACEMENTS["B2U4S2K1|pf.公式[0]"] = () => {
  const uid = "b2u4s2k1pf";
  const body =
    titleText("动能定理：合外力做功等于动能变化（适用变力/曲线）") +
    `<path d="M52 128 C118 42 224 148 298 62" fill="none" stroke="var(--primary)" stroke-width="2" stroke-dasharray="5 4"/>` +
    `<circle cx="52" cy="128" r="7" fill="var(--primary)"/>` +
    `<text x="52" y="148" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">初态 v₀</text>` +
    `<circle cx="298" cy="62" r="7" fill="var(--ok)"/>` +
    `<text x="298" y="47" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">末态 v</text>` +
    arrow(uid, 176, 98, 214, 70, "wrn", 2.2) +
    `<text x="218" y="88" class="kl" fill="var(--warn)" font-weight="700">变力 F合</text>` +
    `<circle r="4" fill="var(--accent)"><animateMotion dur="3.6s" repeatCount="indefinite" path="M52 128 C118 42 224 148 298 62"/></circle>` +
    `<text x="180" y="154" text-anchor="middle" class="lbl" fill="var(--primary)">W合 = W₁ + W₂ + … = ½mv² − ½mv₀²</text>` +
    capText("只需抓初末状态，不必追踪复杂曲线中间过程", 176);
  return svgWrap(uid, 188, "动能定理曲线路径示意", body, ["wrn"]);
};

REPLACEMENTS["B2U4S2K2|pf.公式[0]"] = () => {
  const uid = "b2u4s2k2";
  // Smooth frictionless ramp from h at left -> flat bottom at right, strictly vertical G & perp N!
  const g = inclineParts(64, 146, 176, 30);
  // Let's draw ramp sloping DOWN left-to-right: smooth curve M56 54 Q108 142 260 142
  const body =
    titleText("光滑曲面下滑：只有重力做功（N ⊥ v 不做功）") +
    `<path d="M52 52 Q96 142 288 142" fill="none" stroke="var(--fg)" stroke-width="2.2"/>` +
    `<line x1="42" y1="52" x2="296" y2="52" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    dimLine(uid, 38, 54, 38, 140, "mut", 1.2) +
    `<text x="28" y="100" text-anchor="end" class="lbl">h</text>` +
    // Top block
    `<circle cx="58" cy="52" r="5" fill="var(--err)"/>` +
    `<text x="68" y="45" class="kl" fill="var(--err)">Eₚ=mgh, Eₖ=0</text>` +
    // Mid-ramp point (104, 106), strictly vertical G & perp N
    `<circle cx="106" cy="108" r="5.5" fill="var(--primary)"/>` +
    arrow(uid, 106, 108, 106, 152, "err", 2.0) +
    `<text x="112" y="152" class="kl" fill="var(--err)">G</text>` +
    arrow(uid, 106, 108, 134, 80, "ok", 2.0) +
    `<text x="139" y="82" class="kl" fill="var(--ok)">N⊥v</text>` +
    // Bottom point
    `<circle cx="268" cy="136" r="5.5" fill="var(--ok)"/>` +
    `<text x="268" y="122" text-anchor="middle" class="kl" fill="var(--ok)">Eₚ=0, Eₖ=½mv²</text>` +
    `<circle r="4" fill="var(--accent)"><animateMotion dur="3.4s" repeatCount="indefinite" path="M52 47 Q96 137 288 137"/></circle>` +
    capText("机械能守恒：ΔEₖ增 = ΔEₚ减，与光滑路径形状无关", 176);
  return svgWrap(uid, 188, "光滑曲面机械能守恒", body, ["err", "ok", "mut"], ["mut"]);
};

REPLACEMENTS["B2U4S2KY1|pf.方法[0]"] = () => {
  const uid = "b2u4s2ky1";
  const body =
    titleText("验证机械能守恒：自由落体纸带 + ½v²−h 图像") +
    // Left: Vertical ticker timer + falling mass
    `<rect x="44" y="34" width="38" height="20" rx="3" fill="var(--card-alt)" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<text x="63" y="47" text-anchor="middle" class="lbl" font-size="9">打点器</text>` +
    `<rect x="59" y="54" width="8" height="72" fill="var(--card)" stroke="var(--muted)" stroke-width="1"/>` +
    `<circle cx="63" cy="62" r="1.5" fill="var(--primary)"/>` +
    `<circle cx="63" cy="74" r="1.5" fill="var(--primary)"/>` +
    `<circle cx="63" cy="92" r="1.5" fill="var(--primary)"/>` +
    `<circle cx="63" cy="116" r="1.5" fill="var(--primary)"/>` +
    `<rect x="51" y="126" width="24" height="20" rx="3" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.6"/>` +
    `<text x="63" y="140" text-anchor="middle" class="lbl">m</text>` +
    dimLine(uid, 92, 62, 92, 124, "mut", 1.2) +
    `<text x="98" y="96" class="lbl">h</text>` +
    // Right: v^2/2 vs h graph through origin
    axes(uid, 168, 142, 330, 38, "h", "v²/2") +
    `<line x1="168" y1="142" x2="306" y2="50" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<text x="276" y="102" class="kl" fill="var(--primary)" font-weight="700">斜率 k = g</text>` +
    `<text x="250" y="158" text-anchor="middle" class="lbl">½v² = gh（无需测质量 m）</text>` +
    capText("存在阻力时，实测斜率略小于当地重力加速度 g", 176);
  return svgWrap(uid, 188, "验证机械能守恒实验装置与图像", body, ["mut"], ["mut"]);
};

REPLACEMENTS["B2U4SX3K1|pf.要点[1]"] = () => {
  const uid = "b2u4sx3k1";
  // Anchored strictly at origin (52, 146)
  const body =
    titleText("汽车恒定加速度启动：先匀加速，后变加速直至匀速") +
    axes(uid, 52, 146, 326, 34, "t", "v") +
    `<line x1="52" y1="54" x2="316" y2="54" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    `<text x="47" y="58" text-anchor="end" class="lbl">vₘ</text>` +
    `<path d="M52 146 L138 92 Q204 58 310 56" fill="none" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<line x1="138" y1="92" x2="138" y2="146" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<circle cx="138" cy="92" r="3.8" fill="var(--warn)"/>` +
    `<text x="138" y="160" text-anchor="middle" class="lbl">t₁(达P额)</text>` +
    `<text x="86" y="108" text-anchor="end" class="kl" fill="var(--primary)">匀加速</text>` +
    `<text x="210" y="78" class="kl" fill="var(--accent)">P额不变，a↓</text>` +
    `<circle r="3.8" fill="var(--accent)"><animateMotion dur="3.8s" repeatCount="indefinite" path="M52 146 L138 92 Q204 58 310 56"/></circle>` +
    capText("最大速度 vₘ = P额/f；刚达额定功率时速度并未最大", 176);
  return svgWrap(uid, 188, "汽车启动 v-t 图像", body, ["mut"]);
};

REPLACEMENTS["B2U4SX3K2|pf.要点[1]"] = () => {
  const uid = "b2u4sx3k2";
  // Block sliding on plank M!
  const body =
    titleText("摩擦生热：滑块—木板模型 Q = f · Δx相对") +
    hatchedLine(22, 128, 338, 128, "down") +
    // Initial ghost plank & block
    `<rect x="42" y="106" width="120" height="22" rx="3" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    `<rect x="48" y="82" width="32" height="24" rx="3" fill="none" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 3"/>` +
    // Final plank & block
    `<rect x="116" y="106" width="150" height="22" rx="3" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.6"/>` +
    `<text x="191" y="121" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">木板 M</text>` +
    `<rect x="208" y="82" width="32" height="24" rx="3" fill="var(--primary-soft)" stroke="var(--err)" stroke-width="1.6"/>` +
    `<text x="224" y="98" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">m</text>` +
    // Displacement dimensions
    dimLine(uid, 42, 146, 116, 146, "pri", 1.2) +
    `<text x="79" y="160" text-anchor="middle" class="lbl" fill="var(--primary)">x板</text>` +
    dimLine(uid, 64, 62, 224, 62, "err", 1.2) +
    `<text x="144" y="55" text-anchor="middle" class="lbl" fill="var(--err)">x块</text>` +
    dimLine(uid, 122, 74, 208, 74, "wrn", 1.4) +
    `<text x="165" y="70" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">Δx相对</text>` +
    capText("Q = f · Δx相对 = f · (x块 − x板)，不是单一物体的位移", 178);
  return svgWrap(uid, 190, "滑块木板相对位移生热", body, ["pri", "err", "wrn"], ["pri", "err", "wrn"]);
};

REPLACEMENTS["B2U4SX3K3|pf.要点[0]"] = () => {
  const uid = "b2u4sx3k3";
  const body =
    titleText("能量守恒：动能与势能相互转化，总量 E总 不变") +
    // Left: Simple pendulum
    hatchedLine(32, 42, 152, 42, "up", 9, 5) +
    `<path d="M52 104 Q92 140 132 104" fill="none" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 3"/>` +
    `<line x1="92" y1="42" x2="54" y2="105" stroke="var(--muted)" stroke-width="1.3"/>` +
    `<circle cx="54" cy="105" r="7" fill="var(--err)"/>` +
    `<text x="54" y="128" text-anchor="middle" class="lbl" fill="var(--err)">Eₚ最大</text>` +
    `<line x1="92" y1="42" x2="92" y2="122" stroke="var(--fg)" stroke-width="1.3"/>` +
    `<circle cx="92" cy="122" r="7" fill="var(--ok)"/>` +
    `<text x="92" y="142" text-anchor="middle" class="lbl" fill="var(--ok)">Eₖ最大</text>` +
    // Right: Constant total energy bar stack
    `<text x="260" y="42" text-anchor="middle" class="kl" fill="var(--muted)" font-weight="700">Eₖ + Eₚ = E总（常量）</text>` +
    `<line x1="196" y1="54" x2="324" y2="54" stroke="var(--primary)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<rect x="206" y="54" width="28" height="84" fill="var(--err)" opacity="0.8"/>` +
    `<text x="220" y="152" text-anchor="middle" class="lbl">最高</text>` +
    `<rect x="248" y="54" width="28" height="42" fill="var(--err)" opacity="0.8"/>` +
    `<rect x="248" y="96" width="28" height="42" fill="var(--ok)" opacity="0.8"/>` +
    `<text x="262" y="152" text-anchor="middle" class="lbl">中途</text>` +
    `<rect x="290" y="54" width="28" height="84" fill="var(--ok)" opacity="0.8"/>` +
    `<text x="304" y="152" text-anchor="middle" class="lbl">最低</text>` +
    capText("能量既不会凭空产生，也不会凭空消失，只会转化转移", 176);
  return svgWrap(uid, 188, "能量守恒柱状账本示意", body, []);
};

// ---------------- BOOK 3: 必修三 ----------------

REPLACEMENTS["B3U1S1K2|pf.规律[1]"] = () => {
  const uid = "b3u1s1k2";
  const body =
    titleText("沿电场线方向电势降低，正电荷电势能减小") +
    // Uniform rightward electric field
    arrow(uid, 38, 60, 316, 60, "mut", 1.4) +
    arrow(uid, 38, 96, 316, 96, "mut", 1.4) +
    arrow(uid, 38, 132, 316, 132, "mut", 1.4) +
    `<text x="322" y="64" class="kl" fill="var(--muted)" font-weight="700">E</text>` +
    // Vertical equipotentials
    `<line x1="94" y1="42" x2="94" y2="148" stroke="var(--primary)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<line x1="180" y1="42" x2="180" y2="148" stroke="var(--primary)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<line x1="266" y1="42" x2="266" y2="148" stroke="var(--primary)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<text x="94" y="37" text-anchor="middle" class="kl" fill="var(--primary)">φA（高）</text>` +
    `<text x="180" y="37" text-anchor="middle" class="kl" fill="var(--primary)">φB</text>` +
    `<text x="266" y="37" text-anchor="middle" class="kl" fill="var(--primary)">φC（低）</text>` +
    // +q moving right
    `<circle cx="136" cy="96" r="10" fill="var(--err)"/>` +
    `<text x="136" y="100" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">+q</text>` +
    arrow(uid, 146, 96, 206, 96, "err", 2.2) +
    `<text x="176" y="88" text-anchor="middle" class="kl" fill="var(--err)">F电做正功</text>` +
    `<text x="180" y="160" text-anchor="middle" class="lbl">φA &gt; φB &gt; φC，正电荷 Eₚ 减小（负电荷相反）</text>` +
    capText("电场力做正功，电势能一定减小 (WAB = EpA − EpB)", 178);
  return svgWrap(uid, 190, "沿电场线电势降低与电势能变化", body, ["mut", "err"]);
};

REPLACEMENTS["B3U1S2K1|pf.要点[1]"] = () => {
  const uid = "b3u1s2k1";
  let fields = "";
  for (let x = 68; x <= 212; x += 36) {
    fields += arrow(uid, x, 50, x, 136, "mut", 1.1, ` opacity="0.65"`);
  }
  const body =
    titleText("带电粒子在匀强电场中类平抛偏转") +
    `<line x1="48" y1="48" x2="232" y2="48" stroke="var(--err)" stroke-width="3"/>` +
    `<text x="140" y="40" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">+  +  +  +  +</text>` +
    `<line x1="48" y1="138" x2="232" y2="138" stroke="var(--primary)" stroke-width="3"/>` +
    `<text x="140" y="154" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">−  −  −  −  −</text>` +
    fields +
    // Parabola across full plate length + straight tangent exit ray!
    `<path d="M24 88 L48 88 Q140 88 232 124 L316 156" fill="none" stroke="var(--accent)" stroke-width="2.2"/>` +
    `<line x1="48" y1="88" x2="290" y2="88" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<line x1="232" y1="88" x2="232" y2="124" stroke="var(--ok)" stroke-width="1.6"/>` +
    `<text x="240" y="109" class="kl" fill="var(--ok)" font-weight="700">y</text>` +
    `<text x="34" y="80" class="lbl">v₀</text>` +
    `<circle r="4.2" fill="var(--accent)"><animateMotion dur="3.4s" repeatCount="indefinite" path="M24 88 L48 88 Q140 88 232 124 L316 156"/></circle>` +
    `<text x="282" y="80" class="kl" fill="var(--muted)">E 向下</text>` +
    capText("沿板匀速 x = v₀t；垂直板匀加速 y = ½(qE/m)t²", 174);
  return svgWrap(uid, 186, "带电粒子在平行板间偏转", body, ["mut"]);
};

REPLACEMENTS["B3U1SX3K1|pf.要点[1]"] = () => {
  const uid = "b3u1sx3k1";
  // TRUE dipole equipotentials: closed loops around + and around -, plus straight vertical midline phi=0!
  const body =
    titleText("等量异种电荷：电场线与等势面处处垂直") +
    // Dipole electric field lines (+ at 104,96, - at 256,96)
    `<path d="M118 88 Q180 28 242 88" fill="none" stroke="var(--muted)" stroke-width="1.2" marker-end="url(#m_${uid}_mut)"/>` +
    `<path d="M118 92 Q180 62 242 92" fill="none" stroke="var(--muted)" stroke-width="1.2" marker-end="url(#m_${uid}_mut)"/>` +
    `<line x1="118" y1="96" x2="240" y2="96" stroke="var(--muted)" stroke-width="1.3" marker-end="url(#m_${uid}_mut)"/>` +
    `<path d="M118 100 Q180 130 242 100" fill="none" stroke="var(--muted)" stroke-width="1.2" marker-end="url(#m_${uid}_mut)"/>` +
    `<path d="M118 104 Q180 164 242 104" fill="none" stroke="var(--muted)" stroke-width="1.2" marker-end="url(#m_${uid}_mut)"/>` +
    // TRUE equipotential curves: nested ovals around + (shifted slightly inward) and around -, PLUS vertical phi=0 bisector!
    `<circle cx="104" cy="96" r="24" fill="none" stroke="var(--ok)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<circle cx="94" cy="96" r="46" fill="none" stroke="var(--ok)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `<line x1="180" y1="30" x2="180" y2="160" stroke="var(--ok)" stroke-width="1.6" stroke-dasharray="5 3"/>` +
    `<text x="180" y="25" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">φ = 0</text>` +
    `<circle cx="256" cy="96" r="24" fill="none" stroke="var(--ok)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<circle cx="266" cy="96" r="46" fill="none" stroke="var(--ok)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    // Right-angle marker at intersection (180,96)
    `<polyline points="180,89 187,89 187,96" fill="none" stroke="var(--ok)" stroke-width="1"/>` +
    // + and - charges
    `<circle cx="104" cy="96" r="13" fill="var(--err)"/>` +
    `<text x="104" y="101" text-anchor="middle" class="kl" fill="var(--card)" font-size="14" font-weight="700">+</text>` +
    `<circle cx="256" cy="96" r="13" fill="var(--primary)"/>` +
    `<text x="256" y="101" text-anchor="middle" class="kl" fill="var(--card)" font-size="14" font-weight="700">−</text>` +
    capText("中垂线是零等势面；沿同一等势面移动电荷不做功", 178);
  return svgWrap(uid, 190, "等量异种电荷电场线与等势面", body, ["mut"]);
};

REPLACEMENTS["B3U1SX3K2|pf.要点[2]"] = () => {
  const uid = "b3u1sx3k2";
  // Hollow conducting shell shielding interior!
  const body =
    titleText("静电屏蔽：金属空腔内部场强处处为零 (E内 = 0)") +
    // External field lines bending perpendicular into shell
    arrow(uid, 32, 62, 134, 68, "mut", 1.3) +
    arrow(uid, 32, 96, 128, 96, "mut", 1.3) +
    arrow(uid, 32, 130, 134, 124, "mut", 1.3) +
    arrow(uid, 226, 68, 324, 62, "mut", 1.3) +
    arrow(uid, 232, 96, 324, 96, "mut", 1.3) +
    arrow(uid, 226, 124, 324, 130, "mut", 1.3) +
    // Hollow shell (outer r=50, inner r=38)
    `<circle cx="180" cy="96" r="50" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="2"/>` +
    `<circle cx="180" cy="96" r="36" fill="var(--card)" stroke="var(--primary)" stroke-width="1.4"/>` +
    `<text x="180" y="99" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">E内 = 0</text>` +
    // Induced surface charges
    `<text x="137" y="79" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">−</text>` +
    `<text x="134" y="99" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">−</text>` +
    `<text x="137" y="121" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">−</text>` +
    `<text x="223" y="79" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">+</text>` +
    `<text x="226" y="99" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">+</text>` +
    `<text x="223" y="121" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">+</text>` +
    // Ground symbol
    `<line x1="180" y1="146" x2="180" y2="156" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="168" y1="156" x2="192" y2="156" stroke="var(--fg)" stroke-width="1.5"/>` +
    `<line x1="172" y1="160" x2="188" y2="160" stroke="var(--fg)" stroke-width="1.3"/>` +
    `<line x1="176" y1="164" x2="184" y2="164" stroke="var(--fg)" stroke-width="1.1"/>` +
    capText("感应电荷抵消内部外场，整个导体是等势体", 180);
  return svgWrap(uid, 192, "金属空腔静电屏蔽示意图", body, ["mut"]);
};

REPLACEMENTS["B3U1SX3K3|pf.要点[2]"] = () => {
  const uid = "b3u1sx3k3";
  let arrows = "";
  for (let x = 76; x <= 264; x += 47) {
    arrows += arrow(uid, x, 56, x, 134, "mut", 1.1, ` opacity="0.65"`);
  }
  const body =
    titleText("平行板电容器动态分析：C = εS/(4πkd)") +
    `<line x1="50" y1="52" x2="290" y2="52" stroke="var(--err)" stroke-width="3"/>` +
    `<text x="170" y="43" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">+  +  +  +  +（正对面积 S）</text>` +
    `<line x1="50" y1="138" x2="290" y2="138" stroke="var(--primary)" stroke-width="3"/>` +
    `<text x="170" y="155" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">−  −  −  −  −</text>` +
    arrows +
    // Translucent dielectric slab sliding in
    `<rect x="196" y="64" width="84" height="62" rx="4" fill="var(--accent)" opacity="0.18" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="4 2"/>` +
    `<text x="238" y="99" text-anchor="middle" class="kl" fill="var(--accent)" font-weight="700">介质 εᵣ</text>` +
    dimLine(uid, 314, 54, 314, 136, "mut", 1.4) +
    `<text x="322" y="99" class="kl" fill="var(--fg)" font-weight="700">d</text>` +
    capText("接电源：U 不变；断开电源：Q 不变（d 变 E 不变）", 176);
  return svgWrap(uid, 188, "平行板电容器动态分析", body, ["mut"], ["mut"]);
};

REPLACEMENTS["B3U2S1K1|pf.公式[0]"] = () => {
  const uid = "b3u2s1k1";
  const body =
    titleText("线性元件：U-I 图是过原点的直线，斜率 = 电阻 R") +
    axes(uid, 52, 146, 326, 34, "I", "U") +
    // Anchored STRICTLY at origin (52, 146)
    `<line x1="52" y1="146" x2="298" y2="80" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<line x1="52" y1="146" x2="218" y2="44" stroke="var(--err)" stroke-width="2" stroke-dasharray="5 3"/>` +
    `<text x="224" y="49" class="kl" fill="var(--err)" font-weight="700">R₂（陡，阻值大）</text>` +
    `<text x="302" y="84" class="kl" fill="var(--primary)" font-weight="700">R₁</text>` +
    `<circle r="3.6" fill="var(--accent)"><animateMotion dur="3.4s" repeatCount="indefinite" path="M52 146 L298 80"/></circle>` +
    capText("斜率越大电阻越大；I-U 图中斜率则是 1/R", 174);
  return svgWrap(uid, 186, "欧姆定律 U-I 直线对比", body, ["mut"]);
};

REPLACEMENTS["B3U2SX2K2|pf.要点[0]"] = () => {
  const uid = "b3u2sx2k2";
  const body =
    titleText("电表改装：并联小电阻扩流，串联大电阻扩压") +
    // Left: Ammeter (shunt parallel)
    `<rect x="14" y="32" width="156" height="118" rx="8" fill="var(--card-alt)" stroke="var(--border)"/>` +
    `<text x="92" y="49" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">改电流表（并联分流）</text>` +
    `<line x1="28" y1="90" x2="48" y2="90" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="136" y1="90" x2="156" y2="90" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<path d="M48 90 L48 70 L80 70 M104 70 L136 70 L136 90 M48 90 L48 114 L72 114 M112 114 L136 114 L136 90" fill="none" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="92" cy="70" r="11" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="92" y="74" text-anchor="middle" class="kl" fill="var(--primary)">G</text>` +
    resistorRect(92, 114, 40, 16, "var(--warn)", "R并", "var(--warn)") +
    `<circle cx="48" cy="90" r="2.6" fill="var(--fg)"/><circle cx="136" cy="90" r="2.6" fill="var(--fg)"/>` +
    `<text x="92" y="141" text-anchor="middle" class="lbl">IgRg = (I−Ig)R并</text>` +
    // Right: Voltmeter (series multiplier)
    `<rect x="184" y="32" width="162" height="118" rx="8" fill="var(--card-alt)" stroke="var(--border)"/>` +
    `<text x="265" y="49" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">改电压表（串联分压）</text>` +
    `<line x1="198" y1="92" x2="218" y2="92" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="230" cy="92" r="11" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="230" y="96" text-anchor="middle" class="kl" fill="var(--primary)">G</text>` +
    `<line x1="241" y1="92" x2="266" y2="92" stroke="var(--fg)" stroke-width="1.6"/>` +
    resistorRect(288, 92, 44, 16, "var(--ok)", "R串", "var(--ok)") +
    `<line x1="310" y1="92" x2="332" y2="92" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="265" y="141" text-anchor="middle" class="lbl">U = Ig(Rg + R串)</text>` +
    capText("改装不改变表头本身的满偏电流 Ig 与内阻 Rg", 176);
  return svgWrap(uid, 188, "电表改装分流与分压电路", body, []);
};

REPLACEMENTS["B3U2SX2K3|pf.要点[1]"] = () => {
  const uid = "b3u2sx2k3";
  const body =
    titleText("纯电阻 vs 非纯电阻（电动机）：欧姆定律是否适用") +
    // Left: Pure resistor
    `<rect x="14" y="30" width="156" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="92" y="47" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">纯电阻电路</text>` +
    `<line x1="32" y1="92" x2="64" y2="92" stroke="var(--fg)" stroke-width="1.6"/>` +
    resistorRect(92, 92, 56, 22, "var(--primary)", "R", "var(--primary)") +
    `<line x1="120" y1="92" x2="152" y2="92" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<text x="92" y="128" text-anchor="middle" class="kl" fill="var(--fg)">UI = I²R = U²/R</text>` +
    `<text x="92" y="144" text-anchor="middle" class="lbl">电能全部转化为热</text>` +
    // Right: Motor (non-pure)
    `<rect x="184" y="30" width="162" height="122" rx="9" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="265" y="47" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">非纯电阻（电动机）</text>` +
    `<line x1="204" y1="92" x2="238" y2="92" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<circle cx="256" cy="92" r="18" fill="var(--card)" stroke="var(--err)" stroke-width="1.8"/>` +
    `<text x="256" y="96" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">M</text>` +
    `<line x1="274" y1="92" x2="296" y2="92" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="296" y1="92" x2="296" y2="112" stroke="var(--muted)" stroke-width="1.3"/>` +
    `<rect x="286" y="106" width="20" height="14" rx="2" fill="var(--ok)" opacity="0.8"/>` +
    arrow(uid, 316, 118, 316, 86, "ok", 1.8) +
    `<text x="322" y="102" class="lbl" fill="var(--ok)">P机</text>` +
    `<text x="265" y="142" text-anchor="middle" class="kl" fill="var(--err)">UI = I²r + P机（UI &gt; I²r）</text>` +
    capText("电动机卡住不转时才是纯电阻，正常转动禁用 U = IR", 176);
  return svgWrap(uid, 188, "纯电阻与电动机功率对比", body, ["ok"]);
};

REPLACEMENTS["B3U2SX2KZ1|pf.原理[0]"] = () => {
  const uid = "b3u2sx2kz1";
  // Line strictly touches U-axis (52,52) and I-axis (288,146)!
  const body =
    titleText("测定电源电动势与内阻：U-I 图截距与斜率") +
    axes(uid, 52, 146, 326, 34, "I", "U") +
    `<line x1="52" y1="52" x2="288" y2="146" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<circle cx="52" cy="52" r="4.2" fill="var(--err)"/>` +
    `<text x="58" y="47" class="kl" fill="var(--err)" font-weight="700">纵截距 = E</text>` +
    `<circle cx="288" cy="146" r="4.2" fill="var(--accent)"/>` +
    `<text x="288" y="160" text-anchor="middle" class="kl" fill="var(--accent)" font-weight="700">I短 = E/r</text>` +
    // Slope triangle
    `<line x1="120" y1="79" x2="120" y2="117" stroke="var(--ok)" stroke-width="1.4" stroke-dasharray="3 2"/>` +
    `<line x1="120" y1="117" x2="215" y2="117" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="3 2"/>` +
    `<text x="114" y="102" text-anchor="end" class="kl" fill="var(--ok)">ΔU</text>` +
    `<text x="167" y="130" text-anchor="middle" class="lbl">ΔI</text>` +
    `<text x="190" y="88" class="kl" fill="var(--primary)" font-weight="700">|k| = ΔU/ΔI = r</text>` +
    capText("公式 U = E − Ir；注意坐标轴是否从零开始", 176);
  return svgWrap(uid, 188, "测电动势内阻 U-I 图截距斜率", body, ["mut"]);
};

REPLACEMENTS["B3U2SX2KZ2|pf.规律[0]"] = () => {
  const uid = "b3u2sx2kz2";
  // Smooth curve strictly from origin (52,146), flattening upward (I-U graph)
  const body =
    titleText("小灯泡伏安特性 (I-U 图)：温度升高，阻值变大") +
    axes(uid, 52, 146, 326, 34, "U", "I") +
    `<path d="M52 146 Q116 74 306 58" fill="none" stroke="var(--primary)" stroke-width="2.5"/>` +
    // Secant from origin showing R = U/I
    `<line x1="52" y1="146" x2="226" y2="70" stroke="var(--warn)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<circle cx="226" cy="70" r="3.8" fill="var(--warn)"/>` +
    `<text x="226" y="59" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">R = U/I（割线倒数）</text>` +
    `<circle r="3.8" fill="var(--accent)"><animateMotion dur="3.6s" repeatCount="indefinite" path="M52 146 Q116 74 306 58"/></circle>` +
    capText("求某状态电阻须用该点与原点连线斜率的倒数，非切线斜率", 174);
  return svgWrap(uid, 186, "小灯泡 I-U 非线性特性曲线", body, ["mut"]);
};

REPLACEMENTS["B3U2SX2KZ3|pf.读数[0]"] = () => {
  const uid = "b3u2sx2kz3";
  // Authentic micrometer screw gauge (螺旋测微器) showing reading 2.700 mm!
  let sleeveTicks = "";
  // 0, 1, 2 mm above centerline y=88; 0.5, 1.5, 2.5 below centerline
  for (let i = 0; i <= 2; i++) {
    const x = 66 + i * 44;
    sleeveTicks +=
      `<line x1="${x}" y1="68" x2="${x}" y2="88" stroke="var(--fg)" stroke-width="1.4"/>` +
      `<text x="${x}" y="63" text-anchor="middle" class="lbl">${i}</text>`;
    const xh = x + 22;
    sleeveTicks += `<line x1="${xh}" y1="88" x2="${xh}" y2="104" stroke="var(--fg)" stroke-width="1.4"/>`;
  }
  let drumTicks = "";
  // Thimble centered on reading 20 (y=88)
  const vals = [25, 20, 15];
  vals.forEach((v, idx) => {
    const y = 60 + idx * 28;
    drumTicks +=
      `<line x1="192" y1="${y}" x2="210" y2="${y}" stroke="${v === 20 ? "var(--err)" : "var(--fg)"}" stroke-width="${v === 20 ? "2" : "1.3"}"/>` +
      `<text x="216" y="${y + 4}" class="kl" fill="${v === 20 ? "var(--err)" : "var(--fg)"}" font-weight="${v === 20 ? "700" : "400"}">${v}</text>`;
  });
  const body =
    titleText("螺旋测微器读数：固定刻度 + 可动刻度 × 0.01 mm（需估读）") +
    // Fixed sleeve
    `<rect x="44" y="48" width="148" height="80" rx="4" fill="var(--card-alt)" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<line x1="48" y1="88" x2="192" y2="88" stroke="var(--fg)" stroke-width="1.3"/>` +
    sleeveTicks +
    // Rotating thimble
    `<rect x="192" y="38" width="66" height="100" rx="5" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    drumTicks +
    `<text x="118" y="144" text-anchor="middle" class="lbl" fill="var(--primary)">固定：2.5 mm</text>` +
    `<text x="225" y="152" text-anchor="middle" class="lbl" fill="var(--err)">可动：20.0×0.01</text>` +
    `<text x="308" y="84" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">读数结果</text>` +
    `<text x="308" y="102" text-anchor="middle" class="key" fill="var(--ok)">2.700 mm</text>` +
    capText("ρ = πd²R/(4L)；千分尺必须估读到小数点后三位 (0.001 mm)", 176);
  return svgWrap(uid, 188, "螺旋测微器读数示范", body, []);
};

REPLACEMENTS["B3U3S1K1|pf.公式[0]"] = () => {
  const uid = "b3u3s1k1";
  const body =
    titleText("安培力大小与方向：F = BIL sinθ（左手定则判方向）") +
    // Left: B perp I (F=BIL upward)
    `<rect x="14" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="94" y="47" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">B ⊥ I（安培力最大）</text>` +
    `<g fill="var(--muted)" font-size="11" opacity="0.7">` +
    `<text x="36" y="72">×</text><text x="72" y="72">×</text><text x="108" y="72">×</text><text x="144" y="72">×</text>` +
    `<text x="36" y="122">×</text><text x="72" y="122">×</text><text x="108" y="122">×</text><text x="144" y="122">×</text>` +
    `</g>` +
    arrow(uid, 34, 98, 152, 98, "pri", 3) +
    `<text x="142" y="112" class="kl" fill="var(--primary)" font-weight="700">I</text>` +
    // Left-hand rule: B into screen, I right -> F UP!
    arrow(uid, 94, 98, 94, 58, "err", 2.4) +
    `<text x="102" y="68" class="kl" fill="var(--err)" font-weight="700">F=BIL</text>` +
    `<text x="94" y="142" text-anchor="middle" class="lbl">F 向上（左手定则）</text>` +
    // Right: B parallel I (F=0)
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<text x="266" y="47" text-anchor="middle" class="kl" fill="var(--muted)" font-weight="700">B ∥ I（不受安培力）</text>` +
    arrow(uid, 206, 76, 326, 76, "acc", 1.5) +
    arrow(uid, 206, 118, 326, 118, "acc", 1.5) +
    `<text x="318" y="69" class="lbl" fill="var(--accent)">B</text>` +
    arrow(uid, 210, 97, 322, 97, "pri", 3) +
    `<text x="266" y="90" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">I</text>` +
    `<text x="266" y="142" text-anchor="middle" class="kl" fill="var(--muted)" font-weight="700">θ = 0° ⇒ F = 0</text>` +
    capText("B = F/(IL) 是定义式，B 由磁场本身决定，与 F、I 无关", 176);
  return svgWrap(uid, 188, "安培力垂直与平行磁场对比", body, ["pri", "err", "acc"]);
};

REPLACEMENTS["B3U3SX2K1|pf.要点[1]"] = () => {
  const uid = "b3u3sx2k1";
  const body =
    titleText("磁感线是闭合曲线：磁体外部 N→S，内部 S→N") +
    // Bar magnet
    `<rect x="116" y="78" width="64" height="32" fill="var(--err)" opacity="0.9"/>` +
    `<rect x="180" y="78" width="64" height="32" fill="var(--primary)" opacity="0.9"/>` +
    `<text x="148" y="99" text-anchor="middle" class="key" fill="var(--card)">N</text>` +
    `<text x="212" y="99" text-anchor="middle" class="key" fill="var(--card)">S</text>` +
    // External closed loops N -> S
    `<path d="M116 84 C38 22 322 22 244 84" fill="none" stroke="var(--primary)" stroke-width="1.5"/>` +
    `<path d="M116 104 C38 166 322 166 244 104" fill="none" stroke="var(--primary)" stroke-width="1.5"/>` +
    arrow(uid, 174, 38, 190, 38, "pri", 1.8) +
    arrow(uid, 174, 150, 190, 150, "pri", 1.8) +
    // Internal dashed lines S -> N (below N/S letters, clearly readable)
    arrow(uid, 216, 106, 144, 106, "wrn", 1.6, ` stroke-dasharray="4 3"`) +
    `<text x="180" y="31" text-anchor="middle" class="lbl" fill="var(--primary)">外部 N → S</text>` +
    `<text x="180" y="164" text-anchor="middle" class="lbl" fill="var(--primary)">外部 N → S</text>` +
    `<text x="180" y="122" text-anchor="middle" class="lbl" fill="var(--warn)">内部 S → N（闭合）</text>` +
    capText("磁感线永不相交；越密磁场越强；切线方向即 N 极受力方向", 180);
  return svgWrap(uid, 192, "条形磁铁闭合磁感线", body, ["pri", "wrn"]);
};

REPLACEMENTS["B3U3SX2K2|pf.要点[0]"] = () => {
  const uid = "b3u3sx2k2";
  // Right-Hand Rule: UPWARD current I => CCW viewed from above (rightward on front arc, leftward on back arc!)
  const body =
    titleText("安培定则：右手握导线，拇指指电流 I，四指绕磁场 B") +
    // Left: 3D perspective concentric ellipses around vertical wire with UPWARD I
    `<line x1="126" y1="154" x2="126" y2="108" stroke="var(--primary)" stroke-width="3"/>` +
    `<ellipse cx="126" cy="96" rx="34" ry="13" fill="none" stroke="var(--ok)" stroke-width="1.5"/>` +
    `<ellipse cx="126" cy="96" rx="58" ry="22" fill="none" stroke="var(--ok)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    // Front arc arrowheads pointing RIGHT (+x) for CCW from above!
    arrow(uid, 120, 109, 134, 109, "ok", 1.8) +
    arrow(uid, 120, 118, 134, 118, "ok", 1.8) +
    // Upper wire segment with UP arrow
    arrow(uid, 126, 96, 126, 36, "pri", 3) +
    `<text x="136" y="48" class="kl" fill="var(--primary)" font-weight="700">I（向上）</text>` +
    `<text x="184" y="106" class="kl" fill="var(--ok)" font-weight="700">B</text>` +
    // Right: Top view (dot = I out of screen -> CCW circle!)
    `<circle cx="276" cy="92" r="34" fill="none" stroke="var(--ok)" stroke-width="1.6"/>` +
    arrow(uid, 276, 58, 262, 58, "ok", 1.8) +
    arrow(uid, 276, 126, 290, 126, "ok", 1.8) +
    `<circle cx="276" cy="92" r="10" fill="var(--card)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<circle cx="276" cy="92" r="3.2" fill="var(--primary)"/>` +
    `<text x="276" y="146" text-anchor="middle" class="lbl">俯视图：⊙ I 出纸 → 逆时针 B</text>` +
    capText("磁感应强度是矢量，多导线某点磁场按平行四边形叠加", 174);
  return svgWrap(uid, 186, "安培定则直导线磁场方向", body, ["ok", "pri"]);
};

REPLACEMENTS["B3U3SX2KD1|pf.公式[0]"] = () => {
  const uid = "b3u3sx2kd1";
  const body =
    titleText("磁通量：Φ = B · S⊥ = BS cosθ（B 与法线夹角 θ）") +
    // Left: Perpendicular loop (Phi = BS)
    `<text x="92" y="40" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">垂直穿入：Φ = BS</text>` +
    `<polygon points="74,60 110,48 110,126 74,138" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    arrow(uid, 32, 74, 150, 74, "ok", 1.6) +
    arrow(uid, 32, 94, 150, 94, "ok", 1.6) +
    arrow(uid, 32, 114, 150, 114, "ok", 1.6) +
    `<text x="154" y="98" class="lbl" fill="var(--ok)">B</text>` +
    // Right: Tilted loop (Phi = BS cos theta)
    `<text x="266" y="40" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">倾斜放置：Φ = BS cosθ</text>` +
    `<polygon points="228,84 294,68 302,110 236,126" fill="var(--card-alt)" stroke="var(--warn)" stroke-width="1.8"/>` +
    arrow(uid, 206, 84, 324, 84, "ok", 1.5) +
    arrow(uid, 206, 108, 324, 108, "ok", 1.5) +
    `<text x="266" y="146" text-anchor="middle" class="lbl">平行 B 时 Φ = 0</text>` +
    capText("Φ 是标量但有正负；ΔΦ = Φ₂ − Φ₁，有变化才有感应电流", 174);
  return svgWrap(uid, 186, "磁通量有效面积示意图", body, ["ok"]);
};

// ---------------- BOOK 4: 选必一 ----------------

REPLACEMENTS["X1U1S1K1|pf.概念[0]"] = () => {
  const uid = "x1u1s1k1";
  const body =
    titleText("动量与冲量：碰撞过程时间极短，I = Ft = Δp") +
    hatchedLine(22, 128, 338, 128, "down") +
    // Approaching collision pair with opposing internal impulse arrows
    `<circle cx="132" cy="104" r="22" fill="var(--primary)"/>` +
    `<text x="132" y="109" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">A</text>` +
    `<circle cx="218" cy="104" r="22" fill="var(--ok)"/>` +
    `<text x="218" y="109" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">B</text>` +
    arrow(uid, 156, 104, 194, 104, "err", 2.2) +
    arrow(uid, 194, 104, 156, 104, "wrn", 2.2) +
    `<text x="175" y="70" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">内力 F、F′（等大反向）</text>` +
    arrow(uid, 72, 104, 108, 104, "pri", 2.2) +
    `<text x="90" y="95" text-anchor="middle" class="lbl" fill="var(--primary)">v₁</text>` +
    arrow(uid, 242, 104, 286, 104, "ok", 2.2) +
    `<text x="264" y="95" text-anchor="middle" class="lbl" fill="var(--ok)">v₂</text>` +
    capText("动量 p = mv 与冲量 I = Ft 都是矢量，先规定正方向", 174);
  return svgWrap(uid, 186, "碰撞冲量与动量变化", body, ["err", "wrn", "pri", "ok"]);
};

REPLACEMENTS["X1U1S1K2|diagram"] = () => {
  const uid = "x1u1s1k2diag";
  // Physics-accurate collision animation: m1 approaches stationary m2, hits at t=0.45, then m2 moves right while m1 slows!
  const body =
    hatchedLine(22, 112, 338, 112, "down") +
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;86 0;112 0;0 0" keyTimes="0;0.45;0.9;1" dur="4s" repeatCount="indefinite"/>` +
    `<circle cx="76" cy="94" r="17" fill="var(--primary)"/>` +
    `<text x="76" y="99" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">m₁</text></g>` +
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;0 0;96 0;0 0" keyTimes="0;0.45;0.9;1" dur="4s" repeatCount="indefinite"/>` +
    `<circle cx="196" cy="94" r="17" fill="var(--ok)"/>` +
    `<text x="196" y="99" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">m₂</text></g>` +
    arrow(uid, 96, 68, 146, 68, "pri", 2.0) +
    `<text x="121" y="60" text-anchor="middle" class="lbl" fill="var(--primary)">v₁</text>` +
    `<text x="196" y="64" text-anchor="middle" class="lbl">碰前静止</text>` +
    `<text x="180" y="156" text-anchor="middle" class="key">m₁v₁ = m₁v₁′ + m₂v₂′（+x 方向）</text>`;
  return svgWrap(uid, 170, "一维碰撞动量守恒动画", body, ["pri"]);
};

REPLACEMENTS["X1U1S1K2|pf.公式[0]"] = () => {
  const uid = "x1u1s1k2pf";
  const body =
    titleText("动量守恒定律：碰前总动量 ＝ 碰后总动量") +
    arrow(uid, 274, 34, 336, 34, "mut", 1.5) +
    `<text x="305" y="27" text-anchor="middle" class="lbl">正方向 +x</text>` +
    // Before row
    `<text x="20" y="66" class="kl" fill="var(--primary)" font-weight="700">碰前</text>` +
    `<line x1="58" y1="80" x2="328" y2="80" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<circle cx="96" cy="64" r="15" fill="var(--primary)"/><text x="96" y="68" text-anchor="middle" class="kl" fill="var(--card)">m₁</text>` +
    arrow(uid, 114, 64, 166, 64, "pri", 2.0) +
    `<text x="140" y="56" text-anchor="middle" class="lbl" fill="var(--primary)">v₁</text>` +
    `<circle cx="226" cy="64" r="15" fill="var(--ok)"/><text x="226" y="68" text-anchor="middle" class="kl" fill="var(--card)">m₂</text>` +
    arrow(uid, 244, 64, 276, 64, "ok", 2.0) +
    `<text x="260" y="56" text-anchor="middle" class="lbl" fill="var(--ok)">v₂</text>` +
    // After row
    `<text x="20" y="128" class="kl" fill="var(--err)" font-weight="700">碰后</text>` +
    `<line x1="58" y1="142" x2="328" y2="142" stroke="var(--muted)" stroke-width="1.2"/>` +
    `<circle cx="144" cy="126" r="15" fill="var(--primary)"/><text x="144" y="130" text-anchor="middle" class="kl" fill="var(--card)">m₁</text>` +
    arrow(uid, 162, 126, 190, 126, "pri", 2.0) +
    `<text x="176" y="118" text-anchor="middle" class="lbl" fill="var(--primary)">v₁′</text>` +
    `<circle cx="226" cy="126" r="15" fill="var(--ok)"/><text x="226" y="130" text-anchor="middle" class="kl" fill="var(--card)">m₂</text>` +
    arrow(uid, 244, 126, 304, 126, "ok", 2.0) +
    `<text x="274" y="118" text-anchor="middle" class="lbl" fill="var(--ok)">v₂′</text>` +
    capText("m₁v₁ + m₂v₂ = m₁v₁′ + m₂v₂′（需满足不穿透与动能不增）", 174);
  return svgWrap(uid, 186, "碰撞前后动量守恒", body, ["mut", "pri", "ok"]);
};

REPLACEMENTS["X1U1S1KD1|pf.公式[0]"] = () => {
  const uid = "x1u1s1kd1";
  // Smooth pulse curve resting STRICTLY on t-axis y=146
  const body =
    titleText("动量定理：F-t 图线与 t 轴围成的面积就是冲量 I") +
    `<path d="M74 146 Q142 32 238 146 Z" fill="var(--primary)" opacity="0.2"/>` +
    axes(uid, 52, 146, 326, 34, "t", "F") +
    `<path d="M74 146 Q142 32 238 146" fill="none" stroke="var(--primary)" stroke-width="2.5"/>` +
    `<text x="150" y="124" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">面积 = I = Δp</text>` +
    `<line x1="74" y1="106" x2="238" y2="106" stroke="var(--err)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<text x="244" y="110" class="kl" fill="var(--err)">平均力 F̄</text>` +
    `<text x="74" y="160" text-anchor="middle" class="lbl">t₁</text>` +
    `<text x="238" y="160" text-anchor="middle" class="lbl">t₂</text>` +
    capText("碰撞缓冲延长作用时间 Δt，可显著减小平均冲击力 F̄", 176);
  return svgWrap(uid, 188, "F-t 图像冲量面积", body, ["mut"]);
};

REPLACEMENTS["X1U1SX2K1|pf.要点[0]"] = () => {
  const uid = "x1u1sx2k1";
  // TRUE recoil: A & B start together near center and move APART!
  const body =
    titleText("反冲运动：系统总动量为 0，两部分向相反方向飞开") +
    hatchedLine(22, 126, 338, 126, "down") +
    `<line x1="180" y1="48" x2="180" y2="130" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3"/>` +
    // Left A moving LEFT (-34)
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;-38 0;0 0" dur="3.4s" repeatCount="indefinite"/>` +
    `<circle cx="156" cy="102" r="20" fill="var(--primary)"/>` +
    `<text x="156" y="107" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">m₁</text>` +
    arrow(uid, 134, 102, 86, 102, "pri", 2.2) +
    `<text x="110" y="92" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">v₁</text></g>` +
    // Right B moving RIGHT (+44)
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;48 0;0 0" dur="3.4s" repeatCount="indefinite"/>` +
    `<circle cx="196" cy="102" r="14" fill="var(--ok)"/>` +
    `<text x="196" y="106" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700" font-size="9">m₂</text>` +
    arrow(uid, 212, 102, 272, 102, "ok", 2.2) +
    `<text x="242" y="92" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">v₂</text></g>` +
    `<text x="180" y="42" text-anchor="middle" class="lbl">初始静止（共同质心不变）</text>` +
    capText("0 = m₁v₁ + m₂v₂；满足 m₁|x₁| = m₂|x₂|（人船模型）", 174);
  return svgWrap(uid, 186, "反冲运动分离示意图", body, ["pri", "ok"]);
};

REPLACEMENTS["X1U1SX2K2|pf.要点[0]"] = () => {
  const uid = "x1u1sx2k2";
  const body =
    titleText("碰撞合理性三大判据：动量守恒、动能不增、不穿透") +
    `<rect x="14" y="34" width="332" height="106" rx="9" fill="var(--card-alt)" stroke="var(--border)"/>` +
    `<text x="28" y="60" class="kl" fill="var(--primary)" font-weight="700">① 动量守恒</text>` +
    `<text x="122" y="60" class="kl" fill="var(--fg)">m₁v₁ + m₂v₂ = m₁v₁′ + m₂v₂′</text>` +
    `<text x="28" y="90" class="kl" fill="var(--ok)" font-weight="700">② 动能不增</text>` +
    `<text x="122" y="90" class="kl" fill="var(--fg)">½m₁v₁²+½m₂v₂² ≥ ½m₁v₁′²+½m₂v₂′²</text>` +
    `<text x="28" y="120" class="kl" fill="var(--err)" font-weight="700">③ 速度合理</text>` +
    `<text x="122" y="120" class="kl" fill="var(--fg)">碰后不穿透：v₂′ ≥ v₁′（追尾碰撞）</text>` +
    capText("弹性碰撞取等号 (v₁′=v₂′−v₁+v₂)；完全非弹性碰后共速", 174);
  return svgWrap(uid, 186, "碰撞三大合理性判据", body, []);
};

REPLACEMENTS["X1U2S1K1|pf.规律[0]"] = () => {
  const uid = "x1u2s1k1";
  // WELDED spring + block oscillation!
  const L0 = 112;
  const wallX = 48;
  const cy = 96;
  const dx = 22;
  const sMax = (L0 + dx) / L0;
  const sMin = (L0 - dx) / L0;
  const body =
    titleText("简谐运动：F = −kx（回复力总指向平衡位置 O）") +
    hatchedLine(wallX, 52, wallX, 134, "left", 9, 5) +
    hatchedLine(wallX, 118, 326, 118, "down", 12, 5) +
    // Equilibrium line O
    `<line x1="${wallX + L0 + 24}" y1="52" x2="${wallX + L0 + 24}" y2="142" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<text x="${wallX + L0 + 24}" y="156" text-anchor="middle" class="lbl">O</text>` +
    // Welded scaling spring anchored at wallX
    `<g transform="translate(${wallX}, ${cy})"><g><animateTransform attributeName="transform" type="scale" values="1 1;${fmt(sMax)} 1;${fmt(sMin)} 1;1 1" dur="3.6s" repeatCount="indefinite"/>` +
    `<path d="${springUnitPath(L0, 6, 7)}" fill="none" stroke="var(--primary)" stroke-width="2"/></g></g>` +
    // Block synced to exact tip of spring
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;${dx} 0;${-dx} 0;0 0" dur="3.6s" repeatCount="indefinite"/>` +
    `<rect x="${wallX + L0}" y="76" width="48" height="42" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="${wallX + L0 + 24}" y="101" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">m</text></g>` +
    // Displacement x right & restoring force F left
    arrow(uid, 184, 56, 240, 56, "ok", 2.0) +
    `<text x="212" y="48" text-anchor="middle" class="kl" fill="var(--ok)">位移 x</text>` +
    arrow(uid, 240, 68, 184, 68, "err", 2.0) +
    `<text x="268" y="71" class="kl" fill="var(--err)">回复力 F=−kx</text>` +
    capText("位移 x、速度 v、加速度 a 均按正弦规律周期性变化", 176);
  return svgWrap(uid, 188, "简谐运动弹簧振子与回复力", body, ["ok", "err"]);
};

REPLACEMENTS["X1U2S1K2|pf.要点[0]"] = () => {
  const uid = "x1u2s1k2";
  // Smooth Lorentzian resonance curve peaking at f0=180
  const f = (x) => 144 - 92 / (1 + Math.pow((x - 180) / 26, 2));
  const pathD = curvePath(f, 58, 312, 48);
  const body =
    titleText("共振曲线：驱动力频率 f 等于固有频率 f₀ 时振幅最大") +
    axes(uid, 52, 146, 326, 34, "f", "A") +
    `<path d="${pathD}" fill="none" stroke="var(--primary)" stroke-width="2.4"/>` +
    `<line x1="180" y1="52" x2="180" y2="146" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `<circle cx="180" cy="52" r="4.2" fill="var(--err)"/>` +
    `<text x="180" y="43" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">共振峰</text>` +
    `<text x="180" y="160" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">f₀</text>` +
    capText("受迫振动稳定后的频率等于驱动力频率 f，而非 f₀", 176);
  return svgWrap(uid, 188, "受迫振动共振曲线", body, ["mut"]);
};

REPLACEMENTS["X1U2SX2K1|pf.要点[0]"] = () => {
  const uid = "x1u2sx2k1";
  // Energy vs displacement parabola diagram: Ep = 1/2 kx^2, Ek = E - Ep, E = const!
  const cx = 186;
  const fEp = (x) => 142 - 0.0082 * (x - cx) * (x - cx); // at +-100: y=60
  const fEk = (x) => 60 + 0.0082 * (x - cx) * (x - cx);
  const body =
    titleText("简谐运动能量：动能 Eₖ 与势能 Eₚ 相互转化，总能守恒") +
    axes(uid, 52, 142, 326, 34, "x", "E", false) +
    `<line x1="${cx}" y1="142" x2="${cx}" y2="42" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<line x1="86" y1="60" x2="286" y2="60" stroke="var(--primary)" stroke-width="1.8" stroke-dasharray="5 3"/>` +
    `<path d="${curvePath(fEp, 86, 286, 40)}" fill="none" stroke="var(--err)" stroke-width="2.2"/>` +
    `<path d="${curvePath(fEk, 86, 286, 40)}" fill="none" stroke="var(--ok)" stroke-width="2.2"/>` +
    `<text x="86" y="156" text-anchor="middle" class="lbl">−A</text>` +
    `<text x="${cx}" y="156" text-anchor="middle" class="lbl">O</text>` +
    `<text x="286" y="156" text-anchor="middle" class="lbl">+A</text>` +
    `<text x="292" y="64" class="kl" fill="var(--primary)" font-weight="700">E总</text>` +
    `<text x="116" y="110" class="kl" fill="var(--err)" font-weight="700">Eₚ</text>` +
    `<text x="116" y="80" class="kl" fill="var(--ok)" font-weight="700">Eₖ</text>` +
    capText("平衡位置 O 动能最大；±A 处势能最大；E总 = ½kA²", 176);
  return svgWrap(uid, 188, "简谐运动 E-x 能量曲线", body, ["mut"]);
};

REPLACEMENTS["X1U2SX2K2|pf.要点[0]"] = () => {
  const uid = "x1u2sx2k2";
  const L0 = 112, wallX = 48, cy = 96, dx = 22;
  const sMax = (L0 + dx) / L0, sMin = (L0 - dx) / L0;
  const body =
    titleText("弹簧振子：周期 T = 2π√(m/k)，与振幅 A 无关") +
    hatchedLine(wallX, 54, wallX, 132, "left", 9, 5) +
    hatchedLine(wallX, 118, 326, 118, "down", 12, 5) +
    `<line x1="162" y1="54" x2="162" y2="140" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<line x1="184" y1="54" x2="184" y2="140" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<line x1="206" y1="54" x2="206" y2="140" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<text x="162" y="154" text-anchor="middle" class="lbl">−A</text>` +
    `<text x="184" y="154" text-anchor="middle" class="lbl">O</text>` +
    `<text x="206" y="154" text-anchor="middle" class="lbl">+A</text>` +
    `<g transform="translate(${wallX}, ${cy})"><g><animateTransform attributeName="transform" type="scale" values="1 1;${fmt(sMax)} 1;${fmt(sMin)} 1;1 1" dur="3.4s" repeatCount="indefinite"/>` +
    `<path d="${springUnitPath(L0, 6, 7)}" fill="none" stroke="var(--primary)" stroke-width="2"/></g></g>` +
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;${dx} 0;${-dx} 0;0 0" dur="3.4s" repeatCount="indefinite"/>` +
    `<rect x="${wallX + L0}" y="76" width="48" height="42" rx="4" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="${wallX + L0 + 24}" y="101" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">m</text></g>` +
    `<text x="278" y="88" text-anchor="middle" class="kl" fill="var(--accent)" font-weight="700">k（劲度系数）</text>` +
    `<text x="278" y="108" text-anchor="middle" class="kl" fill="var(--fg)">T = 2π√(m/k)</text>` +
    capText("质量 m 越大周期越长，弹簧越硬 (k 越大) 周期越短", 176);
  return svgWrap(uid, 188, "弹簧振子周期公式图", body, []);
};

REPLACEMENTS["X1U3S1K1|diagram"] = () => {
  const uid = "x1u3s1k1diag";
  // Sine wave with FULL wavelength = 160 px (crest at 58 to crest at 218)!
  // Highlighted particle oscillates STRICTLY VERTICALLY in place!
  const wave = curvePath((x) => 86 - 38 * Math.sin(((x - 18) / 160) * 2 * Math.PI), 18, 338, 64);
  const body =
    `<line x1="18" y1="86" x2="342" y2="86" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    `<path d="${wave}" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    // Full crest-to-crest lambda: x=58 to x=218
    `<line x1="58" y1="48" x2="58" y2="32" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 2"/>` +
    `<line x1="218" y1="48" x2="218" y2="32" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 2"/>` +
    dimLine(uid, 60, 36, 216, 36, "ok", 1.6) +
    `<text x="138" y="29" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">λ（相邻波峰间距）</text>` +
    // Amplitude A
    dimLine(uid, 58, 50, 58, 84, "err", 1.4) +
    `<text x="48" y="71" text-anchor="end" class="kl" fill="var(--err)" font-weight="700">A</text>` +
    // Particle oscillating STRICTLY VERTICALLY at x=138!
    `<line x1="138" y1="48" x2="138" y2="124" stroke="var(--accent)" stroke-width="1.1" stroke-dasharray="2 2"/>` +
    `<circle cx="138" cy="86" r="5" fill="var(--accent)"><animate attributeName="cy" values="86;48;86;124;86" dur="2.6s" repeatCount="indefinite"/></circle>` +
    capText("v = λf = λ/T；质点只在平衡位置上下振动，不随波迁移", 158);
  return svgWrap(uid, 170, "机械波波长振幅与质点竖直振动", body, ["ok", "err"], ["ok", "err"]);
};

REPLACEMENTS["X1U3S1K1|pf.要点[0]"] = () => {
  const uid = "x1u3s1k1pf";
  let beads = "";
  for (let i = 0; i < 11; i++) {
    const x = 36 + i * 28;
    const phase = (i * 0.25).toFixed(2);
    beads += `<circle cx="${x}" cy="92" r="4.8" fill="${i === 0 ? "var(--err)" : "var(--primary)"}"><animate attributeName="cy" values="92;56;92;128;92" begin="${phase}s" dur="2.4s" repeatCount="indefinite"/></circle>`;
  }
  const body =
    titleText("波的形成：前质点带动后质点依次上下振动") +
    `<line x1="22" y1="92" x2="338" y2="92" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    beads +
    arrow(uid, 224, 38, 306, 38, "wrn", 2.0) +
    `<text x="265" y="31" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">波形向右传播</text>` +
    `<text x="36" y="146" text-anchor="middle" class="lbl" fill="var(--err)">波源</text>` +
    capText("每个质点仅上下往复振动（不向右平移），能量向外传递", 174);
  return svgWrap(uid, 186, "机械波质点依次带动传播", body, ["wrn"]);
};

REPLACEMENTS["X1U3S1K2|pf.要点[0]"] = () => {
  const uid = "x1u3s1k2";
  // Left: Constructive (peak+peak -> 2A); Right: Destructive (peak+trough -> 0)
  const wL1 = curvePath((x) => 94 - 18 * Math.sin(((x - 24) / 68) * 2 * Math.PI), 24, 160, 32);
  const wLsum = curvePath((x) => 94 - 36 * Math.sin(((x - 24) / 68) * 2 * Math.PI), 24, 160, 32);
  const wR1 = curvePath((x) => 94 - 22 * Math.sin(((x - 196) / 68) * 2 * Math.PI), 196, 332, 32);
  const wR2 = curvePath((x) => 94 + 22 * Math.sin(((x - 196) / 68) * 2 * Math.PI), 196, 332, 32);
  const body =
    titleText("波的叠加干涉：波峰+波峰加强，波峰+波谷减弱") +
    `<rect x="14" y="30" width="156" height="122" rx="9" fill="var(--card-alt)" stroke="var(--ok)" stroke-width="1.2"/>` +
    `<text x="92" y="46" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">加强（波峰+波峰→2A）</text>` +
    `<line x1="22" y1="94" x2="162" y2="94" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    `<path d="${wL1}" fill="none" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="3 2"/>` +
    `<path d="${wLsum}" fill="none" stroke="var(--ok)" stroke-width="2.2"/>` +
    `<text x="92" y="143" text-anchor="middle" class="lbl">Δr = kλ（整数倍波长）</text>` +
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="266" y="46" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">减弱（波峰+波谷→0）</text>` +
    `<path d="${wR1}" fill="none" stroke="var(--primary)" stroke-width="1.3" stroke-dasharray="3 2"/>` +
    `<path d="${wR2}" fill="none" stroke="var(--accent)" stroke-width="1.3" stroke-dasharray="3 2"/>` +
    `<line x1="196" y1="94" x2="332" y2="94" stroke="var(--err)" stroke-width="2.4"/>` +
    `<text x="266" y="143" text-anchor="middle" class="lbl">Δr = (k+½)λ（半波奇数倍）</text>` +
    capText("稳定干涉条件：两列波频率相同、相位差恒定", 176);
  return svgWrap(uid, 188, "波的加强与减弱干涉对比", body, []);
};

REPLACEMENTS["X1U3S1KY1|pf.概念[0]"] = () => {
  const uid = "x1u3s1ky1";
  const wave = curvePath((x) => 92 - 32 * Math.sin(((x - 30) / 140) * 2 * Math.PI), 30, 326, 56);
  const body =
    titleText("机械波波形与质点运动：波形平移，质点竖直振动") +
    `<line x1="24" y1="92" x2="336" y2="92" stroke="var(--muted)" stroke-width="1.1" stroke-dasharray="4 3"/>` +
    `<path d="${wave}" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    // Full wavelength between crests: x=65 and x=205
    dimLine(uid, 67, 138, 203, 138, "ok", 1.5) +
    `<text x="135" y="152" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">λ</text>` +
    arrow(uid, 248, 36, 316, 36, "wrn", 2.0) +
    `<text x="282" y="29" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">传播方向</text>` +
    // Highlighted particle bobbing strictly vertically at x=135
    `<circle cx="135" cy="92" r="5" fill="var(--accent)"><animate attributeName="cy" values="92;60;92;124;92" dur="2.6s" repeatCount="indefinite"/></circle>` +
    capText("传播的是振动形式和能量，质点不随波向前迁移", 178);
  return svgWrap(uid, 190, "机械波与质点竖直振动", body, ["ok", "wrn"], ["ok"]);
};

REPLACEMENTS["X1U3SX2K1|pf.要点[2]"] = () => {
  const uid = "x1u3sx2k1";
  const wL = curvePath((x) => 94 - 30 * Math.sin(((x - 36) / 96) * 2 * Math.PI), 36, 156, 36);
  const wR = curvePath((x) => 94 - 30 * Math.sin(((x - 208) / 96) * 2 * Math.PI), 208, 328, 36);
  const body =
    titleText("波的图像（合影）vs 振动图像（录像）") +
    // Left y-x wave profile
    `<text x="94" y="34" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">y-x 波形图（同一时刻）</text>` +
    axes(uid, 32, 94, 162, 46, "x", "y", false) +
    `<path d="${wL}" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    dimLine(uid, 60, 134, 156, 134, "primary".replace("primary", "pri"), 1.3) +
    `<text x="108" y="148" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">λ（波长）</text>` +
    // Right y-t oscillation graph
    `<text x="266" y="34" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">y-t 振动图（同一质点）</text>` +
    axes(uid, 204, 94, 336, 46, "t", "y", false) +
    `<path d="${wR}" fill="none" stroke="var(--ok)" stroke-width="2.2"/>` +
    dimLine(uid, 232, 134, 328, 134, "ok", 1.3) +
    `<text x="280" y="148" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">T（周期）</text>` +
    capText("区分关键：看横轴是位置 x 还是时间 t，波速 v = λ/T", 176);
  return svgWrap(uid, 188, "波形图与振动图像对比", body, ["mut", "pri", "ok"], ["pri", "ok"]);
};

REPLACEMENTS["X1U3SX2K2|pf.要点[0]"] = () => {
  const uid = "x1u3sx2k2";
  // Moving source emitting eccentric circular wavefronts!
  const body =
    titleText("多普勒效应：波源向右靠近时，前方波长被压缩") +
    `<circle cx="144" cy="96" r="56" fill="none" stroke="var(--primary)" stroke-width="1.3" opacity="0.5"/>` +
    `<circle cx="164" cy="96" r="42" fill="none" stroke="var(--primary)" stroke-width="1.4" opacity="0.7"/>` +
    `<circle cx="182" cy="96" r="28" fill="none" stroke="var(--primary)" stroke-width="1.5" opacity="0.85"/>` +
    `<circle cx="198" cy="96" r="14" fill="none" stroke="var(--primary)" stroke-width="1.6"/>` +
    `<circle cx="204" cy="96" r="5" fill="var(--err)"/>` +
    arrow(uid, 204, 96, 240, 96, "err", 2.0) +
    `<text x="228" y="84" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">v源 →</text>` +
    `<text x="58" y="96" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">λ变长</text>` +
    `<text x="58" y="112" text-anchor="middle" class="lbl" fill="var(--ok)">f变低</text>` +
    `<text x="292" y="96" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">λ变短</text>` +
    `<text x="292" y="112" text-anchor="middle" class="lbl" fill="var(--err)">f变高</text>` +
    capText("接收频率变化取决于相对运动，波源固有频率本身不变", 176);
  return svgWrap(uid, 188, "多普勒效应同心偏移波面", body, ["err"]);
};

REPLACEMENTS["X1U4S1K1|pf.条件[0]"] = () => {
  const uid = "x1u4s1k1pf";
  const body =
    titleText("折射定律与全反射：光密射向光疏才可能全反射") +
    // Left: rare -> dense (r < i)
    `<rect x="14" y="30" width="158" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<rect x="15" y="92" width="156" height="59" rx="0" fill="var(--primary-soft)"/>` +
    `<line x1="14" y1="92" x2="172" y2="92" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="93" y1="50" x2="93" y2="140" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    arrow(uid, 46, 54, 93, 92, "ok", 2.0) +
    arrow(uid, 93, 92, 118, 138, "pri", 2.0) +
    `<text x="93" y="45" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">光疏 → 光密 (r &lt; i)</text>` +
    `<text x="36" y="138" class="lbl">n大</text>` +
    // Right: dense -> rare, i >= C -> TIR
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<rect x="187" y="92" width="158" height="59" fill="var(--primary-soft)"/>` +
    `<line x1="186" y1="92" x2="346" y2="92" stroke="var(--fg)" stroke-width="1.4"/>` +
    `<line x1="266" y1="50" x2="266" y2="140" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"/>` +
    arrow(uid, 214, 140, 266, 92, "err", 2.0) +
    arrow(uid, 266, 92, 318, 140, "err", 2.0) +
    `<text x="266" y="45" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">光密 → 光疏 (i ≥ C 全反射)</text>` +
    `<text x="266" y="138" text-anchor="middle" class="lbl">sinC = 1/n</text>` +
    capText("全反射两条件：①光密→光疏 ②入射角 i ≥ 临界角 C", 176);
  return svgWrap(uid, 188, "光疏光密折射与全反射对比", body, ["ok", "pri", "err"]);
};

REPLACEMENTS["X1U4S1K2|pf.要点[1]"] = () => {
  const uid = "x1u4s1k2";
  const body =
    titleText("光的干涉（波动性）与偏振（证明光是横波）") +
    // Left: Double slit interference
    `<rect x="14" y="30" width="158" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="93" y="46" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">双缝干涉 Δx=Lλ/d</text>` +
    `<line x1="48" y1="56" x2="48" y2="74" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="48" y1="82" x2="48" y2="108" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="48" y1="116" x2="48" y2="136" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="48" y1="78" x2="140" y2="96" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<line x1="48" y1="112" x2="140" y2="96" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<rect x="140" y="58" width="12" height="76" fill="var(--card)" stroke="var(--fg)" stroke-width="1"/>` +
    `<rect x="141" y="64" width="10" height="8" fill="var(--primary)" opacity="0.8"/>` +
    `<rect x="141" y="80" width="10" height="8" fill="var(--primary)" opacity="0.8"/>` +
    `<rect x="141" y="96" width="10" height="8" fill="var(--primary)" opacity="0.8"/>` +
    `<rect x="141" y="112" width="10" height="8" fill="var(--primary)" opacity="0.8"/>` +
    `<text x="34" y="81" class="lbl">S₁</text><text x="34" y="115" class="lbl">S₂</text>` +
    // Right: Polarizer
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--ok)" stroke-width="1.2"/>` +
    `<text x="266" y="46" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">光的偏振（横波证据）</text>` +
    `<line x1="214" y1="84" x2="214" y2="112" stroke="var(--err)" stroke-width="1.6"/>` +
    `<line x1="202" y1="98" x2="226" y2="98" stroke="var(--muted)" stroke-width="1.6"/>` +
    `<rect x="260" y="62" width="12" height="72" rx="2" fill="var(--ok)" opacity="0.25" stroke="var(--ok)" stroke-width="1.5"/>` +
    `<line x1="266" y1="68" x2="266" y2="128" stroke="var(--ok)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    arrow(uid, 232, 98, 256, 98, "mut", 1.5) +
    arrow(uid, 276, 98, 326, 98, "err", 1.8) +
    `<line x1="306" y1="84" x2="306" y2="112" stroke="var(--err)" stroke-width="1.8"/>` +
    `<text x="266" y="146" text-anchor="middle" class="lbl">仅竖直偏振分量通过</text>` +
    capText("干涉、衍射说明光的波动性；只有横波能发生偏振", 176);
  return svgWrap(uid, 188, "双缝干涉与光的偏振原理", body, ["mut", "err"]);
};

REPLACEMENTS["X1U4SX2K1|pf.要点[2]"] = () => {
  const uid = "x1u4sx2k1";
  // EXACT thin-lens ray tracing: lens at x=180, optical axis y=98, f=46
  // Object at u=118 (x=62, height h=38 => tip at y=60)
  // Image: 1/v = 1/f - 1/u = 1/46 - 1/118 = 0.013264 => v = 75.39 (x=255.4), h' = -38*(75.39/118) = -24.28 (tip y=122.3)
  const lx = 180, oy = 98, f = 46;
  const ox = 62, tipY = 60;
  const u = lx - ox;
  const v = 1 / (1 / f - 1 / u);
  const ix = lx + v;
  const imgTipY = oy + ((oy - tipY) * v) / u;
  const body =
    titleText("凸透镜成像：三条特殊光线（u &gt; 2f 成倒立缩小实像）") +
    `<line x1="20" y1="${oy}" x2="340" y2="${oy}" stroke="var(--muted)" stroke-width="1.1"/>` +
    // Convex lens
    `<path d="M${lx} 40 Q${lx + 14} ${oy} ${lx} 156 Q${lx - 14} ${oy} ${lx} 40 Z" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    // F and 2F markers
    `<circle cx="${lx - 2 * f}" cy="${oy}" r="2.2" fill="var(--muted)"/><text x="${lx - 2 * f}" y="${oy + 14}" text-anchor="middle" class="lbl">2F</text>` +
    `<circle cx="${lx - f}" cy="${oy}" r="2.5" fill="var(--err)"/><text x="${lx - f}" y="${oy + 14}" text-anchor="middle" class="lbl" fill="var(--err)">F</text>` +
    `<circle cx="${lx + f}" cy="${oy}" r="2.5" fill="var(--err)"/><text x="${lx + f}" y="${oy + 14}" text-anchor="middle" class="lbl" fill="var(--err)">F</text>` +
    `<circle cx="${lx + 2 * f}" cy="${oy}" r="2.2" fill="var(--muted)"/><text x="${lx + 2 * f}" y="${oy + 14}" text-anchor="middle" class="lbl">2F</text>` +
    // Three exact principal rays!
    `<path d="M${ox} ${tipY} L${lx} ${tipY} L${fmt(ix)} ${fmt(imgTipY)}" fill="none" stroke="var(--ok)" stroke-width="1.4"/>` +
    `<path d="M${ox} ${tipY} L${fmt(ix)} ${fmt(imgTipY)}" fill="none" stroke="var(--warn)" stroke-width="1.4" stroke-dasharray="4 3"/>` +
    `<path d="M${ox} ${tipY} L${lx} ${fmt(imgTipY)} L${fmt(ix)} ${fmt(imgTipY)}" fill="none" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="3 2"/>` +
    // Object & inverted image arrows
    arrow(uid, ox, oy, ox, tipY, "pri", 2.4) +
    `<text x="${ox}" y="${tipY - 6}" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">物</text>` +
    arrow(uid, ix, oy, ix, imgTipY, "ok", 2.4) +
    `<text x="${fmt(ix + 10)}" y="${fmt(imgTipY + 4)}" class="kl" fill="var(--ok)" font-weight="700">像</text>` +
    capText("1/u + 1/v = 1/f；u &gt; 2f 倒立缩小实像，u &lt; f 正立放大虚像", 176);
  return svgWrap(uid, 188, "凸透镜三条特殊光线精确光路", body, ["pri", "ok"]);
};

REPLACEMENTS["X1U4SX2K2|pf.要点[1]"] = () => {
  const uid = "x1u4sx2k2";
  // Authentic triangular glass prism dispersing white light into R -> Y -> G -> V!
  const body =
    titleText("三棱镜色散：紫光折射率最大、偏折最明显") +
    `<polygon points="180,38 112,150 248,150" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<text x="180" y="138" text-anchor="middle" class="lbl" fill="var(--primary)">玻璃棱镜</text>` +
    // Incident white light
    arrow(uid, 38, 108, 146, 94, "fg", 2.6) +
    `<text x="72" y="92" text-anchor="middle" class="kl" fill="var(--fg)" font-weight="700">白光</text>` +
    // Internal dispersion fan
    `<line x1="146" y1="94" x2="218" y2="100" stroke="#dc2626" stroke-width="1.6"/>` +
    `<line x1="146" y1="94" x2="223" y2="109" stroke="#16a34a" stroke-width="1.6"/>` +
    `<line x1="146" y1="94" x2="228" y2="118" stroke="#7c3aed" stroke-width="1.6"/>` +
    // Exit dispersed rays bending downward toward prism base!
    `<line x1="218" y1="100" x2="318" y2="114" stroke="#dc2626" stroke-width="2"/>` +
    `<line x1="223" y1="109" x2="318" y2="132" stroke="#16a34a" stroke-width="2"/>` +
    `<line x1="228" y1="118" x2="318" y2="152" stroke="#7c3aed" stroke-width="2"/>` +
    `<text x="322" y="117" class="kl" fill="#dc2626" font-weight="700">红</text>` +
    `<text x="322" y="135" class="kl" fill="#16a34a" font-weight="700">绿</text>` +
    `<text x="322" y="155" class="kl" fill="#7c3aed" font-weight="700">紫</text>` +
    capText("频率越高，折射率 n 越大：n紫 &gt; n红，偏折角越大", 176);
  return svgWrap(uid, 188, "三棱镜白光色散光路", body, ["fg"]);
};

// ---------------- BOOK 5: 选必二 ----------------

REPLACEMENTS["X2U1S1K1|pf.公式[0]"] = () => {
  const uid = "x2u1s1k1";
  // FIXED LEFT-HAND RULE: B into screen (x), I right (->) => F = BIL STRICTLY UPWARD!
  let crosses = "";
  for (let x = 66; x <= 294; x += 57) {
    for (let y = 52; y <= 140; y += 44) {
      crosses += `<text x="${x}" y="${y}" text-anchor="middle" class="kl" fill="var(--muted)" opacity="0.65">×</text>`;
    }
  }
  const body =
    titleText("安培力（左手定则）：B 向里、I 向右 ⇒ F 向上") +
    crosses +
    `<text x="320" y="54" class="lbl" fill="var(--muted)">B（向里）</text>` +
    arrow(uid, 56, 108, 302, 108, "pri", 3.4) +
    `<text x="308" y="112" class="kl" fill="var(--primary)" font-weight="700">I</text>` +
    arrow(uid, 180, 108, 180, 44, "err", 2.8) +
    `<text x="190" y="60" class="kl" fill="var(--err)" font-weight="700">F = BIL（向上）</text>` +
    capText("磁感线穿掌心，四指指电流 I，拇指指安培力 F", 172);
  return svgWrap(uid, 184, "左手定则安培力方向向上", body, ["pri", "err"]);
};

REPLACEMENTS["X2U1S1K2|pf.规律[0]"] = () => {
  const uid = "x2u1s1k2";
  // FIXED LEFT-HAND RULE: B into screen (×), +q orbits CCW! (At bottom moving RIGHT -> F_Lorentz UP toward O!)
  let crosses = "";
  for (let x = 44; x <= 188; x += 36) {
    for (let y = 50; y <= 142; y += 36) {
      crosses += `<text x="${x}" y="${y}" text-anchor="middle" class="lbl" opacity="0.5">×</text>`;
    }
  }
  const body =
    titleText("带电粒子在匀强磁场中做匀速圆周运动（+q，B 向里）") +
    crosses +
    `<circle cx="116" cy="94" r="46" fill="none" stroke="var(--primary)" stroke-width="1.6" stroke-dasharray="5 3"/>` +
    `<circle cx="116" cy="94" r="3" fill="var(--fg)"/>` +
    `<text x="106" y="90" class="lbl">O</text>` +
    `<line x1="116" y1="94" x2="76" y2="70" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2 2"/>` +
    `<text x="86" y="80" class="lbl">r</text>` +
    // At bottom (116,140): v RIGHT, F_Lorentz UP (Left-Hand Rule verified!)
    arrow(uid, 116, 140, 166, 140, "ok", 2.2) +
    `<text x="172" y="144" class="kl" fill="var(--ok)" font-weight="700">v</text>` +
    arrow(uid, 116, 140, 116, 106, "err", 2.2) +
    `<text x="122" y="120" class="kl" fill="var(--err)" font-weight="700">F洛</text>` +
    `<circle cx="116" cy="140" r="6" fill="var(--primary)"/>` +
    `<text x="116" y="143" text-anchor="middle" class="kl" fill="var(--card)" font-size="9">+</text>` +
    `<text x="210" y="66" class="kl" fill="var(--fg)">qvB = mv²/r</text>` +
    `<text x="210" y="88" class="kl" fill="var(--fg)">r = mv / (qB)</text>` +
    `<text x="210" y="110" class="kl" fill="var(--fg)">T = 2πm / (qB)</text>` +
    capText("洛伦兹力永远垂直速度，不做功，只改变方向", 174);
  return svgWrap(uid, 186, "正电荷在匀强磁场逆时针圆周运动", body, ["ok", "err"]);
};

REPLACEMENTS["X2U1SX2K1|pf.要点[1]"] = () => {
  const uid = "x2u1sx2k1";
  // Authentic Cyclotron with D1/D2 dees & expanding spiral semicircles!
  const cx = 114, cy = 96;
  // Semicircle spiral starting r=10 -> 20 -> 30 -> 40 -> 50
  const spiral =
    `M${cx} ${cy - 10} A10 10 0 0 0 ${cx} ${cy + 10}` +
    ` L${cx + 8} ${cy + 10}` +
    ` A20 20 0 0 0 ${cx + 8} ${cy - 30}` +
    ` L${cx} ${cy - 30}` +
    ` A34 34 0 0 0 ${cx} ${cy + 38}` +
    ` L${cx + 8} ${cy + 38}` +
    ` A46 46 0 0 0 ${cx + 8} ${cy - 54}`;
  const body =
    titleText("回旋加速器：D 形盒磁场偏转，缝隙交变电场加速") +
    // D1 (left) and D2 (right)
    `<path d="M${cx - 6} 40 A56 56 0 0 0 ${cx - 6} 152 Z" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.6"/>` +
    `<path d="M${cx + 6} 40 A56 56 0 0 1 ${cx + 6} 152 Z" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.6"/>` +
    `<text x="${cx - 42}" y="54" class="lbl" fill="var(--primary)">D₁</text>` +
    `<text x="${cx + 34}" y="54" class="lbl" fill="var(--primary)">D₂</text>` +
    `<text x="${cx}" y="35" text-anchor="middle" class="lbl" fill="var(--err)">交变电场</text>` +
    `<path d="${spiral}" fill="none" stroke="var(--err)" stroke-width="1.8"/>` +
    arrow(uid, cx + 8, cy - 54, cx - 22, cy - 54, "ok", 2.0) +
    `<text x="196" y="72" class="kl" fill="var(--fg)">T = 2πm/(qB)（与 v 无关）</text>` +
    `<text x="196" y="96" class="kl" fill="var(--fg)">最大动能 Eₖₘ = q²B²R²/(2m)</text>` +
    `<text x="196" y="120" class="kl" fill="var(--muted)">最大速度由盒半径 R 决定</text>` +
    capText("粒子每过一次缝隙被加速一次，轨道半径逐圈变大", 174);
  return svgWrap(uid, 186, "回旋加速器 D 形盒与螺旋轨迹", body, ["ok"]);
};

REPLACEMENTS["X2U1SX2K2|pf.要点[0]"] = () => {
  const uid = "x2u1sx2k2";
  // Bounded magnetic field on right of x=136 with geometric chord center O!
  const body =
    titleText("有界磁场几何法：圆心在入射/出射垂线交点") +
    `<rect x="136" y="34" width="146" height="122" fill="var(--primary-soft)" opacity="0.5"/>` +
    `<line x1="136" y1="34" x2="136" y2="156" stroke="var(--fg)" stroke-width="1.8"/>` +
    `<text x="256" y="52" class="lbl">×  ×  B</text>` +
    `<text x="256" y="140" class="lbl">×  ×  ×</text>` +
    // Center O at (136, 94), radius r=44 => enters A(136,138) going right, exits B(136,50) going left (semi-circle)!
    `<path d="M136 138 A44 44 0 0 0 136 50" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    arrow(uid, 84, 138, 134, 138, "ok", 2.0) +
    `<text x="98" y="130" class="kl" fill="var(--ok)" font-weight="700">v入</text>` +
    arrow(uid, 136, 50, 84, 50, "ok", 2.0) +
    `<text x="98" y="44" class="kl" fill="var(--ok)" font-weight="700">v出</text>` +
    // Radii OA, OB
    `<circle cx="136" cy="94" r="3.4" fill="var(--err)"/>` +
    `<text x="122" y="98" text-anchor="end" class="kl" fill="var(--err)" font-weight="700">O</text>` +
    `<line x1="136" y1="94" x2="180" y2="94" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<text x="160" y="88" class="lbl" fill="var(--err)">r</text>` +
    `<circle cx="136" cy="138" r="3.5" fill="var(--fg)"/><text x="142" y="150" class="lbl">A</text>` +
    `<circle cx="136" cy="50" r="3.5" fill="var(--fg)"/><text x="142" y="46" class="lbl">B</text>` +
    `<text x="292" y="84" class="kl" fill="var(--fg)">找圆心</text>` +
    `<text x="292" y="104" class="kl" fill="var(--fg)">定半径</text>` +
    `<text x="292" y="124" class="kl" fill="var(--muted)">t = θT/2π</text>` +
    capText("弦长 AB 越长，偏向角/圆心角越大，磁场内运动时间越长", 174);
  return svgWrap(uid, 186, "带电粒子在有界磁场中的圆心几何法", body, ["ok"]);
};

REPLACEMENTS["X2U2S1K1|diagram"] = () => {
  const uid = "x2u2s1k1diag";
  // Closed rail with resistor R + sliding rod moving RIGHT in B(×) => Right-Hand Rule gives UPWARD current I in rod & LEFTWARD F_ampere!
  let crosses = "";
  for (let x = 104; x <= 296; x += 48) {
    for (let y = 78; y <= 128; y += 36) {
      crosses += `<text x="${x}" y="${y}" text-anchor="middle" class="lbl" opacity="0.65">×</text>`;
    }
  }
  const body =
    titleText("导体棒切割磁感线（闭合回路，右手定则判电流）") +
    crosses +
    // Closed U-rail with left resistor R
    `<path d="M298 54 L66 54 L66 142 L298 142" fill="none" stroke="var(--fg)" stroke-width="2"/>` +
    resistorRect(66, 98, 18, 42, "var(--primary)", "R", "var(--primary)") +
    // Sliding conducting rod
    `<rect x="176" y="48" width="9" height="100" fill="var(--accent)"/>` +
    arrow(uid, 180, 118, 180, 68, "ok", 2.0) +
    `<text x="169" y="76" text-anchor="end" class="kl" fill="var(--ok)" font-weight="700">I</text>` +
    arrow(uid, 185, 98, 250, 98, "pri", 2.3) +
    `<text x="234" y="89" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">v</text>` +
    arrow(uid, 176, 98, 128, 98, "err", 2.0) +
    `<text x="148" y="89" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">F安</text>` +
    capText("E = BLv，I = E/(R+r)，F安 = B²L²v/(R+r)（阻碍切割）", 174);
  return svgWrap(uid, 186, "导体棒切割磁感线闭合回路", body, ["ok", "pri", "err"]);
};

REPLACEMENTS["X2U2S1K1|pf.公式[0]"] = () => {
  const uid = "x2u2s1k1pf";
  const body =
    titleText("法拉第电磁感应定律：E = n |ΔΦ/Δt|") +
    // Coil + galvanometer circuit
    `<path d="M98 62 L236 62 L236 134 L98 134 Z" fill="none" stroke="var(--fg)" stroke-width="1.6"/>` +
    `<ellipse cx="98" cy="98" rx="18" ry="38" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<ellipse cx="110" cy="98" rx="18" ry="38" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    // Changing B arrows piercing coil
    arrow(uid, 42, 82, 146, 82, "acc", 1.8) +
    arrow(uid, 42, 114, 146, 114, "acc", 1.8) +
    `<text x="64" y="72" class="kl" fill="var(--accent)" font-weight="700">ΔΦ/Δt</text>` +
    // Galvanometer G
    `<circle cx="236" cy="98" r="16" fill="var(--card)" stroke="var(--ok)" stroke-width="2"/>` +
    `<text x="236" y="102" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">G</text>` +
    `<text x="268" y="88" class="kl" fill="var(--fg)">E = n · ΔΦ/Δt</text>` +
    `<text x="268" y="110" class="lbl">磁通变化率决定 E</text>` +
    capText("注意：Φ = 0 时 ΔΦ/Δt 可以很大（如线圈平行磁感线）", 174);
  return svgWrap(uid, 186, "法拉第电磁感应线圈示意", body, ["acc"]);
};

REPLACEMENTS["X2U2SX2K1|pf.要点[0]"] = () => {
  const uid = "x2u2sx2k1";
  // Vertical bar magnet with N-pole FACING DOWN into coil (matches "线圈上端为同名磁极 / 来拒去留")!
  const body =
    titleText("楞次定律：增反减同、来拒去留（N 极插入）") +
    // Solenoid coils on bottom
    `<rect x="86" y="100" width="66" height="46" rx="8" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.6"/>` +
    `<path d="M86 112 Q119 102 152 112 M86 124 Q119 114 152 124 M86 136 Q119 126 152 136" fill="none" stroke="var(--primary)" stroke-width="2"/>` +
    `<text x="119" y="156" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">感应上端：N 极（排斥）</text>` +
    // Falling magnet with N at bottom!
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;0 14;0 0" dur="3.4s" repeatCount="indefinite"/>` +
    `<rect x="105" y="34" width="28" height="24" fill="var(--primary)"/>` +
    `<text x="119" y="50" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">S</text>` +
    `<rect x="105" y="58" width="28" height="24" fill="var(--err)"/>` +
    `<text x="119" y="74" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">N</text></g>` +
    arrow(uid, 148, 50, 148, 86, "err", 2.0) +
    `<text x="155" y="68" class="kl" fill="var(--err)">靠近 v</text>` +
    arrow(uid, 178, 134, 178, 102, "ok", 2.2) +
    `<text x="186" y="122" class="kl" fill="var(--ok)" font-weight="700">B感（阻碍增加）</text>` +
    `<text x="206" y="56" class="kl" fill="var(--fg)">原磁通向下增加 (B原↓)</text>` +
    `<text x="206" y="78" class="kl" fill="var(--muted)">远离时则异名相吸 (去留)</text>` +
    capText("感应电流的磁场总是阻碍引起它的磁通量变化", 176);
  return svgWrap(uid, 188, "楞次定律 N 极插入线圈", body, ["err", "ok"]);
};

REPLACEMENTS["X2U2SX2K2|pf.方法[0]"] = () => {
  const uid = "x2u2sx2k2";
  // Closed rail with R, rod moving at const v under F_ext == F_ampere -> Joule heat Q!
  let crosses = "";
  for (let x = 104; x <= 264; x += 48) {
    for (let y = 78; y <= 122; y += 34) {
      crosses += `<text x="${x}" y="${y}" text-anchor="middle" class="lbl" opacity="0.55">×</text>`;
    }
  }
  const body =
    titleText("电磁感应中的能量转化：克服安培力做功 ＝ 焦耳热") +
    crosses +
    `<path d="M276 54 L60 54 L60 136 L276 136" fill="none" stroke="var(--fg)" stroke-width="2"/>` +
    resistorRect(60, 95, 18, 42, "var(--err)", "R", "var(--err)") +
    `<rect x="172" y="48" width="9" height="94" fill="var(--primary)"/>` +
    arrow(uid, 181, 95, 240, 95, "ok", 2.2) +
    `<text x="218" y="85" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">F外 (匀速)</text>` +
    arrow(uid, 172, 95, 118, 95, "err", 2.2) +
    `<text x="142" y="85" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">F安</text>` +
    `<text x="284" y="88" class="kl" fill="var(--fg)">W外 = E电</text>` +
    `<text x="284" y="108" class="kl" fill="var(--err)">= Q热 = I²Rt</text>` +
    capText("机械能 → 电能 → 内能（总能量守恒；q = ΔΦ/R总）", 174);
  return svgWrap(uid, 186, "电磁感应导轨能量守恒", body, ["ok", "err"]);
};

REPLACEMENTS["X2U3S1K1|pf.公式[0]"] = () => {
  const uid = "x2u3s1k1";
  const wave = curvePath((x) => 94 - 40 * Math.sin(((x - 52) / 160) * 2 * Math.PI), 52, 316, 56);
  const body =
    titleText("正弦交变电流：e = Eₘ sin(ωt)（Eₘ = NBSω）") +
    axes(uid, 52, 94, 326, 36, "t", "e", false) +
    `<path d="${wave}" fill="none" stroke="var(--primary)" stroke-width="2.3"/>` +
    // Peak Em and RMS E = Em/sqrt(2) (~28.3 px above 94 => y=65.7)
    `<line x1="52" y1="54" x2="252" y2="54" stroke="var(--err)" stroke-width="1.2" stroke-dasharray="3 2"/>` +
    `<text x="48" y="58" text-anchor="end" class="kl" fill="var(--err)">Eₘ</text>` +
    `<line x1="52" y1="65.7" x2="316" y2="65.7" stroke="var(--ok)" stroke-width="1.3" stroke-dasharray="5 3"/>` +
    `<text x="316" y="61" text-anchor="end" class="kl" fill="var(--ok)" font-weight="700">有效值 Eₘ/√2</text>` +
    dimLine(uid, 54, 146, 210, 146, "mut", 1.3) +
    `<text x="132" y="159" text-anchor="middle" class="lbl">T = 2π/ω</text>` +
    `<circle r="3.8" fill="var(--accent)"><animateMotion dur="3.6s" repeatCount="indefinite" path="${wave}"/></circle>` +
    capText("电表读数、铭牌额定值、算焦耳热一律用有效值 E", 178);
  return svgWrap(uid, 190, "正弦交变电流波形与有效值", body, ["mut"], ["mut"]);
};

REPLACEMENTS["X2U3S1KY1|pf.公式[0]"] = () => {
  const uid = "x2u3s1ky1pf";
  const body =
    titleText("理想变压器：U₁/U₂ = n₁/n₂，P入 = P出（频率不变）") +
    // Left: Step-up (n1 < n2)
    `<rect x="14" y="30" width="158" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="93" y="47" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">升压变压器 (n₂ &gt; n₁)</text>` +
    `<line x1="88" y1="60" x2="88" y2="122" stroke="var(--muted)" stroke-width="3"/>` +
    `<line x1="96" y1="60" x2="96" y2="122" stroke="var(--muted)" stroke-width="3"/>` +
    `<path d="M74 66 q-12 12 0 24 q-12 12 0 24" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<path d="M110 62 q12 6 0 12 q12 6 0 12 q12 6 0 12 q12 6 0 12 q12 6 0 12" fill="none" stroke="var(--err)" stroke-width="2.2"/>` +
    `<text x="52" y="96" text-anchor="middle" class="lbl" fill="var(--primary)">n₁</text>` +
    `<text x="136" y="96" text-anchor="middle" class="lbl" fill="var(--err)">n₂</text>` +
    `<text x="93" y="142" text-anchor="middle" class="kl" fill="var(--primary)">U₂ &gt; U₁，I₂ &lt; I₁</text>` +
    // Right: Step-down (n1 > n2)
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--ok)" stroke-width="1.2"/>` +
    `<text x="266" y="47" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">降压变压器 (n₂ &lt; n₁)</text>` +
    `<line x1="262" y1="60" x2="262" y2="122" stroke="var(--muted)" stroke-width="3"/>` +
    `<line x1="270" y1="60" x2="270" y2="122" stroke="var(--muted)" stroke-width="3"/>` +
    `<path d="M248 62 q-12 6 0 12 q-12 6 0 12 q-12 6 0 12 q-12 6 0 12 q-12 6 0 12" fill="none" stroke="var(--err)" stroke-width="2.2"/>` +
    `<path d="M284 66 q12 12 0 24 q12 12 0 24" fill="none" stroke="var(--ok)" stroke-width="2.2"/>` +
    `<text x="224" y="96" text-anchor="middle" class="lbl" fill="var(--err)">n₁</text>` +
    `<text x="308" y="96" text-anchor="middle" class="lbl" fill="var(--ok)">n₂</text>` +
    `<text x="266" y="142" text-anchor="middle" class="kl" fill="var(--ok)">U₂ &lt; U₁，I₂ &gt; I₁</text>` +
    capText("电压由原线圈决定，电流和功率由副线圈负载决定", 176);
  return svgWrap(uid, 188, "升压与降压理想变压器对比", body, []);
};

REPLACEMENTS["X2U3SX2K1|pf.要点[0]"] = () => {
  const uid = "x2u3sx2k1";
  const body =
    titleText("电感与电容对交变电流的阻碍作用") +
    // Left: Inductor L
    `<rect x="14" y="30" width="158" height="122" rx="9" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.2"/>` +
    `<text x="93" y="46" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">电感 L（通直阻交）</text>` +
    `<path d="M36 74 L56 74 Q64 56 72 74 Q80 56 88 74 Q96 56 104 74 Q112 56 120 74 L144 74" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    // Mini XL-f chart
    `<line x1="48" y1="130" x2="144" y2="130" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="48" y1="130" x2="48" y2="90" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="48" y1="130" x2="136" y2="94" stroke="var(--primary)" stroke-width="2"/>` +
    `<text x="144" y="142" text-anchor="end" class="lbl">f</text>` +
    `<text x="43" y="96" text-anchor="end" class="lbl">XL</text>` +
    `<text x="96" y="144" text-anchor="middle" class="lbl">f↑ ⇒ 感抗 XL↑</text>` +
    // Right: Capacitor C
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="266" y="46" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">电容 C（隔直通交）</text>` +
    `<line x1="212" y1="74" x2="258" y2="74" stroke="var(--err)" stroke-width="2"/>` +
    `<line x1="258" y1="58" x2="258" y2="90" stroke="var(--err)" stroke-width="2.4"/>` +
    `<line x1="274" y1="58" x2="274" y2="90" stroke="var(--err)" stroke-width="2.4"/>` +
    `<line x1="274" y1="74" x2="320" y2="74" stroke="var(--err)" stroke-width="2"/>` +
    `<line x1="218" y1="130" x2="316" y2="130" stroke="var(--muted)" stroke-width="1"/>` +
    `<line x1="218" y1="130" x2="218" y2="90" stroke="var(--muted)" stroke-width="1"/>` +
    `<path d="M226 94 Q244 122 310 128" fill="none" stroke="var(--err)" stroke-width="2"/>` +
    `<text x="316" y="142" text-anchor="end" class="lbl">f</text>` +
    `<text x="214" y="96" text-anchor="end" class="lbl">XC</text>` +
    `<text x="266" y="144" text-anchor="middle" class="lbl">f↑ ⇒ 容抗 XC↓</text>` +
    capText("频率越高，电感越阻碍交流，电容越容易导通交流", 176);
  return svgWrap(uid, 188, "电感与电容对交流电感抗容抗", body, []);
};

REPLACEMENTS["X2U3SX2K2|pf.要点[1]"] = () => {
  const uid = "x2u3sx2k2";
  // Left: rotating coil between N/S poles; Right: e-t curve highlighting neutral plane!
  const wave = curvePath((x) => 94 - 36 * Math.sin(((x - 196) / 128) * 2 * Math.PI), 196, 326, 42);
  const body =
    titleText("交流电产生：线圈经过中性面时电流方向发生改变") +
    // Left magnet + coil
    `<rect x="18" y="64" width="22" height="58" fill="var(--err)" rx="2"/>` +
    `<text x="29" y="98" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">N</text>` +
    `<rect x="128" y="64" width="22" height="58" fill="var(--primary)" rx="2"/>` +
    `<text x="139" y="98" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">S</text>` +
    // Neutral plane dashed vertical
    `<line x1="84" y1="48" x2="84" y2="140" stroke="var(--ok)" stroke-width="1.5" stroke-dasharray="4 3"/>` +
    `<rect x="78" y="64" width="12" height="58" rx="1" fill="var(--accent)" opacity="0.35" stroke="var(--accent)" stroke-width="1.6"/>` +
    `<text x="84" y="152" text-anchor="middle" class="lbl" fill="var(--ok)">中性面 (B⊥S)</text>` +
    // Right e-t sine wave marking zero crossings (neutral plane)
    axes(uid, 196, 94, 336, 40, "t", "e", false) +
    `<path d="${wave}" fill="none" stroke="var(--primary)" stroke-width="2.2"/>` +
    `<circle cx="196" cy="94" r="3.6" fill="var(--ok)"/>` +
    `<circle cx="260" cy="94" r="3.6" fill="var(--ok)"/>` +
    `<circle cx="324" cy="94" r="3.6" fill="var(--ok)"/>` +
    `<text x="260" y="148" text-anchor="middle" class="lbl" fill="var(--ok)">绿点＝过中性面（e=0，变向）</text>` +
    capText("中性面处 Φ 最大、e = 0；每转一周过中性面 2 次", 178);
  return svgWrap(uid, 190, "发电机中性面与电动势过零换向", body, ["mut"]);
};

// ---------------- BOOK 6: 选必三 ----------------

REPLACEMENTS["X3U1S1K1|pf.易错[0]"] = () => {
  const uid = "x3u1s1k1";
  // Authentic BROWNIAN MOTION random walk (replaces copied piston!)
  const pts = "102,118 134,82 162,126 196,68 228,108 258,56 276,94";
  const body =
    titleText("分子动理论：布朗运动是液体分子无规则碰撞的间接证据") +
    `<rect x="46" y="34" width="268" height="118" rx="10" fill="var(--card-alt)" stroke="var(--border)"/>` +
    `<polyline points="${pts}" fill="none" stroke="var(--primary)" stroke-width="1.8"/>` +
    `<circle cx="102" cy="118" r="3.5" fill="var(--muted)"/><text x="90" y="132" class="lbl">t₁</text>` +
    `<circle cx="134" cy="82" r="3.5" fill="var(--muted)"/><text x="128" y="74" class="lbl">t₂</text>` +
    `<circle cx="162" cy="126" r="3.5" fill="var(--muted)"/><text x="158" y="140" class="lbl">t₃</text>` +
    `<circle cx="196" cy="68" r="3.5" fill="var(--muted)"/><text x="190" y="60" class="lbl">t₄</text>` +
    `<circle cx="228" cy="108" r="3.5" fill="var(--muted)"/><text x="234" y="114" class="lbl">t₅</text>` +
    `<circle cx="258" cy="56" r="3.5" fill="var(--muted)"/><text x="262" y="52" class="lbl">t₆</text>` +
    // Pollen grain animating along path (each vertex is just recorded position, NOT real straight path)
    `<circle r="6.5" fill="var(--warn)" stroke="var(--card)" stroke-width="1.2"><animateMotion dur="5s" repeatCount="indefinite" path="M102 118 L134 82 L162 126 L196 68 L228 108 L258 56 L276 94"/></circle>` +
    // Tiny surrounding water molecules
    `<circle cx="72" cy="64" r="2.2" fill="var(--accent)" opacity="0.7"/>` +
    `<circle cx="294" cy="126" r="2.2" fill="var(--accent)" opacity="0.7"/>` +
    `<circle cx="212" cy="134" r="2.2" fill="var(--accent)" opacity="0.7"/>` +
    `<circle cx="84" cy="100" r="2.2" fill="var(--accent)" opacity="0.7"/>` +
    capText("折线仅是等时位置连线，非真实轨迹；温度越高、颗粒越小越剧烈", 174);
  return svgWrap(uid, 186, "布朗运动折线示意图", body, []);
};

REPLACEMENTS["X3U1SX2K1|diagram"] = () => {
  const uid = "x3u1sx2k1diag";
  // Grouped piston+rod so rod never pierces piston + smooth hyperbolic isotherms!
  const iso1 = curvePath((x) => 148 - 2200 / (x - 186), 208, 322, 28);
  const iso2 = curvePath((x) => 148 - 3500 / (x - 186), 220, 322, 28);
  const body =
    // Left cylinder + gas + grouped piston/rod
    `<rect x="46" y="44" width="90" height="104" fill="var(--card-alt)" stroke="var(--fg)" stroke-width="2"/>` +
    `<g><animateTransform attributeName="transform" type="translate" values="0 0;0 -14;0 0" dur="3.4s" repeatCount="indefinite"/>` +
    `<line x1="91" y1="74" x2="91" y2="30" stroke="var(--muted)" stroke-width="2.6"/>` +
    `<rect x="49" y="74" width="84" height="14" rx="2" fill="var(--primary)"/></g>` +
    `<text x="91" y="122" text-anchor="middle" class="lbl" fill="var(--primary)">一定质量气体</text>` +
    // Right p-V isotherms (hyperbolas!)
    axes(uid, 192, 148, 334, 34, "V", "p") +
    `<path d="${iso1}" fill="none" stroke="var(--accent)" stroke-width="2"/>` +
    `<path d="${iso2}" fill="none" stroke="var(--err)" stroke-width="2" stroke-dasharray="4 3"/>` +
    `<text x="312" y="106" text-anchor="end" class="lbl" fill="var(--err)">T₂ &gt; T₁</text>` +
    `<text x="292" y="138" text-anchor="end" class="lbl" fill="var(--accent)">T₁</text>` +
    `<text x="180" y="176" text-anchor="middle" class="key">pV/T = C（等温线 p-V 为双曲线，离原点越远 T 越高）</text>`;
  return svgWrap(uid, 188, "气缸活塞与气体等温双曲线", body, ["mut"]);
};

REPLACEMENTS["X3U1SX2K1|pf.公式[0]"] = () => {
  const uid = "x3u1sx2k1pf";
  const iso1 = curvePath((x) => 142 - 1400 / (x - 24), 40, 152, 24);
  const iso2 = curvePath((x) => 142 - 2400 / (x - 24), 50, 152, 24);
  const body =
    titleText("气体实验定律：等温线 (p-V 双曲线) 与等容线 (p-T)") +
    // Left p-V isotherms
    `<text x="92" y="37" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">等温 (T 不变)：pV = C</text>` +
    axes(uid, 32, 142, 162, 44, "V", "p") +
    `<path d="${iso1}" fill="none" stroke="var(--primary)" stroke-width="2"/>` +
    `<path d="${iso2}" fill="none" stroke="var(--err)" stroke-width="2" stroke-dasharray="4 3"/>` +
    `<text x="128" y="88" class="lbl" fill="var(--err)">T₂&gt;T₁</text>` +
    // Right p-T isochores through 0 K
    `<text x="268" y="37" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">等容 (V 不变)：p/T = C</text>` +
    axes(uid, 206, 142, 336, 44, "T/K", "p") +
    `<line x1="206" y1="142" x2="310" y2="54" stroke="var(--ok)" stroke-width="2"/>` +
    `<line x1="206" y1="142" x2="322" y2="96" stroke="var(--accent)" stroke-width="2" stroke-dasharray="4 3"/>` +
    `<text x="314" y="60" class="lbl" fill="var(--ok)">V₁</text>` +
    `<text x="324" y="102" class="lbl" fill="var(--accent)">V₂&gt;V₁</text>` +
    capText("公式中温度 T 必须用热力学温度 (T = t + 273.15 K)", 176);
  return svgWrap(uid, 188, "气体等温与等容图像对比", body, ["mut"]);
};

REPLACEMENTS["X3U1SX2K2|pf.要点[2]"] = () => {
  const uid = "x3u1sx2k2";
  // Maxwell-Boltzmann speed distribution anchored at origin (52, 146)!
  const mb = (v, a) => (v * v * Math.exp((-v * v) / (2 * a * a))) / (2 * a * a * Math.exp(-1));
  const f1 = (x) => {
    const v = x - 52;
    return 146 - 94 * mb(v, 54);
  };
  const f2 = (x) => {
    const v = x - 52;
    return 146 - 68 * mb(v, 82);
  };
  const body =
    titleText("麦克斯韦速率分布：中间多、两头少（面积 = 100%）") +
    axes(uid, 52, 146, 326, 34, "v", "比例") +
    `<path d="${curvePath(f1, 52, 316, 48)}" fill="none" stroke="var(--primary)" stroke-width="2.3"/>` +
    `<path d="${curvePath(f2, 52, 316, 48)}" fill="none" stroke="var(--err)" stroke-width="2.3" stroke-dasharray="5 3"/>` +
    `<text x="128" y="48" class="kl" fill="var(--primary)" font-weight="700">T₁（低温）</text>` +
    `<text x="200" y="72" class="kl" fill="var(--err)" font-weight="700">T₂（高温）</text>` +
    `<text x="256" y="106" class="lbl" fill="var(--muted)">曲线下面积恒相等</text>` +
    capText("温度升高：峰值右移且变矮，高速分子比例显著增大", 176);
  return svgWrap(uid, 188, "麦克斯韦分子速率分布双温度曲线", body, ["mut"]);
};

REPLACEMENTS["X3U2SX2K1|pf.概念[0]"] = () => {
  const uid = "x3u2sx2k1";
  // TRUE Bohr Hydrogen energy levels: E_n = -13.6 / n^2!
  // Map E from -13.6 eV -> y=148, 0 eV -> y=38  (scale = 110 / 13.6 = 8.088 px/eV)
  const ey = (E) => 38 + (-E / 13.6) * 110;
  const levels = [
    { n: "∞", E: 0, lbl: "0 eV", dash: true },
    { n: "4", E: -0.85, lbl: "−0.85 eV" },
    { n: "3", E: -1.51, lbl: "−1.51 eV" },
    { n: "2", E: -3.4, lbl: "−3.40 eV" },
    { n: "1", E: -13.6, lbl: "−13.6 eV" },
  ];
  let lines = "";
  for (const lv of levels) {
    const y = ey(lv.E);
    lines +=
      `<line x1="72" y1="${fmt(y)}" x2="262" y2="${fmt(y)}" stroke="var(--primary)" stroke-width="${lv.dash ? "1.2" : "1.8"}"${lv.dash ? ' stroke-dasharray="4 3"' : ""}/>` +
      `<text x="64" y="${fmt(y + 4)}" text-anchor="end" class="lbl">n=${lv.n}</text>` +
      `<text x="270" y="${fmt(y + 4)}" class="lbl">${lv.lbl}</text>`;
  }
  const body =
    titleText("氢原子能级跃迁（真实比例：上密下疏）") +
    lines +
    // Emission n=3 -> n=2
    arrow(uid, 128, ey(-1.51), 128, ey(-3.4), "ok", 2.3) +
    `<text x="135" y="${fmt((ey(-1.51) + ey(-3.4)) / 2 + 4)}" class="kl" fill="var(--ok)" font-weight="700">辐射光子</text>` +
    // Absorption n=1 -> n=2
    arrow(uid, 212, ey(-13.6), 212, ey(-3.4), "wrn", 2.3) +
    `<text x="219" y="${fmt((ey(-13.6) + ey(-3.4)) / 2 + 4)}" class="kl" fill="var(--warn)" font-weight="700">吸收 hν</text>` +
    capText("hν = E高 − E低；能级越高间距越密，n=1→n=2 差值最大", 176);
  return svgWrap(uid, 188, "氢原子玻尔能级跃迁真实间距图", body, ["ok", "wrn"]);
};

REPLACEMENTS["X3U2SX2K2|pf.要点[0]"] = () => {
  const uid = "x3u2sx2k2";
  // FIXED Rutherford scattering: REPULSIVE trajectories bending AWAY from + nucleus (184, 96)!
  const body =
    titleText("α 粒子散射实验：库仑斥力使靠近原子核的粒子大角偏转") +
    `<circle cx="184" cy="96" r="9" fill="var(--err)"/>` +
    `<text x="184" y="100" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700" font-size="10">+</text>` +
    `<text x="198" y="100" class="lbl" fill="var(--err)">金核</text>` +
    // Far ray: straight through
    arrow(uid, 32, 46, 324, 46, "mut", 1.4) +
    `<text x="278" y="40" text-anchor="middle" class="kl" fill="var(--muted)">大多数直穿</text>` +
    // Upper close ray: REPELLED UPWARD away from nucleus!
    `<path d="M32 76 Q170 76 312 36" fill="none" stroke="var(--warn)" stroke-width="1.8" marker-end="url(#m_${uid}_wrn)"/>` +
    // Lower close ray: REPELLED DOWNWARD away from nucleus!
    `<path d="M32 116 Q170 116 312 152" fill="none" stroke="var(--warn)" stroke-width="1.8" marker-end="url(#m_${uid}_wrn)"/>` +
    // Very close head-on ray: rebounds sharply back!
    `<path d="M32 94 Q158 94 74 146" fill="none" stroke="var(--err)" stroke-width="2" marker-end="url(#m_${uid}_err)"/>` +
    `<text x="68" y="160" class="kl" fill="var(--err)" font-weight="700">极少数大角反弹</text>` +
    `<circle r="3.2" fill="var(--accent)"><animateMotion dur="3.2s" repeatCount="indefinite" path="M32 76 Q170 76 312 36"/></circle>` +
    capText("说明原子内部大部分空虚，正电荷与几乎全部质量集中在核", 178);
  return svgWrap(uid, 190, "卢瑟福 α 粒子斥力散射轨迹", body, ["mut", "wrn", "err"]);
};

REPLACEMENTS["X3U3S1K1|pf.规律[0]"] = () => {
  const uid = "x3u3s1k1";
  const body =
    titleText("α 衰变：质量数减 4，电荷数减 2（动量守恒反冲）") +
    `<circle cx="76" cy="96" r="26" fill="var(--primary)" opacity="0.9"/>` +
    `<text x="76" y="93" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">母核</text>` +
    `<text x="76" y="107" text-anchor="middle" class="kl" fill="var(--card)" font-size="9">(A, Z)</text>` +
    arrow(uid, 110, 96, 152, 96, "mut", 2.0) +
    // Recoiling daughter nucleus (left) & alpha particle (right)
    `<circle cx="204" cy="96" r="22" fill="var(--ok)" opacity="0.9"/>` +
    `<text x="204" y="93" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">新核</text>` +
    `<text x="204" y="107" text-anchor="middle" class="kl" fill="var(--card)" font-size="8">(A−4,Z−2)</text>` +
    arrow(uid, 180, 96, 158, 96, "ok", 1.8) +
    `<text x="244" y="100" text-anchor="middle" class="key">+</text>` +
    `<circle cx="278" cy="96" r="11" fill="var(--err)"/>` +
    `<text x="278" y="100" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700" font-size="10">α</text>` +
    arrow(uid, 292, 96, 336, 96, "err", 2.0) +
    `<text x="278" y="128" text-anchor="middle" class="lbl" fill="var(--err)">⁴₂He（氦核）</text>` +
    capText("衰变实质：2 质子 + 2 中子整体放出；半衰期与温压无关", 174);
  return svgWrap(uid, 186, "α 衰变反冲示意图", body, ["mut", "ok", "err"]);
};

REPLACEMENTS["X3U3S1K2|pf.规律[0]"] = () => {
  const uid = "x3u3s1k2";
  // Metal cathode plate receiving UV photons directly onto surface & ejecting photoelectrons!
  const body =
    titleText("光电效应：光照射金属表面，瞬时逸出光电子") +
    `<rect x="242" y="42" width="14" height="108" rx="2" fill="var(--primary)"/>` +
    `<text x="249" y="36" text-anchor="middle" class="kl" fill="var(--primary)" font-weight="700">金属板</text>` +
    // Wavy UV photon arrows hitting the metal plate!
    `<path d="${wavyPhotonPath(62, 66, 240, 74, 5, 4)}" fill="none" stroke="var(--warn)" stroke-width="1.8" marker-end="url(#m_${uid}_wrn)"/>` +
    `<path d="${wavyPhotonPath(62, 102, 240, 110, 5, 4)}" fill="none" stroke="var(--warn)" stroke-width="1.8" marker-end="url(#m_${uid}_wrn)"/>` +
    `<text x="112" y="54" text-anchor="middle" class="kl" fill="var(--warn)" font-weight="700">入射光子 hν</text>` +
    // Ejected photoelectrons leaving leftward/outward!
    `<circle r="4.2" fill="var(--accent)"><animateMotion dur="2.2s" repeatCount="indefinite" path="M240 74 L126 118"/></circle>` +
    `<circle r="4.2" fill="var(--accent)"><animateMotion dur="2.6s" repeatCount="indefinite" path="M240 110 L132 146"/></circle>` +
    arrow(uid, 238, 128, 168, 146, "acc", 1.8) +
    `<text x="166" y="138" text-anchor="end" class="kl" fill="var(--accent)" font-weight="700">光电子 e⁻</text>` +
    capText("Eₖₘ = hν − W₀；能否发生只看频率 ν ≥ ν₀，光强影响数量", 176);
  return svgWrap(uid, 188, "光电效应光子撞击金属板逸出电子", body, ["wrn", "acc"]);
};

REPLACEMENTS["X3U3S1KD1|pf.判断[0]"] = () => {
  const uid = "x3u3s1kd1";
  const body =
    titleText("β 衰变：质量数不变，电荷数加 1（伴随反中微子 ν̄）") +
    `<circle cx="72" cy="96" r="24" fill="var(--primary)" opacity="0.9"/>` +
    `<text x="72" y="93" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">母核</text>` +
    `<text x="72" y="107" text-anchor="middle" class="kl" fill="var(--card)" font-size="9">(A, Z)</text>` +
    arrow(uid, 102, 96, 144, 96, "mut", 2.0) +
    `<circle cx="192" cy="96" r="23" fill="var(--ok)" opacity="0.9"/>` +
    `<text x="192" y="93" text-anchor="middle" class="kl" fill="var(--card)" font-weight="700">新核</text>` +
    `<text x="192" y="107" text-anchor="middle" class="kl" fill="var(--card)" font-size="8">(A, Z+1)</text>` +
    `<text x="234" y="100" text-anchor="middle" class="key">+</text>` +
    `<circle cx="266" cy="96" r="8" fill="var(--err)"/>` +
    `<text x="266" y="100" text-anchor="middle" class="kl" fill="var(--card)" font-size="9">β</text>` +
    arrow(uid, 276, 96, 326, 96, "err", 2.0) +
    `<text x="266" y="124" text-anchor="middle" class="lbl" fill="var(--err)">⁰₋₁e (高速电子)</text>` +
    `<text x="298" y="64" class="lbl" fill="var(--muted)">实质：¹₀n → ¹₁p + ⁰₋₁e</text>` +
    capText("电子来自原子核内中子转化为质子，并非核外电子", 174);
  return svgWrap(uid, 186, "β 衰变示意图", body, ["mut", "err"]);
};

REPLACEMENTS["X3U3SX2K1|pf.要点[0]"] = () => {
  const uid = "x3u3sx2k1";
  // Rutherford's classic nuclear reaction: 4/2 He + 14/7 N -> 17/8 O + 1/1 H
  const body =
    titleText("核反应方程：质量数与电荷数双守恒（非质量守恒）") +
    `<rect x="16" y="42" width="328" height="74" rx="10" fill="var(--card-alt)" stroke="var(--primary)" stroke-width="1.4"/>` +
    `<text x="180" y="84" text-anchor="middle" class="key" font-size="15">⁴₂He + ¹⁴₇N  →  ¹⁷₈O + ¹₁H</text>` +
    // Top conservation check (mass number A)
    `<text x="180" y="132" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">质量数守恒：4 + 14 = 17 + 1 (= 18)</text>` +
    // Bottom conservation check (charge number Z)
    `<text x="180" y="152" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">电荷数守恒：2 + 7 = 8 + 1 (= 9)</text>` +
    capText("配平口诀：先配质量数，再配电荷数；反应中有质量亏损 Δm", 176);
  return svgWrap(uid, 188, "卢瑟福核反应方程守恒示例", body, []);
};

REPLACEMENTS["X3U3SX2K2|pf.要点[1]"] = () => {
  const uid = "x3u3sx2k2";
  // Accurate nuclear binding energy per nucleon curve peaking at Fe-56 (~1/4 of A-axis)!
  const pts = "M56 138 Q74 88 92 66 Q110 52 128 52 Q188 56 268 74 L314 82";
  const body =
    titleText("比结合能曲线：中等质量核 (⁵⁶Fe) 最稳定") +
    axes(uid, 52, 146, 328, 34, "质量数 A", "比结合能") +
    `<path d="${pts}" fill="none" stroke="var(--primary)" stroke-width="2.5"/>` +
    `<circle cx="122" cy="52" r="4.5" fill="var(--err)"/>` +
    `<text x="122" y="42" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">⁵⁶Fe（最稳定）</text>` +
    `<circle cx="304" cy="80" r="3.6" fill="var(--warn)"/>` +
    `<text x="304" y="96" text-anchor="middle" class="lbl" fill="var(--warn)">²³⁵U</text>` +
    arrow(uid, 66, 98, 108, 68, "ok", 1.8) +
    `<text x="72" y="64" class="lbl" fill="var(--ok)">聚变放能</text>` +
    arrow(uid, 294, 70, 212, 54, "wrn", 1.8) +
    `<text x="254" y="50" text-anchor="middle" class="lbl" fill="var(--warn)">裂变放能</text>` +
    capText("轻核聚变与重核裂变均向比结合能更高的中间核靠拢", 176);
  return svgWrap(uid, 188, "原子核比结合能曲线", body, ["mut", "ok", "wrn"]);
};

REPLACEMENTS["X3U3SX2K3|pf.要点[1]"] = () => {
  const uid = "x3u3sx2k3";
  // REPLACED bogus 1/4/9 bars with authentic single-slit electron diffraction wave-packet!
  const vGauss = (x0, amp, cy, sig, y0, y1) => {
    const pts = [];
    for (let i = 0; i <= 32; i++) {
      const y = y0 + ((y1 - y0) * i) / 32;
      const x = x0 + amp * Math.exp(-Math.pow((y - cy) / sig, 2));
      pts.push(`${i === 0 ? "M" : "L"}${fmt(x)} ${fmt(y)}`);
    }
    return pts.join(" ");
  };
  const wideSpread = vGauss(118, 36, 94, 22, 56, 132);
  const narrowSpread = vGauss(290, 40, 94, 8, 56, 132);
  const body =
    titleText("不确定关系：位置越确定 (Δx 小)，动量越不确定 (Δp 大)") +
    // Left: narrow slit -> wide momentum spread
    `<rect x="14" y="30" width="158" height="122" rx="9" fill="var(--card-alt)" stroke="var(--err)" stroke-width="1.2"/>` +
    `<text x="93" y="47" text-anchor="middle" class="kl" fill="var(--err)" font-weight="700">狭缝 Δx 小 ⇒ Δp 大</text>` +
    `<line x1="56" y1="58" x2="56" y2="88" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="56" y1="100" x2="56" y2="130" stroke="var(--fg)" stroke-width="3"/>` +
    `<path d="M56 94 L118 64 M56 94 L118 124" stroke="var(--err)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    `<line x1="118" y1="56" x2="118" y2="132" stroke="var(--muted)" stroke-width="1"/>` +
    `<path d="${wideSpread}" fill="none" stroke="var(--err)" stroke-width="2.2"/>` +
    `<text x="93" y="144" text-anchor="middle" class="lbl">电子衍射条纹宽而散</text>` +
    // Right: wide slit -> narrow momentum spread
    `<rect x="186" y="30" width="160" height="122" rx="9" fill="var(--card-alt)" stroke="var(--ok)" stroke-width="1.2"/>` +
    `<text x="266" y="47" text-anchor="middle" class="kl" fill="var(--ok)" font-weight="700">宽缝 Δx 大 ⇒ Δp 小</text>` +
    `<line x1="228" y1="58" x2="228" y2="74" stroke="var(--fg)" stroke-width="3"/>` +
    `<line x1="228" y1="114" x2="228" y2="130" stroke="var(--fg)" stroke-width="3"/>` +
    `<path d="M228 76 L290 86 M228 112 L290 102" stroke="var(--ok)" stroke-width="1.1" stroke-dasharray="3 2"/>` +
    `<line x1="290" y1="56" x2="290" y2="132" stroke="var(--muted)" stroke-width="1"/>` +
    `<path d="${narrowSpread}" fill="none" stroke="var(--ok)" stroke-width="2.2"/>` +
    `<text x="266" y="144" text-anchor="middle" class="lbl">电子动量方向更集中</text>` +
    capText("Δx·Δp ≥ h/(4π)；这是微观粒子波粒二象性的内禀规律", 176);
  return svgWrap(uid, 188, "海森堡不确定关系单缝衍射示意", body, []);
};

// Apply all replacements & globally deduplicate any remaining marker IDs in untouched SVGs
const books = JSON.parse(fs.readFileSync(BOOKS_PATH, "utf8"));
let replacedCount = 0;
let totalSvgs = 0;
let namespacedCount = 0;
const usedIds = new Set();

function makeIdsUnique(svg, prefix) {
  const localIds = [...new Set([...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]))];
  let out = svg;
  let changed = false;
  for (const id of localIds) {
    if (usedIds.has(id)) {
      let next = `${prefix}_${id}`;
      let n = 2;
      while (usedIds.has(next)) next = `${prefix}_${id}_${n++}`;
      const reId = new RegExp(`id="${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "g");
      const reUrl = new RegExp(`url\\(#${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`, "g");
      const reHref = new RegExp(`href="#${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "g");
      out = out.replace(reId, `id="${next}"`).replace(reUrl, `url(#${next})`).replace(reHref, `href="#${next}"`);
      usedIds.add(next);
      changed = true;
    } else {
      usedIds.add(id);
    }
  }
  if (changed) namespacedCount++;
  return out;
}

const usedReplacementKeys = new Set();
for (const b of books) {
  for (const u of b.u || []) {
    for (const s of u.s || []) {
      for (const k of s.k || []) {
        // diagram
        if (typeof k.diagram === "string" && k.diagram.includes("<svg")) {
          totalSvgs++;
          const key = `${k.id}|diagram`;
          let svg = k.diagram;
          if (REPLACEMENTS[key]) {
            svg = REPLACEMENTS[key]();
            usedReplacementKeys.add(key);
            replacedCount++;
          }
          k.diagram = makeIdsUnique(svg, k.id.toLowerCase() + "_d");
        }
        // pf
        if (k.pf && typeof k.pf === "object") {
          for (const [grp, arr] of Object.entries(k.pf)) {
            if (!Array.isArray(arr)) continue;
            for (let i = 0; i < arr.length; i++) {
              const v = arr[i];
              if (typeof v === "string" && v.includes("<svg")) {
                totalSvgs++;
                const key = `${k.id}|pf.${grp}[${i}]`;
                let svg = v;
                if (REPLACEMENTS[key]) {
                  svg = REPLACEMENTS[key]();
                  usedReplacementKeys.add(key);
                  replacedCount++;
                }
                arr[i] = makeIdsUnique(svg, k.id.toLowerCase() + "_p" + i);
              }
            }
          }
        }
      }
    }
  }
}

const unused = Object.keys(REPLACEMENTS).filter((k) => !usedReplacementKeys.has(k));
if (unused.length) {
  console.error("ERROR: Unused replacement keys:", unused);
  process.exit(1);
}

fs.writeFileSync(BOOKS_PATH, JSON.stringify(books, null, 2), "utf8");
console.log(`SUCCESS: totalSvgs=${totalSvgs}, replaced=${replacedCount}, namespaced=${namespacedCount}, uniqueGlobalIds=${usedIds.size}`);
