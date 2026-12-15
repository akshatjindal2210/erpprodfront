"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import dayjs from "dayjs";
import { AlertCircle, Info, Loader2, MessageSquareQuote, X } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import SmartSelectInput from "@/ui/common/forms/SmartSelectInput";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import Snackbar from "@/ui/primitives/Snackbar";
import { FormLabel, ERR_INPUT, OK_INPUT } from "@/ui/common/Constants";
import DateTimePicker, { addDaysYmd, isOvernightHm, toHm, toTimeSql } from "@/ui/common/date/DateTimePicker";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { useInputSettings } from "@/platform/hooks/input/useInputSettings";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { playScanSuccessBeep, prepareQrScanSession } from "@/platform/utils/global/scanFeedback";
import { SCAN_SNACK_MSG, useScanSnackbarActions } from "@/platform/utils/global";
import { selectUser } from "@/platform/store/slices/authSlice";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY } from "@/apps/production/lib/helpers/masterListUi";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { entryService } from "@/apps/production/lib/services/entry";
import { jobCardService } from "@/apps/production/lib/services/jobCard";
import { parseBinScanForApi } from "@/apps/production/lib/helpers/binHelper";
import { isProductionSuperAdmin } from "@/apps/production/lib/utils/superAdmin";
import { PRODUCTION_APP_CONFIG_KEYS } from "@/apps/production/lib/config/app.config";
import { appConfigService } from "@/apps/settings/lib/services/appConfigService";
import { PROCESS_STAGE, stageMeta } from "@/apps/engineering/modules/process-master/processStages";
import { binModeForStage, binModeLabel, binScanFieldLabel, resolveMachineFromScan } from "./phoneEntryHelpers";
import { applySplitQtyToBins, assertBinFreeForJc, assertEntryBinQtys, assertStartBinHasQty, assertTrayEligibleForPe, binPairsFieldToRows, binQtyDisplayRows,
  buildProdEntryBinFlow, entryBinQtyMismatch, formatEntryBinFields, groupBinQtyDisplayRows, parseIdQtyPairs, sumBinOkQty } from "./entryBinLedger";
import EntryBinPickPanel from "./EntryBinPickPanel";
import EntryCoilPickPanel from "./EntryCoilPickPanel";

const PHONE_SCANNER_ID = "prod-entry-phone-scanner";
const INITIAL_SNACK = { open: false, variant: "info", title: "", message: "", duration: 4000 };

/** Same employee row shape as planning ShiftOpDrawer. */
const mapEmpOp = (r) => ({
  emp_code: String(r?.emp_code || r?.id || "").trim(),
  emp_name: String(r?.emp_name || "").trim(),
  deptname: String(r?.deptname || "").trim() || null,
});

