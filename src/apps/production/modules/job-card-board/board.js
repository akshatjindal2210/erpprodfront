/**
 * Job Card Board + Calendar — rows from prod_plan (synced on authorized JC).
 */
import { planService } from "@/apps/production/lib/services/plan";
import { fetchPlanLines } from "@/apps/production/modules/plan/planTable";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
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

export function shiftsForDate(shifts, ymd) {
  return (Array.isArray(shifts) ? shifts : []).filter((s) => isShiftActiveOnDate(s, ymd));
}
/** Board / Calendar permission module (not Maintain Job Card). */
export const PLANNING_MODULE = "production_planning";
export { SHIFT_HOURS, isValidShift };
/**
 * Min leftover hours on a day/shift cell before FIFO starts the next JC
 * (only when that day+shift has setting_allow — never JC-level).
 * Change here later: 0 / 1 / 2 …
 *   0 → any leftover > ~0.05h takes next JC
 *   1 → default (skip sub-hour float crumbs)
 *   2 → only fill next JC if leftover ≥ 2h
 * Docs: frontend/readme/module-flow/formula.md Section 3.3
 */
export const MIN_NEXT_JC_HOURS = 1;
export const RANGE_MODES = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "2months", label: "2 Months" },
];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const STATUS_OPTS = ["Pending", "Planning", "Running", "Hold", "Complete"];
/** Stable filter options for Board / Plan toolbar (avoid new array each render). */
export const STATUS_FILTER_OPTIONS = [
  { label: "All", value: "all" },
  ...STATUS_OPTS.map((s) => ({ label: s, value: s })),
];

const MOD = PLANNING_MODULE;
const VIEW = () => helperPerms(MOD, "view");

