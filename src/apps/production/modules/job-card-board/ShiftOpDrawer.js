"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import SelectField from "@/ui/common/forms/SelectField";
import { planService } from "@/apps/production/lib/services/plan";
import { columnQueue, planFifoQueue, toDateKey, updatePlanLineSchedule, SHIFT_HOURS, jcNeedHours, jcRemainHours, segFifoHours, cellBookedHours, fifoJcForSlot, jcForAddAtSlot, addRemainAtSlot, jcHasPriorManpower, cardPlanStartDate, SHIFT_BOOKING_DELETE, shiftBookingDeleteLabel, deletePlanShiftCell, isShiftActiveOnDate, pruneOrphanManpowerAfterEarlierAdd } from "@/apps/production/modules/job-card-board/board";
import { formatDocDate } from "@/platform/utils/core/utilHelper";
import { DrawerSection } from "@/apps/production/modules/shortage/primeItem";
import RmStoreDrawerFooter from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY } from "@/apps/ims/lib/helpers/masterListUi";
import DeleteModal from "@/ui/common/modals/DeleteModal";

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
  occupiedMap = null,
  canAdd = false,
  canEdit = false,
  canDelete = false,
  onClose,
  onSaved,
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  /** Multi operators — [{ emp_code, emp_name }, ...] */
  const [operators, setOperators] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  /** Machine-click: one shift → auto all open week/month dates for that shift. */
  const [pickShift, setPickShift] = useState("");
  const [removeItem, setRemoveItem] = useState(null);
  const empCodes = operators.map((o) => o.emp_code).filter(Boolean);
  const empName = operators.map((o) => o.emp_name).filter(Boolean).join(", ");

  const maccode = slot?.machineId != null && slot.machineId !== "" ? Number(slot.machineId) : null;
  const machineLabel = slot?.machineLabel || "Machine";
  const machineKey = slot?.machineKey != null ? String(slot.machineKey) : maccode != null ? String(maccode) : "";
  const shiftList = useMemo(() => {
    const raw = Array.isArray(shifts) && shifts.length ? shifts : [{ id: 1, code: "S1", hours: SHIFT_HOURS }];
    return raw.map((s) => ({ ...s, hours: Number(s.hours) > 0 ? Number(s.hours) : SHIFT_HOURS }));
  }, [shifts]);
  const weekDates = Array.isArray(dateKeys) ? dateKeys : [];
  const todayKey = toDateKey(new Date());
  const focusKey =
    slot?.date && slot?.shift != null ? slotKey(toDateKey(slot.date) || slot.date, slot.shift) : null;
  const cellLocked = Boolean(slot?.shiftLocked && focusKey);
  const multiShift = !cellLocked;

  /** Plan FIFO for drawer JC / NEXT (not Running-first board order). */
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
    /** Multi operators on one shift share capacity — not N × shift hours. */
    return cellBookedHours(segs, full);
  };
  /** JC-consumed hours only (ignores waste) — used for waste "+next" add mode. */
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
  const focusFree = focusKey ? freeOnSlot(focusKey, { fifoFree: useWasteFreeAtFocus }) : 0;
  /** Calendar sets intent=edit only when cell is full; partial free → add more hours. */
  const editMode = Boolean(cellLocked && focusKey && focusSegs.length > 0 && slot?.intent === "edit");
  const canWrite = editMode ? canEdit : canAdd;
  const isView = !canWrite;
  const focusDateStr = slot?.date ? String(toDateKey(slot.date) || slot.date).slice(0, 10) : null;
  const focusShiftNo = slot?.shift != null ? Number(slot.shift) : null;
  const beforeFocus = (d, sh) => {
    if (!focusDateStr || focusShiftNo == null || !Number.isFinite(focusShiftNo)) return true;
    const dk = String(toDateKey(d) || d || "").slice(0, 10);
    if (!dk || dk.length < 10 || dk[4] !== "-") return false;
    return dk.localeCompare(focusDateStr) < 0 || (dk === focusDateStr && Number(sh) < focusShiftNo);
  };

  /** FIFO hours for jc on this machine (optional: only slots before focus cell). */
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
  /** Remain after prod_entry (logged_hours) + already booked manpower — same as calendar FIFO. */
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
  /**
   * FIFO: only the first incomplete JC on this machine (board column order).
   * Next JC appears only after the first is fully planned / complete.
   * Board reorder / machine change → new first on that machine.
   */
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
  /** Edit cell: live-attributed JC on this slot, else chronological FIFO for this date/shift. */
  const plannedJcNo = editMode
    ? String(focusSegs[0]?.pjobcardno || slotFifo.card?.job_card_no || fifoJc?.job_card_no || "").trim()
    : "";
  const plannedCard = useMemo(() => {
    if (!plannedJcNo) return null;
    return cards.find((c) => String(c.job_card_no || "") === plannedJcNo) || { job_card_no: plannedJcNo, id: plannedJcNo };
  }, [cards, plannedJcNo]);
  /**
   * Add target = previous calendar JC (if still needs hours), else next after that
   * in board FIFO — never jump to the last JC (e.g. 14240 while 14237/14238 open).
   */
  const activeJcForAdd = useMemo(() => {
    if (!slot?.date || slot?.shift == null) return fifoJc;
    /**
     * Waste "+ next": user explicitly wants the next FIFO JC for this slot.
     * Do not require preview mutation in calendar; choose next candidate here.
     */
    if (slot?.fromWasteNext) {
      const queue = planFifoQueue(cards, machineKey);
      const anchor = String(slotFifo.card?.job_card_no || "");
      const anchorIdx = anchor ? queue.findIndex((c) => String(c.job_card_no) === anchor) : -1;
      for (let i = Math.max(0, anchorIdx + 1); i < queue.length; i += 1) {
        if (!isJcFull(queue[i])) return queue[i];
      }
      /** No next JC — do not fall back to head/previous JC. */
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

  /** Stage 2+ cannot plan before previous stage ends (sys_start). */
  const minDate = cardPlanStartDate(selectedJc);

  const needForJcNo = (jcNo) => {
    if (!jcNo) return 0;
    const c = cards.find((x) => String(x.job_card_no) === String(jcNo));
    return c ? jcNeedHours(c) : 0;
  };

  /** Selected slots — only leftover JC need (no waste fill when Free is 0). */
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
  /** Manpower hours per shift — capped by JC free need only (FIFO remain at add slot). */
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

  /**
   * Hours still to ADD on OPEN: FIFO remain before this cell, minus hours
   * already on THIS cell (so OPEN click after 14238@1.7h completing need → 14240).
   */
  const addRemainForJc = (jcNo) => {
    if (!jcNo || !slot?.date || slot?.shift == null) return 0;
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
    const booked = bookedHrs(card.job_card_no, null, beforeFocusOnly);
    const logged = Math.max(0, Number(card?.logged_hours) || 0);
    /** Allotted = logged + manpower, capped at Required (other-stage over-log). */
    const rawAlloc = Math.round((logged + booked) * 10) / 10;
    const allocated = total > 0 ? Math.min(total, rawAlloc) : rawAlloc;
    let freeHrs =
      fifoRemain != null && Number(fifoRemain) >= 0
        ? Math.max(0, Math.round(Number(fifoRemain) * 10) / 10)
        : Math.max(0, Math.round((remainNeed - booked) * 10) / 10);
    if (total > 0) freeHrs = Math.min(freeHrs, Math.max(0, Math.round((total - allocated) * 10) / 10));
    return { ...card, _total: total, _allocated: allocated, _freeHrs: freeHrs };
  };

  /** Running = same JC as Save target (add) / attributed JC (edit). */
  const runAnchor = useMemo(() => {
    if (editMode) {
      return (
        slotFifo.card ||
        plannedCard ||
        machineCards.find((c) => !isJcDone(c)) ||
        null
      );
    }
    return activeJcForAdd;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode, slotFifo.card, plannedCard, machineCards, activeJcForAdd]);

  const runningJc = useMemo(() => {
    if (!runAnchor) return null;
    if (!editMode) {
      return enrichPlan(runAnchor, { fifoRemain: addRemainForJc(runAnchor.job_card_no) });
    }
    return enrichPlan(runAnchor, { beforeFocusOnly: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runAnchor, occupiedMap, focusDateStr, focusShiftNo, slotFifo.card, slotFifo.remain, editMode]);

  const nextJcs = useMemo(() => {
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
  }, [runAnchor, machineCards, editMode, occupiedMap, focusDateStr, focusShiftNo]);

  const addingForCard = (card) => {
    if (editMode || !card || !selectedJc) return 0;
    if (String(selectedJc.job_card_no) !== String(card.job_card_no)) return 0;
    if (selectedHours > 0.05) return selectedHours;
    if (!(focusSlotFree > 0.05)) return 0;
    const remain = addRemainForJc(card.job_card_no);
    if (!(remain > 0.05)) return 0;
    return Math.round(Math.min(focusSlotFree, remain) * 100) / 100;
  };
  const dateLocked = (d) => Boolean((minDate && d < minDate) || (todayKey && d < todayKey));
  const planDates = useMemo(
    () => weekDates.filter((d) => !dateLocked(d)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weekDates, minDate, todayKey]
  );

  /** Machine mode: one shift × open dates where that shift is active that weekday. */
  useEffect(() => {
    if (!multiShift || editMode) return;
    const next = new Set();
    const sh = Number(pickShift);
    const meta = shiftList.find((s) => Number(s.id) === sh);
    if (Number.isFinite(sh) && sh >= 1 && meta) {
      for (const d of planDates) {
        if (!isShiftActiveOnDate(meta, d)) continue;
        const k = slotKey(d, sh);
        if (freeOnSlot(k) > 0.05) next.add(k);
      }
    }
    setSelected(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiShift, editMode, pickShift, planDates, occupiedMap, machineKey, shiftList]);

  useEffect(() => {
    let cancelled = false;
    const focusSk =
      slot?.date && slot?.shift != null ? slotKey(toDateKey(slot.date) || slot.date, slot.shift) : null;
    const wantEdit = slot?.intent === "edit";
    const focusFreeLocal = focusSk ? freeOnSlot(focusSk, { fifoFree: !!slot?.fromWasteNext && !wantEdit }) : 0;

    if (!maccode || !slot?.date) {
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
          for (const s of segs) {
            const codes = String(s?.e || s?.emp_code || "")
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean);
            const names = String(s?.n || s?.emp_name || "")
              .split(",")
              .map((x) => x.trim());
            codes.forEach((code, i) => {
              if (seen.has(code)) return;
              seen.add(code);
              ops.push({ emp_code: code, emp_name: names[i] || names[0] || code });
            });
          }
          setOperators(ops);
          setSelected(new Set());
        } else {
          setOperators([]);
          setPickShift("");
          /** Slot click → that shift. Machine click → pick one shift (+ operator). */
          if (slot?.shiftLocked && focusSk && focusFreeLocal > 0.05) {
            setSelected(new Set([focusSk]));
          } else {
            setSelected(new Set());
          }
        }
      } catch (err) {
        if (!cancelled) toast.error(err?.message || "Failed to load");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // occupiedMap / cards intentionally omitted — avoid resetting form while drawer is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maccode, slot?.date, slot?.shift, slot?.machineKey, slot?.intent, slot?.fromWasteNext, machineKey]);

  const save = async () => {
    if (saving) return;
    if (!maccode) return toast.error("Select a machine first.");
    if (!operators.length) return toast.error("Select at least one operator.");

    /** Update manpower on this cell (operators / hours) — no JC stored. */
    if (editMode) {
      if (!canEdit) return toast.error("No edit permission.");
      setSaving(true);
      try {
        const rowId = Number(focusSegs[0]?.id);
        const res = await planService.updateShiftOp({
          maccode,
          date: slot.date,
          shift: Number(slot.shift) || 1,
          id: Number.isFinite(rowId) && rowId >= 1 ? rowId : undefined,
          emp_code: empCodes.join(","),
          emp_name: empName || empCodes.join(", "),
        });
        if (res?.success === false) throw new Error(res?.message || "Update failed");
        toast.success(res?.message || "Manpower updated");
        onSaved?.({
          mode: "edit",
          machineKey: slot?.machineKey || machineKey,
          date: slot?.date,
          shift: Number(slot?.shift) || 1,
        });
        onClose?.();
      } catch (err) {
        toast.error(err?.message || "Failed to update");
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!canAdd) return toast.error("No add permission.");
    if (isView) return;
    if (!selected.size) return toast.error("Select at least one shift.");
    if (!selectedJc) return toast.error("No job card left with free hours on this machine.");
    if (isJcDone(selectedJc)) return toast.error("This job card is already complete.");
    /** Mid-gap: later days don’t count — only FIFO remain at this slot. */
    if (!(addRemainForJc(selectedJc?.job_card_no) > 0.05)) {
      return toast.error("Job card need already met — nothing to add.");
    }
    if ([...selected].some((k) => dateLocked(String(k).split(":")[0]))) {
      return toast.error("Cannot occupy past / before JC date.");
    }
    if (slot?.fromWasteNext) {
      /** Day+shift level — not JC. */
      const focusMeta = shiftList.find((s) => Number(s.id) === Number(slot.shift));
      if (!focusMeta?.setting_allow || !isShiftActiveOnDate(focusMeta, slot.date)) {
        return toast.error("Setting off on this day/shift — cannot add next JC.");
      }
    }
    setSaving(true);
    try {
      const takes = slotTakes(selected, selectedJc?.job_card_no);
      if (!takes.length) {
        setSaving(false);
        return toast.error("No free hours left for this job card (need already met).");
      }
      /** Setting off on that day+shift → only continue a JC that already has manpower earlier. */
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
            `Day/shift ${meta?.code || t.shift}: Setting off — only manpower for an existing JC (start new JC on Setting-allow day/shift).`
          );
        }
      }
      const slots = takes.map((t) => {
        const meta = shiftList.find((s) => Number(s.id) === Number(t.shift));
        return {
          date: t.date,
          shift: t.shift,
          shift_code: meta?.code || meta?.short || `S${t.shift}`,
          hours_used: t.hours_used,
        };
      });

      /**
       * mp_start = first manpower day.
       * mp_end = only when this stage’s hours are fully planned (remain ≈ 0);
       * partial plan → clear mp_end (not “ended” yet).
       */
      const sorted = [...slots].sort(
        (a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.shift) - Number(b.shift)
      );
      const earliest = sorted[0];
      const latest = sorted[sorted.length - 1];
      const day = toDateKey(earliest?.date);
      const endDay = toDateKey(latest?.date);
      const stageMin = cardPlanStartDate(selectedJc);
      /** Gate before INSERT — otherwise save + later cascade left stale calendar cells. */
      if (day && stageMin && day < stageMin) {
        setSaving(false);
        return toast.error(`Stage starts ${stageMin} — manpower pehle nahi (previous stage end ke baad).`);
      }

      const jcLive = String(selectedJc.job_card_no);
      const addH = takes.reduce((n, t) => n + t.hours_used, 0);
      const res = await planService.saveShiftOp({
        maccode,
        emp_code: empCodes.join(","),
        emp_name: empName || empCodes.join(", "),
        slots,
      });
      if (res?.success === false) throw new Error(res?.message || "Save failed");
      if (selectedJc && slots.length) {
        const q = planFifoQueue(cards, machineKey);
        const idx = q.findIndex((c) => String(c.job_card_no) === String(selectedJc.job_card_no));
        const priorOpen = idx > 0 && q.slice(0, idx).some((c) => !isJcFull(c, true));
        let nextStart = null;
        if (!priorOpen && day) {
          const hasEarlierMp = jcHasPriorManpower(
            occupiedMap,
            machineKey,
            selectedJc.job_card_no,
            earliest.date,
            earliest.shift
          );
          const existingStart = toDateKey(selectedJc.mp_start);
          if (!hasEarlierMp && (!existingStart || day < existingStart)) nextStart = day;
        }
        /** Remain before save minus hours just added. */
        const remainBefore = addRemainForJc(selectedJc.job_card_no);
        const remainAfter = Math.max(0, Math.round((remainBefore - addH) * 100) / 100);
        const hoursComplete = remainAfter <= 0.05;
        const existingEnd = toDateKey(selectedJc.mp_end);
        let nextEnd;
        if (hoursComplete && endDay) {
          nextEnd = !existingEnd || endDay > existingEnd ? endDay : existingEnd;
        } else {
          /** Still hours left → no manpower end yet. */
          nextEnd = null;
        }
        if (nextStart || nextEnd !== undefined) {
          try {
            await updatePlanLineSchedule(
              selectedJc,
              nextStart || toDateKey(selectedJc.mp_start) || day,
              nextEnd
            );
          } catch {
            /* optional */
          }
        }
      }
      /** Pull JC into earlier gap → clear later orphan slots (no next JC left). */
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
        /* non-fatal — calendar still refreshes */
      }
      toast.success(
        selectedJc?.job_card_no
          ? `${jcLive} · +${fmtHrs(addH)} saved`
          : `Manpower saved · ${fmtHrs(addH)}`
      );
      onSaved?.({
        mode: "add",
        machineKey: slot?.machineKey || machineKey,
        date: slot?.date,
        shift: Number(slot?.shift) || 1,
        fromWasteNext: !!slot?.fromWasteNext,
      });
      onClose?.();
    } catch (err) {
      toast.error(err?.message || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  if (!slot) return null;

  const showWriteFooter = canWrite;
  const showDeleteOnly = !canWrite && canDelete && (editMode || (!multiShift && focusSegs.length > 0));
  const removeSlotLabel = shiftBookingDeleteLabel({
    machineLabel,
    date: slot?.date,
    shiftCode: slot?.shiftCode,
    shift: slot?.shift,
  });
  const footerDisabled = editMode ? !operators.length : !operators.length || !selected.size;
  const shiftOptions = shiftList.map((s) => String(s.id));
  const shiftLabelMap = Object.fromEntries(
    shiftList.map((s) => [String(s.id), `${s.code || s.short || `S${s.id}`} · ${fmtHrs(s.hours)}`])
  );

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
      title={editMode ? (canEdit ? "Update manpower" : "View manpower") : multiShift ? "Plan machine" : "Plan shift"}
      description={
        multiShift
          ? `${machineLabel} · one shift for ${weekDates.length > 7 ? "month" : "week"}`
          : `${machineLabel} · ${slot.date ? formatDocDate(slot.date) || "—" : "—"} · ${slot.shiftCode || `S${slot.shift}`}`
      }
      maxWidth="max-w-lg"
      footer={
        showWriteFooter ? (
          <div className={IMS_DRAWER_FOOTER_WRAP}>
            <button type="button" onClick={() => !saving && onClose?.()} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>
              Cancel
            </button>
            {!multiShift && canDelete && editMode ? (
              <button
                type="button"
                onClick={() =>
                  setRemoveItem({ id: focusSegs[0]?.id ?? 1, name: removeSlotLabel })
                }
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                Delete
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || footerDisabled}
              className={IMS_DRAWER_BTN_PRIMARY}
            >
              {saving ? (editMode ? "Updating…" : "Saving…") : editMode ? "Update" : "Save"}
            </button>
          </div>
        ) : showDeleteOnly ? (
          <div className={IMS_DRAWER_FOOTER_WRAP}>
            <button type="button" onClick={() => !saving && onClose?.()} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>
              Close
            </button>
            <button
              type="button"
              onClick={() =>
                setRemoveItem({ id: focusSegs[0]?.id ?? 1, name: removeSlotLabel })
              }
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        ) : (
          <RmStoreDrawerFooter onClose={() => !saving && onClose?.()} loading={false} readOnly canApprove={false} />
        )
      }
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[11px] text-slate-500">
          <Loader2 size={14} className="animate-spin" /> Loading…
        </div>
      ) : (
        <div className="space-y-2 pb-1">
          <DrawerSection title="Operator" bar="bg-emerald-600">
            <div className="space-y-1.5 p-2">
              {isView ? (
                <div className="flex flex-wrap gap-1.5">
                  {operators.length ? (
                    operators.map((o) => (
                      <span
                        key={o.emp_code}
                        className="inline-flex items-center gap-1 rounded-sm border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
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
            </div>
          </DrawerSection>

          {multiShift && !editMode ? (
            <DrawerSection title="Shift" bar="bg-violet-600">
              <div className="space-y-1.5 p-3">
                <SelectField
                  label="Shift"
                  required
                  value={pickShift === "" || pickShift == null ? "" : String(pickShift)}
                  onChange={(e) => setPickShift(e.target.value ? Number(e.target.value) : "")}
                  options={shiftOptions}
                  labelMap={shiftLabelMap}
                  placeholder="Select A / B / C…"
                  disabled={isView || saving}
                />
                <p className="text-[10px] text-slate-500">
                  Open days in this {weekDates.length > 7 ? "month" : "week"}.
                  {pickShift !== "" && selected.size
                    ? ` · ${selected.size} day(s) · ${fmtHrs(selectedHours)}`
                    : ""}
                </p>
              </div>
            </DrawerSection>
          ) : null}

          <DrawerSection title="Running" bar="bg-indigo-500">
            <div className="p-3">
              {runningJc ? (
                <JcQueueCard card={runningJc} addingSlot={addingForCard(runningJc)} />
              ) : (
                <p className="text-[12px] font-semibold text-slate-400">—</p>
              )}
            </div>
          </DrawerSection>

          {nextJcs.length ? (
            <DrawerSection title="Next" bar="bg-slate-500">
              <div className="space-y-2 p-3">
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
