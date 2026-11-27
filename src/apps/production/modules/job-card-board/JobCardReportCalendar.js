"use client";

/**
 * Job Card Calendar — same table size / color / font as CL Task Report
 * (ReportBookingCalendar). Y: Process → Machine · X: Date → S1/S2/S3
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSelector } from "react-redux";
import { useDroppable } from "@dnd-kit/core";
import { UNASSIGNED, toDateKey, SHIFT_HOURS, resolveCardShiftStats, jcNeedHours, jcRemainHours, doneHoursFromCard, segFifoHours, shiftsForDate, jcForAddAtSlot, jcHasPriorManpower, isShiftActiveOnDate } from "@/apps/production/modules/job-card-board/board";
import { formatDocDate } from "@/platform/utils/core/utilHelper";
import { processStatusRows } from "@/apps/production/lib/constants/processStatus";
import { STICKY_SIZE, calendarShiftWidthPx } from "@/apps/production/lib/config/stickySize.config";
import { C, CALENDAR_LEGEND, CARD } from "@/apps/production/lib/config/calendarColors.config";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";
import { canEditCalendarMpToday, isProductionSuperAdmin } from "@/apps/production/lib/utils/productionSpecialPermissions";

const TIP_W = 240;
const TIP_H_EST = 168;

function tipCoords(rect) {
  if (!rect) return null;
  let top = rect.bottom + 6;
  let left = rect.left + rect.width / 2;
  if (typeof window !== "undefined") {
    if (top + TIP_H_EST > window.innerHeight - 8) top = Math.max(8, rect.top - TIP_H_EST - 6);
    left = Math.min(window.innerWidth - TIP_W / 2 - 8, Math.max(TIP_W / 2 + 8, left));
  }
  return { top, left };
}

const SNO_W = STICKY_SIZE.snoWidthPx;
const LABEL_W_DEFAULT = STICKY_SIZE.labelWidthPx.default;
const LABEL_W_MIN = STICKY_SIZE.labelWidthPx.min;
const LABEL_W_MAX = STICKY_SIZE.labelWidthPx.max;
const ROW_H = STICKY_SIZE.rowHeightPx;
const ROW_STACK_BAND = STICKY_SIZE.rowStackBandPx || 44;
const GROUP_H = STICKY_SIZE.groupHeightPx;
const HEADER_H = STICKY_SIZE.headerHeightPx;
const CAL_Z = STICKY_SIZE.zIndex;

/** Row grows with max JC count on that machine (visible dates). */
function rowHeightForJcCount(n) {
  const count = Math.max(1, Number(n) || 1);
  const grown = ROW_H + (count - 1) * ROW_STACK_BAND;
  /** Keep multi-JC slots readable even with waste/footer bands. */
  const minReadable = count * 72 + 24;
  return Math.max(grown, minReadable);
}

function uniqueJcCount(occ) {
  const segs = occSegs(occ);
  if (!segs.length) return 0;
  const set = new Set();
  for (const seg of segs) {
    const j = String(seg?.pjobcardno || "").trim();
    set.add(j || `#${seg?.id || set.size + 1}`);
  }
  return set.size;
}

function maxJcOnMachine(occupiedMap, machineKey, dateKeys, shiftList) {
  let max = 1;
  if (!occupiedMap?.get || !dateKeys?.length || !shiftList?.length) return max;
  for (const d of dateKeys) {
    for (const s of shiftsForDate(shiftList, d)) {
      const n = uniqueJcCount(occupiedMap.get(occKey(machineKey, d, s.id)));
      if (n > max) max = n;
    }
  }
  return max;
}

/**
 * Machine plan load (JC estimates on that machine — not manpower paint):
 * JC count · plan shifts/hours · remain hours (after logged).
 */
function machinePlanStats(machineKey, cards = [], hoursPerShift = SHIFT_HOURS) {
  const mid = String(machineKey);
  const machineCards = (cards || []).filter((c) => {
    const id = c.machine_id == null || c.machine_id === "" ? UNASSIGNED : String(c.machine_id);
    return id === mid;
  });
  let shifts = 0;
  let hours = 0;
  let remain = 0;
  for (const c of machineCards) {
    const s = resolveCardShiftStats(c, hoursPerShift);
    shifts += s.shifts;
    hours += s.hours;
    remain += jcRemainHours(c);
  }
  return {
    jc: machineCards.length,
    shifts,
    hours: Math.round(hours * 10) / 10,
    remain: Math.round(remain * 10) / 10,
  };
}