/** prod_plan.docno from a board/calendar card. */
export function resolvePlanLineDocno(card) {
  const n = Number(card?.planLineDocno ?? card?.id);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** prod_jc.docno (history / rare JC links only — Planning writes use plan line). */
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

/** Unique process options from board cards (for ProductionFilters). */
export function collectProcessOptions(cards = []) {
  const map = new Map();
  for (const c of cards) {
    if (c.processId != null && c.process) {
      map.set(c.processId, { label: c.process, value: String(c.processId) });
    }
    for (const p of processStatusRows(c.process_plan)) {
      if (!map.has(p.processId)) map.set(p.processId, { label: p.processName, value: String(p.processId) });
    }
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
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

/** Machines linked to selected processes (from cards' process_plan). */
export function machineIdsForProcesses(cards = [], processIds = []) {
  if (!processIds.length || (processIds.length === 1 && processIds[0] === "__none__")) return null;
  const want = new Set(processIds.map(String));
  const out = new Set();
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
 * Board column order:
 * - Running top · Complete last
 * - Same status → JC no ASC (true FIFO: 14246 before 14247)
 * - Then jobcarddt · mp_start
 */
const BOARD_STATUS_RANK = { Running: 0, Hold: 2, Pending: 2, Planning: 2, Complete: 9 };

function jcNoSortKey(no) {
  const s = String(no || "").trim();
  const m = s.match(/(\d+)/);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

/** Tie-break: earlier JC no, then jobcarddt. */
function cmpJcNo(a, b) {
  const na = jcNoSortKey(a.job_card_no);
  const nb = jcNoSortKey(b.job_card_no);
  if (na !== nb) return na - nb;
  const ja = String(a.jobcarddt || "").slice(0, 10);
  const jb = String(b.jobcarddt || "").slice(0, 10);
  if (ja && jb && ja !== jb) return ja.localeCompare(jb);
  if (ja && !jb) return -1;
  if (!ja && jb) return 1;
  return String(a.job_card_no || "").localeCompare(String(b.job_card_no || ""));
}

/** Same-machine queue = plan start (date/mp_start/sys_start) ASC, then shift, then JC no. */
function cmpJcFifo(a, b) {
  const da = String(a.date || a.mp_start || a.sys_start || a.jobcarddt || "").slice(0, 10);
  const db = String(b.date || b.mp_start || b.sys_start || b.jobcarddt || "").slice(0, 10);
  if (da && db && da !== db) return da.localeCompare(db);
  if (da && !db) return -1;
  if (!da && db) return 1;
  const sa = Number(a.shift) || 1;
  const sb = Number(b.shift) || 1;
  if (sa !== sb) return sa - sb;
  return cmpJcNo(a, b);
}

export function sortBoardColumn(cards = []) {
  return [...cards].sort((a, b) => {
    const ra = BOARD_STATUS_RANK[a.status] ?? 5;
    const rb = BOARD_STATUS_RANK[b.status] ?? 5;
    if (ra !== rb) return ra - rb;
    return cmpJcFifo(a, b);
  });
}

/** Cards in one machine column, top → bottom (Running pinned to top). */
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
 * Calendar manpower FIFO — same JC order as board (NOT Running-first, NOT drag position).
 * 14246 fills every shift first; only then 14247. Delete Mon → Tue still starts with 14246.
 */
export function sortPlanFifo(cards = []) {
  return [...cards].sort((a, b) => {
    const aDone = String(a.status || "").toLowerCase() === "complete" ? 1 : 0;
    const bDone = String(b.status || "").toLowerCase() === "complete" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return cmpJcFifo(a, b);
  });
}

/** Machine queue for calendar manpower attribution (plan order). */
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
 * First day this plan line may run.
 * Prefer sys_start (cascaded: stage 2 = after stage 1 end), then mp_start, then JC date.
 */
export function cardPlanStartDate(card) {
  return toDateKey(card?.sys_start || card?.mp_start || card?.jobcarddt);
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

/** Hours still to plan after production entries (logged_hours from API). */
export function jcRemainHours(card) {
  const need = jcNeedHours(card);
  const logged = Math.max(0, Number(card?.logged_hours) || 0);
  return Math.max(0, Math.round((need - logged) * 100) / 100);
}

/**
 * Earliest manpower date per machine + JC.
 * Key = `${maccode}:${jc}` — Stage 1 / Stage 2 of same JC must not share one date.
 */
export function manpowerPlanDateByJc(occupiedMap) {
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
      if (!cur || d < cur) map.set(k, d);
    }
  });
  return map;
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

/**
 * Manpower rows have no JC — attach live board FIFO JC by consuming hours
 * chronologically per machine (plan queue + jcRemainHours). No session / extra table.
 *
 * Per occupied cell (prod_plan_manpower date+shift already exists):
 *   shiftHrs = Settings shift.hours
 *   remain   = plan need − logged  (carried across cells on this machine)
 *   paint    = min(cellLeft, remain, sliceLeft)   // never exceed cellLeft
 *   wasteHrs = max(0, shiftHrs − sum painted JC hours)
 *
 * First JC always takes as much as it can (min(cell, remain)).
 * Next JC on leftover only when (DAY + SHIFT level — never JC-level setting):
 *   1) first JC remain hit ~0 mid-cell (calc), AND
 *   2) THIS cell’s date+shift has Settings setting_allow ON (and shift active that day), AND
 *   3) leftover >= MIN_NEXT_H (skip only tiny float crumbs; 2h+ always fills next)
 *
 * Example A — that day/shift setting_allow OFF:
 *   JC-A remain 4h, shift 10h → A=4h, waste=6h.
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

    /** Plan order — first JC then next (ignore Running pin). */
    const queue = planFifoQueue(cards, mac);
    let qi = 0;
    let remain = 0;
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

        /** Stage 2+ — no JC on days before previous stage ends (sys_start). */
        const planStart = cardPlanStartDate(card);
        if (planStart && String(cell.date) < planStart) break;

        const jc = String(card.job_card_no || "").trim();
        /**
         * Next JC only after current remain is done mid-cell (calc),
         * THIS date+shift has setting_allow (not JC-level),
         * and leftover ≥ MIN_NEXT_JC_HOURS (board.js top — change 0/1/2 there).
         */
        if (firstJc && jc !== firstJc) {
          if (!cellAllowsNext(cell.date, cell.shift)) break;
          if (cellLeft < MIN_NEXT_H) break;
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
  return out;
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
 * JC to plan when adding on a slot (empty or OPEN leftover):
 * continue previous calendar JC if it still needs hours beyond what is
 * already on THIS cell; else next board FIFO JC.
 * Example: cell has JC-14238 @ 1.7h completing its need → OPEN click → 14240.
 */
export function jcForAddAtSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, targetDate, targetShift) {
  const queue = planFifoQueue(cards, machineKey);
  const td = String(toDateKey(targetDate) || targetDate || "").slice(0, 10);
  const ts = Number(targetShift);
  /** Still needs hours to ADD on open (excludes hours already on this cell). */
  const open = (c) => {
    if (!c || String(c.status || "").toLowerCase() === "complete") return false;
    const need = jcRemainHours(c);
    if (!(need > 0)) return false;
    const before = remainNeedHours(c, occupiedMap, machineKey, shiftList, td, ts);
    const onCell = cellBookedForJc(occupiedMap, machineKey, shiftList, td, ts, c.job_card_no);
    return Math.max(0, before - onCell) > 0.05;
  };
  const slot = fifoJcForSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, targetDate, targetShift);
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
    if (prevCard && open(prevCard)) return prevCard;
    for (let i = Math.max(0, prevIdx + 1); i < queue.length; i += 1) {
      if (open(queue[i])) return queue[i];
    }
  }
  return queue.find((c) => open(c)) || null;
}

/** Remain hours still to add for jc at slot (after counting this cell’s existing booking). */
export function addRemainAtSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, targetDate, targetShift, jcNo) {
  if (!jcNo) return 0;
  const td = String(toDateKey(targetDate) || targetDate || "").slice(0, 10);
  const ts = Number(targetShift);
  const card = (cards || []).find((c) => String(c.job_card_no) === String(jcNo));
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
      break;
    }
  };
  arm();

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
    }
  }

  while (qi < queue.length && !(remain > 0.05)) {
    qi += 1;
    arm();
  }
  const card = queue[qi] && remain > 0.05 ? queue[qi] : null;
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

