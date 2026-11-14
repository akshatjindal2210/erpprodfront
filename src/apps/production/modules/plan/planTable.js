import { planService } from "@/apps/production/lib/services/plan";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { PROCESS_STATUS_LABELS, parseProcessPlan } from "@/apps/production/lib/constants/processStatus";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { filterMachinesByUserAttributes } from "@/apps/production/modules/job-card-board/board";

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
  // Board order: manpower dates first; if not planned → system start/end.
  const planStart = (r.mp_start || r.sys_start) ? String(r.mp_start || r.sys_start).slice(0, 10) : null;
  const planEnd = (r.mp_end || r.sys_end) ? String(r.mp_end || r.sys_end).slice(0, 10) : null;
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
    qty: Number(r.line_qty ?? r.qty) || 0,
    status: PROCESS_STATUS_LABELS[statusKey] || "Pending",
    date: planStart,
    shift,
    stage_no: r.stage_no != null ? Number(r.stage_no) : null,
    /** prod_jc.jobcarddt — calendar: no occupy before this date on the machine */
    jobcarddt: r.jobcarddt ? String(r.jobcarddt).slice(0, 10) : null,
    est_shifts: estNum(r.est_shifts),
    est_hours: estNum(r.est_hours),
    est_setup_seconds: estNum(r.est_setup_seconds),
    est_run_seconds: estNum(r.est_run_seconds),
    /** Hours already in prod_entry (shift-end cron + hold). Drives FIFO remain. */
    logged_hours: Math.max(0, Number(r.logged_hours) || 0),
    estimate_date: planEnd,
    mp_start: r.mp_start ? String(r.mp_start).slice(0, 10) : null,
    mp_end: r.mp_end ? String(r.mp_end).slice(0, 10) : null,
    sys_start: r.sys_start ? String(r.sys_start).slice(0, 10) : null,
    sys_end: r.sys_end ? String(r.sys_end).slice(0, 10) : null,
    position: 0,
    approved: true,
    stages: 1,
    /** Full JC plan — allowed machines per process for board DnD */
    process_plan: jcPlan.length ? jcPlan : miniPlan,
    process_ids: [proccode],
    processId: proccode,
  };
}

/** All prod_plan lines (production_planning views). */
export async function fetchPlanLines() {
  const res = await planService.getTable();
  return (res?.data || []).map(mapPlanRowToBoardCard);
}

function mapRow(r) {
  const statusKey = String(r.status || "pending").toLowerCase();
  const sysStart = r.sys_start ? String(r.sys_start).slice(0, 10) : "";
  const sysEnd = r.sys_end ? String(r.sys_end).slice(0, 10) : "";
  const mpStart = r.mp_start ? String(r.mp_start).slice(0, 10) : "";
  const mpEnd = r.mp_end ? String(r.mp_end).slice(0, 10) : "";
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
    qty: Number(r.line_qty ?? r.qty) || 0,
    qty_total: Number(r.plan_qty ?? r.qty) || 0,
    sys_start: sysStart || "",
    sys_end: sysEnd || "",
    mp_start: mpStart || "",
    mp_end: mpEnd || "",
    sysStart: sysStart || "—",
    sysEnd: sysEnd || "—",
    mpStart: mpStart || "—",
    mpEnd: mpEnd || "—",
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
    planService.getTable(body),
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
