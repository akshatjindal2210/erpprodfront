/**
 * Visual Board / Calendar export — Excel colored like the UI;
 * PDF HTML close to the same layout; CSV same matrix as plain text.
 * Always exports the currently filtered frontend view.
 */

import {
  SHIFT_HOURS,
  shiftsForDate,
  resolveCardShiftStats,
  toDateKey,
  rangeLabel,
  sumMachineLoad,
} from "@/apps/production/modules/job-card-board/board";
import { buildProcessMachineRows } from "@/apps/production/modules/job-card-board/JobCardReportCalendar";
import { C, CARD } from "@/apps/production/lib/config/calendarColors.config";
import { formatDocDate } from "@/platform/utils/core/utilHelper";
import writeXlsxFile from "write-excel-file/browser";
import { buildExportFilename, TABLE_EXPORT_FORMATS } from "@/platform/utils/list/tableExport";

const FILTER_NONE = "__none__";

const STATUS_TONE = {
  Pending: { bg: "#FFFBEB", text: "#B45309", border: "#FDE68A" },
  Planning: { bg: "#F0F9FF", text: "#0369A1", border: "#BAE6FD" },
  Running: { bg: "#EEF2FF", text: "#4338CA", border: "#C7D2FE" },
  Hold: { bg: "#FFF1F2", text: "#BE123C", border: "#FECDD3" },
  Complete: { bg: "#ECFDF5", text: "#047857", border: "#A7F3D0" },
};

const HDR = { bg: "#0F172A", text: "#F8FAFC" };
const SOFT_HDR = { bg: "#EEF2FF", text: "#312E81" };
const TODAY_HDR = { bg: C.today, text: C.todayFg };
const SUN_HDR = { bg: C.week, text: C.weekFg };
/** Excel-friendly light empties + grid (matches calendar readability). */
const EMPTY_XLSX = { bg: "#FFFFFF", text: "#94A3B8" };
const TODAY_EMPTY_XLSX = { bg: "#ECFDF5", text: "#065F46" };
const SUN_EMPTY_XLSX = { bg: "#FFF1F2", text: "#9F1239" };
const PROC_XLSX = { bg: "#1E293B", text: "#F8FAFC" };
const MAC_XLSX = { bg: "#334155", text: "#F1F5F9" };
const GRID_BORDER = "#CBD5E1";
const PDF_MAX_DAYS = 7;
const XLSX_SHIFT_W = 18;
const XLSX_PROC_W = 20;
const XLSX_MAC_W = 16;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeCsv(value) {
  const s = value == null ? "" : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function fmtJc(no) {
  const s = String(no || "").trim();
  if (!s) return "—";
  return /^JC/i.test(s) ? s : `JC-${s}`;
}

/** Normalize JC no so "123" / "JC-123" / "JC123" match filters ↔ occupancy. */
function jcNorm(no) {
  return String(no || "")
    .trim()
    .replace(/^JC-?/i, "");
}

function fmtH(h) {
  const n = Math.round((Number(h) || 0) * 10) / 10;
  return `${n}h`;
}

function weekdayShort(ymd) {
  const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { weekday: "short" });
}