/**
 * Board actions (per machine column) — first row only:
 * - Start / Hold / Complete only on the top card (drag bottom → top, then act)
 * - At most one Running · Pending = later stage locked
 */
export function canFifoAction(card, columnCards, key) {
  if (!card || card.status === "Complete") return false;
  const ordered = sortBoardColumn(columnCards || []).filter((c) => c.status !== "Complete");
  const top = ordered[0];
  const isTop = top && String(top.id) === String(card.id);
  const running = ordered.find((c) => c.status === "Running");

  if (key === "extend") return card.status !== "Complete";

  // Only the first row (top of queue) can Start / Hold / Complete.
  if (!isTop) return false;

  if (key === "hold") return card.status === "Running";
  if (key === "complete") return card.status === "Running" || card.status === "Hold";

  if (key === "start") {
    if (card.status === "Running") return false;
    if (running) return false;
    if (card.status === "Pending") return false;
    return card.status === "Planning" || card.status === "Hold";
  }
  return false;
}

/** Shifts currently covered (base est_shifts + extra from mp_end). */
export function effectivePlanShiftCount(card, shiftsPerDay = 1) {
  const base = Math.max(1, Math.floor(Number(card?.est_shifts) || 1));
  const stored = card?.estimate_date ? String(card.estimate_date).slice(0, 10) : null;
  if (!stored || !card?.date) return base;
  for (let n = base; n <= base + 120; n++) {
    const end = estimateEndDate(card.date, card.shift, n, shiftsPerDay);
    if (end && end >= stored) return n;
  }
  return base;
}