/** Plan shift-op `{ segments: [{ e, n }] }` (or legacy `operators`) → picker rows. Machine-level — not JC-specific. */
const shiftOpsToList = (data) => {
  const segs = Array.isArray(data?.segments)
    ? data.segments
    : Array.isArray(data?.operators)
      ? data.operators
      : data && (data.e || data.emp_code)
        ? [data]
        : [];
  const ops = [];
  const seen = new Set();
  for (const s of segs) {
    const codes = String(s?.e || s?.emp_code || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const names = String(s?.n || s?.emp_name || "")
      .split(",")
      .map((x) => x.trim());
    if (!codes.length) continue;
    codes.forEach((code, i) => {
      if (seen.has(code)) return;
      seen.add(code);
      ops.push({ emp_code: code, emp_name: names[i] || names[0] || code, deptname: null });
    });
  }
  return ops;
};

/**
 * Operator list highlight — match employee dept ↔ running process dept.
 *
 * Example:
 *   process.deptname = "Press Shop"
 *   emp A deptname   = "Press Shop"  → sky highlight
 *   emp B deptname   = "Assembly"    → no highlight
 *   QC picker: only QC / Quality Assurance / QUALITY INCOMING.
 */
const normDept = (v) => String(v || "").trim().toLowerCase();
const QC_INSPECTOR_DEPTS = ["QC", "Quality Assurance", "QUALITY INCOMING"];
const opOptionClassName = (item, processDept) =>
  processDept && normDept(item?.deptname) === normDept(processDept) ? "!bg-sky-100 !text-sky-900 font-semibold" : "";
const qcOptionClassName = (item) => QC_INSPECTOR_DEPTS.some((d) => normDept(d) === normDept(item?.deptname)) ? "!bg-violet-50" : "";

/**
 * JC plan stage chain (prod_plan rows ordered by stage_no).
 *
 * Example plan for JC-100:
 *   stage 1 → proccode 10 (Blanking)  mac 101
 *   stage 2 → proccode 20 (Forming)   mac 202
 *   stage 3 → proccode 30 (Welding)   mac 303
 *
 * Existing prod_entry #55:
 *   run_proc  = 10, next_proc = 20
 *
 * User types Production No = 55 on NEW entry →
 *   NEW.run_proc  = OLD.next_proc = 20          (continue from where old left)
 *   plan line     = stage of 20 (=2), mac = 202
 *   NEW.next_proc = stage 3 proccode = 30
 *   qty / QC reset; date stays the form's current date
 */
/**
 * Next from Eng+plan route (plan → connecting → finish/end).
 * Fallback: plan stage_no order only.
 * at_end = last step (UI label "End").
 */
const resolveNextFromPlan = (plan, { runProc, runStage, maccode, route } = {}) => {
  const run = num(runProc);
  const wantStage = num(runStage);
  const mac = num(maccode);
  const chain = Array.isArray(route) ? route : [];

  const rows = [...(Array.isArray(plan) ? plan : [])].sort(
    (a, b) =>
      (Number(a.stage_no) || 0) - (Number(b.stage_no) || 0) ||
      (Number(a.proccode) || 0) - (Number(b.proccode) || 0) ||
      (Number(a.maccode) || 0) - (Number(b.maccode) || 0)
  );
  // A process may repeat in another stage (even on the same machine): among matching lines
  // prefer Running, then not Complete, then the first.
  const pick = (match) => {
    const hits = rows.filter(match);
    const st = (r) => String(r.status || "").trim().toLowerCase();
    const best = hits.find((r) => st(r) === "running") || hits.find((r) => st(r) !== "complete") || hits[0];
    return best ? rows.indexOf(best) : -1;
  };
  let idx = -1;
  if (wantStage > 0 && run > 0) {
    idx = pick((r) => num(r.stage_no) === wantStage && Number(r.proccode) === run && (!(mac > 0) || Number(r.maccode) === mac));
    if (idx < 0) idx = pick((r) => num(r.stage_no) === wantStage && Number(r.proccode) === run);
  }
  if (idx < 0 && mac > 0 && run > 0) idx = pick((r) => Number(r.maccode) === mac && Number(r.proccode) === run);
  if (idx < 0 && mac > 0) idx = pick((r) => Number(r.maccode) === mac);
  if (idx < 0 && run > 0) idx = pick((r) => Number(r.proccode) === run);
  const line = idx >= 0 ? rows[idx] : null;
  const run_proc = num(line?.proccode) || run || null;
  const run_stage = num(line?.stage_no) || wantStage || null;

  if (chain.length && run_proc > 0) {
    let cIdx = run_stage > 0 ? chain.findIndex((r) => Number(r.proccode) === run_proc && num(r.stage_no) === run_stage) : -1;
    if (cIdx < 0) cIdx = chain.findIndex((r) => Number(r.proccode) === run_proc);
    if (cIdx >= 0) {
      const stepStage = num(chain[cIdx].stage_no) || run_stage;
      if (cIdx >= chain.length - 1) {
        return { line, run_proc, run_stage: stepStage, next_proc: null, next_stage: null, next_name: null, at_end: true, mac: num(line?.maccode) || mac || null };
      }
      const next = chain[cIdx + 1];
      return {
        line,
        run_proc,
        run_stage: stepStage,
        next_proc: num(next.proccode),
        next_stage: num(next.stage_no),
        next_name: next.procname || null,
        at_end: false,
        mac: num(line?.maccode) || mac || null,
      };
    }
  }

  if (idx < 0) return { line: null, run_proc, run_stage, next_proc: null, next_stage: null, next_name: null, at_end: false, mac: mac || null };

  // Next = first line of a later stage (it may be the same process again).
  const curStage = Number(line.stage_no);
  let nextRow = null;
  if (Number.isFinite(curStage) && curStage > 0) nextRow = rows.find((r) => Number(r.stage_no) > curStage) || null;
  if (!nextRow) {
    for (let i = idx + 1; i < rows.length; i++) {
      if (Number(rows[i].proccode) !== run_proc) {
        nextRow = rows[i];
        break;
      }
    }
  }
  const next_proc = num(nextRow?.proccode);
  return {
    line,
    run_proc,
    run_stage,
    next_proc: next_proc || null,
    next_stage: next_proc > 0 ? num(nextRow?.stage_no) : null,
    next_name: null,
    at_end: !(next_proc > 0),
    mac: num(line.maccode) || mac || null,
  };
};

/**
 * Bin stage check — only when the run process repeats on the route; else none (process only, as before).
 * prev_stage = route step before run_stage (input bins come from there).
 */
const binStageCheck = (route, runProc, runStage) => {
  const steps = Array.isArray(route) ? route : [];
  const none = { run_stage: null, prev_stage: null };
  if (steps.filter((r) => num(r.proccode) === num(runProc)).length < 2) return none;
  const idx = steps.findIndex((r) => num(r.stage_no) === num(runStage));
  if (idx < 0) return none;
  return { run_stage: num(runStage), prev_stage: idx > 0 ? num(steps[idx - 1].stage_no) : null };
};

const planLineForRunProc = (plan, { prevRunProc, prevRunStage, runProc, runStage, route } = {}) => {
  const rows = Array.isArray(plan) ? plan : [];
  const run = num(runProc);
  const wantStage = num(runStage);
  const prevStage = num(prevRunStage) || num(rows.find((r) => Number(r.proccode) === num(prevRunProc))?.stage_no);
  // Prefer the stage the previous entry pointed to; else next stage after the previous one; else any row with that process.
  const line =
    (wantStage > 0 ? rows.find((r) => num(r.stage_no) === wantStage && Number(r.proccode) === run) : null) ||
    (prevStage > 0
      ? rows.find((r) => Number(r.stage_no) === prevStage + 1 && Number(r.proccode) === run) ||
        rows.find((r) => Number(r.stage_no) === prevStage + 1)
      : null) ||
    rows.find((r) => Number(r.proccode) === run) ||
    null;
  const resolved = resolveNextFromPlan(rows, {
    runProc: num(line?.proccode) || run,
    runStage: num(line?.stage_no) || wantStage,
    maccode: num(line?.maccode),
    route,
  });
  return {
    line,
    run_stage: resolved.run_stage,
    next_proc: resolved.next_proc,
    at_end: resolved.at_end,
    mac: resolved.mac || num(line?.maccode),
  };
};

const MODULE = "production_entry";
/** prod_entry.dept: 0 = Production, 1 = Job Work */
const DEPTS = [
  { id: 0, label: "Production" },
  { id: 1, label: "Job Work" },
];
const deptCode = (v) => {
  const s = String(v ?? "").trim();
  if (s === "0" || s === "1") return Number(s);
  const low = s.toLowerCase();
  if (low === "production") return 0;
  if (low === "job work" || low === "jobwork") return 1;
  const n = Number(v);
  return n === 1 ? 1 : 0;
};
/** UI off for now — backend still gets Production (0). Flip on when more depts / prod-no flow ship. */
const SHOW_DEPT_FIELD = false;
const SHOW_PROD_NO_FIELD = false;
const DEFAULT_DEPT = 0; // Production
const FIELD_ORDER = ["dept", "docdt", "shift", "start_dt", "end_dt", "jc", "itemdcode", "machine", "operator", "prd_qty", "rej_qty"];
const INP =
  "min-h-9 h-9 sm:h-[38px] w-full text-sm sm:text-[11px] rounded-lg border-slate-200 text-slate-900 placeholder:text-slate-500 font-medium";
const DIS_INP = `${OK_INPUT} ${INP} !bg-slate-100 !text-slate-600 border-slate-200 shadow-none focus:!ring-0 cursor-not-allowed disabled:opacity-100`;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const today = () => dayjs().format("YYYY-MM-DD");
const clockHm = () => dayjs().format("HH:mm");
const dateBounds = (days) => {
  const max = today();
  const d = Number(days);
  return { min: d > 0 ? dayjs().subtract(d - 1, "day").format("YYYY-MM-DD") : "", max };
};

/** Now inside shift start–end (overnight: after start or before end). */
const inShiftWindowHm = (nowHm, start, end) => {
  const n = toHm(nowHm);
  const a = toHm(start);
  const b = toHm(end);
  if (!n || !a || !b) return false;
  if (a <= b) return n >= a && n <= b;
  return n >= a || n <= b;
};

/**
 * PE Date for current clock.
 * Overnight shift still in morning end window → previous calendar day (same as manpower).
 */
const peDocdtForNow = (shift) => {
  const todayStr = today();
  const now = clockHm();
  const overnight = !!shift?.overnight || isOvernightHm(shift?.start_time, shift?.end_time);
  if (overnight && toHm(now) && toHm(shift?.end_time) && toHm(now) <= toHm(shift.end_time)) {
    return addDaysYmd(todayStr, -1);
  }
  return todayStr;
};

/** Prefer the shift window that contains now; else first master row. */
const pickShiftForNow = (list) => {
  const now = clockHm();
  const hit = (Array.isArray(list) ? list : []).find((s) => inShiftWindowHm(now, s.start_time, s.end_time));
  const shift = hit || list?.[0] || null;
  if (!shift) return { shift: null, docdt: today() };
  return { shift, docdt: peDocdtForNow(shift) };
};
/** End date may only be start day or start + 1 day. */
const clampEndYmd = (startYmd, endYmd) => {
  const start = String(startYmd || "").slice(0, 10);
  if (!start) return String(endYmd || "").slice(0, 10);
  const end = String(endYmd || "").slice(0, 10);
  if (!end || end < start) return start;
  const max = addDaysYmd(start, 1);
  return end > max ? max : end;
};
const toLocalMin = (ymd, hm) => (ymd ? `${String(ymd).slice(0, 10)}T${(toHm(hm) || "00:00").slice(0, 5)}` : undefined);
const mapItem = (it) => {
  const itemdcode = num(it.itemdcode);
  const item_code = String(it.item_code || "").trim();
  const item_desc = String(it.item_desc || "").trim();
  const gw = Number(it.gweight ?? it.item_weight);
  return {
    itemdcode,
    item_code,
    item_desc,
    gweight: Number.isFinite(gw) && gw > 0 ? gw : null,
    label: item_code ? `${item_code}${item_desc ? ` - ${item_desc}` : ""}` : String(itemdcode || ""),
  };
};
/** Item master gweight × qty → kg (info only). */
const qtyKg = (gweight, qty) => {
  const q = Number(qty);
  const w = Number(gweight);
  if (!(q > 0) || !(w > 0) || !Number.isFinite(q) || !Number.isFinite(w)) return null;
  return Math.round(w * q * 1000) / 1000;
};
const KgHint = ({ gweight, qty }) => {
  const kg = qtyKg(gweight, qty);
  if (kg == null) return null;
  return <p className="text-[10px] font-semibold tabular-nums text-indigo-500/80 leading-tight mt-0.5">{kg} kg</p>;
};
/** View-only Input / Output bin list (create layout mirror). */
const ViewBinSection = ({ title, rows, gweight }) => {
  if (!rows?.length) return null;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-100 bg-slate-50 px-2 py-1">
        <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{title}</p>
      </div>
      <div className="divide-y divide-slate-100">
        {rows.map((row) => {
          const kg = qtyKg(gweight, row.qty);
          return (
            <div key={`vbin-${title}-${row.n}-${row.label}`} className="flex items-center gap-1.5 px-2 py-1.5">
              <span className="w-3.5 shrink-0 text-[9px] font-bold tabular-nums text-slate-400">{row.n}</span>
              <p className="min-w-0 flex-1 truncate font-mono text-[11px] font-bold uppercase text-indigo-600">
                {row.label}
                {row.qty != null && Number(row.qty) > 0 ? (
                  <span className="ml-1 font-sans text-[9px] font-semibold normal-case text-slate-400">
                    {row.qty}
                    {kg != null ? ` · ${kg}kg` : ""}
                  </span>
                ) : null}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
const macLabel = (m, fallback) =>
  String(m?.macname || "").trim() || String(m?.macno || "").trim() || String(fallback ?? m?.maccode ?? "");

const EMPTY = {
  dept: 0,
  docdt: "",
  start_dt: "",
  end_dt: "",
  shift: null,
  jc: "",
  itemdcode: null,
  item_label: "",
  gweight: null,
  machine: null,
  run_proc: null,
  next_proc: null,
  /** JC plan / route stage of the run process (a process may repeat in another stage). Next stage = from the route. */
  run_stage: null,
  operator_id: "",
  operator: "",
  qc_person_id: "",
  qc_person: "",
  start_time: "",
  end_time: "",
  cavity: "",
  cycle: "",
  maci40: "", // machine master tag (display)
  i4qty: "", // Industry 4.0 qty (API)
  target_qty: "",
  prd_qty: "",
  lose_qty: "",
  rej_qty: "",
  ok_qty: "",
  coil_no_uid: "",
  remark: "",
};

function qtyOrZero(v) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Qty formulas (machine cavity/cycle + selected shift hours).
 *
 * Inputs (from machine master / shift master):
 *   cavity (cav) = pcs per shot          e.g. 4
 *   cycle  (cyc) = seconds per shot      e.g. 30
 *   hours  (hrs) = shift.hours           e.g. 8
 *
 * TARGET (max pcs in the shift):
 *   shots  = floor( (hrs × 3600) / cyc )     // how many cycles fit in the shift
 *   target = shots × cav
 *
 *   Example: 8h, cycle 30s, cavity 4
 *     shots  = floor(28800 / 30) = 960
 *     target = 960 × 4 = 3840
 *
 *   If cav/cyc/hrs missing → keep existing target_qty (or 0).
 *
 * Derived (after user enters produce / reject):
 *   produce  = clamp(prd_qty, 0 … target)
 *   reject   = clamp(rej_qty, 0 … produce)
 *   lose     = target − produce          // shortfall vs target (DB: lose_qty)
 *   ok       = produce − reject
 *
 * BREAKDOWN (reverse of target — lost time for lose pcs):
 *   breakdown_sec = (lose / cavity) × cycle
 *
 *   Example: lose 30, cavity 150, cycle 60
 *     breakdown = (30 / 150) × 60 = 12 sec
 *
 * Cavity/cycle come from machine when machine is picked; hours from shifts[].hours for form.shift.
 */
/**
 * maxProduce = MID/END input-bin stock (process only what previous stage put in).
 * Lose vs input stock when capped; Target still shows machine capacity.
 */
function applyQty(f, shiftHours, maxProduce = null) {
  const cav = Number(String(f.cavity ?? "").replace(/,/g, ""));
  const cyc = Number(f.cycle);
  const hrs = Number(shiftHours);
  const target = cav > 0 && cyc > 0 && hrs > 0 ? Math.floor((hrs * 3600) / cyc) * cav : Number(f.target_qty) || 0;
  const rawPrd = qtyOrZero(f.prd_qty);
  const rawRej = qtyOrZero(f.rej_qty);
  const fromInput = maxProduce != null && maxProduce > 0;
  const cap = fromInput ? maxProduce : target || Infinity;
  const produce = Math.min(Math.max(0, rawPrd ?? 0), cap);
  const reject = Math.min(Math.max(0, rawRej ?? 0), produce);
  const prdBlank = f.prd_qty === "";
  const rejBlank = f.rej_qty === "";
  const loseBase = fromInput ? maxProduce : target || 0;
  return {
    ...f,
    target_qty: target || "",
    prd_qty: prdBlank ? "" : produce,
    lose_qty: prdBlank ? "" : Math.max(0, loseBase - produce),
    rej_qty: rejBlank ? "" : reject,
    ok_qty: prdBlank && rejBlank ? "" : Math.max(0, produce - reject),
  };
}

/** Reverse target: lost seconds for shortfall pcs. (lose / cavity) × cycle */
function breakdownSec(f) {
  const cav = Number(String(f?.cavity ?? "").replace(/,/g, ""));
  const cyc = Number(f?.cycle);
  const lose = Number(f?.lose_qty) || 0;
  if (!(cav > 0) || !(cyc > 0) || !(lose > 0)) return 0;
  return (lose / cav) * cyc;
}

function fmtBreakdown(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return "0 sec";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${m}m ${r}s`;
  if (m > 0) return `${m}m ${r}s`;
  return `${r} sec`;
}

/** TIMESTAMP / TIME → { ymd, hm } (local wall clock; ISO Z converted). */
function splitDt(v, fallbackYmd = "") {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const y = v.getFullYear();
    const mo = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    const hh = String(v.getHours()).padStart(2, "0");
    const mm = String(v.getMinutes()).padStart(2, "0");
    return { ymd: `${y}-${mo}-${d}`, hm: `${hh}:${mm}` };
  }
  const raw = String(v || "").trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return splitDt(d, fallbackYmd);
  }
  const s = raw.replace("T", " ");
  const m = s.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
  if (m) return { ymd: m[1], hm: m[2] };
  return { ymd: String(fallbackYmd).slice(0, 10), hm: toHm(s) };
}

function qtyField(v) {
  return v != null && v !== "" ? v : "";
}

/** Hydrate selected coils from get/list row (API `coils` or JSON `coildocnos`). */
function coilsFromEntry(row) {
  if (!row) return [];
  let raw = Array.isArray(row.coils) ? row.coils : null;
  if (!raw && typeof row.coildocnos === "string" && row.coildocnos.trim().startsWith("[")) {
    try {
      const p = JSON.parse(row.coildocnos.trim());
      raw = Array.isArray(p) ? p : [];
    } catch {
      raw = [];
    }
  }
  if (!raw?.length && typeof row.coildocnos === "string" && row.coildocnos.trim()) {
    raw = row.coildocnos.split(",").map((u) => ({ coil_no_uid: u.trim() }));
  }
  return (raw || [])
    .map((c) => {
      const uid = String(typeof c === "string" ? c : c?.coil_no_uid || "").trim();
      if (!uid) return null;
      const qty = c?.qty != null && c?.qty !== "" ? Number(c.qty) : null;
      const consumed = c?.consume === true;
      return {
        coil_no_uid: uid,
        qty,
        available_qty: qty,
        lot: c?.lot != null && c?.lot !== "" ? Number(c.lot) : null,
        // Keep consume flag for save; UI shows unchecked when locked.
        consume: consumed,
        consumeLocked: consumed,
        status: consumed ? "consumed" : "pending",
        heat_no: c?.heat_no ? String(c.heat_no).trim() : null,
        label: uid,
      };
    })
    .filter(Boolean);
}

function coilUidListFromEntry(row) {
  return coilsFromEntry(row).map((c) => c.coil_no_uid);
}

function toForm(row) {
  const docdt = row ? String(row.docdt || "").slice(0, 10) : today();
  const start = splitDt(row?.starttime ?? row?.shift_start ?? row?.start_time, row?.start_dt || docdt);
  const end = splitDt(row?.endtime ?? row?.shift_end ?? row?.end_time, row?.end_dt || start.ymd || docdt);
  const start_dt = start.ymd || docdt || today();
  let end_dt = end.ymd || start_dt;
  if (end_dt === start_dt && isOvernightHm(start.hm, end.hm)) end_dt = addDaysYmd(start_dt, 1);

  if (!row) {
    return { ...EMPTY, docdt, start_dt, end_dt, start_time: start.hm, end_time: end.hm };
  }

  return {
    ...EMPTY,
    dept: deptCode(row.dept),
    shift: Number(row.shift) >= 1 ? Number(row.shift) : null,
    jc: row.pjobcardno || row.jc || "",
    itemdcode: num(row.itemdcode),
    item_label: row.item_label || "",
    gweight: (() => {
      const w = Number(row.gweight ?? row.item_weight);
      return Number.isFinite(w) && w > 0 ? w : null;
    })(),
    machine: num(row.machine),
    run_proc: num(row.run_proc ?? row.rproc),
    next_proc: num(row.next_proc ?? row.nproc),
    run_stage: num(row.run_stage ?? row.rstage),
    operator_id: row.operator_id || row.opid || "",
    operator: row.operator || row.opname || "",
    qc_person_id: row.qc_person_id || row.qcid || "",
    qc_person: row.qc_person || row.qcname || "",
    cavity: row.cavity ?? "",
    cycle: row.cycle ?? "",
    maci40: "",
    i4qty: qtyField(row.i4qty ?? row.industry40),
    target_qty: row.target_qty ?? row.tqty ?? "",
    prd_qty: qtyField(row.prd_qty ?? row.pqty),
    lose_qty: qtyField(row.lose_qty ?? row.lqty),
    rej_qty: qtyField(row.rej_qty ?? row.rqty),
    ok_qty: qtyField(row.ok_qty ?? row.oqty),
    coil_no_uid: row.coil_no_uid || row.coil || "",
    remark: row.remark || "",
    docdt,
    start_dt,
    end_dt,
    start_time: start.hm,
    end_time: end.hm,
  };
}

const toTsSql = (day, hm) => {
  const time = toTimeSql(hm);
  return day && time ? `${String(day).slice(0, 10)} ${time}` : null;
};

const shiftOptionLabel = (s) => {
  const code = s?.code || `S${s?.id || "?"}`;
  const a = toHm(s?.start_time);
  const b = toHm(s?.end_time);
  if (!a || !b) return code;
  const tag = s?.overnight ? " +1" : s?.kind === "night" ? " night" : "";
  return `${code} · ${a}–${b}${tag}`;
};

/** Date + start/end clocks from Shift Master for a given plan date (day_start drives kind on API). */
const timesFromShift = (s, docdt) => {
  const startDt = String(docdt || today()).slice(0, 10);
  const isOn = !!s?.overnight || isOvernightHm(s?.start_time, s?.end_time);
  return {
    start_time: toHm(s?.start_time) || "",
    end_time: toHm(s?.end_time) || "",
    start_dt: startDt,
    end_dt: clampEndYmd(startDt, isOn ? addDaysYmd(startDt, 1) : startDt),
    overnight: isOn,
  };
};

function mapJc(r) {
  const pjobcardno = String(r.pjobcardno || "").trim();
  const item_code = String(r.item_code || r.prime_item_code || "").trim();
  const item_desc = String(r.item_desc || r.prime_item_desc || "").trim();
  const items = (Array.isArray(r.items) ? r.items : []).map(mapItem).filter((x) => x.itemdcode);
  if (!items.length && num(r.itemdcode)) {
    items.push(mapItem({ itemdcode: r.itemdcode, item_code, item_desc, gweight: r.gweight }));
  }
  const gw = Number(r.gweight ?? items[0]?.gweight);
  return {
    pjobcardno,
    itemdcode: num(r.itemdcode),
    item_code,
    item_desc,
    gweight: Number.isFinite(gw) && gw > 0 ? gw : null,
    items,
    label: item_code ? `${pjobcardno} (${item_code})` : pjobcardno,
    item_label: [item_code, item_desc].filter(Boolean).join(" - "),
  };
}

function FieldErr({ msg }) {
  return msg ? (
    <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1">
      <AlertCircle size={10} />
      {msg}
    </p>
  ) : null;
}

export default function EntryModal({ open, mode = "add", editData, phoneMode = false, onClose, onSuccess }) {
  const isView = mode === "view";
  const isEdit = mode === "edit";
  const isExisting = isEdit || isView;
  const sopAction = isView ? "view" : isEdit ? "edit" : "add";
  const helper = useMemo(() => helperPerms(MODULE, sopAction), [sopAction]);
  const canAccess = useCanAccess();
  const isSa = isProductionSuperAdmin(useSelector(selectUser));
  /** Add/View use view-days. Edit uses can_edit_days. */
  const dateRange = useMemo(() => {
    const days = isEdit ? canAccess(MODULE, "edit").days : canAccess(MODULE, "view").days;
    return dateBounds(days);
  }, [canAccess, isEdit]);
  const canPickAnyOperator = isSa;
  /** Phone add: hide dept / production no; scan machine; reveal rest after machine. */
  const isPhone = Boolean(phoneMode) && !isView;

  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [shifts, setShifts] = useState([]);
  /** Company day start from shifts API (Admin Console). */
  const [dayStart, setDayStart] = useState("");
  const [jcMachines, setJcMachines] = useState([]);
  const [jcItems, setJcItems] = useState([]);
  /** Machine-scoped JC options: [{ pjobcardno, is_last_completed }]. */
  const [machineJcList, setMachineJcList] = useState([]);
  /** JC nos marked last-completed (green) from API — create mode only. */
  const completedJcRef = useRef(new Set());
  const [manpowerOps, setManpowerOps] = useState([]);
  const [overnight, setOvernight] = useState(false);
  const [runProcDept, setRunProcDept] = useState("");
  const [runProcLabel, setRunProcLabel] = useState("");
  const [nextProcLabel, setNextProcLabel] = useState("");
  /** Last step on Eng route (Connecting/Finish End) → show "End". */
  const [nextIsEnd, setNextIsEnd] = useState(false);
  const [qcEmpCode, setQcEmpCode] = useState(null);
  const [prodNo, setProdNo] = useState("");
  const [loadingProdNo, setLoadingProdNo] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [scanningMachine, setScanningMachine] = useState(false);
  const [loadingI4Qty, setLoadingI4Qty] = useState(false);
  const [i4FromApi, setI4FromApi] = useState(false);
  const [lockI4Qty, setLockI4Qty] = useState(false);
  const [machineLabel, setMachineLabel] = useState("");
  const [procStage, setProcStage] = useState(PROCESS_STAGE.MID);
  /** Input = start_bin · Output = end_bin (multi allowed). */
  const [inputBins, setInputBins] = useState([]);
  const [outputBins, setOutputBins] = useState([]);
  /** Assign setup bins for this JC+machine — pick instead of scan when already linked. */
  const [linkedStarts, setLinkedStarts] = useState([]);
  const [linkedEnds, setLinkedEnds] = useState([]);
  const [linkedPairs, setLinkedPairs] = useState([]);
  const [selectedCoils, setSelectedCoils] = useState([]);
  /** View mode: bin ledger lines for this entry (code + qty). */
  const [viewBinLines, setViewBinLines] = useState([]);
  /** Phone scan target: machine | start_bin | end_bin */
  const [phoneScanTarget, setPhoneScanTarget] = useState("machine");
  const [snackbar, setSnackbar] = useState(INITIAL_SNACK);
  const jcCacheRef = useRef(null);
  const jcPlanRef = useRef([]);
  const jcRouteRef = useRef([]);
  const sopAckRef = useRef(null);
  const formRef = useRef(null);
  const latestFormRef = useRef(form);
  latestFormRef.current = form;
  const lastProdNoRef = useRef("");
  const machineScanRef = useRef(async () => {});
  const coilScanRef = useRef(null);
  const qrDecodeTargetRef = useRef("bin");
  const toastRef = useRef({});
  const scanBusyRef = useRef(false);
  const inputBinsRef = useRef([]);
  const outputBinsRef = useRef([]);

  const closeSnackbar = useCallback(() => setSnackbar((s) => ({ ...s, open: false })), []);
  const { showScanToast, showScanSuccess } = useScanSnackbarActions(setSnackbar, toastRef);
  const inputSettings = useInputSettings({ enabled: open });
  /** Create + edit: live bins. View: read-only bin block. */
  const needsBinFlow = !isView;
  const hasMachine = Number(form.machine) > 0;
  const hasJc = Boolean(String(form.jc || "").trim());
  const showAfterMachine = hasMachine; // cavity / cycle only after machine
  /** Laptop (+ edit/view): JC always visible. Phone: JC after machine scan. */
  const showJcField = isExisting || !isPhone || hasMachine;
  const showAfterJc = hasJc;
  const binMode = binModeForStage(procStage);
  const showCoilPick = procStage === PROCESS_STAGE.START && hasJc;
  const binsReady =
    !needsBinFlow ||
    (binMode === "assign" && outputBins.length > 0) ||
    (binMode === "relieve" && inputBins.length > 0) ||
    (binMode === "transfer" && inputBins.length > 0 && outputBins.length > 0);
  /** START = out only · MID = both · END = in only (hide unused). */
  const inputEnabled = binMode === "relieve" || binMode === "transfer";
  const outputEnabled = binMode === "assign" || binMode === "transfer";
  /** START: qty after JC/machine. MID/END: qty + Output only after Input bin selected. */
  const inputBinSelected = !inputEnabled || inputBins.length > 0;
  const showQtyRow = isView || (showAfterJc && hasMachine && inputBinSelected);
  const entryOkQty = Math.max(0, (qtyOrZero(form.prd_qty) ?? 0) - (qtyOrZero(form.rej_qty) ?? 0));
  const entryOkQtyRef = useRef(entryOkQty);
  entryOkQtyRef.current = entryOkQty;
  const prdLocked = !isView && lockI4Qty && i4FromApi && Number(form.i4qty) > 0;
  /** MID/END: stage-1 stock on Input bin(s) — Total Production / OK cannot exceed this. */
  const inputStockQty =
    (binMode === "transfer" || binMode === "relieve") && inputBins.length
      ? inputBins.reduce((s, b) => s + (Number(b.qty) || 0), 0)
      : null;
  // Banner: for MID (transfer) prefer the side that does not match OK so "must match" is clear.
  const binOkSum = (() => {
    if (binMode === "assign") return sumBinOkQty(outputBins);
    if (binMode === "relieve") return sumBinOkQty(inputBins);
    const inSum = sumBinOkQty(inputBins);
    const outSum = sumBinOkQty(outputBins);
    if (inSum !== entryOkQty) return inSum;
    if (outSum !== entryOkQty) return outSum;
    return inSum;
  })();
  const binOkMismatch =
    needsBinFlow && binsReady && entryBinQtyMismatch(binMode, inputBins, outputBins, entryOkQty);
  const showBinQtyInputs = binsReady && entryOkQty > 0;
  const viewBinGroups = useMemo(() => {
    if (!isView) return { inputs: [], outputs: [], other: [] };
    let rows = binQtyDisplayRows(editData?.bin, viewBinLines);
    if (!rows.length) {
      rows = [
        ...binPairsFieldToRows(editData?.inbin, "in"),
        ...binPairsFieldToRows(editData?.outbin, "out"),
      ];
    }
    return groupBinQtyDisplayRows(rows);
  }, [isView, editData?.bin, editData?.inbin, editData?.outbin, viewBinLines]);
  const hasViewBins =
    viewBinGroups.inputs.length > 0 || viewBinGroups.outputs.length > 0 || viewBinGroups.other.length > 0;
  /** Input (if needed) before Target; Output just after Target — full rows, hide unused. */
  const canShowBinSection = needsBinFlow && hasMachine && hasJc;
  /** Laptop always types bin code; phone follows device scan settings. */

  useEffect(() => {
    inputBinsRef.current = inputBins;
  }, [inputBins]);
  useEffect(() => {
    outputBinsRef.current = outputBins;
  }, [outputBins]);

  /**
   * Keep bin OK in sync with produce − reject (create + edit).
   * 1 bin → always full OK (Input changes when Total Production / Reject / OK changes).
   * 2+ bins → if sum already matches OK keep; else scale to new OK (edit) or equal-split (create).
   */
  useEffect(() => {
    if (!needsBinFlow) return;
    const prd = qtyOrZero(form.prd_qty);
    if (prd == null) return;
    const rej = qtyOrZero(form.rej_qty) ?? 0;
    const ok = Math.max(0, prd - rej);
    if (!(ok > 0)) return;

    const scaleToOk = (prev) => {
      const sum = sumBinOkQty(prev);
      if (!(sum > 0)) return applySplitQtyToBins(prev, ok);
      const next = prev.map((b, i) => {
        if (i === prev.length - 1) return b;
        const share = Math.floor(((Number(b.ok_qty) || 0) * ok) / sum);
        return { ...b, ok_qty: Math.max(0, share) };
      });
      const used = next.slice(0, -1).reduce((s, b) => s + Math.max(0, Math.floor(Number(b.ok_qty) || 0)), 0);
      const last = next[next.length - 1];
      next[next.length - 1] = { ...last, ok_qty: Math.max(0, ok - used) };
      return next;
    };

    const keepOrSplit = (prev) => {
      if (!prev.length) return prev;
      // 1 bin → always OK qty (edit Input updates when qty fields change).
      if (prev.length === 1) {
        const only = prev[0];
        if (Number(only.ok_qty) === ok) return prev;
        return [{ ...only, ok_qty: ok }];
      }
      if (sumBinOkQty(prev) === ok && prev.every((b) => Number(b.ok_qty) > 0)) return prev;
      // Edit: keep ratio when OK changes. Create: equal split.
      return isEdit ? scaleToOk(prev) : applySplitQtyToBins(prev, ok);
    };

    if (binMode === "assign" || binMode === "transfer") {
      setOutputBins((prev) => {
        const next = keepOrSplit(prev);
        outputBinsRef.current = next;
        return next;
      });
    }
    if (binMode === "relieve" || binMode === "transfer") {
      setInputBins((prev) => {
        const next = keepOrSplit(prev);
        inputBinsRef.current = next;
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsBinFlow, isEdit, binMode, form.prd_qty, form.rej_qty, inputBins.length, outputBins.length]);

  const selectedOperatorIds = useMemo(
    () =>
      String(form.operator_id || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [form.operator_id]
  );

  /** Shift master `hours` for selected shift — used in applyQty target formula. */
  const shiftHours = useMemo(() => {
    const h = Number(shifts.find((x) => Number(x.id) === Number(form.shift))?.hours);
    return h > 0 ? h : 0;
  }, [shifts, form.shift]);

  const breakdownSecVal = useMemo(() => breakdownSec(form), [form.cavity, form.cycle, form.lose_qty]);
  const breakdownLabel = useMemo(() => fmtBreakdown(breakdownSecVal), [breakdownSecVal]);
  const breakdownTip = useMemo(() => {
    const cav = Number(String(form.cavity ?? "").replace(/,/g, ""));
    const cyc = Number(form.cycle);
    const lose = Number(form.lose_qty) || 0;
    const hasLive = cav > 0 && cyc > 0;
    const liveLine = hasLive
      ? `(${lose} ÷ ${cav}) × ${cyc} = ${fmtBreakdown(breakdownSecVal)}`
      : "Enter cavity & cycle to see live values.";
    return { cav, cyc, lose, hasLive, liveLine };
  }, [form.cavity, form.cycle, form.lose_qty, breakdownSecVal]);

  const cls = (err) => `${err ? ERR_INPUT : OK_INPUT} ${INP}`;
  const clearErr = (key) => errors[key] && setErrors((e) => ({ ...e, [key]: "" }));

  useEffect(() => {
    if (!open) return;
    let next = toForm(isExisting ? editData : null);
    if (dateRange.max && (!next.docdt || next.docdt > dateRange.max)) next.docdt = dateRange.max;
    if (dateRange.min && next.docdt && next.docdt < dateRange.min) next.docdt = dateRange.min;
    if (!next.start_dt) next.start_dt = next.docdt || today();
    next.end_dt = clampEndYmd(next.start_dt, next.end_dt || next.start_dt);
    // Department field hidden — always Production until SHOW_DEPT_FIELD is turned on.
    if (!SHOW_DEPT_FIELD) next = { ...next, dept: DEFAULT_DEPT };
    setForm(next);
    setErrors({});
    setLoadingI4Qty(false);
    setI4FromApi(false);
    setLockI4Qty(false);
    setJcMachines([]);
    setJcItems([]);
    setMachineJcList([]);
    setManpowerOps([]);
    setOvernight(false);
    setRunProcDept("");
    setQcEmpCode(null);
    setProdNo("");
    setLoadingProdNo(false);
    setCameraOn(false);
    setMachineLabel(
      isExisting && (editData?.machine_name || editData?.machine)
        ? String(editData.machine_name || editData.machine)
        : ""
    );
    setProcStage(PROCESS_STAGE.MID);
    setInputBins([]);
    setOutputBins([]);
    setSelectedCoils(isExisting ? coilsFromEntry(editData) : []);
    setLinkedStarts([]);
    setLinkedEnds([]);
    setLinkedPairs([]);
    setViewBinLines([]);
    setPhoneScanTarget("machine");
    lastProdNoRef.current = "";
    jcCacheRef.current = null;
    completedJcRef.current = new Set();
    jcPlanRef.current = [];
    jcRouteRef.current = [];
    setNextIsEnd(false);
    setNextProcLabel("");
    setRunProcLabel("");
    let alive = true;
    if (!isExisting) {
      appConfigService
        .list("production")
        .then((res) => {
          if (!alive) return;
          const rows = Array.isArray(res?.data) ? res.data : [];
          const hit = rows.find((r) => String(r?.config_key ?? "") === PRODUCTION_APP_CONFIG_KEYS.PE_LOCK_I4_QTY);
          setLockI4Qty(String(hit?.config_value ?? "").toLowerCase() === "true");
        })
        .catch(() => alive && setLockI4Qty(false));
    }
    entryService
      .getShifts()
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        const ds = String(res?.day_start || "").slice(0, 5);
        setDayStart(ds);
        setShifts(list);
        if (!isExisting) {
          // Current clock window → Date + Start/End from Shift Master (kind uses day_start on API).
          const { shift: s, docdt: rawDocdt } = pickShiftForNow(list);
          let docdt = String(rawDocdt || today()).slice(0, 10);
          if (dateRange.max && (!docdt || docdt > dateRange.max)) docdt = dateRange.max;
          if (dateRange.min && docdt && docdt < dateRange.min) docdt = dateRange.min;
          if (!s) {
            setOvernight(false);
            setForm((f) => ({ ...f, shift: null, docdt: docdt || today() }));
            return;
          }
          const times = timesFromShift(s, docdt);
          setOvernight(times.overnight);
          setForm((f) => ({
            ...f,
            docdt: times.start_dt,
            shift: Number(s.id) >= 1 ? Number(s.id) : null,
            start_time: times.start_time,
            end_time: times.end_time,
            start_dt: times.start_dt,
            end_dt: times.end_dt,
          }));
        } else if (editData?.shift != null) {
          const es = list.find((x) => Number(x.id) === Number(editData.shift));
          setOvernight(!!es?.overnight || isOvernightHm(es?.start_time, es?.end_time));
        }
      })
      .catch(() => {
        if (!alive) return;
        setShifts([]);
        setDayStart("");
      });
    return () => {
      alive = false;
    };
  }, [open, isExisting, editData?.docno, dateRange.min, dateRange.max, isPhone]);

  // Recompute target / clamp. MID/END: process from input-bin stock only.
  useEffect(() => {
    if (!open || isView) return;
    const maxIn = inputStockQty != null && inputStockQty > 0 ? inputStockQty : null;
    setForm((f) => {
      const n = applyQty(f, isEdit ? 0 : shiftHours, maxIn);
      return ["target_qty", "prd_qty", "lose_qty", "rej_qty", "ok_qty"].every((k) => String(f[k]) === String(n[k])) ? f : n;
    });
  }, [open, isView, isEdit, form.cavity, form.cycle, form.prd_qty, form.rej_qty, shiftHours, inputStockQty]);

  // MID/END: after Input bin select → Total Production = bin stock (process that qty).
  useEffect(() => {
    if (!open || isView || isEdit) return;
    if (!(binMode === "transfer" || binMode === "relieve")) return;
    if (!(inputStockQty > 0)) return;
    setForm((f) => {
      if (Number(f.prd_qty) === inputStockQty) return f;
      return applyQty({ ...f, prd_qty: inputStockQty }, shiftHours, inputStockQty);
    });
  }, [open, isView, isEdit, binMode, inputStockQty, shiftHours]);

  /**
   * Add only: fetch I4 qty → fill Total Production.
   * No API qty → user types Total Production. I4 field is info-only.
   */
  useEffect(() => {
    if (!open || isExisting || isView) return;
    const mac = String(form.maci40 || "").trim();
    const start = toTsSql(form.start_dt, form.start_time);
    const end = toTsSql(form.end_dt, form.end_time);
    if (!mac || !start || !end) {
      setLoadingI4Qty(false);
      setI4FromApi(false);
      if (!mac) setForm((f) => (f.i4qty === "" || f.i4qty == null ? f : { ...f, i4qty: "" }));
      return;
    }
    let alive = true;
    setLoadingI4Qty(true);
    entryService
      .getI4Qty({ mac, start, end })
      .then((res) => {
        if (!alive) return;
        const fromApi = Boolean(res?.data?.from_api);
        const n = Number(res?.data?.i4qty);
        if (fromApi && Number.isFinite(n) && n > 0) {
          setI4FromApi(true);
          setForm((f) => {
            const maxIn =
              (binMode === "transfer" || binMode === "relieve") && (inputBinsRef.current || []).length
                ? (inputBinsRef.current || []).reduce((s, b) => s + (Number(b.qty) || 0), 0)
                : null;
            return applyQty({ ...f, i4qty: n, prd_qty: n }, shiftHours, maxIn > 0 ? maxIn : null);
          });
        } else {
          setI4FromApi(false);
          setForm((f) => (f.i4qty === "" || f.i4qty == null ? f : { ...f, i4qty: "" }));
        }
      })
      .catch(() => {
        if (!alive) return;
        setI4FromApi(false);
        setForm((f) => (f.i4qty === "" || f.i4qty == null ? f : { ...f, i4qty: "" }));
      })
      .finally(() => {
        if (alive) setLoadingI4Qty(false);
      });
    return () => {
      alive = false;
    };
  }, [
    open,
    isExisting,
    isView,
    form.maci40,
    form.start_dt,
    form.start_time,
    form.end_dt,
    form.end_time,
    shiftHours,
  ]);

  useEffect(() => {
    if (!open || !isExisting || !editData?.jc) return;
    let alive = true;
    loadJc().then((rows) => {
      if (alive) setJcItems(rows.find((r) => r.pjobcardno === String(editData.jc))?.items || []);
    });
    return () => {
      alive = false;
    };
  }, [open, isExisting, editData?.jc]);

  useEffect(() => {
    if (!open || !isView || !(Number(editData?.docno) > 0)) {
      setViewBinLines([]);
      return;
    }
    let alive = true;
    entryService
      .getBins(editData.docno)
      .then((res) => {
        if (!alive) return;
        setViewBinLines(Array.isArray(res?.data) ? res.data : []);
      })
      .catch(() => {
        if (alive) setViewBinLines([]);
      });
    return () => {
      alive = false;
    };
  }, [open, isView, editData?.docno]);

  /**
   * Edit: load Input/Output ok_qty from prod_entry.inbin/outbin (source of truth).
   * live = tray stock for display; qty = live (+ ok credit on input) for MID/END validation only.
   */
  useEffect(() => {
    if (!open || !isEdit || !(Number(editData?.docno) > 0)) return;
    let alive = true;
    (async () => {
      try {
        const jc = String(editData?.jc || editData?.pjobcardno || "").trim();
        // Prefer produce − reject (same as OK qty UI); fall back to saved oqty.
        const formPrd = Math.max(0, Math.floor(Number(editData?.prd_qty ?? editData?.pqty) || 0));
        const formRej = Math.max(0, Math.floor(Number(editData?.rej_qty ?? editData?.rqty) || 0));
        const formOk = Math.max(
          0,
          formPrd > 0 ? formPrd - Math.min(formRej, formPrd) : Math.floor(Number(editData?.ok_qty ?? editData?.oqty) || 0)
        );

        // Prefer saved entry fields — not equal-split guesswork.
        let inPairs = parseIdQtyPairs(editData?.inbin);
        let outPairs = parseIdQtyPairs(editData?.outbin);

        if (!inPairs.length && !outPairs.length) {
          const res = await entryService.getBins(editData.docno);
          if (!alive) return;
          const lines = Array.isArray(res?.data) ? res.data : [];
          const inMap = new Map();
          const outMap = new Map();
          const addPair = (map, id, q, code) => {
            if (!(id > 0) || !(q > 0)) return;
            const prev = map.get(id) || { id, ok_qty: 0, code: "" };
            map.set(id, {
              id,
              ok_qty: prev.ok_qty + q,
              code: String(code || prev.code || "").trim(),
            });
          };
          for (const line of lines) {
            const side = String(line.type || "").toLowerCase();
            const q = Math.max(0, Math.floor(Number(line.qty) || 0));
            if (side === "in" || side === "relieve") {
              addPair(inMap, Number(line.inbin || line.start_bin || line.id) || 0, q, line.label || line.start_code);
            } else if (side === "out" || side === "assign") {
              addPair(outMap, Number(line.outbin || line.end_bin || line.id) || 0, q, line.label || line.end_code);
            } else if (side === "transfer") {
              addPair(inMap, Number(line.inbin || line.start_bin) || 0, q, line.start_code || line.label);
              addPair(outMap, Number(line.outbin || line.end_bin) || 0, q, line.end_code || line.label);
            }
          }
          inPairs = [...inMap.values()];
          outPairs = [...outMap.values()];
        }

        const hydrate = async (pair, { credit = false } = {}) => {
          const id = Number(pair.id) || 0;
          const ok_qty = Math.max(0, Math.floor(Number(pair.ok_qty) || 0));
          let code = String(pair.code || "").trim();
          let live = 0;
          let pjobcardno = jc || null;
          // Always scan with a STRING (id or code). Passing a number spreads to {} and fails → "#406".
          const scanKey = id > 0 ? String(id) : code;
          if (scanKey) {
            try {
              const scanned = await entryService.scanBin(scanKey);
              const b = scanned?.data || scanned || {};
              live = Math.max(0, Number(b.qty) || 0);
              if (b.code) code = String(b.code).trim();
              if (b.pjobcardno) pjobcardno = String(b.pjobcardno).trim();
            } catch {
              /* keep */
            }
          }
          if (!code) code = id ? `#${id}` : "";
          return {
            id,
            code,
            ok_qty,
            live,
            // Validation stock: input can use this entry's ok again (stock already moved out).
            qty: credit ? live + ok_qty : live,
            pjobcardno,
          };
        };

        const ins = [];
        for (const p of inPairs) ins.push(await hydrate(p, { credit: true }));
        const outs = [];
        for (const p of outPairs) outs.push(await hydrate(p, { credit: false }));
        if (!alive) return;

        // 1 bin on a side → that side must equal OK (create/edit).
        if (formOk > 0 && ins.length === 1) {
          ins[0] = { ...ins[0], ok_qty: formOk, qty: (ins[0].live || 0) + formOk };
        }
        if (formOk > 0 && outs.length === 1) {
          outs[0] = { ...outs[0], ok_qty: formOk };
        }

        if (ins.length) {
          inputBinsRef.current = ins;
          setInputBins(ins);
        }
        if (outs.length) {
          outputBinsRef.current = outs;
          setOutputBins(outs);
        }

        const mac = Number(editData?.machine) || null;
        if (jc && mac > 0) {
          try {
            const link = await entryService.getLinkedBins({
              jc,
              machine: mac,
              stage: Number(procStage) || null,
            });
            if (!alive) return;
            const data = link?.data || {};
            setLinkedStarts(Array.isArray(data.starts) ? data.starts : []);
            setLinkedEnds(Array.isArray(data.ends) ? data.ends : []);
            setLinkedPairs(Array.isArray(data.pairs) ? data.pairs : []);
          } catch {
            /* keep */
          }
        }
      } catch {
        /* keep empty — user can re-pick */
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isEdit, editData?.docno]);

  useEffect(() => {
    if (!open || !isExisting) return;
    const mac = num(editData?.machine);
    const docdt = String(editData?.docdt || "").slice(0, 10);
    const shift = Number(editData?.shift) || 1;
    const jc = String(editData?.jc || editData?.pjobcardno || "").trim();
    let alive = true;
    (async () => {
      // Same as Add: process stage drives bin UI (START/MID/END), not default MID.
      let run = num(editData?.run_proc);
      let next = num(editData?.next_proc);
      let runStage = num(editData?.run_stage ?? editData?.rstage);
      let atEnd = false;
      if (jc) {
        try {
          const loaded = await loadPlan(jc, {
            run_proc: run || undefined,
            run_stage: runStage || undefined,
            maccode: mac || undefined,
            itemdcode: num(editData?.itemdcode) || undefined,
          });
          if (!alive) return;
          const resolved = resolveNextFromPlan(loaded.plan || [], {
            runProc: run,
            runStage,
            maccode: mac,
            route: loaded.route || jcRouteRef.current,
          });
          if (!(run > 0) && resolved.run_proc) run = resolved.run_proc;
          if (!(runStage > 0)) runStage = num(loaded.run_stage) || resolved.run_stage || null;
          // Prefer Eng route next (Connecting / Finish End) when missing on row
          if (loaded.next_proc > 0 || loaded.at_end) {
            next = loaded.next_proc || null;
            atEnd = !!loaded.at_end;
            if (loaded.next_name) setNextProcLabel(loaded.next_name);
          } else if (!(next > 0) && resolved.next_proc) {
            next = resolved.next_proc;
            atEnd = !!resolved.at_end;
          } else if (!(next > 0) && resolved.at_end) {
            atEnd = true;
          }
        } catch {
          /* keep stored */
        }
      }
      if (run > 0) {
        await loadProcessDept(run);
        await loadProcStage(run);
      }
      if (!alive) return;
      setNextIsEnd(atEnd && !(next > 0));
      if (atEnd && !(next > 0)) setNextProcLabel("End");
      if (run > 0 || next > 0 || atEnd) {
        setForm((f) => ({
          ...f,
          ...(run > 0 ? { run_proc: run, run_stage: runStage || null } : {}),
          next_proc: next > 0 ? next : null,
        }));
      }

      const qcId = String(editData?.qc_person_id || "").trim();
      if (qcId) {
        if (alive) setQcEmpCode(qcId);
      } else {
        const qcName = String(editData?.qc_person || "").trim().split(",")[0]?.trim() || "";
        if (qcName) {
          try {
            const res = await entryService.getEmployees({ search: qcName, limit: 20 });
            if (!alive) return;
            const list = Array.isArray(res?.data) ? res.data : [];
            const hit = list.find(
              (r) =>
                String(r.emp_name || "").trim() === qcName ||
                String(r.emp_code || "").trim() === qcName
            );
            if (hit?.emp_code) setQcEmpCode(String(hit.emp_code));
          } catch {
            /* keep */
          }
        }
      }
      if (!(mac > 0) || !docdt) return;
      await loadManpowerOps(mac, docdt, shift, { notifyEmpty: false });
      if (!alive) return;
      try {
        const m = (await machineMasterService.getViewById(mac, helper))?.data || {};
        if (!alive) return;
        setForm((f) => ({
          ...f,
          maci40: String(m.industry_4_0 || "").trim(),
          cavity: f.cavity !== "" && f.cavity != null ? f.cavity : m.cavity != null && m.cavity !== "" ? String(m.cavity) : "",
          cycle: f.cycle !== "" && f.cycle != null ? f.cycle : num(m.maccycletime) || "",
        }));
      } catch {
        /* keep */
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isExisting, editData?.docno]);

  const set = (key, val) => {
    if (isView) return;
    const maxIn = inputStockQty != null && inputStockQty > 0 ? inputStockQty : null;
    setForm((f) => {
      const next = { ...f, [key]: val };
      return ["prd_qty", "rej_qty", "cavity", "cycle", "target_qty"].includes(key)
        ? applyQty(next, shiftHours, maxIn)
        : next;
    });
    clearErr(key);
  };

  /** Create: running (+ last completed if permitted). Edit/view: full register. */
  const loadJc = async () => {
    const mac = Number(form.machine) > 0 ? Number(form.machine) : null;
    const cacheKey = isExisting ? "all" : `m:${mac || "all"}`;
    if (jcCacheRef.current?.key === cacheKey) return jcCacheRef.current.rows;
    const res = await jobCardService.getRegister({ ...helper, approved: true, simple: true });
    let rows = (Array.isArray(res?.data) ? res.data : []).map(mapJc).filter((r) => r.pjobcardno);
    if (!isExisting) {
      try {
        const run = await entryService.getRunningJcs(mac ? { maccode: mac } : {});
        const apiRows = Array.isArray(run?.data) ? run.data : [];
        const allow = new Set();
        const completed = new Set();
        for (const r of apiRows) {
          const no = String(r?.pjobcardno || "").trim();
          if (!no) continue;
          allow.add(no);
          if (r?.is_last_completed || String(r?.status || "").toLowerCase() === "complete") {
            completed.add(no);
          }
        }
        completedJcRef.current = completed;
        const apiByJc = new Map(
          apiRows
            .map((r) => [String(r?.pjobcardno || "").trim(), r])
            .filter(([no]) => no)
        );
        rows = rows
          .filter((r) => allow.has(String(r.pjobcardno)))
          .map((r) => {
            const done = completed.has(String(r.pjobcardno));
            return done
              ? { ...r, is_last_completed: true, status: "complete" }
              : { ...r, is_last_completed: false, status: "running" };
          });
        // Completed JC missing from register — still show (prime item from API).
        for (const no of completed) {
          if (rows.some((r) => String(r.pjobcardno) === no)) continue;
          const api = apiByJc.get(no) || {};
          rows.push({
            ...mapJc({
              pjobcardno: no,
              itemdcode: api.itemdcode,
              item_code: api.item_code,
              item_desc: api.item_desc,
              gweight: api.gweight,
            }),
            is_last_completed: true,
            status: "complete",
          });
        }
      } catch {
        rows = [];
        completedJcRef.current = new Set();
      }
    }
    jcCacheRef.current = { key: cacheKey, rows };
    return rows;
  };

  const loadPlan = async (jc, extra = {}) => {
    try {
      const res = await entryService.getJcPlan({
        jc,
        itemdcode: extra.itemdcode ?? form.itemdcode ?? undefined,
        run_proc: extra.run_proc ?? undefined,
        run_stage: extra.run_stage ?? undefined,
        maccode: extra.maccode ?? undefined,
      });
      const plan = Array.isArray(res?.data) ? res.data : [];
      jcPlanRef.current = plan;
      jcRouteRef.current = Array.isArray(res?.route) ? res.route : [];
      setJcMachines([...new Set(plan.map((r) => Number(r.maccode)).filter((n) => n > 0))]);
      return {
        plan,
        route: jcRouteRef.current,
        run_stage: res?.run_stage ?? null,
        next_proc: res?.next_proc ?? null,
        next_name: res?.next_name ?? null,
        at_end: !!res?.at_end,
      };
    } catch {
      jcPlanRef.current = [];
      jcRouteRef.current = [];
      setJcMachines([]);
      return { plan: [], route: [], run_stage: null, next_proc: null, next_name: null, at_end: false };
    }
  };

  const onJc = async (val, row, { keepMachine = false } = {}) => {
    const jc = String(val || row?.pjobcardno || "").trim();
    if (!jc) {
      setJcItems([]);
      setJcMachines([]);
      jcPlanRef.current = [];
      jcRouteRef.current = [];
      setNextIsEnd(false);
      if (!keepMachine) setRunProcDept("");
      setInputBins([]);
      setOutputBins([]);
      setProcStage(PROCESS_STAGE.MID);
      setForm((f) => ({
        ...f,
        jc: "",
        itemdcode: null,
        item_label: "",
        gweight: null,
        ...(keepMachine ? {} : { machine: null, cavity: "", cycle: "", maci40: "", run_proc: null, next_proc: null, run_stage: null }),
      }));
      clearErr("jc");
      return;
    }
    const hit = Array.isArray(row?.items) ? row : (await loadJc()).find((r) => r.pjobcardno === jc) || row;
    const items = Array.isArray(hit?.items) ? hit.items : [];
    const prime = items.find((x) => Number(x.itemdcode) === Number(hit?.itemdcode)) || items[0] || null;
    const gw = Number(prime?.gweight ?? hit?.gweight);
    setJcItems(items);
    setForm((f) => ({
      ...f,
      jc,
      itemdcode: num(prime?.itemdcode) || num(hit?.itemdcode),
      item_label: prime?.label || hit?.item_label || "",
      gweight: Number.isFinite(gw) && gw > 0 ? gw : null,
      ...(keepMachine ? {} : { machine: null, cavity: "", cycle: "", maci40: "", run_proc: null, next_proc: null, run_stage: null }),
    }));
    if (!keepMachine) {
      setRunProcDept("");
      setMachineJcList([]);
    }
    clearErr("jc");
    const itemdcode = num(prime?.itemdcode) || num(hit?.itemdcode) || null;
    const loaded = await loadPlan(jc, { itemdcode });
    const plan = loaded.plan || [];
    // Machine→JC path: parent onMachine finishes process/stage sync (form.machine may not be set yet)
    if (keepMachine) {
      const mac = Number(form.machine) > 0 ? Number(form.machine) : null;
      if (mac && needsBinFlow) await syncPhoneAfterJc(jc, mac);
      return;
    }
    // JC-first: 1 plan machine → auto; multiple → pick (dropdown filtered by jcMachines)
    const macs = [...new Set(plan.map((r) => Number(r.maccode)).filter((n) => n > 0))];
    if (macs.length === 1) await onMachine(macs[0], null, { preferJc: jc });
    else if (macs.length > 1) toast.info("Multiple machines — pick one");
    else toast.info("No machine on this job card plan.");
  };

  const opsToFields = (list = []) => ({
    operator_id: list.map((o) => o.emp_code).filter(Boolean).join(", "),
    operator: list.map((o) => o.emp_name || o.emp_code).filter(Boolean).join(", "),
  });

  const fetchShiftOps = async (maccode, date, shift) => {
    const mac = Number(maccode);
    const docdt = String(date || "").slice(0, 10);
    const sh = Number(shift);
    if (!(mac > 0) || !docdt || !(sh >= 1)) return [];
    try {
      return shiftOpsToList((await entryService.getShiftOps({ maccode: mac, date: docdt, shift: sh }))?.data);
    } catch {
      return null; // network / ACL — distinct from empty plan
    }
  };

  /**
   * Manpower plan stores only emp codes/names — no dept.
   * Enrich from employee master so opOptionClassName can compare with runProcDept.
   */
  const enrichOpsDept = (ops) =>
    Promise.all(
      (ops || []).map(async (o) => {
        if (o?.deptname || !o?.emp_code) return o;
        try {
          const res = await entryService.getEmployees({ id: o.emp_code });
          const row = Array.isArray(res?.data) ? res.data[0] : res?.data;
          return { ...o, deptname: String(row?.deptname || "").trim() || null };
        } catch {
          return o;
        }
      })
    );

  /**
   * Load operators for machine + date.
   * - tryAllShifts: merge unique ops across every shift that day (day-level multi manpower).
   * - else: only the selected shift (shift-level).
   * Form shift/times follow preferred shift if it has plan, else first shift that has ops.
   */
  const loadManpowerOps = async (maccode, date, preferredShift, { notifyEmpty = true, tryAllShifts = false } = {}) => {
    const mac = Number(maccode);
    const docdt = String(date || "").slice(0, 10);
    const prefer =
      Number(preferredShift) >= 1
        ? Number(preferredShift)
        : Number(shifts[0]?.id) >= 1
          ? Number(shifts[0].id)
          : null;
    const shiftIds = tryAllShifts
      ? [...new Set([prefer, ...shifts.map((s) => Number(s.id))].filter((id) => Number(id) >= 1))]
      : prefer != null
        ? [prefer]
        : [];
    if (!shiftIds.length) {
      setManpowerOps([]);
      if (notifyEmpty) toast.info("No shift in Shift Master.");
      return { ops: [], shift: null, shiftMeta: null };
    }
    const seen = new Set();
    const merged = [];
    let failed = false;
    let anchorShift = prefer;
    let foundPrefer = false;
    let foundAny = false;

    for (const sh of shiftIds) {
      const ops = await fetchShiftOps(mac, docdt, sh);
      if (ops == null) {
        failed = true;
        continue;
      }
      if (!ops.length) continue;
      if (!foundAny) {
        foundAny = true;
        anchorShift = sh;
      }
      if (sh === prefer) {
        foundPrefer = true;
        anchorShift = prefer;
      }
      for (const o of ops) {
        const code = String(o.emp_code || "").trim();
        if (!code || seen.has(code)) continue;
        seen.add(code);
        merged.push(o);
      }
      if (!tryAllShifts) break;
    }

    if (foundPrefer) anchorShift = prefer;
    const withDept = await enrichOpsDept(merged);
    setManpowerOps(withDept);
    if (!withDept.length) {
      if (failed && notifyEmpty) toast.info("Could not load operators.");
      else if (notifyEmpty) {
        toast.info(canPickAnyOperator ? "No manpower planned. Select an operator." : "No manpower planned for this shift.");
      }
      return { ops: [], shift: prefer, shiftMeta: null };
    }
    return {
      ops: withDept,
      shift: anchorShift,
      shiftMeta: shifts.find((x) => Number(x.id) === Number(anchorShift)) || null,
    };
  };

  /**
   * Manpower ops only — keep the user's selected Shift Master clocks.
   * If form has no shift yet, adopt manpower's anchor shift + its times.
   */
  const applyManpowerShiftPatch = (f, { ops, shift, shiftMeta }) => {
    const startDt = String(f.docdt || f.start_dt || today()).slice(0, 10);
    const keepId = Number(f.shift) >= 1 ? Number(f.shift) : null;
    const meta = keepId
      ? shifts.find((x) => Number(x.id) === keepId) || null
      : shiftMeta || null;
    const shiftId = keepId || (Number(shift) >= 1 ? Number(shift) : null);
    const t = meta ? timesFromShift(meta, startDt) : null;
    return {
      ...f,
      docdt: startDt,
      start_dt: startDt,
      end_dt: t ? t.end_dt : clampEndYmd(startDt, f.end_dt || startDt),
      ...(shiftId != null ? { shift: shiftId } : {}),
      ...(t ? { start_time: t.start_time, end_time: t.end_time } : {}),
      ...opsToFields(ops),
    };
  };

  const overnightFromShiftId = (shiftId, fallbackMeta = null) => {
    const s =
      (Number(shiftId) >= 1 ? shifts.find((x) => Number(x.id) === Number(shiftId)) : null) || fallbackMeta;
    return !!s?.overnight || isOvernightHm(s?.start_time, s?.end_time);
  };

  const onOperators = (ids, rows) => {
    const idSet = new Set((Array.isArray(ids) ? ids : []).map((x) => String(x)));
    const list = (Array.isArray(rows) && rows.length
      ? rows
      : manpowerOps.filter((o) => idSet.has(String(o.emp_code)))
    )
      .map(mapEmpOp)
      .filter((o) => o.emp_code);
    setForm((f) => ({ ...f, ...opsToFields(list) }));
  };

  const onQcPerson = (id, row) => {
    const code = id ? String(id) : "";
    setQcEmpCode(code || null);
    setForm((f) => ({
      ...f,
      qc_person_id: code,
      qc_person: row ? String(row.emp_name || row.emp_code || "").trim() : "",
    }));
  };

  /** Sets runProcDept from process_master.deptname (helper must return deptname). */
  const loadProcessDept = async (proccode) => {
    const id = num(proccode);
    if (!(id > 0)) {
      setRunProcDept("");
      return;
    }
    try {
      const p = (await processMasterService.getViewById(id, helper))?.data || {};
      setRunProcDept(String(p.deptname || "").trim());
    } catch {
      setRunProcDept("");
    }
  };

  /** Phone: Process Master stage → bin scan mode (START / MID / END). */
  const loadProcStage = async (proccode) => {
    const id = num(proccode);
    if (!(id > 0)) {
      setProcStage(PROCESS_STAGE.MID);
      return PROCESS_STAGE.MID;
    }
    try {
      const p = (await processMasterService.getViewById(id, helper))?.data || {};
      const stage = Number(p.stage) || PROCESS_STAGE.MID;
      setProcStage(stage);
      return stage;
    } catch {
      setProcStage(PROCESS_STAGE.MID);
      return PROCESS_STAGE.MID;
    }
  };

  const resetPhoneBins = (stage = PROCESS_STAGE.MID) => {
    setInputBins([]);
    setOutputBins([]);
    setLinkedStarts([]);
    setLinkedEnds([]);
    setLinkedPairs([]);
    const mode = binModeForStage(stage);
    setPhoneScanTarget(mode === "assign" ? "end_bin" : "start_bin");
  };

  /** Prefer Bin Manage Assign setup for this JC+machine — no re-scan when already linked. */
  const applyLinkedSetupBins = async (jc, maccode, stage) => {
    try {
      const res = await entryService.getLinkedBins({
        jc: String(jc || "").trim(),
        machine: Number(maccode) || null,
        stage: Number(stage) || null,
      });
      const data = res?.data || {};
      const starts = Array.isArray(data.starts) ? data.starts : [];
      const ends = Array.isArray(data.ends) ? data.ends : [];
      const pairs = Array.isArray(data.pairs) ? data.pairs : [];
      setLinkedStarts(starts);
      setLinkedEnds(ends);
      setLinkedPairs(pairs);

      const mode = binModeForStage(stage);
      if (mode === "assign") {
        if (ends.length) {
          setOutputBins(ends);
          showScanSuccess(`link-e-${ends[0].id}`, `Linked ${ends.length} output bin(s)`, 2000);
        }
        return;
      }
      if (mode === "relieve") {
        if (starts.length) {
          setInputBins(starts);
          showScanSuccess(`link-s-${starts[0].id}`, `Linked ${starts.length} input bin(s)`, 2000);
        }
        return;
      }
      // MID — take all pairs as input/output lists
      if (pairs.length) {
        setInputBins(pairs.map((p) => p.start).filter((b) => Number(b?.id) > 0));
        setOutputBins(pairs.map((p) => p.end).filter((b) => Number(b?.id) > 0));
        showScanSuccess(
          `link-p-${pairs[0].start?.id}-${pairs[0].end?.id}`,
          `Linked ${pairs.length} pair(s)`,
          2200
        );
      }
    } catch {
      /* keep scan fallback */
    }
  };

  /** After JC + machine: resolve run/next from plan+Eng route, then process stage for bins. */
  const syncPhoneAfterJc = async (jc, maccode) => {
    const mac = Number(maccode);
    const loaded = await loadPlan(jc, { maccode: mac, itemdcode: form.itemdcode });
    const plan = loaded.plan || [];
    let resolved = resolveNextFromPlan(plan, { maccode: mac, route: loaded.route || jcRouteRef.current });
    let run_proc = resolved.run_proc;
    let next_proc = resolved.next_proc;
    let at_end = !!resolved.at_end;
    if (!(run_proc > 0)) {
      try {
        const m = (await machineMasterService.getViewById(mac, helper))?.data || {};
        run_proc = num(m.macproccode) || null;
        if (run_proc > 0) {
          resolved = resolveNextFromPlan(plan, { runProc: run_proc, maccode: mac, route: loaded.route || jcRouteRef.current });
          next_proc = resolved.next_proc;
          at_end = !!resolved.at_end;
        }
      } catch {
        /* keep */
      }
    }
    const run_stage = resolved.run_stage || null;
    // Prefer server-resolved next when loadPlan was asked with run/mac
    if (loaded.next_proc > 0 || loaded.at_end) {
      next_proc = loaded.next_proc || null;
      at_end = !!loaded.at_end;
      if (loaded.next_name) setNextProcLabel(loaded.next_name);
    }
    setNextIsEnd(at_end && !(next_proc > 0));
    setForm((f) => ({ ...f, run_proc, run_stage, next_proc: next_proc || null }));
    await loadProcessDept(run_proc);
    const stage = await loadProcStage(run_proc);
    if (!isEdit) resetPhoneBins(stage);
    if (needsBinFlow && !isEdit) await applyLinkedSetupBins(jc, mac, stage);
    return stage;
  };

  /** Display-only labels for locked Run / Next process fields (Entry modal only). */
  useEffect(() => {
    let alive = true;
    const labelOf = async (code) => {
      const id = num(code);
      if (!(id > 0)) return "";
      try {
        const p = (await processMasterService.getViewById(id, helper))?.data || {};
        return String(p.procname || id).trim();
      } catch {
        return String(id);
      }
    };
    (async () => {
      const run = await labelOf(form.run_proc);
      if (!alive) return;
      setRunProcLabel(run);
      if (nextIsEnd && !(num(form.next_proc) > 0)) {
        setNextProcLabel("End");
        return;
      }
      const fromRoute = (jcRouteRef.current || []).find((r) => Number(r.proccode) === num(form.next_proc));
      if (fromRoute?.procname) {
        setNextProcLabel(String(fromRoute.procname).trim());
        return;
      }
      setNextProcLabel(await labelOf(form.next_proc));
    })();
    return () => {
      alive = false;
    };
  }, [form.run_proc, form.next_proc, nextIsEnd, helper]);

  const fetchEmployees = async (p = {}, preferredDept) => {
    const res = await entryService.getEmployees({ ...p, deptname: preferredDept || undefined });
    const raw = Array.isArray(res?.data) ? res.data : res?.data ? [res.data] : [];
    const data = raw.map(mapEmpOp).filter((o) => o.emp_code);
    return { data, total: Number(res?.total) || data.length };
  };

  const getEmployeeById = async (id) => {
    try {
      const res = await entryService.getEmployees({ id });
      const row = Array.isArray(res?.data) ? res.data[0] : res?.data;
      return row ? mapEmpOp(row) : { emp_code: String(id), emp_name: String(id), deptname: null };
    } catch {
      return { emp_code: String(id), emp_name: String(id), deptname: null };
    }
  };

  const fetchOperators = async (p = {}) => {
    if (canPickAnyOperator) return fetchEmployees(p, runProcDept);
    const q = String(p.search || "").trim().toLowerCase();
    const data = !q
      ? manpowerOps
      : manpowerOps.filter((r) =>
          [r.emp_code, r.emp_name, r.deptname].some((v) => String(v || "").toLowerCase().includes(q))
        );
    return { data, total: data.length };
  };

  const fetchQcEmployees = async (p = {}) => {
    const res = await entryService.getEmployees({ ...p, deptnames: QC_INSPECTOR_DEPTS });
    const raw = Array.isArray(res?.data) ? res.data : res?.data ? [res.data] : [];
    const data = raw.map(mapEmpOp).filter((o) => o.emp_code);
    return { data, total: Number(res?.total) || data.length };
  };

  const getOperatorById = async (id) => {
    const hit = manpowerOps.find((r) => String(r.emp_code) === String(id));
    if (hit) return hit;
    return getEmployeeById(id);
  };

  const onMachine = async (maccode, row, { preferJc } = {}) => {
    if (!maccode) {
      setManpowerOps([]);
      setRunProcDept("");
      setMachineJcList([]);
      setMachineLabel("");
      setInputBins([]);
      setOutputBins([]);
      setProcStage(PROCESS_STAGE.MID);
      setPhoneScanTarget("machine");
      setForm((f) => ({
        ...f,
        machine: null,
        cavity: "",
        cycle: "",
        maci40: "",
        run_proc: null,
        next_proc: null,
        run_stage: null,
        operator_id: "",
        operator: "",
        jc: "",
        itemdcode: null,
        item_label: "",
        gweight: null,
      }));
      setJcItems([]);
      return true;
    }

    const f = latestFormRef.current || form;
    const docdt = String(f.docdt || f.start_dt || today()).slice(0, 10);
    if (!docdt) {
      toast.info("Select a date first.");
      return false;
    }

    let m = row || {};
    /** Always resolve full helper row (cavity / cycle / industry_4_0). */
    try {
      m = { ...m, ...((await machineMasterService.getViewById(maccode, helper))?.data || {}) };
    } catch {
      /* keep list row */
    }

    // preferJc = JC-first auto-machine (form.jc may not have flushed yet)
    let linkedJc = String(preferJc || f.jc || "").trim();
    try {
      jcCacheRef.current = null;
      const apiRows = (await entryService.getJcsByMachine(maccode))?.data || [];
      const opts = [];
      const completed = new Set();
      for (const r of apiRows) {
        const no = String(r?.pjobcardno || "").trim();
        if (!no) continue;
        const st = String(r?.status || "").toLowerCase();
        const done = !!(r?.is_last_completed || st === "complete");
        if (done) completed.add(no);
        opts.push({
          pjobcardno: no,
          is_last_completed: done,
          status: done ? "complete" : "running",
        });
      }
      completedJcRef.current = completed;
      setMachineJcList(opts);
      const nos = opts.map((o) => o.pjobcardno);
      if (!linkedJc) {
        if (!nos.length) {
          toast.info("No running job card on this machine.");
        } else if (nos.length === 1) {
          linkedJc = nos[0];
          await onJc(nos[0], null, { keepMachine: true });
        } else {
          toast.info("Select a job card.");
        }
      } else if (nos.length && !nos.includes(linkedJc)) {
        toast.info("Job card not on this machine.");
      }
    } catch {
      setMachineJcList([]);
      if (!linkedJc) toast.info("No running job card on this machine.");
    }

    // Same process resolve either path: plan + Eng route → run_proc / next_proc / stage
    const plan = jcPlanRef.current || [];
    const route = jcRouteRef.current || [];
    let resolved = resolveNextFromPlan(plan, { maccode, route });
    let run_proc = resolved.run_proc;
    let next_proc = resolved.next_proc;
    let at_end = !!resolved.at_end;
    if (!(run_proc > 0)) {
      run_proc = num(m.macproccode) || null;
      if (run_proc > 0) {
        resolved = resolveNextFromPlan(plan, { runProc: run_proc, maccode, route });
        next_proc = resolved.next_proc;
        at_end = !!resolved.at_end;
      }
    }
    const run_stage = resolved.run_stage || null;

    const mp = await loadManpowerOps(maccode, docdt, f.shift, { tryAllShifts: false });
    setOvernight(overnightFromShiftId(f.shift, mp.shiftMeta));

    setMachineLabel(macLabel(m, maccode));
    setNextIsEnd(at_end && !(next_proc > 0));
    if (at_end && !(next_proc > 0)) setNextProcLabel("End");
    setForm((f) => ({
      ...applyManpowerShiftPatch({ ...f, docdt }, mp),
      machine: Number(maccode),
      cavity: m.cavity != null && m.cavity !== "" ? String(m.cavity) : "",
      cycle: num(m.maccycletime) || "",
      maci40: String(m.industry_4_0 || "").trim(),
      run_proc,
      run_stage,
      next_proc: next_proc || null,
      ...(linkedJc ? { jc: linkedJc } : {}),
    }));
    clearErr("machine");
    await loadProcessDept(run_proc);
    await loadProcStage(run_proc);
    // One place for stage + bin mode (Machine→JC and JC→Machine)
    if (needsBinFlow && linkedJc) await syncPhoneAfterJc(linkedJc, maccode);
    return true;
  };

  const fetchMachineOptions = useCallback(
    async (p) => {
      const res = await machineMasterService.getViews({ ...p, ...helper, filters: { approved: true } });
      let data = (Array.isArray(res?.data) ? res.data : []).map((m) => ({ ...m, label: macLabel(m) }));
      if (form.jc && jcMachines.length) data = data.filter((m) => jcMachines.includes(Number(m.maccode)));
      return { data, total: data.length };
    },
    [helper, form.jc, jcMachines]
  );

  const resolveMachineEnter = useCallback(
    async (rawInput) => {
      if (!rawInput || scanBusyRef.current || saving) return;
      scanBusyRef.current = true;
      setScanningMachine(true);
      try {
        const macRow = await resolveMachineFromScan(rawInput, helper);
        const applied = await onMachine(macRow.maccode, macRow);
        if (!applied) return;
        showScanSuccess(`mac-${macRow.maccode}`, macRow.macno || String(macRow.maccode), 2000);
        void playScanSuccessBeep();
      } catch (err) {
        showScanToast("error", "mac-scan", err?.message || "Machine not found.", 2400);
      } finally {
        setScanningMachine(false);
        scanBusyRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saving, helper, showScanSuccess, showScanToast]
  );

  const processPhoneScan = useCallback(
    async (rawInput, opts = {}) => {
      if (!rawInput || scanBusyRef.current || saving) return;
      const forceTarget = opts?.forceTarget || null;
      // Phone: machine QR first. Laptop: machine is dropdown — only bin codes here.
      const wantMachine = isPhone && !forceTarget && (phoneScanTarget === "machine" || !Number(form.machine));
      if (!wantMachine && !needsBinFlow) return;
      if (!wantMachine && (!Number(form.machine) || !String(form.jc || "").trim())) {
        toast.info("Select machine and job card first.");
        return;
      }
      scanBusyRef.current = true;
      setScanningMachine(true);
      try {
        if (wantMachine) {
          const macRow = await resolveMachineFromScan(rawInput, helper);
          const applied = await onMachine(macRow.maccode, macRow);
          if (applied) {
            showScanSuccess(`mac-${macRow.maccode}`, macRow.macno || String(macRow.maccode), 2000);
            void playScanSuccessBeep();
          }
          return;
        }

        const { normalizedRaw, lookupKey, valid } = parseBinScanForApi(rawInput);
        if (!valid) throw new Error("Invalid bin code.");
        const jcNo = String(form.jc || "").trim();
        if (!jcNo) throw new Error("Select job card first.");
        const mode = binModeForStage(procStage);
        const scanRole = forceTarget === "end_bin" ? "output" : forceTarget === "start_bin" ? "input" : mode === "assign" ? "output" : mode === "relieve" ? "input" : phoneScanTarget === "end_bin" ? "output" : "input";
        const res = await entryService.scanBin({
          code: lookupKey || normalizedRaw,
          jc: jcNo,
          role: scanRole,
          run_proc: num(form.run_proc),
          run_stage: num(form.run_stage),
        });
        if (res?.success === false) throw new Error(res?.message || "Bin scan failed.");
        const bin = res?.data;
        if (!bin?.id) throw new Error("Bin not found.");

        const pushUnique = (listRef, setter, row, label) => {
          const cur = listRef.current || [];
          if (cur.some((b) => Number(b.id) === Number(row.id))) {
            showScanToast("error", "dup-bin", `${row.code} already added.`, 2000);
            return null;
          }
          const next = [...cur, row];
          listRef.current = next;
          setter(next);
          showScanSuccess(`bin-${row.id}`, `${label} ${row.code}`, 2000);
          void playScanSuccessBeep();
          return next;
        };

        if (mode === "assign") {
          assertTrayEligibleForPe(bin, { jc: jcNo, role: "output", run_proc: form.run_proc });
          assertBinFreeForJc(bin, jcNo, "output");
          pushUnique(outputBinsRef, setOutputBins, bin, "Output");
          return;
        }
        if (mode === "relieve") {
          assertTrayEligibleForPe(bin, { jc: jcNo, role: "input", run_proc: form.run_proc });
          assertBinFreeForJc(bin, jcNo, "input");
          assertStartBinHasQty(bin);
          pushUnique(inputBinsRef, setInputBins, bin, "Input");
          return;
        }
        // MID: Input first, then Output (progressive). Desktop can force side via field Enter.
        const midTarget = forceTarget || phoneScanTarget;
        if (midTarget !== "end_bin") {
          assertTrayEligibleForPe(bin, { jc: jcNo, role: "input", run_proc: form.run_proc });
          assertBinFreeForJc(bin, jcNo, "input");
          assertStartBinHasQty(bin);
          pushUnique(inputBinsRef, setInputBins, bin, "Input");
          setPhoneScanTarget("end_bin");
          return;
        }
        if (!(inputBinsRef.current || []).length) {
          showScanToast("error", "need-in", "Scan Input bin first.", 2000);
          setPhoneScanTarget("start_bin");
          return;
        }
        if ((inputBinsRef.current || []).some((b) => Number(b.id) === Number(bin.id))) {
          showScanToast("error", "same-bin", "Output bin must be different from Input.", 2000);
          return;
        }
        assertTrayEligibleForPe(bin, { jc: jcNo, role: "output", run_proc: form.run_proc });
        assertBinFreeForJc(bin, jcNo, "output");
        const outs = pushUnique(outputBinsRef, setOutputBins, bin, "Output");
        if (!outs) return;
        const ins = (inputBinsRef.current || []).length;
        setPhoneScanTarget(outs.length < ins ? "end_bin" : "start_bin");
      } catch (err) {
        showScanToast("error", "phone-scan", err?.message || "Scan failed.", 2400);
      } finally {
        setScanningMachine(false);
        scanBusyRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isPhone, needsBinFlow, saving, helper, phoneScanTarget, form.machine, form.run_proc, procStage, showScanSuccess, showScanToast, form.docdt, form.shift, form.jc]
  );

  useEffect(() => {
    machineScanRef.current = processPhoneScan;
  }, [processPhoneScan]);

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: cameraOn && isPhone,
    elementId: PHONE_SCANNER_ID,
    onDecoded: (raw) => {
      setCameraOn(false);
      if (qrDecodeTargetRef.current === "coil" && typeof coilScanRef.current === "function") {
        void coilScanRef.current(raw);
        return;
      }
      void machineScanRef.current(raw);
    },
    fps: 15,
    qrbox: { width: 250, height: 250 },
    onCameraFailed: () => {
      showScanToast("error", "camera", SCAN_SNACK_MSG.CAMERA, 4000);
      setCameraOn(false);
    },
  });

  /** Which bin to scan now (DB: START→end_bin, MID→both, END→start). */
  const binScanLabel =
    phoneScanTarget === "machine" || !hasMachine
      ? "Machine"
      : binScanFieldLabel(binMode, phoneScanTarget);
  const phoneScanHint =
    phoneScanTarget === "machine" || !hasMachine
      ? "Scan or type machine…"
      : `Scan or type ${String(binScanLabel).toLowerCase()}…`;
  const processLabel = stageMeta(procStage).label;

  const clearInputBins = () => {
    setInputBins([]);
    inputBinsRef.current = [];
    if (binMode === "transfer") {
      setOutputBins([]);
      outputBinsRef.current = [];
    }
    setPhoneScanTarget("start_bin");
  };
  const clearOutputBins = () => {
    setOutputBins([]);
    outputBinsRef.current = [];
    setPhoneScanTarget("end_bin");
  };
  const removeInputBin = (id) => {
    const next = (inputBinsRef.current || []).filter((b) => Number(b.id) !== Number(id));
    inputBinsRef.current = next;
    setInputBins(next);
  };
  const removeOutputBin = (id) => {
    const next = (outputBinsRef.current || []).filter((b) => Number(b.id) !== Number(id));
    outputBinsRef.current = next;
    setOutputBins(next);
  };
  /** 2 bins → type one, other = OK − typed. 1 bin → always full OK. 3+ → manual (Split still available). */
  const setBinQty = (side, id, qty) => {
    const raw = String(qty ?? "").trim();
    const n = raw === "" ? "" : Math.max(0, Math.floor(Number(raw) || 0));
    const need = Math.max(0, Math.floor(Number(entryOkQtyRef.current) || Number(entryOkQty) || 0));
    const tid = Number(id);
    const patch = (prev) => {
      const list = Array.isArray(prev) ? prev : [];
      // Single bin must equal OK — never allow a different qty (causes "must match").
      if (list.length === 1) {
        const only = list[0];
        if (Number(only.ok_qty) === need) return list;
        return [{ ...only, ok_qty: need }];
      }
      if (list.length === 2 && need > 0) {
        // Empty typed field → clear other too; otherwise other = OK − typed.
        const rest = n === "" ? "" : Math.max(0, need - n);
        return list.map((b) =>
          Number(b.id) === tid ? { ...b, ok_qty: n } : { ...b, ok_qty: rest }
        );
      }
      return list.map((b) => (Number(b.id) === tid ? { ...b, ok_qty: n } : b));
    };
    if (side === "in") {
      setInputBins((prev) => {
        const next = patch(prev);
        inputBinsRef.current = next;
        return next;
      });
    } else {
      setOutputBins((prev) => {
        const next = patch(prev);
        outputBinsRef.current = next;
        return next;
      });
    }
    if (errors.bin) clearErr("bin");
  };

  /** Re-apply equal split (after manual edits). */
  const equalSplitBins = () => {
    if (!(entryOkQty > 0)) return;
    if (binMode === "assign" || binMode === "transfer") {
      setOutputBins((prev) => (prev.length ? applySplitQtyToBins(prev, entryOkQty) : prev));
    }
    if (binMode === "relieve" || binMode === "transfer") {
      setInputBins((prev) => (prev.length ? applySplitQtyToBins(prev, entryOkQty) : prev));
    }
    if (errors.bin) clearErr("bin");
  };

  const addInputBin = useCallback((bin) => {
    const cur = inputBinsRef.current || [];
    if (cur.some((x) => Number(x.id) === Number(bin.id))) return;
    const next = [...cur, bin];
    inputBinsRef.current = next;
    setInputBins(next);
  }, []);

  const addOutputBin = useCallback((bin) => {
    const cur = outputBinsRef.current || [];
    if (cur.some((x) => Number(x.id) === Number(bin.id))) return;
    const next = [...cur, bin];
    outputBinsRef.current = next;
    setOutputBins(next);
  }, []);

  const setBinCameraOn = useCallback(
    (on) => {
      if (!on) {
        setCameraOn(false);
        return;
      }
      void (async () => {
        const prep = await prepareQrScanSession();
        if (!prep.cameraOk) {
          showScanToast(
            "error",
            "cam",
            prep.cameraDenied ? SCAN_SNACK_MSG.CAMERA_DENIED : SCAN_SNACK_MSG.CAMERA,
            4000
          );
          return;
        }
        setCameraOn(true);
      })();
    },
    [showScanToast]
  );

  const binPanelProps = {
    open,
    isPhone,
    saving,
    scanning: scanningMachine,
    cameraOn,
    setCameraOn: (on) => {
      if (on) qrDecodeTargetRef.current = "bin";
      setBinCameraOn(on);
    },
    binMode,
    processLabel,
    binNeedLabel: binModeLabel(binMode),
    binScanLabel,
    phoneScanHint,
    phoneScanTarget,
    setPhoneScanTarget,
    inputBins,
    outputBins,
    showBinQtyInputs,
    binOkMismatch,
    entryOkQty,
    binOkSum,
    setBinQty,
    onEqualSplit: equalSplitBins,
    removeInputBin,
    removeOutputBin,
    clearInputBins,
    clearOutputBins,
    onScanEnter: (v, opts) => void processPhoneScan(v, opts),
    jc: form.jc,
    machine: form.machine,
    run_proc: form.run_proc,
    ...binStageCheck(jcRouteRef.current, form.run_proc, form.run_stage),
    inputEnabled,
    outputEnabled,
    onAddInput: addInputBin,
    onAddOutput: addOutputBin,
    gweight: form.gweight,
  };

  const hasLinkedPick =
    (binMode === "assign" && linkedEnds.length > 0) ||
    (binMode === "relieve" && linkedStarts.length > 0) ||
    (binMode === "transfer" && linkedPairs.length > 0);

  /**
   * ADD only — Production No = previous prod_entry.docno.
   * Formula: NEW.run_proc = OLD.next_proc; NEW.next_proc / machine from JC plan (see planLineForRunProc).
   * Enter → blur once (avoids double toast). lastProdNoRef blocks repeat lookup of same id.
   */
  const onProdNoLookup = async () => {
    if (isEdit) return;
    const id = num(prodNo);
    if (!(id > 0) || String(id) === lastProdNoRef.current || loadingProdNo) return;
    lastProdNoRef.current = String(id);
    setLoadingProdNo(true);
    try {
      const row = (await entryService.getById(id))?.data;
      const jc = String(row?.jc || "").trim();
      // Chain rule: previous entry's "next" becomes this entry's "running" process.
      const run_proc = num(row?.next_proc);
      if (!row || !jc || !(run_proc > 0)) {
        lastProdNoRef.current = "";
        return toast.error(!row ? "Production entry not found." : !jc ? "Entry has no job card." : "No next process on that entry.");
      }

      const hit = (await loadJc()).find((r) => r.pjobcardno === jc);
      const items = hit?.items || [];
      setJcItems(items);
      const itemHit = items.find((x) => Number(x.itemdcode) === Number(row.itemdcode)) || items[0];

      const loaded = await loadPlan(jc, {
        run_proc,
        itemdcode: num(itemHit?.itemdcode) || num(row.itemdcode) || undefined,
      });
      const route = loaded.route || jcRouteRef.current;
      // Previous entry's next step on the route = this entry's run stage (a process may repeat in another stage).
      const prevNextStage = resolveNextFromPlan(loaded.plan || [], {
        runProc: row.run_proc,
        runStage: row.run_stage ?? row.rstage,
        route,
      }).next_stage;
      const { line, run_stage, next_proc, at_end, mac: planMac } = planLineForRunProc(loaded.plan || [], {
        prevRunProc: row.run_proc,
        prevRunStage: row.run_stage ?? row.rstage,
        runProc: run_proc,
        runStage: prevNextStage,
        route,
      });
      setNextIsEnd(!!at_end && !(next_proc > 0));
      if (at_end && !(next_proc > 0)) setNextProcLabel("End");
      const mac = planMac || num(row.machine);
      let m = {};
      if (mac > 0) {
        try {
          m = (await machineMasterService.getViewById(mac, helper))?.data || {};
        } catch {
          /* keep */
        }
      }

      const docdt = String(form.docdt || today()).slice(0, 10);
      const mp =
        mac > 0
          ? await loadManpowerOps(mac, docdt, form.shift, { tryAllShifts: false, notifyEmpty: false })
          : { ops: [], shift: form.shift, shiftMeta: null };
      setOvernight(overnightFromShiftId(form.shift, mp.shiftMeta));
      if (!(mac > 0)) setManpowerOps([]);

      setForm((f) => ({
        ...applyManpowerShiftPatch(
          {
            ...f,
            dept: deptCode(row.dept ?? f.dept),
            jc,
            itemdcode: num(itemHit?.itemdcode) || num(row.itemdcode),
            item_label: itemHit?.label || hit?.item_label || "",
            gweight: (() => {
              const w = Number(itemHit?.gweight ?? hit?.gweight ?? row?.gweight);
              return Number.isFinite(w) && w > 0 ? w : null;
            })(),
            machine: mac > 0 ? mac : null,
            cavity: m.cavity != null && m.cavity !== "" ? String(m.cavity) : "",
            cycle: num(m.maccycletime) || "",
            maci40: String(m.industry_4_0 || "").trim(),
            run_proc,
            run_stage: run_stage || null,
            next_proc,
            // Fresh qty / QC — do not copy from previous entry.
            prd_qty: "",
            rej_qty: "",
            lose_qty: "",
            ok_qty: "",
            i4qty: "",
            target_qty: "",
            qc_person_id: "",
            qc_person: "",
          },
          mp
        ),
        // Keep calendar date user already picked (not old entry's docdt).
        docdt,
        start_dt: docdt,
      }));
      setQcEmpCode(null);
      // runProcDept drives operator sky highlight (process.deptname from helper).
      await loadProcessDept(run_proc);
      if (!line && !(mac > 0)) toast.info("Filled process, but no machine on JC plan for next stage.");
      else toast.success(`Filled from production #${id}.`);
    } catch (err) {
      lastProdNoRef.current = "";
      toast.error(err?.message || "Failed to load production entry.");
    } finally {
      setLoadingProdNo(false);
    }
  };

  const applyShift = async (shiftId) => {
    const s = shifts.find((x) => Number(x.id) === Number(shiftId));
    const mac = form.machine;
    const docdt = String(form.docdt || today()).slice(0, 10);
    const t = timesFromShift(s, docdt);
    setOvernight(t.overnight);
    setForm((f) => ({
      ...f,
      shift: Number(shiftId) >= 1 ? Number(shiftId) : null,
      start_time: t.start_time,
      end_time: t.end_time,
      start_dt: t.start_dt,
      end_dt: t.end_dt,
      docdt: t.start_dt,
    }));
    clearErr("shift");
    clearErr("start_dt");
    clearErr("end_dt");
    if (Number(mac) > 0 && docdt) {
      const mp = await loadManpowerOps(mac, docdt, shiftId, { tryAllShifts: false });
      setForm((f) => ({ ...f, ...opsToFields(mp.ops) }));
    }
  };

  /** Start day = Date (docdt). End = same day, or +1 if overnight / end clock ≤ start. */
  const onStartAt = (_ymd, t) => {
    setForm((f) => {
      const start_dt = String(f.docdt || today()).slice(0, 10);
      const st = toHm(t);
      const en = toHm(f.end_time);
      const needsNext = overnight || (st && en && en <= st);
      return {
        ...f,
        start_dt,
        start_time: st,
        end_dt: clampEndYmd(start_dt, needsNext ? addDaysYmd(start_dt, 1) : f.end_dt || start_dt),
      };
    });
    clearErr("start_dt");
    clearErr("end_dt");
  };

  const onEndAt = (ymd, t) => {
    setForm((f) => {
      const start_dt = String(f.docdt || today()).slice(0, 10);
      const st = toHm(f.start_time);
      const en = toHm(t);
      let end_dt = clampEndYmd(start_dt, ymd || start_dt);
      if (st && en && en <= st && end_dt === start_dt) end_dt = addDaysYmd(start_dt, 1);
      return { ...f, start_dt, end_dt, end_time: en };
    });
    clearErr("end_dt");
  };

  const validate = () => {
    const e = {};
    if (SHOW_DEPT_FIELD && ![0, 1].includes(Number(form.dept))) e.dept = "Select department.";
    if (needsBinFlow && !binsReady) {
      e.bin =
        binMode === "transfer"
          ? !inputBins.length
            ? "Scan Input bin(s)."
            : "Scan matching Output bin(s)."
          : binMode === "assign"
            ? "Scan Output bin(s)."
            : "Scan Input bin(s).";
    }
    const docDay = String(form.docdt || "").slice(0, 10);
    if (!docDay) e.docdt = "Select date.";
    else if (dateRange.min && docDay < dateRange.min) e.docdt = `Date cannot be before ${dateRange.min}.`;
    else if (dateRange.max && docDay > dateRange.max) e.docdt = `Date cannot be after ${dateRange.max}.`;

    const startHm = toHm(form.start_time);
    const endHm = toHm(form.end_time);
    if (!docDay || !startHm) e.start_dt = "Enter start time.";

    let endDay = String(form.end_dt || docDay).slice(0, 10);
    if (docDay && startHm && endHm && endHm <= startHm && endDay === docDay) {
      endDay = addDaysYmd(docDay, 1);
    }
    if (!endHm) e.end_dt = "Enter end time.";
    else if (docDay && (endDay < docDay || endDay > addDaysYmd(docDay, 1))) {
      e.end_dt = "End date must be same day or next day.";
    } else if (docDay && startHm && `${endDay}T${endHm}` <= `${docDay}T${startHm}`) {
      e.end_dt = "End time must be after start time.";
    }

    if (!(Number(form.shift) >= 1)) e.shift = "Select shift.";
    if (!String(form.jc || "").trim()) e.jc = "Select job card.";
    if (!(Number(form.itemdcode) > 0)) e.itemdcode = "Select item.";
    if (!(Number(form.machine) > 0)) e.machine = "Select machine.";
    // Operator is mandatory on create/update (multi emp_code CSV in operator_id).
    if (!String(form.operator_id || "").trim()) e.operator = "Select operator.";
    const prd = qtyOrZero(form.prd_qty);
    const rej = qtyOrZero(form.rej_qty);
    if (prd == null || prd < 0) e.prd_qty = "Enter produce qty (0 or more).";
    else if (Number(form.target_qty) > 0 && prd > Number(form.target_qty)) e.prd_qty = "Produce cannot exceed target.";
    else if (
      (binMode === "transfer" || binMode === "relieve") &&
      inputStockQty != null &&
      inputStockQty > 0 &&
      prd > inputStockQty
    ) {
      e.prd_qty = `Cannot exceed input bin qty (${inputStockQty}).`;
    }
    if (rej == null || rej < 0) e.rej_qty = "Enter reject qty (0 or more).";
    else if (rej > (prd ?? 0)) e.rej_qty = "Reject cannot exceed produce.";
    // Bin ledger moves OK qty (produce − reject)
    const okQty = Math.max(0, (prd ?? 0) - (rej ?? 0));
    if (needsBinFlow && !e.prd_qty && !e.rej_qty && okQty <= 0) {
      e.prd_qty = "OK qty must be greater than 0 for bin.";
    }
    if (needsBinFlow && binsReady && !e.prd_qty && !e.bin && (binMode === "transfer" || binMode === "relieve")) {
      try {
        for (const b of inputBins) assertStartBinHasQty(b);
        if (okQty > 0 && inputStockQty != null && inputStockQty < okQty) {
          e.bin = `Input bins have only ${inputStockQty}; need OK qty ${okQty}.`;
        }
      } catch (binErr) {
        e.bin = binErr?.message || "Input bin has no qty.";
      }
    }
    if (needsBinFlow && binsReady && !e.prd_qty && !e.rej_qty && !e.bin && okQty > 0) {
      try {
        assertEntryBinQtys(binMode, inputBins, outputBins, okQty);
      } catch (binErr) {
        e.bin = binErr?.message || "Bin qty must equal OK qty.";
      }
    }
    if (showCoilPick && selectedCoils.length) {
      for (const c of selectedCoils) {
        const uid = String(c.coil_no_uid || "").trim();
        const consumed =
          String(c.status || "").toLowerCase() === "consumed" || c.consumeLocked === true;
        if (!consumed && !(Number(c.available_qty ?? c.qty) > 0)) {
          e.coil = `${uid || "Coil"}: no qty.`;
          break;
        }
        if (!(Number(c.lot) > 0)) {
          e.coil = `${uid || "Coil"}: lot required.`;
          break;
        }
      }
    }
    return e;
  };

  const save = async () => {
    if (isView || saving) return;
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error("Please fill the required fields.");
      focusFirstError(e, FIELD_ORDER, (key) => formRef.current?.querySelector(`[data-field="${key}"]`));
      return;
    }
    if (!sopAckRef.current?.assertAcknowledged()) return;
    const prd = qtyOrZero(form.prd_qty) ?? 0;
    const rej = Math.min(qtyOrZero(form.rej_qty) ?? 0, prd);
    const target = Number(form.target_qty) || 0;
    setSaving(true);
    try {
      const startDay = String(form.docdt || form.start_dt || "").slice(0, 10);
      const startHm = toHm(form.start_time);
      const endHm = toHm(form.end_time);
      let endDay = String(form.end_dt || startDay).slice(0, 10);
      if (startHm && endHm && endHm <= startHm && endDay === startDay) endDay = addDaysYmd(startDay, 1);
      const binFields = needsBinFlow
        ? formatEntryBinFields(binMode, inputBins, outputBins)
        : { inbin: editData?.inbin || null, outbin: editData?.outbin || null };
      const body = {
        // Dept UI hidden — always Production until SHOW_DEPT_FIELD is on.
        dept: SHOW_DEPT_FIELD ? deptCode(form.dept) : DEFAULT_DEPT,
        pjobcardno: form.jc || null,
        itemdcode: form.itemdcode || null,
        docdt: startDay,
        shift: Number(form.shift),
        start_dt: startDay,
        end_dt: endDay,
        starttime: toTsSql(startDay, startHm),
        endtime: toTsSql(endDay, endHm),
        run_proc: form.run_proc || null,
        next_proc: form.next_proc || null,
        run_stage: form.run_proc ? form.run_stage || null : null,
        operator_id: form.operator_id || null,
        operator: form.operator || null,
        qc_person_id: form.qc_person_id || qcEmpCode || null,
        qc_person: form.qc_person || null,
        machine: Number(form.machine),
        cavity: form.cavity || null,
        cycle: form.cycle === "" ? null : Number(form.cycle),
        target_qty: target,
        prd_qty: prd,
        // Same lose as form (target−prd, or input-bin stock−prd on MID/END).
        lose_qty: Math.max(0, qtyOrZero(form.lose_qty) ?? Math.max(0, target - prd)),
        rej_qty: rej,
        ok_qty: Math.max(0, prd - rej),
        i4qty: Math.max(0, qtyOrZero(form.i4qty) ?? 0),
        inbin: binFields.inbin,
        outbin: binFields.outbin,
        remark: form.remark || null,
        ...(showCoilPick
          ? {
              coils: selectedCoils
                .map((c) => ({
                  coil_no_uid: String(c.coil_no_uid || "").trim(),
                  qty: Number(c.available_qty ?? c.qty) || 0,
                  lot: Number(c.lot),
                  consume: Boolean(c.consume),
                }))
                .filter((c) => c.coil_no_uid),
            }
          : {}),
      };

      // Create + edit: always send bin_flow so tray ledger stays in sync
      if (needsBinFlow) {
        try {
          body.bin_flow = buildProdEntryBinFlow({
            okQty: Math.max(0, prd - rej),
            binMode,
            inputBins,
            outputBins,
            jc: form.jc,
            machine: form.machine,
            stage: procStage,
          });
        } catch (binErr) {
          throw new Error(binErr?.message || "Bin check failed.");
        }
      }

      if (isEdit) {
        const updated = await entryService.update(editData.docno, body);
        if (updated?.success === false) throw new Error(updated?.message || "Entry update failed.");
      } else {
        const created = await entryService.create(body);
        if (created?.success === false) throw new Error(created?.message || "Entry create failed.");
      }

      toast.success(isEdit ? "Entry updated." : "Entry created.");
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const drawerTitle = isView
    ? `View Entry #${editData?.docno || ""}`
    : isEdit
      ? `Edit Entry #${editData?.docno || ""}`
      : "New Production Entry";

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={isView ? undefined : save}
      title={drawerTitle}
      description={isView ? "Read-only production entry" : "Manual production entry"}
      maxWidth={isPhone ? "max-w-lg" : "max-w-5xl"}
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" className={IMS_DRAWER_BTN_CANCEL} onClick={onClose} disabled={saving}>
            {isView ? "Close" : "Cancel"}
          </button>
          {!isView ? (
            <button type="button" className={IMS_DRAWER_BTN_PRIMARY} onClick={save} disabled={saving || (needsBinFlow && !binsReady) || binOkMismatch}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : null}
              {isEdit ? "Update" : "Create"}
            </button>
          ) : null}
        </div>
      }
    >
      <div
        ref={formRef}
        className={`space-y-4 pb-4 ${isView ? "pointer-events-none select-none" : ""}`}
        aria-readonly={isView || undefined}
      >
        {/* Future: Job Work / more depts — set SHOW_DEPT_FIELD = true */}
        {SHOW_DEPT_FIELD || (SHOW_PROD_NO_FIELD && !isExisting) ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {SHOW_DEPT_FIELD ? (
              <div className="space-y-1" data-field="dept">
                <FormLabel required>Department</FormLabel>
                <select
                  value={deptCode(form.dept)}
                  onChange={(e) => set("dept", Number(e.target.value))}
                  className={cls(errors.dept)}
                >
                  {DEPTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {/* Future: previous entry # → next stage — set SHOW_PROD_NO_FIELD = true */}
            {SHOW_PROD_NO_FIELD && !isExisting ? (
              <div className="space-y-1">
                <FormLabel>Production No</FormLabel>
                <input
                  type="number"
                  min={1}
                  value={prodNo}
                  onChange={(e) => {
                    setProdNo(e.target.value);
                    lastProdNoRef.current = "";
                  }}
                  onBlur={onProdNoLookup}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="Previous entry #"
                  disabled={loadingProdNo}
                  className={cls()}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Phone: Date|Shift · Start|End. Wider: all 4 one row. */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          <div className="space-y-1 min-w-0" data-field="docdt">
            <FormLabel required>Date</FormLabel>
            <input
              type="date"
              value={form.docdt}
              min={dateRange.min || undefined}
              max={dateRange.max || undefined}
              onChange={async (e) => {
                const docdt = e.target.value;
                const s = shifts.find((x) => Number(x.id) === Number(form.shift));
                const t = timesFromShift(s, docdt);
                setOvernight(t.overnight);
                setForm((f) => ({
                  ...f,
                  docdt,
                  start_dt: t.start_dt,
                  end_dt: t.end_dt,
                  ...(s
                    ? { start_time: t.start_time || f.start_time, end_time: t.end_time || f.end_time }
                    : {}),
                }));
                clearErr("docdt");
                if (Number(form.machine) > 0 && docdt) {
                  const mp = await loadManpowerOps(form.machine, docdt, form.shift, { tryAllShifts: false });
                  setForm((f) => applyManpowerShiftPatch({ ...f, docdt, start_dt: docdt }, mp));
                }
              }}
              className={`${cls(errors.docdt)} appearance-auto`}
            />
            {dayStart ? (
              <p className="text-[9px] font-medium text-slate-400">
                Day starts at {toHm(dayStart)} — before that is still night
              </p>
            ) : null}
            <FieldErr msg={errors.docdt} />
          </div>
          <div className="space-y-1 min-w-0" data-field="shift">
            <FormLabel required>Shift</FormLabel>
            <select
              value={Number(form.shift) >= 1 ? Number(form.shift) : ""}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "") {
                  setForm((f) => ({ ...f, shift: null }));
                  clearErr("shift");
                  return;
                }
                void applyShift(Number(v));
              }}
              className={cls(errors.shift)}
              disabled={!shifts.length}
            >
              <option value="">{shifts.length ? "Select shift..." : "No shift in master"}</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {shiftOptionLabel(s)}
                </option>
              ))}
            </select>
            <FieldErr msg={errors.shift} />
          </div>
          <div className="space-y-1 min-w-0" data-field="start_dt">
            <FormLabel required>Start Time</FormLabel>
            {isPhone ? (
              <input
                type="time"
                value={toHm(form.start_time)}
                onChange={(e) => onStartAt(form.docdt || form.start_dt, e.target.value)}
                className={`${cls(errors.start_dt)} appearance-auto`}
              />
            ) : (
              <DateTimePicker
                valueYmd={form.docdt || form.start_dt}
                valueHm={form.start_time}
                onChange={onStartAt}
                min={form.docdt ? `${form.docdt}T00:00` : undefined}
                max={form.docdt ? `${form.docdt}T23:59` : undefined}
                className={cls(errors.start_dt)}
              />
            )}
            <FieldErr msg={errors.start_dt} />
          </div>
          <div className="space-y-1 min-w-0" data-field="end_dt">
            <FormLabel required>End Time</FormLabel>
            {isPhone ? (
              <input
                type="time"
                value={toHm(form.end_time)}
                onChange={(e) => onEndAt(form.end_dt || form.docdt || form.start_dt, e.target.value)}
                className={`${cls(errors.end_dt)} appearance-auto`}
              />
            ) : (
              <DateTimePicker
                valueYmd={form.end_dt || form.docdt || form.start_dt}
                valueHm={form.end_time}
                onChange={onEndAt}
                min={toLocalMin(form.docdt || form.start_dt, form.start_time)}
                max={
                  form.docdt || form.start_dt
                    ? `${addDaysYmd(form.docdt || form.start_dt, 1)}T23:59`
                    : undefined
                }
                className={cls(errors.end_dt)}
              />
            )}
            <FieldErr msg={errors.end_dt} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          <div className="space-y-3 min-w-0">
            <div className="space-y-1 min-w-0" data-field="machine">
              {isPhone && form.machine ? (
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Machine <span className="text-rose-500">*</span>
                  </span>
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                    <p className="text-sm font-mono font-bold text-slate-800 truncate">{machineLabel || form.machine}</p>
                    {!isView ? (
                      <button
                        type="button"
                        className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold uppercase text-rose-500"
                        onClick={() => void onMachine(null)}
                      >
                        <X size={12} /> Clear
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <SmartSelectInput
                  label="Machine"
                  required
                  disabled={saving || isView}
                  scanning={scanningMachine}
                  placeholder={
                    inputSettings.enableDropdown ? "Select machine…" : "Scan or type machine number…"
                  }
                  value={form.machine || null}
                  dataKey="maccode"
                  labelKey="label"
                  enableDropdown={inputSettings.enableDropdown}
                  enableType={inputSettings.enableType}
                  enableLaser={inputSettings.enableLaser}
                  enableQr={inputSettings.enableQr}
                  laserActive={open && inputSettings.enableLaser}
                  labelOnlyDisplay
                  qrOn={cameraOn}
                  onToggleQr={() => {
                    if (cameraOn) setCameraOn(false);
                    else {
                      qrDecodeTargetRef.current = "machine";
                      setBinCameraOn(true);
                    }
                  }}
                  fetchService={fetchMachineOptions}
                  getByIdService={async (id) => {
                    const m = (await machineMasterService.getViewById(id, helper))?.data || { maccode: id };
                    return { ...m, label: macLabel(m, id) };
                  }}
                  onSelect={(id, row) => void onMachine(id, row)}
                  onEnterCode={(code) => void resolveMachineEnter(code)}
                />
              )}
              <FieldErr msg={errors.machine} />
            </div>
            {showAfterMachine ? (
              <div className={`grid gap-2 min-w-0 items-end ${isPhone ? "grid-cols-2" : "grid-cols-3"}`}>
                <div className="space-y-1 min-w-0">
                  <FormLabel>Cavity</FormLabel>
                  <input value={form.cavity} readOnly disabled className={DIS_INP} />
                </div>
                <div className="space-y-1 min-w-0">
                  <FormLabel>Cycle (sec)</FormLabel>
                  <input type="number" value={form.cycle} readOnly disabled className={DIS_INP} />
                </div>
                <div className={`space-y-1 min-w-0 ${isPhone ? "col-span-2" : ""}`} data-field="i4qty">
                  <div className="flex items-baseline gap-1.5">
                    <FormLabel>Industry 4.0</FormLabel>
                    {form.maci40 ? (
                      <span
                        className="text-[11px] font-bold tabular-nums text-orange-700"
                        title={
                          loadingI4Qty
                            ? "Fetching…"
                            : i4FromApi && Number(form.i4qty) > 0
                              ? `I4 qty ${form.i4qty} — Total Production filled`
                              : "No I4 qty — type Total Production"
                        }
                      >
                        ({loadingI4Qty ? "…" : i4FromApi && Number(form.i4qty) > 0 ? form.i4qty : 0})
                      </span>
                    ) : null}
                  </div>
                  <input
                    value={form.maci40 || "—"}
                    readOnly
                    disabled
                    title={form.maci40 || undefined}
                    className={DIS_INP}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {showJcField ? (
          <div className="space-y-3 min-w-0">
            <div className="space-y-1 min-w-0" data-field="jc">
              <SearchableSelect
                label="Job Card"
                required
                placeholder={isExisting ? "Search job card..." : "Search running job card..."}
                value={form.jc || null}
                onChange={(val, row) => void onJc(val, row, { keepMachine: Number(form.machine) > 0 })}
                dataKey="pjobcardno"
                labelKey="label"
                subLabelKey="item_desc"
                preserveApiOrder
                getOptionStyle={(item) => {
                  const done =
                    item?.is_last_completed ||
                    completedJcRef.current.has(String(item?.pjobcardno || ""));
                  if (!done) return undefined;
                  // Same desktop/phone: green tint only for last completed (no PLANNING/COMPLETE text).
                  return {
                    backgroundColor: "#ecfdf5",
                    boxShadow: "inset 3px 0 0 0 #10b981",
                  };
                }}
                getOptionClassName={(item) =>
                  item?.is_last_completed || completedJcRef.current.has(String(item?.pjobcardno || ""))
                    ? "[&>div>span:first-child]:!text-emerald-700 [&>div>span:first-child]:font-semibold"
                    : ""
                }
                fetchService={async ({ search = "" } = {}) => {
                  const q = String(search || "").trim().toLowerCase();
                  let data = await loadJc();
                  if (machineJcList.length) {
                    const allow = new Set(machineJcList.map((o) => String(o.pjobcardno || "")));
                    data = data.filter((r) => allow.has(String(r.pjobcardno)));
                  }
                  if (q) {
                    data = data.filter((r) =>
                      [r.pjobcardno, r.item_code, r.item_desc, r.label].some((v) =>
                        String(v || "").toLowerCase().includes(q)
                      )
                    );
                  }
                  // Running first; last completed (green) at bottom.
                  data = [...data].sort(
                    (a, b) => Number(!!a.is_last_completed) - Number(!!b.is_last_completed)
                  );
                  return { data, total: data.length };
                }}
                getByIdService={async (id) =>
                  (await loadJc()).find((r) => r.pjobcardno === String(id)) || {
                    pjobcardno: String(id),
                    label: String(id),
                  }
                }
              />
              <FieldErr msg={errors.jc} />
            </div>
            {/* Item only after JC — list comes from that job card's items */}
            {showAfterJc ? (
              <div className="space-y-1 min-w-0" data-field="itemdcode">
                <SearchableSelect
                  key={`item-${form.jc}-${jcItems.length}`}
                  label="Item"
                  required
                  placeholder="Select item..."
                  value={form.itemdcode}
                  onChange={(id, row) => {
                    const gw = Number(row?.gweight ?? row?.item_weight);
                    setForm((f) => ({
                      ...f,
                      itemdcode: num(id),
                      item_label: row?.label || [row?.item_code, row?.item_desc].filter(Boolean).join(" - "),
                      gweight: Number.isFinite(gw) && gw > 0 ? gw : null,
                    }));
                    clearErr("itemdcode");
                  }}
                  dataKey="itemdcode"
                  labelKey="label"
                  preserveApiOrder
                  fetchService={async ({ search = "" } = {}) => {
                    const q = String(search || "").trim().toLowerCase();
                    let data = jcItems;
                    if (q) data = data.filter((r) => [r.item_code, r.item_desc, r.label, r.itemdcode].some((v) => String(v || "").toLowerCase().includes(q)));
                    return { data, total: data.length };
                  }}
                  getByIdService={async (id) => jcItems.find((r) => Number(r.itemdcode) === Number(id)) || { itemdcode: id, label: String(id) }}
                />
                <FieldErr msg={errors.itemdcode} />
              </div>
            ) : null}
          </div>
          ) : null}
        </div>

        {/* Cavity / item above → process → then bin scan */}
        {showAfterJc && hasMachine ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0">
                <FormLabel>Run Process</FormLabel>
                <input
                  value={runProcLabel || (form.run_proc ? String(form.run_proc) : "")}
                  placeholder="—"
                  readOnly
                  disabled
                  className={DIS_INP}
                />
              </div>
              <div className="space-y-1 min-w-0">
                <FormLabel>Next Process</FormLabel>
                <input
                  value={nextProcLabel || (nextIsEnd ? "End" : form.next_proc ? String(form.next_proc) : "")}
                  placeholder="—"
                  readOnly
                  disabled
                  className={DIS_INP}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0" data-field="operator">
                <SearchableSelect
                  label="Operator"
                  required
                  multiple
                  showTags
                  maxVisibleTags={4}
                  placeholder={
                    !form.machine
                      ? "Select machine first"
                      : !manpowerOps.length && !canPickAnyOperator
                        ? "No manpower planned"
                        : "Search employees…"
                  }
                  value={selectedOperatorIds}
                  onChange={(ids, rows) => {
                    onOperators(ids, rows);
                    clearErr("operator");
                  }}
                  dataKey="emp_code"
                  labelKey="emp_code"
                  selectedLabelKey="emp_name"
                  subLabelKey="emp_name"
                  listHintKey="deptname"
                  listHintLabel="Dept"
                  preserveApiOrder
                  disabled={!form.machine || (!manpowerOps.length && !canPickAnyOperator)}
                  fetchService={fetchOperators}
                  getByIdService={getOperatorById}
                  getOptionClassName={(item) => opOptionClassName(item, runProcDept)}
                />
                <FieldErr msg={errors.operator} />
              </div>
              <div className="space-y-1 min-w-0" data-field="qc_person">
                <SearchableSelect
                  label="Quality Inspector"
                  placeholder="Search employees…"
                  value={qcEmpCode}
                  onChange={onQcPerson}
                  dataKey="emp_code"
                  labelKey="emp_code"
                  selectedLabelKey="emp_name"
                  subLabelKey="emp_name"
                  listHintKey="deptname"
                  listHintLabel="Dept"
                  preserveApiOrder
                  fetchService={fetchQcEmployees}
                  getByIdService={getEmployeeById}
                  getOptionClassName={qcOptionClassName}
                />
              </div>
            </div>

          </>    
        ) : null}

        {/* View: Input bins before qty (same order as create MID). */}
        {isView ? (
          <div className="space-y-2">
            <ViewBinSection title="Input bin" rows={viewBinGroups.inputs} gweight={form.gweight} />
            {!viewBinGroups.inputs.length && !viewBinGroups.outputs.length && viewBinGroups.other.length ? (
              <ViewBinSection title="Bin" rows={viewBinGroups.other} gweight={form.gweight} />
            ) : null}
            {!hasViewBins ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase text-slate-400">Bin</p>
                <p className="mt-1 text-[11px] text-slate-400">—</p>
              </div>
            ) : null}
          </div>
        ) : null}

        {canShowBinSection && showAfterJc ? (
          <div className="space-y-2" data-field="bin">
            {/* Already assigned in Bin Manage — pick (no scan) */}
            {hasLinkedPick ? (
              <div className="space-y-1.5">
                <FormLabel>
                  {binMode === "assign" ? "Assigned output bin" : binMode === "relieve" ? "Assigned input bin" : "Assigned pair"}
                </FormLabel>
                {binMode === "assign"
                  ? linkedEnds.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        disabled={saving || !outputEnabled}
                        onClick={() => {
                          try {
                            assertBinFreeForJc(b, form.jc, "output");
                          } catch (err) {
                            toast.error(err?.message || "Bin not free.");
                            return;
                          }
                          const cur = outputBinsRef.current || [];
                          if (cur.some((x) => Number(x.id) === Number(b.id))) return;
                          const next = [...cur, b];
                          outputBinsRef.current = next;
                          setOutputBins(next);
                        }}
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400 disabled:opacity-40"
                      >
                        {b.code}
                      </button>
                    ))
                  : null}
                {binMode === "relieve"
                  ? linkedStarts.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        disabled={saving || !inputEnabled}
                        onClick={() => {
                          try {
                            assertBinFreeForJc(b, form.jc, "input");
                            assertStartBinHasQty(b);
                          } catch (err) {
                            toast.error(err?.message || "Bin not free.");
                            return;
                          }
                          const cur = inputBinsRef.current || [];
                          if (cur.some((x) => Number(x.id) === Number(b.id))) return;
                          const next = [...cur, b];
                          inputBinsRef.current = next;
                          setInputBins(next);
                        }}
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400 disabled:opacity-40"
                      >
                        {b.code}
                        {Number(b.qty) > 0
                          ? ` · qty ${b.qty}${(() => {
                              const kg = b.kg != null ? Number(b.kg) : qtyKg(form.gweight, b.qty);
                              return kg != null ? ` · ${kg} kg` : "";
                            })()}`
                          : ""}
                      </button>
                    ))
                  : null}
                {binMode === "transfer"
                  ? linkedPairs.map((p, idx) => (
                      <button
                        key={`${p.start?.id}-${p.end?.id}-${idx}`}
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          try {
                            if (p.start?.id) assertBinFreeForJc(p.start, form.jc, "input");
                            if (p.end?.id) assertBinFreeForJc(p.end, form.jc, "output");
                          } catch (err) {
                            toast.error(err?.message || "Bin not free.");
                            return;
                          }
                          if (p.start?.id) {
                            const cur = inputBinsRef.current || [];
                            if (!cur.some((x) => Number(x.id) === Number(p.start.id))) {
                              const next = [...cur, p.start];
                              inputBinsRef.current = next;
                              setInputBins(next);
                            }
                          }
                          if (p.end?.id) {
                            const cur = outputBinsRef.current || [];
                            if (!cur.some((x) => Number(x.id) === Number(p.end.id))) {
                              const next = [...cur, p.end];
                              outputBinsRef.current = next;
                              setOutputBins(next);
                            }
                          }
                        }}
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400"
                      >
                        {p.start?.code} → {p.end?.code}
                      </button>
                    ))
                  : null}
              </div>
            ) : null}

            <EntryBinPickPanel part="header" {...binPanelProps} />
            {inputEnabled ? <EntryBinPickPanel part="input" {...binPanelProps} /> : null}
            {inputEnabled && isPhone ? <EntryBinPickPanel part="scan" {...binPanelProps} /> : null}
            {errors.bin ? <FieldErr msg={errors.bin} /> : null}
          </div>
        ) : null}

        {/* Target qty — after Input (if any); Output immediately after this row. */}
        {showQtyRow ? (
          <div
            className={`grid items-start ${
              isPhone ? "grid-cols-2 gap-x-2 gap-y-2" : "grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
            }`}
          >
            <div className={`min-w-0 ${isPhone ? "space-y-0.5" : "space-y-1"}`}>
              <div className={`flex items-end ${isPhone ? "" : "min-h-[2.25rem]"}`}>
                <FormLabel>Target Qty</FormLabel>
              </div>
              <input type="number" value={form.target_qty} readOnly disabled tabIndex={-1} className={DIS_INP} />
              <KgHint gweight={form.gweight} qty={form.target_qty} />
            </div>
            <div className={`min-w-0 ${isPhone ? "space-y-0.5" : "space-y-1"}`} data-field="prd_qty">
              <div className={`flex items-end ${isPhone ? "" : "min-h-[2.25rem]"}`}>
                <FormLabel required>Total Production</FormLabel>
              </div>
              <input
                type="number"
                min={0}
                max={inputStockQty != null && inputStockQty > 0 ? inputStockQty : undefined}
                value={form.prd_qty}
                onChange={(e) => set("prd_qty", e.target.value)}
                readOnly={prdLocked}
                disabled={prdLocked}
                className={prdLocked ? DIS_INP : cls(errors.prd_qty)}
              />
              {(() => {
                const kg = qtyKg(form.gweight, form.prd_qty);
                const fromBin = inputStockQty != null && inputStockQty > 0;
                if (!fromBin && kg == null) return null;
                return (
                  <p className="text-[10px] font-semibold tabular-nums text-slate-500 leading-tight">
                    {fromBin ? <>From input bin: {inputStockQty}</> : null}
                    {fromBin && kg != null ? <span className="text-slate-300"> · </span> : null}
                    {kg != null ? <span className="text-indigo-500/80">{kg} kg</span> : null}
                  </p>
                );
              })()}
              <FieldErr msg={errors.prd_qty} />
            </div>
            <div className={`min-w-0 ${isPhone ? "space-y-0.5" : "space-y-1"}`}>
              <div className={`flex items-end ${isPhone ? "" : "min-h-[2.25rem]"}`}>
                <FormLabel>Lose Qty</FormLabel>
              </div>
              <input type="number" value={form.lose_qty} readOnly disabled tabIndex={-1} className={DIS_INP} />
              <KgHint gweight={form.gweight} qty={form.lose_qty} />
            </div>
            <div className={`min-w-0 ${isPhone ? "space-y-0.5" : "space-y-1"}`} data-field="rej_qty">
              <div className={`flex items-end ${isPhone ? "" : "min-h-[2.25rem]"}`}>
                <FormLabel required>Reject Qty</FormLabel>
              </div>
              <input
                type="number"
                min={0}
                value={form.rej_qty}
                onChange={(e) => set("rej_qty", e.target.value)}
                placeholder=""
                className={cls(errors.rej_qty)}
              />
              <KgHint gweight={form.gweight} qty={form.rej_qty} />
              <FieldErr msg={errors.rej_qty} />
            </div>
            <div className={`min-w-0 ${isPhone ? "space-y-0.5" : "space-y-1"}`}>
              <div className={`flex items-end ${isPhone ? "" : "min-h-[2.25rem]"}`}>
                <FormLabel>OK Qty</FormLabel>
              </div>
              <input type="number" value={form.ok_qty} readOnly disabled tabIndex={-1} className={DIS_INP} />
              <KgHint gweight={form.gweight} qty={form.ok_qty} />
            </div>
          </div>
        ) : null}

        {/* Output — just after Target row (START / MID only) */}
        {showQtyRow && canShowBinSection && outputEnabled ? (
          <div className="space-y-2" data-field="bin-out">
            <EntryBinPickPanel part="output" {...binPanelProps} />
            {!inputEnabled && isPhone ? <EntryBinPickPanel part="scan" {...binPanelProps} /> : null}
            {errors.bin && !inputEnabled ? <FieldErr msg={errors.bin} /> : null}
          </div>
        ) : null}

        {/* View: Output bins after qty (create MID order). */}
        {isView && viewBinGroups.outputs.length ? (
          <ViewBinSection title="Output bin" rows={viewBinGroups.outputs} gweight={form.gweight} />
        ) : null}

        {showQtyRow ? (
        <>
        <FormTextarea
          label="Remarks"
          labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
          rows={3}
          value={form.remark}
          onChange={(e) => set("remark", e.target.value)}
          placeholder="Optional notes"
        />

        {showCoilPick && !isView ? (
          <EntryCoilPickPanel
            open={open}
            saving={saving}
            jc={form.jc}
            docno={editData?.docno}
            coils={selectedCoils}
            cameraOn={cameraOn}
            onToggleCamera={() => {
              if (cameraOn) setCameraOn(false);
              else {
                qrDecodeTargetRef.current = "coil";
                setBinCameraOn(true);
              }
            }}
            onRegisterScanHandler={(fn) => {
              coilScanRef.current = fn;
            }}
            onCoilsChange={(list) => {
              setSelectedCoils((prev) => {
                const rows = typeof list === "function" ? list(prev) : Array.isArray(list) ? list : [];
                setForm((f) => ({
                  ...f,
                  coil_no_uid: rows.map((c) => c.coil_no_uid).filter(Boolean).join(","),
                }));
                return rows;
              });
            }}
            onScanSuccess={(uid, label) => {
              showScanSuccess(`coil-${uid}`, label || uid, 2000);
              void playScanSuccessBeep();
            }}
            onScanError={(msg) => showScanToast("error", "coil-scan", msg, 4500)}
          />
        ) : null}
        {showCoilPick && isView && coilUidListFromEntry(editData || form).length ? (
          <div className="space-y-1">
            <FormLabel>RM Coil</FormLabel>
            <input readOnly disabled className={DIS_INP} value={coilUidListFromEntry(editData || form).join(", ")} />
          </div>
        ) : null}

        {/* Breakdown = reverse target: (loose/cavity)×cycle — hover shows formula + example */}
        <div className="relative inline-flex items-center gap-1.5 group/bd">
          <FormLabel>
            <span className="cursor-help">
              Breakdown:{" "}
              <span className="font-semibold text-indigo-600 border-b border-dotted border-indigo-300">{breakdownLabel}</span>
            </span>
          </FormLabel>
          <Info size={13} className="text-indigo-400 group-hover/bd:text-indigo-600" aria-hidden />
          <div
            role="tooltip"
            className="pointer-events-none absolute bottom-full left-0 z-50 mb-2 w-[18.5rem] rounded-xl border border-slate-200 bg-white p-3 text-left shadow-lg opacity-0 transition-opacity duration-150 group-hover/bd:opacity-100"
          >
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Formula</p>
            <p className="mt-1 font-mono text-[12px] font-semibold text-slate-800">
              (lose ÷ cavity) × cycle
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Lost time for shortfall (lose) pcs vs target.</p>

            <div className="mt-2.5 rounded-lg bg-slate-50 px-2.5 py-2">
              <p className="text-[10px] font-bold uppercase text-slate-400">This entry</p>
              <p className="mt-1 font-mono text-[11px] text-slate-700">{breakdownTip.liveLine}</p>
              {breakdownTip.hasLive ? (
                <p className="mt-0.5 text-[10px] text-slate-500">
                  lose {breakdownTip.lose} · cavity {breakdownTip.cav} · cycle {breakdownTip.cyc}s
                </p>
              ) : null}
            </div>

            <div className="mt-2 rounded-lg border border-indigo-100 bg-indigo-50/60 px-2.5 py-2">
              <p className="text-[10px] font-bold uppercase text-indigo-500">Example</p>
              <p className="mt-1 text-[11px] text-slate-700">
                lose <span className="font-mono font-semibold">30</span>, cavity{" "}
                <span className="font-mono font-semibold">150</span>, cycle{" "}
                <span className="font-mono font-semibold">60</span>s
              </p>
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-indigo-700">
                (30 ÷ 150) × 60 = 12 sec
              </p>
            </div>
          </div>
        </div>
        </>
        ) : null}

        {!isView ? (
          <ModuleSopAcknowledgment ref={sopAckRef} key={`${open}-${sopAction}`} moduleSlug={MODULE} permissionType={sopAction} isOpen={open} />
        ) : null}
      </div>

      {isPhone ? (
        <QrScannerOverlay
          open={cameraOn}
          onClose={() => setCameraOn(false)}
          readerId={PHONE_SCANNER_ID}
          hint={phoneScanHint}
          torchSupported={torchSupported}
          torchOn={torchOn}
          onToggleTorch={toggleTorch}
          allowDesktop
        />
      ) : null}
      {isPhone || needsBinFlow ? (
        <Snackbar
          open={snackbar.open}
          variant={snackbar.variant}
          title={snackbar.title}
          message={snackbar.message}
          duration={snackbar.duration}
          onClose={closeSnackbar}
        />
      ) : null}
    </Drawer>
  );
}
