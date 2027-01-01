/**
 * Job Card Board + Calendar — rows from prod_plan (synced on authorized JC).
 *
 * Split of duties
 * ---------------
 * Board     → manage JC queue per machine (queue_seq drag order).
 * Calendar  → book manpower day/shift/person; FIFO paint uses same queue_seq.
 * Same JC on another machine/stage → use planCardOnMachine for remain/need.
 */
import { planService } from "@/apps/production/lib/services/plan";
import { fetchPlanLines } from "@/apps/production/modules/plan/planTable";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { processStatusRows } from "@/apps/production/lib/constants/processStatus";
import { SHIFT_HOURS, isValidShift } from "@/apps/production/modules/jc/jobCard.config";
import { formatDocDate } from "@/platform/utils/core/utilHelper";
export const UNASSIGNED = "unassigned";

/** active_days Mon=1…Sun=7 — empty = all days. */
export function isShiftActiveOnDate(shift, ymd) {
  const days = shift?.active_days;
  if (!Array.isArray(days) || !days.length) return true;
  const d = new Date(`${String(ymd || "").slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return true;
  const js = d.getDay();
  return days.map(Number).includes(js === 0 ? 7 : js);
}

/** Active shifts for ymd — order already set by BE (day_start sort). FE only filters. */
export function shiftsForDate(shifts, ymd) {
  return (Array.isArray(shifts) ? shifts : []).filter((s) => isShiftActiveOnDate(s, ymd));
}

/** Sequence page module (Manpower / Table use their own keys on those pages). */
export const PLANNING_MODULE = "production_sequence";
export const MANPOWER_MODULE = "production_manpower";
export { SHIFT_HOURS, isValidShift };
/**
 * Mirror of BE planOccupancy.MIN_NEXT_JC_HOURS — paint comes from API.
 * Keep equal for interactive add/orphan helpers until those move to BE.
 */
export const MIN_NEXT_JC_HOURS = 1;
export const RANGE_MODES = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "2months", label: "2 Months" },
];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const STATUS_OPTS = ["Pending", "Planning", "Running", "Hold", "Complete"];
/** Default Status multi = open board (Complete unchecked). */
export const STATUS_FILTER_OPEN = ["Pending", "Planning", "Running", "Hold"];
/** Multi-select options (Process-style) — no separate "All" row. */
export const STATUS_FILTER_OPTIONS = STATUS_OPTS.map((s) => ({ label: s, value: s }));

/**
 * Match Status multi-select.
 * [] = default open (Pending/Planning/Running/Hold).
 * ["__none__"] = nothing. Else selected labels.
 */
export function cardMatchesStatusFilter(card, statusIds = []) {
  const st = String(card?.status || "").trim();
  const ids = Array.isArray(statusIds) ? statusIds.map(String) : [];
  if (!ids.length) return STATUS_FILTER_OPEN.includes(st);
  if (ids.length === 1 && ids[0] === "__none__") return false;
  return ids.includes(st);
}

/** Helper body = page the user is on (Sequence / Manpower / Table). */
const viewPerms = (moduleName = PLANNING_MODULE) =>
  helperPerms(moduleName || PLANNING_MODULE, "view");

/** prod_plan.docno from a board/calendar card. */
export function resolvePlanLineDocno(card) {
  const n = Number(card?.planLineDocno ?? card?.id);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** mjcnew.docno (history / rare JC links only — Planning writes use plan line). */
export function resolveJobCardDocno(card) {
  const n = Number(card?.docno ?? card?.job_card_docno);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function toDateKey(v) {
  if (!v) return null;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function startOfWeek(date = new Date()) {
  const d = new Date(date);
  d.setHours(12, 0, 0, 0);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return d;
}

export function startOfMonth(date = new Date()) {
  const d = new Date(date);
  d.setDate(1);
  d.setHours(12, 0, 0, 0);
  return d;
}

export function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

export function addMonths(date, n) {
  const d = new Date(date);
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setHours(12, 0, 0, 0);
  return d;
}

function dayMeta(d, inMonth = true) {
  return {
    key: toDateKey(d),
    date: d,
    label: d.toLocaleDateString(undefined, { weekday: "short" }),
    dayNum: d.getDate(),
    month: d.toLocaleDateString(undefined, { month: "short" }),
    year: d.getFullYear(),
    inMonth: Boolean(inMonth),
  };
}

export function weekDays(weekStart) {
  return Array.from({ length: 7 }, (_, i) => dayMeta(addDays(weekStart, i), true));
}

export function monthTitle(m) {
  return startOfMonth(m).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function monthGrid(monthStart) {
  const first = startOfMonth(monthStart);
  const mo = first.getMonth();
  const yr = first.getFullYear();
  let cursor = startOfWeek(first);
  const weeks = [];
  for (let w = 0; w < 6; w += 1) {
    const row = [];
    for (let i = 0; i < 7; i += 1) {
      row.push(dayMeta(new Date(cursor), cursor.getMonth() === mo && cursor.getFullYear() === yr));
      cursor = addDays(cursor, 1);
    }
    weeks.push(row);
    if (cursor.getMonth() !== mo || cursor.getFullYear() !== yr) {
      if (!row.some((d) => d.inMonth) && w > 0) weeks.pop();
      break;
    }
  }
  return { title: monthTitle(first), monthKey: `${yr}-${String(mo + 1).padStart(2, "0")}`, weeks };
}

export function rangeDateKeys(anchor, range) {
  if (range === "week") return weekDays(startOfWeek(anchor)).map((d) => d.key);
  const months = range === "2months" ? [startOfMonth(anchor), addMonths(anchor, 1)] : [startOfMonth(anchor)];
  return [...new Set(months.flatMap((m) => monthGrid(m).weeks.flatMap((w) => w.filter((d) => d.inMonth).map((d) => d.key))))];
}

export function rangeLabel(anchor, range) {
  if (range === "week") {
    const days = weekDays(startOfWeek(anchor));
    return `${days[0].dayNum} ${days[0].month} – ${days[6].dayNum} ${days[6].month} ${days[6].year}`;
  }
  if (range === "2months") return `${monthTitle(anchor)} · ${monthTitle(addMonths(anchor, 1))}`;
  return monthTitle(anchor);
}

export function stepAnchor(anchor, range, dir) {
  if (range === "week") return addDays(startOfWeek(anchor), dir * 7);
  return addMonths(startOfMonth(anchor), dir * (range === "2months" ? 2 : 1));
}

function parsePlan(row) {
  let p = row?.process_plan;
  if (typeof p === "string") {
    try {
      p = JSON.parse(p);
    } catch {
      return [];
    }
  }
  return Array.isArray(p) ? p : [];
}

function firstStage(plan) {
  const stages = [...parsePlan({ process_plan: plan })].sort((a, b) => Number(a.stage_no) - Number(b.stage_no));
  return stages[0] || null;
}

function stageMachines(stage) {
  return (stage?.machines || [])
    .map((m) => ({ id: Number(m.machine_id), name: m.machine_name || m.macname || m.name || `Machine ${m.machine_id}` }))
    .filter((m) => m.id);
}

/**
 * Process filter options.
 * Prefer approved Process Master; then machine.processName; then cards.
 */
export function collectProcessOptions(cards = [], masterOptions = [], machines = []) {
  const map = new Map();
  for (const o of masterOptions || []) {
    const id = o?.value ?? o?.proccode ?? o?.id;
    if (id == null || id === "") continue;
    const label = String(o.label || o.procname || o.processName || "").trim();
    if (!label || /^process\s*\d+$/i.test(label)) continue;
    map.set(String(id), { label, value: String(id) });
  }
  for (const m of machines || []) {
    const id = m?.processId;
    const label = String(m?.processName || "").trim();
    if (id == null || !label || /^process\s*\d+$/i.test(label)) continue;
    const key = String(id);
    if (!map.has(key)) map.set(key, { label, value: key });
  }
  for (const c of cards || []) {
    if (c.processId != null && c.process) {
      const key = String(c.processId);
      const label = String(c.process).trim();
      if (!map.has(key) && label && !/^process\s*\d+$/i.test(label)) {
        map.set(key, { label, value: key });
      }
    }
    for (const p of processStatusRows(c.process_plan)) {
      const key = String(p.processId);
      const label = String(p.processName || "").trim();
      if (!map.has(key) && label && !/^process\s*\d+$/i.test(label)) {
        map.set(key, { label, value: key });
      }
    }
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Approved (+ active) processes for Planning filters — not limited to open JCs. */
export async function loadProcessFilterOptions(moduleName = PLANNING_MODULE) {
  const [res, linkedRes] = await Promise.all([
    processMasterService.getViews({
      ...viewPerms(moduleName),
      page: 1,
      limit: 1000,
      filters: { approved: true },
    }),
    processMasterService.getViews({ ...viewPerms(moduleName), machine_linked: true }).catch(() => null),
  ]);
  /** Processes connected to an active machine (pending ones included). */
  const linked = (linkedRes?.data || []).filter((p) => p.machine_linked === true);
  const linkedIds = new Set(linked.map((p) => String(p.proccode)));
  const unlinked = (res?.data || []).filter((p) => !linkedIds.has(String(p.proccode ?? p.id)));
  return [...unlinked, ...linked]
    .map((p) => {
      const id = p.proccode ?? p.id;
      const label = String(p.procname || p.label || p.path_label || "").trim();
      if (id == null || !label) return null;
      return { label, value: String(id), machineLinked: linkedIds.has(String(id)) };
    })
    .filter(Boolean);
}

/** Card matches process multi-filter (empty = all). */
export function cardMatchesProcessFilter(card, processIds = []) {
  if (!processIds.length) return true;
  if (processIds.length === 1 && processIds[0] === "__none__") return false;
  const ids = new Set(processIds.map(String));
  const list = processStatusRows(card?.process_plan);
  if (list.length) return list.some((p) => ids.has(String(p.processId)));
  return false;
}

/**
 * Card matches machine filter by scheduled machine_id only (empty = all).
 * Do not match process_plan machines — that parked PACK cards under NF-1 when filtered.
 */
export function cardMatchesMachineFilter(card, machineIds = []) {
  if (!machineIds.length) return true;
  if (machineIds.length === 1 && machineIds[0] === "__none__") return false;
  const ids = new Set(machineIds.map(String));
  if (card?.machine_id == null || card?.machine_id === "") return ids.has(UNASSIGNED);
  return ids.has(String(card.machine_id));
}

/** Machines linked to selected processes: every machine of the process (idle too) + cards' process_plan. */
export function machineIdsForProcesses(cards = [], processIds = [], machines = []) {
  if (!processIds.length || (processIds.length === 1 && processIds[0] === "__none__")) return null;
  const want = new Set(processIds.map(String));
  const out = new Set();
  for (const m of machines) {
    if (m?.processId != null && want.has(String(m.processId))) out.add(String(m.id));
  }
  for (const card of cards) {
    const plan = Array.isArray(card?.process_plan) ? card.process_plan : [];
    for (const stage of plan) {
      if (!want.has(String(stage?.process_id))) continue;
      for (const m of stage?.machines || []) {
        if (m?.machine_id != null) out.add(String(m.machine_id));
      }
    }
  }
  return out;
}

/**
 * Which board column a card belongs in — always scheduled machine_id.
 * If that column is filtered out, return null (do not reassign to another M/C).
 * @param {Set<string>|null} visibleColIds — null = no column filter
 */
export function resolveBoardColumnId(card, visibleColIds = null) {
  const primary = card?.machine_id == null || card?.machine_id === "" ? UNASSIGNED : String(card.machine_id);
  if (!visibleColIds) return primary;
  return visibleColIds.has(primary) ? primary : null;
}

export function machineBusyStatus(machineId, cards) {
  const on = cards.filter((c) => Number(c.machine_id) === Number(machineId));
  if (on.some((c) => c.status === "Running")) return "running";
  if (on.some((c) => c.status === "Hold")) return "down";
  return "idle";
}

/**
 * Board / calendar order (v5.2.9)
 * -------------------------------
 * queue_seq (from API) is the source of truth for drag order.
 * Drag updates that one field only; sys_start/sys_end are live from the API
 * (applyLiveSystemDates) — do not rewrite dates in the FE on drop.
 *
 * Column: Running pinned top → other open by queue_seq ASC → Complete last.
 * Hold the Running job first, then it can drag below. Calendar FIFO uses queue_seq.
 */

/** Single source for board drag lock toasts / titles. */
export const BOARD_REORDER_MSG = {
  running: "Hold this job first to move it.",
  complete: "Completed jobs cannot be moved.",
  runningMustTop: "Running jobs must stay at the top.",
};

/** Message when this status cannot be reordered; null if free to move. */
export function boardReorderBlockMsg(status) {
  const s = String(status || "").toLowerCase();
  if (s === "running") return BOARD_REORDER_MSG.running;
  if (s === "complete") return BOARD_REORDER_MSG.complete;
  return null;
}
function queueSeqOf(card) {
  const n = Number(card?.queue_seq);
  if (Number.isFinite(n)) return n;
  const p = Number(card?.position);
  return Number.isFinite(p) ? p : Number.MAX_SAFE_INTEGER;
}

function cmpQueueSeq(a, b) {
  const qa = queueSeqOf(a);
  const qb = queueSeqOf(b);
  if (qa !== qb) return qa - qb;
  return (Number(a.planLineDocno || a.id) || 0) - (Number(b.planLineDocno || b.id) || 0);
}

/** Machine column sort: Running top → open by queue_seq → Complete last. */
export function sortBoardColumn(cards = []) {
  return [...cards].sort((a, b) => {
    const sa = String(a.status || "").toLowerCase();
    const sb = String(b.status || "").toLowerCase();
    if (sa === "complete" && sb !== "complete") return 1;
    if (sb === "complete" && sa !== "complete") return -1;
    if (sa === "running" && sb !== "running") return -1;
    if (sb === "running" && sa !== "running") return 1;
    return cmpQueueSeq(a, b);
  });
}

/** Cards in one machine column, top → bottom. */
export function columnQueue(cards = [], machineId) {
  const key = machineId == null || machineId === "" || machineId === UNASSIGNED ? UNASSIGNED : String(machineId);
  return sortBoardColumn(
    cards.filter((c) => {
      const id = c.machine_id == null || c.machine_id === "" ? UNASSIGNED : String(c.machine_id);
      return id === key;
    })
  );
}

/**
 * Calendar manpower FIFO = drag queue_seq only (Complete last).
 * Do NOT pin Running here — if Running is first but its start date is later,
 * FIFO would `break` and leave earlier cells as "Manpower / No JC yet".
 * Board column UI still pins Running via sortBoardColumn.
 */
export function sortPlanFifo(cards = []) {
  return [...cards].sort((a, b) => {
    const aDone = String(a.status || "").toLowerCase() === "complete" ? 1 : 0;
    const bDone = String(b.status || "").toLowerCase() === "complete" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return cmpQueueSeq(a, b);
  });
}

/** Machine queue for calendar manpower attribution. */
export function planFifoQueue(cards = [], machineId) {
  const key = machineId == null || machineId === "" || machineId === UNASSIGNED ? UNASSIGNED : String(machineId);
  return sortPlanFifo(
    cards.filter((c) => {
      const id = c.machine_id == null || c.machine_id === "" ? UNASSIGNED : String(c.machine_id);
      return id === key;
    })
  );
}

/**
 * Plan line for JC on a machine (same JC can exist on multiple machines / stages).
 * Prefer this machine’s row so remain / need never pick another stage’s hours.
 */
export function planCardOnMachine(cards = [], machineId, jcNo) {
  if (jcNo == null || jcNo === "") return null;
  const key = machineId == null || machineId === "" || machineId === UNASSIGNED ? UNASSIGNED : String(machineId);
  const jc = String(jcNo);
  const list = cards || [];
  const onMac = list.find((c) => {
    const id = c.machine_id == null || c.machine_id === "" ? UNASSIGNED : String(c.machine_id);
    return id === key && String(c.job_card_no || "") === jc;
  });
  if (onMac) return onMac;
  return list.find((c) => String(c.job_card_no || "") === jc) || null;
}

/**
 * Earliest day this plan line may paint JC hours.
 * Past: only from real Start (act/log); before Start → operators only / No JC yet.
 * Today+future: act || log || sys || jobcarddt.
 */
export function cardPlanStartDate(card, opts = {}) {
  const act = toDateKey(card?.act_start);
  const logStart = toDateKey(card?.log_start);
  const sys = toDateKey(card?.sys_start);
  const jcDt = toDateKey(card?.jobcarddt);
  const st = String(card?.status || "").toLowerCase();
  const today = toDateKey(opts.today);
  const forDay = toDateKey(opts.forDay);

  if (today && forDay && forDay < today) {
    if ((st === "running" || st === "hold") && (act || logStart)) {
      const candidates = [logStart, act].filter(Boolean).sort();
      return candidates[0] || act || logStart;
    }
    /** Manpower booked before Start — no JC paint on past. */
    return today;
  }
  return act || logStart || sys || jcDt;
}

/** False when cell date is before this line’s paint floor. */
export function canPlanOnDate(card, dateYmd, opts = {}) {
  const day = String(toDateKey(dateYmd) || dateYmd || "").slice(0, 10);
  if (!day) return true;
  const start = cardPlanStartDate(card, { ...opts, forDay: day });
  if (!start) return true;
  return day >= start;
}
/** Est. hours for FIFO (same total as Maintain JC / plan API). */
export function jcNeedHours(card) {
  const setup = Math.max(0, Number(card?.est_setup_seconds) || 0);
  const run = Math.max(0, Number(card?.est_run_seconds) || 0);
  if (setup + run > 0) return Math.round(((setup + run) / 3600) * 100) / 100;
  const hours = Number(card?.est_hours);
  if (hours > 0) return hours;
  const sh = Math.max(0, Math.floor(Number(card?.est_shifts) || 0));
  return sh > 0 ? sh * SHIFT_HOURS : 0;
}

/**
 * BE minutes → true decimal hours (math / remain only).
 * 110m → 1.83. Prefer minToClockHours for UI labels.
 */
export function minToHours(m) {
  if (m == null || m === "" || !Number.isFinite(Number(m))) return null;
  return Math.round((Number(m) / 60) * 100) / 100;
}

/**
 * Minutes → clock-style hours for screen: fraction = minutes (0–59).
 * 90m → "1.30" (1h 30m), 110m → "1.50", 10m → "0.10" — not decimal 1.83 / 0.17.
 */
export function minToClockHours(m) {
  if (m == null || m === "" || !Number.isFinite(Number(m))) return null;
  const total = Math.max(0, Math.round(Number(m)));
  const h = Math.floor(total / 60);
  const mm = total % 60;
  return `${h}.${String(mm).padStart(2, "0")}`;
}

/** Screen label from minutes: `1.50h`. */
export function formatMinHours(m) {
  const c = minToClockHours(m);
  return c == null ? null : `${c}h`;
}

/** Done hours — BE done_min preferred (API minutes → hours). Math only. */
export function doneHoursFromCard(card) {
  if (card?.done_min != null && card.done_min !== "") {
    return Math.max(0, minToHours(card.done_min) || 0);
  }
  const h = Number(card?.logged_hours);
  return Number.isFinite(h) && h > 0 ? Math.round(h * 100) / 100 : 0;
}

/** Screen label for Consume / Done: `1.50h` from done_min (or logged_hours). */
export function formatDoneHoursLabel(card) {
  if (card?.done_min != null && card.done_min !== "") {
    return formatMinHours(card.done_min);
  }
  const h = Number(card?.logged_hours);
  if (!(Number.isFinite(h) && h > 0)) return null;
  return formatMinHours(h * 60);
}

/** Hours still to plan after Done. */
export function jcRemainHours(card) {
  const need = jcNeedHours(card);
  return Math.max(0, Math.round((need - doneHoursFromCard(card)) * 100) / 100);
}

/**
 * Manpower window from calendar occupancy (no prod_plan.mp_*).
 * Key = `${maccode}:${jc}` → { start, end } YMD.
 */
export function manpowerPlanRangeByJc(occupiedMap) {
  const map = new Map();
  if (!occupiedMap?.forEach) return map;
  occupiedMap.forEach((v, key) => {
    const parts = String(key).split(":");
    const mac = parts[0] || "";
    const d = parts[1] || "";
    if (!mac || !d) return;
    const segs = Array.isArray(v?.segments) && v.segments.length ? v.segments : v ? [v] : [];
    for (const seg of segs) {
      const jc = String(seg?.pjobcardno || "").trim();
      if (!jc) continue;
      const k = `${mac}:${jc}`;
      const cur = map.get(k);
      if (!cur) map.set(k, { start: d, end: d });
      else {
        if (d < cur.start) cur.start = d;
        if (d > cur.end) cur.end = d;
      }
    }
  });
  return map;
}

/** Earliest manpower date per machine + JC (compat). */
export function manpowerPlanDateByJc(occupiedMap) {
  const out = new Map();
  manpowerPlanRangeByJc(occupiedMap).forEach((v, k) => out.set(k, v.start));
  return out;
}

/** Manpower segment hours counted toward FIFO (partial last slot). */
export function segFifoHours(seg, shiftFullHrs = SHIFT_HOURS) {
  const f = Number(seg?.fifoHours);
  if (f > 0) return f;
  const h = Number(seg?.hours);
  return h > 0 ? h : Number(shiftFullHrs) > 0 ? Number(shiftFullHrs) : SHIFT_HOURS;
}

/**
 * Hours booked on one machine cell.
 * Several operators on the same shift (no stored hours) = ONE shift — not N×.
 * After FIFO, segs carry explicit slice hours and we sum those.
 */
export function cellBookedHours(segs, shiftFullHrs = SHIFT_HOURS) {
  const list = Array.isArray(segs) ? segs.filter(Boolean) : segs ? [segs] : [];
  if (!list.length) return 0;
  const full = Number(shiftFullHrs) > 0 ? Number(shiftFullHrs) : SHIFT_HOURS;
  let sum = 0;
  let any = false;
  for (const s of list) {
    const h = Number(s?.hours);
    if (h > 0) {
      any = true;
      sum += h;
    }
  }
  if (any) return Math.round(sum * 100) / 100;
  return full;
}

/** Merge operators on a cell into one seg used as FIFO capacity unit. */
function mergeCellOperators(segs = []) {
  const list = Array.isArray(segs) ? segs.filter(Boolean) : [];
  if (!list.length) return null;
  const codes = [];
  const names = [];
  const seen = new Set();
  for (const s of list) {
    const cs = String(s.emp_code || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const ns = String(s.emp_name || "")
      .split(",")
      .map((x) => x.trim());
    if (cs.length) {
      cs.forEach((code, i) => {
        if (seen.has(code)) return;
        seen.add(code);
        codes.push(code);
        names.push(ns[i] || ns[0] || code);
      });
    } else {
      ns.forEach((name) => {
        if (!name || seen.has(name)) return;
        seen.add(name);
        codes.push("");
        names.push(name);
      });
    }
  }
  return {
    ...list[0],
    emp_code: codes.filter(Boolean).join(",") || String(list[0].emp_code || ""),
    emp_name: names.filter(Boolean).join(", ") || String(list[0].emp_name || ""),
  };
}

/** Shifts + hours — backend API first; fallback for old/partial rows. */
export function resolveCardShiftStats(card, hoursPerShift = SHIFT_HOURS) {
  const shifts = Number(card?.est_shifts);
  const hours = Number(card?.est_hours);
  if (shifts > 0 && hours > 0) return { shifts, hours };
  const need = jcNeedHours(card);
  const per = Number(hoursPerShift) > 0 ? Number(hoursPerShift) : SHIFT_HOURS;
  return {
    shifts: shifts > 0 ? shifts : Math.max(1, Math.ceil(need / per)),
    hours: hours > 0 ? hours : Math.round(need * 10) / 10,
  };
}

/** One decimal for load badges: 933 → 933.0, 933.1 → 933.1 */
export function fmtLoadH(n) {
  return (Math.round((Number(n) || 0) * 10) / 10).toFixed(1);
}

/** Sum BE est_shifts / est_hours (+ remain) for a machine column. */
export function sumMachineLoad(cards = [], hoursPerShift = SHIFT_HOURS) {
  let shifts = 0, hours = 0, remain = 0;
  for (const c of cards) {
    const s = resolveCardShiftStats(c, hoursPerShift);
    shifts += Number(s.shifts) || 0;
    hours += Number(s.hours) || 0;
    remain += jcRemainHours(c);
  }
  return {
    jc: cards.length,
    shifts: Math.round(shifts),
    hours: Math.round(hours * 10) / 10,
    remain: Math.round(remain * 10) / 10,
  };
}

/**
 * Manpower rows have no JC — attach FIFO JC by consuming hours chronologically
 * per machine (plan queue + jcRemainHours).
 * Display source of truth = BE `/plan/shift-op/get` (attribute:true).
 * This FE copy is fallback + interactive add helpers only.
 *
 * Per occupied cell (prod_plan_mp date+shift already exists):
 *   shiftHrs = Settings shift.hours
 *   remain   = plan need − logged  (carried across cells on this machine)
 *   paint    = min(cellLeft, remain, sliceLeft)   // never exceed cellLeft
 *   wasteHrs = max(0, shiftHrs − sum painted JC hours)
 *
 * First JC always takes as much as it can (min(cell, remain)) — any day from plan start.
 * Next JC (after prior remain hits 0):
 *   • START only on a day+shift with setting_allow ON (active that day)
 *   • same-day leftover with allow OFF → waste; wait for a later allow day
 *   • mid-cell with first JC when allow ON + leftover >= MIN_NEXT_H
 *   • after started, continues on later days even if allow OFF
 *
 * Example A — that day/shift setting_allow OFF:
 *   JC-A remain 4h, shift 10h → A=4h, waste=6h. JC-B waits for next allow day.
 *
 * Example B — that day/shift setting_allow ON, A finishes mid-cell:
 *   JC-A remain 4h, JC-B remain 8h, shift 10h
 *   → A=4h + B=6h on same card; B still needs 2h later.
 *
 * Example C — 07/11 leftover 2.2h, setting_allow ON:
 *   JC-A remain 7.9h → A=7.9h + B=2.1h (same cell; sum clamped to shift 10h).
 */
export function attributeFifoJcToOccupied(occupiedMap, cards = [], shiftList = [], opts = {}) {
  if (!occupiedMap?.size) return occupiedMap || new Map();
  const MIN_NEXT_H = Number(MIN_NEXT_JC_HOURS) >= 0 ? Number(MIN_NEXT_JC_HOURS) : 1;
  const shiftHrsOf = (n) => {
    const s = (shiftList || []).find((x) => Number(x.id) === Number(n));
    return Number(s?.hours) > 0 ? Number(s.hours) : SHIFT_HOURS;
  };
  /**
   * Setting allow = day + shift (mst shifts.setting_allow + active_days).
   * Never JC-level — same rule for every JC on that cell.
   */
  const cellAllowsNext = (date, shiftNo) => {
    const s = (shiftList || []).find((x) => Number(x.id) === Number(shiftNo));
    if (!s?.setting_allow) return false;
    return isShiftActiveOnDate(s, date);
  };
  const out = new Map();
  occupiedMap.forEach((v, key) => {
    const segs = Array.isArray(v?.segments) && v.segments.length ? v.segments : [v];
    out.set(key, {
      ...v,
      pjobcardno: "",
      /** Clear hours — manpower has no stored hrs; FIFO owns slice hours. */
      segments: segs.map((s) => ({ ...s, pjobcardno: "", fifoHours: null, hours: null })),
    });
  });

  const macs = new Set();
  out.forEach((_, key) => {
    const mac = String(key).split(":")[0];
    if (mac) macs.add(mac);
  });

  const todayYmdOpen = toDateKey(opts.today) || toDateKey(new Date());

  for (const mac of macs) {
    const cells = [];
    out.forEach((v, key) => {
      if (!String(key).startsWith(`${mac}:`)) return;
      const parts = String(key).split(":");
      const date = parts[1];
      const shift = Number(parts[2]);
      const full = shiftHrsOf(shift);
      const segs = v.segments || [];
      const hrs = cellBookedHours(segs, full);
      cells.push({ date, shift, hrs, parent: v, segs, full });
    });
    cells.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.shift - b.shift);

    /** Plan order — queue_seq FIFO (ignore Running pin; see sortPlanFifo). */
    const queue = planFifoQueue(cards, mac);
    let qi = 0;
    let remain = 0;
    /** Last date we painted any JC on this machine — next JC may continue from here. */
    let lastPaintDate = null;
    /** After an open JC finishes, next JC may only START on setting_allow cells. */
    let requireAllowToStart = false;
    let startedCurrent = false;
    const arm = () => {
      while (qi < queue.length) {
        const c = queue[qi];
        const done = String(c?.status || "").toLowerCase() === "complete";
        const need = jcRemainHours(c);
        if (done || !(need > 0)) {
          qi += 1;
          continue;
        }
        remain = need;
        startedCurrent = false;
        break;
      }
    };
    arm();

    for (const cell of cells) {
      /**
       * Explicit slice hours (after prior FIFO / legacy) → keep per-seg.
       * Else multiple operators share ONE shift capacity so next JC can fill leftover (no fake waste).
       */
      const hasExplicit = cell.segs.some((s) => Number(s?.hours) > 0);
      const slices = hasExplicit
        ? cell.segs
            .map((seg) => {
              const h = Number(seg.hours) > 0 ? Number(seg.hours) : 0;
              return { seg, left: Math.round(h * 100) / 100 };
            })
            .filter((x) => x.left > 0.05)
        : [{ seg: mergeCellOperators(cell.segs) || cell.segs[0], left: cell.full }];
      const outSegs = [];
      let firstJc = "";
      let cellLeft = cell.hrs;

      while (cellLeft > 0.05) {
        while (qi < queue.length && !(remain > 0.05)) {
          qi += 1;
          arm();
        }
        const card = queue[qi] || null;
        if (!card || !(remain > 0.05)) break;

        /**
         * Paint floor = cardPlanStartDate (past = real Start only).
         * Past before Start → never waive via continuity (operators stay, No JC yet).
         */
        if (!canPlanOnDate(card, cell.date, { today: todayYmdOpen })) {
          if (todayYmdOpen && String(cell.date) < String(todayYmdOpen)) break;
          const cont = lastPaintDate && String(cell.date) >= String(lastPaintDate);
          if (!cont) break;
        }

        const jc = String(card.job_card_no || "").trim();
        if (firstJc && jc !== firstJc) {
          /** Mid-cell next JC — this day+shift must allow. */
          if (!cellAllowsNext(cell.date, cell.shift)) break;
          if (cellLeft < MIN_NEXT_H) break;
        } else if (!startedCurrent && requireAllowToStart) {
          /** Fresh-cell start for next JC — wait for an allow day. */
          if (!cellAllowsNext(cell.date, cell.shift)) break;
        }
        if (!firstJc) firstJc = jc;

        let needAssign = Math.round(Math.min(cellLeft, remain) * 100) / 100;
        if (!(needAssign > 0.05)) break;

        for (const sl of slices) {
          if (!(needAssign > 0.05) || !(sl.left > 0.05) || !(cellLeft > 0.05)) continue;
          /** Clamp to cellLeft so A+B never exceeds shift hours (no 7.9+2.2=10.1). */
          const use = Math.round(Math.min(sl.left, needAssign, cellLeft) * 100) / 100;
          if (!(use > 0.05)) continue;
          outSegs.push({
            ...sl.seg,
            pjobcardno: jc,
            fifoHours: use,
            /** Slice hours so calendar usedHrs doesn’t double-count. */
            hours: use,
          });
          sl.left = Math.max(0, Math.round((sl.left - use) * 100) / 100);
          needAssign = Math.max(0, Math.round((needAssign - use) * 100) / 100);
          cellLeft = Math.max(0, Math.round((cellLeft - use) * 100) / 100);
          remain = Math.max(0, Math.round((remain - use) * 100) / 100);
          startedCurrent = true;
          lastPaintDate = cell.date;
          if (!(remain > 0.05)) requireAllowToStart = true;
        }
      }

      /** Untagged leftover (no JC left) — keep as waste slice for prune/display. */
      for (const sl of slices) {
        if (!(sl.left > 0.05)) continue;
        outSegs.push({
          ...sl.seg,
          pjobcardno: "",
          fifoHours: null,
          hours: sl.left,
        });
      }

      cell.parent.segments = outSegs.length ? outSegs : cell.segs;
      cell.parent.pjobcardno = firstJc;
      cell.segs = cell.parent.segments;
    }
  }

  /**
   * Past (< today): Completes overlay shift∩[act_start, act_end] on cells they cover.
   * Other past manpower keeps open FIFO JC (so Hold/Running never show as orphan "No JC yet").
   */
  const todayYmd = todayYmdOpen;
  if (todayYmd) {
    for (const mac of macs) {
      const pastCells = [];
      out.forEach((v, key) => {
        if (!String(key).startsWith(`${mac}:`)) return;
        const parts = String(key).split(":");
        const date = parts[1];
        const shift = Number(parts[2]);
        if (!date || !(date < todayYmd)) return;
        const full = shiftHrsOf(shift);
        const segs = Array.isArray(v.segments) && v.segments.length ? v.segments : [];
        pastCells.push({ key, date, shift, full, parent: v, segs });
      });
      pastCells.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.shift - b.shift);
      if (!pastCells.length) continue;

      const actMs = (v) => {
        if (!v) return null;
        const d = v instanceof Date ? v : new Date(v);
        return Number.isNaN(d.getTime()) ? null : d.getTime();
      };
      const clockMs = (ymd, clock) => {
        const m = String(clock || "").trim().match(/(\d{1,2}):(\d{2})/);
        if (!m || !ymd) return null;
        const d = new Date(`${ymd}T${String(m[1]).padStart(2, "0")}:${m[2]}:00`);
        return Number.isNaN(d.getTime()) ? null : d.getTime();
      };
      const shiftWin = (ymd, shId) => {
        const meta = (shiftList || []).find((x) => Number(x.id) === Number(shId));
        if (!meta) return null;
        const a = clockMs(ymd, meta.start_time || meta.start || meta.from_time);
        let b = clockMs(ymd, meta.end_time || meta.end || meta.to_time);
        if (a == null || b == null) return null;
        if (b <= a) b += 24 * 3600 * 1000;
        return { a, b, meta };
      };
      const doneQueue = (cards || [])
        .filter((c) => {
          if (String(c?.status || "").toLowerCase() !== "complete") return false;
          const id = c.machine_id == null || c.machine_id === "" ? UNASSIGNED : String(c.machine_id);
          if (id !== String(mac)) return false;
          return actMs(c.act_start) != null || actMs(c.log_start) != null;
        })
        .sort((a, b) => {
          const ta = actMs(a.act_start) || actMs(a.log_start) || 0;
          const tb = actMs(b.act_start) || actMs(b.log_start) || 0;
          if (ta !== tb) return ta - tb;
          return cmpQueueSeq(a, b);
        });

      const paintRange = (card) => {
        const a0 = actMs(card.act_start) || actMs(card.log_start);
        if (a0 == null) return null;
        let a1 = actMs(card.act_end);
        if (a1 == null || a1 <= a0) {
          const day = toDateKey(new Date(a0));
          if (day) {
            const end = new Date(`${day}T23:59:59`);
            a1 = Number.isNaN(end.getTime()) ? a0 + 60 * 1000 : Math.max(a0 + 60 * 1000, end.getTime());
          } else {
            a1 = a0 + 60 * 1000;
          }
        }
        return { a0, a1 };
      };
      const actDaySpan = (range) => {
        if (!range) return { s: null, e: null };
        const s = toDateKey(new Date(range.a0));
        const e = toDateKey(new Date(Math.max(range.a0, range.a1 - 1)));
        return { s, e: e || s };
      };
      const dayCovers = (range, ymd) => {
        const { s, e } = actDaySpan(range);
        return !!(s && ymd >= s && ymd <= (e || s));
      };
      const q1 = (h) => Math.round(Math.max(0, Number(h) || 0) * 10) / 10;
      const sliceHrs = (range, ymd, shId, fullHrs) => {
        if (!range) return 0;
        const win = shiftWin(ymd, shId);
        if (win) {
          const lo = Math.max(win.a, range.a0);
          const hi = Math.min(win.b, range.a1);
          if (hi > lo) {
            const h = (hi - lo) / 3600000;
            if (!(h > 0)) return 0;
            return h < 0.1 ? 0.1 : q1(h);
          }
          return 0;
        }
        if (!dayCovers(range, ymd)) return 0;
        return q1(Number(fullHrs) || 0);
      };
      const coversCell = (range, ymd, shId, fullHrs) => sliceHrs(range, ymd, shId, fullHrs) > 0;

      const jobs = doneQueue.map((c) => {
        const range = paintRange(c);
        let budget = 0;
        if (range) {
          for (const cell of pastCells) {
            const win = shiftWin(cell.date, cell.shift);
            if (win) {
              const lo = Math.max(win.a, range.a0);
              const hi = Math.min(win.b, range.a1);
              if (hi > lo) budget += (hi - lo) / 3600000;
            } else if (dayCovers(range, cell.date)) {
              budget += cell.full;
            }
          }
        }
        return {
          card: c,
          range,
          remain: Math.max(q1(budget), 0.1),
          painted: 0,
        };
      });

      for (const cell of pastCells) {
        const covering = jobs.filter((j) => j.range && coversCell(j.range, cell.date, cell.shift, cell.full));
        if (!covering.length) continue;

        const segs = cell.parent.segments || [];
        let openJcBefore = String(cell.parent.pjobcardno || "").trim();
        if (!openJcBefore) {
          for (const s of segs) {
            const jc = String(s?.pjobcardno || "").trim();
            if (jc) {
              openJcBefore = jc;
              break;
            }
          }
        }
        const hasExplicit = segs.some((s) => Number(s?.hours) > 0);
        const capacity = q1(
          hasExplicit
            ? segs.reduce((a, s) => a + (Number(s?.hours) > 0 ? Number(s.hours) : 0), 0)
            : cell.full
        );
        const baseSeg = mergeCellOperators(segs) || segs[0] || {};
        let cellLeft = capacity;
        const outSegs = [];
        let firstJc = "";

        for (let i = 0; i < covering.length; i += 1) {
          if (!(cellLeft > 0)) break;
          const job = covering[i];
          const jc = String(job.card.job_card_no || "").trim();
          if (!jc) continue;
          const nextA0 = covering[i + 1]?.range?.a0;
          const capped =
            nextA0 != null && job.range && nextA0 > job.range.a0 && nextA0 < job.range.a1
              ? { a0: job.range.a0, a1: nextA0 }
              : job.range;
          const slice = sliceHrs(capped, cell.date, cell.shift, cell.full);
          if (!(slice > 0)) continue;
          const take = q1(Math.min(cellLeft, job.remain, slice));
          if (!(take > 0)) continue;

          if (!firstJc) firstJc = jc;
          outSegs.push({ ...baseSeg, pjobcardno: jc, fifoHours: take, hours: take });
          job.painted = q1(job.painted + take);
          job.remain = Math.max(0, q1(job.remain - take));
          cellLeft = q1(Math.max(0, cellLeft - take));
        }

        if (!outSegs.length) continue;

        if (cellLeft > 0) {
          outSegs.push({
            ...baseSeg,
            pjobcardno: openJcBefore || "",
            fifoHours: openJcBefore ? cellLeft : null,
            hours: cellLeft,
          });
        }

        cell.parent.segments = outSegs;
        cell.parent.pjobcardno = firstJc || openJcBefore || "";
        out.set(cell.key, cell.parent);
      }

      const totalByJc = new Map();
      for (const job of jobs) {
        const jc = String(job.card.job_card_no || "").trim();
        if (jc && job.painted > 0) totalByJc.set(jc, job.painted);
      }
      for (const cell of pastCells) {
        const segs = cell.parent.segments || [];
        let changed = false;
        const next = segs.map((seg) => {
          const jc = String(seg?.pjobcardno || "").trim();
          const tot = jc ? totalByJc.get(jc) : null;
          if (tot == null) return seg;
          changed = true;
          return { ...seg, actTotalHrs: tot };
        });
        if (changed) {
          cell.parent.segments = next;
          out.set(cell.key, cell.parent);
        }
      }

      /**
       * Past orphan manpower → Running/Hold only on/after real Start.
       * Before Start → leave operators, No JC yet.
       */
      const openHead = (cards || [])
        .filter((c) => {
          const id = c.machine_id == null || c.machine_id === "" ? UNASSIGNED : String(c.machine_id);
          if (id !== String(mac)) return false;
          const st = String(c?.status || "").toLowerCase();
          return st === "running" || st === "hold";
        })
        .sort(cmpQueueSeq)[0];
      const openJc = String(openHead?.job_card_no || "").trim();
      const openHasStart = !!(toDateKey(openHead?.act_start) || toDateKey(openHead?.log_start));
      if (openJc && openHasStart) {
        for (const cell of pastCells) {
          if (!canPlanOnDate(openHead, cell.date, { today: todayYmdOpen })) continue;
          const segs = cell.parent.segments || [];
          const hasJc = segs.some((s) => String(s?.pjobcardno || "").trim());
          if (hasJc || String(cell.parent.pjobcardno || "").trim()) continue;
          const hasExplicit = segs.some((s) => Number(s?.hours) > 0);
          const capacity = q1(
            hasExplicit
              ? segs.reduce((a, s) => a + (Number(s?.hours) > 0 ? Number(s.hours) : 0), 0)
              : cell.full
          );
          if (!(capacity > 0)) continue;
          const baseSeg = mergeCellOperators(segs) || segs[0] || {};
          cell.parent.segments = [{ ...baseSeg, pjobcardno: openJc, fifoHours: capacity, hours: capacity }];
          cell.parent.pjobcardno = openJc;
          out.set(cell.key, cell.parent);
        }
      }
    }
  }
  return out;
}

/**
 * Actual working hint for Complete cards (wall-clock only when both stamps exist).
 * Calendar past paint prefers shift∩act totals stamped on segments.
 */
export function actDurationHours(card) {
  const a = card?.act_start ? new Date(card.act_start).getTime() : NaN;
  const b = card?.act_end ? new Date(card.act_end).getTime() : NaN;
  if (!Number.isFinite(a)) return 0;
  if (Number.isFinite(b) && b > a) return Math.round(((b - a) / 3600000) * 100) / 100;
  return 0;
}

function occSegsFifo(occ) {
  if (!occ) return [];
  if (Array.isArray(occ.segments) && occ.segments.length) return occ.segments;
  return [occ];
}

/** Hours already booked for jc on one date+shift cell. */
export function cellBookedForJc(occupiedMap, machineKey, shiftList, date, shift, jcNo) {
  if (!jcNo || !date || !Number.isFinite(Number(shift))) return 0;
  const occ = occupiedMap?.get?.(`${machineKey}:${String(date).slice(0, 10)}:${Number(shift)}`);
  if (!occ) return 0;
  const full = (() => {
    const s = (shiftList || []).find((x) => Number(x.id) === Number(shift));
    return Number(s?.hours) > 0 ? Number(s.hours) : SHIFT_HOURS;
  })();
  let h = 0;
  for (const seg of occSegsFifo(occ)) {
    if (String(seg?.pjobcardno || "") !== String(jcNo)) continue;
    h += segFifoHours(seg, full);
  }
  return Math.round(h * 100) / 100;
}

/**
 * True if this JC already has manpower on this machine before target cell.
 * Used when setting_allow=false: only continue existing JC, never start new.
 */
export function jcHasPriorManpower(occupiedMap, machineKey, jcNo, beforeDate, beforeShift) {
  const jc = String(jcNo || "").trim();
  if (!jc || !occupiedMap?.forEach) return false;
  const prefix = `${machineKey}:`;
  const bd = String(beforeDate || "").slice(0, 10);
  const bs = Number(beforeShift);
  if (!bd || !Number.isFinite(bs)) return false;
  let found = false;
  occupiedMap.forEach((v, key) => {
    if (found || !String(key).startsWith(prefix)) return;
    const parts = String(key).split(":");
    const d = parts[1];
    const sh = Number(parts[2]);
    if (String(d).localeCompare(bd) > 0) return;
    if (d === bd && sh >= bs) return;
    for (const seg of occSegsFifo(v)) {
      if (String(seg?.pjobcardno || "").trim() === jc) {
        found = true;
        return;
      }
    }
  });
  return found;
}

/**
 * Which JC to book when adding on a cell (empty or leftover).
 * Same machine FIFO as board (queue_seq). Prefer previous JC if still open
 * at this slot; else next. Head blocked by stage floor → wait (no jump),
 * except continuity after prior JC paint (same as attributeFifoJcToOccupied).
 */
export function jcForAddAtSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, targetDate, targetShift) {
  const queue = planFifoQueue(cards, machineKey);
  const td = String(toDateKey(targetDate) || targetDate || "").slice(0, 10);
  const slot = fifoJcForSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, targetDate, targetShift);
  const slotJc = String(slot.card?.job_card_no || "");
  /** Still needs hours; date floor may be waived for the FIFO slot card (continuity). */
  const open = (c) => {
    if (!c || String(c.status || "").toLowerCase() === "complete") return false;
    const jc = String(c.job_card_no || "");
    if (!canPlanOnDate(c, td) && jc !== slotJc) return false;
    return (
      addRemainAtSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, targetDate, targetShift, c.job_card_no) >
      0.05
    );
  };

  // Head still needs hours but FIFO has no card for this date → wait (do not jump).
  const head = queue.find((c) => {
    if (!c || String(c.status || "").toLowerCase() === "complete") return false;
    return jcRemainHours(c) > 0;
  });
  if (head && !slot.card && !canPlanOnDate(head, td)) return null;

  if (slot.card && open(slot.card)) return slot.card;

  const prevJcNo = previousOccupiedJcNo(
    occupiedMap,
    machineKey,
    shiftList,
    dateKeys,
    targetDate,
    targetShift
  );
  if (prevJcNo) {
    const prevIdx = queue.findIndex((c) => String(c.job_card_no) === String(prevJcNo));
    const prevCard = prevIdx >= 0 ? queue[prevIdx] : null;
    /** Continue first JC only — do not jump to next JC when FIFO gated (setting_allow). */
    if (prevCard && open(prevCard)) return prevCard;
    return null;
  }
  return queue.find((c) => open(c)) || null;
}

/**
 * Hours still to add for JC at this cell.
 * Uses this machine’s plan line (not another stage with the same JC#).
 */
export function addRemainAtSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, targetDate, targetShift, jcNo) {
  if (!jcNo) return 0;
  const td = String(toDateKey(targetDate) || targetDate || "").slice(0, 10);
  const ts = Number(targetShift);
  const card = planCardOnMachine(cards, machineKey, jcNo);
  if (!card) return 0;
  const before = remainNeedHours(card, occupiedMap, machineKey, shiftList, td, ts);
  const onCell = cellBookedForJc(occupiedMap, machineKey, shiftList, td, ts, jcNo);
  return Math.max(0, Math.round((before - onCell) * 100) / 100);
}

/** Remaining JC need; if beforeDate/beforeShift set, only count manpower before that cell. */
function remainNeedHours(card, occupiedMap, machineKey, shiftList, beforeDate = null, beforeShift = null) {
  const need = jcRemainHours(card);
  if (!(need > 0) || !occupiedMap?.forEach) return need;
  const jc = String(card?.job_card_no || "");
  const prefix = `${machineKey}:`;
  const bd = beforeDate != null ? String(beforeDate).slice(0, 10) : null;
  const bs = beforeShift != null && Number.isFinite(Number(beforeShift)) ? Number(beforeShift) : null;
  let h = 0;
  occupiedMap.forEach((v, key) => {
    if (!String(key).startsWith(prefix)) return;
    const parts = String(key).split(":");
    const d = parts[1];
    const sh = Number(parts[2]);
    if (bd != null && bs != null) {
      if (String(d).localeCompare(bd) > 0) return;
      if (d === bd && sh >= bs) return;
    }
    const full = (() => {
      const s = (shiftList || []).find((x) => Number(x.id) === Number(sh));
      return Number(s?.hours) > 0 ? Number(s.hours) : SHIFT_HOURS;
    })();
    for (const seg of occSegsFifo(v)) {
      if (String(seg?.pjobcardno || "") !== jc) continue;
      h += segFifoHours(seg, full);
    }
  });
  return Math.max(0, Math.round((need - h) * 100) / 100);
}

function previousOccupiedJcNo(occupiedMap, machineKey, shiftList, dateKeys, targetDate, targetShift) {
  const td = String(targetDate || "").slice(0, 10);
  const ts = Number(targetShift);
  const prefix = `${machineKey}:`;
  /** Prefer full occupied timeline (not just visible week) so mid-gap add sees prior JC. */
  const cells = [];
  if (occupiedMap?.forEach) {
    occupiedMap.forEach((v, key) => {
      if (!String(key).startsWith(prefix)) return;
      const parts = String(key).split(":");
      const date = parts[1];
      const shift = Number(parts[2]);
      if (!date || !Number.isFinite(shift)) return;
      cells.push({ date, shift, occ: v });
    });
  }
  if (!cells.length && Array.isArray(dateKeys)) {
    for (const date of dateKeys) {
      for (const sh of shiftsForDate(shiftList, date)) {
        cells.push({ date, shift: Number(sh.id), occ: occupiedMap?.get?.(`${machineKey}:${date}:${Number(sh.id)}`) });
      }
    }
  }
  cells.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.shift - b.shift);
  let last = "";
  for (const cell of cells) {
    if (cell.date === td && cell.shift === ts) return last;
    if (String(cell.date).localeCompare(td) > 0) return last;
    if (cell.date === td && cell.shift > ts) return last;
    const segs = occSegsFifo(cell.occ);
    for (let i = segs.length - 1; i >= 0; i -= 1) {
      const jc = String(segs[i]?.pjobcardno || "").trim();
      if (jc) {
        last = jc;
        break;
      }
    }
  }
  return last;
}

/** Which JC belongs on this date/shift (calendar walk — same rules as attributeFifoJcToOccupied). */
export function fifoJcForSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, targetDate, targetShift) {
  const queue = planFifoQueue(cards, machineKey);
  const shiftHrsOf = (n) => {
    const s = (shiftList || []).find((x) => Number(x.id) === Number(n));
    return Number(s?.hours) > 0 ? Number(s.hours) : SHIFT_HOURS;
  };
  const td = String(toDateKey(targetDate) || targetDate || "").slice(0, 10);
  const ts = Number(targetShift);
  if (!td || !Number.isFinite(ts)) return { card: queue[0] || null, gapBefore: false, remain: 0 };

  let qi = 0;
  let remain = 0;
  let requireAllowToStart = false;
  let startedCurrent = false;
  const arm = () => {
    while (qi < queue.length) {
      const c = queue[qi];
      const done = String(c?.status || "").toLowerCase() === "complete";
      const need = jcRemainHours(c);
      if (done || !(need > 0)) {
        qi += 1;
        continue;
      }
      remain = need;
      startedCurrent = false;
      break;
    }
  };
  arm();

  const cellAllowsNext = (date, shiftNo) => {
    const s = (shiftList || []).find((x) => Number(x.id) === Number(shiftNo));
    if (!s?.setting_allow) return false;
    return isShiftActiveOnDate(s, date);
  };

  /** Consume only manpower cells BEFORE target (later days never reduce remain here). */
  const prefix = `${machineKey}:`;
  const before = [];
  if (occupiedMap?.forEach) {
    occupiedMap.forEach((v, key) => {
      if (!String(key).startsWith(prefix)) return;
      const parts = String(key).split(":");
      const date = String(parts[1] || "").slice(0, 10);
      const shift = Number(parts[2]);
      if (!date || !Number.isFinite(shift)) return;
      if (date === td && shift === ts) return;
      if (date.localeCompare(td) > 0) return;
      if (date === td && shift > ts) return;
      before.push({ date, shift, occ: v });
    });
  }
  before.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.shift - b.shift);

  let gapBefore = false;
  let lastPaintDate = null;
  /** Gaps in dateKeys between last before-cell and target (optional UX flag). */
  if (Array.isArray(dateKeys) && dateKeys.length) {
    for (const date of dateKeys) {
      const dayShifts = shiftsForDate(shiftList, date);
      for (const sh of dayShifts) {
        const shift = Number(sh.id);
        if (date === td && shift === ts) break;
        if (String(date).localeCompare(td) > 0) break;
        if (date === td && shift >= ts) break;
        const has = before.some((c) => c.date === date && c.shift === shift);
        if (!has && remain > 0.05) gapBefore = true;
      }
    }
  }

  for (const cell of before) {
    const segs = occSegsFifo(cell.occ);
    if (!segs.length) continue;
    const full = shiftHrsOf(cell.shift);
    /** Only JC-tagged hours — waste must not burn the next JC’s remain. */
    let openHrs = 0;
    for (const seg of segs) {
      if (!String(seg?.pjobcardno || "").trim()) continue;
      openHrs += segFifoHours(seg, full);
    }
    openHrs = Math.round(openHrs * 100) / 100;
    while (openHrs > 0.05) {
      while (qi < queue.length && !(remain > 0.05)) {
        qi += 1;
        arm();
      }
      if (!(queue[qi] && remain > 0.05)) break;
      const take = Math.min(openHrs, remain);
      remain = Math.max(0, Math.round((remain - take) * 100) / 100);
      openHrs = Math.max(0, Math.round((openHrs - take) * 100) / 100);
      startedCurrent = true;
      lastPaintDate = cell.date;
      if (!(remain > 0.05)) requireAllowToStart = true;
    }
  }

  while (qi < queue.length && !(remain > 0.05)) {
    qi += 1;
    arm();
  }
  const card = queue[qi] && remain > 0.05 ? queue[qi] : null;
  if (card) {
    /** Same continuity as paint: act_start/sys/jobcarddt floor + prior paint. */
    if (!canPlanOnDate(card, td)) {
      const cont = lastPaintDate && td >= String(lastPaintDate);
      if (!cont) return { card: null, gapBefore: true, remain };
    }
    /** Next JC start on target only when setting_allow (matches BE paint). */
    if (requireAllowToStart && !startedCurrent && !cellAllowsNext(td, ts)) {
      return { card: null, gapBefore, remain };
    }
  }
  return { card, gapBefore, remain };
}

/** First shift slot after a job that used `shiftCount` shifts from (startDate, startShift). */
export function nextSlotAfter(startDate, startShift, shiftCount, shiftsPerDay = 1) {
  const n = Math.max(0, Math.floor(Number(shiftCount) || 0));
  const perDay = Math.max(1, Number(shiftsPerDay) || 1);
  if (!startDate) return null;
  const s0 = isValidShift(startShift, perDay) ? Number(startShift) : 1;
  const nextIndex = s0 - 1 + Math.max(n, 1);
  const dayOffset = Math.floor(nextIndex / perDay);
  const shift = (nextIndex % perDay) + 1;
  const d = new Date(`${startDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + dayOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return { date: `${y}-${m}-${day}`, shift };
}

function estimateEndDate(startDate, startShift, shiftCount, shiftsPerDay = 1) {
  const n = Math.max(0, Math.floor(Number(shiftCount) || 0));
  const perDay = Math.max(1, Number(shiftsPerDay) || 1);
  if (!startDate || !n) return startDate || null;
  const s0 = isValidShift(startShift, perDay) ? Number(startShift) : 1;
  const endIndex = s0 - 1 + n - 1;
  const dayOffset = Math.floor(endIndex / perDay);
  const d = new Date(`${startDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + dayOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Start unlock statuses for previous stage (mirror planSchedule.canStart). */
const PREV_STAGE_READY = new Set(["running", "hold", "complete"]);

function prevStageBlockReason(prevNo) {
  return `Stage ${prevNo} must be Running, Hold, or Complete first`;
}

/**
 * UI Start gate — Stage N needs previous Running | Hold | Complete.
 * Multi-machine same stage: any ready line unlocks Start.
 */
export function prevStageAllowsStart(card, allCards = []) {
  const stageNo = Number(card?.stage_no);
  if (!Number.isFinite(stageNo) || stageNo <= 1) return { ok: true, reason: null };
  const prevNo = stageNo - 1;
  const jc = String(card?.job_card_no || "").trim();
  if (!jc) return { ok: true, reason: null };
  const prevRows = (allCards || []).filter(
    (c) => String(c.job_card_no || "").trim() === jc && Number(c.stage_no) === prevNo
  );
  if (!prevRows.length) {
    return { ok: false, reason: prevStageBlockReason(prevNo) };
  }
  const ready = prevRows.some((c) => PREV_STAGE_READY.has(String(c.status || "").toLowerCase().trim()));
  if (ready) return { ok: true, reason: null };
  return { ok: false, reason: prevStageBlockReason(prevNo) };
}

/**
 * UI Complete gate (Rule 4A) — every previous-stage line must be Complete.
 * Hold on previous shows a clear reason; does not auto-complete later stages.
 */
export function prevStageAllowsComplete(card, allCards = []) {
  const stageNo = Number(card?.stage_no);
  if (!Number.isFinite(stageNo) || stageNo <= 1) return { ok: true, reason: null };
  const prevNo = stageNo - 1;
  const jc = String(card?.job_card_no || "").trim();
  if (!jc) return { ok: true, reason: null };
  const prevRows = (allCards || []).filter(
    (c) => String(c.job_card_no || "").trim() === jc && Number(c.stage_no) === prevNo
  );
  if (!prevRows.length) {
    return { ok: false, reason: `Stage ${prevNo} must be Complete first` };
  }
  const allDone = prevRows.every((c) => String(c.status || "").toLowerCase().trim() === "complete");
  if (allDone) return { ok: true, reason: null };
  const held = prevRows.some((c) => String(c.status || "").toLowerCase().trim() === "hold");
  if (held) {
    return { ok: false, reason: `Stage ${prevNo} is on Hold — Complete it first` };
  }
  return { ok: false, reason: `Stage ${prevNo} must be Complete first` };
}

/** FIFO actions — first open card only. Start manpower (day/night) is gated on BE. */
export function canFifoAction(card, columnCards, key, allCards = null) {
  if (!card || card.status === "Complete") return false;
  const ordered = sortBoardColumn(columnCards || []).filter((c) => c.status !== "Complete");
  const top = ordered[0];
  if (!(top && String(top.id) === String(card.id))) return false;

  const running = ordered.find((c) => c.status === "Running");
  if (key === "extend" || key === "hold") return card.status === "Running";
  if (key === "complete") {
    if (!(card.status === "Running" || card.status === "Hold")) return false;
    if (allCards != null && !prevStageAllowsComplete(card, allCards).ok) return false;
    return true;
  }
  if (key === "start") {
    if (card.status === "Running" || running) return false;
    if (!(card.status === "Planning" || card.status === "Hold")) return false;
    if (allCards != null && !prevStageAllowsStart(card, allCards).ok) return false;
    return true;
  }
  return false;
}

/** Shifts currently covered (base est_shifts + extra from estimate_date). */
export function effectivePlanShiftCount(card, shiftsPerDay = 1) {
  const base = Math.max(1, Math.floor(Number(card?.est_shifts) || 1));
  const stored = card?.estimate_date ? String(card.estimate_date).slice(0, 10) : null;
  const start = toDateKey(card?.date) || toDateKey(card?.sys_start);
  if (!stored || !start) return base;
  for (let n = base; n <= base + 120; n++) {
    const end = estimateEndDate(start, card.shift, n, shiftsPerDay);
    if (end && end >= stored) return n;
  }
  return base;
}

/** +1 production shift on display estimate (calendar is source of manpower). */
export async function extendPlanLineByShift(card, shiftsPerDay = 1) {
  const n = effectivePlanShiftCount(card, shiftsPerDay) + 1;
  const start = toDateKey(card?.date) || toDateKey(card?.sys_start);
  const end = estimateEndDate(start, card.shift, n, shiftsPerDay);
  if (!end) throw new Error("Cannot extend schedule.");
  return end;
}

export function columnHasRunning(columnCards = []) {
  return columnCards.some((c) => c.status === "Running");
}

function normAttrIds(ids) {
  return (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
}

/**
 * Machine visibility (Sequence / Manpower / Table):
 * - super_admin / admin → all machines
 * - user has attribute_ids → machines that share at least one attribute
 * - user has no attributes (but page permission) → only machines with no attributes
 */
export function filterMachinesByUserAttributes(machines = [], opts = {}) {
  const role = String(opts.role || opts.userType || "").toLowerCase();
  if (role === "super_admin" || role === "admin") return machines;
  const uSet = new Set(normAttrIds(opts.attributeIds ?? opts.attribute_ids));
  if (uSet.size) {
    return machines.filter((m) => {
      const mIds = normAttrIds(m.attributeIds ?? m.attribute_ids);
      if (!mIds.length) return false;
      return mIds.some((id) => uSet.has(id));
    });
  }
  return machines.filter((m) => !normAttrIds(m.attributeIds ?? m.attribute_ids).length);
}

function scopeBoardData(machines, cards, opts = {}) {
  const scopedMachines = filterMachinesByUserAttributes(machines, opts);
  const role = String(opts.role || opts.userType || "").toLowerCase();
  /** Admin / super_admin already got full machines — keep all cards. */
  if (role === "super_admin" || role === "admin") {
    return { machines: scopedMachines, cards };
  }
  const allowed = new Set(scopedMachines.map((m) => Number(m.id)));
  const scopedCards = (cards || []).filter((c) => {
    if (c?.machine_id == null || c.machine_id === "" || c.machine_id === UNASSIGNED) return false;
    return allowed.has(Number(c.machine_id));
  });
  return { machines: scopedMachines, cards: scopedCards };
}

/** Machines from helper — process_name comes from BE join (pm.procname). */
async function loadMachines(moduleName = PLANNING_MODULE) {
  const res = await machineMasterService.getViews({ ...viewPerms(moduleName), page: 1, limit: 1000 });
  return (res?.data || [])
    .map((m) => ({
      id: Number(m.maccode),
      code: m.macno || String(m.maccode),
      name: m.macname || m.label || `Machine ${m.maccode}`,
      processId: m.macproccode != null ? Number(m.macproccode) : null,
      processName: String(m.process_name || "").trim() || null,
      attributeIds: normAttrIds(m.attribute_ids),
    }))
    .filter((m) => m.id);
}

/** Plan stage of this card: same process, and the card's own stage when it has one (a process may repeat in another stage). */
function isCardStage(card, stage) {
  if (Number(stage?.process_id) !== Number(card?.processId)) return false;
  const stageNo = Number(card?.stage_no);
  return !(stageNo > 0) || Number(stage?.stage_no) === stageNo;
}

/**
 * Machines allowed for board DnD = Product Master machines of this item's stage + process.
 * Do NOT union all Machine Master machines of the process — that lets a card
 * move e.g. H-3 → H-1 and hours/shifts recalculate with the wrong rates.
 */
export function allowedMachineIdsForCard(card, machines = []) {
  const processId = Number(card?.processId);
  if (!Number.isFinite(processId) || processId <= 0) return new Set();
  const ids = new Set();
  const plan = Array.isArray(card?.process_plan) ? card.process_plan : [];
  const own = plan.find((s) => isCardStage(card, s));
  if (own?.move_machines?.length) {
    const current = card.machine_id == null ? null : String(card.machine_id);
    /** A split card of this JC already holds these machines (backend rejects duplicates). */
    const taken = new Set((own.machines || []).map((m) => String(m.machine_id)));
    if (current) ids.add(current);
    for (const id of own.move_machines.map(String)) if (!taken.has(id)) ids.add(id);
    return ids;
  }
  for (const stage of plan) {
    if (!isCardStage(card, stage)) continue;
    for (const m of stage?.machines || []) {
      if (m?.machine_id != null) ids.add(String(m.machine_id));
    }
  }
  /** Fallback only when JC has no machine pick yet for this process. */
  if (!ids.size) {
    for (const m of machines) {
      if (Number(m.processId) === processId) ids.add(String(m.id));
    }
  }
  return ids;
}

/** Packing → Packing M/C only; Rolling → Rolling M/C only (incl. PACK→PACK-C1). */
export function canMoveCardToMachine(card, toMachineId, machines = []) {
  if (toMachineId == null || toMachineId === "" || toMachineId === UNASSIGNED) return false;
  return allowedMachineIdsForCard(card, machines).has(String(toMachineId));
}

/** JC-selected machine for this process, else first master machine of that process. */
export function preferredMachineIdForCard(card, machines = []) {
  const processId = Number(card?.processId);
  const plan = Array.isArray(card?.process_plan) ? card.process_plan : [];
  const stage = plan.find((s) => isCardStage(card, s));
  const fromJc = (stage?.machines || []).map((m) => Number(m.machine_id)).filter((id) => id > 0);
  if (fromJc.length) return fromJc[0];
  const m = machines.find((x) => Number(x.processId) === processId);
  return m?.id ?? null;
}

/**
 * Only heal when card is clearly on another process's machine
 * (e.g. Rolling sitting on PACK). Same-process alts like PACK-C1 stay.
 */
export function healCardMachineMismatch(card, machines = []) {
  const processId = Number(card?.processId);
  const curId = card?.machine_id;
  if (!Number.isFinite(processId) || processId <= 0) return { card, changed: false };
  if (curId == null || curId === "" || curId === UNASSIGNED) return { card, changed: false };

  const curMac = machines.find((x) => Number(x.id) === Number(curId));
  const curProc = curMac != null ? Number(curMac.processId) : NaN;
  if (Number.isFinite(curProc) && curProc === processId) return { card, changed: false };
  if (canMoveCardToMachine(card, curId, machines)) return { card, changed: false };

  const mid = preferredMachineIdForCard(card, machines);
  if (mid == null || Number(mid) === Number(curId)) return { card, changed: false };
  const mac = machines.find((x) => Number(x.id) === Number(mid));
  return {
    card: {
      ...card,
      machine_id: Number(mid),
      machine: mac?.name || card.machine,
      machines: mac?.name ? [mac.name] : card.machines,
    },
    changed: true,
  };
}

/** Board: machine columns + prod_plan lines. */
export async function fetchBoard(opts = {}) {
  const mod = opts.permissionModule || PLANNING_MODULE;
  const [rawCards, machineList] = await Promise.all([fetchPlanLines(), loadMachines(mod)]);
  const nameByProc = new Map(
    machineList.filter((m) => m.processId && m.processName).map((m) => [String(m.processId), m.processName])
  );
  const procName = (pid) => (pid != null && pid !== "" ? nameByProc.get(String(pid)) || null : null);
  const byId = new Map(machineList.map((m) => [m.id, { ...m }]));
  for (const c of rawCards) {
    for (const m of stageMachines(firstStage(c.process_plan))) {
      if (!byId.has(m.id)) {
        const pid = c.processId != null ? Number(c.processId) : null;
        byId.set(m.id, {
          id: m.id,
          code: String(m.id),
          name: m.name,
          processId: pid,
          processName: procName(pid),
          attributeIds: [],
        });
      }
    }
  }
  const machineListFull = [...byId.values()];

  const healedWrites = [];
  const cards = rawCards.map((raw) => {
    const { card, changed } = healCardMachineMismatch(raw, machineListFull);
    if (changed) healedWrites.push(card);
    return card;
  });

  if (healedWrites.length) {
    await Promise.all(
      healedWrites.map((c) => updatePlanLineMachine(c, c.machine_id).catch(() => null))
    );
  }

  const machines = machineListFull
    .sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }))
    .map((m) => ({ ...m, status: machineBusyStatus(m.id, cards) }));

  const grouped = new Map();
  for (const c of cards) {
    const key = c.machine_id == null ? UNASSIGNED : String(c.machine_id);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(c);
  }
  /** Position from queue_seq board order. */
  const positioned = [];
  for (const list of grouped.values()) {
    sortBoardColumn(list.map((c) => ({ ...c, position: Number.NaN }))).forEach((c, i) => {
      positioned.push({ ...c, position: i });
    });
  }
  /** Attribute gate only on what the user sees — heal/merge stay global like before. */
  return scopeBoardData(machines, positioned, opts);
}

/** Calendar: prod_plan lines (+ full machine list like Board — for filter + idle rows). */
export async function fetchCalendar(opts = {}) {
  const mod = opts.permissionModule || MANPOWER_MODULE;
  const [cards, machineList] = await Promise.all([fetchPlanLines(), loadMachines(mod)]);
  const nameByProc = new Map(
    machineList.filter((m) => m.processId && m.processName).map((m) => [String(m.processId), m.processName])
  );
  const procName = (pid) => (pid != null && pid !== "" ? nameByProc.get(String(pid)) || null : null);
  const byId = new Map(machineList.map((m) => [m.id, { ...m }]));
  for (const c of cards) {
    const plan = Array.isArray(c.process_plan) ? c.process_plan : [];
    for (const stage of plan) {
      const pid = stage?.process_id != null ? Number(stage.process_id) : null;
      for (const m of stageMachines(stage)) {
        if (!byId.has(m.id)) {
          byId.set(m.id, {
            id: m.id,
            code: String(m.id),
            name: m.name,
            processId: pid,
            processName: procName(pid),
            attributeIds: [],
          });
        } else if (!byId.get(m.id).processName && pid) {
          byId.get(m.id).processName = procName(pid);
          if (byId.get(m.id).processId == null) byId.get(m.id).processId = pid;
        }
      }
    }
    if (c.machine_id != null && c.machine_id !== "" && !byId.has(Number(c.machine_id))) {
      const pid = c.processId != null ? Number(c.processId) : null;
      byId.set(Number(c.machine_id), {
        id: Number(c.machine_id),
        code: String(c.machine_id),
        name: c.machine || `Machine ${c.machine_id}`,
        processId: pid,
        processName: procName(pid),
        attributeIds: [],
      });
    }
  }
  const machines = [...byId.values()].sort((a, b) =>
    String(a.code).localeCompare(String(b.code), undefined, { numeric: true })
  );
  /** Attribute gate only on what the user sees — list build stays like before. */
  return scopeBoardData(machines, cards, opts);
}

/** Start / Hold / Complete → prod_plan.status. Hold may approve-on-save when opts.approve. */
export async function updatePlanLineStatus(cardOrId, status, remark = null, opts = {}) {
  const docno = typeof cardOrId === "object" ? resolvePlanLineDocno(cardOrId) : Number(cardOrId);
  const st = String(status || "").toLowerCase();
  if (!docno) throw new Error("Invalid plan line.");
  if (!["running", "hold", "complete", "pending", "planning"].includes(st)) throw new Error("Invalid status.");
  const note = String(remark || "").trim();
  const body = { status: st, ...(note ? { remark: note } : {}) };
  if (opts?.approve === true) body.approve = true;
  return planService.update(docno, body);
}

/** Board column drag → prod_plan.maccode only. */
export async function updatePlanLineMachine(cardOrId, toMachineId) {
  const docno = typeof cardOrId === "object" ? resolvePlanLineDocno(cardOrId) : Number(cardOrId);
  if (!docno) throw new Error("Invalid plan line.");
  const maccode = toMachineId == null || toMachineId === UNASSIGNED ? null : Number(toMachineId);
  await planService.update(docno, { maccode });
}

/** Manpower plan delete confirm — slot line (machine · date · shift), not JC. */
export function shiftBookingDeleteLabel({ machineLabel, date, shiftCode, shift }) {
  const d = formatDocDate(date) || String(date || "").slice(0, 10);
  const sc = String(shiftCode || (shift != null ? shift : "") || "Shift").trim();
  const mac = String(machineLabel || "Machine").trim();
  return `${mac} · ${d} · ${sc}`;
}

/** Props spread onto shared DeleteModal (calendar × / drawer — clear manpower plan). */
export const SHIFT_BOOKING_DELETE = {
  entityLabel: "shift manpower",
  nameKey: "name",
  warningMessage:
    "Only this machine · date · shift is cleared. Job cards stay on the board. Other days keep their manpower; calendar FIFO will refill from remaining slots.",
};

/**
 * Always clear the whole cell (all operators on that machine/date/shift).
 * Per-row id delete left half-operators and made 2 JCs look “broken”.
 */
export async function deletePlanShiftCell({ maccode, date, shift }) {
  const res = await planService.deleteShiftOp({
    maccode,
    date,
    shift: Number(shift) || 1,
  });
  if (res?.success === false) throw new Error(res?.message || "Remove failed");
  return res;
}

/**
 * After booking an earlier empty slot, FIFO pulls the next JC forward.
 * Later cells with manpower but no JC left (need already met, no next JC)
 * are removed so the old slot clears.
 */
export async function pruneOrphanManpowerAfterEarlierAdd({
  maccode,
  machineKey,
  cards = [],
  shiftList = [],
  occupiedMap,
  takes = [],
  emp_code = "",
  emp_name = "",
}) {
  if (!maccode || !machineKey || !takes.length || !occupiedMap) return 0;
  const mac = String(machineKey);
  const next = new Map();
  occupiedMap.forEach((v, key) => {
    const segs = Array.isArray(v?.segments) && v.segments.length ? v.segments : [v];
    next.set(key, {
      ...v,
      segments: segs.map((s) => ({ ...s })),
    });
  });
  for (const t of takes) {
    const date = String(t.date || "").slice(0, 10);
    const shift = Number(t.shift);
    if (!date || !Number.isFinite(shift)) continue;
    const key = `${mac}:${date}:${shift}`;
    const seg = {
      pjobcardno: "",
      emp_code,
      emp_name,
      hours: Number(t.hours_used) > 0 ? Number(t.hours_used) : null,
      id: null,
    };
    const cur = next.get(key);
    if (cur?.segments) cur.segments.push(seg);
    else next.set(key, { pjobcardno: "", emp_code, emp_name, hours: seg.hours, segments: [seg] });
  }

  const attributed = attributeFifoJcToOccupied(next, cards, shiftList);
  const earliest = [...takes].sort(
    (a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.shift) - Number(b.shift)
  )[0];
  const ad = String(earliest.date || "").slice(0, 10);
  const as = Number(earliest.shift);
  const savedKeys = new Set(takes.map((t) => `${mac}:${String(t.date).slice(0, 10)}:${Number(t.shift)}`));

  let removed = 0;
  const keys = [...attributed.keys()].filter((k) => String(k).startsWith(`${mac}:`));
  keys.sort((a, b) => {
    const pa = String(a).split(":");
    const pb = String(b).split(":");
    return String(pa[1]).localeCompare(String(pb[1])) || Number(pa[2]) - Number(pb[2]);
  });

  for (const key of keys) {
    if (savedKeys.has(key)) continue;
    const parts = String(key).split(":");
    const d = parts[1];
    const s = Number(parts[2]);
    if (!(d > ad || (d === ad && s > as))) continue;
    const occ = attributed.get(key);
    const segs = Array.isArray(occ?.segments) && occ.segments.length ? occ.segments : occ ? [occ] : [];
    if (!segs.length) continue;
    const hasJc = segs.some((seg) => String(seg?.pjobcardno || "").trim());
    if (hasJc) continue;
    /** Orphan cleanup only — clear whole cell, do not slide others up. */
    await deletePlanShiftCell({ maccode, date: d, shift: s });
    removed += 1;
  }
  return removed;
}
