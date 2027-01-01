"use client";

/**
 * Job Card Board + Calendar (authorized cards only).
 * Board = machine columns · Calendar = CL Task Report matrix (Process → Machine × Date → Shift).
 */

import { useCallback, useEffect, useMemo, useRef, useState, startTransition } from "react";
import { useSelector } from "react-redux";
import { DndContext, DragOverlay, PointerSensor, TouchSensor, KeyboardSensor, closestCorners, useSensor, useSensors, useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { LayoutGrid, CalendarDays, RefreshCw, ZoomIn, ZoomOut, Maximize2, Minimize2, Loader2, ChevronLeft, ChevronRight, GripVertical, Play, Pause, Square, CalendarPlus, Inbox, AlertCircle, CheckCircle2, ClipboardList } from "lucide-react";
import { toast } from "react-toastify";

import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";
import { canMutateCalendarMpDate, isProductionSuperAdmin } from "@/apps/production/lib/utils/productionSpecialPermissions";

import { formatDocDate } from "@/platform/utils/core/utilHelper";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import { ListPageToolbar, ListPageToolbarLayout, LIST_PAGE_ACTION_CLASS } from "@/ui/common/list/ListPageToolbar";
import ExportMenu from "@/ui/common/list/ExportMenu";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import EmptyState from "@/ui/common/table/EmptyState";
import { notifyListPageExportResult } from "@/platform/utils/list/listPageExport";
import { exportJobCardBoardView } from "@/apps/production/modules/job-card-board/jobCardBoardExport";
import PlanHistoryRegister from "@/apps/production/modules/job-card-board/PlanHistoryRegister";
import ExtendPendingPanel from "@/apps/production/modules/job-card-board/ExtendPendingPanel";
import { UNASSIGNED, RANGE_MODES, STATUS_FILTER_OPTIONS, isValidShift, updatePlanLineStatus, updatePlanLineMachine, machineBusyStatus, startOfWeek,
  startOfMonth, rangeDateKeys, rangeLabel, stepAnchor, toDateKey, collectProcessOptions, loadProcessFilterOptions, cardMatchesProcessFilter, cardMatchesMachineFilter, cardMatchesStatusFilter, machineIdsForProcesses, resolveBoardColumnId, resolvePlanLineDocno,
  columnQueue, canFifoAction, columnHasRunning, sortBoardColumn, allowedMachineIdsForCard, canMoveCardToMachine, SHIFT_HOURS, resolveCardShiftStats, fmtLoadH, sumMachineLoad, SHIFT_BOOKING_DELETE, shiftBookingDeleteLabel, deletePlanShiftCell, prevStageAllowsStart, prevStageAllowsComplete, boardReorderBlockMsg, doneHoursFromCard, formatDoneHoursLabel, minToClockHours } from "@/apps/production/modules/job-card-board/board";
import JobCardViewDrawer from "@/apps/production/modules/job-card-board/ViewDrawer";
import ExtendPlanDrawer from "@/apps/production/modules/job-card-board/ExtendPlanDrawer";
import ShiftOpDrawer from "@/apps/production/modules/job-card-board/ShiftOpDrawer";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import JobCardReportCalendar, { parseCalSlot, SummaryStrip, buildProcessMachineRows } from "@/apps/production/modules/job-card-board/JobCardReportCalendar";
import ProductionFilters, { useProductionFilterIds } from "@/apps/production/modules/job-card-board/ProductionFilters";
import { useJobCardBoard } from "@/apps/production/modules/job-card-board/useJobCardBoard";
import { useJobCardBoardRealtime } from "@/apps/production/modules/job-card-board/useJobCardBoardRealtime";
import { planService } from "@/apps/production/lib/services/plan";

/** Board = Sequence · Calendar = Manpower (sub-page CRUD). */
const MODULE_BY_VIEW = {
  board: "production_sequence",
  calendar: "production_manpower",
};
const ZOOM_KEY = "production.jobCardBoard.zoom";
const RANGE_KEY = "production.jobCardBoard.calRange";
const MODE_KEY = "production.jobCardBoard.mode"; // comfort | quick | load-wise

/** Manpower search: keep machine if name/code/process matches, or a visible JC is on it. */
function machineMatchesCalendarSearch(machine, q, cardMachineIds) {
  if (!q) return true;
  if (cardMachineIds.has(String(machine?.id))) return true;
  return [machine?.code, machine?.name, machine?.processName]
    .filter((v) => v != null && v !== "")
    .join(" ")
    .toLowerCase()
    .includes(q);
}

const CAL_LOAD_KEY = "production.jobCardBoard.calLoadWise";
/**
 * Tabs: Pending (default) · Register.
 * Board Pending = Hold/Extend approvals (+ View: Pending|Report).
 * Calendar Pending = calendar only (no approvals / no Report toggle).
 * Register = Board plan logs · Calendar manpower logs.
 */
const PAGE_TABS = [
  { id: "register", label: "Register", icon: CheckCircle2 },
  { id: "pending", label: "Pending", icon: ClipboardList },
];
const PENDING_VIEW = { PENDING: "pending", REPORT: "report" };
const COL_W = { comfort: 288, quick: 240 };
const btn = `${LIST_PAGE_ACTION_CLASS} px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center`;
const modeBtn = (on) => `${LIST_PAGE_ACTION_CLASS} px-3 border flex items-center justify-center ${on ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`;

const STATUS_BADGE = {
  Pending: "bg-amber-50 text-amber-700 border-amber-100",
  Planning: "bg-sky-50 text-sky-700 border-sky-100",
  Running: "bg-indigo-50 text-indigo-700 border-indigo-100",
  Hold: "bg-rose-50 text-rose-700 border-rose-100",
  Complete: "bg-emerald-50 text-emerald-700 border-emerald-100",
};
const STATUS_BAR = {
  Pending: "bg-amber-400",
  Planning: "bg-sky-400",
  Running: "bg-indigo-500",
  Hold: "bg-rose-500",
  Complete: "bg-emerald-500",
};
const MACHINE_DOT = { running: "bg-emerald-500", idle: "bg-slate-400", down: "bg-rose-500" };
const ACTIONS = [
  { key: "start", label: "Start", status: "Running", Icon: Play, cls: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100" },
  { key: "hold", label: "Hold", status: "Hold", Icon: Pause, cls: "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100" },
  { key: "complete", label: "Complete", status: "Complete", Icon: Square, cls: "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100" },
  { key: "extend", label: "Extend", Icon: CalendarPlus, cls: "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100" },
];

function colId(m) {
  return m == null || m === "" ? UNASSIGNED : String(m);
}

/**
 * Optimistic queue_seq for the UI before /plan/reorder responds.
 * Same rules as backend pickQueueSeq — server is source of truth after reload.
 *
 *   between → (a + b) / 2
 *   top     → after / 2
 *   end     → before + 1
 *   empty   → 1
 */
function seqBetweenLocal(before, after) {
  const a = Number(before);
  const b = Number(after);

  if (a > 0 && b > 0) return b > a ? (a + b) / 2 : a + 1;
  if (a > 0) return a + 1;
  if (b > 0) return b / 2;
  return 1;
}

/**
 * Local-only board move (optimistic).
 * Updates machine + queue_seq on the moved card only; Complete cards stay last.
 * Persist happens in onBoardDragEnd → planService.reorder.
 */
function moveCard(cards, cardId, toMachineId, newIndex) {
  const moving = cards.find((c) => String(c.id) === String(cardId));
  if (!moving || moving.status === "Complete") return cards;

  const machine_id = toMachineId === UNASSIGNED || toMachineId == null ? null : Number(toMachineId) || toMachineId;
  const without = cards.filter((c) => String(c.id) !== String(cardId));
  const inColAll = sortBoardColumn(without.filter((c) => colId(c.machine_id) === colId(machine_id)));
  const openCol = inColAll.filter((c) => c.status !== "Complete");
  const doneCol = inColAll.filter((c) => c.status === "Complete");

  const at = Math.max(0, Math.min(newIndex, openCol.length));
  const beforeSeq = at > 0 ? openCol[at - 1]?.queue_seq : null;
  const afterSeq = at < openCol.length ? openCol[at]?.queue_seq : null;
  const queue_seq = seqBetweenLocal(beforeSeq, afterSeq);

  openCol.splice(at, 0, { ...moving, machine_id, queue_seq });
  const moved = [...openCol, ...doneCol].map((c, i) => ({ ...c, machine_id, position: i }));
  const ids = new Set(moved.map((c) => String(c.id)));
  return [...without.filter((c) => !ids.has(String(c.id))), ...moved];
}

function DetailRow({ label, value, mono = false, empty = false, valueClass = "", title = null }) {
  if (!empty && (value == null || value === "")) return null;
  const text = value == null || value === "" ? "—" : value;
  return (
    <div className="flex items-baseline gap-1.5 text-[10px] leading-snug">
      <span className="w-12 shrink-0 text-[9px] font-bold uppercase tracking-wide text-slate-400">{label}</span>
      <span
        className={`min-w-0 flex-1 break-words font-semibold tabular-nums ${valueClass || (mono ? "font-mono text-indigo-700" : "text-slate-700")}`}
        title={title || text}
      >
        {text}
      </span>
    </div>
  );
}

/**
 * Board Pl/Est — display only. Dates + kind from BE resolveBoardSchedule
 * (plan pl_dt/est_dt/pl_kind or occupancy sched_by_jc). No FE date priority math.
 */
function cardScheduleDates(card, beSched = null) {
  const kind = String(beSched?.pl_kind || card?.pl_kind || "system").toLowerCase();
  const start =
    toDateKey(beSched?.pl_dt) ||
    toDateKey(card?.pl_dt) ||
    toDateKey(card?.act_start) ||
    toDateKey(card?.sys_start) ||
    toDateKey(card?.date);
  const end =
    toDateKey(beSched?.sys_end) ||
    toDateKey(beSched?.est_dt) ||
    toDateKey(card?.sys_end) ||
    toDateKey(card?.est_dt) ||
    toDateKey(card?.estimate_date);

  if (kind === "final") {
    return {
      kind: "final",
      start,
      end: end || start,
      labelStart: "Final",
      labelEnd: "Final End",
      startCls: "font-bold text-emerald-700",
      endCls: "font-bold text-emerald-700",
      startTitle: "Final (actual complete)",
      endTitle: "Final end",
    };
  }
  if (kind === "actual") {
    return {
      kind: "actual",
      start,
      end,
      labelStart: "Act. St.",
      labelEnd: "Est. Dt",
      startCls: "font-bold text-emerald-600",
      endCls: "font-bold text-slate-900",
      startTitle: "Actual start (date + time)",
      endTitle: "System Est. End (BE)",
    };
  }
  if (kind === "manpower") {
    return {
      kind: "manpower",
      start,
      end,
      labelStart: "Pl. Dt",
      labelEnd: "Est. Dt",
      startCls: "font-bold text-orange-500",
      endCls: "font-bold text-slate-900",
      startTitle: "Manpower Pl. Dt",
      endTitle: "System Est. End (BE)",
    };
  }
  return {
    kind: "system",
    start,
    end,
    labelStart: "Pl. Dt",
    labelEnd: "Est. Dt",
    startCls: "font-bold text-slate-900",
    endCls: "font-bold text-slate-900",
    startTitle: "System Pl. Dt",
    endTitle: "System Est. End",
  };
}

function cardQtyLabel(card) {
  const line = Number(card.qty) || 0;
  const total = Number(card.qty_total ?? card.qty) || 0;
  if (card.qty_multi_mc && total > line) {
    return `${line.toLocaleString()} / ${total.toLocaleString()}`;
  }
  return line.toLocaleString();
}

/** Actual stamp → DD/MM/YYYY HH:mm (Complete cards). */
function fmtActWhen(v) {
  if (!v) return "—";
  const date = formatDocDate(v);
  if (!date) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return date;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${date} ${hh}:${mm}`;
}

/** Format BE Complete stats: act_qty , N shifts (Xh). */
function formatActQtyLine(card) {
  const qty = Number(card?.act_qty);
  const shifts = Math.max(0, Math.floor(Number(card?.act_shifts) || 0));
  const hrs = Number(card?.act_hours);
  if (!(qty >= 0) || !(hrs > 0) || !(shifts > 0)) return null;
  return `${qty.toLocaleString()} , ${shifts} shift${shifts === 1 ? "" : "s"} (${hrs}h)`;
}

/** Hold pause length for hover — live from hold_since. */
function formatHoldDuration(since) {
  if (!since) return null;
  const t0 = new Date(since).getTime();
  if (Number.isNaN(t0)) return null;
  const ms = Math.max(0, Date.now() - t0);
  const totalMin = Math.floor(ms / 60000);
  if (totalMin < 1) return "<1m";
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h <= 0) return `${m}m`;
  if (m <= 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Status chip label + hover title (Hold shows count + current pause). */
function statusChipMeta(card) {
  const status = card?.status || "";
  const isHold = status === "Hold";
  const holdCount = Math.max(0, Number(card?.hold_count) || 0);
  const since = card?.hold_since || null;
  const dur = isHold ? formatHoldDuration(since) : null;
  const label =
    isHold && holdCount > 0 ? `Hold · ${holdCount}×` : isHold && dur ? `Hold · ${dur}` : status;
  if (!isHold) return { label: label || status };
  const titleParts = [];
  if (holdCount > 0) titleParts.push(`Held ${holdCount} time${holdCount === 1 ? "" : "s"}`);
  if (since) titleParts.push(`Since ${fmtActWhen(since)}`);
  if (dur) titleParts.push(`Duration ${dur}`);
  return { label: label || status, title: titleParts.length ? titleParts.join(" · ") : undefined };
}

/** Board card body: JC (item) · qty , shifts (hours) · start · est · manpower Pl. Dt. */
function CardBody({ card, dense, shiftsPerDay = 1, hoursPerShift = SHIFT_HOURS, stageBlockReason = null, beSched = null }) {
  const isComplete = card.status === "Complete";
  const isHold = card.status === "Hold";
  const qtyLabel = cardQtyLabel(card);
  const qtyTitle =
    card.qty_multi_mc && Number(card.qty_total) > Number(card.qty)
      ? `This machine share · JC total ${Number(card.qty_total).toLocaleString()}`
      : undefined;
  const item = String(card.prime_item_code || "").trim();
  const { shifts: nShifts, hours: shiftHrs } = resolveCardShiftStats(card, hoursPerShift);
  const shiftPart = nShifts > 0 ? `${nShifts} shift${nShifts === 1 ? "" : "s"} (${shiftHrs}h)` : null;
  const qtyShiftLine = shiftPart ? `${qtyLabel} , ${shiftPart}` : qtyLabel;
  const actQtyLine = isComplete ? formatActQtyLine(card) : null;
  const sched = cardScheduleDates(card, isComplete ? null : beSched);
  const doneH = doneHoursFromCard(card);
  const showDone = (card.status === "Running" || card.status === "Hold") && doneH > 0.05 && shiftHrs > 0;
  const doneLbl = formatDoneHoursLabel(card) || `${doneH}h`;
  const needLbl = `${minToClockHours(Math.round(Number(shiftHrs) * 60)) || shiftHrs}h`;
  const doneLine = showDone ? `${doneLbl} / ${needLbl}` : null;
  const blockReason = stageBlockReason || card.block_reason || null;
  const chip = card.status ? statusChipMeta(card) : null;
  const holdDur = isHold ? formatHoldDuration(card.hold_since) : null;
  const holdCount = Math.max(0, Number(card.hold_count) || 0);
  /** Actual present → always date + time (same as Complete Act. St.). */
  const hasActStart = Boolean(card.act_start);
  const startStamp =
    hasActStart && (sched.kind === "actual" || sched.kind === "final" || isComplete)
      ? fmtActWhen(card.act_start)
      : formatDocDate(sched.start) || "—";

  if (dense) {
    return (
      <>
        <div className="flex items-center justify-between gap-1">
          <p className="min-w-0 truncate font-mono text-[9px] font-bold text-indigo-600">
            {card.job_card_no}
            {item ? <span className="font-bold uppercase text-slate-800"> ({item})</span> : null}
          </p>
          {chip ? (
            <span
              className={`shrink-0 border px-1 py-0.5 text-[7px] font-black uppercase ${STATUS_BADGE[card.status] || ""}`}
              title={chip.title}
            >
              {chip.label}
            </span>
          ) : null}
        </div>
        {card.title ? <p className="truncate text-[8px] font-medium text-slate-500">{card.title}</p> : null}
        <p className="mt-0.5 truncate text-[8px] font-semibold tabular-nums text-slate-700" title={qtyTitle || qtyShiftLine}>
          {qtyShiftLine}
        </p>
        {isComplete ? (
          <>
            <p className="truncate text-[8px] font-bold text-emerald-600" title={`${fmtActWhen(card.act_start)} → ${fmtActWhen(card.act_end)}`}>
              {fmtActWhen(card.act_start)}
              {card.act_end ? ` → ${fmtActWhen(card.act_end)}` : ""}
            </p>
            {actQtyLine ? (
              <p className="truncate text-[8px] font-semibold tabular-nums text-emerald-700" title="Actual qty · shifts · hours">
                {actQtyLine}
              </p>
            ) : null}
          </>
        ) : sched.start || hasActStart ? (
          <p className={`truncate text-[8px] ${sched.startCls}`} title={sched.startTitle}>
            {startStamp}
            {sched.end ? <span className={sched.endCls}>{` → ${formatDocDate(sched.end) || "—"}`}</span> : null}
          </p>
        ) : null}
      </>
    );
  }
  return (
    <>
      <div className="flex items-center justify-between gap-1">
        <p className="min-w-0 truncate font-mono text-[11px] font-bold text-indigo-600">
          {card.job_card_no}
          {item ? <span className="font-bold uppercase text-slate-800"> ({item})</span> : null}
          {card.stage_no != null ? (
            <span className="ml-1 font-bold text-slate-500">· S{card.stage_no}</span>
          ) : null}
        </p>
        {chip ? (
          <span
            className={`shrink-0 border px-1.5 py-0.5 text-[9px] font-black uppercase ${STATUS_BADGE[card.status] || ""}`}
            title={chip.title}
          >
            {chip.label}
          </span>
        ) : null}
      </div>
      <div className="mt-2 space-y-1 border-t border-slate-100 pt-1.5">
        <DetailRow label="Qty" value={qtyShiftLine} mono title={qtyTitle} />
        {isComplete ? (
          <>
            <DetailRow label="Act. St." value={fmtActWhen(card.act_start)} empty valueClass="font-bold text-emerald-600" />
            <DetailRow label="Act. End" value={fmtActWhen(card.act_end)} empty valueClass="font-bold text-emerald-600" />
            {actQtyLine ? (
              <DetailRow
                label="Act. Qty"
                value={actQtyLine}
                mono
                title="Actual quantity produced · shifts · hours from actual start → end"
                valueClass="font-bold text-emerald-700"
              />
            ) : null}
          </>
        ) : (
          <>
            <DetailRow
              label={hasActStart && sched.kind === "actual" ? "Act. St." : sched.labelStart}
              value={startStamp}
              empty
              title={sched.startTitle}
              valueClass={sched.startCls}
            />
            <DetailRow
              label={sched.labelEnd}
              value={formatDocDate(sched.end)}
              empty
              title={sched.endTitle}
              valueClass={sched.endCls}
            />
            {doneLine ? <DetailRow label="Done" value={doneLine} mono valueClass="font-bold text-emerald-600" /> : null}
            {isHold && holdDur ? (
              <DetailRow
                label="On hold"
                value={holdCount > 0 ? `${holdDur} · ${holdCount}×` : holdDur}
                mono
                title={chip?.title}
                valueClass="font-bold text-rose-600"
              />
            ) : null}
          </>
        )}
        {blockReason ? (
          <p className="text-[9px] font-semibold text-amber-700">{blockReason}</p>
        ) : null}
      </div>
    </>
  );
}

function BoardCard({ card, columnCards, allCards = null, canEdit, canAdd, dragLocked, busyId, onOpen,
  onAction, onExtend, dense, shiftsPerDay = 1, hoursPerShift = SHIFT_HOURS, beSched = null }) {
  const isComplete = card.status === "Complete";
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: String(card.id),
    /** Running locked (Hold first). Complete stays at queue_seq=0. */
    disabled: !canEdit || dragLocked || isComplete,
  });
  const busy = busyId === String(card.id);
  const stageGate = prevStageAllowsStart(card, allCards || []);
  const completeGate = prevStageAllowsComplete(card, allCards || []);
  // Prev-stage Complete required before Stage N → Complete.
  const stageBlockReason = !stageGate.ok
    ? stageGate.reason
    : !completeGate.ok && (card.status === "Running" || card.status === "Hold")
      ? completeGate.reason
      : null;
  /** FIFO from full machine queue — not search-filtered columnCards. */
  const fifoColumn = allCards?.length
    ? columnQueue(allCards, card.machine_id ?? card.maccode)
    : columnCards || [];
  const topOpen = fifoColumn.find((c) => c.status !== "Complete");
  const isFirstOpen = topOpen && String(topOpen.id) === String(card.id);
  /** Add → Start/Complete · Edit → Hold/Extend (top open card only). */
  const visibleActions = (() => {
    if (card.status === "Complete" || !isFirstOpen) return [];
    return ACTIONS.filter(({ key }) => {
      if (key === "start" || key === "complete") return canAdd;
      if (key === "hold" || key === "extend") return canEdit;
      return false;
    });
  })();
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
      className={`group relative border border-slate-200 bg-white hover:border-indigo-300 ${dense ? "p-1.5 pl-2.5" : "p-2.5 pl-3.5"}`}
      {...attributes}
    >
      <div className={`absolute inset-y-0 left-0 w-1 ${STATUS_BAR[card.status] || "bg-slate-300"}`} />
      <div className="flex gap-1.5">
        {canEdit && !dragLocked && !isComplete ? (
          <button type="button" className="mt-0.5 cursor-grab touch-none text-slate-300 hover:text-slate-500" {...listeners}>
            <GripVertical size={dense ? 12 : 14} />
          </button>
        ) : null}
        {canEdit && (dragLocked || isComplete) ? (
          <button
            type="button"
            className="mt-0.5 cursor-not-allowed touch-none text-slate-300"
            title={boardReorderBlockMsg(isComplete ? "Complete" : "Running")}
            onClick={(e) => {
              e.stopPropagation();
              toast.info(boardReorderBlockMsg(isComplete ? "Complete" : "Running"));
            }}
          >
            <GripVertical size={dense ? 12 : 14} />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <button type="button" className="w-full text-left" onClick={() => onOpen(card)}>
            <CardBody
              card={card}
              dense={dense}
              shiftsPerDay={shiftsPerDay}
              hoursPerShift={hoursPerShift}
              stageBlockReason={stageBlockReason}
              beSched={beSched}
            />
          </button>
          {visibleActions.length ? (
            <div className={`${dense ? "mt-1" : "mt-1.5"} flex gap-1 ${busy ? "pointer-events-none opacity-60" : ""}`}>
              {visibleActions.map(({ key, label, status, Icon, cls }) => {
                const enabled = canFifoAction(card, fifoColumn, key, allCards);
                const title =
                  key === "extend"
                    ? card.status === "Running"
                      ? "Extend run hours (remark + log)"
                      : "Only Running jobs can be extended"
                    : !enabled && key === "start"
                      ? stageBlockReason ||
                        (columnHasRunning(fifoColumn)
                          ? "Hold the Running job first"
                          : "Drag this card to the top of the column, then Start")
                      : !enabled && key === "complete"
                        ? completeGate.reason || "Drag this card to the top, then Complete"
                        : !enabled && key === "hold"
                          ? "Drag this card to the top of the column, then Hold"
                          : label;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!enabled || busy}
                    title={title}
                    aria-label={label}
                    className={`inline-flex flex-1 items-center justify-center border px-1 py-1 disabled:opacity-40 ${cls}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!enabled) return;
                      if (key === "extend") onExtend?.(card);
                      else onAction?.(card, status, label);
                    }}
                  >
                    <Icon size={dense ? 12 : 14} className="shrink-0" />
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function MachineCol({ id, title, code, status, cards, allCards = null, canEdit, canAdd, busyId,
  onOpen, onAction, onExtend, dense, shiftsPerDay = 1, hoursPerShift = SHIFT_HOURS, schedByJc = null, drop = null }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col-${id}` });
  const w = dense ? COL_W.quick : COL_W.comfort;
  const tot = sumMachineLoad(cards, hoursPerShift);
  const edge = drop === "ok" ? "border-emerald-500 ring-2 ring-emerald-400" : isOver ? "border-indigo-400" : "border-slate-300";
  return (
    <div className={`flex shrink-0 flex-col border bg-slate-50 ${edge} ${drop === "no" ? "opacity-40" : ""}`} style={{ width: w, minWidth: w }}>
      <div className={`border-b border-slate-200 bg-white ${dense ? "px-2 py-1.5" : "px-2.5 py-2"}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {status ? <span className={`h-2 w-2 rounded-full ${MACHINE_DOT[status] || MACHINE_DOT.idle}`} /> : null}
              <span className={`truncate font-bold uppercase text-slate-800 ${dense ? "text-[10px]" : "text-[11px]"}`}>{title}</span>
            </div>
            {code ? (
              <p className={`mt-0.5 font-mono font-bold text-indigo-600 ${dense ? "text-[9px]" : "text-[10px]"}`}>
                {code} <span className="font-semibold uppercase text-slate-500">· {status}</span>
              </p>
            ) : null}
          </div>
          <span
            className={`shrink-0 border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-black tabular-nums text-slate-700 ${dense ? "text-[9px]" : "text-[10px]"}`}
            title={`${tot.jc} JC · ${tot.shifts} shifts · ${fmtLoadH(tot.hours)}h`}
          >
            {tot.jc} JC
            <span className="font-bold text-slate-500"> · {tot.shifts}</span>
            <span className="font-semibold text-slate-500"> ({fmtLoadH(tot.hours)}h)</span>
          </span>
        </div>
      </div>
      <div ref={setNodeRef} className={`flex flex-1 flex-col p-2 ${dense ? "gap-1.5" : "gap-2"} ${isOver ? "bg-indigo-50/40" : ""}`} style={{ minHeight: dense ? 96 : 120 }}>
        <SortableContext items={cards.map((c) => String(c.id))} strategy={verticalListSortingStrategy}>
          {cards.length === 0 ? (
            <div className={`flex flex-1 items-center justify-center border border-dashed border-slate-200 bg-white font-semibold text-slate-400 ${dense ? "py-6 text-[10px]" : "py-8 text-[11px]"}`}>—</div>
          ) : (
            cards.map((card) => {
              const mac = Number(card.maccode ?? card.machine_id);
              const jc = String(card.job_card_no || card.pjobcardno || "").trim();
              const sk = Number.isFinite(mac) && mac > 0 && jc ? `${mac}:${jc}` : "";
              const beSched = sk ? schedByJc?.[sk] || null : null;
              return (
              <BoardCard
                key={card.id}
                card={card}
                columnCards={cards}
                allCards={allCards}
                canEdit={canEdit}
                canAdd={canAdd}
                /* Running always top — no drag handle (UI same). Hold first, then reorder. */
                dragLocked={card.status === "Running"}
                busyId={busyId}
                onOpen={onOpen}
                onAction={onAction}
                onExtend={onExtend}
                dense={dense}
                shiftsPerDay={shiftsPerDay}
                hoursPerShift={hoursPerShift}
                beSched={beSched}
              />
              );
            })
          )}
        </SortableContext>
      </div>
    </div>
  );
}