function isSundayYmd(ymd) {
  const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00`);
  return !Number.isNaN(d.getTime()) && d.getDay() === 0;
}

/** Excel date header — single line so year never wraps ("01/11/20" + "26"). */
function dayLabelExcel(ymd) {
  const raw = formatDocDate(ymd) || String(ymd || "").slice(0, 10);
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  const ddmm = m ? `${m[1]}/${m[2]}` : String(raw).slice(0, 5);
  const wd = weekdayShort(ymd);
  return wd ? `${ddmm} ${wd}` : ddmm;
}

function dayLabelPdf(ymd) {
  const raw = formatDocDate(ymd) || String(ymd || "").slice(0, 10);
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  const ddmm = m ? `${m[1]}/${m[2]}` : raw.slice(0, 5);
  const wd = weekdayShort(ymd);
  return wd ? `${wd} ${ddmm}` : ddmm;
}

function shiftLabel(sc) {
  const code = sc.code || "S";
  const h = Number(sc.hours) > 0 ? Number(sc.hours) : SHIFT_HOURS;
  return `${code} (${h.toFixed(1)}h)`;
}

function dayHeaderTone(ymd, today) {
  if (ymd === today) return TODAY_HDR;
  if (isSundayYmd(ymd)) return SUN_HDR;
  return HDR;
}

function emptyTone(ymd, today) {
  if (ymd === today) return TODAY_EMPTY_XLSX;
  if (isSundayYmd(ymd)) return SUN_EMPTY_XLSX;
  return EMPTY_XLSX;
}

/** PDF only — max 7 days (prefer window covering today). */
function limitDateKeysForPdf(dateKeys = [], maxDays = PDF_MAX_DAYS) {
  const keys = (dateKeys || []).map((d) => String(d).slice(0, 10)).filter(Boolean);
  if (keys.length <= maxDays) return keys;
  const today = toDateKey(new Date());
  const idx = keys.indexOf(today);
  if (idx >= 0) {
    const start = Math.max(0, Math.min(idx, keys.length - maxDays));
    return keys.slice(start, start + maxDays);
  }
  return keys.slice(0, maxDays);
}

function allowShiftId(shiftNo, shiftIds = []) {
  if (!shiftIds.length) return true;
  if (shiftIds.length === 1 && shiftIds[0] === FILTER_NONE) return false;
  return shiftIds.map(String).includes(String(shiftNo));
}

/** write-excel-file cell — type:String + textColor (v4). */
function xCell(value, tone = null, extra = {}) {
  const text = value == null ? "" : String(value);
  const font = tone?.text || null;
  return {
    type: String,
    value: text,
    alignVertical: "center",
    wrap: true,
    borderColor: GRID_BORDER,
    borderStyle: "thin",
    fontSize: 9,
    ...(tone?.bg ? { backgroundColor: tone.bg } : {}),
    ...(font ? { textColor: font } : {}),
    ...(extra.fontWeight || tone?.fontWeight ? { fontWeight: extra.fontWeight || tone.fontWeight } : {}),
    ...extra,
  };
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 100);
}

/** Direct xlsx download — keeps String cell styles (no Number coercion). */
async function downloadStyledXlsx({ rows, columns, filename, sheet = "Export", stickyColumnsCount = 0 }) {
  const blob = await writeXlsxFile(rows, {
    sheet,
    columns,
    ...(stickyColumnsCount ? { stickyColumnsCount } : {}),
    orientation: "landscape",
    fontSize: 9,
  }).toBlob();
  triggerBlobDownload(blob, filename);
}

function downloadCsvBlob(aoa, filename) {
  const lines = (aoa || []).map((row) =>
    (row || [])
      .map((cell) => {
        if (cell == null) return "";
        const v = typeof cell === "object" && "value" in cell ? cell.value : cell;
        return escapeCsv(v);
      })
      .join(",")
  );
  triggerBlobDownload(
    new Blob(["\uFEFF" + lines.join("\n")], { type: TABLE_EXPORT_FORMATS.csv.mime }),
    filename
  );
}

function printHtml(html, documentTitle) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.title = documentTitle;
  Object.assign(iframe.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
    opacity: "0",
    pointerEvents: "none",
  });
  document.body.appendChild(iframe);
  const frameWin = iframe.contentWindow;
  const doc = iframe.contentDocument || frameWin?.document;
  if (!doc || !frameWin) {
    iframe.remove();
    throw new Error("Could not open print preview.");
  }
  const previousTitle = document.title;
  const restoreTitle = () => {
    document.title = previousTitle;
  };
  doc.open();
  doc.write(html);
  doc.close();
  doc.title = documentTitle;
  frameWin.addEventListener("afterprint", restoreTitle, { once: true });
  window.setTimeout(() => {
    try {
      document.title = documentTitle;
      frameWin.focus();
      frameWin.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 500);
      window.setTimeout(restoreTitle, 2500);
    }
  }, 300);
}

function occSegs(occ) {
  if (!occ) return [];
  if (Array.isArray(occ.segments) && occ.segments.length) return occ.segments;
  return [occ];
}

/** Resolve occupancy with id or code key (BE may send either). */
function occLookup(occupiedMap, machineKey, macCode, date, shift) {
  if (!occupiedMap?.get) return null;
  const sh = Number(shift);
  const d = String(date).slice(0, 10);
  const keys = [`${machineKey}:${d}:${sh}`];
  if (macCode != null && String(macCode) !== String(machineKey)) {
    keys.push(`${macCode}:${d}:${sh}`);
  }
  for (const k of keys) {
    const hit = occupiedMap.get(k);
    if (hit) return hit;
  }
  return null;
}

function buildFirstPaintMap(occupiedMap) {
  const out = new Map();
  if (!occupiedMap?.forEach) return out;
  const seen = new Set();
  const entries = [];
  occupiedMap.forEach((occ, key) => {
    const parts = String(key).split(":");
    const mac = parts[0];
    const date = String(parts[1] || "").slice(0, 10);
    const shift = Number(parts[2]);
    if (!mac || !date || !Number.isFinite(shift)) return;
    entries.push({ mac, date, shift, occ });
  });
  entries.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.shift - b.shift));
  for (const e of entries) {
    for (const seg of occSegs(e.occ)) {
      const jc = jcNorm(seg?.pjobcardno);
      if (!jc) continue;
      const k = `${e.mac}:${jc}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.set(k, `${e.date}:${e.shift}`);
    }
  }
  return out;
}

