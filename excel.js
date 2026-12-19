// Libro de Excel (.xlsx) completo de Keuken, sin librerías: hojas con tablas, fórmulas vivas y gráficos
// nativos de Excel. Funciona igual en el navegador (botón «Descargar Excel») y en el servidor
// (/api/excel, el Excel conectado que se actualiza con «Actualizar todo»).
import * as C from "./calc.js";
import { sanitize, review, usesInventory } from "./revisor.js";

/* ───────────── ZIP (sin compresión) ───────────── */
const enc = new TextEncoder();
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const parts = [], central = [];
  let off = 0;
  const u16 = (v) => [v & 255, (v >>> 8) & 255];
  const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data, crc = crc32(data);
    const head = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
    const local = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...head, ...name]);
    parts.push(local, data);
    central.push(new Uint8Array([0x50, 0x4b, 0x01, 0x02, ...u16(20), ...head, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...name]));
    off += local.length + data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), 0, 0]);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let p = 0;
  all.forEach((a) => { out.set(a, p); p += a.length; });
  return out;
}

/* ───────────── Utilidades XML / celdas ───────────── */
const x = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const colL = (i) => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const ref = (c, r) => colL(c) + (r + 1);
const abs = (c, r) => `$${colL(c)}$${r + 1}`;
const qs = (name) => `'${name.replace(/'/g, "''")}'`;
const serial = (d) => { const [y, m, dd] = String(d).slice(0, 10).split("-").map(Number); return (Date.UTC(y, m - 1, dd) - Date.UTC(1899, 11, 30)) / 864e5; };
const fin = (v) => (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : 0);

