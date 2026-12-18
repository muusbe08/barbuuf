// Gráficas propias (HTML + SVG, sin librerías): funcionan sin conexión y siguen las reglas de
// la skill «dataviz»: marcas finas, extremo redondeado de 4px, separación de 2px, línea de 2px,
// referencias discontinuas de 1,5px, rejilla tenue, tooltip al pasar/tocar y vista de tabla.

export const PAL = {
  // Verde de canal (dato principal), menta, naranja holandés (lo que gana el bar) y gris para lo que no es tuyo (IVA)
  s1: "#1d6b5c", s2: "#9fd3c1", s3: "#ff6b1a", s4: "#b9c3bf",
  good: "#2e9e5b", warn: "#f2b400", serious: "#e8823f", bad: "#d9483b",
  ink: "#0d2722", ink2: "#44574f", grid: "#e2e8e4", axis: "#b4c0ba",
};
const STATUS = { ok: PAL.good, warn: PAL.warn, bad: PAL.bad, empty: "#c3ccc7" };
import { t } from "./i18n.js";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Marcas «bonitas» para los ejes
export function niceTicks(min, max, count = 4) {
  if (min === max) { max = min + 1; }
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count + 0.5) || mag * 10;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const t = [];
  for (let v = lo; v <= hi + step / 2; v += step) t.push(Math.round(v * 1e6) / 1e6);
  return t;
}

/* Tarjeta de gráfica con botón «Ver tabla» */
export function card({ id, title, sub = "", wide = false, extra = "" }) {
  return `<section class="chart-card ${wide ? "wide" : ""}" id="${id}">
    <header><div><h3>${esc(title)}</h3>${sub ? `<p>${sub}</p>` : ""}</div>
    <button class="tbl-btn" type="button" aria-pressed="false" data-tbl>${t("Tabla")}</button></header>
    <div class="chart-body"></div><div class="chart-table" hidden></div>${extra}</section>`;
}
export function wireCards(root) {
  root.querySelectorAll("[data-tbl]").forEach((b) =>
    b.addEventListener("click", () => {
      const c = b.closest(".chart-card");
      const on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", on);
      b.textContent = on ? t("Gráfica") : t("Tabla");
      c.querySelector(".chart-body").hidden = on;
      c.querySelector(".chart-table").hidden = !on;
    })
  );
}
const table = (head, rows) =>
  `<table class="dtable"><thead><tr>${head.map((h, i) => `<th class="${i ? "num" : ""}">${esc(h)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? "num" : ""}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

/* Tooltip compartido */
let tipEl;
function tip(html, x, y) {
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.className = "viz-tip";
    document.body.appendChild(tipEl);
  }
  if (html === null) { tipEl.style.opacity = 0; return; }
  tipEl.innerHTML = html;
  tipEl.style.opacity = 1;
  const r = tipEl.getBoundingClientRect();
  let left = x + 14, top = y - r.height - 12;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (left < 8) left = 8;
  if (top < 8) top = y + 16;
  tipEl.style.transform = `translate(${left}px, ${top}px)`;
}
addEventListener("scroll", () => tip(null), { passive: true });
function hover(el, getHtml) {
  const show = (e) => { const h = getHtml(e); if (h) { const p = e.touches?.[0] || e; tip(h, p.clientX, p.clientY); } else tip(null); };
  el.addEventListener("pointermove", show);
  el.addEventListener("pointerdown", show);
  el.addEventListener("pointerleave", () => tip(null));
  el.addEventListener("focusin", (e) => {
    const r = e.target.getBoundingClientRect();
    const h = getHtml({ target: e.target, clientX: r.left + r.width / 2, clientY: r.top });
    if (h) tip(h, r.left + r.width / 2, r.top);
  });
  el.addEventListener("focusout", () => tip(null));
}

/* ─── Barras horizontales (ranking) ───
   rows: [{label, value, href?, status?, tipHtml?}]  ·  color: un solo color o «status» */
