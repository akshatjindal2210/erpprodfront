"use client";

/**
 * Plan shift drawer (Calendar manpower)
 * -------------------------------------
 * Cell click → one day + one shift + operator (same UI).
 * Machine heading → same UI + shift select; range = calendar Week/Month (dateKeys).
 *
 * FIFO on this machine matches board order. Running = Save target; Next = later JCs.
 * Same JC# on another machine/stage is ignored (planCardOnMachine).
 */
import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Loader2, Printer } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import { planService } from "@/apps/production/lib/services/plan";
import { planFifoQueue, planCardOnMachine, toDateKey, SHIFT_HOURS, jcNeedHours, jcRemainHours, segFifoHours, cellBookedHours, fifoJcForSlot, jcForAddAtSlot, addRemainAtSlot,
  jcHasPriorManpower, cardPlanStartDate, SHIFT_BOOKING_DELETE, shiftBookingDeleteLabel, deletePlanShiftCell, isShiftActiveOnDate, pruneOrphanManpowerAfterEarlierAdd,
  shiftsForDate } from "@/apps/production/modules/job-card-board/board";
import { formatDocDate } from "@/platform/utils/core/utilHelper";
import { DrawerSection } from "@/apps/production/modules/shortage/primeItem";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY } from "@/apps/ims/lib/helpers/masterListUi";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";
import { canEditCalendarMpToday, canMutateCalendarMpDate, isProductionSuperAdmin } from "@/apps/production/lib/utils/productionSpecialPermissions";
import { manpowerShiftLabelSizeText, printManpowerShiftStickers } from "@/apps/production/lib/helpers/manpowerShiftLabel";

const slotKey = (date, shift) => `${date}:${Number(shift)}`;

const fmtHrs = (h) => {
  const n = Math.round((Number(h) || 0) * 10) / 10;
  return `${n}h`;
};

function isJcDone(card) {
  return String(card?.status || "").toLowerCase() === "complete";
}

function JcStat({ label, value, accent = false }) {
  return (
    <div className="min-w-[4.5rem]">
      <p className="text-[10px] font-bold uppercase text-slate-400">{label}</p>
      <p className={`font-black tabular-nums text-[12px] ${accent ? "text-indigo-700" : "text-slate-800"}`}>{value}</p>
    </div>
  );
}

function JcQueueCard({ card, addingSlot = 0 }) {
  if (!card) return null;
  const required = jcNeedHours(card);
  const allotted = card._allocated ?? 0;
  const freeHrs = card._freeHrs ?? Math.max(0, Math.round((required - allotted) * 10) / 10);
  const addingVal = addingSlot > 0.05 ? fmtHrs(addingSlot) : "—";
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50/90 px-3 py-2.5">
      <p className="font-mono text-[12px] font-black text-slate-800">{card.job_card_no || "—"}</p>
      <p className="truncate text-[11px] font-semibold uppercase text-slate-600">{card.prime_item_code || "—"}</p>
      <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2">
        <JcStat label="Required" value={required > 0 ? fmtHrs(required) : "—"} />
        <JcStat label="Allotted" value={fmtHrs(allotted)} />
        <JcStat label="Free" value={fmtHrs(freeHrs)} />
        <JcStat label="Add hour" value={addingVal} accent={addingSlot > 0.05} />
      </div>
    </div>
  );
}