/** +1 production shift on mp_end (prod_plan). */
export async function extendPlanLineByShift(card, shiftsPerDay = 1) {
  const n = effectivePlanShiftCount(card, shiftsPerDay) + 1;
  const mp_end = estimateEndDate(card.date, card.shift, n, shiftsPerDay);
  if (!mp_end) throw new Error("Cannot extend schedule.");
  await updatePlanLineSchedule(card, card.date, mp_end);
  return mp_end;
}

export function columnHasRunning(columnCards = []) {
  return columnCards.some((c) => c.status === "Running");
}

/**
 * After drag reorder (nothing Running): anchor = previous column head start slot;
 * each card gets that window in order, then the next starts after est_shifts.
 */
export function cascadeColumnSchedules(orderedCards = [], anchor = {}, shiftsPerDay = 1) {
  const perDay = Math.max(1, Number(shiftsPerDay) || 1);
  if (!orderedCards.length) return [];
  let date = anchor.date || orderedCards[0].date || toDateKey(new Date());
  let shift = isValidShift(anchor.shift, perDay)
    ? Number(anchor.shift)
    : isValidShift(orderedCards[0].shift, perDay)
      ? Number(orderedCards[0].shift)
      : 1;
  const out = [];
  for (const card of orderedCards) {
    const est = Math.max(1, Math.floor(Number(card.est_shifts) || 1));
    const estimate_date = estimateEndDate(date, shift, est, perDay);
    out.push({
      ...card,
      date,
      shift,
      estimate_date,
      est_shifts: Number(card.est_shifts) > 0 ? Number(card.est_shifts) : est,
    });
    const next = nextSlotAfter(date, shift, est, perDay);
    if (!next) break;
    date = next.date;
    shift = next.shift;
  }
  return out;
}