function cardQtyLabel(card) {
  const line = Number(card.qty) || 0;
  const total = Number(card.qty_total ?? card.qty) || 0;
  if (card.qty_multi_mc && total > line) {
    return `${line.toLocaleString()} / ${total.toLocaleString()}`;
  }
  return line.toLocaleString();
}

function boardCardText(card, hoursPerShift = SHIFT_HOURS) {
  const item = String(card.prime_item_code || "").trim();
  const jc = String(card.job_card_no || "").trim() || "—";
  const { shifts, hours } = resolveCardShiftStats(card, hoursPerShift);
  const qty = cardQtyLabel(card);
  const shiftPart = shifts > 0 ? `${shifts} shift${shifts === 1 ? "" : "s"} (${fmtH(hours)})` : "";
  const lines = [item ? `${jc} (${item})` : jc, shiftPart ? `${qty} , ${shiftPart}` : qty];
  if (card.title) lines.push(String(card.title));
  const pl = formatDocDate(card.pl_dt || card.act_start || card.sys_start || card.date);
  const est = formatDocDate(card.est_dt || card.sys_end || card.estimate_date);
  if (pl || est) lines.push([pl, est].filter(Boolean).join(" → "));
  if (card.status) lines.push(String(card.status).toUpperCase());
  return lines.filter(Boolean).join("\n");
}

function buildBoardSheet({ columns = [], hoursPerShift = SHIFT_HOURS }) {
  const cols = (columns || []).filter((c) => (c.cards || []).length > 0);
  const useCols = cols.length ? cols : columns || [];
  const maxCards = Math.max(1, ...useCols.map((c) => (c.cards || []).length), 1);
  const header = [
    xCell("#", { ...HDR, fontWeight: "bold" }, { align: "center", fontWeight: "bold" }),
    ...useCols.map((col) =>
      xCell(
        `${col.code || col.title || "Machine"}${col.title && col.code && col.title !== col.code ? `\n${col.title}` : ""}`,
        { ...HDR, fontWeight: "bold" },
        { align: "center", fontWeight: "bold" }
      )
    ),
  ];
  const rows = [header];
  for (let i = 0; i < maxCards; i += 1) {
    const row = [xCell(String(i + 1), SOFT_HDR, { align: "center", fontWeight: "bold" })];
    for (const col of useCols) {
      const card = (col.cards || [])[i];
      if (!card) {
        row.push(xCell("", { bg: "#F8FAFC", text: "#94A3B8" }));
        continue;
      }
      const tone = STATUS_TONE[card.status] || { bg: "#F8FAFC", text: "#334155" };
      row.push(xCell(boardCardText(card, hoursPerShift), { ...tone, fontWeight: "bold" }, { align: "left", fontWeight: "bold" }));
    }
    rows.push(row);
  }
  return rows;
}