function useShiftWidth() {
  const [w, setW] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 1280));
  useEffect(() => {
    const onResize = () => setW(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return calendarShiftWidthPx(w);
}

/** Today column — header light / body dark (from calendarColors.config.js) */
export const TODAY_COLUMN = {
  headerBg: C.today,
  headerText: C.todayFg,
  bodyBg: C.todayBody,
  text: C.fg,
};

/** Live (running) shift — stronger green than whole today column. */
export const LIVE_SHIFT = {
  headerBg: C.live,
  headerText: C.liveFg,
  bodyBg: C.liveBody,
  ring: C.liveRing,
};

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "09:00:00" / "09:00" → "09:00" */
function fmtClockHm(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "";
  return `${String(m[1]).padStart(2, "0")}:${m[2]}`;
}

/** Shift start / end clocks (header: start left, end right). */
function shiftClocks(shift) {
  return {
    start: fmtClockHm(shift?.start_time || shift?.start || shift?.from_time),
    end: fmtClockHm(shift?.end_time || shift?.end || shift?.to_time),
  };
}

/**
 * True when ymd is today and wall clock is inside this shift window
 * (overnight: start > end → crosses midnight).
 */
function isShiftRunningNow(shift, ymd, now = new Date()) {
  if (!shift || !ymd || ymd !== toDateKey(now)) return false;
  const start = fmtClockHm(shift.start_time || shift.start || shift.from_time);
  const end = fmtClockHm(shift.end_time || shift.end || shift.to_time);
  if (!start || !end) return false;
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const nowHm = `${hh}:${mm}`;
  if (start <= end) return nowHm >= start && nowHm <= end;
  return nowHm >= start || nowHm <= end;
}

function isSundayYmd(ymd) {
  if (!ymd || ymd.length < 10) return false;
  const d = new Date(`${ymd.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return false;
  return d.getDay() === 0;
}

function weekdayLong(ymd) {
  if (!ymd || ymd.length < 10) return "";
  const d = new Date(`${ymd.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  return WEEKDAY[d.getDay()] || "";
}

function slotCellId(date, shift, machineId) {
  return `slot:${date}:${shift}:${machineId == null || machineId === "" ? UNASSIGNED : machineId}`;
}

export function parseCalSlot(id) {
  if (!String(id).startsWith("slot:")) return null;
  const parts = String(id).split(":");
  if (parts.length < 3) return null;
  return {
    date: parts[1],
    shift: Number(parts[2]),
    machineId: parts[3] === UNASSIGNED || parts[3] == null ? null : parts[3],
  };
}

function isFilterNone(ids = []) {
  return ids.length === 1 && ids[0] === "__none__";
}

function allowProcessId(processId, processIds = []) {
  if (!processIds.length) return true;
  if (isFilterNone(processIds)) return false;
  return processIds.map(String).includes(String(processId || 0));
}

function allowMachineKey(machineKey, machineIds = []) {
  if (!machineIds.length) return true;
  if (isFilterNone(machineIds)) return false;
  return machineIds.map(String).includes(String(machineKey));
}

/** Process stage that owns this card's scheduled machine (one home row per card). */
export function resolveCardProcessId(card) {
  const plan = Array.isArray(card?.process_plan) ? card.process_plan : [];
  const mid = card?.machine_id;
  if (mid != null && mid !== "") {
    for (const stage of plan) {
      const hit = (stage?.machines || []).some((m) => Number(m.machine_id) === Number(mid));
      if (hit) return Number(stage.process_id) || 0;
    }
  }
  const rows = processStatusRows(plan);
  if (rows.length) return Number(rows[0].processId) || 0;
  if (card?.process_ids?.length) return Number(card.process_ids[0]) || 0;
  return 0;
}

function ensureGroup(byProcess, processId, processName) {
  const pid = String(processId || 0);
  if (!byProcess.has(pid)) {
    byProcess.set(pid, {
      processId: processId || 0,
      processName: processName || "Process",
      machines: new Map(),
      cardCount: 0,
    });
  }
  return byProcess.get(pid);
}

function addMachineToGroup(group, { id, name, code }, macName, macCode) {
  const mid = id == null || id === "" ? UNASSIGNED : String(id);
  if (group.machines.has(mid)) return;
  group.machines.set(mid, {
    machineId: mid === UNASSIGNED ? null : Number(id) || id,
    machineKey: mid,
    name: name || macName.get(mid) || (mid === UNASSIGNED ? "Unassigned" : `Machine ${mid}`),
    code: mid === UNASSIGNED ? "" : code || macCode.get(mid) || String(mid),
  });
}

/**
 * Build Process → Machine rows.
 * Each job card sits on exactly one process (stage that owns its machine).
 * Stage machines stay under their own process only (NF-1 ≠ Tapping).
 */
export function buildProcessMachineRows(
  cards = [],
  machines = [],
  { processIds = [], machineIds = [], processOptions = [] } = {}
) {
  const macName = new Map(machines.map((m) => [String(m.id), m.name || m.code || `Machine ${m.id}`]));
  const macCode = new Map(machines.map((m) => [String(m.id), m.code || String(m.id)]));
  /** Scoped master list from board/calendar load — do not re-add machines only seen in process_plan. */
  const allowedMacIds = new Set((machines || []).map((m) => String(m.id)).filter((id) => id && id !== "undefined" && id !== "null"));
  const allowScopedMachine = (mid) => {
    if (mid == null || mid === "" || mid === UNASSIGNED) return true;
    return allowedMacIds.has(String(mid));
  };
  const processNameById = new Map(
    (processOptions || []).map((o) => [String(o.value), o.label || String(o.value)])
  );
  const byProcess = new Map();

  const seedMachines = () => {
    if (!machineIds.length || isFilterNone(machineIds)) return [];
    return machineIds.map((raw) => {
      const mid = String(raw);
      if (mid === UNASSIGNED) return { id: null, name: "Unassigned", code: "" };
      if (!allowScopedMachine(mid)) return null;
      const m = machines.find((x) => String(x.id) === mid);
      return {
        id: m?.id ?? (Number(mid) || mid),
        name: m?.name || macName.get(mid) || mid,
        code: m?.code || macCode.get(mid) || mid,
      };
    }).filter(Boolean);
  };

  // Seed empty planning rows only when Process filter is set (never a fake "Machines" group).
  if (processIds.length && !isFilterNone(processIds)) {
    const seededMacs = seedMachines();
    for (const pid of processIds) {
      const group = ensureGroup(byProcess, pid, processNameById.get(String(pid)) || `Process ${pid}`);
      for (const m of seededMacs) addMachineToGroup(group, m, macName, macCode);
    }
  }

  // Board parity: every master machine as a row (idle M/C too), under its process.
  for (const m of machines) {
    if (m?.id == null || m.id === "") continue;
    const mid = String(m.id);
    if (!allowMachineKey(mid, machineIds)) continue;
    const pid = m.processId;
    if (pid == null || pid === "" || !Number.isFinite(Number(pid)) || Number(pid) <= 0) continue;
    if (!allowProcessId(pid, processIds)) continue;
    const group = ensureGroup(
      byProcess,
      pid,
      processNameById.get(String(pid)) || `Process ${pid}`
    );
    addMachineToGroup(group, { id: m.id, name: m.name, code: m.code }, macName, macCode);
  }

  for (const card of cards) {
    const plan = Array.isArray(card.process_plan) ? card.process_plan : [];
    const rows = processStatusRows(plan);
    const processes = rows.length
      ? rows
      : card.process
        ? [{ processId: card.process_ids?.[0] || 0, processName: card.process, status: "pending" }]
        : [{ processId: 0, processName: "Unassigned process", status: "pending" }];

    const homePid = resolveCardProcessId(card);

    for (const p of processes) {
      if (!allowProcessId(p.processId, processIds)) continue;
      if (p.processName) processNameById.set(String(p.processId || 0), p.processName);

      const group = ensureGroup(
        byProcess,
        p.processId,
        p.processName || processNameById.get(String(p.processId || 0))
      );
      group.processName = p.processName || group.processName;

      // Stage machines only under their own process (NF-1 stays under Nut Forging).
      const stage = plan.find((s) => Number(s.process_id) === Number(p.processId));
      for (const m of stage?.machines || []) {
        const id = Number(m.machine_id);
        if (!id) continue;
        if (!allowScopedMachine(id)) continue;
        if (!allowMachineKey(String(id), machineIds)) continue;
        addMachineToGroup(
          group,
          { id, name: m.machine_name || m.name, code: macCode.get(String(id)) },
          macName,
          macCode
        );
      }

      // Chip + count only on the home process (scheduled machine's stage).
      if (String(p.processId || 0) !== String(homePid)) continue;
      group.cardCount += 1;
      const mid = card.machine_id == null ? UNASSIGNED : String(card.machine_id);
      if (!allowScopedMachine(mid)) continue;
      if (!allowMachineKey(mid, machineIds)) continue;
      addMachineToGroup(
        group,
        card.machine_id == null
          ? { id: null, name: "Unassigned", code: "" }
          : {
              id: card.machine_id,
              name: card.machine || macName.get(mid),
              code: macCode.get(mid),
            },
        macName,
        macCode
      );
    }
  }

  for (const g of byProcess.values()) {
    const named = processNameById.get(String(g.processId));
    if (named) g.processName = named;
  }

  return [...byProcess.values()]
    .filter((g) => g.machines.size > 0)
    .sort((a, b) => String(a.processName).localeCompare(String(b.processName)))
    .map((g, i) => ({
      sno: i + 1,
      processId: g.processId,
      processName: g.processName,
      cardCount: g.cardCount,
      machines: [...g.machines.values()].sort((a, b) =>
        String(a.code || a.name).localeCompare(String(b.code || b.name), undefined, { numeric: true })
      ),
    }));
}

function occKey(machineKey, date, shift) {
  return `${machineKey}:${date}:${Number(shift)}`;
}

function occSegs(occ) {
  if (!occ) return [];
  if (Array.isArray(occ.segments) && occ.segments.length) return occ.segments;
  return [occ];
}

function shiftFullHrs(shiftList, shiftNo) {
  const s = (shiftList || []).find((x) => Number(x.id) === Number(shiftNo));
  return Number(s?.hours) > 0 ? Number(s.hours) : SHIFT_HOURS;
}

/** Earliest planable date on this machine (sys_start after prior stage, else jobcarddt). */
function machineMinJobcarddt(cards, machineKey) {
  let min = null;
  for (const c of cards || []) {
    const mid = c.machine_id == null || c.machine_id === "" ? UNASSIGNED : String(c.machine_id);
    if (mid !== String(machineKey)) continue;
    const d = toDateKey(c.sys_start || c.jobcarddt);
    if (!d) continue;
    if (!min || d < min) min = d;
  }
  return min;
}

function fmtJc(no) {
  const s = String(no || "").trim();
  if (!s) return "—";
  return /^JC/i.test(s) ? s : `JC-${s}`;
}

function fmtH(h) {
  const n = Math.round((Number(h) || 0) * 10) / 10;
  return `${n}h`;
}

/** One machine label — avoid "N.F.1 · NF-1" / code·name doubles. */
function fmtMachineLabel(code, name) {
  const c = String(code || "").trim();
  const n = String(name || "").trim();
  if (!c) return n || "—";
  if (!n) return c;
  const norm = (s) => s.replace(/[\s.\-_]/g, "").toLowerCase();
  const cn = norm(c);
  const nn = norm(n);
  if (cn === nn || nn.includes(cn) || cn.includes(nn)) return c;
  return `${c} · ${n}`;
}

/**
 * Blue = setting_allow + this JC's current first paint cell.
 * Delete start → JC shifts to next; if that next has allow → blue there.
 * Allow OFF continue → grey (no blue).
 */
function cellIsBlue({ settingAllow, isStart }) {
  return !!(settingAllow && isStart);
}

/**
 * Setup on the JC's current first occupied cell when that cell has setting_allow.
 * After delete, new first allow cell gets setup again (matches blue shift).
 * Allow-OFF first cell → no setup hop onto a later allow day while continue leads.
 */
function buildSetupHrsMap(occupiedMap, cards, shiftList) {
  const out = new Map();
  if (!occupiedMap?.forEach) return out;
  const setupNeed = new Map();
  for (const c of cards || []) {
    const no = String(c.job_card_no || "").trim();
    const st = String(c.status || "").toLowerCase();
    if (st !== "running" && st !== "hold") continue;
    const h = Math.max(0, Number(c.est_setup_seconds) || 0) / 3600;
    if (!no || !(h > 0)) continue;
    setupNeed.set(no, h);
  }
  if (!setupNeed.size) return out;
  const allowsSetup = (date, sh) => {
    const s = (shiftList || []).find((x) => Number(x.id) === Number(sh));
    return !!s?.setting_allow && isShiftActiveOnDate(s, date);
  };
  const groups = new Map();
  occupiedMap.forEach((v, key) => {
    const [mac, date, shRaw] = String(key).split(":");
    const sh = Number(shRaw);
    if (!mac || !date || !Number.isFinite(sh)) return;
    const full = shiftFullHrs(shiftList, sh);
    for (const seg of occSegs(v)) {
      const jc = String(seg?.pjobcardno || "").trim();
      if (!jc || !setupNeed.has(jc)) continue;
      const gk = `${mac}:${jc}`;
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk).push({
        cellKey: key,
        date,
        shift: sh,
        hrs: segFifoHours(seg, full),
        allow: allowsSetup(date, sh),
      });
    }
  });
  for (const [gk, slots] of groups) {
    const jc = gk.slice(gk.indexOf(":") + 1);
    slots.sort((a, b) => a.date.localeCompare(b.date) || a.shift - b.shift);
    const first = slots[0];
    if (!first?.allow) continue;
    let left = setupNeed.get(jc) || 0;
    for (const s of slots) {
      if (left <= 0.05) break;
      if (!s.allow) break;
      const take = Math.min(s.hrs, left);
      out.set(`${s.cellKey}#${jc}`, Math.round(take * 100) / 100);
      left -= take;
    }
  }
  return out;
}

/** Total FIFO hours already allotted per JC (across visible occupancy). */
function buildJcUsedHoursMap(occupiedMap, shiftList = []) {
  const map = new Map();
  if (!occupiedMap?.forEach) return map;
  occupiedMap.forEach((v, key) => {
    const sh = Number(String(key).split(":")[2]);
    const full = shiftFullHrs(shiftList, sh);
    for (const seg of occSegs(v)) {
      const jc = String(seg?.pjobcardno || "").trim();
      if (!jc) continue;
      const h = segFifoHours(seg, full);
      map.set(jc, Math.round(((map.get(jc) || 0) + h) * 100) / 100);
    }
  });
  return map;
}

/**
 * First calendar column (date + shift) this JC paints on a machine.
 * Blue "start" = that one cell only — next shift same day stays grey.
 * Key = `${mac}:${jc}` → `${date}:${shift}`
 */
function buildJcFirstPaintCellMap(occupiedMap) {
  const map = new Map();
  if (!occupiedMap?.forEach) return map;
  occupiedMap.forEach((v, key) => {
    const [mac, date, shRaw] = String(key).split(":");
    const sh = Number(shRaw);
    if (!mac || !date || !Number.isFinite(sh)) return;
    for (const seg of occSegs(v)) {
      const jc = String(seg?.pjobcardno || "").trim();
      if (!jc) continue;
      const gk = `${mac}:${jc}`;
      const cell = `${date}:${sh}`;
      const prev = map.get(gk);
      if (!prev) {
        map.set(gk, cell);
        continue;
      }
      const [pd, ps] = prev.split(":");
      if (date < pd || (date === pd && sh < Number(ps))) map.set(gk, cell);
    }
  });
  return map;
}

function opsFromSeg(seg) {
  const codes = String(seg?.emp_code || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const names = String(seg?.emp_name || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (codes.length) return codes.map((c, i) => ({ code: c, name: names[i] || names[0] || c }));
  return names.map((n) => ({ code: "", name: n }));
}

function fmtQty(row) {
  const n = Number(row?.slotQty) || 0;
  if (!(n > 0)) return "";
  const total = Number(row?.qtyTotal) > 0 ? Number(row.qtyTotal) : 0;
  return total > n ? `${n.toLocaleString()} / ${total.toLocaleString()}` : n.toLocaleString();
}

/**
 * Cell face: this-shift hours vs JC need (not cumulative booked across days).
 * Example: shift 12h, need 51.9h → "12h / 51.9h" — never "24h" from other days.
 */
function fmtSlotDetail(slotHrs, need) {
  const s = Number(slotHrs) || 0;
  const n = Number(need) || 0;
  if (s > 0.05 && n > 0.05) return `${fmtH(s)} / ${fmtH(n)}`;
  if (s > 0.05) return fmtH(s);
  return n > 0.05 ? `need ${fmtH(n)}` : "";
}

/** Tooltip: logged + FIFO booked across days / need. */
function fmtProgress(done, planned, need) {
  const d = Number(done) || 0;
  const p = Number(planned) || 0;
  const n = Number(need) || 0;
  const left = [];
  if (d > 0.05) left.push(fmtH(d));
  if (p > 0.05) left.push((left.length ? "+" : "") + fmtH(p));
  const l = left.join("");
  if (l) return n > 0.05 ? `${l} / ${fmtH(n)}` : l;
  return n > 0.05 ? `need ${fmtH(n)}` : "";
}

/** Slot qty = run share × line qty, cap at line total. */
function slotQty(card, runH, totalRunH) {
  const line = Number(card?.qty) || 0;
  if (!(line > 0) || !(runH > 0.05) || !(totalRunH > 0.05)) return 0;
  return Math.min(line, Math.max(0, Math.round((line * runH) / totalRunH)));
}

/**
 * Simple calendar cell:
 * - Empty → + to plan manpower (always, if not past / before JC date)
 * - setting_allow ON → new JC / next JC / setup OK
 * - setting_allow OFF → only continue existing JC manpower (no new JC)
 * - Blue → setting_allow + this JC's first paint cell only (setup on that start).
 *   Delete start → next continue stays grey; setup does NOT hop to a later allow day.
 * - Grey → continue / setting_allow OFF / other JCs on same day without start
 */
function ShiftCell({
  date,
  shift,
  shiftMeta,
  machineKey,
  machineLabel,
  occupiedMap,
  cards = [],
  dateKeys = [],
  shiftList = [],
  cardByJc = null,
  jcUsedMap = null,
  setupHrsMap = null,
  jcFirstPaintCellMap = null,
  minJobcarddt,
  canAdd = false,
  canEdit = false,
  canDelete = false,
  isSa = false,
  /** Special permission: today (+ running shift) MP mutate. */
  canMpToday = false,
  isToday,
  todayKey,
  onPlanSlot,
  onRemoveSeg,
  onFillWasteNext,
  onRevokeWasteNext,
  shiftW,
  rowH = ROW_H,
  rowBg = C.bg,
}) {
  const id = slotCellId(date, shift, machineKey);
  const beforeJc = Boolean(minJobcarddt && date < minJobcarddt);
  const isPast = Boolean(todayKey && date < todayKey);
  const cellKey = occKey(machineKey, date, shift);
  const segs = occSegs(occupiedMap?.get?.(cellKey));
  const occupied = segs.length > 0;
  /** Past=SA · today=special/SA · future=ok. Empty before-JC (today/future) locked. */
  const canMutateDay = isSa || (!isPast && (isToday ? canMpToday : true));
  const locked = !canMutateDay || (!occupied && beforeJc && !isPast);
  const { setNodeRef, isOver } = useDroppable({ id, disabled: locked });
  const shiftHrs = Number(shiftMeta?.hours) > 0 ? Number(shiftMeta.hours) : SHIFT_HOURS;
  const shiftCode = shiftMeta?.code || shiftMeta?.short || `S${shift}`;
  /** Day+shift level (mst shifts.setting_allow) — never JC-level. Plan still OK when false. */
  const settingAllow = !!shiftMeta?.setting_allow && isShiftActiveOnDate(shiftMeta, date);

  const displayRows = [];
  for (let i = 0; i < segs.length; i += 1) {
    const seg = segs[i];
    const jcKey = String(seg.pjobcardno || "").trim();
    if (!jcKey) continue;
    const fh = Number(seg.fifoHours);
    const bookedH = Number(seg.hours) > 0 ? Number(seg.hours) : shiftHrs;
    const h = fh > 0 ? fh : bookedH;
    let row = displayRows.find((r) => r.jcKey === jcKey);
    if (!row) {
      const card = cardByJc?.get?.(jcKey) || null;
      const isComplete = String(card?.status || "").toLowerCase() === "complete";
      /** Complete total = painted shift∩act hours (seg), never wall-clock nights. */
      const segActTotal = Number(seg?.actTotalHrs);
      const actHrs = segActTotal > 0 ? segActTotal : 0;
      const need = isComplete && actHrs > 0 ? actHrs : jcNeedHours(card);
      const done = doneHoursFromCard(card);
      const planned = isComplete ? 0 : Math.max(0, (Number(jcUsedMap?.get?.(jcKey)) || 0) - done);
      const setupH = isComplete ? 0 : Math.max(0, Number(setupHrsMap?.get?.(`${cellKey}#${jcKey}`)) || 0);
      const cardSetupH = isComplete ? 0 : Math.max(0, Number(card?.est_setup_seconds) || 0) / 3600;
      row = {
        jcKey,
        jc: fmtJc(jcKey),
        hrs: 0,
        setupH,
        cardSetupH,
        need,
        actHrs,
        isComplete,
        done: isComplete ? actHrs : done,
        planned,
        item: card?.prime_item_code || card?.item_code || "",
        qty: Number(card?.qty) || 0,
        qtyTotal: Number(card?.qty_total) > 0 ? Number(card.qty_total) : Number(card?.qty) || 0,
        totalRunH: Math.max(0.05, need - cardSetupH),
        actTotalHrs: actHrs,
        /** Current first paint cell for this JC on this machine (moves after delete). */
        isUseDate: jcFirstPaintCellMap?.get?.(`${machineKey}:${jcKey}`) === `${date}:${Number(shift)}`,
        isSetup: setupH > 0,
        ops: opsFromSeg(seg),
      };
      displayRows.push(row);
    }
    row.hrs = Math.round((row.hrs + h) * 100) / 100;
    if (Number(seg?.actTotalHrs) > 0) {
      row.actTotalHrs = Number(seg.actTotalHrs);
      row.actHrs = row.actTotalHrs;
      if (row.isComplete) {
        row.need = row.actTotalHrs;
        row.done = row.actTotalHrs;
      }
    }
    const newOps = opsFromSeg(seg);
    for (const o of newOps) if (!row.ops.some((x) => (x.code || x.name) === (o.code || o.name))) row.ops.push(o);
  }
  for (const r of displayRows) {
    r.runH = Math.max(0, Math.round((r.hrs - r.setupH) * 100) / 100);
    r.slotQty = slotQty(cardByJc?.get?.(r.jcKey) || null, r.runH, r.totalRunH);
  }

  /**
   * Waste = leftover AFTER a JC painted on this cell (shift − JC hours).
   * Manpower booked but JC never started/ran = miss (full shift plan), NOT waste.
   */
  const jcHrsTotal = Math.round(displayRows.reduce((a, r) => a + (Number(r.hrs) || 0), 0) * 100) / 100;
  const manpowerOnly = occupied && displayRows.length === 0;
  const freeHrs = occupied && !manpowerOnly ? Math.max(0, Math.round((shiftHrs - jcHrsTotal) * 100) / 100) : 0;
  /** Past / waiting cells — booked operators (same as manpower plan), even with No JC yet. */
  const manpowerOps = [];
  if (manpowerOnly) {
    for (const seg of segs) {
      for (const o of opsFromSeg(seg)) {
        const key = o.code || o.name;
        if (!key || manpowerOps.some((x) => (x.code || x.name) === key)) continue;
        manpowerOps.push(o);
      }
    }
  }
  const manpowerOpsLabel = manpowerOps.map((o) => o.name).filter(Boolean).join(", ");
  // Calendar shows JC only after manpower occupy — no auto “Use date” preview from jobcarddt.
  const runTone = CARD.run;
  const blueTone = CARD.setup;
  const wasteTone = CARD.waste;
  const isMultiJc = displayRows.length > 1;
  /**
   * Empty cell: Setting allow → new JC OK.
   * Setting off → only if a JC already started earlier on this machine (manpower continue).
   */
  const continuingJc =
    !occupied && canAdd && !locked && !settingAllow
      ? jcForAddAtSlot(occupiedMap, cards, machineKey, shiftList, dateKeys, date, shift)
      : null;
  const canContinueOnly =
    !!continuingJc &&
    jcHasPriorManpower(occupiedMap, machineKey, continuingJc.job_card_no, date, shift);
  const canPlanEmpty = canAdd && !locked && ((isPast && isSa) || (isToday && canMpToday) || settingAllow || canContinueOnly);
  /** Next JC on leftover — only when THIS day+shift has setting_allow. */
  const canAddNextJc = canAdd && !locked && settingAllow;
  /** Empty cell → add only. Occupied → open (update / delete / view by permission). */
  const clickable = (!locked && canPlanEmpty) || occupied;
  /** Live = header only; body stays same today green for all today’s shifts. */
  const isLiveShift = isToday && isShiftRunningNow(shiftMeta, date);
  const idleBg = locked ? C.bg2 : isToday ? TODAY_COLUMN.bodyBg : rowBg;
  /** × — past=SA; today=special/SA; future=ok (not before JC). */
  const showDelete = Boolean(
    onRemoveSeg && canDelete && occupied && canMutateDay && (isPast ? isSa : !beforeJc)
  );
  const [tipPos, setTipPos] = useState(null);

  const openPlan = (e, intent = "add", opts = {}) => {
    e?.stopPropagation?.();
    if (locked && !occupied) return;
    if (!occupied && intent === "add" && !canPlanEmpty) return;
    if (opts.fromWasteNext && !canAddNextJc) return;
    const nextIntent = occupied && intent !== "add" ? "edit" : intent;
    /** Date gate (special/SA) + module add/edit. Delete-only still opens drawer. */
    const viewOnly =
      !canMutateDay ||
      (nextIntent === "add" ? !canAdd : !canEdit && !canAdd && !canDelete);
    onPlanSlot?.({
      date,
      shift,
      shiftCode,
      machineKey,
      machineId: machineKey === UNASSIGNED ? null : machineKey,
      machineLabel,
      viewOnly,
      shiftLocked: true,
      intent: nextIntent,
      fromWasteNext: !!opts.fromWasteNext,
    });
  };

  const jcHrsTotalRounded = jcHrsTotal;
  const summaryTip = occupied
    ? manpowerOnly
      ? `Manpower ${fmtH(shiftHrs)} · Miss`
      : `Used ${fmtH(jcHrsTotalRounded)} / ${fmtH(shiftHrs)}${freeHrs > 0.05 ? ` · waste ${fmtH(freeHrs)}` : ""}`
    : "";

  return (
    <div
      ref={setNodeRef}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : -1}
      onClick={(e) => openPlan(e, occupied ? "edit" : "add")}
      onKeyDown={(e) => {
        if (clickable && (e.key === "Enter" || e.key === " ")) openPlan(e, occupied ? "edit" : "add");
      }}
      className={`group/cell relative flex shrink-0 items-center justify-center p-1 ${
        clickable ? "cursor-pointer" : "cursor-default"
      }`}
      style={{
        width: shiftW,
        height: rowH,
        borderRight: `1px solid ${C.rowLine}`,
        backgroundColor: isOver ? C.bg3 : idleBg,
        boxShadow: !locked && isOver ? `inset 0 0 0 2px ${C.ring}` : undefined,
      }}
      onMouseEnter={(e) => {
        if (!locked && !isOver && !occupied) e.currentTarget.style.backgroundColor = C.bg3;
        if (summaryTip) setTipPos(tipCoords(e.currentTarget.getBoundingClientRect()));
      }}
      onMouseLeave={(e) => {
        if (!locked && !isOver && !occupied) e.currentTarget.style.backgroundColor = idleBg;
        setTipPos(null);
      }}
    >
      {locked && !occupied ? null : occupied ? (
        <>
          <div className="flex h-full w-full flex-col gap-0.5 overflow-hidden">
            {manpowerOnly ? (
              <div
                className={`relative flex min-h-[2.25rem] min-w-0 flex-1 flex-col justify-center overflow-hidden rounded-md px-1.5 py-1 ${
                  showDelete ? "pr-5" : ""
                }`}
                style={{
                  backgroundColor: runTone.bg,
                  color: runTone.text,
                  border: `1px solid ${runTone.border}`,
                }}
                title={
                  manpowerOpsLabel
                    ? `Miss — manpower booked (${manpowerOpsLabel}), job card not running`
                    : "Miss — manpower booked, job card not running"
                }
              >
                <p className="truncate text-[8px] font-black uppercase tracking-wide text-slate-500">{shiftCode}</p>
                <p className="truncate text-[11px] font-black">Manpower</p>
                <p className="truncate text-[8px] font-semibold text-slate-500">Miss</p>
                {manpowerOpsLabel ? (
                  <p className="truncate text-[8px] font-medium capitalize text-slate-600">{manpowerOpsLabel}</p>
                ) : null}
                <p className="truncate text-[9px] font-bold tabular-nums text-slate-600">{fmtH(shiftHrs)}</p>
                {showDelete ? (
                  <button
                    type="button"
                    title="Clear this shift manpower"
                    className="absolute right-0.5 top-0.5 z-[2] flex h-5 w-5 items-center justify-center rounded bg-white text-[11px] font-bold leading-none text-rose-600 shadow-sm hover:bg-rose-50"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveSeg({ machineKey, machineLabel, date, shift, shiftCode });
                    }}
                  >
                    ×
                  </button>
                ) : null}
              </div>
            ) : null}
            {displayRows.map((row, ri) => {
              const rowCard = cardByJc?.get?.(row.jcKey);
              const isComplete = row.isComplete || String(rowCard?.status || "").toLowerCase() === "complete";
              const isStart = row.isUseDate;
              const isSetup = !isComplete && row.isSetup && settingAllow && isStart;
              const isBlue = cellIsBlue({ settingAllow, isStart });
              const t = isBlue ? blueTone : runTone;
              /** Complete: no fake qty from planned rate — duration is actual. */
              const qtyLabel = isComplete ? "" : fmtQty(row);
              const opsLabel = row.ops.map((o) => o.name).filter(Boolean).join(", ");
              const actTotal = Number(row.actTotalHrs) > 0.05 ? Number(row.actTotalHrs) : Number(row.actHrs) || 0;
              const slotDetail = fmtSlotDetail(row.hrs, isComplete ? actTotal : row.need);
              const allProgress = isComplete
                ? actTotal > 0.05
                  ? `Actual ${fmtH(actTotal)}`
                  : ""
                : fmtProgress(row.done, row.planned, row.need);
              const dimCls = isBlue ? "opacity-90" : "text-slate-600";
              const dimClsSoft = isBlue ? "opacity-80" : "text-slate-500";
              const setupShowH =
                isSetup && row.setupH > 0.05
                  ? row.setupH
                  : !isComplete && isBlue && row.cardSetupH > 0.05
                    ? Math.min(row.cardSetupH, row.hrs || row.cardSetupH)
                    : 0;
              const runShowH =
                setupShowH > 0.05
                  ? Math.max(0, Math.round(((Number(row.hrs) || 0) - setupShowH) * 100) / 100)
                  : 0;
              const setupFace =
                setupShowH > 0.05
                  ? `Setup ${fmtH(setupShowH)} · Run ${fmtH(Math.max(0, runShowH))}`
                  : "";
              const actFace =
                isComplete && actTotal > 0.05
                  ? `Actual ${fmtH(row.hrs)} / ${fmtH(actTotal)}`
                  : "";
              return (
                <div
                  key={row.jcKey || ri}
                  role="button"
                  tabIndex={0}
                  title={`${row.jc}${row.item ? ` · ${row.item}` : ""} · ${shiftCode} · this shift ${fmtH(row.hrs)}${actFace ? `\n${actFace}` : ""}${setupFace ? ` · ${setupFace}` : ""}${allProgress ? `\n${allProgress}` : ""}${opsLabel ? `\n${opsLabel}` : ""}${qtyLabel ? `\nQty ${qtyLabel}` : ""}`}
                  className={`relative flex min-h-[2.5rem] min-w-0 flex-col justify-center overflow-hidden rounded-md px-1.5 py-1 cursor-pointer hover:ring-2 hover:ring-indigo-400/80 ${
                    showDelete ? "pr-5" : ""
                  }`}
                  style={{
                    /**
                     * Multi-JC same shift: equal half-half height (readable).
                     * Hours stay on label (0.1h / 7.9h) — layout not proportional to hrs.
                     */
                    flex: "1 1 0",
                    minHeight: isMultiJc ? 52 : undefined,
                    backgroundColor: t.bg,
                    color: t.text,
                    border: `1px solid ${t.border}`,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    openPlan(e, "edit");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.stopPropagation();
                      openPlan(e, "edit");
                    }
                  }}
                >
                  <div className="flex min-w-0 items-baseline justify-between gap-1">
                    <p className="min-w-0 truncate font-mono text-[11px] font-black tracking-tight">{row.jc}</p>
                    <p className="shrink-0 text-[10px] font-black tabular-nums">{fmtH(row.hrs)}</p>
                  </div>
                  {row.item ? (
                    <p className={`truncate text-[9px] font-bold uppercase tracking-wide ${isBlue ? "opacity-90" : ""}`}>{row.item}</p>
                  ) : null}
                  {setupFace ? (
                    <p className="truncate text-[8px] font-black uppercase tracking-wider opacity-90">{setupFace}</p>
                  ) : null}
                  {isComplete && actTotal > 0.05 ? (
                    <p className="truncate text-[8px] font-black uppercase tracking-wider opacity-90">
                      Actual {fmtH(row.hrs)} / {fmtH(actTotal)}
                    </p>
                  ) : slotDetail ? (
                    <p className={`truncate text-[9px] font-bold tabular-nums ${dimCls}`}>{slotDetail}</p>
                  ) : null}
                  {opsLabel ? <p className={`truncate text-[8px] font-medium capitalize ${dimClsSoft}`}>{opsLabel}</p> : null}
                  {qtyLabel ? <p className={`truncate text-[8px] font-bold tabular-nums ${dimClsSoft}`}>Qty {qtyLabel}</p> : null}
                  {showDelete ? (
                    <button
                      type="button"
                      title={
                        ri > 0
                          ? "Remove this next JC only — keep first JC + manpower"
                          : "Clear this shift manpower"
                      }
                      className="absolute right-0.5 top-0.5 z-[2] flex h-5 w-5 items-center justify-center rounded bg-white text-[11px] font-bold leading-none text-rose-600 shadow-sm hover:bg-rose-50"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (ri > 0) {
                          onRevokeWasteNext?.({ machineKey, date, shift });
                          return;
                        }
                        onRemoveSeg({ machineKey, machineLabel, date, shift, shiftCode });
                      }}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              );
            })}
            {!manpowerOnly && freeHrs > 0.05 ? (
              <div
                role={canAddNextJc ? "button" : undefined}
                tabIndex={canAddNextJc ? 0 : -1}
                className={`relative flex min-h-[1.5rem] shrink-0 flex-col items-center justify-center rounded-md px-1 ${
                  canAddNextJc ? "cursor-pointer hover:bg-slate-700/40" : "cursor-default"
                }`}
                style={{
                  flex: "0 0 auto",
                  padding: "2px 4px",
                  backgroundColor: wasteTone.bg,
                  color: wasteTone.text,
                  border: `1px dashed ${wasteTone.border}`,
                  opacity: canAddNextJc ? 1 : 0.75,
                }}
                title={
                  canAddNextJc
                    ? `Waste ${fmtH(freeHrs)} — click to put next JC in these hours (Setting allow)`
                    : !settingAllow
                      ? `Waste ${fmtH(freeHrs)} — Setting off on ${shiftCode}, next JC nahi`
                      : `Waste ${fmtH(freeHrs)}`
                }
                onClick={(e) => {
                  e.stopPropagation();
                  if (!canAddNextJc) return;
                  /** Enable next JC on leftover hours first → both cards show; blue only if setting_allow start/setup. */
                  onFillWasteNext?.({ machineKey, date, shift: Number(shift) });
                  openPlan(e, "add", { fromWasteNext: true });
                }}
                onKeyDown={(e) => {
                  if (!canAddNextJc) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    onFillWasteNext?.({ machineKey, date, shift: Number(shift) });
                    openPlan(e, "add", { fromWasteNext: true });
                  }
                }}
              >
                <span className="text-[9px] font-black tabular-nums leading-none">{fmtH(freeHrs)}</span>
                <span className="text-[7px] font-bold uppercase leading-none tracking-wide">waste</span>
                {canAddNextJc ? <span className="mt-0.5 text-[10px] font-bold leading-none">+ next</span> : null}
              </div>
            ) : null}
          </div>
          {tipPos && typeof document !== "undefined"
            ? createPortal(
                <div
                  className="pointer-events-none fixed w-64 rounded-md border border-slate-200 bg-white p-2.5 text-left shadow-lg"
                  style={{
                    top: tipPos.top,
                    left: tipPos.left,
                    transform: "translateX(-50%)",
                    zIndex: 9990,
                  }}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    {weekdayLong(date)} · {formatDocDate(date) || "—"} · {shiftCode}
                    {displayRows.length > 1 ? ` · ${displayRows.length} JC` : ""}
                  </p>
                  <p className="mb-1.5 truncate text-[11px] font-semibold text-slate-700">{machineLabel}</p>
                  {manpowerOnly ? (
                    <div className="mb-2 space-y-0.5">
                      <p className="text-[10px] tabular-nums text-slate-500">
                        Shift {fmtH(shiftHrs)} · Miss — job card not running
                      </p>
                      <p className="text-[11px] font-semibold text-slate-600">
                        Manpower booked · {fmtH(shiftHrs)}
                      </p>
                      {manpowerOpsLabel ? (
                        <p className="truncate text-[11px] font-medium capitalize text-slate-700">
                          {manpowerOpsLabel}
                        </p>
                      ) : (
                        <p className="text-[10px] text-slate-500">Miss — no operator name on record</p>
                      )}
                    </div>
                  ) : (
                    <p className="mb-2 text-[10px] tabular-nums text-slate-500">
                      Used {fmtH(jcHrsTotalRounded)} / {fmtH(shiftHrs)}
                      {freeHrs > 0.05
                        ? ` · waste ${fmtH(freeHrs)}`
                        : jcHrsTotalRounded >= shiftHrs - 0.05
                          ? " · full"
                          : ""}
                    </p>
                  )}
                  {displayRows.map((row, ri) => {
                    const tipCard = cardByJc?.get?.(row.jcKey);
                    const isComplete = String(tipCard?.status || "").toLowerCase() === "complete";
                    const isStart = row.isUseDate;
                    const isSetup = !isComplete && row.isSetup && settingAllow && isStart;
                    const isBlue = cellIsBlue({ settingAllow, isStart });
                    const qtyLabel = fmtQty(row);
                    const setupShowH =
                      isSetup && row.setupH > 0.05
                        ? row.setupH
                        : isBlue && row.cardSetupH > 0.05
                          ? Math.min(row.cardSetupH, row.hrs || row.cardSetupH)
                          : 0;
                    const runShowH =
                      setupShowH > 0.05
                        ? Math.max(0, Math.round(((Number(row.hrs) || 0) - setupShowH) * 100) / 100)
                        : 0;
                    const tipWhy =
                      setupShowH > 0.05
                        ? `Setup ${fmtH(setupShowH)} · Run ${fmtH(Math.max(0, runShowH))}`
                        : `This shift ${fmtH(row.hrs)}`;
                    return (
                      <div key={row.jcKey} className={ri ? "mt-1.5 border-t border-slate-100 pt-1.5" : ""}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-[12px] font-black text-indigo-700">{row.jc}</span>
                          <span className="text-[11px] font-bold tabular-nums text-slate-600">{fmtH(row.hrs)}</span>
                        </div>
                        {row.item ? (
                          <p className="truncate text-[10px] font-bold uppercase text-slate-600">{row.item}</p>
                        ) : null}
                        {row.ops.length ? (
                          <p className="truncate text-[10px] capitalize text-slate-600">{row.ops.map((o) => o.name).filter(Boolean).join(", ")}</p>
                        ) : null}
                        {qtyLabel ? (
                          <p className="text-[10px] font-bold tabular-nums text-slate-700">Qty {qtyLabel}</p>
                        ) : null}
                        <p
                          className="text-[10px] font-semibold"
                          style={{ color: isBlue ? CARD.setup.bg : "#334155" }}
                        >
                          {tipWhy}
                        </p>
                        {(() => {
                          const line = fmtSlotDetail(row.hrs, row.need);
                          return line ? (
                            <p className="text-[10px] font-semibold tabular-nums text-slate-600">{line}</p>
                          ) : null;
                        })()}
                        {(() => {
                          const all = fmtProgress(row.done, row.planned, row.need);
                          return all ? (
                            <p className="text-[9px] font-medium tabular-nums text-slate-500">All days {all}</p>
                          ) : null;
                        })()}
                      </div>
                    );
                  })}
                  {!manpowerOnly && freeHrs > 0.05 ? (
                    <div className="mt-1.5 border-t border-slate-100 pt-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase text-slate-500">
                          {canAddNextJc ? "Waste · + next" : !settingAllow ? "Waste · setting off" : "Waste"}
                        </span>
                        <span className="text-[11px] font-bold tabular-nums text-slate-600">{fmtH(freeHrs)}</span>
                      </div>
                    </div>
                  ) : null}
                </div>,
                document.body
              )
            : null}
        </>
      ) : locked ? null : canPlanEmpty ? (
        <span
          className="flex h-7 w-7 items-center justify-center rounded text-[16px] font-medium"
          style={{ color: C.muted }}
          title={
            settingAllow
              ? `Plan / new JC on ${shiftCode}`
              : `Manpower only on ${shiftCode} (Setting off — continue existing JC)`
          }
        >
          +
        </span>
      ) : (
        <span
          className="flex h-7 w-7 items-center justify-center rounded text-[10px] font-bold uppercase tracking-wide"
          style={{ color: C.muted, opacity: 0.45 }}
          title={`Setting off on ${shiftCode} — cannot add new JC (manpower only after JC started earlier)`}
        >
          —
        </span>
      )}
    </div>
  );
}