function normAttrIds(ids) {
  return (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
}

/**
 * Machine visibility:
 * - super_admin / attributeMachineScope≠true → all (manual Production Planning view)
 * - attributeMachineScope → ONLY machines sharing user attribute_ids (untagged machines hidden)
 */
export function filterMachinesByUserAttributes(machines = [], opts = {}) {
  const role = String(opts.role || opts.userType || "").toLowerCase();
  if (role === "super_admin") return machines;
  if (opts.attributeMachineScope !== true) return machines;
  const uSet = new Set(normAttrIds(opts.attributeIds ?? opts.attribute_ids));
  /** Scoped session without attribute ids → show nothing (do not leak full list). */
  if (!uSet.size) return [];
  return machines.filter((m) => {
    const mIds = normAttrIds(m.attributeIds ?? m.attribute_ids);
    if (!mIds.length) return false;
    return mIds.some((id) => uSet.has(id));
  });
}

function scopeBoardData(machines, cards, opts = {}) {
  /** Unscoped (manual Planning view / super_admin path) — keep full list, no card drop. */
  if (opts.attributeMachineScope !== true) {
    return { machines, cards };
  }
  const scopedMachines = filterMachinesByUserAttributes(machines, opts);
  const allowed = new Set(scopedMachines.map((m) => Number(m.id)));
  const scopedCards = (cards || []).filter((c) => {
    if (c?.machine_id == null || c.machine_id === "" || c.machine_id === UNASSIGNED) return false;
    return allowed.has(Number(c.machine_id));
  });
  return { machines: scopedMachines, cards: scopedCards };
}

async function loadMachines() {
  const res = await machineMasterService.getViews({ ...VIEW(), page: 1, limit: 1000 });
  return (res?.data || [])
    .map((m) => ({
      id: Number(m.maccode),
      code: m.macno || String(m.maccode),
      name: m.macname || m.label || `Machine ${m.maccode}`,
      /** Process this machine belongs to (macproccode) — board DnD only within same process. */
      processId: m.macproccode != null ? Number(m.macproccode) : null,
      attributeIds: normAttrIds(m.attribute_ids),
    }))
    .filter((m) => m.id);
}

/**
 * Machines allowed for board DnD = Maintain JC picks for this process only.
 * Do NOT union all Machine Master machines of the process — that lets a card
 * move e.g. H-3 → H-1 and hours/shifts recalculate with the wrong rates.
 */
export function allowedMachineIdsForCard(card, machines = []) {
  const processId = Number(card?.processId);
  if (!Number.isFinite(processId) || processId <= 0) return new Set();
  const ids = new Set();
  const plan = Array.isArray(card?.process_plan) ? card.process_plan : [];
  for (const stage of plan) {
    if (Number(stage?.process_id) !== processId) continue;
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
  const stage = plan.find((s) => Number(s?.process_id) === processId);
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
  const [rawCards, machineList] = await Promise.all([fetchPlanLines(), loadMachines()]);
  const byId = new Map(machineList.map((m) => [m.id, { ...m }]));
  for (const c of rawCards) {
    for (const m of stageMachines(firstStage(c.process_plan))) {
      if (!byId.has(m.id)) {
        byId.set(m.id, { id: m.id, code: String(m.id), name: m.name, processId: null, attributeIds: [] });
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
  /** Position from FIFO board order (status + jobcarddt ASC) — not API DESC dump. */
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
  const [cards, machineList] = await Promise.all([fetchPlanLines(), loadMachines()]);
  const byId = new Map(machineList.map((m) => [m.id, { ...m }]));
  for (const c of cards) {
    const plan = Array.isArray(c.process_plan) ? c.process_plan : [];
    for (const stage of plan) {
      for (const m of stageMachines(stage)) {
        if (!byId.has(m.id)) {
          byId.set(m.id, {
            id: m.id,
            code: String(m.id),
            name: m.name,
            processId: stage?.process_id != null ? Number(stage.process_id) : null,
            attributeIds: [],
          });
        }
      }
    }
    if (c.machine_id != null && c.machine_id !== "" && !byId.has(Number(c.machine_id))) {
      byId.set(Number(c.machine_id), {
        id: Number(c.machine_id),
        code: String(c.machine_id),
        name: c.machine || `Machine ${c.machine_id}`,
        processId: c.processId != null ? Number(c.processId) : null,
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

/** Start / Hold / Complete → prod_plan.status (+ act_start / act_end on backend). */
export async function updatePlanLineStatus(cardOrId, status) {
  const docno = typeof cardOrId === "object" ? resolvePlanLineDocno(cardOrId) : Number(cardOrId);
  const st = String(status || "").toLowerCase();
  if (!docno) throw new Error("Invalid plan line.");
  if (!["running", "hold", "complete", "pending", "planning"].includes(st)) throw new Error("Invalid status.");
  await planService.update(docno, { status: st });
}

/**
 * Calendar / reorder → prod_plan.mp_start and/or mp_end.
 * planEnd: omit = leave; date string = set; null = clear (hours not fully planned yet).
 */
export async function updatePlanLineSchedule(cardOrId, dateKey, planEnd = undefined) {
  const docno = typeof cardOrId === "object" ? resolvePlanLineDocno(cardOrId) : Number(cardOrId);
  if (!docno) throw new Error("Invalid schedule.");
  const body = {};
  const day = toDateKey(dateKey);
  if (day) body.mp_start = day;
  if (planEnd !== undefined) {
    body.mp_end = planEnd == null ? null : toDateKey(planEnd) || planEnd;
  }
  if (!Object.keys(body).length) throw new Error("Invalid schedule.");
  await planService.update(docno, body);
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
export async function deletePlanShiftCell({ maccode, date, shift, skipRepack = false }) {
  const res = await planService.deleteShiftOp({
    maccode,
    date,
    shift: Number(shift) || 1,
    skip_repack: Boolean(skipRepack),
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
    await deletePlanShiftCell({ maccode, date: d, shift: s, skipRepack: true });
    removed += 1;
  }
  return removed;
}