function boardPdfHtml({ columns = [], hoursPerShift = SHIFT_HOURS, title, rangeText }) {
  const cols = (columns || []).filter((c) => (c.cards || []).length > 0);
  const useCols = cols.length ? cols : columns || [];
  const cardsHtml = useCols
    .map((col) => {
      const cards = col.cards || [];
      const body = cards.length
        ? cards
            .map((card) => {
              const tone = STATUS_TONE[card.status] || { bg: "#F8FAFC", text: "#334155", border: "#E2E8F0" };
              const text = escapeHtml(boardCardText(card, hoursPerShift)).replace(/\n/g, "<br/>");
              return `<div class="card" style="background:${tone.bg};color:${tone.text};border-color:${tone.border || "#E2E8F0"}">${text}</div>`;
            })
            .join("")
        : `<div class="empty">—</div>`;
      return `<div class="col"><div class="col-h">${escapeHtml(col.code || col.title || "Machine")}<span>${escapeHtml(col.title && col.title !== col.code ? col.title : "")}</span></div>${body}</div>`;
    })
    .join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
<style>
  @page { size: landscape; margin: 8mm; }
  body { font-family: Arial, sans-serif; margin: 0; padding: 12px; color: #0f172a; background: #fff; }
  h1 { font-size: 14px; margin: 0 0 4px; }
  .meta { font-size: 10px; color: #64748b; margin: 0 0 10px; }
  .board { display: flex; gap: 8px; align-items: flex-start; flex-wrap: wrap; }
  .col { min-width: 160px; max-width: 200px; flex: 1; border: 1px solid #e2e8f0; background: #f8fafc; }
  .col-h { padding: 6px 8px; background: #0f172a; color: #f8fafc; font-size: 10px; font-weight: 800; }
  .col-h span { display: block; font-weight: 600; opacity: .85; font-size: 9px; }
  .card { margin: 6px; padding: 8px; border: 1px solid; font-size: 9px; font-weight: 700; line-height: 1.35; white-space: pre-wrap; }
  .empty { margin: 12px 6px; text-align: center; color: #94a3b8; font-size: 11px; }
</style></head><body>
  <h1>${escapeHtml(title)}</h1>
  <p class="meta">${escapeHtml(rangeText || "")} · Exported ${escapeHtml(new Date().toLocaleString())}</p>
  <div class="board">${cardsHtml || "<p>No filtered cards</p>"}</div>
</body></html>`;
}

/**
 * Shared calendar model from the same filtered inputs used on screen.
 * cards = already filter-applied list from Page (process/machine/search).
 */
function buildCalendarModel({
  dateKeys = [],
  cards = [],
  machines = [],
  processIds = [],
  machineIds = [],
  shiftIds = [],
  processOptions = [],
  occupiedMap = null,
  shifts = [],
  loadWise = false,
}) {
  const today = toDateKey(new Date());
  const shiftList = (Array.isArray(shifts) ? shifts : []).map((s) => ({
    ...s,
    id: s.id ?? s.shift_no ?? s.shift,
    hours: Number(s.hours) > 0 ? Number(s.hours) : SHIFT_HOURS,
  }));

  let groups = buildProcessMachineRows(cards, machines, { processIds, machineIds, processOptions });
  if (loadWise) {
    const hoursPerShift = (() => {
      if (!shiftList.length) return SHIFT_HOURS;
      const sum = shiftList.reduce((a, s) => a + (Number(s.hours) > 0 ? Number(s.hours) : SHIFT_HOURS), 0);
      return Math.round((sum / shiftList.length) * 10) / 10;
    })();
    const loadOf = (machineKey) =>
      sumMachineLoad(
        (cards || []).filter((c) => String(c.machine_id ?? "") === String(machineKey)),
        hoursPerShift
      );
    groups = groups.map((g) => ({
      ...g,
      machines: [...g.machines].sort((a, b) => {
        const ta = loadOf(a.machineKey);
        const tb = loadOf(b.machineKey);
        if (tb.hours !== ta.hours) return tb.hours - ta.hours;
        if (tb.jc !== ta.jc) return tb.jc - ta.jc;
        return String(a.code || a.name).localeCompare(String(b.code || b.name), undefined, { numeric: true });
      }),
    }));
  }

  const firstPaint = buildFirstPaintMap(occupiedMap);
  const cardByJc = new Map();
  const allowedJc = new Set();
  for (const c of cards || []) {
    const no = String(c.job_card_no || "").trim();
    const key = jcNorm(no);
    if (!key) continue;
    allowedJc.add(key);
    if (!cardByJc.has(key)) cardByJc.set(key, c);
  }

  const shiftCols = [];
  for (const ymd of dateKeys) {
    const dayShifts = shiftsForDate(shiftList, ymd).filter((s) => allowShiftId(s.id, shiftIds));
    if (!dayShifts.length) {
      if (!shiftIds.length) {
        shiftCols.push({ ymd, shift: null, code: "—", hours: SHIFT_HOURS, settingAllow: false });
      }
      continue;
    }
    for (const s of dayShifts) {
      shiftCols.push({
        ymd,
        shift: Number(s.id),
        code: s.code || s.short || `S${s.id}`,
        hours: Number(s.hours) > 0 ? Number(s.hours) : SHIFT_HOURS,
        settingAllow: !!s.setting_allow,
      });
    }
  }

  const rows = [];
  for (const g of groups) {
    for (const mac of g.machines || []) {
      const machineKey = String(mac.machineKey);
      const machineLabel = mac.code || mac.name || machineKey;
      const cells = [];
      for (const sc of shiftCols) {
        const isToday = sc.ymd === today;
        if (sc.shift == null) {
          cells.push({ kind: "empty", isToday, ymd: sc.ymd, text: "" });
          continue;
        }
        const segs = occSegs(occLookup(occupiedMap, machineKey, mac.code, sc.ymd, sc.shift));
        if (!segs.length) {
          cells.push({ kind: "empty", isToday, ymd: sc.ymd, text: "" });
          continue;
        }

        const jcMap = new Map();
        for (const seg of segs) {
          const jcRaw = String(seg?.pjobcardno || "").trim();
          const jc = jcNorm(jcRaw);
          if (!jc) continue;
          /** Only JCs from the filtered card list (process / machine / search). */
          if (!allowedJc.has(jc)) continue;
          const fh = Number(seg.fifoHours);
          const booked = Number(seg.hours) > 0 ? Number(seg.hours) : sc.hours;
          const h = fh > 0 ? fh : booked;
          const prev = jcMap.get(jc) || { hrs: 0, raw: jcRaw || jc };
          prev.hrs = Math.round((prev.hrs + h) * 100) / 100;
          jcMap.set(jc, prev);
        }
        const jcs = [...jcMap.entries()];

        if (!jcs.length) {
          /** Filtered out all JCs — still show manpower miss only if unfiltered segs had no JC. */
          const anyJc = segs.some((s) => String(s?.pjobcardno || "").trim());
          if (anyJc) {
            cells.push({ kind: "empty", isToday, ymd: sc.ymd, text: "" });
            continue;
          }
          const ops = [
            ...new Set(segs.map((s) => String(s.emp_name || "").trim()).filter(Boolean)),
          ].join(", ");
          const lines = [`${sc.code || "Shift"} Manpower`, "Miss"];
          if (ops) lines.push(ops);
          lines.push(fmtH(sc.hours));
          cells.push({
            kind: "run",
            isToday,
            ymd: sc.ymd,
            text: lines.join("\n"),
            chips: [{ text: lines.join("\n"), tone: "run" }],
            lineCount: lines.length,
          });
          continue;
        }

        const chips = [];
        let anyBlue = false;
        let lineCount = 0;
        for (const [jc, info] of jcs) {
          const card = cardByJc.get(jc);
          const item = String(card?.prime_item_code || "").trim();
          const paintJc = String(card?.job_card_no || info.raw || jc).trim();
          const paintKey = `${sc.ymd}:${sc.shift}`;
          const isStart =
            firstPaint.get(`${machineKey}:${jc}`) === paintKey ||
            (mac.code ? firstPaint.get(`${mac.code}:${jc}`) === paintKey : false);
          const isBlue = !!(sc.settingAllow && isStart);
          if (isBlue) anyBlue = true;
          /** Compact card lines — readable in Excel width. */
          const lines = [fmtJc(paintJc)];
          if (item) lines.push(`(${item.toUpperCase()})`);
          if (isBlue) lines.push("SETUP / START");
          lines.push(fmtH(info.hrs));
          lineCount += lines.length + 1;
          chips.push({ text: lines.join("\n"), tone: isBlue ? "setup" : "run" });
        }
        const jcHrs = jcs.reduce((a, [, info]) => a + (Number(info.hrs) || 0), 0);
        const free = Math.max(0, Math.round((sc.hours - jcHrs) * 100) / 100);
        if (free > 0.05) {
          chips.push({ text: `waste ${fmtH(free)}`, tone: "waste" });
          lineCount += 1;
        }

        cells.push({
          kind: anyBlue ? "setup" : "run",
          isToday,
          ymd: sc.ymd,
          text: chips.map((c) => c.text).join("\n"),
          chips,
          lineCount: Math.max(2, lineCount),
        });
      }
      rows.push({
        processName: g.processName || "—",
        machineLabel,
        cells,
      });
    }
  }

  return { today, shiftCols, rows };
}

function buildCalendarSheet(model) {
  const { today, shiftCols, rows: dataRows } = model;
  const colCount = 2 + shiftCols.length;

  const titleRow = [
    xCell("JOB CARD CALENDAR", { ...HDR, fontWeight: "bold" }, {
      fontWeight: "bold",
      fontSize: 12,
      align: "left",
      columnSpan: Math.min(6, colCount),
      height: 22,
      wrap: false,
    }),
  ];
  for (let i = 1; i < Math.min(6, colCount); i += 1) titleRow.push(null);
  for (let i = Math.min(6, colCount); i < colCount; i += 1) {
    titleRow.push(xCell("", HDR, { wrap: false }));
  }

  const dateHeader = [
    xCell("Process", { ...HDR, fontWeight: "bold" }, { fontWeight: "bold", wrap: false, fontSize: 10, height: 32 }),
    xCell("Machine", { ...HDR, fontWeight: "bold" }, { fontWeight: "bold", wrap: false, fontSize: 10 }),
  ];
  const shiftHeader = [
    xCell("", { ...HDR, fontWeight: "bold" }, { fontWeight: "bold", height: 20 }),
    xCell("", { ...HDR, fontWeight: "bold" }, { fontWeight: "bold" }),
  ];

  let di = 0;
  while (di < shiftCols.length) {
    const ymd = shiftCols[di].ymd;
    let span = 0;
    while (di + span < shiftCols.length && shiftCols[di + span].ymd === ymd) span += 1;
    const tone = dayHeaderTone(ymd, today);
    /** Merge date across that day's shifts — single-line label, no wrap. */
    dateHeader.push(
      xCell(dayLabelExcel(ymd), { ...tone, fontWeight: "bold" }, {
        align: "center",
        fontWeight: "bold",
        wrap: false,
        fontSize: 10,
        columnSpan: span,
        height: 24,
      })
    );
    for (let i = 1; i < span; i += 1) dateHeader.push(null);
    for (let i = 0; i < span; i += 1) {
      const sc = shiftCols[di + i];
      const shTone = ymd === today ? TODAY_HDR : isSundayYmd(ymd) ? SUN_HDR : SOFT_HDR;
      shiftHeader.push(
        xCell(shiftLabel(sc), { ...shTone, fontWeight: "bold" }, {
          align: "center",
          fontWeight: "bold",
          wrap: false,
          fontSize: 9,
        })
      );
    }
    di += span;
  }

  const rows = [titleRow, dateHeader, shiftHeader];
  for (const r of dataRows) {
    const maxLines = Math.max(2, ...r.cells.map((c) => Number(c.lineCount) || (c.text ? String(c.text).split("\n").length : 1)));
    const rowH = Math.min(72, Math.max(28, 14 + maxLines * 11));
    const row = [
      xCell(r.processName, { ...PROC_XLSX, fontWeight: "bold" }, {
        fontWeight: "bold",
        wrap: true,
        fontSize: 9,
        alignVertical: "center",
        height: rowH,
      }),
      xCell(r.machineLabel, { ...MAC_XLSX, fontWeight: "bold" }, {
        fontWeight: "bold",
        wrap: false,
        fontSize: 9,
        alignVertical: "center",
      }),
    ];
    for (const cell of r.cells) {
      if (cell.kind === "empty") {
        row.push(
          xCell("", emptyTone(cell.ymd || today, today), {
            align: "center",
            fontSize: 8,
          })
        );
        continue;
      }
      const tone =
        cell.kind === "setup" ? CARD.setup : cell.kind === "waste" ? CARD.waste : CARD.run;
      row.push(
        xCell(cell.text, { ...tone, fontWeight: "bold" }, {
          align: "center",
          fontWeight: "bold",
          fontSize: 9,
          alignVertical: "center",
        })
      );
    }
    rows.push(row);
  }

  if (rows.length <= 3) {
    rows.push([
      xCell("No filtered rows in this range", SOFT_HDR),
      xCell("", SOFT_HDR),
      ...shiftCols.map((sc) => xCell("", emptyTone(sc.ymd, today))),
    ]);
  }

  const columns = [
    { width: XLSX_PROC_W },
    { width: XLSX_MAC_W },
    ...shiftCols.map(() => ({ width: XLSX_SHIFT_W })),
  ];

  return { rows, columns };
}

function calendarPdfHtml(model, { title, rangeText }) {
  const { today, shiftCols, rows: dataRows } = model;

  let dateTh = `<th class="sticky">Process</th><th class="sticky2">Machine</th>`;
  let shiftTh = `<th class="sticky"></th><th class="sticky2"></th>`;
  let di = 0;
  while (di < shiftCols.length) {
    const ymd = shiftCols[di].ymd;
    let span = 0;
    while (di + span < shiftCols.length && shiftCols[di + span].ymd === ymd) span += 1;
    const isToday = ymd === today;
    dateTh += `<th colspan="${span}" class="${isToday ? "today" : "dark"}">${escapeHtml(dayLabelPdf(ymd))}</th>`;
    for (let i = 0; i < span; i += 1) {
      shiftTh += `<th class="${isToday ? "today" : "soft"}">${escapeHtml(shiftCols[di + i].code)}</th>`;
    }
    di += span;
  }

  const bodyRows = dataRows.map((r) => {
    let tds = `<td class="sticky proc">${escapeHtml(r.processName)}</td><td class="sticky2 mac">${escapeHtml(r.machineLabel)}</td>`;
    for (const cell of r.cells) {
      if (cell.kind === "empty") {
        tds += `<td class="cell ${cell.isToday ? "today-body" : "empty"}"></td>`;
        continue;
      }
      const chips = (cell.chips || [{ text: cell.text, tone: cell.kind }])
        .map((c) => `<div class="chip ${c.tone || "run"}">${escapeHtml(c.text).replace(/\n/g, "<br/>")}</div>`)
        .join("");
      tds += `<td class="cell ${cell.isToday ? "today-body" : ""}">${chips}</td>`;
    }
    return `<tr>${tds}</tr>`;
  });

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
<style>
  @page { size: landscape; margin: 6mm; }
  body { font-family: Arial, sans-serif; margin: 0; padding: 10px; background: #0a0a0a; color: #e5e5e5; }
  h1 { font-size: 13px; margin: 0 0 2px; color: #f8fafc; }
  .meta { font-size: 9px; color: #a3a3a3; margin: 0 0 8px; }
  table { border-collapse: collapse; width: max-content; min-width: 100%; font-size: 8px; }
  th, td { border: 1px solid #525252; padding: 3px 4px; vertical-align: middle; }
  th.dark { background: #0f172a; color: #f8fafc; }
  th.soft { background: #1f1f1f; color: #e5e5e5; }
  th.today { background: ${C.today}; color: ${C.todayFg}; }
  td.sticky, th.sticky { position: sticky; left: 0; z-index: 2; background: #171717; min-width: 90px; }
  td.sticky2, th.sticky2 { position: sticky; left: 90px; z-index: 2; background: #1f1f1f; min-width: 70px; }
  td.proc { font-weight: 800; }
  td.mac { font-weight: 700; }
  td.empty { background: ${C.bg2}; }
  td.today-body { background: ${C.todayBody}; }
  td.cell { min-width: 72px; max-width: 96px; background: ${C.bg}; }
  .chip { border-radius: 4px; padding: 3px 4px; margin: 1px 0; font-weight: 800; text-align: center; line-height: 1.25; }
  .chip.run { background: ${CARD.run.bg}; color: ${CARD.run.text}; border: 1px solid ${CARD.run.border}; }
  .chip.setup { background: ${CARD.setup.bg}; color: ${CARD.setup.text}; border: 1px solid ${CARD.setup.border}; }
  .chip.waste { background: ${CARD.waste.bg}; color: ${CARD.waste.text}; border: 1px solid ${CARD.waste.border}; font-size: 7px; }
  .legend { margin-top: 8px; font-size: 9px; color: #a3a3a3; }
  .sw { display: inline-block; width: 10px; height: 10px; margin: 0 4px 0 10px; vertical-align: middle; border-radius: 2px; }
</style></head><body>
  <h1>${escapeHtml(title)}</h1>
  <p class="meta">${escapeHtml(rangeText || "")} · Exported ${escapeHtml(new Date().toLocaleString())}</p>
  <table>
    <thead><tr>${dateTh}</tr><tr>${shiftTh}</tr></thead>
    <tbody>${bodyRows.join("") || `<tr><td colspan="${2 + Math.max(1, shiftCols.length)}">No filtered data</td></tr>`}</tbody>
  </table>
  <p class="legend">
    <span class="sw" style="background:${CARD.setup.bg}"></span>Setup / start
    <span class="sw" style="background:${CARD.run.bg}"></span>Manpower
    <span class="sw" style="background:${CARD.waste.bg}"></span>Waste
    <span class="sw" style="background:${C.today}"></span>Today
  </p>
</body></html>`;
}

/**
 * @param {'csv'|'xlsx'|'pdf'|'excel'} format
 * @param {object} ctx filtered view snapshot from Page.js
 */
export async function exportJobCardBoardView(format, ctx = {}) {
  const normalized = format === "excel" ? "xlsx" : format;
  const fmt = TABLE_EXPORT_FORMATS[normalized];
  if (!fmt) throw new Error(`Unsupported export format: ${format}`);

  const isBoard = ctx.view !== "calendar";
  const moduleName = isBoard ? "Job Card Board" : "Job Card Calendar";
  const filename = buildExportFilename(moduleName, fmt.extension);
  const documentTitle = filename.replace(/\.[^.]+$/, "");
  const rangeText = isBoard
    ? "Filtered board cards"
    : `Range: ${rangeLabel(ctx.anchor, ctx.range)} · filtered view`;

  if (isBoard) {
    const boardCols = ctx.columns || [];
    if (!boardCols.some((c) => (c.cards || []).length)) {
      throw new Error("No filtered cards to export.");
    }
    const aoa = buildBoardSheet({
      columns: boardCols,
      hoursPerShift: ctx.hoursPerShift || SHIFT_HOURS,
    });
    if (normalized === "csv") {
      downloadCsvBlob(aoa, filename);
      return { filename, format: normalized };
    }
    if (normalized === "xlsx") {
      const colCount = Math.max(1, aoa[0]?.length || 1);
      await downloadStyledXlsx({
        rows: aoa,
        columns: [{ width: 4 }, ...Array.from({ length: colCount - 1 }, () => ({ width: 22 }))],
        filename,
        sheet: "Board",
        stickyColumnsCount: 1,
      });
      return { filename, format: normalized };
    }
    printHtml(
      boardPdfHtml({
        columns: boardCols,
        hoursPerShift: ctx.hoursPerShift || SHIFT_HOURS,
        title: moduleName,
        rangeText,
      }),
      documentTitle
    );
    return { filename, format: normalized };
  }

  const allDateKeys = ctx.dateKeys || [];
  /** PDF = max 7 days; Excel/CSV keep full filtered range. */
  const dateKeys =
    normalized === "pdf" ? limitDateKeysForPdf(allDateKeys, PDF_MAX_DAYS) : allDateKeys;

  const model = buildCalendarModel({
    dateKeys,
    /** Filtered cards from Page (process / machine / search). */
    cards: ctx.cards || [],
    machines: ctx.machines || [],
    processIds: ctx.processIds || [],
    machineIds: ctx.machineIds || [],
    shiftIds: ctx.shiftIds || [],
    processOptions: ctx.processOptions || [],
    occupiedMap: ctx.occupiedMap || null,
    shifts: ctx.shifts || [],
    loadWise: !!ctx.loadWise,
  });

  if (!model.shiftCols.length) {
    throw new Error("No shifts in range for current filters.");
  }

  const pdfRangeNote =
    normalized === "pdf" && allDateKeys.length > PDF_MAX_DAYS
      ? `PDF · ${dateKeys[0] ? dayLabelPdf(dateKeys[0]) : ""} → ${dateKeys[dateKeys.length - 1] ? dayLabelPdf(dateKeys[dateKeys.length - 1]) : ""} (max ${PDF_MAX_DAYS} days)`
      : rangeText;

  const sheet = buildCalendarSheet(model);
  if (normalized === "csv") {
    downloadCsvBlob(sheet.rows, filename);
    return { filename, format: normalized };
  }
  if (normalized === "xlsx") {
    await downloadStyledXlsx({
      rows: sheet.rows,
      columns: sheet.columns,
      filename,
      sheet: "Calendar",
      stickyColumnsCount: 2,
    });
    return { filename, format: normalized };
  }
  printHtml(calendarPdfHtml(model, { title: moduleName, rangeText: pdfRangeNote }), documentTitle);
  return { filename, format: normalized };
}
