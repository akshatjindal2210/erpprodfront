"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import dayjs from "dayjs";
import { AlertCircle, Loader2, MessageSquareQuote } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { FormLabel, ERR_INPUT, OK_INPUT } from "@/ui/common/Constants";
import DateTimePicker, { addDaysYmd, isOvernightHm, toHm, toTimeSql } from "@/ui/common/date/DateTimePicker";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { selectUser } from "@/platform/store/slices/authSlice";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY } from "@/apps/production/lib/helpers/masterListUi";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { entryService } from "@/apps/production/lib/services/entry";
import { jobCardService } from "@/apps/production/lib/services/jobCard";
import { isProductionSuperAdmin } from "@/apps/production/lib/utils/superAdmin";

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
  shift: 1,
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
    shift: Number(row.shift) || 1,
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

export default function EntryModal({ open, mode = "add", editData, onClose, onSuccess }) {
  const isEdit = mode === "edit";
  const sopAction = isEdit ? "edit" : "add";
  const helper = useMemo(() => helperPerms(MODULE, sopAction), [sopAction]);
  const canAccess = useCanAccess();
  const isSa = isProductionSuperAdmin(useSelector(selectUser));
  /** Add uses view-days window (no can_add_days). Edit uses can_edit_days. */
  const dateRange = useMemo(() => {
    const days = isEdit ? canAccess(MODULE, "edit").days : canAccess(MODULE, "view").days;
    return dateBounds(days);
  }, [canAccess, isEdit]);
  const canPickAnyOperator = isSa;

  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [shifts, setShifts] = useState([]);
  const [jcMachines, setJcMachines] = useState([]);
  const [jcItems, setJcItems] = useState([]);
  const [manpowerOps, setManpowerOps] = useState([]);
  const [overnight, setOvernight] = useState(false);
  const [runProcDept, setRunProcDept] = useState("");
  const [runProcLabel, setRunProcLabel] = useState("");
  const [nextProcLabel, setNextProcLabel] = useState("");
  const [qcEmpCode, setQcEmpCode] = useState(null);
  const [prodNo, setProdNo] = useState("");
  const [loadingProdNo, setLoadingProdNo] = useState(false);
  const jcCacheRef = useRef(null);
  const jcPlanRef = useRef([]);
  const sopAckRef = useRef(null);
  const formRef = useRef(null);
  const lastProdNoRef = useRef("");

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
    let next = toForm(isEdit ? editData : null);
    if (dateRange.max && (!next.docdt || next.docdt > dateRange.max)) next.docdt = dateRange.max;
    if (dateRange.min && next.docdt && next.docdt < dateRange.min) next.docdt = dateRange.min;
    if (!next.start_dt) next.start_dt = next.docdt || today();
    next.end_dt = clampEndYmd(next.start_dt, next.end_dt || next.start_dt);
    setForm(next);
    setErrors({});
    setJcMachines([]);
    setJcItems([]);
    setManpowerOps([]);
    setOvernight(false);
    setRunProcDept("");
    setQcEmpCode(null);
    setProdNo("");
    setLoadingProdNo(false);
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
        if (!isEdit && list[0]) {
          const s = list[0];
          setOvernight(!!s.overnight);
          setForm((f) => {
            const startDt = f.start_dt || f.docdt || today();
            return {
              ...f,
              shift: Number(s.id) || 1,
              start_time: toHm(s.start_time) || f.start_time,
              end_time: toHm(s.end_time) || f.end_time,
              start_dt: startDt,
              end_dt: s.overnight ? addDaysYmd(startDt, 1) : startDt,
            };
          });
        } else if (isEdit && editData?.shift != null) {
          setOvernight(!!list.find((x) => Number(x.id) === Number(editData.shift))?.overnight);
        }
      })
      .catch(() => alive && setShifts([]));
    return () => {
      alive = false;
    };
  }, [open, isEdit, editData?.docno, dateRange.min, dateRange.max]);

  useEffect(() => {
    if (!open) return;
    setForm((f) => {
      const n = applyQty(f, shiftHours);
      return ["target_qty", "prd_qty", "loose_qty", "rej_qty", "ok_qty"].every((k) => String(f[k]) === String(n[k])) ? f : n;
    });
  }, [open, form.cavity, form.cycle, form.prd_qty, form.rej_qty, shiftHours]);

  useEffect(() => {
    if (!open || !isEdit || !editData?.jc) return;
    let alive = true;
    loadJc().then((rows) => {
      if (alive) setJcItems(rows.find((r) => r.pjobcardno === String(editData.jc))?.items || []);
    });
    return () => {
      alive = false;
    };
  }, [open, isEdit, editData?.jc]);

  useEffect(() => {
    if (!open || !isEdit) return;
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
  }, [open, isEdit, editData?.docno]);

  const set = (key, val) => {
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
    if (!keepMachine) setRunProcDept("");
    clearErr("jc");
    await loadPlan(jc);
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
    const prefer = Number(preferredShift) >= 1 ? Number(preferredShift) : Number(shifts[0]?.id) || 1;
    const shiftIds = tryAllShifts
      ? [prefer, ...shifts.map((s) => Number(s.id)).filter((id) => id >= 1 && id !== prefer)]
      : [prefer];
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

  const onMachine = async (maccode, row) => {
    if (!maccode) {
      setManpowerOps([]);
      setRunProcDept("");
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
      }));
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

    if (!String(form.jc || "").trim()) {
      try {
        const nos = ((await entryService.getJcsByMachine(maccode))?.data || [])
          .map((r) => String(r.pjobcardno || "").trim())
          .filter(Boolean);
        if (!nos.length) toast.info("No job card linked to this machine.");
        else await onJc(nos[0], null, { keepMachine: true });
      } catch {
        toast.info("No job card linked to this machine.");
      }
    }

    // Machine → plan line for this mac → that process is run; next stage = next_proc.
    // Ex: mac 202 on plan stage 2 (Forming) → run=20, next=stage3 Welding.
    const plan = jcPlanRef.current || [];
    const line = plan.find((r) => Number(r.maccode) === Number(maccode));
    let run_proc = num(line?.proccode) || num(m.macproccode);
    let next_proc = null;
    const stage = Number(line?.stage_no);
    if (Number.isFinite(stage)) next_proc = num(plan.find((r) => Number(r.stage_no) === stage + 1)?.proccode);

    const mp = await loadManpowerOps(maccode, docdt, form.shift, { tryAllShifts: true });
    if (mp.shiftMeta) setOvernight(!!mp.shiftMeta.overnight);

    setForm((f) => ({
      ...applyManpowerShiftPatch({ ...f, docdt }, mp),
      machine: Number(maccode),
      cavity: m.cavity != null && m.cavity !== "" ? String(m.cavity) : "",
      cycle: num(m.maccycletime) || "",
      industry_4_0: String(m.industry_4_0 || "").trim(),
      run_proc,
      next_proc,
    }));
    clearErr("machine");
    await loadProcessDept(run_proc);
  };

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
    if (![0, 1].includes(Number(form.dept))) e.dept = "Select department.";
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
    return e;
  };

  const save = async () => {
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
        dept: deptCode(form.dept),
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
        remark: form.remark || null,
      };
      if (isEdit) await entryService.update(editData.docno, body);
      else await entryService.create(body);
      toast.success(isEdit ? "Entry updated." : "Entry created.");
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={save}
      title={isEdit ? `Edit Entry #${editData?.docno || ""}` : "New Production Entry"}
      description="Manual production entry"
      maxWidth="max-w-4xl"
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" className={IMS_DRAWER_BTN_CANCEL} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className={IMS_DRAWER_BTN_PRIMARY} onClick={save} disabled={saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : null}
            {isEdit ? "Update" : "Create"}
          </button>
        </div>
      }
    >
      <div ref={formRef} className="space-y-4 pb-4">
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${!isEdit ? "lg:grid-cols-3" : ""} gap-3`}>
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
          <div className="space-y-1" data-field="docdt">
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
          {/* Add only — type previous prod_entry.docno; blur/Enter loads next stage (onProdNoLookup). */}
          {!isEdit ? (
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="space-y-1" data-field="shift">
            <FormLabel required>Shift</FormLabel>
            <select
              value={Number(form.shift) >= 1 ? Number(form.shift) : Number(shifts[0]?.id) || 1}
              onChange={(e) => applyShift(Number(e.target.value))}
              className={cls(errors.shift)}
            >
              {(shifts.length ? shifts : [{ id: 1, code: "S1" }]).map((s) => (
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
          <div className="space-y-1 min-w-0 sm:col-span-2 lg:col-span-1" data-field="end_dt">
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
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3 min-w-0">
            <div className="space-y-1 min-w-0" data-field="machine">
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
              <FieldErr msg={errors.machine} />
            </div>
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
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3 min-w-0">
            <div className="space-y-1 min-w-0" data-field="jc">
              <SearchableSelect
                label="Job Card"
                required
                placeholder="Search job card..."
                value={form.jc || null}
                onChange={onJc}
                dataKey="pjobcardno"
                labelKey="label"
                subLabelKey="item_desc"
                preserveApiOrder
                fetchService={async ({ search = "" } = {}) => {
                  const q = String(search || "").trim().toLowerCase();
                  let data = await loadJc();
                  if (q) data = data.filter((r) => [r.pjobcardno, r.item_code, r.item_desc, r.label].some((v) => String(v || "").toLowerCase().includes(q)));
                  return { data, total: data.length };
                }}
                getByIdService={async (id) => (await loadJc()).find((r) => r.pjobcardno === String(id)) || { pjobcardno: String(id), label: String(id) }}
              />
              <FieldErr msg={errors.jc} />
            </div>
            <div className="space-y-1 min-w-0" data-field="itemdcode">
              <SearchableSelect
                key={`item-${form.jc || "none"}-${jcItems.length}`}
                label="Item"
                required
                placeholder={form.jc ? "Select item..." : "Select a job card first"}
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
                disabled={!form.jc}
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
          </div>
        </div>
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
            <input type="number" value={form.target_qty} onChange={(e) => set("target_qty", e.target.value)} className={DIS_INP} />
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
            <input type="number" value={form.loose_qty} readOnly tabIndex={-1} className={DIS_INP} />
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
            <input type="number" value={form.ok_qty} readOnly tabIndex={-1} className={DIS_INP} />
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

        <ModuleSopAcknowledgment ref={sopAckRef} key={`${open}-${sopAction}`} moduleSlug={MODULE} permissionType={sopAction} isOpen={open} />
      </div>
    </Drawer>
  );
}
