import { planService } from "@/apps/production/lib/services/plan";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { PROCESS_STATUS_LABELS, parseProcessPlan } from "@/apps/production/lib/constants/processStatus";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { filterMachinesByUserAttributes, toDateKey, minToHours } from "@/apps/production/modules/job-card-board/board";

const PLANNING_MODULE = "production_planning";
const perms = (action) => helperPerms(PLANNING_MODULE, action);

function normAttrIds(ids) {
  return (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
}

function dt(v) {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

const estNum = (v) => ((n) => (n > 0 && Number.isFinite(n) ? n : null))(Number(v));

/** Board / Calendar card from one prod_plan row. */
export function mapPlanRowToBoardCard(r) {
  const statusKey = String(r.status || "pending").toLowerCase();
  const proccode = Number(r.proccode);
  const maccode = r.maccode != null ? Number(r.maccode) : null;
  const planStart = r.sys_start ? String(r.sys_start).slice(0, 10) : null;
  const planEnd = r.sys_end ? String(r.sys_end).slice(0, 10) : null;
  const queueSeq = r.queue_seq != null ? Number(r.queue_seq) : null;
  const shift = 1;
  const processName = r.process_name || String(proccode);
  const machineName = r.machine_name || "—";
  const jcPlan = parseProcessPlan(r.process_plan);
  const miniPlan = [
    {
      stage_no: r.stage_no,
      process_id: proccode,
      process_name: processName,
      machines: maccode != null ? [{ machine_id: maccode, machine_name: machineName, status: statusKey }] : [],
    },
  ];
  const jcDocno = Number(r.job_card_docno);
  return {
    /** prod_plan.docno — DnD / React key only; never use for JC API */
    id: String(r.docno),
    planLineDocno: Number(r.docno),
    /** prod_jc.docno — all get/update JC calls */
    docno: jcDocno,
    job_card_docno: jcDocno,
    job_card_no: r.pjobcardno || (jcDocno ? `JC-${jcDocno}` : "—"),
    prime_item_code: r.prime_item_code || null,
    prime_item_dcode: r.prime_item_dcode ?? r.itemdcode ?? null,
    title: processName,
    process: processName,
    process_deptname: r.process_deptname ? String(r.process_deptname).trim() : null,
    machine: machineName,
    machines: maccode != null ? [machineName] : [],
    machine_id: maccode,
    /** From API planLineEstimate — do not recalculate on frontend */
    est_error: r.est_error ? String(r.est_error) : null,
    qty_total: Number(r.plan_qty ?? r.qty) || 0,
    qty_multi_mc: !!r.multi_jc_split,
    qty: Number(r.qty ?? r.line_qty) || 0,
    status: PROCESS_STATUS_LABELS[statusKey] || "Planning",
    date: planStart,
    shift,
    stage_no: r.stage_no != null ? Number(r.stage_no) : null,
    block_reason: null,
    /** prod_jc.jobcarddt — calendar: no occupy before this date on the machine */
    jobcarddt: r.jobcarddt ? String(r.jobcarddt).slice(0, 10) : null,
    est_shifts: estNum(r.est_shifts),
    est_hours: estNum(r.est_hours),
    est_setup_seconds: estNum(r.est_setup_seconds),
    est_run_seconds: estNum(r.est_run_seconds),
    /** Done minutes from prod_plan_log — FE shows hours via doneHoursFromCard. */
    done_min: Math.max(0, Number(r.done_min) || 0),
    /** Derived hours for FIFO remain helpers that still read logged_hours. */
    logged_hours: Math.max(0, minToHours(r.done_min) || 0),
    hold_count: Math.max(0, Number(r.hold_count) || 0),
    hold_since: r.hold_since ? String(r.hold_since) : null,
    act_qty: r.act_qty != null ? Number(r.act_qty) : null,
    act_shifts: r.act_shifts != null ? Number(r.act_shifts) : null,
    act_hours: r.act_hours != null ? Number(r.act_hours) : null,
    estimate_date: planEnd,
    setup_min: r.setup_min != null ? Number(r.setup_min) : null,
    run_min: r.run_min != null ? Number(r.run_min) : null,
    sys_start: r.sys_start ? String(r.sys_start).slice(0, 10) : null,
    sys_end: r.sys_end ? String(r.sys_end).slice(0, 10) : null,
    /** Board Pl/Est from BE resolveBoardSchedule (occupancy sched_by_jc may override). */
    pl_dt: r.pl_dt ? String(r.pl_dt).slice(0, 10) : null,
    est_dt: r.est_dt ? String(r.est_dt).slice(0, 10) : null,
    pl_kind: r.pl_kind ? String(r.pl_kind) : null,
    /** Keep full ISO time — Complete calendar paint / same-day handoff needs HH:mm. */
    act_start: r.act_start ? String(r.act_start) : null,
    act_end: r.act_end ? String(r.act_end) : null,
    queue_seq: Number.isFinite(queueSeq) ? queueSeq : null,
    position: 0,
    approved: true,
    stages: 1,
    /** Full JC plan — allowed machines per process for board DnD */
    process_plan: jcPlan.length ? jcPlan : miniPlan,
    process_ids: [proccode],
    processId: proccode,
  };
}

/** Board / Calendar plan lines — live sys_* + Complete act_* from BE. */
export async function fetchPlanLines() {
  const res = await planService.getTable({
    include_process_plans: true,
    include_sys_dates: true,
  });
  const plans = res?.process_plans && typeof res.process_plans === "object" ? res.process_plans : {};
  return (res?.data || []).map((r) => {
    const pjc = String(r?.pjobcardno || "").trim();
    const process_plan = r?.process_plan || (pjc ? plans[pjc] : null) || [];
    return mapPlanRowToBoardCard({ ...r, process_plan });
  });
}

function mapRow(r) {
  const statusKey = String(r.status || "pending").toLowerCase();
  const sysStart = r.sys_start ? String(r.sys_start).slice(0, 10) : "";
  const sysEnd = r.sys_end ? String(r.sys_end).slice(0, 10) : "";
  return {
    /** prod_plan.docno — Edit / Delete target */
    id: String(r.docno),
    plan_docno: Number(r.docno),
    /** prod_jc.docno — view / history only */
    docno: Number(r.job_card_docno),
    job_card_no: r.pjobcardno || "—",
    prime_item_code: r.prime_item_code || null,
    stage: r.stage_no,
    processId: Number(r.proccode),
    process: r.process_name || String(r.proccode),
    machineId: r.maccode != null ? Number(r.maccode) : null,
    machine: r.machine_name || "—",
    qty: Number(r.qty ?? r.line_qty) || 0,
    qty_total: Number(r.plan_qty ?? r.qty) || 0,
    sys_start: sysStart || "",
    sys_end: sysEnd || "",
    setup_min: r.setup_min != null ? Number(r.setup_min) : null,
    run_min: r.run_min != null ? Number(r.run_min) : null,
    /** BE minutes only — FE formats hours. */
    done_min: Math.max(0, Number(r.done_min) || 0),
    act_hours: r.act_hours != null ? Number(r.act_hours) : null,
    sysStart: sysStart || "—",
    sysEnd: sysEnd || "—",
    setupMin: r.setup_min != null ? String(r.setup_min) : "—",
    runMin: r.run_min != null ? String(r.run_min) : "—",
    actStart: dt(r.act_start),
    actEnd: dt(r.act_end),
    status: PROCESS_STATUS_LABELS[statusKey] || statusKey,
    statusKey,
    created_by_name: r.created_by_name || r.created_by || null,
    created_at: r.created_at || null,
    updated_by_name: r.updated_by_name || r.updated_by || null,
    updated_at: r.updated_at || null,
  };
}

/**
 * @param {{ from_date?: string, to_date?: string, role?: string, attributeIds?: number[], attributeMachineScope?: boolean }} [opts]
 * — IMS mp_start range (Table View) + same attribute machine scope as Board/Calendar.
 */
export async function fetchPlanTable(opts = {}) {
  const from_date = String(opts.from_date || opts.fromDate || "").slice(0, 10);
  const to_date = String(opts.to_date || opts.toDate || "").slice(0, 10);
  const body = {
    ...(from_date ? { from_date } : {}),
    ...(to_date ? { to_date } : {}),
  };
  const [res, macRes] = await Promise.all([
    /** Table: no process_plans; no live sys_* (board/calendar still request them). */
    planService.getTable({ ...body, include_process_plans: false, include_sys_dates: false }),
    machineMasterService.getViews({ ...perms("view"), page: 1, limit: 1000 }),
  ]);
  const machinesAll = (macRes?.data || [])
    .map((m) => ({
      id: Number(m.maccode),
      name: m.macname || m.label,
      attributeIds: normAttrIds(m.attribute_ids),
    }))
    .filter((m) => m.id);
  const attrScoped = opts.attributeMachineScope === true;
  /** Manual Planning view — original behaviour (all rows; do not drop inactive-M/C lines). */
  if (!attrScoped) {
    return {
      rows: (res?.data || []).map(mapRow),
      machines: machinesAll.map((m) => ({ id: m.id, name: m.name })),
    };
  }
  const machines = filterMachinesByUserAttributes(machinesAll, opts);
  const allowed = new Set(machines.map((m) => Number(m.id)));
  const rows = (res?.data || [])
    .map(mapRow)
    .filter((row) => {
      if (row.machineId == null || row.machineId === "") return false;
      return allowed.has(Number(row.machineId));
    });
  return {
    rows,
    machines: machines.map((m) => ({ id: m.id, name: m.name })),
  };
}