export default function ShiftOpDrawer({
  slot,
  cards = [],
  shifts = [],
  dateKeys = [],
  /** Calendar toolbar: week | month | 2months — used only for machine-heading label. */
  calendarRange = "week",
  occupiedMap = null,
  canAdd = false,
  canEdit = false,
  canDelete = false,
  onClose,
  onSaved,
}) {
  const user = useSelector(selectUser);
  const role = useSelector(selectRole);
  const isSa = isProductionSuperAdmin(user, role);
  const canMpToday = canEditCalendarMpToday(user, role);
  const fromMachineHeader = Boolean(slot?.fromMachineHeader);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  /** Operators for this cell — [{ emp_code, emp_name }, ...] */
  const [operators, setOperators] = useState([]);
  /** Selected cell keys: one day:shift on cell; many on machine heading. */
  const [selected, setSelected] = useState(() => new Set());
  const [removeItem, setRemoveItem] = useState(null);
  /** Machine heading only — which shifts to fill in the visible Week/Month. */
  const [pickedShifts, setPickedShifts] = useState(() => new Set());
  const empCodes = operators.map((o) => o.emp_code).filter(Boolean);
  const empName = operators.map((o) => o.emp_name).filter(Boolean).join(", ");

  const maccode = slot?.machineId != null && slot.machineId !== "" ? Number(slot.machineId) : null;
  const machineLabel = slot?.machineLabel || "Machine";
  const machineKey = slot?.machineKey != null ? String(slot.machineKey) : maccode != null ? String(maccode) : "";
  const shiftList = useMemo(() => {
    const raw = Array.isArray(shifts) && shifts.length ? shifts : [{ id: 1, code: "S1", hours: SHIFT_HOURS }];
    return raw.map((s) => ({ ...s, hours: Number(s.hours) > 0 ? Number(s.hours) : SHIFT_HOURS }));
  }, [shifts]);
  /** Cell = seed day; machine heading = full calendar Week/Month dates. */
  const weekDates = Array.isArray(dateKeys) ? dateKeys : [];
  const todayKey = toDateKey(new Date());
  const focusKey =
    !fromMachineHeader && slot?.date && slot?.shift != null
      ? slotKey(toDateKey(slot.date) || slot.date, slot.shift)
      : null;
  /** Cell click locks one day+shift; machine heading uses range + shift select. */
  const cellLocked = Boolean(focusKey);
  const rangeLabel =
    calendarRange === "month" || calendarRange === "2months" ? "Month" : "Week";

  /** Machine FIFO queue (queue_seq) — same order as board column for this machine. */
  const machineCards = useMemo(() => planFifoQueue(cards, machineKey), [cards, machineKey]);

  const shiftHrs = (shiftNo) => {
    const meta = shiftList.find((s) => Number(s.id) === Number(shiftNo));
    return meta?.hours || SHIFT_HOURS;
  };
  const occSegs = (occ) => {
    if (!occ) return [];
    if (Array.isArray(occ.segments) && occ.segments.length) return occ.segments;
    return [occ];
  };
  const usedOnOcc = (occ, shiftNo) => {
    const full = shiftHrs(shiftNo);
    const segs = occSegs(occ);
    if (!segs.length) return 0;
    /** Multi operators share one shift capacity. */
    return cellBookedHours(segs, full);
  };
  /** JC-tagged hours only (ignores waste) — waste "+next" leftover. */
  const usedJcOnOcc = (occ, shiftNo) => {
    const full = shiftHrs(shiftNo);
    let used = 0;
    for (const seg of occSegs(occ)) {
      const jc = String(seg?.pjobcardno || "").trim();
      if (!jc) continue;
      used += segFifoHours(seg, full);
    }
    return Math.round(used * 100) / 100;
  };
  const freeOnSlot = (sk, { fifoFree = false } = {}) => {
    const sh = Number(String(sk).split(":")[1]);
    const full = shiftHrs(sh);
    const occ = occupiedMap?.get?.(`${machineKey}:${sk}`);
    const used = fifoFree ? usedJcOnOcc(occ, sh) : usedOnOcc(occ, sh);
    return Math.max(0, Math.round((full - used) * 100) / 100);
  };
  const focusOcc = focusKey ? occupiedMap?.get?.(`${machineKey}:${focusKey}`) : null;
  const focusSegs = occSegs(focusOcc);
  const useWasteFreeAtFocus = Boolean(slot?.fromWasteNext && slot?.intent !== "edit");
  /** Calendar: intent=edit only when cell is full; partial free → add more hours. */
  const editMode = Boolean(cellLocked && focusKey && focusSegs.length > 0 && slot?.intent === "edit");
  /** Past miss: manpower booked, no JC painted (Start never happened) — not waste. */
  const paintedJcOnFocus = String(
    focusSegs.map((s) => s?.pjobcardno).find((j) => String(j || "").trim()) || ""
  ).trim();
  const manpowerOnlyFocus = Boolean(editMode && focusSegs.length > 0 && !paintedJcOnFocus);
  const focusShiftFullHrs = focusKey ? shiftHrs(slot?.shift) : SHIFT_HOURS;
  const slotDay = toDateKey(slot?.date) || String(slot?.date || "").slice(0, 10);
  const slotIsPast = Boolean(slotDay && todayKey && slotDay < todayKey);
  const slotIsToday = Boolean(slotDay && todayKey && slotDay === todayKey);
  const canMutateSlot = canMutateCalendarMpDate(user, role, slotDay, todayKey);
  const canWrite = (editMode ? canEdit : canAdd) && canMutateSlot;
  const isView = Boolean(slot?.viewOnly) || !canWrite;
  const focusDateStr = slot?.date ? String(toDateKey(slot.date) || slot.date).slice(0, 10) : null;
  const focusShiftNo = slot?.shift != null ? Number(slot.shift) : null;
  const beforeFocus = (d, sh) => {
    if (!focusDateStr || focusShiftNo == null || !Number.isFinite(focusShiftNo)) return true;
    const dk = String(toDateKey(d) || d || "").slice(0, 10);
    if (!dk || dk.length < 10 || dk[4] !== "-") return false;
    return dk.localeCompare(focusDateStr) < 0 || (dk === focusDateStr && Number(sh) < focusShiftNo);
  };

  /** Manpower hours for JC on this machine (optionally only before focus cell). */
  const bookedHrs = (jcNo, skipSlots = null, onlyBeforeFocus = false) => {
    if (!jcNo || !occupiedMap?.forEach) return 0;
    const prefix = `${machineKey}:`;
    let h = 0;
    occupiedMap.forEach((v, key) => {
      if (!String(key).startsWith(prefix)) return;
      const parts = String(key).split(":");
      const sk = `${parts[1]}:${Number(parts[2])}`;
      if (skipSlots?.has?.(sk)) return;
      if (onlyBeforeFocus && !beforeFocus(parts[1], parts[2])) return;
      const full = shiftHrs(parts[2]);
      for (const seg of occSegs(v)) {
        if (String(seg?.pjobcardno || "") !== String(jcNo)) continue;
        h += segFifoHours(seg, full);
      }
    });
    return Math.round(h * 100) / 100;
  };
  /** Remain after Done + booked manpower. */
  const remainOf = (card, onlyBeforeFocus = false) => {
    const need = jcRemainHours(card);
    if (!(need > 0)) return 0;
    return Math.max(
      0,
      Math.round((need - bookedHrs(card?.job_card_no, null, onlyBeforeFocus)) * 100) / 100
    );
  };
  const isJcFull = (card, onlyBeforeFocus = false) => {
    if (!card || isJcDone(card)) return true;
    return remainOf(card, onlyBeforeFocus) <= 0.05;
  };
  /** First incomplete JC on this machine (FIFO head). */
  const fifoJc = useMemo(
    () => machineCards.find((c) => !isJcFull(c)) || null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [machineCards, occupiedMap, machineKey, shiftList]
  );
  const slotFifo = useMemo(() => {
    if (!focusKey || !slot?.date || slot?.shift == null) {
      return { card: fifoJc, gapBefore: false, remain: fifoJc ? jcNeedHours(fifoJc) : 0 };
    }
    return fifoJcForSlot(
      occupiedMap,
      cards,
      machineKey,
      shiftList,
      weekDates,
      toDateKey(slot.date) || slot.date,
      slot.shift
    );
  }, [occupiedMap, cards, machineKey, shiftList, weekDates, slot?.date, slot?.shift, focusKey, fifoJc]);

  /** Only JC actually painted on this cell — never invent FIFO head for miss cells. */
  const plannedJcNo = editMode ? paintedJcOnFocus : "";
  const plannedCard = useMemo(() => {
    if (!plannedJcNo) return null;
    return (
      planCardOnMachine(cards, machineKey, plannedJcNo) || {
        job_card_no: plannedJcNo,
        id: plannedJcNo,
      }
    );
  }, [cards, machineKey, plannedJcNo]);

  /**
   * Which JC Save books on this cell:
   * continue previous if still open, else next in machine FIFO.
   * fromWasteNext → force next FIFO JC for leftover hours.
   */
  const activeJcForAdd = useMemo(() => {
    if (!slot?.date || slot?.shift == null) return fifoJc;
    if (slot?.fromWasteNext) {
      const day = toDateKey(slot.date) || slot.date;
      const queue = planFifoQueue(cards, machineKey);
      const anchor = String(slotFifo.card?.job_card_no || "");
      const anchorIdx = anchor ? queue.findIndex((c) => String(c.job_card_no) === anchor) : -1;
      for (let i = Math.max(0, anchorIdx + 1); i < queue.length; i += 1) {
        const next = queue[i];
        if (isJcFull(next)) continue;
        // Never before JC date; sys_start may lag — waste+next is after paint on this cell.
        const jcDate = toDateKey(next?.jobcarddt);
        if (jcDate && String(day) < jcDate) continue;
        return next;
      }
      return null;
    }
    return jcForAddAtSlot(
      occupiedMap,
      cards,
      machineKey,
      shiftList,
      weekDates,
      toDateKey(slot.date) || slot.date,
      slot.shift
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [occupiedMap, cards, machineKey, shiftList, weekDates, slot?.date, slot?.shift, slot?.fromWasteNext, slotFifo.card, fifoJc]);
  const selectedJc = editMode ? plannedCard || slotFifo.card || fifoJc : activeJcForAdd;

  /**
   * Lock floor = JC date only (matches toast “before JC date”).
   * Do not use sys_start here — it can be after a day already used (e.g. setup on 03/12 A
   * then block 03/12 B if sys moved). Stage/sys floor still checked on Save below.
   */
  const minDate = toDateKey(selectedJc?.jobcarddt) || null;

  const needForJcNo = (jcNo) => {
    if (!jcNo) return 0;
    const c = planCardOnMachine(cards, machineKey, jcNo);
    return c ? jcNeedHours(c) : 0;
  };

  const hrsOf = (set, jcNo, alreadySaved) => {
    const need = needForJcNo(jcNo);
    if (!(need > 0)) return 0;
    let remain = Math.max(0, need - (alreadySaved ?? bookedHrs(jcNo, null, true)));
    let h = 0;
    for (const k of [...set].sort()) {
      if (!(remain > 0.05)) break;
      const free = freeOnSlot(k, { fifoFree: useWasteFreeAtFocus && String(k) === String(focusKey || "") });
      if (!(free > 0.05)) continue;
      const take = Math.min(remain, free);
      h += take;
      remain -= take;
    }
    return Math.round(h * 100) / 100;
  };

  /** Hours to book per selected cell — capped by FIFO remain at this slot. */
  const slotTakes = (set, jcNo) => {
    const need = needForJcNo(jcNo);
    if (!(need > 0)) return [];
    let remain = editMode
      ? Math.max(0, Math.round((need - bookedHrs(jcNo, null, true)) * 100) / 100)
      : addRemainForJc(jcNo);
    const out = [];
    for (const k of [...set].sort()) {
      if (!(remain > 0.05)) break;
      const [date, sh] = String(k).split(":");
      const free = freeOnSlot(k, { fifoFree: useWasteFreeAtFocus && String(k) === String(focusKey || "") });
      if (!(free > 0.05)) continue;
      const take = Math.round(Math.min(free, remain) * 100) / 100;
      if (!(take > 0.05)) continue;
      out.push({ date, shift: Number(sh), hours_used: take });
      remain -= take;
    }
    return out;
  };

  /** Hours still addable for JC (cell = that slot; machine heading = overall remain). */
  const addRemainForJc = (jcNo) => {
    if (!jcNo) return 0;
    if (fromMachineHeader) {
      const c = planCardOnMachine(cards, machineKey, jcNo);
      return c ? remainOf(c, false) : 0;
    }
    if (!slot?.date || slot?.shift == null) return 0;
    return addRemainAtSlot(
      occupiedMap,
      cards,
      machineKey,
      shiftList,
      weekDates,
      toDateKey(slot.date) || slot.date,
      slot.shift,
      jcNo
    );
  };

  const savedHours = editMode
    ? bookedHrs(selectedJc?.job_card_no, null, false)
    : Math.max(0, needForJcNo(selectedJc?.job_card_no) - addRemainForJc(selectedJc?.job_card_no));
  const selectedHours = hrsOf(selected, selectedJc?.job_card_no, savedHours);
  const focusSlotFree = focusKey ? freeOnSlot(focusKey, { fifoFree: useWasteFreeAtFocus }) : 0;

  const enrichPlan = (card, { beforeFocusOnly = false, fifoRemain = null } = {}) => {
    if (!card) return null;
    const total = jcNeedHours(card);
    const remainNeed = jcRemainHours(card);
    /** Manpower only — do not fold production logged_hours into Allotted (that made 8h shift show 8.5). */
    const booked = Math.round(bookedHrs(card.job_card_no, null, beforeFocusOnly) * 10) / 10;
    const allocated = total > 0 ? Math.min(total, booked) : booked;
    const afterProd = Math.max(0, Math.round((remainNeed - booked) * 10) / 10);
    let freeHrs =
      fifoRemain != null && Number(fifoRemain) >= 0
        ? Math.max(0, Math.round(Number(fifoRemain) * 10) / 10)
        : afterProd;
    /** Cap by hours still needed after production entries + already booked cells. */
    freeHrs = Math.min(freeHrs, afterProd);
    return { ...card, _total: total, _allocated: allocated, _freeHrs: freeHrs };
  };

  /** Running = Save target (add) / JC painted on this cell (edit). Miss → null. */
  const runAnchor = useMemo(() => {
    if (editMode) {
      if (manpowerOnlyFocus) return null;
      return plannedCard || slotFifo.card || machineCards.find((c) => !isJcDone(c)) || null;
    }
    return activeJcForAdd;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode, manpowerOnlyFocus, plannedCard, slotFifo.card, machineCards, activeJcForAdd]);

  const runningJc = useMemo(() => {
    if (!runAnchor) return null;
    if (!editMode) {
      return enrichPlan(runAnchor, { fifoRemain: addRemainForJc(runAnchor.job_card_no) });
    }
    return enrichPlan(runAnchor, { beforeFocusOnly: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runAnchor, occupiedMap, focusDateStr, focusShiftNo, slotFifo.card, slotFifo.remain, editMode]);

  const nextJcs = useMemo(() => {
    /** Miss cell: open queue waiting (Start pending) — not painted here. */
    if (manpowerOnlyFocus) {
      return machineCards
        .filter((c) => !isJcDone(c))
        .map((c) => enrichPlan(c, { beforeFocusOnly: true }));
    }
    const runNo = runAnchor?.job_card_no ? String(runAnchor.job_card_no) : "";
    let start = 0;
    if (runNo) {
      const idx = machineCards.findIndex((c) => String(c.job_card_no) === runNo);
      start = idx >= 0 ? idx + 1 : 0;
    }
    return machineCards
      .slice(start)
      .filter((c) => !isJcDone(c))
      .filter((c) => editMode || !isJcFull(c, true))
      .filter((c) => !runNo || String(c.job_card_no) !== runNo)
      .map((c) => enrichPlan(c, { beforeFocusOnly: !editMode }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runAnchor, machineCards, editMode, manpowerOnlyFocus, occupiedMap, focusDateStr, focusShiftNo]);

  const addingForCard = (card) => {
    if (editMode || !card || !selectedJc) return 0;
    if (String(selectedJc.job_card_no) !== String(card.job_card_no)) return 0;
    if (selectedHours > 0.05) return selectedHours;
    if (!(focusSlotFree > 0.05)) return 0;
    const remain = addRemainForJc(card.job_card_no);
    if (!(remain > 0.05)) return 0;
    return Math.round(Math.min(focusSlotFree, remain) * 100) / 100;
  };
  /** Past=SA · today=special/SA · future=ok; block only before jobcarddt (not sys_start). */
  const dateLocked = (d) => {
    const day = String(toDateKey(d) || d || "").slice(0, 10);
    if (todayKey && day && !canMutateCalendarMpDate(user, role, day, todayKey)) return true;
    if (minDate && day && day < minDate) return true;
    return false;
  };
  const pastSaPlan = Boolean(slotIsPast && isSa);

  useEffect(() => {
    let cancelled = false;
    const focusSk =
      !fromMachineHeader && slot?.date && slot?.shift != null
        ? slotKey(toDateKey(slot.date) || slot.date, slot.shift)
        : null;
    const wantEdit = slot?.intent === "edit";
    const focusFreeLocal = focusSk ? freeOnSlot(focusSk, { fifoFree: !!slot?.fromWasteNext && !wantEdit }) : 0;

    if (!maccode) {
      setLoading(false);
      setOperators([]);
      setSelected(new Set());
      setPickedShifts(new Set());
      return undefined;
    }

    /** Machine heading: same form, shift chips; range = calendar dateKeys. */
    if (fromMachineHeader && !wantEdit) {
      setLoading(false);
      setOperators([]);
      setSelected(new Set());
      /** One shift at a time — default first. */
      const first = shiftList[0] ? String(shiftList[0].id) : null;
      setPickedShifts(first ? new Set([first]) : new Set());
      return undefined;
    }

    if (!slot?.date) {
      setLoading(false);
      setOperators([]);
      setSelected(new Set());
      return undefined;
    }
    (async () => {
      setLoading(true);
      try {
        const res = await planService.getShiftOp({
          maccode,
          date: slot.date,
          shift: Number(slot.shift) || 1,
        });
        if (cancelled) return;
        const row = res?.data;
        const segs = Array.isArray(row?.segments) ? row.segments : row ? [row] : [];
        const editing = wantEdit && segs.length > 0;
        if (editing) {
          const ops = [];
          const seen = new Set();
          const pushOps = (list) => {
            for (const s of list) {
              const codes = String(s?.e || s?.emp_code || "")
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean);
              const names = String(s?.n || s?.emp_name || "")
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean);
              if (codes.length) {
                codes.forEach((code, i) => {
                  if (seen.has(code)) return;
                  seen.add(code);
                  ops.push({ emp_code: code, emp_name: names[i] || names[0] || code });
                });
              } else {
                names.forEach((name) => {
                  const key = `n:${name}`;
                  if (seen.has(key)) return;
                  seen.add(key);
                  ops.push({ emp_code: name, emp_name: name });
                });
              }
            }
          };
          pushOps(segs);
          /** Fallback: calendar occupiedMap segs (attributed) when API row thin. */
          if (!ops.length && focusSegs.length) pushOps(focusSegs);
          setOperators(ops);
          setSelected(new Set());
          setPickedShifts(new Set());
        } else {
          setOperators([]);
          setPickedShifts(new Set());
          /** Day + shift only. */
          if (focusSk && focusFreeLocal > 0.05) {
            setSelected(new Set([focusSk]));
          } else {
            setSelected(new Set());
          }
        }
      } catch (err) {
        if (!cancelled) toast.error(err?.message || "Failed to load manpower.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // occupiedMap / cards omitted — avoid resetting form while drawer is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maccode, slot?.date, slot?.shift, slot?.machineKey, slot?.intent, slot?.fromWasteNext, slot?.fromMachineHeader, machineKey, fromMachineHeader]);

  /** Machine heading: free cells = calendar Week/Month × picked shifts. */
  useEffect(() => {
    if (!fromMachineHeader || editMode) return;
    const next = new Set();
    for (const d of weekDates) {
      if (dateLocked(d)) continue;
      for (const s of shiftsForDate(shiftList, d)) {
        if (!pickedShifts.has(String(s.id))) continue;
        const sk = slotKey(d, s.id);
        if (freeOnSlot(sk) > 0.05) next.add(sk);
      }
    }
    setSelected(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromMachineHeader, weekDates, pickedShifts, shiftList, occupiedMap, machineKey, selectedJc?.job_card_no]);

  /** Machine header — single shift only (radio). */
  const togglePickedShift = (id) => {
    const key = String(id);
    setPickedShifts((prev) => (prev.has(key) ? prev : new Set([key])));
  };

  const save = async () => {
    if (saving) return;
    if (!maccode) return toast.error("Select a machine first.");
    if (!operators.length) return toast.error("Select at least one operator.");
    if (editMode) {
      if (!canWrite) {
        return toast.error(
          slotIsPast
            ? "Only super admin can plan past manpower."
            : slotIsToday && !canMpToday && !isSa
              ? "Today's manpower needs Calendar MP — Today permission (or super admin)."
              : "Edit permission required."
        );
      }
      setSaving(true);
      try {
        const rowId = Number(focusSegs[0]?.id);
        const upd = {
          maccode,
          date: slot.date,
          shift: Number(slot.shift) || 1,
          emp_code: empCodes.join(","),
          emp_name: empName || empCodes.join(", "),
        };
        if (Number.isFinite(rowId) && rowId >= 1) upd.id = rowId;
        const res = await planService.updateShiftOp(upd);
        if (res?.success === false) throw new Error(res?.message || "Update failed.");
        toast.success(res?.message || "Manpower updated.");
        onSaved?.({
          mode: "edit",
          machineKey: slot?.machineKey || machineKey,
          date: slot?.date,
          shift: Number(slot?.shift) || 1,
        });
        onClose?.();
      } catch (err) {
        toast.error(err?.message || "Failed to update manpower.");
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!canAdd) return toast.error("Add permission required.");
    if (isView) return;
    if (fromMachineHeader && !pickedShifts.size) return toast.error("Select a shift.");
    if (!selected.size) {
      return toast.error(
        fromMachineHeader
          ? `No free hours in this ${rangeLabel.toLowerCase()} for the selected shift(s).`
          : "Select at least one shift."
      );
    }
    if ([...selected].some((k) => dateLocked(String(k).split(":")[0]))) {
      return toast.error(pastSaPlan ? "Cannot occupy before JC date." : "Cannot occupy past / before JC date.");
    }

    /** Past SA: operators only (JC paint = plan_log Start→End). Do not prune future. */
    if (pastSaPlan) {
      setSaving(true);
      try {
        const takes = [...selected]
          .map((k) => {
            const [date, sh] = String(k).split(":");
            const shift = Number(sh);
            const free = freeOnSlot(k);
            return { date, shift, hours_used: free > 0.05 ? free : shiftHrs(shift) };
          })
          .filter((t) => t.date && t.shift > 0);
        if (!takes.length) return toast.error("No free slot available to save.");
        const slots = takes.map((t) => ({ date: t.date, shift: t.shift }));
        const earliest = [...slots].sort(
          (a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.shift) - Number(b.shift)
        )[0];
        const res = await planService.saveShiftOp({
          maccode,
          emp_code: empCodes.join(","),
          emp_name: empName || empCodes.join(", "),
          slots,
        });
        if (res?.success === false) throw new Error(res?.message || "Save failed.");
        const addH = takes.reduce((n, t) => n + t.hours_used, 0);
        toast.success(`Past manpower saved (${fmtHrs(addH)}).`);
        onSaved?.({
          mode: "add",
          machineKey: slot?.machineKey || machineKey,
          date: earliest?.date || slot?.date,
          shift: Number(earliest?.shift ?? slot?.shift) || 1,
          fromWasteNext: !!slot?.fromWasteNext,
          fromMachineHeader,
        });
        onClose?.();
      } catch (err) {
        toast.error(err?.message || "Failed to save manpower.");
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!selectedJc) return toast.error("No job card with free hours on this machine.");
    if (isJcDone(selectedJc)) return toast.error("This job card is already complete.");
    if (!(addRemainForJc(selectedJc?.job_card_no) > 0.05)) {
      return toast.error("Job card need already met. Nothing to add.");
    }
    if (slot?.fromWasteNext && !fromMachineHeader) {
      const focusMeta = shiftList.find((s) => Number(s.id) === Number(slot.shift));
      if (!focusMeta?.setting_allow || !isShiftActiveOnDate(focusMeta, slot.date)) {
        return toast.error("Setting is off for this day/shift. Cannot add the next job card.");
      }
    }
    setSaving(true);
    try {
      const takes = slotTakes(selected, selectedJc?.job_card_no);
      if (!takes.length) {
        setSaving(false);
        return toast.error("No free hours left for this job card.");
      }
      for (const t of takes) {
        const meta = shiftList.find((s) => Number(s.id) === Number(t.shift));
        const allow = !!meta?.setting_allow && isShiftActiveOnDate(meta, t.date);
        if (allow) continue;
        const prior = jcHasPriorManpower(
          occupiedMap,
          machineKey,
          selectedJc?.job_card_no,
          t.date,
          t.shift
        );
        if (!prior) {
          setSaving(false);
          return toast.error(
            `Setting off for ${meta?.code || t.shift}. Start a new job card only on a setting-allow day/shift.`
          );
        }
      }
      const slots = takes.map((t) => ({ date: t.date, shift: t.shift }));
      const sorted = [...slots].sort(
        (a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.shift) - Number(b.shift)
      );
      const earliest = sorted[0];
      const day = toDateKey(earliest?.date);
      const stageMin = cardPlanStartDate(selectedJc);
      // Setting already on earlier shift/day (e.g. 03/12 A blue) → allow continue (03/12 B).
      // Only block true first booking before stage/sys floor.
      const continuing = jcHasPriorManpower(
        occupiedMap,
        machineKey,
        selectedJc?.job_card_no,
        day,
        Number(earliest?.shift) || 1
      );
      if (day && stageMin && day < stageMin && !continuing) {
        setSaving(false);
        return toast.error(`Cannot schedule before ${stageMin} (previous stage start).`);
      }

      const jcLive = String(selectedJc?.job_card_no || "");
      const addH = takes.reduce((n, t) => n + t.hours_used, 0);
      const res = await planService.saveShiftOp({
        maccode,
        emp_code: empCodes.join(","),
        emp_name: empName || empCodes.join(", "),
        slots,
      });
      if (res?.success === false) throw new Error(res?.message || "Save failed.");
      try {
        await pruneOrphanManpowerAfterEarlierAdd({
          maccode,
          machineKey,
          cards,
          shiftList,
          occupiedMap,
          takes,
          emp_code: empCodes.join(","),
          emp_name: empName || empCodes.join(", "),
        });
      } catch {
        /* non-fatal */
      }
      toast.success(jcLive ? `${jcLive}: +${fmtHrs(addH)} saved.` : `Manpower saved (${fmtHrs(addH)}).`);
      onSaved?.({
        mode: "add",
        machineKey: slot?.machineKey || machineKey,
        date: earliest?.date || slot?.date,
        shift: Number(earliest?.shift ?? slot?.shift) || 1,
        fromWasteNext: !!slot?.fromWasteNext,
        fromMachineHeader,
      });
      onClose?.();
    } catch (err) {
      toast.error(err?.message || "Failed to save manpower.");
    } finally {
      setSaving(false);
    }
  };

  if (!slot) return null;

  const canDeleteHere = canDelete && canMutateSlot;

  const showWriteFooter = canWrite;
  const showDeleteOnly = !canWrite && canDeleteHere && (editMode || (cellLocked && focusSegs.length > 0));
  const removeSlotLabel = shiftBookingDeleteLabel({
    machineLabel,
    date: slot?.date,
    shiftCode: slot?.shiftCode,
    shift: slot?.shift,
  });
  const footerDisabled = editMode
    ? !operators.length
    : !operators.length || !selected.size || (fromMachineHeader && !pickedShifts.size);

  /** Slots to print: selected week cells, or locked/edit focus cell. */
  const printSlotKeys = (() => {
    if (selected.size) return [...selected];
    if (focusKey) return [focusKey];
    return [];
  })();
  const canPrintSlots = printSlotKeys.length > 0;

  const printSelected = async () => {
    if (printing || !canPrintSlots) return;
    setPrinting(true);
    try {
      const jcNo =
        String(selectedJc?.job_card_no || paintedJcOnFocus || "").trim() || null;
      const slots = printSlotKeys
        .map((sk) => {
          const [d, shRaw] = String(sk).split(":");
          const sh = Number(shRaw);
          if (!d || !Number.isFinite(sh)) return null;
          const meta = shiftList.find((s) => Number(s.id) === sh);
          return {
            machineLabel,
            maccode,
            date: d,
            shiftCode: meta?.code || meta?.short || slot?.shiftCode || null,
            shift: sh,
            jc: jcNo,
            operators,
            hours: shiftHrs(sh),
          };
        })
        .filter(Boolean);
      if (!slots.length) {
        toast.error("No valid slots to print.");
        return;
      }
      const ok = await printManpowerShiftStickers(slots);
      if (!ok) {
        toast.error("Could not print stickers. Allow popups or try again.");
        return;
      }
      toast.success(
        `Printing ${slots.length} sticker${slots.length === 1 ? "" : "s"} (${manpowerShiftLabelSizeText()})…`
      );
    } catch (err) {
      toast.error(err?.message || "Could not print stickers.");
    } finally {
      setPrinting(false);
    }
  };

  const drawerDesc = fromMachineHeader
    ? `${machineLabel} · ${rangeLabel} · ${selected.size} slot${selected.size === 1 ? "" : "s"}`
    : manpowerOnlyFocus
      ? `${machineLabel} · ${slot.date ? formatDocDate(slot.date) || "—" : "—"} · ${slot.shiftCode || `S${slot.shift}`} · Miss`
      : `${machineLabel} · ${slot.date ? formatDocDate(slot.date) || "—" : "—"} · ${slot.shiftCode || `S${slot.shift}`}`;

  const opSelect = (
    <SearchableSelect
      multiple
      showTags
      maxVisibleTags={4}
      value={empCodes}
      onChange={(_ids, rows) => {
        const list = Array.isArray(rows) ? rows : [];
        setOperators(
          list
            .map((r) => ({
              emp_code: String(r?.emp_code || r?.id || "").trim(),
              emp_name: String(r?.emp_name || "").trim(),
            }))
            .filter((o) => o.emp_code)
        );
      }}
      fetchService={(params) =>
        planService.getEmployeesViews({
          ...params,
          deptname: selectedJc?.process_deptname || undefined,
        })
      }
      getByIdService={(id) => planService.getEmployeesViews({ id })}
      dataKey="emp_code"
      labelKey="emp_code"
      selectedLabelKey="emp_name"
      subLabelKey="emp_name"
      listHintKey="deptname"
      listHintLabel="Dept"
      preserveApiOrder
      disabled={saving}
      required
      placeholder="Search employees…"
    />
  );

  return (
    <>
      <DeleteModal
        {...SHIFT_BOOKING_DELETE}
        item={removeItem}
        onClose={() => setRemoveItem(null)}
        onSuccess={() => {
          setRemoveItem(null);
          onSaved?.();
          onClose?.();
        }}
        service={{
          delete: async () => {
            if (!maccode || !slot?.date) return;
            await deletePlanShiftCell({ maccode, date: slot.date, shift: slot.shift });
          },
        }}
      />
      <Drawer
        isOpen
        onClose={() => !saving && onClose?.()}
        onSubmit={showWriteFooter ? () => void save() : () => onClose?.()}
        title={
          editMode
            ? canEdit
              ? manpowerOnlyFocus
                ? "Update manpower · Miss"
                : "Update manpower"
              : manpowerOnlyFocus
                ? "View manpower · Miss"
                : "View manpower"
            : "Plan shift"
        }
        description={drawerDesc}
        maxWidth="max-w-lg"
        footer={
          showWriteFooter ? (
            <div className={IMS_DRAWER_FOOTER_WRAP}>
              <button type="button" onClick={() => !saving && !printing && onClose?.()} disabled={saving || printing} className={IMS_DRAWER_BTN_CANCEL}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void printSelected()}
                disabled={saving || printing || !canPrintSlots}
                title={`Print stickers (${manpowerShiftLabelSizeText()}) — same as RM Store`}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {printing ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
                Print
              </button>
              {canDeleteHere && editMode ? (
                <button
                  type="button"
                  onClick={() =>
                    setRemoveItem({ id: focusSegs[0]?.id ?? 1, name: removeSlotLabel })
                  }
                  disabled={saving || printing}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  Delete
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || printing || footerDisabled}
                className={IMS_DRAWER_BTN_PRIMARY}
              >
                {saving ? (editMode ? "Updating…" : "Saving…") : editMode ? "Update" : "Save"}
              </button>
            </div>
          ) : showDeleteOnly ? (
            <div className={IMS_DRAWER_FOOTER_WRAP}>
              <button type="button" onClick={() => !saving && !printing && onClose?.()} disabled={saving || printing} className={IMS_DRAWER_BTN_CANCEL}>
                Close
              </button>
              <button
                type="button"
                onClick={() => void printSelected()}
                disabled={saving || printing || !canPrintSlots}
                title={`Print stickers (${manpowerShiftLabelSizeText()})`}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {printing ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
                Print
              </button>
              <button
                type="button"
                onClick={() =>
                  setRemoveItem({ id: focusSegs[0]?.id ?? 1, name: removeSlotLabel })
                }
                disabled={saving || printing}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          ) : (
            <div className={IMS_DRAWER_FOOTER_WRAP}>
              <button
                type="button"
                onClick={() => !printing && onClose?.()}
                disabled={printing}
                className={IMS_DRAWER_BTN_CANCEL}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void printSelected()}
                disabled={printing || !canPrintSlots}
                title={`Print stickers (${manpowerShiftLabelSizeText()})`}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {printing ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
                Print
              </button>
            </div>
          )
        }
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-[11px] text-slate-500">
            <Loader2 size={14} className="animate-spin" /> Loading…
          </div>
        ) : (
          <div className="space-y-2 pb-1">
            {fromMachineHeader && !editMode ? (
              <DrawerSection title="Shift" bar="bg-violet-600">
                <div className="space-y-1.5 p-2">
                  <div className="flex flex-wrap gap-1.5">
                    {shiftList.map((s) => {
                      const id = String(s.id);
                      const on = pickedShifts.has(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={saving || isView}
                          onClick={() => togglePickedShift(id)}
                          className={`rounded-md border px-3 py-1.5 text-[11px] font-bold disabled:opacity-50 ${
                            on
                              ? "border-violet-600 bg-violet-600 text-white"
                              : "border-slate-200 bg-white text-slate-600 hover:border-violet-300 hover:bg-violet-50"
                          }`}
                        >
                          {s.code || s.short || `S${s.id}`}
                          <span className="ml-1 font-semibold opacity-80">{fmtHrs(s.hours)}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    One shift · fills free slots this {rangeLabel.toLowerCase()} ({selected.size} open).
                    {" · "}
                    Print = RM sticker {manpowerShiftLabelSizeText()}.
                  </p>
                </div>
              </DrawerSection>
            ) : null}

            <DrawerSection title="Operator" bar="bg-emerald-600">
              <div className="space-y-1.5 p-2">
                {isView ? (
                  <div className="flex flex-wrap gap-1.5">
                    {operators.length ? (
                      operators.map((o) => (
                        <span
                          key={o.emp_code}
                          className="inline-flex items-center justify-center gap-1 rounded-sm border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                        >
                          <span className="font-mono font-bold text-indigo-700">{o.emp_code}</span>
                          {o.emp_name ? <span className="text-slate-600">· {o.emp_name}</span> : null}
                        </span>
                      ))
                    ) : (
                      <p className="text-[12px] font-semibold text-slate-400">—</p>
                    )}
                  </div>
                ) : (
                  opSelect
                )}
                {!editMode && focusKey ? (
                  <p className="text-[11px] text-slate-500">
                    This shift open{" "}
                    <span className="font-bold tabular-nums text-slate-700">
                      {fmtHrs(focusSlotFree)} / {fmtHrs(shiftHrs(slot?.shift))}
                    </span>
                  </p>
                ) : null}
                {manpowerOnlyFocus ? (
                  <p className="text-[11px] text-slate-500">
                    Manpower booked{" "}
                    <span className="font-bold tabular-nums text-slate-700">{fmtHrs(focusShiftFullHrs)}</span>
                    {" · "}
                    <span className="font-semibold text-amber-700">Miss</span>
                  </p>
                ) : null}
              </div>
            </DrawerSection>

            <DrawerSection title="Running" bar="bg-indigo-500">
              <div className="p-3">
                {manpowerOnlyFocus ? (
                  <div className="rounded-md border border-amber-200 bg-amber-50/80 px-3 py-2.5">
                    <p className="text-[12px] font-black text-amber-800">Miss</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-slate-600">
                      Full shift planned ({fmtHrs(focusShiftFullHrs)}) — job card was not running
                    </p>
                    {empName ? (
                      <p className="mt-1.5 truncate text-[11px] font-medium capitalize text-slate-700">{empName}</p>
                    ) : null}
                  </div>
                ) : runningJc ? (
                  <JcQueueCard card={runningJc} addingSlot={addingForCard(runningJc)} />
                ) : (
                  <p className="text-[12px] font-semibold text-slate-400">—</p>
                )}
              </div>
            </DrawerSection>

            {nextJcs.length ? (
              <DrawerSection title={manpowerOnlyFocus ? "Waiting" : "Next"} bar="bg-slate-500">
                <div className="space-y-2 p-3">
                  {manpowerOnlyFocus ? (
                    <p className="text-[11px] text-slate-500">
                      Job cards in queue — none ran on this shift.
                    </p>
                  ) : null}
                  {nextJcs.map((c) => (
                    <JcQueueCard key={c.id ?? c.job_card_no} card={c} addingSlot={addingForCard(c)} />
                  ))}
                </div>
              </DrawerSection>
            ) : null}
          </div>
        )}
      </Drawer>
    </>
  );
}