export function hbar(sec, { rows, fmt, axisFmt = fmt, color = PAL.s1, target = null, tableHead, tableRow }) {
  const body = sec.querySelector(".chart-body");
  if (!rows.length) { body.innerHTML = `<p class="viz-empty">${t("Sin datos todavía.")}</p>`; return; }
  const vals = rows.map((r) => r.value).concat(target ? [target.value] : []);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals), 4);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const pos = (v) => ((v - lo) / (hi - lo)) * 100;
  const z = pos(0);
  const glyph = { ok: "✓", warn: "!", bad: "✕", empty: "–" };
  body.innerHTML = `<div class="hbar">
    ${rows.map((r, i) => {
      const a = pos(Math.min(0, r.value)), b = pos(Math.max(0, r.value));
      const neg = r.value < 0;
      const c = color === "status" ? STATUS[r.status] || PAL.s1 : color;
      const lab = `${color === "status" ? `<i class="st st-${r.status}" aria-hidden="true">${glyph[r.status] || ""}</i>` : ""}${esc(r.label)}`;
      return `<${r.href ? `a href="${r.href}"` : "div"} class="hb-row" data-i="${i}" tabindex="0">
        <span class="hb-lab">${lab}</span>
        <span class="hb-track">
          ${ticks.map((t) => `<i class="hb-grid" style="left:${pos(t)}%"></i>`).join("")}
          <i class="hb-zero" style="left:${z}%"></i>
          <b class="hb-bar ${neg ? "neg" : ""}" style="--i:${i};left:${a}%;width:${Math.max(b - a, 0.4)}%;background:${c}"></b>
          ${target ? `<i class="hb-target" style="left:${pos(target.value)}%"></i>` : ""}
        </span>
        <span class="hb-val">${fmt(r.value)}</span></${r.href ? "a" : "div"}>`;
    }).join("")}
    <div class="hb-axis"><span></span><span class="hb-ticks">${ticks.map((t) => `<em style="left:${pos(t)}%">${axisFmt(t)}</em>`).join("")}</span><span></span></div>
    ${target ? `<p class="hb-tlabel"><i class="ref-key"></i>${esc(target.label)}</p>` : ""}
  </div>`;
  hover(body, (e) => {
    const row = e.target.closest?.(".hb-row");
    if (!row) return null;
    const r = rows[+row.dataset.i];
    return r.tipHtml || `<b>${esc(r.label)}</b><br>${fmt(r.value)}`;
  });
  sec.querySelector(".chart-table").innerHTML = table(tableHead, rows.map(tableRow));
}