export default function JobCardBoardPage({ initialView = "board" }) {
  const canAccess = useCanAccess();
  const user = useSelector(selectUser);
  const role = useSelector(selectRole);
  const MODULE = MODULE_BY_VIEW[initialView === "calendar" ? "calendar" : "board"];
  const canView = canAccess(MODULE, "view").allowed;
  const canAdd = canAccess(MODULE, "add").allowed;
  const canEdit = canAccess(MODULE, "edit").allowed;
  const canDelete = canAccess(MODULE, "delete").allowed;
  const canAuthorize = canAccess(MODULE, "authorize").allowed;
  const isSa = isProductionSuperAdmin(user, role);

  const { machines, setMachines, cards, setCards, loading, error, load, isBoard } = useJobCardBoard(initialView);
  useJobCardBoardRealtime({ enabled: canView });
  const { processIds, machineIds, statusIds, shiftIds, loadOnly } = useProductionFilterIds();
  /** Approved Process Master — filter dropdown (not only JC cards). */
  const [processMasterOptions, setProcessMasterOptions] = useState([]);
  useEffect(() => {
    let alive = true;
    loadProcessFilterOptions(MODULE)
      .then((list) => {
        if (alive) setProcessMasterOptions(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (alive) setProcessMasterOptions([]);
      });
    return () => {
      alive = false;
    };
  }, [MODULE]);
  const scrollRef = useRef(null);
  /** Pending (default) · Register. Board only: Pending|Report sub-view. */
  const [pageTab, setPageTab] = useState("pending");
  /**
   * Board only — View: Pending (approvals) | Report (board grid).
   * Calendar never uses this (Pending tab = calendar grid).
   */
  const [pendingView, setPendingView] = useState(PENDING_VIEW.PENDING);
  const [registerOpened, setRegisterOpened] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  /** Once user picks View, keep it until queue goes empty (then force Report). */
  const pendingViewUserPicked = useRef(false);
  const isPendingTab = pageTab === "pending";
  const isRegisterTab = pageTab === "register";
  /** Hold/Extend/Complete approvals — Board Pending view only (not on Calendar). */
  const isExtendPendingView = isBoard && isPendingTab && pendingView === PENDING_VIEW.PENDING;
  /** Board Report grid, or Calendar Pending tab (always calendar). */
  const isBoardReportView = isPendingTab && (!isBoard || pendingView === PENDING_VIEW.REPORT);

  const showPageTab = useCallback((id) => {
    startTransition(() => {
      setPageTab(id);
      if (id === "register") setRegisterOpened(true);
    });
  }, []);

  const onPendingCount = useCallback(
    (n) => {
      if (!isBoard) return;
      const count = Math.max(0, Number(n) || 0);
      if (count <= 0) {
        pendingViewUserPicked.current = false;
        setPendingView(PENDING_VIEW.REPORT);
        return;
      }
      if (!pendingViewUserPicked.current) setPendingView(PENDING_VIEW.PENDING);
    },
    [isBoard]
  );

  const onPendingViewChange = useCallback(
    (id) => {
      if (!isBoard) return;
      // Opening Pending reloads the queue and returns to Report when it is empty.
      pendingViewUserPicked.current = true;
      setPendingView(id === PENDING_VIEW.REPORT ? PENDING_VIEW.REPORT : PENDING_VIEW.PENDING);
    },
    [isBoard]
  );

  const pendingViewOptions = useMemo(
    () =>
      isBoard
        ? [
            { label: "Pending", value: PENDING_VIEW.PENDING },
            { label: "Report", value: PENDING_VIEW.REPORT },
          ]
        : null,
    [isBoard]
  );

  /** Warm Register cache while user is still on Pending — open feels instant. */
  useEffect(() => {
    if (registerOpened) return undefined;
    const t = window.setTimeout(() => setRegisterOpened(true), 400);
    return () => window.clearTimeout(t);
  }, [registerOpened]);

  /** Latest occupancy window — reloadKeepScroll reads these after reorder/status. */
  const occupancyRangeRef = useRef({ from: null, to: null });
  const reloadOccupancyRef = useRef(null);

  /** Soft reload — keep board mounted + restore scroll (drag/order change pe top jump fix). */
  const reloadKeepScroll = useCallback(async () => {
    const el = scrollRef.current;
    const left = el?.scrollLeft ?? 0;
    const top = el?.scrollTop ?? 0;
    await load({ silent: true });
    const { from, to } = occupancyRangeRef.current || {};
    if (from && to && reloadOccupancyRef.current) await reloadOccupancyRef.current(from, to);
    requestAnimationFrame(() => {
      const box = scrollRef.current;
      if (!box) return;
      box.scrollLeft = left;
      box.scrollTop = top;
    });
  }, [load]);

  const [search, setSearch] = useState("");
  const [range, setRange] = useState("week");
  const [anchor, setAnchor] = useState(() => startOfWeek(new Date()));
  const [mode, setMode] = useState("comfort"); // comfort | quick | load-wise
  /** Calendar: sort machine rows by plan load (same idea as Board Load Wise). */
  const [calLoadWise, setCalLoadWise] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [isFullScreen, setIsFullScreen] = useState(false);
  /** Quick = dense columns; Comfort + Load Wise = roomy columns. */
  const dense = mode === "quick";
  const [activeId, setActiveId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [viewCard, setViewCard] = useState(null);
  const [extendCard, setExtendCard] = useState(null);
  /** Start / Hold / Complete — shared DeleteModal (Yes/No + remark) before save. */
  const [boardAction, setBoardAction] = useState(null);
  const [planSlot, setPlanSlot] = useState(null);
  const [shiftRemove, setShiftRemove] = useState(null);
  /** Settings → Shifts (codes + count for est. math). */
  const [calShifts, setCalShifts] = useState([]);
  /** Calendar manpower map: `${maccode}:${date}:${shift}` → emp/hrs (+ JC from BE FIFO). */
  const [occupiedMap, setOccupiedMap] = useState(() => new Map());
  /** BE FIFO: `${maccode}:${jc}` → { start, end } for drawer Manpower window. */
  const [mpByJc, setMpByJc] = useState(() => ({}));
  /** BE resolveBoardSchedule: `${maccode}:${jc}` → { pl_dt, est_dt, pl_kind }. */
  const [schedByJc, setSchedByJc] = useState(() => ({}));
  /** Calendar header: `{ date, name }[]` from shift-op range (Sunday + holiday red). */
  const [holidayDates, setHolidayDates] = useState([]);
  /**
   * Next JC on leftover = FIFO calc when THIS day+shift has setting_allow
   * (never JC-level). Waste "+ next" opens the manpower drawer.
   */
  const shiftsPerDay = Math.max(1, calShifts.length);
  const hoursPerShift = useMemo(() => {
    if (!calShifts.length) return SHIFT_HOURS;
    const sum = calShifts.reduce((a, s) => a + (Number(s.hours) > 0 ? Number(s.hours) : SHIFT_HOURS), 0);
    return Math.round((sum / calShifts.length) * 10) / 10;
  }, [calShifts]);

  /** Calendar paint = BE attributed occupancy only (no FE FIFO recompute). */
  const boardRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await planService.getShifts();
        if (!cancelled) setCalShifts(Array.isArray(res?.data) ? res.data : []);
      } catch {
        if (!cancelled) setCalShifts([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Bumps on each occupancy request so stale responses do not overwrite. */
  const occupancyGenRef = useRef(0);
  const reloadOccupancy = useCallback(async (from, to) => {
    const gen = ++occupancyGenRef.current;
    if (!from || !to) {
      if (gen === occupancyGenRef.current) {
        setOccupiedMap(new Map());
        setMpByJc({});
        setSchedByJc({});
        setHolidayDates([]);
      }
      return;
    }
    try {
      const res = await planService.getShiftOp({
        from_date: from,
        to_date: to,
        attribute: true,
        today: toDateKey(new Date()),
      });
      if (gen !== occupancyGenRef.current) return;
      const rows = Array.isArray(res?.data) ? res.data : [];
      const next = new Map();
      for (const r of rows) {
        /** Compact: m d s i e n (+ j/h/fh/ath from BE FIFO). */
        const mac = r.m ?? r.maccode;
        const d = String(r.d || r.plan_date || r.pdate || "").slice(0, 10);
        const shiftNo = Number(r.s ?? r.shift_no ?? r.shift);
        if (!d || mac == null || !Number.isFinite(shiftNo)) continue;
        const qtyRaw = Number(r.q ?? r.est_qty ?? r.qty);
        const jc = String(r.j || r.pjobcardno || "").trim();
        const hrs = r.h != null ? Number(r.h) : r.hours != null ? Number(r.hours) : null;
        const fh = r.fh != null ? Number(r.fh) : null;
        const ath = r.ath != null ? Number(r.ath) : null;
        const seg = {
          pjobcardno: jc,
          emp_name: r.n || r.emp_name || r.ename || "",
          emp_code: r.e || r.emp_code || r.emp || "",
          hours: Number.isFinite(hrs) && hrs > 0 ? hrs : null,
          fifoHours: Number.isFinite(fh) && fh > 0 ? fh : null,
          actTotalHrs: Number.isFinite(ath) && ath > 0 ? ath : null,
          qty: Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : null,
          id: Number(r.i ?? r.id) || null,
        };
        const key = `${mac}:${d}:${shiftNo}`;
        const cur = next.get(key);
        if (cur?.segments) {
          cur.segments.push(seg);
          if (jc && !cur.pjobcardno) cur.pjobcardno = jc;
        } else {
          next.set(key, {
            pjobcardno: jc,
            emp_name: seg.emp_name,
            emp_code: seg.emp_code,
            hours: seg.hours,
            segments: [seg],
          });
        }
      }
      setOccupiedMap(next);
      setMpByJc(res?.mp_by_jc && typeof res.mp_by_jc === "object" ? res.mp_by_jc : {});
      setSchedByJc(res?.sched_by_jc && typeof res.sched_by_jc === "object" ? res.sched_by_jc : {});
      setHolidayDates(Array.isArray(res?.holidays) ? res.holidays : []);
    } catch {
      if (gen !== occupancyGenRef.current) return;
      setOccupiedMap(new Map());
      setMpByJc({});
      setSchedByJc({});
      setHolidayDates([]);
    }
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    try {
      const z = Number(localStorage.getItem(ZOOM_KEY));
      if (z >= 0.5 && z <= 1.5) setZoom(z);
      const r = localStorage.getItem(RANGE_KEY);
      if (r === "week" || r === "month" || r === "2months") {
        setRange(r);
        setAnchor(r === "week" ? startOfWeek(new Date()) : startOfMonth(new Date()));
      }
      const m = localStorage.getItem(MODE_KEY);
      if (m === "comfort" || m === "quick" || m === "load-wise") setMode(m);
      if (localStorage.getItem(CAL_LOAD_KEY) === "1") setCalLoadWise(true);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullScreen(document.fullscreenElement === boardRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => {
        const next = Math.min(1.5, Math.max(0.5, Math.round((z + (e.deltaY > 0 ? -0.1 : 0.1)) * 10) / 10));
        try {
          localStorage.setItem(ZOOM_KEY, String(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [loading, isBoard]);

  function setZoomPersist(next) {
    const z = Math.min(1.5, Math.max(0.5, Math.round(next * 10) / 10));
    setZoom(z);
    try {
      localStorage.setItem(ZOOM_KEY, String(z));
    } catch {
      /* ignore */
    }
  }

  function setModePersist(next) {
    if (next !== "comfort" && next !== "quick" && next !== "load-wise") return;
    setMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      /* ignore */
    }
  }

  function setCalLoadWisePersist(next) {
    const on = Boolean(next);
    setCalLoadWise(on);
    try {
      localStorage.setItem(CAL_LOAD_KEY, on ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  function setRangePersist(next) {
    setRange(next);
    /** Week / month / 2 months — jump to current period so today is in range. */
    setAnchor(next === "week" ? startOfWeek(new Date()) : startOfMonth(new Date()));
    try {
      localStorage.setItem(RANGE_KEY, next);
    } catch {
      /* ignore */
    }
  }

  const q = search.trim().toLowerCase();
  // Week = full week · Month = full month · 2mo = full span (scroll pins today; past left-scroll).
  /** Same window for Calendar paint + Board Manpower Pl. Dt (BE mp_by_jc includes prefix burn). */
  const occupancyDateKeys = useMemo(() => [...rangeDateKeys(anchor, range)].sort(), [anchor, range]);
  const calendarDateKeys = useMemo(() => (isBoard ? [] : occupancyDateKeys), [isBoard, occupancyDateKeys]);
  const occupancyFrom = occupancyDateKeys[0] || null;
  const occupancyTo = occupancyDateKeys[occupancyDateKeys.length - 1] || null;
  occupancyRangeRef.current = { from: occupancyFrom || null, to: occupancyTo || null };
  reloadOccupancyRef.current = reloadOccupancy;

  /** Clear cell — past=SA; today=special/SA; future=ok. */
  const onRemoveCalSeg = useCallback(
    (payload) => {
      if (!canDelete) return;
      const day = toDateKey(payload?.date) || String(payload?.date || "").slice(0, 10);
      const today = toDateKey(new Date());
      if (!canMutateCalendarMpDate(user, role, day, today)) {
        toast.error(
          day && today && day < today
            ? "Only super admin can delete past manpower."
            : "Today's manpower needs Calendar MP — Today permission (or super admin)."
        );
        return;
      }
      setShiftRemove(payload);
    },
    [canDelete, user, role]
  );

  const onShiftRemoved = useCallback(async () => {
    /** DB deleteShiftOp clears allow_next for the cell; reload refreshes keys. */
    await load({ silent: true });
    if (occupancyFrom && occupancyTo) await reloadOccupancy(occupancyFrom, occupancyTo);
    setShiftRemove(null);
  }, [occupancyFrom, occupancyTo, reloadOccupancy, load]);

  useEffect(() => {
    if (!occupancyFrom || !occupancyTo) {
      occupancyGenRef.current += 1;
      setOccupiedMap(new Map());
      setMpByJc({});
      setSchedByJc({});
      setHolidayDates([]);
      return undefined;
    }
    void reloadOccupancy(occupancyFrom, occupancyTo);
    return () => {
      occupancyGenRef.current += 1;
    };
  }, [occupancyFrom, occupancyTo, reloadOccupancy]);

  const processOptions = useMemo(
    () => collectProcessOptions(cards, processMasterOptions, machines),
    [cards, processMasterOptions, machines]
  );
  /** Process filter lists every process linked to an active machine (authorized or pending). */
  const processFilterOptions = useMemo(
    () => collectProcessOptions([], processMasterOptions.filter((o) => o.machineLinked || processIds.includes(o.value)), machines),
    [processMasterOptions, machines, processIds]
  );
  /** Approved Machine Master (helper) — not limited to Maintain JC picks. */
  const machineOptions = useMemo(() => {
    const list = machines.map((m) => ({ label: `${m.code} — ${m.name}`, value: String(m.id) }));
    if (!isBoard) {
      const seen = new Set(list.map((o) => o.value));
      for (const c of cards) {
        if (c.machine_id == null) continue;
        const id = String(c.machine_id);
        if (seen.has(id)) continue;
        seen.add(id);
        list.push({ label: c.machine || `Machine ${id}`, value: id });
      }
    }
    return list;
  }, [machines, cards, isBoard]);

  const visible = cards.filter((c) => {
    if (isBoard && !cardMatchesStatusFilter(c, statusIds)) return false;
    if (!cardMatchesProcessFilter(c, processIds)) return false;
    if (!cardMatchesMachineFilter(c, machineIds)) return false;
    if (!q) return true;
    return [
      c.job_card_no,
      c.prime_item_code,
      c.title,
      c.process,
      c.machine,
      c.status,
      c.machine_id,
      c.date,
      c.estimate_date,
      c.stage_no,
    ]
      .filter((v) => v != null && v !== "")
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  /** Machines for the selected processes (null = no Process filter). */
  const processMachineIds = useMemo(
    () => machineIdsForProcesses(cards, processIds, loadOnly ? [] : machines),
    [cards, processIds, loadOnly, machines]
  );
  /** Calendar rows in Load only: just the machines planned on job cards. */
  const calMachines = useMemo(
    () => (loadOnly && processMachineIds ? machines.filter((m) => processMachineIds.has(String(m.id))) : machines),
    [machines, processMachineIds, loadOnly]
  );
  /** Search filters calendar machine rows. Empty search keeps every Load-only machine. */
  const calSearchMachines = useMemo(() => {
    if (isBoard || !q) return calMachines;
    const cardMachineIds = new Set(
      visible.map((c) => (c.machine_id == null || c.machine_id === "" ? "" : String(c.machine_id))).filter(Boolean)
    );
    return calMachines.filter((m) => machineMatchesCalendarSearch(m, q, cardMachineIds));
  }, [isBoard, q, calMachines, visible]);

  const calSummaryGroups = useMemo(
    () =>
      isBoard
        ? []
        : buildProcessMachineRows(visible, calSearchMachines, { processIds, machineIds, processOptions }),
    [isBoard, visible, calSearchMachines, processIds, machineIds, processOptions]
  );

  /** Board columns allowed by Process ∩ Machine filters. */
  const boardColIdSet = useMemo(() => {
    if (!isBoard) return null;
    const noneMachine = machineIds.length === 1 && machineIds[0] === "__none__";
    const noneProcess = processIds.length === 1 && processIds[0] === "__none__";
    if (noneMachine || noneProcess) return new Set();

    let allowed = null;
    if (processMachineIds) allowed = processMachineIds;

    if (machineIds.length) {
      const mid = new Set(machineIds.map(String));
      allowed = allowed ? new Set([...allowed].filter((id) => mid.has(id))) : mid;
    }
    return allowed; // null = all columns
  }, [isBoard, processMachineIds, processIds, machineIds]);

  const columns = useMemo(() => {
    if (!isBoard) return [];
    const cols = machines
      .map((m) => ({
        id: String(m.id),
        title: m.name,
        code: m.code,
        status: m.status,
      }))
      .filter((col) => !boardColIdSet || boardColIdSet.has(String(col.id)))
      .map((col) => ({
        ...col,
        cards: sortBoardColumn(
          visible.filter((c) => resolveBoardColumnId(c, boardColIdSet) === String(col.id))
        ),
      }));

    /** Load Wise: highest machine load first (hours → JC → shifts). */
    if (mode === "load-wise") {
      cols.sort((a, b) => {
        const ta = sumMachineLoad(a.cards, hoursPerShift);
        const tb = sumMachineLoad(b.cards, hoursPerShift);
        if (tb.hours !== ta.hours) return tb.hours - ta.hours;
        if (tb.jc !== ta.jc) return tb.jc - ta.jc;
        if (tb.shifts !== ta.shifts) return tb.shifts - ta.shifts;
        return String(a.title || "").localeCompare(String(b.title || ""));
      });
    }
    return cols;
  }, [isBoard, machines, boardColIdSet, visible, mode, hoursPerShift]);

  /** Process-level load of cards now on the board. Includes even a 1 minute load. */
  const loadChips = useMemo(() => {
    if (!isBoard) return [];
    const noneProcess = processIds.length === 1 && processIds[0] === "__none__";
    if (noneProcess) return [];

    const selected = processIds.length ? new Set(processIds.map(String)) : null;
    const totals = new Map();
    const nameOf = (pid, card) => {
      const opt = processOptions.find((o) => String(o.value) === String(pid));
      if (opt?.label) return opt.label;
      if (card?.process) return String(card.process);
      return String(pid);
    };

    if (selected) {
      for (const pid of selected) totals.set(pid, { name: nameOf(pid, null), hours: 0, shifts: 0 });
    }

    for (const col of columns) {
      for (const card of col.cards || []) {
        const pid = card?.processId != null && card.processId !== "" ? String(card.processId) : "";
        if (!pid) continue;
        if (selected && !selected.has(pid)) continue;
        const cur = totals.get(pid) || { name: nameOf(pid, card), hours: 0, shifts: 0 };
        const stats = resolveCardShiftStats(card, hoursPerShift);
        cur.hours += Number(stats.hours) || 0;
        cur.shifts += Number(stats.shifts) || 0;
        totals.set(pid, cur);
      }
    }

    return [...totals.entries()]
      .filter(([, row]) => selected || row.hours > 0 || row.shifts > 0)
      .sort((a, b) => String(a[1].name).localeCompare(String(b[1].name)))
      .map(([pid, row]) => {
        const shifts = Math.round(row.shifts);
        const hoursText =
          row.hours > 0 && row.hours < 0.1
            ? `${Math.max(1, Math.round(row.hours * 60))} min`
            : `${fmtLoadH(row.hours)}h`;
        return {
          key: `load-${pid}`,
          name: row.name,
          hoursText,
          shiftsText: `${shifts} shift${shifts === 1 ? "" : "s"}`,
        };
      });
  }, [isBoard, columns, processIds, hoursPerShift, processOptions]);

  /** Visual export — Board cards / Calendar grid; always uses current filters. */
  const [exporting, setExporting] = useState(false);
  const exportDisabled = isBoard
    ? !columns.some((c) => (c.cards || []).length)
    : !(calendarDateKeys.length && (machines.length || visible.length || cards.length));

  const handleExport = useCallback(
    async (format) => {
      if (exportDisabled) {
        toast.info("No rows to export.");
        return;
      }
      setExporting(true);
      try {
        const { filename } = await exportJobCardBoardView(format, {
          view: isBoard ? "board" : "calendar",
          columns,
          hoursPerShift,
          dateKeys: calendarDateKeys,
          /** Filtered list (process / machine / status / search) — same as on-screen view. */
          cards: visible,
          machines: isBoard ? calMachines : calSearchMachines,
          processIds,
          machineIds,
          shiftIds,
          processOptions,
          occupiedMap,
          shifts: calShifts,
          loadWise: calLoadWise,
          anchor,
          range,
        });
        const { message } = notifyListPageExportResult(format, filename);
        toast.success(message);
      } catch (err) {
        toast.error(err?.message || "Export failed.");
      } finally {
        setExporting(false);
      }
    },
    [
      exportDisabled,
      isBoard,
      columns,
      hoursPerShift,
      calendarDateKeys,
      visible,
      calMachines,
      calSearchMachines,
      processIds,
      machineIds,
      shiftIds,
      processOptions,
      occupiedMap,
      calShifts,
      calLoadWise,
      anchor,
      range,
    ]
  );

  const openCard = (c) => setViewCard(c);

  async function onBoardDragEnd(event) {
    setActiveId(null);
    if (!canEdit || !event.over) return;
    const cardId = String(event.active.id);
    const overId = String(event.over.id);
    const moving = cards.find((c) => String(c.id) === cardId);
    if (!moving) return;

    // Running / Complete cannot reorder.
    const blockMsg = boardReorderBlockMsg(moving.status);
    if (blockMsg) {
      toast.info(blockMsg);
      return;
    }

    let toCol = overId.startsWith("col-") ? overId.slice(4) : null;
    let newIndex = 0;
    const openInCol = (col) =>
      (columns.find((c) => c.id === col)?.cards || []).filter((c) => c.status !== "Complete");

    if (!toCol) {
      const overCard = cards.find((c) => String(c.id) === overId);
      if (!overCard) return;
      toCol = colId(overCard.machine_id);
      const openList = openInCol(toCol);
      // moveCard removes the card first, then splices — same index as arrayMove(to).
      newIndex = openList.findIndex((c) => String(c.id) === overId);
      if (newIndex < 0) newIndex = openList.length;
      // Drop on Running → land just below it (never above).
      if (overCard.status === "Running") newIndex = Math.max(newIndex, 1);
    } else {
      newIndex = openInCol(toCol).length;
    }

    const fromCol = colId(moving.machine_id);
    if (toCol === UNASSIGNED && fromCol !== UNASSIGNED) {
      toast.info("A job card needs a machine — drop it on a machine column.");
      return;
    }

    const sameCol = fromCol === toCol;
    const toQueue = openInCol(toCol);
    const runningCount = toQueue.filter((c) => c.status === "Running").length;
    // Never place an open card above Running.
    if (runningCount > 0) newIndex = Math.max(newIndex, runningCount);

    if (sameCol) {
      const oldIndex = toQueue.findIndex((c) => String(c.id) === cardId);
      if (oldIndex >= 0 && oldIndex === newIndex) return;
    }

    // Cross-machine: only machines set for this item + process in Product Master.
    if (!sameCol && toCol !== UNASSIGNED && !canMoveCardToMachine(moving, toCol, machines)) {
      const targets = machines
        .filter((m) => String(m.id) !== fromCol && canMoveCardToMachine(moving, m.id, machines))
        .map((m) => m.code);
      toast.info(
        targets.length
          ? `This JC can move to: ${targets.join(", ")}.`
          : "No other machine is available for this JC in Product Master."
      );
      return;
    }

    const prev = cards;
    const nextCards = moveCard(cards, cardId, toCol, newIndex);
    setCards(nextCards);

    // Persist queue order: BE updates only moved_docno with (above+below)/2.
    // Complete cards are left out. Live dates refresh on reloadKeepScroll().
    const packMachine = async (col, list, movedDocno) => {
      if (col === UNASSIGNED) return;
      const openOrdered = list
        .filter((c) => colId(c.machine_id) === col && c.status !== "Complete")
        .sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0));
      const docnos = openOrdered.map((c) => Number(c.planLineDocno || c.id)).filter((n) => n > 0);
      if (!docnos.length) return;
      await planService.reorder({
        maccode: Number(col),
        ordered_docnos: docnos,
        moved_docno: movedDocno || undefined,
      });
    };

    const movedDocno = Number(moving.planLineDocno || moving.id) || null;
    try {
      if (!sameCol) await updatePlanLineMachine(moving, toCol === UNASSIGNED ? null : toCol);
      await packMachine(toCol, nextCards, movedDocno);
      await reloadKeepScroll();
    } catch (e) {
      setCards(prev);
      toast.error(e?.message || "Move failed. Changes were reverted.");
    }
  }

  async function onCalDragEnd(event) {
    setActiveId(null);
    if (!canEdit || !event.over) return;
    const cardId = String(event.active.id);
    const moving = cards.find((c) => String(c.id) === cardId);
    if (!moving) return;
    let target = parseCalSlot(String(event.over.id));
    if (!target) {
      const overCard = cards.find((c) => String(c.id) === String(event.over.id));
      if (overCard?.date) target = { date: overCard.date, shift: Number(overCard.shift) || 1 };
    }
    if (!target?.date || !isValidShift(target.shift, shiftsPerDay)) return;
    if (moving.date === target.date && Number(moving.shift) === target.shift) return;
    const jcDt = moving.jobcarddt ? String(moving.jobcarddt).slice(0, 10) : null;
    if (jcDt && target.date < jcDt) {
      return toast.info(`Cannot schedule before job card date (${jcDt}).`);
    }
    // Calendar drop does not store sys_* — order comes from Board queue_seq.
    toast.info("System dates follow machine queue — reorder cards on the Board.");
  }

  function onBoardAction(card, status, label) {
    if (busyId) return;
    if (status === "Running" || status === "Complete") {
      if (!canAdd && !isSa) return toast.error(status === "Complete" ? "Add permission required to complete." : "Add permission required to start.");
    } else if (status === "Hold") {
      if (!canEdit && !isSa) return toast.error("Edit permission required to hold.");
    } else return;
    const planDocno = resolvePlanLineDocno(card);
    if (!planDocno) return toast.error("Plan line not found.");
    const queue = columnQueue(cards, card.machine_id);
    const actionKey = status === "Running" ? "start" : status === "Hold" ? "hold" : status === "Complete" ? "complete" : null;
    if (status === "Complete") {
      const prevGate = prevStageAllowsComplete(card, cards);
      if (!prevGate.ok) return toast.info(prevGate.reason || "Previous stage must be Complete first.");
    }
    if (!actionKey || !canFifoAction(card, queue, actionKey, cards)) {
      const stageGate = actionKey === "start" ? prevStageAllowsStart(card, cards) : { ok: true };
      return toast.info(
        !stageGate.ok
          ? stageGate.reason
          : status === "Running" && columnHasRunning(queue)
            ? "Another job is already Running — Hold it first."
            : "Drag this card to the top row, then Start / Hold / Complete."
      );
    }
    setBoardAction({ card, status, label });
  }

  async function runBoardAction(remark, approve = false) {
    const pending = boardAction;
    if (!pending) return;
    const { card, status, label } = pending;
    const id = String(card.id);
    const prevCards = cards;
    const prevMachines = machines;
    /** Hold without approve-on-save stays Running until Accept. Complete may also need approval. */
    const optimistic = status !== "Complete" && (status !== "Hold" || approve);
    const nextCards = optimistic ? cards.map((c) => (String(c.id) === id ? { ...c, status } : c)) : cards;
    setBusyId(id);
    if (optimistic) {
      setCards(nextCards);
      setMachines((ms) => ms.map((m) => ({ ...m, status: machineBusyStatus(m.id, nextCards) })));
    }
    const statusApi = { Running: "running", Hold: "hold", Complete: "complete" }[status];
    try {
      const res = await updatePlanLineStatus(card, statusApi, remark, { approve });
      if (status === "Hold" && (res?.pending || !approve)) {
        toast.info(res?.message || "Hold sent for approval.");
      } else if (status === "Complete" && res?.pending) {
        toast.info(res.message || "Complete sent for approval.");
      } else if (status === "Hold") {
        toast.success(res?.message || "Hold approved.");
      } else if (status === "Complete") {
        toast.success(res?.message || "Completed. Put qty in bin via PE.");
      } else if (status === "Running") {
        toast.success(res?.message || "Started.");
      }
      await reloadKeepScroll();
      setHistoryRefreshKey((k) => k + 1);
    } catch (e) {
      if (optimistic) {
        setCards(prevCards);
        setMachines(prevMachines);
      }
      throw Object.assign(e instanceof Error ? e : new Error(e?.message || `${label} failed.`), {
        message: e?.message || `${label} failed.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  function onBoardExtend(card) {
    if ((!canEdit && !isSa) || busyId) return;
    if (!resolvePlanLineDocno(card)) return toast.error("Plan line not found.");
    if (card.status !== "Running") return toast.info("Only Running jobs can be extended.");
    if (!canFifoAction(card, columnQueue(cards, card.machine_id), "extend")) return;
    setExtendCard(card);
  }

  if (!canView) {
    return <div className="p-8 text-sm text-slate-500">You do not have permission to view Production Planning.</div>;
  }

  const activeCard = cards.find((c) => String(c.id) === String(activeId));
  const dropTargets = isBoard && activeCard ? allowedMachineIdsForCard(activeCard, machines) : null;
  const dropStateOf = (id) => {
    if (!dropTargets || id === colId(activeCard.machine_id)) return null;
    return dropTargets.has(id) ? "ok" : "no";
  };

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      {viewCard ? (
        <JobCardViewDrawer
          card={viewCard}
          mpRange={(() => {
            const mac = Number(viewCard.maccode ?? viewCard.machine_id);
            const jc = String(viewCard.job_card_no || viewCard.pjobcardno || "").trim();
            const key = Number.isFinite(mac) && mac > 0 && jc ? `${mac}:${jc}` : "";
            return key ? mpByJc?.[key] || null : null;
          })()}
          onClose={() => setViewCard(null)}
        />
      ) : null}
      <ExtendPlanDrawer
        open={!!extendCard}
        card={extendCard}
        canApprove={canAuthorize || isSa}
        onClose={() => setExtendCard(null)}
        onSaved={async (data) => {
          setExtendCard(null);
          await reloadKeepScroll();
          setHistoryRefreshKey((k) => k + 1);
          // Pending tray only when request still needs Approve.
          if (data?.status === "pending" || data?.pending) {
            setPendingView(PENDING_VIEW.PENDING);
            showPageTab("pending");
          }
        }}
      />
      <DeleteModal
        item={
          boardAction
            ? {
                id: resolvePlanLineDocno(boardAction.card) || boardAction.card?.id || 1,
                name: boardAction.card?.job_card_no || boardAction.card?.pjobcardno || "—",
              }
            : null
        }
        tone={
          boardAction?.status === "Running"
            ? "start"
            : boardAction?.status === "Hold"
              ? "hold"
              : boardAction?.status === "Complete"
                ? "complete"
                : "danger"
        }
        entityLabel={boardAction?.label || "action"}
        title={boardAction?.label || "Confirm"}
        confirmPrompt={
          boardAction ? (
            <>
              {boardAction.status === "Running"
                ? "Do you want to start job card"
                : boardAction.status === "Hold"
                  ? "Do you want to hold job card"
                  : boardAction.status === "Complete"
                    ? "Do you want to complete job card"
                    : `Do you want to ${String(boardAction.label || "continue").toLowerCase()} job card`}{" "}
              <span className="font-semibold text-slate-800 font-mono">
                {boardAction.card?.job_card_no || boardAction.card?.pjobcardno || "—"}
              </span>
              ?
            </>
          ) : null
        }
        warningMessage={
          boardAction?.status === "Running"
            ? "Start will mark this job as Running on the board."
            : boardAction?.status === "Hold"
              ? "Hold needs Approve — or turn on Approve on save if you can authorize."
              : boardAction?.status === "Complete"
                ? "Complete will finish this stage. Put qty in bin via PE after this."
                : "You can add an optional remark with this action."
        }
        requireRemark={false}
        showRemark
        remarkLabel="Remark"
        showApproveToggle={boardAction?.status === "Hold" && (canAuthorize || isSa)}
        approveToggleLabel="Approve on save"
        cancelButtonLabel="No"
        confirmButtonLabel="Yes"
        successMessage={false}
        closeOnOutside={false}
        onClose={() => setBoardAction(null)}
        onSuccess={() => setBoardAction(null)}
        service={{
          delete: async (_id, remark, opts) => {
            await runBoardAction(remark, Boolean(opts?.approve));
          },
        }}
      />
      <DeleteModal
        {...SHIFT_BOOKING_DELETE}
        item={
          shiftRemove
            ? {
                id: shiftRemove.id ?? 1,
                name: shiftBookingDeleteLabel({
                  machineLabel: shiftRemove.machineLabel,
                  date: shiftRemove.date,
                  shiftCode: shiftRemove.shiftCode,
                  shift: shiftRemove.shift,
                }),
              }
            : null
        }
        onClose={() => setShiftRemove(null)}
        onSuccess={() => void onShiftRemoved()}
        service={{
          delete: async () => {
            if (!shiftRemove) return;
            await deletePlanShiftCell({
              maccode: shiftRemove.machineKey,
              date: shiftRemove.date,
              shift: shiftRemove.shift,
            });
          },
        }}
      />
      {planSlot ? (
        <ShiftOpDrawer
          slot={planSlot}
          /** All board cards — drawer lists every JC on this machine (not only week-visible). */
          cards={cards}
          shifts={calShifts}
          dateKeys={calendarDateKeys}
          calendarRange={range}
          occupiedMap={occupiedMap}
          canAdd={canAdd && !planSlot?.viewOnly}
          canEdit={canEdit && !planSlot?.viewOnly}
          canDelete={canDelete}
          onClose={() => setPlanSlot(null)}
          onSaved={async () => {
            /** Load plan lines first, then occupancy — avoids painting a cell the DB no longer has. */
            await load({ silent: true });
            if (occupancyFrom && occupancyTo) {
              await reloadOccupancy(occupancyFrom, occupancyTo);
            }
            setHistoryRefreshKey((k) => k + 1);
          }}
        />
      ) : null}
      <div
        ref={boardRef}
        className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border border-slate-300 bg-white shadow-sm ${isFullScreen ? "h-screen w-screen" : ""}`}
      >
        {/* Register: own Box-logs chrome. Prefetch while Pending (hidden). Unmount Pending board/calendar when Register is open — stops DnD/stuck tabs. */}
        {registerOpened ? (
          <div className={isRegisterTab ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "hidden"} aria-hidden={!isRegisterTab}>
            <PlanHistoryRegister
              module={MODULE}
              refreshKey={historyRefreshKey}
              visible={isRegisterTab || registerOpened}
              isBoard={isBoard}
              pageTab={pageTab}
              onPageTabChange={showPageTab}
              tabs={PAGE_TABS}
              processOptions={processFilterOptions}
              machineOptions={machineOptions}
              onChanged={() => {
                setHistoryRefreshKey((k) => k + 1);
                void reloadKeepScroll();
              }}
            />
          </div>
        ) : null}

        {isBoard && isPendingTab ? (
          <div
            className={isExtendPendingView ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "hidden"}
            aria-hidden={!isExtendPendingView}
          >
            <ExtendPendingPanel
              visible={isExtendPendingView}
              refreshKey={historyRefreshKey}
              pageTab={pageTab}
              onPageTabChange={showPageTab}
              tabs={PAGE_TABS}
              pendingView={pendingView}
              onPendingViewChange={onPendingViewChange}
              onPendingCount={onPendingCount}
              onDecided={() => {
                setHistoryRefreshKey((k) => k + 1);
                void reloadKeepScroll();
              }}
            />
          </div>
        ) : null}

        {isPendingTab ? (
          <div
            className={isBoardReportView ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "hidden"}
            aria-hidden={!isBoardReportView}
          >
          <>
          <ListPageToolbar>
            <ListPageToolbarLayout
              tabs={
                <div className="flex min-w-0 flex-wrap items-center gap-2 px-1">
                  <ImsSegmentedTabs active={pageTab} onChange={showPageTab} tabs={PAGE_TABS} />
                  <div className="mx-0.5 hidden h-6 w-px bg-slate-300 sm:block" />
                  <div className="flex items-center gap-1.5">
                    {isBoard ? <LayoutGrid size={14} className="text-indigo-600" /> : <CalendarDays size={14} className="text-indigo-600" />}
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-800">
                      Job Card {isBoard ? "Board" : "Calendar"}
                    </span>
                  </div>
                </div>
              }
              actions={
                <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto">
                  {!isBoard ? (
                    <>
                      {RANGE_MODES.map((m) => (
                        <button key={m.id} type="button" className={`${modeBtn(range === m.id)} touch-manipulation`} onClick={() => setRangePersist(m.id)}>{m.label}</button>
                      ))}
                      <button
                        type="button"
                        className={`${modeBtn(calLoadWise)} touch-manipulation`}
                        onClick={() => setCalLoadWisePersist(!calLoadWise)}
                        title="Sort machines by plan load (hours → JC → shifts)"
                      >
                        Load Wise
                      </button>
                      <div className="mx-0.5 hidden h-6 w-px bg-slate-300 sm:block" />
                      <button type="button" className={`${btn} touch-manipulation`} onClick={() => setAnchor((a) => stepAnchor(a, range, -1))} aria-label="Previous"><ChevronLeft size={14} /></button>
                      <button
                        type="button"
                        className={`${btn} min-w-0 max-w-full flex-1 px-2 text-[11px] font-bold text-slate-700 touch-manipulation sm:min-w-[10rem] sm:flex-none`}
                        onClick={() => setAnchor(range === "week" ? startOfWeek(new Date()) : startOfMonth(new Date()))}
                      >
                        <span className="truncate">{rangeLabel(anchor, range)}</span>
                      </button>
                      <button type="button" className={`${btn} touch-manipulation`} onClick={() => setAnchor((a) => stepAnchor(a, range, 1))} aria-label="Next"><ChevronRight size={14} /></button>
                    </>
                  ) : (
                    <>
                      <button type="button" className={`${modeBtn(mode === "comfort")} touch-manipulation`} onClick={() => setModePersist("comfort")}>Comfort</button>
                      <button type="button" className={`${modeBtn(mode === "quick")} touch-manipulation`} onClick={() => setModePersist("quick")}>Quick</button>
                      <button type="button" className={`${modeBtn(mode === "load-wise")} touch-manipulation`} onClick={() => setModePersist("load-wise")}>Load Wise</button>
                      <div className="mx-0.5 hidden h-6 w-px bg-slate-300 sm:block" />
                      <button type="button" className={`${btn} touch-manipulation`} onClick={() => setZoomPersist(zoom - 0.1)} aria-label="Zoom out"><ZoomOut size={14} /></button>
                      <span className="min-w-[2.5rem] text-center text-[11px] font-bold tabular-nums text-slate-600">{Math.round(zoom * 100)}%</span>
                      <button type="button" className={`${btn} touch-manipulation`} onClick={() => setZoomPersist(zoom + 0.1)} aria-label="Zoom in"><ZoomIn size={14} /></button>
                    </>
                  )}
                  <button type="button" className={`${btn} touch-manipulation`} onClick={() => (isFullScreen ? document.exitFullscreen?.() : boardRef.current?.requestFullscreen?.())} aria-label={isFullScreen ? "Exit fullscreen" : "Fullscreen"}>
                    {isFullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  </button>
                  <button type="button" className={`${btn} touch-manipulation`} onClick={load} aria-label="Refresh">
                    <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                  </button>
                </div>
              }
              viewToggle={
                <div className="h-9 border border-slate-300 bg-white overflow-visible relative z-[80]">
                  <ExportMenu
                    disabled={loading || exportDisabled}
                    exporting={exporting}
                    onExport={handleExport}
                  />
                </div>
              }
            />
          </ListPageToolbar>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {!isBoard ? (
          <SummaryStrip cards={visible} groups={calSummaryGroups} occupiedMap={occupiedMap} />
        ) : null}

        <ProductionFilters
          processOptions={processFilterOptions}
          machineOptions={machineOptions}
          search={search}
          onSearchChange={(v) => startTransition(() => setSearch(String(v ?? "")))}
          searchLabel="Quick Search"
          searchPlaceholder={isBoard ? "Search job card, item, process…" : "Search JC no, item, machine…"}
          statusOptions={STATUS_FILTER_OPTIONS}
          showStatusFilter={isBoard}
          showShiftFilter={!isBoard}
          shifts={calShifts}
          pageView={isBoard ? pendingView : null}
          pageViewOptions={isBoard ? pendingViewOptions : null}
          onPageViewChange={isBoard ? onPendingViewChange : undefined}
          showLoadOnlyToggle
          loadChips={loadChips}
        />

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
          {loading && machines.length === 0 && cards.length === 0 ? (
            <div className="absolute inset-0 z-[90] flex items-center justify-center bg-white/85">
              <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white px-8 py-6 shadow-lg">
                <Loader2 className="h-9 w-9 animate-spin text-indigo-600" />
                <span className="text-sm font-semibold text-slate-800">Loading…</span>
              </div>
            </div>
          ) : null}

          {!loading && error ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
              <EmptyState
                isTable={false}
                icon={AlertCircle}
                message="Could not load job cards"
                subMessage={`${error} — use Try again to reload.`}
              />
              <button type="button" className={`${btn} -mt-8`} onClick={load}>
                <RefreshCw size={12} className="mr-1.5" />
                Try again
              </button>
            </div>
          ) : null}

          {!loading && !error && isBoard && machines.length === 0 && cards.length === 0 ? (
            <EmptyState
              isTable={false}
              icon={Inbox}
              message="No authorized job cards"
              subMessage="Authorize a job card in Maintain Job Card, then it will appear here."
            />
          ) : null}

          {!loading && !error && !isBoard && cards.length === 0 && machines.length === 0 ? (
            <EmptyState
              isTable={false}
              icon={Inbox}
              message="No authorized job cards"
              subMessage="Authorize a job card in Maintain Job Card, then it will appear here."
            />
          ) : null}

          {!error &&
          (isBoard
            ? machines.length > 0 || cards.length > 0
            : calendarDateKeys.length > 0 && (machines.length > 0 || cards.length > 0)) ? (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={(e) => {
                if (!canEdit) return;
                const id = String(e.active.id);
                const card = cards.find((c) => String(c.id) === id);
                const blockMsg = boardReorderBlockMsg(card?.status);
                if (blockMsg) {
                  toast.info(blockMsg);
                  return;
                }
                setActiveId(id);
              }}
              onDragCancel={() => setActiveId(null)}
              onDragEnd={isBoard ? onBoardDragEnd : onCalDragEnd}
            >
              {isBoard ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
                    <div className="origin-top-left" style={{ transform: `scale(${zoom})`, width: `${100 / zoom}%`, height: `${100 / zoom}%` }}>
                      <div className="flex gap-3 p-3" style={{ width: "max-content" }}>
                        {columns.map((col) => (
                          <MachineCol key={col.id} {...col} drop={dropStateOf(col.id)} allCards={cards} canEdit={canEdit} canAdd={canAdd} busyId={busyId} onOpen={openCard} onAction={onBoardAction} onExtend={onBoardExtend} dense={dense} shiftsPerDay={shiftsPerDay} hoursPerShift={hoursPerShift} schedByJc={schedByJc} />
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[10px] font-semibold text-slate-600">
                    <span className="uppercase tracking-wide text-slate-400">Pl. Dt</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-slate-900" />
                      System
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" />
                      Manpower
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                      Actual
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <JobCardReportCalendar
                    dateKeys={calendarDateKeys}
                    /** Full cards keep occupancy JC# details. Search uses the same visible list as the summary. */
                    cards={q ? visible : cards}
                    machines={calSearchMachines}
                    processIds={processIds}
                    machineIds={machineIds}
                    processOptions={processOptions}
                    loadWise={calLoadWise}
                    canAdd={canAdd}
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onPlanSlot={setPlanSlot}
                    onRemoveSeg={canDelete ? onRemoveCalSeg : undefined}
                    onFillWasteNext={canAdd ? () => {} : undefined}
                    occupiedMap={occupiedMap}
                    shifts={calShifts}
                    holidayDates={holidayDates}
                    keepStartVisible={false}
                  />
                </div>
              )}
              <DragOverlay dropAnimation={null}>
                {activeCard ? (
                  isBoard ? (
                    <div className="w-[220px] border border-indigo-400 bg-white p-2.5 shadow-md">
                      <span className="font-mono text-[11px] font-bold text-indigo-600">{activeCard.job_card_no}</span>
                      <p className="text-[11px] font-bold text-slate-800">{activeCard.prime_item_code}</p>
                    </div>
                  ) : (
                    <div className="flex h-5 min-w-[4.5rem] items-center rounded-sm border border-indigo-400 bg-indigo-50 px-1.5 shadow-md">
                      <span className="font-mono text-[9px] font-bold tabular-nums text-indigo-800">{activeCard.job_card_no}</span>
                    </div>
                  )
                ) : null}
              </DragOverlay>
            </DndContext>
          ) : null}
        </div>
        </div>
          </>
          </div>
        ) : null}
      </div>
    </div>
  );
}