/** Compact KPIs — render at page top (not inside calendar grid). */
export function SummaryStrip({ cards = [], groups = [], occupiedMap = null }) {
  const stats = useMemo(() => {
    const machineSet = new Set();
    for (const g of groups) for (const m of g.machines) machineSet.add(m.machineKey);
    const occupiedJc = new Set();
    if (occupiedMap?.forEach) {
      occupiedMap.forEach((v, key) => {
        const mac = String(key).split(":")[0];
        if (machineSet.size && !machineSet.has(mac)) return;
        for (const seg of occSegs(v)) {
          const n = (seg?.pjobcardno || "").trim();
          if (n) occupiedJc.add(n);
        }
      });
    }
    return {
      processes: groups.length,
      machines: machineSet.size,
      cards: cards.length,
      occupied: occupiedJc.size,
      running: cards.filter((c) => c.status === "Running").length,
      hold: cards.filter((c) => c.status === "Hold").length,
    };
  }, [cards, groups, occupiedMap]);

  const items = [
    { key: "processes", label: "Processes", value: stats.processes, bar: "#4f46e5" },
    { key: "machines", label: "Machines", value: stats.machines, bar: "#696969" },
    { key: "cards", label: "In plan", value: stats.cards, bar: "#0284c7", hint: "Authorized JCs in this window" },
    { key: "occupied", label: "Occupied", value: stats.occupied, bar: "#0f766e", hint: "Live FIFO JC on manpower slots" },
    { key: "running", label: "Running", value: stats.running, bar: "#059669" },
    { key: "hold", label: "Hold", value: stats.hold, bar: "#e11d48" },
  ];

  return (
    <div className="shrink-0 border-b border-slate-200 bg-slate-50/80 px-3 py-1.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {items.map(({ key, label, value, bar, hint }) => (
          <div key={key} title={hint || undefined} className="flex items-baseline gap-1.5">
            <span className="h-2 w-0.5 shrink-0 rounded-full" style={{ backgroundColor: bar }} />
            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-500">{label}</span>
            <span className="text-[12px] font-black tabular-nums text-slate-800">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Calendar occupy grid: cells show + / Occ (no JC badges). Machine or cell click → plan drawer.
 */
export default function JobCardReportCalendar({
  dateKeys = [],
  cards = [],
  machines = [],
  processIds = [],
  machineIds = [],
  processOptions = [],
  /** Same as Board Load Wise — heaviest machine load first within each process. */
  loadWise = false,
  canAdd = false,
  canEdit = false,
  canDelete = false,
  onPlanSlot,
  onRemoveSeg,
  /** User clicked waste (+) — allow next FIFO JC on that cell’s leftover. */
  onFillWasteNext,
  /** × on 2nd+ JC — revoke waste fill; keep manpower. */
  onRevokeWasteNext,
  /** Map `${machineKey}:${date}:${shift}` → manpower + live FIFO JC. */
  occupiedMap = null,
  /** Settings → Shifts codes only (empty = add shifts in Settings). */
  shifts = [],
  /** Holidays `{ date, name }[]` — Sunday + holiday header red; hover shows name. */
  holidayDates = [],
  /** If true, pin scroll at range start; else open on today (past dates still scrollable left). */
  keepStartVisible = false,
}) {
  const user = useSelector(selectUser);
  const role = useSelector(selectRole);
  const isSa = isProductionSuperAdmin(user, role);
  const canMpToday = canEditCalendarMpToday(user, role);
  const today = toDateKey(new Date());
  const scrollRef = useRef(null);
  const labelScrollRef = useRef(null);
  const headerScrollRef = useRef(null);
  const syncingScroll = useRef(false);
  const shiftW = useShiftWidth();
  /** Hours / overnight / active_days from plan getShifts API. */
  const shiftList = useMemo(
    () =>
      (Array.isArray(shifts) ? shifts : []).map((s) => ({
        ...s,
        hours: Number(s.hours) > 0 ? Number(s.hours) : SHIFT_HOURS,
        overnight: !!s.overnight,
      })),
    [shifts]
  );
  const { holidaySet, holidayNameByYmd } = useMemo(() => {
    const set = new Set();
    const names = new Map();
    for (const row of holidayDates || []) {
      const ymd = String(row?.date ?? row ?? "").slice(0, 10);
      if (!ymd) continue;
      set.add(ymd);
      const name = String(row?.name || "").trim();
      if (name) names.set(ymd, name);
    }
    return { holidaySet: set, holidayNameByYmd: names };
  }, [holidayDates]);
  const isRedDay = (ymd) => isSundayYmd(ymd) || holidaySet.has(ymd);
  /** Empty = Sunday/holiday off — one quiet strip (Task holiday style). */
  const dayShiftsOf = useCallback((ymd) => shiftsForDate(shiftList, ymd), [shiftList]);
  const dateWidthOf = useCallback(
    (ymd) => shiftW * Math.max(1, dayShiftsOf(ymd).length),
    [dayShiftsOf, shiftW]
  );
  const dayTitle = (ymd) => {
    const name = holidayNameByYmd.get(ymd);
    return `${weekdayLong(ymd)}${name ? ` · Holiday: ${name}` : isSundayYmd(ymd) ? " · Sunday" : ""}`;
  };
  const dateOffsets = useMemo(() => {
    const offs = [];
    let x = 0;
    for (const ymd of dateKeys) {
      offs.push(x);
      x += dateWidthOf(ymd);
    }
    return offs;
  }, [dateKeys, dateWidthOf]);
  const datesWidth = useMemo(
    () => dateKeys.reduce((sum, ymd) => sum + dateWidthOf(ymd), 0),
    [dateKeys, dateWidthOf]
  );

  const cardByJc = useMemo(() => {
    const m = new Map();
    for (const c of cards || []) {
      const no = String(c.job_card_no || "").trim();
      if (no && !m.has(no)) m.set(no, c);
    }
    return m;
  }, [cards]);
  const jcUsedMap = useMemo(
    () => buildJcUsedHoursMap(occupiedMap, shiftList),
    [occupiedMap, shiftList]
  );
  const jcFirstPaintCellMap = useMemo(() => buildJcFirstPaintCellMap(occupiedMap), [occupiedMap]);
  const setupHrsMap = useMemo(
    () => buildSetupHrsMap(occupiedMap, cards, shiftList),
    [occupiedMap, cards, shiftList]
  );

  const [labelW, setLabelW] = useState(LABEL_W_DEFAULT);
  const resizingRef = useRef(false);

  const startLabelResize = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      const startWidth = labelW;
      const startX = e.clientX;
      const onMove = (ev) => {
        if (!resizingRef.current) return;
        setLabelW(Math.min(LABEL_W_MAX, Math.max(LABEL_W_MIN, startWidth + (ev.clientX - startX))));
      };
      const onUp = () => {
        resizingRef.current = false;
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      };
      resizingRef.current = true;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    },
    [labelW]
  );

  const hoursPerShift = useMemo(() => {
    if (!shiftList.length) return SHIFT_HOURS;
    const sum = shiftList.reduce((a, s) => a + (Number(s.hours) > 0 ? Number(s.hours) : SHIFT_HOURS), 0);
    return Math.round((sum / shiftList.length) * 10) / 10;
  }, [shiftList]);

  const groups = useMemo(() => {
    const raw = buildProcessMachineRows(cards, machines, { processIds, machineIds, processOptions });
    if (!loadWise) return raw;
    const loadOf = (machineKey) => machinePlanStats(machineKey, cards, hoursPerShift);
    const sorted = raw.map((g) => ({
      ...g,
      machines: [...g.machines].sort((a, b) => {
        const ta = loadOf(a.machineKey);
        const tb = loadOf(b.machineKey);
        if (tb.hours !== ta.hours) return tb.hours - ta.hours;
        if (tb.jc !== ta.jc) return tb.jc - ta.jc;
        if (tb.shifts !== ta.shifts) return tb.shifts - ta.shifts;
        return String(a.code || a.name).localeCompare(String(b.code || b.name), undefined, { numeric: true });
      }),
    }));
    sorted.sort((a, b) => {
      const ha = a.machines.reduce((s, m) => s + loadOf(m.machineKey).hours, 0);
      const hb = b.machines.reduce((s, m) => s + loadOf(m.machineKey).hours, 0);
      if (hb !== ha) return hb - ha;
      return String(a.processName).localeCompare(String(b.processName));
    });
    return sorted.map((g, i) => ({ ...g, sno: i + 1 }));
  }, [cards, machines, processIds, machineIds, processOptions, loadWise, hoursPerShift]);
  const leftSticky = SNO_W + labelW;

  const machineStatsMap = useMemo(() => {
    const m = new Map();
    for (const g of groups) {
      for (const mac of g.machines) {
        m.set(mac.machineKey, machinePlanStats(mac.machineKey, cards, hoursPerShift));
      }
    }
    return m;
  }, [groups, cards, hoursPerShift]);
  const todayIdx = dateKeys.indexOf(today);

  const dayCardCount = useMemo(() => {
    const map = new Map();
    for (const ymd of dateKeys) map.set(ymd, 0);
    for (const c of cards) {
      if (c.date && map.has(c.date)) map.set(c.date, (map.get(c.date) || 0) + 1);
    }
    return map;
  }, [cards, dateKeys]);

  const syncFromBody = useCallback((el) => {
    if (syncingScroll.current || !el) return;
    syncingScroll.current = true;
    if (labelScrollRef.current) labelScrollRef.current.scrollTop = el.scrollTop;
    if (headerScrollRef.current) headerScrollRef.current.scrollLeft = el.scrollLeft;
    syncingScroll.current = false;
  }, []);

  const syncFromLabels = useCallback((top) => {
    if (syncingScroll.current) return;
    syncingScroll.current = true;
    if (scrollRef.current) scrollRef.current.scrollTop = top;
    syncingScroll.current = false;
  }, []);

  const filterKey = `${(machineIds || []).join(",")}|${(processIds || []).join(",")}|${groups.length}`;

  /** Prefer first manpower date on visible M/Cs (filter), else today, else start. */
  const anchorIdx = useMemo(() => {
    const macs = new Set();
    for (const g of groups) for (const m of g.machines) macs.add(String(m.machineKey));
    let firstOcc = -1;
    if (occupiedMap?.size && macs.size && shiftList.length) {
      for (let i = 0; i < dateKeys.length; i += 1) {
        const d = dateKeys[i];
        const dayShifts = shiftsForDate(shiftList, d);
        let hit = false;
        for (const mac of macs) {
          for (const s of dayShifts) {
            const v = occupiedMap.get(occKey(mac, d, s.id));
            if (v && occSegs(v).length) {
              hit = true;
              break;
            }
          }
          if (hit) break;
        }
        if (hit) {
          firstOcc = i;
          break;
        }
      }
    }
    const filtered = (machineIds || []).length > 0 && !isFilterNone(machineIds);
    if (filtered && firstOcc >= 0) return firstOcc;
    if (todayIdx >= 0) return todayIdx;
    if (firstOcc >= 0) return firstOcc;
    return 0;
  }, [groups, occupiedMap, dateKeys, shiftList, todayIdx, machineIds]);

  /** Filter / fewer rows: pin V-scroll to top so left labels & grid stay aligned. */
  useEffect(() => {
    if (labelScrollRef.current) labelScrollRef.current.scrollTop = 0;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [filterKey]);

  /** After first pin for this range/filter, ignore occupancy reloads (delete was jumping to start). */
  const hScrollPinKeyRef = useRef("");
  useEffect(() => {
    if (keepStartVisible) return undefined;
    const rangeKey = `${filterKey}|${datesWidth}|${shiftList.length}`;
    if (hScrollPinKeyRef.current === rangeKey) return undefined;
    let cancelled = false;
    const go = () => {
      if (cancelled) return;
      const el = scrollRef.current;
      if (!el) return;
      const x = dateOffsets[Math.max(0, anchorIdx)] || 0;
      const max = Math.max(0, el.scrollWidth - el.clientWidth);
      const target = Math.max(0, Math.min(x, max));
      el.scrollLeft = target;
      if (headerScrollRef.current) headerScrollRef.current.scrollLeft = target;
    };
    go();
    const raf = requestAnimationFrame(() => requestAnimationFrame(go));
    const times = [60, 180, 400, 800].map((ms) => setTimeout(go, ms));
    const lock = setTimeout(() => {
      if (!cancelled) hScrollPinKeyRef.current = rangeKey;
    }, 850);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      times.forEach(clearTimeout);
      clearTimeout(lock);
    };
  }, [anchorIdx, dateOffsets, keepStartVisible, shiftList.length, datesWidth, filterKey, occupiedMap]);

  if (!dateKeys.length) {
    return (
      <p className="flex-1 py-10 text-center text-sm" style={{ backgroundColor: C.bg, color: C.muted }}>
        No dates
      </p>
    );
  }

  if (!shiftList.length) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center"
        style={{ backgroundColor: C.bg }}
      >
        <p className="text-sm font-medium" style={{ color: C.fg }}>
          No shifts configured
        </p>
        <p className="mt-1 text-xs" style={{ color: C.muted }}>
          Add shift codes in Settings → Shifts, then refresh.
        </p>
      </div>
    );
  }

  if (!groups.length) {
    const filtered = processIds.length > 0 || machineIds.length > 0;
    return (
      <div
        className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-10 text-center"
        style={{ backgroundColor: C.bg }}
      >
        <p className="text-sm font-medium" style={{ color: C.fg }}>
          {filtered ? "No rows for this filter" : "No job cards in this window"}
        </p>
        <p className="mt-1 text-xs" style={{ color: C.muted }}>
          {filtered
            ? "Clear Process / Machine filters, or pick machines that exist on authorized cards."
            : "Authorize cards in Maintain Job Card, then they appear here."}
        </p>
      </div>
    );
  }

  const labelCorner = (
    <div
      className="flex shrink-0 border-b"
      style={{
        width: leftSticky,
        height: HEADER_H,
        backgroundColor: C.soft2,
        borderColor: C.softLine,
      }}
    >
      <div
        className="flex items-end justify-center border-r pb-1"
        style={{ width: SNO_W, borderColor: C.softLine }}
      >
        <span className="text-[8px] font-bold uppercase" style={{ color: C.softMuted }}>
          #
        </span>
      </div>
      <div className="relative flex min-w-0 flex-1 items-end px-1.5 pb-1">
        <span className="truncate text-[9px] font-bold uppercase" style={{ color: C.softMuted }}>
          Process / Machine
        </span>
        <button
          type="button"
          aria-label="Resize label column"
          title="Drag to resize"
          onMouseDown={startLabelResize}
          className={`absolute right-0 top-0 h-full ${STICKY_SIZE.labelResizeHandleWidthClass} cursor-col-resize border-0 bg-transparent p-0 hover:bg-indigo-400/50 active:bg-indigo-500/60`}
          style={{ zIndex: CAL_Z.labelResizeHandle }}
        />
      </div>
    </div>
  );

  const dateHeader = (
    <div
      className="border-b"
      style={{
        width: datesWidth,
        height: HEADER_H,
        backgroundColor: C.soft,
        borderColor: C.softLine,
      }}
    >
      <div className="flex h-[16px] border-b" style={{ borderColor: C.softLine }}>
        {dateKeys.map((ymd) => {
          const redDay = isRedDay(ymd);
          const isToday = ymd === today;
          return (
            <div
              key={`wd-${ymd}`}
              data-cal-day={ymd}
              className="flex shrink-0 items-center justify-center border-r"
              style={{
                width: dateWidthOf(ymd),
                borderColor: C.softLine,
                backgroundColor: isToday ? C.today : redDay ? C.week : C.soft,
              }}
            >
              <span
                className={`text-[8px] leading-none ${isToday || redDay ? "font-black" : "font-bold"}`}
                style={{
                  color: redDay ? C.weekFg : isToday ? C.todayFg : C.softMuted,
                }}
              >
                {weekdayLong(ymd)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex h-[18px] border-b" style={{ borderColor: C.softLine }}>
        {dateKeys.map((ymd) => {
          const redDay = isRedDay(ymd);
          const isToday = ymd === today;
          const dmy = formatDocDate(ymd) || "—";
          const holidayName = holidayNameByYmd.get(ymd);
          return (
            <div
              key={`dn-${ymd}`}
              title={`${weekdayLong(ymd)} · ${dmy}${holidayName ? ` · Holiday: ${holidayName}` : ""}`}
              className="flex shrink-0 items-center justify-center border-r px-0.5"
              style={{
                width: dateWidthOf(ymd),
                borderColor: C.softLine,
                backgroundColor: isToday ? C.today : redDay ? C.week : C.soft,
              }}
            >
              <span
                className="text-center text-[9px] font-bold tabular-nums leading-tight"
                style={{
                  color: redDay ? C.weekFg : isToday ? C.todayFg : C.softFg,
                }}
              >
                {dmy}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex" style={{ height: HEADER_H - 34 }}>
        {dateKeys.map((ymd) => {
          const redDay = isRedDay(ymd);
          const isToday = ymd === today;
          const count = dayCardCount.get(ymd) || 0;
          const dayShifts = dayShiftsOf(ymd);
          const headBg = isToday ? C.today : redDay ? C.week : C.soft2;
          return (
            <div
              key={`sh-${ymd}`}
              className="flex shrink-0 border-r"
              style={{ width: dateWidthOf(ymd), borderColor: C.softLine }}
            >
              {!dayShifts.length ? (
                <div title={dayTitle(ymd)} className="h-full w-full" style={{ backgroundColor: headBg }} />
              ) : (
                dayShifts.map((s) => {
                  const live = isShiftRunningNow(s, ymd);
                  const { start: startHm, end: endHm } = shiftClocks(s);
                  const timeTip = startHm && endHm ? `${startHm}—${endHm}` : startHm || endHm || "";
                  /** Today = one soft green; running = slight mint + thin underline only. */
                  const bg = live ? LIVE_SHIFT.headerBg : headBg;
                  const codeColor = live ? LIVE_SHIFT.headerText : count > 0 ? C.softFg : C.softMuted;
                  const subColor = live ? LIVE_SHIFT.headerText : C.softMuted;
                  return (
                    <div
                      key={s.id}
                      title={`${weekdayLong(ymd)} · ${s.code || s.label} · ${s.hours}h${timeTip ? ` · ${timeTip}` : ""}${live ? " · Running" : ""} · ${count} cards`}
                      className="flex shrink-0 items-center border-r last:border-r-0 px-1.5"
                      style={{
                        width: shiftW,
                        borderColor: C.softLine,
                        backgroundColor: bg,
                        boxShadow: live ? `inset 0 -2px 0 ${LIVE_SHIFT.ring}` : undefined,
                      }}
                    >
                      <div className="flex w-full min-w-0 items-center justify-between gap-1">
                        <div className="flex shrink-0 flex-col items-center pl-0.5">
                          <span className="text-[8px] font-black tabular-nums leading-none" style={{ color: codeColor }}>
                            {s.short || s.code || `S${s.id}`}
                          </span>
                          <span className="text-[7px] font-semibold tabular-nums leading-none" style={{ color: subColor }}>
                            {s.hours}h
                          </span>
                        </div>
                        {timeTip ? (
                          <span className="min-w-0 truncate text-right text-[7px] font-bold tabular-nums leading-none" style={{ color: codeColor }}>
                            {timeTip}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col" style={{ backgroundColor: C.bg }}>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Frozen left — V-scroll synced from body; scrollbar hidden (was the left gap). */}
        <div
          className="flex shrink-0 flex-col border-r"
          style={{ width: leftSticky, backgroundColor: C.bg, borderColor: C.line }}
        >
          {labelCorner}
          <div
            ref={labelScrollRef}
            className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            onScroll={(e) => syncFromLabels(e.currentTarget.scrollTop)}
            style={{ backgroundColor: C.bg }}
          >
            {groups.map((group) => (
              <div key={`L-${group.processId || group.processName}`}>
                <div
                  className="flex border-b"
                  style={{
                    width: leftSticky,
                    height: GROUP_H,
                    backgroundColor: C.bg2,
                    borderColor: C.line,
                  }}
                >
                  <div
                    className="flex items-center justify-center border-r text-[10px] font-bold tabular-nums"
                    style={{ width: SNO_W, borderColor: C.line, color: C.fg }}
                  >
                    {group.sno}
                  </div>
                  <div className="flex min-w-0 flex-1 items-center px-1.5">
                    <p className="min-w-0 truncate text-[11px] font-bold" style={{ color: C.fg }} title={group.processName}>
                      {group.processName}
                      <span className="font-medium" style={{ color: C.muted }}>
                        {" "}
                        · {group.machines.length} M/C
                      </span>
                    </p>
                  </div>
                </div>
                {group.machines.map((mac, mIdx) => {
                  const rowBg = mIdx % 2 === 1 ? C.bg3 : C.bg;
                  const minJcDt = machineMinJobcarddt(cards, mac.machineKey);
                  const stats = machineStatsMap.get(mac.machineKey) || { jc: 0, shifts: 0, hours: 0, remain: 0 };
                  const rowH = rowHeightForJcCount(
                    maxJcOnMachine(occupiedMap, mac.machineKey, dateKeys, shiftList)
                  );
                  const focusDate =
                    dateKeys.find((d) => (!minJcDt || d >= minJcDt) && d >= today) ||
                    (minJcDt && dateKeys.includes(minJcDt) ? minJcDt : null) ||
                    dateKeys.find((d) => !minJcDt || d >= minJcDt) ||
                    dateKeys[0];
                  const macLabel = fmtMachineLabel(mac.code, mac.name);
                  return (
                    <div
                      key={`L-${group.processId}-${mac.machineKey}`}
                      className="flex"
                      style={{
                        width: leftSticky,
                        height: rowH,
                        backgroundColor: rowBg,
                        boxShadow: `inset 0 -2px 0 ${C.rowLine}`,
                      }}
                    >
                      <div className="border-r" style={{ width: SNO_W, borderColor: C.line }} />
                      <button
                        type="button"
                        className={`flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-1.5 py-1 pl-2 text-left ${canAdd ? "" : "cursor-default opacity-80"}`}
                        style={{ color: C.fg }}
                        title={
                          canAdd
                            ? `${macLabel} · ${stats.jc} JC · plan ${stats.hours}h · left ${stats.remain}h`
                            : `${macLabel} · no add permission to plan`
                        }
                        onMouseEnter={(e) => {
                          if (!canAdd) return;
                          e.currentTarget.style.backgroundColor = C.bg2;
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                        onClick={() => {
                          /** Machine heading → plan range (add permission required). */
                          if (!canAdd) return;
                          const seedDate =
                            focusDate ||
                            dateKeys.find((d) => d >= today) ||
                            dateKeys[0];
                          if (!seedDate) return;
                          onPlanSlot?.({
                            date: seedDate,
                            machineKey: mac.machineKey,
                            machineId: mac.machineKey === UNASSIGNED ? null : mac.machineKey,
                            machineLabel: macLabel,
                            viewOnly: false,
                            fromMachineHeader: true,
                            intent: "add",
                          });
                        }}
                      >
                        <p className="min-w-0 w-full truncate text-[13px] font-bold leading-tight" style={{ color: C.fg }}>
                          {macLabel}
                        </p>
                        <span
                          className="min-w-0 w-full truncate text-[11px] font-semibold tabular-nums leading-tight"
                          style={{ color: stats.jc || stats.shifts ? C.muted : C.softMuted }}
                        >
                          {stats.jc} JC · plan {stats.hours}h · left {stats.remain}h
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Dates — header H-scroll synced; body scrolls both ways */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div
            ref={headerScrollRef}
            className="shrink-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            onScroll={(e) => {
              if (syncingScroll.current) return;
              syncingScroll.current = true;
              if (scrollRef.current) scrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
              syncingScroll.current = false;
            }}
          >
            {dateHeader}
          </div>
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-width:thin] [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-[#0A0A0A] [&::-webkit-scrollbar-thumb]:rounded [&::-webkit-scrollbar-thumb]:bg-[#404040]"
            onScroll={(e) => syncFromBody(e.currentTarget)}
            style={{ scrollbarColor: `${C.line} ${C.bg}` }}
          >
            <div style={{ width: datesWidth, minWidth: datesWidth, backgroundColor: C.bg }}>
              {groups.map((group) => (
                <div
                  key={`R-${group.processId || group.processName}`}
                  className="border-b"
                  style={{ borderColor: C.line }}
                >
                  <div
                    className="flex border-b"
                    style={{
                      width: datesWidth,
                      height: GROUP_H,
                      backgroundColor: C.bg2,
                      borderColor: C.line,
                    }}
                  >
                    {dateKeys.map((ymd) => (
                      <div
                        key={`pg-${group.processId}-${ymd}`}
                        data-cal-col={ymd === today ? today : undefined}
                        className="shrink-0 border-r"
                        style={{
                          width: dateWidthOf(ymd),
                          borderColor: C.line,
                          backgroundColor: ymd === today ? TODAY_COLUMN.bodyBg : C.bg2,
                        }}
                      />
                    ))}
                  </div>
                  {group.machines.map((mac, mIdx) => {
                    const rowBg = mIdx % 2 === 1 ? C.bg3 : C.bg;
                    const minJcDt = machineMinJobcarddt(cards, mac.machineKey);
                    const rowH = rowHeightForJcCount(
                      maxJcOnMachine(occupiedMap, mac.machineKey, dateKeys, shiftList)
                    );
                    return (
                      <div
                        key={`R-${group.processId}-${mac.machineKey}`}
                        className="flex"
                        style={{
                          width: datesWidth,
                          height: rowH,
                          backgroundColor: rowBg,
                          boxShadow: `inset 0 -2px 0 ${C.rowLine}`,
                        }}
                      >
                        {dateKeys.map((ymd) => {
                          const dayShifts = dayShiftsOf(ymd);
                          const redDay = isRedDay(ymd);
                          return (
                            <div
                              key={`cells-${mac.machineKey}-${ymd}`}
                              data-cal-col={ymd === today ? today : undefined}
                              className="flex shrink-0 border-r"
                              style={{ width: dateWidthOf(ymd), borderColor: C.line }}
                            >
                              {!dayShifts.length ? (
                                <div
                                  title={dayTitle(ymd)}
                                  className="h-full w-full"
                                  style={{
                                    height: rowH,
                                    backgroundColor:
                                      ymd === today ? TODAY_COLUMN.bodyBg : redDay ? C.bg2 : rowBg,
                                  }}
                                />
                              ) : (
                                dayShifts.map((s) => (
                                  <ShiftCell
                                    key={s.id}
                                    date={ymd}
                                    shift={s.id}
                                    shiftMeta={s}
                                    machineKey={mac.machineKey}
                                    machineLabel={fmtMachineLabel(mac.code, mac.name)}
                                    occupiedMap={occupiedMap}
                                    cards={cards}
                                    dateKeys={dateKeys}
                                    shiftList={shiftList}
                                    cardByJc={cardByJc}
                                    jcUsedMap={jcUsedMap}
                                    setupHrsMap={setupHrsMap}
                                    jcFirstPaintCellMap={jcFirstPaintCellMap}
                                    minJobcarddt={minJcDt}
                                    canAdd={canAdd}
                                    canEdit={canEdit}
                                    canDelete={canDelete}
                                    isSa={isSa}
                                    canMpToday={canMpToday}
                                    isToday={ymd === today}
                                    todayKey={today}
                                    onPlanSlot={onPlanSlot}
                                    onRemoveSeg={onRemoveSeg}
                                    onFillWasteNext={onFillWasteNext}
                                    onRevokeWasteNext={onRevokeWasteNext}
                                    shiftW={shiftW}
                                    rowH={rowH}
                                    rowBg={rowBg}
                                  />
                                ))
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* <div className="z-10 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200 bg-white px-3 py-1.5">
        <span className="text-[10px] font-semibold text-slate-500">
          {groups.length} processes · {groups.reduce((n, g) => n + g.machines.length, 0)} machines
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-500 sm:ml-auto">
          <span className="inline-flex items-center gap-1.5"><span className="text-slate-300">+</span> Empty</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-emerald-600" /> Single</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-amber-500" /> Setup / multi</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm border border-dashed border-slate-300" /> Free</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> Past</span>
        </div>
      </div> */}

      <div className="z-10 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-1.5" style={{ backgroundColor: C.bg, borderColor: C.line, color: C.muted }} >
        <span className="text-[10px] font-semibold">
          {groups.length} processes · {groups.reduce((n, g) => n + g.machines.length, 0)} machines
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold sm:ml-auto">
          {CALENDAR_LEGEND.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1.5">
              {item.kind === "plus" ? (
                <span style={{ color: item.swatch }}>+</span>
              ) : (
                <span
                  className="h-2.5 w-4 rounded-sm"
                  style={{
                    backgroundColor: item.swatch,
                    boxShadow: undefined,
                  }}
                />
              )}
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