// Estilos (índices de cellXfs)
const S = { def: 0, head: 1, txt: 2, eur: 3, eur3: 4, pct: 5, num: 6, bold: 7, totEur: 8, title: 9, sub: 10, date: 11, totPct: 12, sec: 13, totTxt: 14, eur0: 15, hiEur: 16, hiTxt: 17, hiPct: 18, totNum: 19, note: 20 };
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="5"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="#,##0.000\\ &quot;€&quot;"/><numFmt numFmtId="166" formatCode="0.0%"/><numFmt numFmtId="167" formatCode="#,##0.###"/><numFmt numFmtId="168" formatCode="#,##0\\ &quot;€&quot;"/></numFmts>
<fonts count="7">
<font><sz val="11"/><color rgb="FF2A1F17"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FF2A1F17"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="18"/><color rgb="FFC55617"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF6B5646"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="13"/><color rgb="FF3A2A1F"/><name val="Calibri"/><family val="2"/></font>
<font><sz val="10"/><color rgb="FF6B5646"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFC55617"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF5EFE7"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFBE4D5"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="FFE2D9CE"/></bottom><diagonal/></border>
<border><left/><right/><top style="thin"><color rgb="FF3A2A1F"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="21">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>
<xf numFmtId="164" fontId="1" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="14" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="166" fontId="1" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="168" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="164" fontId="1" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="166" fontId="1" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// Una hoja: filas de celdas. Celda = null | número | texto | { v, s, f, date }
function sheetXml(sh) {
  const rows = sh.rows.map((r, ri) => {
    if (!r || !r.length) return "";
    const cells = r.map((c, ci) => {
      if (c === null || c === undefined || c === "") return "";
      const o = typeof c === "object" ? c : { v: c };
      const s = o.s ?? (typeof o.v === "number" ? S.num : S.txt);
      const at = `r="${ref(ci, ri)}" s="${s}"`;
      if (o.f) return `<c ${at}><f>${x(o.f)}</f>${o.v !== undefined && o.v !== "" ? `<v>${fin(o.v)}</v>` : ""}</c>`;
      if (o.date) return `<c ${at}><v>${serial(o.date)}</v></c>`;
      if (typeof o.v === "number") return `<c ${at}><v>${fin(o.v)}</v></c>`;
      if (o.v === undefined || o.v === null || o.v === "") return `<c ${at}/>`;
      return `<c ${at} t="inlineStr"><is><t xml:space="preserve">${x(o.v)}</t></is></c>`;
    }).join("");
    const ht = sh.heights?.[ri] ? ` ht="${sh.heights[ri]}" customHeight="1"` : "";
    return `<row r="${ri + 1}"${ht}>${cells}</row>`;
  }).join("");
  const cols = sh.cols?.length ? `<cols>${sh.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const pane = sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${sh.freeze + 1}" sqref="A${sh.freeze + 1}"/>` : "";
  const merges = sh.merges?.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><tabColor rgb="${sh.tab || "FFC55617"}"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/>${cols}<sheetData>${rows}</sheetData>${merges}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>${sh.charts?.length ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
}

/* ───────────── Gráficos ───────────── */
const A = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const txPr = (sz = 900, color = "6B5646") => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="es-ES"/></a:p></c:txPr>`;
const titleXml = (t) => `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1300" b="1"><a:solidFill><a:srgbClr val="2A1F17"/></a:solidFill></a:defRPr></a:pPr><a:r><a:rPr lang="es-ES" sz="1300" b="1"><a:solidFill><a:srgbClr val="2A1F17"/></a:solidFill></a:rPr><a:t>${x(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
const strCache = (arr) => `<c:strCache><c:ptCount val="${arr.length}"/>${arr.map((v, i) => `<c:pt idx="${i}"><c:v>${x(v)}</c:v></c:pt>`).join("")}</c:strCache>`;
const numCache = (arr, fmt) => `<c:numCache><c:formatCode>${x(fmt)}</c:formatCode><c:ptCount val="${arr.length}"/>${arr.map((v, i) => `<c:pt idx="${i}"><c:v>${fin(v)}</c:v></c:pt>`).join("")}</c:numCache>`;

function barChart({ title, cat, val, name, cats, vals, color = "C55617", fmt = "#,##0.00 \"€\"", colors }) {
  const pts = colors ? colors.map((c, i) => `<c:dPt><c:idx val="${i}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${c}"/></a:solidFill></c:spPr></c:dPt>`).join("") : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace ${A}><c:roundedCorners val="0"/><c:chart>${titleXml(title)}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>
<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>
<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${x(name)}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>${pts}
<c:dLbls><c:numFmt formatCode="${x(fmt)}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(900, "2A1F17")}<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>
<c:cat><c:strRef><c:f>${cat}</c:f>${strCache(cats)}</c:strRef></c:cat><c:val><c:numRef><c:f>${val}</c:f>${numCache(vals, fmt)}</c:numRef></c:val></c:ser>
<c:gapWidth val="70"/><c:axId val="5001"/><c:axId val="5002"/></c:barChart>
<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="maxMin"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="C2C2C2"/></a:solidFill></a:ln></c:spPr>${txPr(900, "2A1F17")}<c:crossAx val="5002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>
<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E7E7E7"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${x(fmt.replace(/\.0+/, ""))}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txPr()}<c:crossAx val="5001"/><c:crosses val="max"/><c:crossBetween val="between"/></c:valAx>
<c:spPr><a:noFill/></c:spPr></c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="E2D9CE"/></a:solidFill></a:ln></c:spPr></c:chartSpace>`;
}
function doughnutChart({ title, cat, val, name, cats, vals, colors, fmt = "#,##0 \"€\"" }) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace ${A}><c:roundedCorners val="0"/><c:chart>${titleXml(title)}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>
<c:doughnutChart><c:varyColors val="1"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${x(name)}</c:v></c:tx>
${colors.map((c, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${c}"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join("")}
<c:dLbls><c:numFmt formatCode="0%" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(1000, "FFFFFF")}<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls>
<c:cat><c:strRef><c:f>${cat}</c:f>${strCache(cats)}</c:strRef></c:cat><c:val><c:numRef><c:f>${val}</c:f>${numCache(vals, fmt)}</c:numRef></c:val></c:ser>
<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart><c:spPr><a:noFill/></c:spPr></c:plotArea>
<c:legend><c:legendPos val="r"/><c:overlay val="0"/>${txPr(1000, "2A1F17")}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="E2D9CE"/></a:solidFill></a:ln></c:spPr></c:chartSpace>`;
}
const drawingXml = (anchors) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${anchors.map((a, i) => `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${a.c0}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.r0}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${a.c1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.r1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`).join("")}</xdr:wsDr>`;

/* ───────────── Contenido del libro ───────────── */
export function buildWorkbook(data, lang = "es") {
  data = JSON.parse(JSON.stringify(data || {}));
  sanitize(data, true); // el Excel siempre sale con los datos revisados
  const T = (es, en, nl) => (lang === "en" ? en : lang === "nl" ? nl : es);
  const tr = data.tr || {};
  const u = (s) => { const k = String(s || "").replace(/\s+/g, " ").trim(); return (k && tr[k]?.[lang]) || s || ""; };
  const unitN = (un) => C.unitLabel(un, 1, lang);
  const cfg = data.config || {};
  const byId = Object.fromEntries((data.ingredients || []).map((i) => [i.id, i]));
  const vat = C.num(cfg.vatFood);
  const dishes = [...(data.dishes || [])].sort((a, b) => u(a.name).localeCompare(u(b.name), lang));
  const rowsD = dishes.map((d) => ({ d, c: C.calcDish(d, data) }));
  const ings = [...(data.ingredients || [])].sort((a, b) => u(a.name).localeCompare(u(b.name), lang));
  const usedIn = (id) => dishes.filter((d) => (d.lines || []).some((l) => l.ing === id)).map((d) => u(d.name));
  const ALG = { gluten: T("Gluten", "Gluten", "Gluten"), crustaceos: T("Crustáceos", "Crustaceans", "Schaaldieren"), huevo: T("Huevo", "Egg", "Ei"), pescado: T("Pescado", "Fish", "Vis"), cacahuete: T("Cacahuete", "Peanuts", "Pinda's"), soja: T("Soja", "Soy", "Soja"), lacteos: T("Lácteos", "Milk", "Melk"), frutos: T("Frutos de cáscara", "Tree nuts", "Noten"), apio: T("Apio", "Celery", "Selderij"), mostaza: T("Mostaza", "Mustard", "Mosterd"), sesamo: T("Sésamo", "Sesame", "Sesam"), sulfitos: T("Sulfitos", "Sulphites", "Sulfiet"), altramuz: T("Altramuces", "Lupin", "Lupine"), moluscos: T("Moluscos", "Molluscs", "Weekdieren") };
  const LOCS = { "Cámara": T("Cámara", "Cold room", "Koelcel"), "Congelador": T("Congelador", "Freezer", "Vriezer"), "Almacén": T("Almacén", "Dry store", "Magazijn"), "Barra": T("Barra", "Bar", "Bar") };
  const fcState = (fc) => (fc * 100 <= C.num(cfg.foodCostTarget) ? T("✓ Bien", "✓ Good", "✓ Goed") : fc * 100 <= C.num(cfg.foodCostTarget) + 5 ? T("! Justo", "! Tight", "! Krap") : T("✕ Alto", "✕ High", "✕ Hoog"));
  const today = new Date().toISOString().slice(0, 10);
  const name = cfg.name || "Bar Buuf";
  const H = (t) => ({ v: t, s: S.head });
  const sheets = [];

  /* Hoja Platos */
  const shD = { name: T("Platos", "Dishes", "Gerechten"), cols: [34, 16, 9, 13, 13, 13, 11, 14, 13, 14, 13, 13, 11, 11, 14, 11, 14], freeze: 3, rows: [], heights: { 2: 34 }, charts: [] };
  shD.rows.push([{ v: `${name} · ${T("Platos y rentabilidad", "Dishes & profitability", "Gerechten en rendement")}`, s: S.title }]);
  shD.rows.push([{ v: T(`Precios con IVA ${vat} % · Exportado el ${today}`, `Prices incl. ${vat}% VAT · Exported ${today}`, `Prijzen incl. ${vat}% btw · Geëxporteerd op ${today}`), s: S.sub }]);
  shD.rows.push([T("Plato", "Dish", "Gerecht"), T("Categoría", "Category", "Categorie"), T("Raciones", "Portions", "Porties"), T("Ingredientes / ración", "Ingredients / portion", "Ingrediënten / portie"), T("Mano de obra / ración", "Labour / portion", "Arbeid / portie"), T("Costo por ración", "Cost per portion", "Kostprijs per portie"), T("Margen objetivo", "Target margin", "Doelmarge"), T("Precio recomendado (IVA incl.)", "Recommended price (incl. VAT)", "Adviesprijs (incl. btw)"), T("Precio en carta", "Menu price", "Menuprijs"), T("Precio de venta (IVA incl.)", "Selling price (incl. VAT)", "Verkoopprijs (incl. btw)"), T("Precio sin IVA", "Price excl. VAT", "Prijs excl. btw"), T("Beneficio / ración", "Profit / portion", "Winst / portie"), T("Margen real", "Actual margin", "Werkelijke marge"), T("Food cost", "Food cost", "Food cost"), T("Estado", "Status", "Status"), T("Raciones / mes", "Portions / month", "Porties / maand"), T("Beneficio / mes", "Profit / month", "Winst / maand")].map(H));
  const d0 = 3;
  rowsD.forEach(({ d, c }, k) => {
    const r = d0 + k, sold = C.num(d.sold);
    shD.rows.push([{ v: u(d.name), s: S.bold }, u(d.cat), { v: c.portions, s: S.num }, { v: c.ingPP, s: S.eur }, { v: c.laborPP, s: S.eur }, { v: c.costPP, s: S.eur }, { v: c.margin, s: S.pct }, { v: c.recommended, s: S.eur }, c.hasMenu ? { v: C.num(d.menuPrice), s: S.eur } : { v: "—", s: S.txt }, { v: c.sale, s: S.eur },
      { f: `${ref(9, r)}/(1+${vat / 100})`, v: c.saleNet, s: S.eur }, { f: `${ref(10, r)}-${ref(5, r)}`, v: c.profit, s: S.eur }, { f: `IF(${ref(10, r)}>0,${ref(11, r)}/${ref(10, r)},0)`, v: c.realMargin, s: S.pct }, { f: `IF(${ref(10, r)}>0,${ref(3, r)}/${ref(10, r)},0)`, v: c.foodCost, s: S.pct },
      c.status === "empty" ? T("Sin receta", "No recipe", "Geen recept") : fcState(c.foodCost), sold ? { v: sold, s: S.num } : "", sold ? { f: `${ref(11, r)}*${ref(15, r)}`, v: c.profit * sold, s: S.eur } : ""]);
  });
  const dEnd = d0 + rowsD.length - 1;
  if (rowsD.length) {
    shD.rows.push([{ v: T("Total carta", "Menu total", "Totaal menu"), s: S.totTxt }, ...Array(14).fill({ v: "", s: S.totTxt }), { f: `SUM(${ref(15, d0)}:${ref(15, dEnd)})`, v: rowsD.reduce((s, r) => s + C.num(r.d.sold), 0), s: S.totNum }, { f: `SUM(${ref(16, d0)}:${ref(16, dEnd)})`, v: rowsD.reduce((s, r) => s + r.c.profit * C.num(r.d.sold), 0), s: S.totEur }]);
    const withRec = rowsD.filter((r) => r.c.status !== "empty");
    if (withRec.length) {
      const h = Math.max(10, withRec.length * 2 + 5), top = dEnd + 3;
      shD.charts.push({ xml: barChart({ title: T("Beneficio por ración", "Profit per portion", "Winst per portie"), name: T("Beneficio / ración", "Profit / portion", "Winst / portie"), cat: `${qs(shD.name)}!${abs(0, d0)}:${abs(0, dEnd)}`, val: `${qs(shD.name)}!${abs(11, d0)}:${abs(11, dEnd)}`, cats: rowsD.map((r) => u(r.d.name)), vals: rowsD.map((r) => r.c.profit) }), c0: 0, r0: top, c1: 5, r1: top + h });
      shD.charts.push({ xml: barChart({ title: T("Food cost por plato", "Food cost per dish", "Food cost per gerecht"), name: "Food cost", cat: `${qs(shD.name)}!${abs(0, d0)}:${abs(0, dEnd)}`, val: `${qs(shD.name)}!${abs(13, d0)}:${abs(13, dEnd)}`, cats: rowsD.map((r) => u(r.d.name)), vals: rowsD.map((r) => r.c.foodCost), fmt: "0.0%", colors: rowsD.map((r) => (r.c.foodCost * 100 <= C.num(cfg.foodCostTarget) ? "0AAC23" : r.c.foodCost * 100 <= C.num(cfg.foodCostTarget) + 5 ? "FBB315" : "DC3C3D")) }), c0: 5, r0: top, c1: 11, r1: top + h });
    }
  } else shD.rows.push([{ v: T("Todavía no hay platos.", "No dishes yet.", "Nog geen gerechten."), s: S.note }]);

  /* Hoja Escandallos: cada plato con fórmulas vivas */
  const shE = { name: T("Escandallos", "Recipe costing", "Kostprijsberekening"), cols: [36, 12, 9, 16, 11, 13, 11], rows: [], heights: {}, tab: "FF3A2A1F" };
  shE.rows.push([{ v: `${name} · ${T("Escandallos (fichas de costo)", "Recipe costing sheets", "Kostprijskaarten")}`, s: S.title }]);
  shE.rows.push([{ v: T("Las celdas de costo son fórmulas: si cambias una cantidad o un costo, todo se recalcula.", "Cost cells are formulas: change a quantity or a cost and everything recalculates.", "Kostencellen zijn formules: wijzig een hoeveelheid of prijs en alles rekent opnieuw."), s: S.sub }]);
  rowsD.forEach(({ d, c }) => {
    shE.rows.push([]);
    shE.rows.push([{ v: u(d.name), s: S.sec }, { v: `${u(d.cat) || ""}`, s: S.sub }, null, { v: T(`${c.portions} ración(es) · ${C.num(d.minutes)} min`, `${c.portions} portion(s) · ${C.num(d.minutes)} min`, `${c.portions} portie(s) · ${C.num(d.minutes)} min`), s: S.sub }]);
    shE.rows.push([T("Ingrediente", "Ingredient", "Ingrediënt"), T("Cantidad", "Quantity", "Hoeveelheid"), T("Unidad", "Unit", "Eenheid"), T("Costo neto / unidad compra", "Net cost / purchase unit", "Nettokosten / inkoopeenheid"), T("Unidad compra", "Purchase unit", "Inkoopeenheid"), T("Costo", "Cost", "Kosten"), T("% del costo", "% of cost", "% van kosten")].map(H));
    const l0 = shE.rows.length;
    const lines = (d.lines || []).filter((l) => byId[l.ing]);
    lines.forEach((l, k) => {
      const ing = byId[l.ing], lu = C.lineUnit(l, ing), r = l0 + k, f = C.lineFactor(lu, ing);
      const cost = C.toBuyUnit(l.q, lu, ing) * C.netCost(ing);
      shE.rows.push([u(ing.name), { v: C.num(l.q), s: S.num }, unitN(lu), { v: C.netCost(ing), s: S.eur3 }, unitN(ing.unit), { f: `${ref(1, r)}*${f}*${ref(3, r)}`, v: cost, s: S.eur }, { f: `IF(${ref(5, l0 + lines.length)}>0,${ref(5, r)}/${ref(5, l0 + lines.length)},0)`, v: c.sub ? cost / c.sub : 0, s: S.pct }]);
    });
    const R = shE.rows.length; // fila de suma
    const sumF = lines.length ? `SUM(${ref(5, l0)}:${ref(5, R - 1)})` : "0";
    const misc = C.num(cfg.misc) / 100, m = c.margin, step = C.num(cfg.rounding);
    const lab = (t, f, v, s = S.eur, ls = S.txt) => shE.rows.push([{ v: t, s: ls }, null, null, null, null, f ? { f, v, s } : { v, s }]);
    lab(T("Ingredientes", "Ingredients", "Ingrediënten"), sumF, c.sub, S.totEur, S.totTxt);
    lab(T(`+ Varios y condimentos (${C.num(cfg.misc)} %)`, `+ Sundries & seasoning (${C.num(cfg.misc)}%)`, `+ Diversen en kruiden (${C.num(cfg.misc)}%)`), `${ref(5, R)}*${misc}`, c.misc);
    lab(T("Costo de ingredientes", "Ingredient cost", "Ingrediëntkosten"), `${ref(5, R)}+${ref(5, R + 1)}`, c.ingredients, S.eur, S.bold);
    lab(T("+ Mano de obra", "+ Labour", "+ Arbeid"), null, c.labor);
    lab(T("Costo total de la receta", "Total recipe cost", "Totale receptkosten"), `${ref(5, R + 2)}+${ref(5, R + 3)}`, c.total, S.eur, S.bold);
    lab(T("COSTO POR RACIÓN", "COST PER PORTION", "KOSTPRIJS PER PORTIE"), `${ref(5, R + 4)}/${c.portions}`, c.costPP, S.hiEur, S.hiTxt);
    lab(T("Margen objetivo", "Target margin", "Doelmarge"), null, m, S.pct);
    lab(T("Precio recomendado sin IVA", "Recommended price excl. VAT", "Adviesprijs excl. btw"), `IF(${ref(5, R + 6)}<1,${ref(5, R + 5)}/(1-${ref(5, R + 6)}),0)`, c.recNet);
    lab(T(`PRECIO RECOMENDADO (IVA ${vat} % incl.)`, `RECOMMENDED PRICE (incl. ${vat}% VAT)`, `ADVIESPRIJS (incl. ${vat}% btw)`), step > 0 ? `CEILING(${ref(5, R + 7)}*${1 + vat / 100},${step})` : `ROUND(${ref(5, R + 7)}*${1 + vat / 100},2)`, c.recommended, S.hiEur, S.hiTxt);
    lab(c.hasMenu ? T("Precio de venta (carta, IVA incl.)", "Selling price (menu, incl. VAT)", "Verkoopprijs (menu, incl. btw)") : T("Precio de venta (= recomendado)", "Selling price (= recommended)", "Verkoopprijs (= advies)"), c.hasMenu ? null : `${ref(5, R + 8)}`, c.sale);
    lab(T("Precio sin IVA", "Price excl. VAT", "Prijs excl. btw"), `${ref(5, R + 9)}/${1 + vat / 100}`, c.saleNet);
    lab(T("BENEFICIO POR RACIÓN", "PROFIT PER PORTION", "WINST PER PORTIE"), `${ref(5, R + 10)}-${ref(5, R + 5)}`, c.profit, S.hiEur, S.hiTxt);
    lab(T("Margen real", "Actual margin", "Werkelijke marge"), `IF(${ref(5, R + 10)}>0,${ref(5, R + 11)}/${ref(5, R + 10)},0)`, c.realMargin, S.pct);
    lab(T("Food cost", "Food cost", "Food cost"), `IF(${ref(5, R + 10)}>0,${ref(5, R + 2)}/${c.portions}/${ref(5, R + 10)},0)`, c.foodCost, S.pct);
  });
  if (!rowsD.length) shE.rows.push([{ v: T("Todavía no hay platos.", "No dishes yet.", "Nog geen gerechten."), s: S.note }]);

  /* Hoja Ingredientes */
  const shI = { name: T("Ingredientes", "Ingredients", "Ingrediënten"), cols: [30, 16, 16, 16, 11, 8, 12, 10, 14, 11, 14, 26, 30], freeze: 3, rows: [], heights: { 2: 34 } };
  shI.rows.push([{ v: `${name} · ${T("Ingredientes", "Ingredients", "Ingrediënten")}`, s: S.title }]);
  shI.rows.push([{ v: T("Costo neto = precio sin IVA ÷ cantidad ÷ rendimiento.", "Net cost = price excl. VAT ÷ quantity ÷ yield.", "Nettokosten = prijs excl. btw ÷ hoeveelheid ÷ rendement."), s: S.sub }]);
  shI.rows.push([T("Ingrediente", "Ingredient", "Ingrediënt"), T("Categoría", "Category", "Categorie"), T("Proveedor", "Supplier", "Leverancier"), T("Formato", "Pack size", "Verpakking"), T("Cantidad comprada", "Quantity bought", "Gekochte hoeveelheid"), T("Unidad", "Unit", "Eenheid"), T("Precio pagado", "Price paid", "Betaalde prijs"), T("IVA incluido", "VAT incl.", "Incl. btw"), T("Precio / unidad sin IVA", "Price / unit excl. VAT", "Prijs / eenheid excl. btw"), T("Rendimiento", "Yield", "Rendement"), T("Costo neto / unidad", "Net cost / unit", "Nettokosten / eenheid"), T("Alérgenos", "Allergens", "Allergenen"), T("Se usa en", "Used in", "Gebruikt in")].map(H));
  ings.forEach((i, k) => {
    const r = 3 + k;
    shI.rows.push([{ v: u(i.name), s: S.bold }, u(i.cat), i.prov || "", u(i.fmt), { v: C.num(i.qty), s: S.num }, unitN(i.unit), { v: C.num(i.price), s: S.eur }, i.incVat ? T("Sí", "Yes", "Ja") : T("No", "No", "Nee"),
      { v: C.unitPrice(i), s: S.eur3 }, { v: C.num(i.yld || 100) / 100, s: S.pct }, { f: `IF(${ref(9, r)}>0,${ref(8, r)}/${ref(9, r)},${ref(8, r)})`, v: C.netCost(i), s: S.eur3 }, (i.allergens || []).map((a) => ALG[a] || a).join(", "), usedIn(i.id).join(", ")]);
  });
  if (!ings.length) shI.rows.push([{ v: T("Todavía no hay ingredientes.", "No ingredients yet.", "Nog geen ingrediënten."), s: S.note }]);

  /* Hoja Resumen (primera) */
  const sold = rowsD.filter((r) => r.c.status !== "empty" && C.num(r.d.sold) > 0);
  const t = sold.reduce((s, { d, c }) => { const q = C.num(d.sold); s.gross += c.sale * q; s.net += c.saleNet * q; s.ing += c.ingPP * q; s.lab += c.laborPP * q; s.profit += c.profit * q; s.vat += c.vatAmount * q; return s; }, { gross: 0, net: 0, ing: 0, lab: 0, profit: 0, vat: 0 });
  const withRec = rowsD.filter((r) => r.c.status !== "empty");
  const avg = withRec.reduce((s, { c }) => { const n = withRec.length; s.ing += c.ingPP / n; s.lab += c.laborPP / n; s.profit += c.profit / n; s.vat += c.vatAmount / n; return s; }, { ing: 0, lab: 0, profit: 0, vat: 0 });
  const base = sold.length ? t : avg;
  const fcT = C.theoreticalFoodCost(sold);
  const shS = { name: T("Resumen", "Summary", "Overzicht"), cols: [40, 18, 4, 18], rows: [], heights: {}, charts: [] };
  shS.rows.push([{ v: `${name} · Keuken`, s: S.title }]);
  shS.rows.push([{ v: T(`Resumen exportado el ${today}. Cada hoja tiene el detalle.`, `Summary exported ${today}. Each sheet has the details.`, `Overzicht geëxporteerd op ${today}. Elk tabblad bevat de details.`), s: S.sub }]);
  shS.rows.push([]);
  shS.rows.push([H(T("Indicador", "Indicator", "Indicator")), H(T("Valor", "Value", "Waarde"))]);
  const kv = (k, v, s) => shS.rows.push([{ v: k, s: S.txt }, { v, s }]);
  kv(T("Platos", "Dishes", "Gerechten"), rowsD.length, S.num);
  kv(T("Ingredientes", "Ingredients", "Ingrediënten"), ings.length, S.num);
  kv(T("Beneficio de la carta al mes", "Menu profit per month", "Menuwinst per maand"), t.profit, S.eur);
  kv(T("Food cost teórico", "Theoretical food cost", "Theoretische food cost"), fcT ?? (withRec.length ? withRec.reduce((s, r) => s + r.c.foodCost, 0) / withRec.length : 0), S.pct);
  kv(T("Food cost objetivo", "Target food cost", "Doel food cost"), C.num(cfg.foodCostTarget) / 100, S.pct);
  shS.rows.push([]);
  shS.rows.push([{ v: sold.length ? T("¿A dónde va cada euro? (ventas del mes, IVA incl.)", "Where does each euro go? (monthly sales, incl. VAT)", "Waar gaat elke euro naartoe? (maandomzet, incl. btw)") : T("¿A dónde va cada euro? (media de un plato)", "Where does each euro go? (average dish)", "Waar gaat elke euro naartoe? (gemiddeld gerecht)"), s: S.sec }]);
  const e0 = shS.rows.length + 1;
  shS.rows.push([H(T("Concepto", "Item", "Post")), H(T("Importe", "Amount", "Bedrag"))]);
  const parts = [[T("Ingredientes", "Ingredients", "Ingrediënten"), base.ing], [T("Mano de obra", "Labour", "Arbeid"), base.lab], [T("Beneficio", "Profit", "Winst"), Math.max(0, base.profit)], [T("IVA (Hacienda)", "VAT (tax office)", "Btw (Belastingdienst)"), base.vat]];
  parts.forEach(([k, v]) => shS.rows.push([{ v: k, s: S.txt }, { v, s: S.eur }]));
  if (withRec.length) shS.charts.push({ xml: doughnutChart({ title: T("Reparto de cada euro", "Split of each euro", "Verdeling van elke euro"), name: T("Importe", "Amount", "Bedrag"), cat: `${qs(shS.name)}!${abs(0, e0)}:${abs(0, e0 + 3)}`, val: `${qs(shS.name)}!${abs(1, e0)}:${abs(1, e0 + 3)}`, cats: parts.map((p) => p[0]), vals: parts.map((p) => p[1]), colors: ["C55617", "257DE0", "00B894", "F2A600"] }), c0: 4, r0: 3, c1: 11, r1: 21 });

  /* Hoja Ajustes */
  const shA = { name: T("Ajustes", "Settings", "Instellingen"), cols: [44, 16], rows: [] };
  shA.rows.push([{ v: `${name} · ${T("Ajustes de cálculo", "Calculation settings", "Rekeninstellingen")}`, s: S.title }], []);
  shA.rows.push([H(T("Ajuste", "Setting", "Instelling")), H(T("Valor", "Value", "Waarde"))]);
  const per1 = C.costPerMinute(cfg);
  [[T("IVA comida (BTW)", "Food VAT (BTW)", "Btw voeding"), vat / 100, S.pct], [T("Margen de beneficio general", "General profit margin", "Algemene winstmarge"), C.num(cfg.margin) / 100, S.pct], [T("Food cost objetivo", "Target food cost", "Doel food cost"), C.num(cfg.foodCostTarget) / 100, S.pct], [T("Varios y condimentos", "Sundries & seasoning", "Diversen en kruiden"), C.num(cfg.misc) / 100, S.pct], [T("Redondeo del precio", "Price rounding", "Prijsafronding"), C.num(cfg.rounding), S.eur], [T("Mano de obra", "Labour", "Arbeid"), cfg.laborMethod === "pct" ? T("% sobre ingredientes", "% of ingredients", "% van ingrediënten") : T("Por minutos", "Per minute", "Per minuut"), S.txt], [T("Costo mensual del personal de cocina", "Monthly kitchen staff cost", "Maandelijkse personeelskosten keuken"), C.num(cfg.staffCost), S.eur], [T("Horas trabajadas al mes", "Hours worked per month", "Gewerkte uren per maand"), C.num(cfg.staffHours), S.num], [T("Tiempo productivo", "Productive time", "Productieve tijd"), C.num(cfg.productive) / 100, S.pct], [T("Costo por minuto de cocina", "Kitchen cost per minute", "Keukenkosten per minuut"), per1, S.eur3], [T("% mano de obra sobre ingredientes", "Labour % of ingredients", "Arbeid % van ingrediënten"), C.num(cfg.laborPct) / 100, S.pct]].forEach(([k, v, s]) => shA.rows.push([{ v: k, s: S.txt }, { v, s }]));

  /* Hoja Revisión: lo que encontró el revisor automático */
  const issues = review(data);
  kv(T("Avisos del revisor automático", "Automatic reviewer warnings", "Meldingen van de automatische controle"), issues.filter((i) => i.lvl !== "info").length, S.num);
  const shR = { name: T("Revisión", "Review", "Controle"), cols: [14, 34, 70], rows: [], tab: "FFC55617" };
  shR.rows.push([{ v: `${name} · ${T("Revisión automática", "Automatic review", "Automatische controle")}`, s: S.title }]);
  shR.rows.push([{ v: T(`Revisado el ${today}. Se actualiza solo cada vez que se abre o se actualiza este Excel.`, `Checked on ${today}. It updates itself every time this Excel is opened or refreshed.`, `Gecontroleerd op ${today}. Wordt vanzelf bijgewerkt bij elke keer openen of vernieuwen.`), s: S.sub }]);
  shR.rows.push([T("Estado", "Status", "Status"), T("Qué", "What", "Wat"), T("Detalle", "Detail", "Detail")].map(H));
  const LV = { bad: T("✕ Urgente", "✕ Urgent", "✕ Dringend"), warn: T("! Revisar", "! Check", "! Controleren"), info: T("· Nota", "· Note", "· Notitie") };
  issues.forEach((i) => shR.rows.push([{ v: LV[i.lvl], s: S.bold }, u(i.who), i.msg[lang] || i.msg.es]));
  if (!issues.length) shR.rows.push([{ v: T("✓ Todo en orden", "✓ All good", "✓ Alles in orde"), s: S.bold }, T("No hay nada que revisar.", "Nothing to check.", "Niets te controleren.")]);

  /* Hoja Inventario (solo si se usa) */
  let shV = null;
  if (usesInventory(data)) {
    shV = { name: T("Inventario", "Inventory", "Voorraad"), cols: [30, 12, 11, 11, 14, 14, 16], freeze: 3, rows: [], heights: { 2: 30 } };
    shV.rows.push([{ v: `${name} · ${T("Inventario", "Inventory", "Voorraad")}`, s: S.title }]);
    shV.rows.push([{ v: T("Valor = stock × costo por unidad de compra sin IVA.", "Value = stock × cost per purchase unit excl. VAT.", "Waarde = voorraad × kosten per inkoopeenheid excl. btw."), s: S.sub }]);
    shV.rows.push([T("Ingrediente", "Ingredient", "Ingrediënt"), T("Unidad", "Unit", "Eenheid"), T("Stock", "Stock", "Voorraad"), T("Mínimo", "Minimum", "Minimum"), T("Costo / unidad", "Cost / unit", "Kosten / eenheid"), T("Valor", "Value", "Waarde"), T("Estado", "Status", "Status")].map(H));
    const inv = ings.filter((i) => i.stock !== undefined && i.stock !== null && i.stock !== "");
    inv.forEach((i, k) => {
      const r = 3 + k, st = C.num(i.stock), par = C.num(i.par);
      shV.rows.push([{ v: u(i.name), s: S.bold }, unitN(i.unit), { v: st, s: S.num }, par ? { v: par, s: S.num } : "", { v: C.unitPrice(i), s: S.eur3 }, { f: `${ref(2, r)}*${ref(4, r)}`, v: st * C.unitPrice(i), s: S.eur },
        par && st < par ? T("! Pedir", "! Reorder", "! Bestellen") : T("✓ Bien", "✓ OK", "✓ Goed")]);
    });
    if (inv.length) shV.rows.push([{ v: T("Valor total", "Total value", "Totale waarde"), s: S.totTxt }, ...Array(4).fill({ v: "", s: S.totTxt }), { f: `SUM(${ref(5, 3)}:${ref(5, 2 + inv.length)})`, v: inv.reduce((a, i) => a + C.num(i.stock) * C.unitPrice(i), 0), s: S.totEur }]);
    const buys = [...(data.purchases || [])].sort((a, b) => String(b.d).localeCompare(String(a.d)));
    if (buys.length) {
      shV.rows.push([], [{ v: T("Compras registradas", "Recorded purchases", "Geregistreerde inkopen"), s: S.sec }]);
      shV.rows.push([T("Fecha", "Date", "Datum"), T("Ingrediente", "Ingredient", "Ingrediënt"), T("Cantidad", "Quantity", "Hoeveelheid"), T("Unidad", "Unit", "Eenheid"), T("Importe sin IVA", "Amount excl. VAT", "Bedrag excl. btw")].map(H));
      buys.forEach((p) => { const i = byId[p.ing]; shV.rows.push([p.d, u(i?.name), { v: C.num(p.qty), s: S.num }, unitN(i?.unit), { v: C.purchaseNet(p), s: S.eur }]); });
    }
  }

  sheets.push(shS, shR, shD, shE, shI, ...(shV ? [shV] : []), shA);

  /* ── Empaquetar ── */
  const files = [];
  let chartN = 0, drawN = 0;
  const ctOver = [];
  sheets.forEach((sh, i) => {
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(sh) });
    ctOver.push(`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    if (sh.charts?.length) {
      drawN++;
      files.push({ name: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawN}.xml"/></Relationships>` });
      files.push({ name: `xl/drawings/drawing${drawN}.xml`, data: drawingXml(sh.charts) });
      ctOver.push(`<Override PartName="/xl/drawings/drawing${drawN}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      const rels = sh.charts.map((ch, k) => {
        chartN++;
        files.push({ name: `xl/charts/chart${chartN}.xml`, data: ch.xml });
        ctOver.push(`<Override PartName="/xl/charts/chart${chartN}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        return `<Relationship Id="rId${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${chartN}.xml"/>`;
      }).join("");
      files.push({ name: `xl/drawings/_rels/drawing${drawN}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>` });
    }
  });
  const sheetName = (n) => n.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
  files.unshift(
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${ctOver.join("")}</Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { name: "docProps/core.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(name)} · Keuken</dc:title><dc:creator>Keuken</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>` },
    { name: "docProps/app.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Keuken</Application></Properties>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((sh, i) => `<sheet name="${x(sheetName(sh.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((sh, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: STYLES },
  );
  return zip(files);
}
