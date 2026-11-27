"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import dayjs from "dayjs";
import { AlertCircle, CameraOff, Loader2, MessageSquareQuote, QrCode, ScanLine, X } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import Snackbar from "@/ui/primitives/Snackbar";
import { FormLabel, ERR_INPUT, OK_INPUT } from "@/ui/common/Constants";
import DateTimePicker, { addDaysYmd, isOvernightHm, toHm, toTimeSql } from "@/ui/common/date/DateTimePicker";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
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
import { PROCESS_STAGE, stageMeta } from "@/apps/engineering/modules/process-master/processStages";
import { binModeForStage, binModeLabel, binScanFieldLabel, resolveMachineFromScan } from "./phoneEntryHelpers";
import { applySplitQtyToBins, assertBinFreeForJc, assertEntryBinQtys, assertStartBinHasQty, binQtyDisplayRows,
  buildProdEntryBinFlow, entryBinQtyMismatch, formatEntryBinField, primaryBinOkSum } from "./entryBinLedger";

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
 *   QC picker: only exact dept "QC" (not "QC - SORTING") gets violet.
 */
const normDept = (v) => String(v || "").trim().toLowerCase();
const opOptionClassName = (item, processDept) =>
  processDept && normDept(item?.deptname) === normDept(processDept) ? "!bg-sky-100 !text-sky-900 font-semibold" : "";