/* ─── Barra segmentada alta (parte de un todo, ≤ 6 partes) ─── */
export function stack(sec, { parts, fmt, total, tableHead = [t("Parte"), t("Importe"), t("Parte del total")] }) {
  const body = sec.querySelector(".chart-body");
  const sum = total ?? parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  if (!(sum > 0)) { body.innerHTML = `<p class="viz-empty">${t("Sin datos todavía.")}</p>`; return; }
  const cols = [PAL.s1, PAL.s2, PAL.s3, PAL.s4, "#2f5568", "#0e3b33"];
  const darkText = (c) => c === PAL.s2 || c === PAL.s3 || c === PAL.s4;
  const pct = (v) => (Math.max(0, v) / sum) * 100;
  const pctTxt = (v) => Math.round(pct(v)) + " %";
  body.innerHTML = `<div class="stack" role="img" aria-label="${esc(parts.map((p) => `${p.label} ${fmt(p.value)} (${pctTxt(p.value)})`).join(", "))}">
    ${parts.map((p, i) => `<b class="stk" data-i="${i}" tabindex="0" style="--i:${i};flex-basis:${pct(p.value)}%;background:${p.color || cols[i]};color:${darkText(p.color || cols[i]) ? PAL.ink : "#fff"}"><span>${pctTxt(p.value)}</span></b>`).join("")}
  </div>
  <ul class="legend-l">${parts.map((p, i) => `<li><i style="background:${p.color || cols[i]}"></i>${esc(p.label)} <b>${fmt(p.value)}</b></li>`).join("")}</ul>`;
  // Oculta la cifra en bloques demasiado estrechos
  requestAnimationFrame(() => body.querySelectorAll(".stk").forEach((b) => { const s = b.querySelector("span"); if (s.offsetWidth + 12 > b.offsetWidth) s.style.visibility = "hidden"; }));
  hover(body, (e) => {
    const b = e.target.closest?.(".stk");
    if (!b) return null;
    const p = parts[+b.dataset.i];
    return `<b>${esc(p.label)}</b><br>${fmt(p.value)} · ${pctTxt(p.value)}`;
  });
  sec.querySelector(".chart-table").innerHTML = table(tableHead, parts.map((p) => [esc(p.label), fmt(p.value), pctTxt(p.value)]));
}

/* ─── Dispersión: matriz de ingeniería de menú ─── */
export function scatter(sec, { points, xLine, yLine, fmtX, fmtY, xTitle, yTitle, quad, tableHead, tableRow }) {
  const body = sec.querySelector(".chart-body");
  if (!points.length) { body.innerHTML = `<p class="viz-empty">${t("Sin datos todavía.")}</p>`; return; }
  const W = Math.max(280, body.clientWidth || 600), H = Math.round(Math.min(380, Math.max(260, W * 0.62)));
  const m = { l: 52, r: 16, t: 16, b: 44 };
  const xs = points.map((p) => p.x).concat(xLine), ys = points.map((p) => p.y).concat(yLine);
  const xt = niceTicks(0, Math.max(...xs) * 1.08, 4), yt = niceTicks(Math.min(0, ...ys), Math.max(...ys) * 1.1, 4);
  const X = (v) => m.l + ((v - xt[0]) / (xt.at(-1) - xt[0])) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - yt[0]) / (yt.at(-1) - yt[0])) * (H - m.t - m.b);
  const qx = X(xLine), qy = Y(yLine);
  const ql = (x, y, anchor, t) => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="q-lab">${esc(t)}</text>`;
  body.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="viz-svg" role="img" aria-label="${esc(sec.querySelector("h3").textContent)}">
    ${yt.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" class="g"/><text x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end" class="tk">${fmtY(t)}</text>`).join("")}
    ${xt.map((t) => `<text x="${X(t)}" y="${H - m.b + 18}" text-anchor="middle" class="tk">${fmtX(t)}</text>`).join("")}
    <line x1="${m.l}" x2="${W - m.r}" y1="${Y(yt[0])}" y2="${Y(yt[0])}" class="ax"/>
    <line x1="${qx}" x2="${qx}" y1="${m.t}" y2="${H - m.b}" class="ref"/>
    <line x1="${m.l}" x2="${W - m.r}" y1="${qy}" y2="${qy}" class="ref"/>
    ${ql(W - m.r - 6, m.t + 14, "end", quad.tr)}${ql(m.l + 6, m.t + 14, "start", quad.tl)}
    ${ql(W - m.r - 6, H - m.b - 8, "end", quad.br)}${ql(m.l + 6, H - m.b - 8, "start", quad.bl)}
    <text x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle" class="ttl">${esc(xTitle)}</text>
    <text transform="translate(13 ${(m.t + H - m.b) / 2}) rotate(-90)" text-anchor="middle" class="ttl">${esc(yTitle)}</text>
    ${points.map((p, i) => {
      const x = X(p.x), y = Y(p.y), lab = W < 560 ? p.short || p.label : p.label, right = x < W - lab.length * 6.5 - 20;
      return `<g class="pt" data-i="${i}" tabindex="0" style="--i:${i}"><circle cx="${x}" cy="${y}" r="16" fill="transparent"/>
        <circle cx="${x}" cy="${y}" r="6" fill="${PAL.s1}" stroke="#fff" stroke-width="2"/>
        <text x="${right ? x + 10 : x - 10}" y="${y + 4}" text-anchor="${right ? "start" : "end"}" class="pl">${esc(lab)}</text></g>`;
    }).join("")}
  </svg>`;
  hover(body, (e) => {
    const g = e.target.closest?.(".pt");
    if (!g) return null;
    return points[+g.dataset.i].tipHtml;
  });
  body.querySelectorAll(".pt").forEach((g) => g.addEventListener("click", () => { const p = points[+g.dataset.i]; if (p.href) location.hash = p.href; }));
  sec.querySelector(".chart-table").innerHTML = table(tableHead, points.map(tableRow));
}

/* ─── Líneas (evolución en el tiempo, 1–2 series, un solo eje) ─── */
export function line(sec, { series, fmtY, fmtX, target = null, tableHead, tableRows }) {
  const body = sec.querySelector(".chart-body");
  const all = series.flatMap((s) => s.points);
  if (all.length < 1) { body.innerHTML = `<p class="viz-empty">${t("Sin datos todavía.")}</p>`; return; }
  const W = Math.max(280, body.clientWidth || 600), H = Math.round(Math.min(300, Math.max(200, W * 0.45)));
  const m = { l: 56, r: 64, t: 14, b: 30 };
  const xsv = all.map((p) => +p.x);
  let x0 = Math.min(...xsv), x1 = Math.max(...xsv);
  if (x0 === x1) { x0 -= 864e5 * 15; x1 += 864e5 * 15; }
  const yv = all.map((p) => p.y).concat(target ? [target.value] : []);
  const yt = niceTicks(Math.min(...yv) * 0.9, Math.max(...yv) * 1.08, 4);
  const X = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - yt[0]) / (yt.at(-1) - yt[0])) * (H - m.t - m.b);
  const cols = [PAL.s1, PAL.s3];
  const xTicks = [...new Set(all.map((p) => +p.x))].sort((a, b) => a - b);
  // Etiquetas del eje X sin solaparse (mín. 48px entre ellas; la última siempre visible)
  const shown = [];
  [...xTicks].reverse().forEach((t) => { if (!shown.length || X(shown.at(-1)) - X(t) >= 48) shown.push(t); });
  body.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="viz-svg" role="img" aria-label="${esc(sec.querySelector("h3").textContent)}">
    ${yt.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" class="g"/><text x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end" class="tk">${fmtY(t)}</text>`).join("")}
    <line x1="${m.l}" x2="${W - m.r}" y1="${Y(yt[0])}" y2="${Y(yt[0])}" class="ax"/>
    ${shown.map((t) => `<text x="${X(t)}" y="${H - 8}" text-anchor="middle" class="tk">${fmtX(new Date(t))}</text>`).join("")}
    ${target ? `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(target.value)}" y2="${Y(target.value)}" class="ref"/><text x="${W - m.r + 4}" y="${Y(target.value) + 4}" class="tk">${esc(target.label)}</text>` : ""}
    ${series.map((s, si) => {
      const pts = [...s.points].sort((a, b) => a.x - b.x);
      const d = pts.map((p, i) => `${i ? "L" : "M"}${X(+p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
      const last = pts.at(-1);
      return `<path d="${d}" fill="none" stroke="${cols[si]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        ${pts.map((p) => `<circle cx="${X(+p.x)}" cy="${Y(p.y)}" r="4" fill="${cols[si]}" stroke="#fff" stroke-width="2"/>`).join("")}
        ${series.length > 1 ? `<text x="${X(+last.x) + 8}" y="${Y(last.y) + 4 + (si ? 10 : -4)}" class="pl">${esc(s.name)}</text>` : `<text x="${X(+last.x) + 8}" y="${Y(last.y) + 4}" class="pl">${fmtY(last.y)}</text>`}`;
    }).join("")}
    <line class="xh" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" style="opacity:0"/>
  </svg>
  ${series.length > 1 ? `<ul class="legend-l">${series.map((s, i) => `<li><i class="line-key" style="background:${cols[i]}"></i>${esc(s.name)}</li>`).join("")}</ul>` : ""}`;
  const svg = body.querySelector("svg"), xh = body.querySelector(".xh");
  hover(body, (e) => {
    if (!e.clientX) return null;
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    let best = xTicks[0];
    xTicks.forEach((t) => { if (Math.abs(X(t) - vx) < Math.abs(X(best) - vx)) best = t; });
    xh.setAttribute("x1", X(best)); xh.setAttribute("x2", X(best)); xh.style.opacity = 1;
    const rows = series.map((s, i) => { const p = s.points.find((q) => +q.x === best); return p ? `<span><i class="line-key" style="background:${cols[i]}"></i>${esc(s.name)}: <b>${fmtY(p.y)}</b></span>` : ""; }).join("<br>");
    return `<b>${fmtX(new Date(best))}</b><br>${rows}`;
  });
  body.addEventListener("pointerleave", () => (xh.style.opacity = 0));
  sec.querySelector(".chart-table").innerHTML = table(tableHead, tableRows);
}