const qcOptionClassName = (item) => (normDept(item?.deptname) === "qc" ? "!bg-violet-50" : "");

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
const planLineForRunProc = (plan, { prevRunProc, runProc }) => {
  const rows = Array.isArray(plan) ? plan : [];
  const run = num(runProc);
  const prevStage = Number(rows.find((r) => Number(r.proccode) === num(prevRunProc))?.stage_no);
  // Prefer exact next stage matching the process we will run; else any row with that process.
  const line =
    (Number.isFinite(prevStage)
      ? rows.find((r) => Number(r.stage_no) === prevStage + 1 && Number(r.proccode) === run) ||
        rows.find((r) => Number(r.stage_no) === prevStage + 1)
      : null) ||
    rows.find((r) => Number(r.proccode) === run) ||
    null;
  const stage = Number(line?.stage_no);
  const next_proc = Number.isFinite(stage) ? num(rows.find((r) => Number(r.stage_no) === stage + 1)?.proccode) : null;
  return { line, next_proc, mac: num(line?.maccode) };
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
const dateBounds = (days) => {
  const max = today();
  const d = Number(days);
  return { min: d > 0 ? dayjs().subtract(d - 1, "day").format("YYYY-MM-DD") : "", max };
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
  return {
    itemdcode,
    item_code,
    item_desc,
    label: item_code ? `${item_code}${item_desc ? ` - ${item_desc}` : ""}` : String(itemdcode || ""),
  };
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
  machine: null,
  run_proc: null,
  next_proc: null,
  operator_id: "",
  operator: "",
  qc_person_id: "",
  qc_person: "",
  start_time: "",
  end_time: "",
  cavity: "",
  cycle: "",
  industry_4_0: "",
  target_qty: "",
  prd_qty: "",
  loose_qty: "",
  rej_qty: "",
  ok_qty: "",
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
 *   loose    = target − produce          // shortfall vs target
 *   ok       = produce − reject
 *
 * BREAKDOWN (reverse of target — lost time for loose pcs):
 *   breakdown_sec = (loose / cavity) × cycle
 *
 *   Example: loose 30, cavity 150, cycle 60
 *     breakdown = (30 / 150) × 60 = 12 sec
 *
 * Cavity/cycle come from machine when machine is picked; hours from shifts[].hours for form.shift.
 */
function applyQty(f, shiftHours) {
  const cav = Number(String(f.cavity ?? "").replace(/,/g, ""));
  const cyc = Number(f.cycle);
  const hrs = Number(shiftHours);
  const target = cav > 0 && cyc > 0 && hrs > 0 ? Math.floor((hrs * 3600) / cyc) * cav : Number(f.target_qty) || 0;
  const rawPrd = qtyOrZero(f.prd_qty);
  const rawRej = qtyOrZero(f.rej_qty);
  const produce = Math.min(Math.max(0, rawPrd ?? 0), target || Infinity);
  const reject = Math.min(Math.max(0, rawRej ?? 0), produce);
  const prdBlank = f.prd_qty === "";
  const rejBlank = f.rej_qty === "";
  return {
    ...f,
    target_qty: target || "",
    prd_qty: prdBlank ? "" : produce,
    loose_qty: prdBlank ? "" : Math.max(0, (target || 0) - produce),
    rej_qty: rejBlank ? "" : reject,
    ok_qty: prdBlank && rejBlank ? "" : Math.max(0, produce - reject),
  };
}

/** Reverse target: lost seconds for shortfall pcs. (loose / cavity) × cycle */
function breakdownSec(f) {
  const cav = Number(String(f?.cavity ?? "").replace(/,/g, ""));
  const cyc = Number(f?.cycle);
  const loose = Number(f?.loose_qty) || 0;
  if (!(cav > 0) || !(cyc > 0) || !(loose > 0)) return 0;
  return (loose / cav) * cyc;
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

/** TIMESTAMP / TIME → { ymd, hm } */
function splitDt(v, fallbackYmd = "") {
  const s = String(v || "").trim().replace("T", " ");
  const m = s.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
  if (m) return { ymd: m[1], hm: m[2] };
  return { ymd: String(fallbackYmd).slice(0, 10), hm: toHm(s) };
}

function qtyField(v) {
  return v != null && v !== "" ? v : "";
}

function toForm(row) {
  const docdt = row ? String(row.docdt || "").slice(0, 10) : today();
  const start = splitDt(row?.shift_start ?? row?.start_time, row?.start_dt || docdt);
  const end = splitDt(row?.shift_end ?? row?.end_time, row?.end_dt || start.ymd || docdt);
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
    jc: row.jc || "",
    itemdcode: num(row.itemdcode),
    item_label: row.item_label || "",
    machine: num(row.machine),
    run_proc: num(row.run_proc),
    next_proc: num(row.next_proc),
    operator_id: row.operator_id || "",
    operator: row.operator || "",
    qc_person_id: row.qc_person_id || "",
    qc_person: row.qc_person || "",
    cavity: row.cavity ?? "",
    cycle: row.cycle ?? "",
    industry_4_0: row.industry_4_0 || "",
    target_qty: row.target_qty ?? "",
    prd_qty: qtyField(row.prd_qty),
    loose_qty: qtyField(row.loose_qty),
    rej_qty: qtyField(row.rej_qty),
    ok_qty: qtyField(row.ok_qty),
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

const shiftOptionLabel = (s) => s?.code || `S${s?.id || "?"}`;

function mapJc(r) {
  const pjobcardno = String(r.pjobcardno || "").trim();
  const item_code = String(r.item_code || "").trim();
  const item_desc = String(r.item_desc || "").trim();
  const items = (Array.isArray(r.items) ? r.items : []).map(mapItem).filter((x) => x.itemdcode);
  if (!items.length && num(r.itemdcode)) items.push(mapItem({ itemdcode: r.itemdcode, item_code, item_desc }));
  return {
    pjobcardno,
    itemdcode: num(r.itemdcode),
    item_code,
    item_desc,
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
  const [jcMachines, setJcMachines] = useState([]);
  const [jcItems, setJcItems] = useState([]);
  const [machineJcList, setMachineJcList] = useState([]);
  const [manpowerOps, setManpowerOps] = useState([]);
  const [overnight, setOvernight] = useState(false);
  const [runProcDept, setRunProcDept] = useState("");
  const [runProcLabel, setRunProcLabel] = useState("");
  const [nextProcLabel, setNextProcLabel] = useState("");
  const [qcEmpCode, setQcEmpCode] = useState(null);
  const [prodNo, setProdNo] = useState("");
  const [loadingProdNo, setLoadingProdNo] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [scanningMachine, setScanningMachine] = useState(false);
  const [machineLabel, setMachineLabel] = useState("");
  const [procStage, setProcStage] = useState(PROCESS_STAGE.MID);
  /** Input = start_bin · Output = end_bin (multi allowed). */
  const [inputBins, setInputBins] = useState([]);
  const [outputBins, setOutputBins] = useState([]);
  /** Assign setup bins for this JC+machine — pick instead of scan when already linked. */
  const [linkedStarts, setLinkedStarts] = useState([]);
  const [linkedEnds, setLinkedEnds] = useState([]);
  const [linkedPairs, setLinkedPairs] = useState([]);
  /** View mode: bin ledger lines for this entry (code + qty). */
  const [viewBinLines, setViewBinLines] = useState([]);
  /** Phone scan target: machine | start_bin | end_bin */
  const [phoneScanTarget, setPhoneScanTarget] = useState("machine");
  const [snackbar, setSnackbar] = useState(INITIAL_SNACK);
  const jcCacheRef = useRef(null);
  const jcPlanRef = useRef([]);
  const sopAckRef = useRef(null);
  const formRef = useRef(null);
  const lastProdNoRef = useRef("");
  const machineScanRef = useRef(async () => {});
  const toastRef = useRef({});
  const scanBusyRef = useRef(false);
  const inputBinsRef = useRef([]);
  const outputBinsRef = useRef([]);

  const closeSnackbar = useCallback(() => setSnackbar((s) => ({ ...s, open: false })), []);
  const { showScanToast, showScanSuccess } = useScanSnackbarActions(setSnackbar, toastRef);
  const { laserScan, keyboardType, showPhoneQr } = useDeviceScanSettings();
  const showLaser = laserScan || isLaserScanEnabled();
  /** Create bins after machine+JC. Laptop: Machine ↔ JC either order. Phone: machine first. */
  const needsBinFlow = !isExisting;
  const hasMachine = Number(form.machine) > 0;
  const hasJc = Boolean(String(form.jc || "").trim());
  const showAfterMachine = hasMachine; // cavity / cycle only after machine
  /** Laptop (+ edit/view): JC always visible. Phone: JC after machine scan. */
  const showJcField = isExisting || !isPhone || hasMachine;
  const showAfterJc = hasJc;
  const binMode = binModeForStage(procStage);
  const binsReady =
    !needsBinFlow ||
    (binMode === "assign" && outputBins.length > 0) ||
    (binMode === "relieve" && inputBins.length > 0) ||
    (binMode === "transfer" && inputBins.length > 0 && outputBins.length === inputBins.length);
  const showAfterBins = isExisting || binsReady;
  const entryOkQty = Math.max(0, (qtyOrZero(form.prd_qty) ?? 0) - (qtyOrZero(form.rej_qty) ?? 0));
  const binOkSum = primaryBinOkSum(binMode, inputBins, outputBins);
  const binOkMismatch =
    needsBinFlow && binsReady && entryBinQtyMismatch(binMode, inputBins, outputBins, entryOkQty);
  const showBinQtyInputs = showAfterBins && entryOkQty > 0;
  const viewBinRows = useMemo(
    () => (isView ? binQtyDisplayRows(editData?.bin, viewBinLines) : []),
    [isView, editData?.bin, viewBinLines]
  );
  const canShowBinSection = needsBinFlow && hasMachine && hasJc;
  /** Laptop always types bin code; phone follows device scan settings. */
  const showBinTypeInput = !isPhone || keyboardType;

  useEffect(() => {
    inputBinsRef.current = inputBins;
  }, [inputBins]);
  useEffect(() => {
    outputBinsRef.current = outputBins;
  }, [outputBins]);

  /** Equal-split OK qty across bins when produce/reject or bin count changes. */
  useEffect(() => {
    if (!needsBinFlow) return;
    const prd = qtyOrZero(form.prd_qty);
    const rej = qtyOrZero(form.rej_qty);
    if (prd == null || rej == null) return;
    const ok = Math.max(0, prd - rej);
    if (!(ok > 0)) return;
    if (binMode === "assign" || binMode === "transfer") {
      setOutputBins((prev) => (prev.length ? applySplitQtyToBins(prev, ok) : prev));
    }
    if (binMode === "relieve" || binMode === "transfer") {
      setInputBins((prev) => (prev.length ? applySplitQtyToBins(prev, ok) : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsBinFlow, binMode, form.prd_qty, form.rej_qty, inputBins.length, outputBins.length]);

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

  const breakdownLabel = useMemo(() => fmtBreakdown(breakdownSec(form)), [form.cavity, form.cycle, form.loose_qty]);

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
    setLinkedStarts([]);
    setLinkedEnds([]);
    setLinkedPairs([]);
    setViewBinLines([]);
    setPhoneScanTarget("machine");
    lastProdNoRef.current = "";
    jcCacheRef.current = null;
    jcPlanRef.current = [];
    let alive = true;
    entryService
      .getShifts()
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setShifts(list);
        if (!isExisting) {
          // Only real Shift Master rows — no fake S1. Empty master → leave shift blank.
          const s = list[0];
          if (!s) {
            setOvernight(false);
            setForm((f) => ({ ...f, shift: null }));
            return;
          }
          setOvernight(!!s.overnight);
          setForm((f) => {
            const startDt = f.start_dt || f.docdt || today();
            return {
              ...f,
              shift: Number(s.id) >= 1 ? Number(s.id) : null,
              start_time: toHm(s.start_time) || f.start_time,
              end_time: toHm(s.end_time) || f.end_time,
              start_dt: startDt,
              end_dt: s.overnight ? addDaysYmd(startDt, 1) : startDt,
            };
          });
        } else if (editData?.shift != null) {
          setOvernight(!!list.find((x) => Number(x.id) === Number(editData.shift))?.overnight);
        }
      })
      .catch(() => alive && setShifts([]));
    return () => {
      alive = false;
    };
  }, [open, isExisting, editData?.docno, dateRange.min, dateRange.max, isPhone]);

  useEffect(() => {
    if (!open || isView) return;
    setForm((f) => {
      const n = applyQty(f, shiftHours);
      return ["target_qty", "prd_qty", "loose_qty", "rej_qty", "ok_qty"].every((k) => String(f[k]) === String(n[k])) ? f : n;
    });
  }, [open, isView, form.cavity, form.cycle, form.prd_qty, form.rej_qty, shiftHours]);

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

  useEffect(() => {
    if (!open || !isExisting) return;
    const mac = num(editData?.machine);
    const docdt = String(editData?.docdt || "").slice(0, 10);
    const shift = Number(editData?.shift) || 1;
    let alive = true;
    (async () => {
      if (editData?.run_proc) await loadProcessDept(editData.run_proc);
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
          industry_4_0: String(m.industry_4_0 || f.industry_4_0 || "").trim(),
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
  }, [open, isExisting, editData?.docno]);

  const set = (key, val) => {
    if (isView) return;
    setForm((f) => {
      const next = { ...f, [key]: val };
      return ["prd_qty", "rej_qty", "cavity", "cycle", "target_qty"].includes(key) ? applyQty(next, shiftHours) : next;
    });
    clearErr(key);
  };

  const loadJc = async () => {
    if (jcCacheRef.current) return jcCacheRef.current;
    const res = await jobCardService.getRegister({ ...helper, approved: true, simple: true });
    jcCacheRef.current = (Array.isArray(res?.data) ? res.data : []).map(mapJc).filter((r) => r.pjobcardno);
    return jcCacheRef.current;
  };

  const loadPlan = async (jc) => {
    try {
      const res = await entryService.getJcPlan(jc);
      const plan = Array.isArray(res?.data) ? res.data : [];
      jcPlanRef.current = plan;
      setJcMachines([...new Set(plan.map((r) => Number(r.maccode)).filter((n) => n > 0))]);
      return plan;
    } catch {
      jcPlanRef.current = [];
      setJcMachines([]);
      return [];
    }
  };

  const onJc = async (val, row, { keepMachine = false } = {}) => {
    const jc = String(val || row?.pjobcardno || "").trim();
    if (!jc) {
      setJcItems([]);
      setJcMachines([]);
      jcPlanRef.current = [];
      if (!keepMachine) setRunProcDept("");
      setInputBins([]);
      setOutputBins([]);
      setProcStage(PROCESS_STAGE.MID);
      setForm((f) => ({
        ...f,
        jc: "",
        itemdcode: null,
        item_label: "",
        ...(keepMachine ? {} : { machine: null, cavity: "", cycle: "", industry_4_0: "", run_proc: null, next_proc: null }),
      }));
      clearErr("jc");
      return;
    }
    const hit = Array.isArray(row?.items) ? row : (await loadJc()).find((r) => r.pjobcardno === jc) || row;
    const items = Array.isArray(hit?.items) ? hit.items : [];
    const prime = items.find((x) => Number(x.itemdcode) === Number(hit?.itemdcode)) || items[0] || null;
    setJcItems(items);
    setForm((f) => ({
      ...f,
      jc,
      itemdcode: num(prime?.itemdcode) || num(hit?.itemdcode),
      item_label: prime?.label || hit?.item_label || "",
      ...(keepMachine ? {} : { machine: null, cavity: "", cycle: "", industry_4_0: "", run_proc: null, next_proc: null }),
    }));
    if (!keepMachine) {
      setRunProcDept("");
      setMachineJcList([]);
    }
    clearErr("jc");
    const plan = await loadPlan(jc);
    // Machine→JC path: parent onMachine finishes process/stage sync (form.machine may not be set yet)
    if (keepMachine) {
      const mac = Number(form.machine) > 0 ? Number(form.machine) : null;
      if (mac && needsBinFlow) await syncPhoneAfterJc(jc, mac);
      return;
    }
    // JC-first: 1 plan machine → auto; multiple → pick (dropdown filtered by jcMachines)
    const macs = [...new Set((plan || []).map((r) => Number(r.maccode)).filter((n) => n > 0))];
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

  /** Keep start/end dates on the same calendar day as docdt (plan_date). */
  const applyManpowerShiftPatch = (f, { ops, shift, shiftMeta }) => {
    const startDt = String(f.docdt || f.start_dt || today()).slice(0, 10);
    const isOn = !!shiftMeta?.overnight;
    return {
      ...f,
      docdt: startDt,
      start_dt: startDt,
      end_dt: clampEndYmd(startDt, isOn ? addDaysYmd(startDt, 1) : startDt),
      ...(shiftMeta
        ? {
            shift: Number(shift),
            start_time: toHm(shiftMeta.start_time) || f.start_time,
            end_time: toHm(shiftMeta.end_time) || f.end_time,
          }
        : {}),
      ...opsToFields(ops),
    };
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

  /** After JC + machine: resolve run/next from plan, then process stage for bins. */
  const syncPhoneAfterJc = async (jc, maccode) => {
    const plan = await loadPlan(jc);
    const mac = Number(maccode);
    const line = plan.find((r) => Number(r.maccode) === mac) || null;
    let run_proc = num(line?.proccode);
    let next_proc = null;
    const stageNo = Number(line?.stage_no);
    if (Number.isFinite(stageNo)) next_proc = num(plan.find((r) => Number(r.stage_no) === stageNo + 1)?.proccode);
    if (!(run_proc > 0)) {
      try {
        const m = (await machineMasterService.getViewById(mac, helper))?.data || {};
        run_proc = num(m.macproccode) || null;
      } catch {
        /* keep */
      }
    }
    setForm((f) => ({ ...f, run_proc, next_proc }));
    await loadProcessDept(run_proc);
    const stage = await loadProcStage(run_proc);
    resetPhoneBins(stage);
    if (needsBinFlow) await applyLinkedSetupBins(jc, mac, stage);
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
      const [run, next] = await Promise.all([labelOf(form.run_proc), labelOf(form.next_proc)]);
      if (!alive) return;
      setRunProcLabel(run);
      setNextProcLabel(next);
    })();
    return () => {
      alive = false;
    };
  }, [form.run_proc, form.next_proc, helper]);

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

  const fetchQcEmployees = async (p = {}) => fetchEmployees(p, "QC");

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
        industry_4_0: "",
        run_proc: null,
        next_proc: null,
        operator_id: "",
        operator: "",
        jc: "",
        itemdcode: null,
        item_label: "",
      }));
      setJcItems([]);
      return;
    }

    const docdt = String(form.docdt || "").slice(0, 10);
    if (!docdt) {
      toast.info("Select a date first.");
      return;
    }

    let m = row || {};
    /** Always resolve full helper row (cavity / cycle / industry_4_0). */
    try {
      m = { ...m, ...((await machineMasterService.getViewById(maccode, helper))?.data || {}) };
    } catch {
      /* keep list row */
    }

    // preferJc = JC-first auto-machine (form.jc may not have flushed yet)
    let linkedJc = String(preferJc || form.jc || "").trim();
    try {
      const nos = ((await entryService.getJcsByMachine(maccode))?.data || [])
        .map((r) => String(r.pjobcardno || "").trim())
        .filter(Boolean);
      setMachineJcList(nos);
      if (!linkedJc) {
        if (!nos.length) toast.info("No job card linked to this machine.");
        else if (nos.length === 1) {
          linkedJc = nos[0];
          await onJc(nos[0], null, { keepMachine: true });
        } else toast.info("Multiple job cards — pick one");
      } else if (nos.length && !nos.includes(linkedJc)) {
        toast.info("This JC is not linked to the machine — pick again.");
      }
    } catch {
      setMachineJcList([]);
      if (!linkedJc) toast.info("No job card linked to this machine.");
    }

    // Same process resolve either path: plan line for this mac → run_proc / next_proc / stage
    const plan = jcPlanRef.current || [];
    const line = plan.find((r) => Number(r.maccode) === Number(maccode));
    let run_proc = num(line?.proccode) || num(m.macproccode);
    let next_proc = null;
    const stage = Number(line?.stage_no);
    if (Number.isFinite(stage)) next_proc = num(plan.find((r) => Number(r.stage_no) === stage + 1)?.proccode);

    const mp = await loadManpowerOps(maccode, docdt, form.shift, { tryAllShifts: true });
    if (mp.shiftMeta) setOvernight(!!mp.shiftMeta.overnight);

    setMachineLabel(macLabel(m, maccode));
    setForm((f) => ({
      ...applyManpowerShiftPatch({ ...f, docdt }, mp),
      machine: Number(maccode),
      cavity: m.cavity != null && m.cavity !== "" ? String(m.cavity) : "",
      cycle: num(m.maccycletime) || "",
      industry_4_0: String(m.industry_4_0 || "").trim(),
      run_proc,
      next_proc,
      ...(linkedJc ? { jc: linkedJc } : {}),
    }));
    clearErr("machine");
    await loadProcessDept(run_proc);
    // One place for stage + bin mode (Machine→JC and JC→Machine)
    if (needsBinFlow && linkedJc) await syncPhoneAfterJc(linkedJc, maccode);
  };

  const processPhoneScan = useCallback(
    async (rawInput) => {
      if (!rawInput || scanBusyRef.current || saving) return;
      // Phone: machine QR first. Laptop: machine is dropdown — only bin codes here.
      const wantMachine = isPhone && (phoneScanTarget === "machine" || !Number(form.machine));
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
          await onMachine(macRow.maccode, macRow);
          showScanSuccess(`mac-${macRow.maccode}`, macRow.macno || String(macRow.maccode), 2000);
          void playScanSuccessBeep();
          return;
        }

        const { normalizedRaw, lookupKey, valid } = parseBinScanForApi(rawInput);
        if (!valid) throw new Error("Invalid bin code.");
        const res = await entryService.scanBin(lookupKey || normalizedRaw);
        if (res?.success === false) throw new Error(res?.message || "Bin scan failed.");
        const bin = res?.data;
        if (!bin?.id) throw new Error("Bin not found.");

        const mode = binModeForStage(procStage);
        const jcNo = String(form.jc || "").trim();
        if (!jcNo) throw new Error("Select job card first.");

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
          assertBinFreeForJc(bin, jcNo, "output");
          pushUnique(outputBinsRef, setOutputBins, bin, "Output");
          return;
        }
        if (mode === "relieve") {
          assertBinFreeForJc(bin, jcNo, "input");
          assertStartBinHasQty(bin);
          pushUnique(inputBinsRef, setInputBins, bin, "Input");
          return;
        }
        // MID: append Input or Output based on scan target (multi)
        if (phoneScanTarget !== "end_bin") {
          assertBinFreeForJc(bin, jcNo, "input");
          assertStartBinHasQty(bin);
          pushUnique(inputBinsRef, setInputBins, bin, "Input");
          setPhoneScanTarget("end_bin");
          return;
        }
        if ((inputBinsRef.current || []).some((b) => Number(b.id) === Number(bin.id))) {
          showScanToast("error", "same-bin", "Output bin must be different from Input.", 2000);
          return;
        }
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
    [isPhone, needsBinFlow, saving, helper, phoneScanTarget, form.machine, procStage, showScanSuccess, showScanToast, form.docdt, form.shift, form.jc]
  );

  useEffect(() => {
    machineScanRef.current = processPhoneScan;
  }, [processPhoneScan]);

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: cameraOn && isPhone,
    elementId: PHONE_SCANNER_ID,
    onDecoded: (raw) => {
      setCameraOn(false);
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
    setPhoneScanTarget(binMode === "assign" ? "end_bin" : "end_bin");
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
  const setBinQty = (side, id, qty) => {
    const n = Math.max(0, Math.floor(Number(qty) || 0));
    if (side === "in") {
      setInputBins((prev) => prev.map((b) => (Number(b.id) === Number(id) ? { ...b, ok_qty: n } : b)));
    } else {
      setOutputBins((prev) => prev.map((b) => (Number(b.id) === Number(id) ? { ...b, ok_qty: n } : b)));
    }
    if (errors.bin) clearErr("bin");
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

      const { line, next_proc, mac: planMac } = planLineForRunProc(await loadPlan(jc), {
        prevRunProc: row.run_proc,
        runProc: run_proc,
      });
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
          ? await loadManpowerOps(mac, docdt, form.shift, { tryAllShifts: true, notifyEmpty: false })
          : { ops: [], shift: form.shift, shiftMeta: null };
      if (mp.shiftMeta) setOvernight(!!mp.shiftMeta.overnight);
      if (!(mac > 0)) setManpowerOps([]);

      setForm((f) => ({
        ...applyManpowerShiftPatch(
          {
            ...f,
            dept: deptCode(row.dept ?? f.dept),
            jc,
            itemdcode: num(itemHit?.itemdcode) || num(row.itemdcode),
            item_label: itemHit?.label || hit?.item_label || "",
            machine: mac > 0 ? mac : null,
            cavity: m.cavity != null && m.cavity !== "" ? String(m.cavity) : "",
            cycle: num(m.maccycletime) || "",
            industry_4_0: String(m.industry_4_0 || "").trim(),
            run_proc,
            next_proc,
            // Fresh qty / QC — do not copy from previous entry.
            prd_qty: "",
            rej_qty: "",
            loose_qty: "",
            ok_qty: "",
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
    const isOn = !!s?.overnight;
    setOvernight(isOn);
    const mac = form.machine;
    const docdt = String(form.docdt || "").slice(0, 10);
    setForm((f) => {
      const startDt = String(f.docdt || f.start_dt || today()).slice(0, 10);
      return {
        ...f,
        shift: Number(shiftId),
        start_time: toHm(s?.start_time) || f.start_time,
        end_time: toHm(s?.end_time) || f.end_time,
        start_dt: startDt,
        end_dt: clampEndYmd(startDt, isOn ? addDaysYmd(startDt, 1) : startDt),
      };
    });
    clearErr("shift");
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
        const stock = inputBins.reduce((s, b) => s + (Number(b.qty) || 0), 0);
        if (okQty > 0 && stock < okQty) {
          e.bin = `Input bins have only ${stock}; need OK qty ${okQty}.`;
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
    return e;
  };

  const save = async () => {
    if (isView) return;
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
      const startDay = String(form.docdt || "").slice(0, 10);
      const startHm = toHm(form.start_time);
      const endHm = toHm(form.end_time);
      let endDay = String(form.end_dt || startDay).slice(0, 10);
      if (startHm && endHm && endHm <= startHm && endDay === startDay) endDay = addDaysYmd(startDay, 1);
      const body = {
        // Dept UI hidden — always Production until SHOW_DEPT_FIELD is on.
        dept: SHOW_DEPT_FIELD ? deptCode(form.dept) : DEFAULT_DEPT,
        jc: form.jc || null,
        itemdcode: form.itemdcode || null,
        docdt: startDay,
        shift: Number(form.shift),
        start_dt: startDay,
        end_dt: endDay,
        shift_start: toTsSql(startDay, startHm),
        shift_end: toTsSql(endDay, endHm),
        run_proc: form.run_proc || null,
        next_proc: form.next_proc || null,
        operator_id: form.operator_id || null,
        operator: form.operator || null,
        qc_person_id: form.qc_person_id || qcEmpCode || null,
        qc_person: form.qc_person || null,
        machine: Number(form.machine),
        cavity: form.cavity || null,
        cycle: form.cycle === "" ? null : Number(form.cycle),
        target_qty: target,
        prd_qty: prd,
        loose_qty: Math.max(0, target - prd),
        rej_qty: rej,
        ok_qty: Math.max(0, prd - rej),
        bin: needsBinFlow ? formatEntryBinField(binMode, inputBins, outputBins) : null,
        remark: form.remark || null,
      };

      // Create: bin_flow with entry — validate before save so entry is not orphaned
      if (!isEdit && needsBinFlow) {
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
        await entryService.update(editData.docno, body);
      } else {
        const created = await entryService.create(body);
        if (created?.success === false) throw new Error(created?.message || "Entry create failed.");
        if (created?.bin_ok === false) {
          throw new Error(created?.message || "Entry saved, but bin failed.");
        }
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
      maxWidth={isPhone ? "max-w-md" : "max-w-4xl"}
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" className={IMS_DRAWER_BTN_CANCEL} onClick={onClose} disabled={saving}>
            {isView ? "Close" : "Cancel"}
          </button>
          {!isView ? (
            <button type="button" className={IMS_DRAWER_BTN_PRIMARY} onClick={save} disabled={saving || (needsBinFlow && !showAfterBins) || binOkMismatch}>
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

        {/* Laptop: Date · Shift · Start · End one row; phone stacks */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                const isOn = !!s?.overnight;
                setOvernight(isOn);
                setForm((f) => ({
                  ...f,
                  docdt,
                  start_dt: docdt,
                  end_dt: clampEndYmd(docdt, isOn ? addDaysYmd(docdt, 1) : docdt),
                }));
                clearErr("docdt");
                if (Number(form.machine) > 0 && docdt) {
                  const mp = await loadManpowerOps(form.machine, docdt, form.shift, { tryAllShifts: true });
                  if (mp.shiftMeta) setOvernight(!!mp.shiftMeta.overnight);
                  setForm((f) => applyManpowerShiftPatch({ ...f, docdt, start_dt: docdt }, mp));
                }
              }}
              className={`${cls(errors.docdt)} appearance-auto`}
            />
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
            <DateTimePicker
              valueYmd={form.docdt || form.start_dt}
              valueHm={form.start_time}
              onChange={onStartAt}
              min={form.docdt ? `${form.docdt}T00:00` : undefined}
              max={form.docdt ? `${form.docdt}T23:59` : undefined}
              className={cls(errors.start_dt)}
            />
            <FieldErr msg={errors.start_dt} />
          </div>
          <div className="space-y-1 min-w-0" data-field="end_dt">
            <FormLabel required>End Time</FormLabel>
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
            <FieldErr msg={errors.end_dt} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          <div className="space-y-3 min-w-0">
            <div className="space-y-1 min-w-0" data-field="machine">
              {isPhone ? (
                form.machine ? (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Machine <span className="text-rose-500">*</span>
                    </span>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                      <p className="text-sm font-mono font-bold text-slate-800 truncate">{machineLabel || form.machine}</p>
                      <button
                        type="button"
                        className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold uppercase text-rose-500"
                        onClick={() => void onMachine(null)}
                      >
                        <X size={12} /> Clear
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Machine <span className="text-rose-500">*</span>
                    </span>
                    <div className="flex items-end gap-2">
                      <div className="flex-1 space-y-1.5">
                        {showLaser && (
                          <LaserScanField
                            active={open && showLaser && !saving}
                            onScanned={(v) => void processPhoneScan(v)}
                            requireArmButton={false}
                          />
                        )}
                        {keyboardType && (
                          <div className="relative">
                            <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400" />
                            <ScanEnterInput
                              placeholder="Scan or type machine…"
                              onEnter={(v) => void processPhoneScan(v)}
                              className="w-full h-11 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                            />
                          </div>
                        )}
                        {!showLaser && !keyboardType && (
                          <p className="text-xs text-slate-500">Enable scanner in Settings, or use camera.</p>
                        )}
                      </div>
                      {showPhoneQr ? (
                        <button
                          type="button"
                          disabled={saving || scanningMachine}
                          onClick={() => {
                            if (cameraOn) {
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
                          }}
                          className={`w-12 h-11 shrink-0 rounded-xl border flex items-center justify-center disabled:opacity-40 ${
                            cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-indigo-600 border-indigo-700 text-white"
                          }`}
                          title="Camera QR"
                        >
                          {cameraOn ? <CameraOff size={20} /> : scanningMachine ? <Loader2 size={18} className="animate-spin" /> : <QrCode size={20} />}
                        </button>
                      ) : null}
                    </div>
                  </div>
                )
              ) : (
                <SearchableSelect
                  label="Machine"
                  required
                  placeholder="Select machine..."
                  value={form.machine}
                  onChange={onMachine}
                  dataKey="maccode"
                  labelKey="label"
                  labelOnlyDisplay
                  fetchService={async (p) => {
                    const res = await machineMasterService.getViews({ ...p, ...helper, filters: { approved: true } });
                    let data = (Array.isArray(res?.data) ? res.data : []).map((m) => ({ ...m, label: macLabel(m) }));
                    if (form.jc && jcMachines.length) data = data.filter((m) => jcMachines.includes(Number(m.maccode)));
                    return { data, total: data.length };
                  }}
                  getByIdService={async (id) => {
                    const m = (await machineMasterService.getViewById(id, helper))?.data || { maccode: id };
                    return { ...m, label: macLabel(m, id) };
                  }}
                />
              )}
              <FieldErr msg={errors.machine} />
            </div>
            {showAfterMachine ? (
              <div className="grid grid-cols-3 gap-2 min-w-0">
                <div className="space-y-1 min-w-0">
                  <FormLabel>Cavity</FormLabel>
                  <input value={form.cavity} readOnly disabled className={DIS_INP} />
                </div>
                <div className="space-y-1 min-w-0">
                  <FormLabel>Cycle (sec)</FormLabel>
                  <input type="number" value={form.cycle} readOnly disabled className={DIS_INP} />
                </div>
                <div className="space-y-1 min-w-0">
                  <FormLabel>Industry 4.0</FormLabel>
                  <input
                    value={form.industry_4_0 || "—"}
                    readOnly
                    disabled
                    title={form.industry_4_0 || undefined}
                    className={DIS_INP}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {showJcField ? (
          <div className="space-y-3 min-w-0">
            <div className="space-y-1 min-w-0" data-field="jc">
              {machineJcList.length > 1 && !form.jc ? (
                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Job card <span className="text-rose-500">*</span>
                  </span>
                  <p className="text-[11px] text-slate-500">Multiple job cards — pick one</p>
                  {machineJcList.map((no) => (
                    <button
                      key={no}
                      type="button"
                      onClick={() => void onJc(no, null, { keepMachine: true })}
                      className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400"
                    >
                      {no}
                    </button>
                  ))}
                </div>
              ) : (
                <SearchableSelect
                  label="Job Card"
                  required
                  placeholder="Search job card..."
                  value={form.jc || null}
                  onChange={(val, row) => void onJc(val, row, { keepMachine: Number(form.machine) > 0 })}
                  dataKey="pjobcardno"
                  labelKey="label"
                  subLabelKey="item_desc"
                  preserveApiOrder
                  fetchService={async ({ search = "" } = {}) => {
                    const q = String(search || "").trim().toLowerCase();
                    let data = await loadJc();
                    if (machineJcList.length) {
                      const allow = new Set(machineJcList);
                      data = data.filter((r) => allow.has(String(r.pjobcardno)));
                    }
                    if (q) data = data.filter((r) => [r.pjobcardno, r.item_code, r.item_desc, r.label].some((v) => String(v || "").toLowerCase().includes(q)));
                    return { data, total: data.length };
                  }}
                  getByIdService={async (id) => (await loadJc()).find((r) => r.pjobcardno === String(id)) || { pjobcardno: String(id), label: String(id) }}
                />
              )}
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
                    setForm((f) => ({
                      ...f,
                      itemdcode: num(id),
                      item_label: row?.label || [row?.item_code, row?.item_desc].filter(Boolean).join(" - "),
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

        {/* Process (START/MID/END) separate from which bin to scan */}
        {isView ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 space-y-1.5">
            <p className="text-[10px] font-bold uppercase text-slate-400">Bin</p>
            {viewBinRows.length ? (
              viewBinRows.map((row) => (
                <p key={`bin-${row.n}-${row.label}`} className="text-sm font-mono font-bold text-slate-800">
                  {row.label}
                  {row.qty != null ? ` · ${row.qty}` : ""}
                </p>
              ))
            ) : (
              <p className="text-[11px] text-slate-400">—</p>
            )}
          </div>
        ) : null}

        {canShowBinSection && showAfterJc ? (
          <div className="space-y-2" data-field="bin">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[11px] text-slate-600">
                Process <span className="font-bold text-slate-800">{processLabel}</span>
              </p>
              <p className="text-[11px] text-slate-500">
                Need <span className="font-semibold text-slate-700">{binModeLabel(binMode)}</span>
              </p>
            </div>

            {(binMode === "transfer" || binMode === "relieve") && inputBins.length ? (
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Input bin(s)</p>
                  <button type="button" disabled={saving} onClick={clearInputBins} className="shrink-0 text-[10px] font-bold uppercase text-rose-500 disabled:opacity-40">
                    Clear
                  </button>
                </div>
                {inputBins.map((b, idx) => (
                  <div key={b.id} className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase text-slate-400 w-12 shrink-0">Bin {idx + 1}</span>
                    <p className="flex-1 text-sm font-mono font-bold text-slate-800 truncate">
                      {b.code}
                      {Number(b.qty) > 0 ? <span className="ml-1 text-[10px] font-semibold text-slate-400">stock {b.qty}</span> : null}
                    </p>
                    {showBinQtyInputs ? (
                      <input
                        type="number"
                        min={0}
                        value={b.ok_qty ?? ""}
                        onChange={(e) => setBinQty("in", b.id, e.target.value)}
                        className={`w-20 h-8 rounded-lg border px-2 text-sm font-mono ${binOkMismatch ? "border-rose-400" : "border-slate-200"}`}
                        title="OK qty for this bin"
                      />
                    ) : null}
                    <button type="button" disabled={saving} onClick={() => removeInputBin(b.id)} className="text-[10px] font-bold uppercase text-rose-400">
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {(binMode === "transfer" || binMode === "assign") && outputBins.length ? (
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Output bin(s)</p>
                  <button type="button" disabled={saving} onClick={clearOutputBins} className="shrink-0 text-[10px] font-bold uppercase text-rose-500 disabled:opacity-40">
                    Clear
                  </button>
                </div>
                {outputBins.map((b, idx) => (
                  <div key={b.id} className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase text-slate-400 w-12 shrink-0">Bin {idx + 1}</span>
                    <p className="flex-1 text-sm font-mono font-bold text-slate-800 truncate">{b.code}</p>
                    {showBinQtyInputs ? (
                      <input
                        type="number"
                        min={0}
                        value={b.ok_qty ?? ""}
                        onChange={(e) => setBinQty("out", b.id, e.target.value)}
                        className={`w-20 h-8 rounded-lg border px-2 text-sm font-mono ${binOkMismatch ? "border-rose-400" : "border-slate-200"}`}
                        title="OK qty for this bin"
                      />
                    ) : null}
                    <button type="button" disabled={saving} onClick={() => removeOutputBin(b.id)} className="text-[10px] font-bold uppercase text-rose-400">
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {showBinQtyInputs ? (
              <p className={`text-[11px] font-semibold ${binOkMismatch ? "text-rose-600" : "text-emerald-700"}`}>
                Bin total {binOkSum} / OK {entryOkQty}
                {binOkMismatch ? " — must match exactly (not less, not more)" : " ✓"}
              </p>
            ) : null}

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
                        disabled={saving}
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
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400"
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
                        disabled={saving}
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
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400"
                      >
                        {b.code}
                        {Number(b.qty) > 0 ? ` · qty ${b.qty}` : ""}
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

            <div className="space-y-1">
              <FormLabel required={!binsReady}>{binScanLabel}</FormLabel>
              {binMode === "transfer" ? (
                <div className="flex gap-2 mb-1">
                  <button
                    type="button"
                    onClick={() => setPhoneScanTarget("start_bin")}
                    className={`h-8 px-3 rounded-lg text-[11px] font-bold ${phoneScanTarget !== "end_bin" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}
                  >
                    Scan Input
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhoneScanTarget("end_bin")}
                    className={`h-8 px-3 rounded-lg text-[11px] font-bold ${phoneScanTarget === "end_bin" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}
                  >
                    Scan Output
                  </button>
                </div>
              ) : null}
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1.5">
                  {showLaser && (
                    <LaserScanField
                      active={open && showLaser && !saving}
                      onScanned={(v) => void processPhoneScan(v)}
                      requireArmButton={false}
                    />
                  )}
                  {showBinTypeInput ? (
                    <div className="relative">
                      {scanningMachine ? (
                        <Loader2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 animate-spin" />
                      ) : (
                        <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      )}
                      <ScanEnterInput
                        key={`bin-${binScanLabel}-${phoneScanTarget}`}
                        placeholder={phoneScanHint}
                        onEnter={(v) => void processPhoneScan(v)}
                        className="w-full h-11 pl-10 pr-4 bg-white border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-slate-300 focus:border-slate-400"
                      />
                    </div>
                  ) : null}
                  {!showLaser && !showBinTypeInput ? (
                    <p className="text-xs text-slate-500">Enable scanner in Settings.</p>
                  ) : null}
                </div>
                {isPhone && showPhoneQr ? (
                  <button
                    type="button"
                    disabled={saving || scanningMachine}
                    onClick={() => {
                      if (cameraOn) {
                        setCameraOn(false);
                        return;
                      }
                      setPhoneScanTarget(
                        binMode === "assign" ? "end_bin" : binMode === "relieve" ? "start_bin" : phoneScanTarget === "end_bin" ? "end_bin" : "start_bin"
                      );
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
                    }}
                    className={`w-12 h-11 shrink-0 rounded-xl border flex items-center justify-center disabled:opacity-40 ${
                      cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-slate-900 border-slate-900 text-white"
                    }`}
                    title="Camera"
                  >
                    {cameraOn ? <CameraOff size={20} /> : scanningMachine ? <Loader2 size={18} className="animate-spin" /> : <QrCode size={20} />}
                  </button>
                ) : null}
              </div>
              {errors.bin ? <FieldErr msg={errors.bin} /> : null}
            </div>
          </div>
        ) : null}

        {showAfterBins ? (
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
              value={nextProcLabel || (form.next_proc ? String(form.next_proc) : "")}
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

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="space-y-1">
            {/* Auto: floor(shiftHours×3600 / cycle) × cavity — see applyQty */}
            <FormLabel>Target Qty</FormLabel>
            <input type="number" value={form.target_qty} readOnly disabled tabIndex={-1} className={DIS_INP} />
          </div>
          <div className="space-y-1" data-field="prd_qty">
            <FormLabel required>Total Production</FormLabel>
            <input
              type="number"
              min={0}
              value={form.prd_qty}
              onChange={(e) => set("prd_qty", e.target.value)}
              placeholder=""
              className={cls(errors.prd_qty)}
            />
            <FieldErr msg={errors.prd_qty} />
          </div>
          <div className="space-y-1">
            <FormLabel>Loose Qty</FormLabel>
            <input type="number" value={form.loose_qty} readOnly disabled tabIndex={-1} className={DIS_INP} />
          </div>
          <div className="space-y-1" data-field="rej_qty">
            <FormLabel required>Reject Qty</FormLabel>
            <input
              type="number"
              min={0}
              value={form.rej_qty}
              onChange={(e) => set("rej_qty", e.target.value)}
              placeholder=""
              className={cls(errors.rej_qty)}
            />
            <FieldErr msg={errors.rej_qty} />
          </div>
          <div className="space-y-1 col-span-2 sm:col-span-1">
            <FormLabel>OK Qty</FormLabel>
            <input type="number" value={form.ok_qty} readOnly disabled tabIndex={-1} className={DIS_INP} />
          </div>
        </div>

        <FormTextarea
          label="Remarks"
          labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
          rows={3}
          value={form.remark}
          onChange={(e) => set("remark", e.target.value)}
          placeholder="Optional notes"
        />

        {/* Breakdown = reverse target: (loose/cavity)×cycle */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <FormLabel>Breakdown: <span className="font-semibold text-indigo-600">{breakdownLabel}</span></FormLabel>
          {/* <div className="space-y-1"> */}
            {/* <FormLabel>Breakdown</FormLabel> */}
            {/* <input value={breakdownLabel} readOnly tabIndex={-1} className={DIS_INP} title="(loose ÷ cavity) × cycle" /> */}
          {/* </div> */}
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
