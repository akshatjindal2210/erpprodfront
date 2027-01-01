"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Check, Loader2, Shield, Package, Trash2, Plus, AlertCircle, ChevronRight } from "lucide-react";
import { toast } from "react-toastify";

import { forwardingNoteService } from "@/apps/ims/lib/services/forwardingNote";
import { masterService }         from "@/apps/ims/lib/services/master";
import { schedulePlanningService } from "@/apps/ims/lib/services/schedulePlanning";
import Drawer                    from "@/ui/primitives/Drawer";
import ModuleSopAcknowledgment   from "@/ui/common/system/ModuleSopAcknowledgment";
import SearchableSelect          from "@/ui/common/forms/SearchableSelect";
import { applyClientSearch } from "@/ui/common/list/clientListSearch";
import { withSortedViewsData } from "@/apps/ims/lib/helpers/sortDropdownResponse";
import { sortSelectRowsAsc } from "@/platform/utils/form/sortSelectOptions";
import { calculateFifoBoxes, enrichForwardingBoxesWithPackingStd, isForwardingLooseBox } from "@/platform/utils/core/utilHelper";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import FormPanelLoader           from "@/ui/common/system/FormPanelLoader";
import { OK_INPUT, FORM_LABEL_CLASS, FORM_MICRO_LABEL_CLASS, FORM_ERROR_CLASS } from "@/ui/common/Constants";
import { useCanAccess }          from "@/platform/hooks/auth/useCanAccess";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { useSelector } from "react-redux";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";
import { isImsSuperAdmin } from "@/apps/ims/lib/utils/imsSpecialPermissions";

const FIELD_ORDER = ["acc_code", "po_number"];

const INITIAL_FORM = {
  acc_code:            "",
  packing_category_id: "",
  po_number:           "",
  schno:               "",
  transporter_sel_id:  "",
  transporter_name:    "",
  transporter_id:      "",
  vehicle_number:      "",
  cartage:             "",
  customer_qty:        "",
  remarks:             "",
  approved:            false,
  items:               [], // multiple rows
};

const INITIAL_ITEM_ROW = {
  item_dcode:      "",
  item_code:       "",
  itemdesc:        "",
  schno:           "",
  available_boxes: [], // full stock from API
  selected_boxes:  [], // Boxes selected in FIFO order
  loose_priority:  false,
  /** Super admin: rotate FIFO to start at this packing # (then continue in order). */
  fifo_start_packing_key: null,
  fg_qty:          0,
  erp_qty:         0,
  erp_by_packing:  {},
  dispatch_qty:    "", // system FIFO outgoing qty (shown in input)
  dispatch_target: "", // user target for FIFO calc (balance cap)
  dispatch_std:    "", // dispatch according to standard
  source_dispatch_qty: 0,
  shortage_qty_percentage: 0,
  use_system_std:  false, // FIFO / Std suggestion active (save uses Std QTY)
  fetching:        false,
  boxes_edited:    false, // true once user changes box selection (prevents edit fallback)
};

const forwardingBoxKey = (box) =>
  String(box?.box_no_uid ?? box?.box_uid ?? "").trim();

/** Box keys already taken by other rows of the same item (keeps multi-Sch FIFO exclusive). */
const claimedBoxKeysForItem = (items, currentIdx, itemDcode) => {
  const dcode = String(itemDcode ?? "").trim();
  const claimed = new Set();
  if (!dcode) return claimed;
  (items || []).forEach((row, idx) => {
    if (idx === currentIdx) return;
    if (String(row?.item_dcode ?? "").trim() !== dcode) return;
    for (const box of row?.selected_boxes || []) {
      const key = forwardingBoxKey(box);
      if (key) claimed.add(key);
    }
  });
  return claimed;
};

/** FIFO pool for one row — full stock minus other rows' claims (current selection stays available). */
const fifoPoolForRow = (items, idx) => {
  const item = items?.[idx];
  if (!item) return [];
  const claimed = claimedBoxKeysForItem(items, idx, item.item_dcode);
  const keep = new Set((item.selected_boxes || []).map(forwardingBoxKey).filter(Boolean));
  return (item.available_boxes || []).filter((box) => {
    const key = forwardingBoxKey(box);
    if (!key) return true;
    return !claimed.has(key) || keep.has(key);
  });
};

/**
 * When 2+ rows share the same item_dcode (different Sch Nos), allocate FIFO boxes
 * exclusively in row order so they never claim the same box.
 * Never mutates schno / source_dispatch_qty (schedule balance stays original).
 */
const reallocateExclusiveFifoForDcode = (items, itemDcode) => {
  const dcode = String(itemDcode ?? "").trim();
  if (!dcode || !Array.isArray(items)) return items;

  const indices = [];
  items.forEach((row, idx) => {
    if (String(row?.item_dcode ?? "").trim() === dcode) indices.push(idx);
  });
  if (indices.length < 2) return items;

  let fifoBoxes = [];
  for (const idx of indices) {
    const boxes = items[idx]?.available_boxes || [];
    if (boxes.length > fifoBoxes.length) fifoBoxes = boxes;
  }
  if (!fifoBoxes.length) return items;

  const claimed = new Set();
  const next = items.slice();
  for (const idx of indices) {
    const row = next[idx];
    // Use user/dispatch target — NOT schedule balance (source_dispatch_qty).
    const dispatchQty = getItemFifoTarget(row);
    const remaining = fifoBoxes.filter((box) => {
      const key = forwardingBoxKey(box);
      return !key || !claimed.has(key);
    });
    const ordered = fifoOrderedBoxesForItem(row, remaining);
    const built = buildDispatchFromTarget(
      { ...row, available_boxes: ordered, loose_priority: Boolean(row?.loose_priority) },
      dispatchQty
    );
    for (const box of built.selected_boxes || []) {
      const key = forwardingBoxKey(box);
      if (key) claimed.add(key);
    }
    next[idx] = {
      ...row,
      available_boxes: fifoBoxes,
      fg_qty: sumQty(fifoBoxes),
      ...built,
    };
  }
  return next;
};

/** Run async mapper with limited concurrency (keeps schedule hydrate from flooding the API). */
async function mapWithConcurrency(items, concurrency, mapper) {
  const list = Array.isArray(items) ? items : [];
  const limit = Math.max(1, Number(concurrency) || 3);
  const out = new Array(list.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, list.length) || 0 }, async () => {
    while (next < list.length) {
      const idx = next++;
      out[idx] = await mapper(list[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Skeleton item row from a dispatch/schedule line — no stock APIs yet. */
function skeletonItemFromDispatchRow(row) {
  const itemDcode = row?.itemdcode;
  const scheduleQty = Number(row?.totalqty ?? row?.total_qty ?? 0);
  const balanceQty = Math.max(
    0,
    Number.isFinite(Number(row?.balance_qty)) ? Number(row.balance_qty) : scheduleQty
  );
  const rowSchno =
    row?.schno != null && String(row.schno).trim() !== "" ? String(row.schno).trim() : "";
  return {
    ...INITIAL_ITEM_ROW,
    item_dcode: itemDcode ? String(itemDcode) : "",
    item_code: row?.item_code || "",
    itemdesc: row?.itemdesc || "",
    schno: rowSchno,
    source_dispatch_qty: balanceQty,
    schedule_qty: scheduleQty,
    shortage_qty_percentage: Math.max(0, Math.min(100, Number(row?.shortage_qty_percentage) || 0)),
    dispatch_target: balanceQty > 0 ? String(balanceQty) : "",
    fetching: Boolean(itemDcode),
    boxes_edited: false,
  };
}

/** Dropdown option from a customer schedule line (unique per schno+item). */
function scheduleLineToCatalogItem(row) {
  const itemdcode = String(row?.itemdcode ?? row?.item_dcode ?? "").trim();
  const schno = row?.schno != null && String(row.schno).trim() !== "" ? String(row.schno).trim() : "";
  const balanceQty = Math.max(
    0,
    Number.isFinite(Number(row?.balance_qty))
      ? Number(row.balance_qty)
      : Number(row?.totalqty ?? row?.total_qty ?? 0)
  );
  const fg = Number(row?.fg_stock_qty ?? row?.in_hand_qty ?? 0);
  const itemCode = row?.item_code || itemdcode || "";
  const itemdesc = row?.itemdesc || row?.item_desc || "";
  const fgZero = !(fg > 0);
  const balanceZero = balanceQty <= 0;
  return {
    id: `${schno}::${itemdcode}`,
    itemdcode,
    item_dcode: itemdcode,
    item_code: itemCode,
    itemdesc,
    schno,
    balance_qty: balanceQty,
    source_dispatch_qty: balanceQty,
    schedule_qty: Number(row?.schedule_qty ?? row?.totalqty ?? row?.total_qty ?? 0),
    shortage_qty_percentage: Math.max(0, Math.min(100, Number(row?.shortage_qty_percentage) || 0)),
    fg_stock_qty: fg,
    fg_zero: fgZero,
    balance_zero: balanceZero,
    zero_or_no_stock: balanceZero || fgZero,
    // SearchableSelect sub-label
    schedule_hint: [
      schno ? `Sch ${schno}` : null,
      `Bal ${balanceQty.toLocaleString()}`,
      `FG ${fg.toLocaleString()}`,
      fgZero ? "No FG stock" : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

function scheduleCatalogSelectionKey(row) {
  const d = String(row?.item_dcode ?? row?.itemdcode ?? "").trim();
  const s = String(row?.schno ?? "").trim();
  if (!d) return "";
  return s ? `${s}::${d}` : d;
}

/** Box count / breakdown source — never revert to saved breakdown after user edits selection. */
const itemBoxDisplay = (item) => {
  if (item.boxes_edited) {
    return { boxes: item.selected_boxes, fromSelection: true };
  }
  if (item.original_breakdowns?.length > 0) {
    return { boxes: [], fromSelection: false, breakdowns: item.original_breakdowns };
  }
  if (item.selected_boxes.length > 0) {
    return { boxes: item.selected_boxes, fromSelection: true };
  }
  return { boxes: [], fromSelection: true };
};

/** Edit/approve hydrate: map saved packing breakdowns onto the exclude_fuid stock pool (FIFO order). */
const bootstrapSelectionFromSavedBreakdowns = (item, orderedBoxes) => {
  const breakdowns = item.original_breakdowns || [];
  if (!breakdowns.length || !orderedBoxes?.length) return [];

  const qtyByPacking = new Map();
  for (const bd of breakdowns) {
    const pNo = String(bd.packing_number ?? "").trim();
    if (!pNo) continue;
    qtyByPacking.set(pNo, (qtyByPacking.get(pNo) || 0) + (Number(bd.total_qty) || 0));
  }
  if (!qtyByPacking.size) return [];

  const selected = [];
  for (const box of orderedBoxes) {
    const pNo = String(box.packing_number ?? "").trim();
    const rem = qtyByPacking.get(pNo) || 0;
    if (rem <= 0) continue;
    const boxQty = Number(box.qty) || 0;
    if (boxQty <= 0) continue;
    selected.push(box);
    qtyByPacking.set(pNo, rem - boxQty);
  }
  return selected;
};

const itemSelectedBoxCount = (item) => {
  const display = itemBoxDisplay(item);
  if (display.fromSelection) return display.boxes.length;
  return (display.breakdowns || []).reduce(
    (acc, bd) => acc + (Number(bd.box) || 0) + (Number(bd.loose_box) || 0),
    0
  );
};

const itemStdQty = (item) => {
  const display = itemBoxDisplay(item);
  if (display.fromSelection) return sumQty(display.boxes);
  return (display.breakdowns || []).reduce((acc, bd) => acc + (Number(bd.total_qty) || 0), 0);
};

const erpQtyForPacking = (item, packingNo) => {
  const key = String(packingNo ?? "").trim();
  return Number(item?.erp_by_packing?.[key] ?? 0) || 0;
};

/** ERP FG rows keyed by Doc No. — for packing-wise display. */
const erpPackingEntries = (item) => {
  const map = item?.erp_by_packing;
  if (!map || typeof map !== "object") return [];
  return Object.entries(map)
    .map(([packingNo, qty]) => ({
      packingNo: String(packingNo).trim(),
      qty: Number(qty) || 0,
    }))
    .filter((r) => r.packingNo)
    .sort((a, b) => {
      const na = Number(a.packingNo);
      const nb = Number(b.packingNo);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return nb - na;
      return b.packingNo.localeCompare(a.packingNo);
    });
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Total qty of a box array
const sumQty = (boxes) => boxes.reduce((s, b) => s + Number(b.qty), 0);

const getItemShortagePct = (item) => Math.max(0, Math.min(100, Number(item?.shortage_qty_percentage) || 0));

const getScheduleMaxExtraQty = (item) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  if (!(balanceCap > 0)) return 0;
  const pctBaseQty = Number(item?.schedule_qty ?? item?.totalqty ?? item?.total_qty ?? 0) || balanceCap;
  return Math.floor((pctBaseQty * getItemShortagePct(item)) / 100);
};

/** Hidden tolerance cap: balance + % extra (not shown separately in UI). */
const getToleranceCapQty = (item) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  if (!(balanceCap > 0)) return 0;
  if (getItemShortagePct(item) <= 0) return balanceCap;
  return balanceCap + getScheduleMaxExtraQty(item);
};

/** FIFO std qty at balance target — full-box overshoot (case 1 baseline). */
const getStandardFifoQtyAtBalance = (item) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  if (!(balanceCap > 0)) return 0;
  const ordered = fifoOrderedBoxesForItem(item);
  if (!ordered.length) return 0;
  return sumQty(selectBoxesByQty(ordered, balanceCap));
};

/**
 * % = 0 → balance target only (FIFO may overshoot via full boxes).
 * % > 0 → max(hidden tolerance cap, standard FIFO at balance).
 */
const getScheduleMaxAllowedQty = (item) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  if (!(balanceCap > 0)) return 0;
  if (getItemShortagePct(item) <= 0) return balanceCap;
  const stdCap = Math.max(getStandardFifoQtyAtBalance(item), itemStdQty(item));
  return Math.max(getToleranceCapQty(item), stdCap);
};

/** FG cap for direct (no schedule) rows. */
const getDispatchQtyCap = (item) => {
  const fgCap = Number(item?.fg_qty ?? 0);
  return fgCap;
};

/** Typed dispatch target cap — schedule rows may target balance even when std qty is lower (full boxes). */
const getTypedDispatchCap = (item) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  const fgCap = Number(item?.fg_qty ?? 0);
  if (balanceCap > 0) {
    if (getItemShortagePct(item) > 0) return getScheduleMaxAllowedQty(item);
    return Math.min(fgCap, balanceCap);
  }
  return fgCap;
};

/** Normalize typed dispatch qty; empty string allowed while editing. */
const formatDispatchQtyInput = (_item, rawVal) => {
  if (rawVal === "" || rawVal == null) return "";
  const n = Number(rawVal);
  if (!Number.isFinite(n)) return "";
  return String(Math.max(0, n));
};

/** User / balance target for FIFO — never treat system dispatch_qty as target on schedule rows. */
const getItemFifoTarget = (item) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  const scheduleCap = getScheduleMaxAllowedQty(item);
  const targetQty = Number(item.dispatch_target || 0);
  if (targetQty > 0) {
    return balanceCap > 0 ? Math.min(targetQty, scheduleCap) : targetQty;
  }
  if (balanceCap > 0) return balanceCap;
  return Number(item.dispatch_qty || 0) || 0;
};

/** Selected boxes as contiguous FIFO prefix (no gaps — full boxes only). */
const getFifoPrefixFromSelection = (orderedBoxes, selectedBoxes) => {
  if (!orderedBoxes?.length) return [];
  const selectedKeys = new Set((selectedBoxes || []).map(forwardingBoxKey).filter(Boolean));
  if (!selectedKeys.size) return [];
  const prefix = [];
  for (const box of orderedBoxes) {
    const key = forwardingBoxKey(box);
    if (!key) continue;
    if (selectedKeys.has(key)) {
      prefix.push(box);
    } else if (prefix.length > 0) {
      break;
    }
  }
  return prefix;
};

/**
 * Max boxes for +/- stepper (FIFO, full boxes).
 * - Schedule (balance > 0): stop at boxes needed for balance / max-allowed target
 * - Direct / no schedule: all available boxes so + can grow dispatch qty freely
 */
const maxFifoBoxesForItem = (item, orderedBoxes) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  if (balanceCap > 0) {
    return selectBoxesByQty(orderedBoxes, getScheduleMaxAllowedQty(item)).length;
  }
  return orderedBoxes.length;
};

/** Current FIFO selection length for +/- (prefer contiguous prefix; fall back to selected count). */
const getFifoSelectionCount = (item, orderedBoxes) => {
  const prefixLen = getFifoPrefixFromSelection(orderedBoxes, item.selected_boxes).length;
  if (prefixLen > 0) return prefixLen;
  return Array.isArray(item.selected_boxes) ? item.selected_boxes.length : 0;
};

const canAddMoreFifoBoxes = (item) => {
  if (!item?.available_boxes?.length) return false;
  const orderedBoxes = fifoOrderedBoxesForItem(item);
  const fifoLimit = maxFifoBoxesForItem(item, orderedBoxes);
  const current =
    !item.boxes_edited && item.original_breakdowns?.length > 0
      ? itemSelectedBoxCount(item)
      : getFifoSelectionCount(item, orderedBoxes);
  return current < fifoLimit && current < orderedBoxes.length;
};

/** FIFO pick; always takes full boxes (never partial) — same as before. */
const selectBoxesByQty = (boxes, targetQty) =>
  calculateFifoBoxes(boxes, targetQty).selectedBoxes;

/** Group by qty for display. `selection` = pick order (loose priority); `asc`/`desc` = qty sort. */
const formatBoxQtyGroups = (boxes = [], { qtyOrder = "desc" } = {}) => {
  if (!boxes.length) return "—";
  if (qtyOrder === "selection") {
    const parts = [];
    let runQty = null;
    let runCount = 0;
    const flush = () => {
      if (runCount > 0) parts.push(`${runCount} x ${runQty.toLocaleString()}`);
      runQty = null;
      runCount = 0;
    };
    for (const b of boxes) {
      const q = Math.round(Number(b.qty) || 0);
      if (q === runQty) runCount += 1;
      else {
        flush();
        runQty = q;
        runCount = 1;
      }
    }
    flush();
    return parts.join(", ") || "—";
  }
  const byQty = new Map();
  for (const b of boxes) {
    const q = Math.round(Number(b.qty) || 0);
    byQty.set(q, (byQty.get(q) || 0) + 1);
  }
  const sortFn = qtyOrder === "asc" ? (a, b) => a[0] - b[0] : (a, b) => b[0] - a[0];
  return [...byQty.entries()]
    .sort(sortFn)
    .map(([qty, count]) => `${count} x ${qty.toLocaleString()}`)
    .join(", ");
};

/** Saved breakdown row — only aggregate count + total; never fake equal per-box qty. */
const formatAggregatedBoxCount = (count, totalQty) => {
  const n = Number(count) || 0;
  const total = Number(totalQty) || 0;
  if (n <= 0 || total <= 0) return null;
  // const perBox = total / n;
  // if (Number.isInteger(perBox)) return `${n} x ${perBox.toLocaleString()}`;
  return `${n} box${n > 1 ? "es" : ""} · ${total.toLocaleString()} qty`;
};

const sortBoxesForFifo = (boxes = []) => {
  return [...boxes].sort((a, b) => {
    // 1. FIFO (Packing Number)
    const pA = Number(a?.packing_number ?? 0);
    const pB = Number(b?.packing_number ?? 0);
    if (pA !== pB) return pA - pB;

    // 2. Full boxes first (`is_loose` from box table)
    const looseA = isForwardingLooseBox(a) ? 1 : 0;
    const looseB = isForwardingLooseBox(b) ? 1 : 0;
    if (looseA !== looseB) return looseA - looseB;

    // 3. UID
    const uidA = Number(a?.box_uid ?? 0);
    const uidB = Number(b?.box_uid ?? 0);
    return uidA - uidB;
  });
};

/** Global prioritization of loose vs full boxes based on preference, maintaining FIFO within groups. */
const reorderBoxesForSelection = (boxes = [], loosePriority = false) => {
  return [...boxes].sort((a, b) => {
    // 1. FIFO (Packing Number)
    const pA = Number(a?.packing_number ?? 0);
    const pB = Number(b?.packing_number ?? 0);
    if (pA !== pB) return pA - pB;

    // 2. Loose boxes first if loosePriority is true
    const looseA = isForwardingLooseBox(a) ? 1 : 0;
    const looseB = isForwardingLooseBox(b) ? 1 : 0;
    if (looseA !== looseB) {
      return loosePriority ? looseB - looseA : looseA - looseB;
    }

    // 3. UID
    const uidA = Number(a?.box_uid ?? 0);
    const uidB = Number(b?.box_uid ?? 0);
    return uidA - uidB;
  });
};

const packingGroupKey = (box) => String(box?.packing_number ?? "").trim() || "N/A";

const orderedPackingKeysFromSorted = (sorted = []) => {
  const keys = [];
  for (const box of sorted) {
    const k = packingGroupKey(box);
    if (!keys.includes(k)) keys.push(k);
  }
  return keys;
};

/** Rotate packing groups: start packing first, then wrap (4→5→1→2…). */
const applyFifoStartPacking = (sorted, startKey) => {
  const list = sorted || [];
  const start = String(startKey || "").trim();
  if (!start || !list.length) return list;
  const keys = orderedPackingKeysFromSorted(list);
  const idx = keys.indexOf(start);
  if (idx <= 0) return list;
  const rotated = [...keys.slice(idx), ...keys.slice(0, idx)];
  const byPacking = new Map();
  for (const box of list) {
    const k = packingGroupKey(box);
    if (!byPacking.has(k)) byPacking.set(k, []);
    byPacking.get(k).push(box);
  }
  return rotated.flatMap((k) => byPacking.get(k) || []);
};

const fifoStartKeyForItem = (item) => {
  const k = String(item?.fifo_start_packing_key || "").trim();
  return k || null;
};

/** Re-open edit: if first saved packing ≠ standard FIFO first, treat it as the rotate start. */
const inferFifoStartFromSavedBreakdowns = (item, pool = []) => {
  const breakdowns = item?.original_breakdowns || [];
  if (!breakdowns.length || !pool?.length) return null;
  const defaultKeys = listPackingKeysInDefaultFifoOrder(pool);
  const firstSaved = String(breakdowns[0]?.packing_number ?? "").trim();
  if (!firstSaved || !defaultKeys.length) return null;
  if (firstSaved === defaultKeys[0]) return null;
  return defaultKeys.includes(firstSaved) ? firstSaved : null;
};

const fifoOrderedBoxesForItem = (item, boxes = item?.available_boxes) => {
  const sorted = reorderBoxesForSelection(boxes || [], Boolean(item?.loose_priority));
  return applyFifoStartPacking(sorted, fifoStartKeyForItem(item));
};

const listPackingKeysInDefaultFifoOrder = (pool = []) =>
  orderedPackingKeysFromSorted(reorderBoxesForSelection(pool, false));

/** Build row state from user target — dispatch_qty = system FIFO total sent. */
const buildDispatchFromTarget = (item, targetQty) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  const scheduleCap = getScheduleMaxAllowedQty(item);
  const ordered = fifoOrderedBoxesForItem(item);
  const target = Number(targetQty) || 0;

  if (target <= 0 || !ordered.length) {
    return {
      dispatch_target: "",
      dispatch_qty: "",
      selected_boxes: [],
      dispatch_std: "",
      use_system_std: false,
      boxes_edited: true,
    };
  }

  const fifoTarget = balanceCap > 0 && target > scheduleCap ? scheduleCap : target;
  const selected = selectBoxesByQty(ordered, fifoTarget);
  const stdQty = sumQty(selected);

  return {
    dispatch_target: String(fifoTarget),
    dispatch_qty: stdQty > 0 ? String(stdQty) : "",
    selected_boxes: selected,
    dispatch_std: stdQty > 0 ? String(stdQty) : "",
    use_system_std: balanceCap > 0 && fifoTarget === balanceCap && stdQty > balanceCap,
    boxes_edited: true,
  };
};

/** Edit hydrate: cap saved qty preview when balance is already known. */
const fifoPreviewTargetForRow = (row) => {
  const balanceCap = Number(row?.source_dispatch_qty ?? 0);
  const savedQty = Number(row.dispatch_qty) || Number(row.dispatch_target) || 0;
  if (savedQty <= 0) return 0;
  if (balanceCap > 0) return Math.min(savedQty, getScheduleMaxAllowedQty(row));
  return savedQty;
};

/**
 * After schedule balance loads, trim stale box selection from the edit load race
 * (stock preview ran before source_dispatch_qty was set).
 */
const reconcileRowSelectionToBalance = (row, balanceCap) => {
  if (!(balanceCap > 0)) return row;
  const withBal = { ...row, source_dispatch_qty: balanceCap };
  if (withBal.boxes_edited) return withBal;
  // Edit/approve: keep saved packing lines — do not re-FIFO from live stock.
  if (withBal.original_breakdowns?.length > 0) return withBal;

  const pool = withBal.available_boxes || [];
  if (!pool.length) return withBal;

  const ordered = fifoOrderedBoxesForItem(withBal, pool);
  const maxBoxes = maxFifoBoxesForItem(withBal, ordered);
  const currentCount =
    withBal.selected_boxes?.length > 0
      ? getFifoSelectionCount(withBal, ordered)
      : (withBal.original_breakdowns || []).reduce(
          (acc, bd) => acc + (Number(bd.box) || 0) + (Number(bd.loose_box) || 0),
          0
        );
  const savedQty = Number(withBal.dispatch_qty) || 0;
  // Do not treat normal FIFO full-box overshoot as needing trim when % = 0.
  const needsTrim =
    currentCount > maxBoxes ||
    (getItemShortagePct(withBal) > 0 && savedQty > getScheduleMaxAllowedQty(withBal) + 0.0001);
  if (!needsTrim) return withBal;

  const target = getItemFifoTarget(withBal);
  return {
    ...withBal,
    ...buildDispatchFromTarget(withBal, target > 0 ? target : balanceCap),
    original_breakdowns: [],
  };
};

/** Apply dispatch qty input → FIFO boxes (never breaks boxes; caps typed qty at schedule max-allowed). */
const resolveDispatchQtySelection = (item, rawVal, { emptyMeansSystem = false } = {}) => {
  const balanceCap = Number(item?.source_dispatch_qty ?? 0);
  const scheduleCap = getScheduleMaxAllowedQty(item);
  const ordered = fifoOrderedBoxesForItem(item);

  if (rawVal === "" || rawVal == null) {
    if (emptyMeansSystem && balanceCap > 0 && ordered.length) {
      return buildDispatchFromTarget(item, balanceCap);
    }
    return {
      dispatch_target: "",
      dispatch_qty: "",
      selected_boxes: [],
      dispatch_std: "",
      use_system_std: false,
      boxes_edited: true,
    };
  }

  const n = Number(rawVal);
  if (!Number.isFinite(n) || n < 0) return null;

  if (balanceCap > 0 && n > scheduleCap) {
    return buildDispatchFromTarget(item, scheduleCap);
  }
  return buildDispatchFromTarget(item, n);
};

export default function ForwardingModal({
  open,
  onClose,
  onSuccess,
  editData,
  mode = "add",
  dispatchPrefill = null,
  customerSchedulePicker = false,
}) {
  const [saving, setSaving]           = useState(false);
  const [activeSubmit, setActiveSubmit] = useState(null);
  const [formReady, setFormReady]     = useState(false);
  const [form, setForm]               = useState(INITIAL_FORM);
  const [errors, setErrors]           = useState({});
  const sopAckRef = useRef(null);
  const formRef = useRef(null);
  const formItemsRef = useRef(form.items);
  const prevCategoryRef = useRef("");
  const [transporterOpts, setTransporterOpts] = useState([]);
  const [transporterOpen, setTransporterOpen] = useState(false);
  const [vehicleOpts, setVehicleOpts] = useState([]);
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [vehicleHighlight, setVehicleHighlight] = useState(-1);
  const [categoryOpts, setCategoryOpts] = useState([]);
  const [categoryLoading, setCategoryLoading] = useState(false);

  const canAccess = useCanAccess();
  const currentUser = useSelector(selectUser);
  const authRole = useSelector(selectRole);
  const canFifoStartPacking =
    String(authRole || "").toLowerCase() === "super_admin" || isImsSuperAdmin(currentUser);
  const canAuthorize = canAccess("forwarding_note_master", "authorize").allowed;
  
  const isEdit = mode === "edit";
  const isApprove = mode === "approve";
  const isFromSchedule = mode === "add" && Boolean(dispatchPrefill);
  /** Edit/approve of a schedule-linked FN (item or header schno) — detected after hydrate. */
  const [loadedAsScheduleNote, setLoadedAsScheduleNote] = useState(false);
  /** Use customer schedule item catalog (not free in-hand catalog). */
  const scheduleCatalogActive = Boolean(
    customerSchedulePicker || isFromSchedule || ((isEdit || isApprove) && loadedAsScheduleNote)
  );

  useEffect(() => {
    if (!open) setLoadedAsScheduleNote(false);
  }, [open]);

  const scheduleSchnos = useMemo(() => {
    const fromItems = (form.items || [])
      .map((i) => String(i.schno ?? "").trim())
      .filter(Boolean);
    if (fromItems.length) return [...new Set(fromItems)];
    const header = String(form.schno ?? "").trim();
    return header ? [header] : [];
  }, [form.items, form.schno]);
  const scheduleLabel =
    scheduleSchnos.length > 1
      ? `${scheduleSchnos.length} schedules`
      : scheduleSchnos[0] || form.schno || "—";
  const sopPermissionType = isApprove ? "authorize" : isEdit ? "edit" : "add";

  const showApproval = canAuthorize && (mode === "add" || mode === "approve");

  const [transporterHighlight, setTransporterHighlight] = useState(-1);
  /** Row index whose dispatch input is being typed (show target until blur). */
  const [editingDispatchIdx, setEditingDispatchIdx] = useState(null);
  /** In-hand stock items — loaded once per modal open; dropdown search is client-only. */
  const [inHandItemCatalog, setInHandItemCatalog] = useState(null);

  useEffect(() => {
    formItemsRef.current = form.items;
  }, [form.items]);

  const editingFuid = useMemo(() => {
    const fuid = parseInt(String(editData?.fuid ?? "").trim(), 10);
    return Number.isFinite(fuid) && fuid > 0 ? fuid : null;
  }, [editData?.fuid]);

  useEffect(() => {
    if (!open || !formReady) {
      setInHandItemCatalog(null);
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        if (scheduleCatalogActive) {
          if (!form.acc_code) {
            if (!cancelled) setInHandItemCatalog([]);
            return;
          }
          const res = await schedulePlanningService.customerMonthSchedules({
            acc_code: Number(form.acc_code),
            permission_module: "forwarding_note_master",
            permission_action: "view",
            ...(editingFuid ? { exclude_fuid: editingFuid } : {}),
          });
          if (cancelled) return;
          const rows = Array.isArray(res?.records)
            ? res.records
            : Array.isArray(res?.data)
              ? res.data
              : [];
          setInHandItemCatalog(
            rows
              .map(scheduleLineToCatalogItem)
              .filter((r) => r.itemdcode && Number(r.balance_qty ?? 0) > 0 && !r.balance_zero)
          );
          return;
        }

        const res = await forwardingNoteService.getAvailableItems({
          exclude_fuid: editingFuid ?? undefined,
        });
        if (!cancelled) {
          const rows = Array.isArray(res?.data) ? res.data : [];
          setInHandItemCatalog(rows.map((item) => ({ ...item, id: item.id ?? item.itemdcode })));
        }
      } catch {
        if (!cancelled) setInHandItemCatalog([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, formReady, editingFuid, scheduleCatalogActive, form.acc_code, isEdit, isApprove]);

  // Edit / existing rows: fill Balance once from schedule catalog when still empty.
  // Never overwrite schno / balance after set — qty edits must not change them.
  useEffect(() => {
    if (!scheduleCatalogActive || !Array.isArray(inHandItemCatalog) || !inHandItemCatalog.length) return;
    if (!form.items?.some((row) => row?.item_dcode)) return;

    setForm((prev) => {
      let changed = false;
      const nextItems = prev.items.map((row) => {
        if (!row?.item_dcode) return row;
        const rowSchno = String(row.schno || "").trim();
        // Never stamp a schedule schno onto a direct (no-schno) row.
        if (!rowSchno) return row;
        // Balance already locked at item select / prior catalog fill — keep original.
        if (Number(row.source_dispatch_qty) > 0) return row;

        const key = scheduleCatalogSelectionKey(row);
        const match =
          inHandItemCatalog.find((c) => String(c.id) === key) ||
          inHandItemCatalog.find(
            (c) =>
              String(c.itemdcode) === String(row.item_dcode) &&
              String(c.schno ?? "") === rowSchno
          );
        if (!match) return row;
        const catalogBal = Math.max(0, Number(match.balance_qty ?? match.source_dispatch_qty ?? 0));
        if (!(catalogBal > 0)) return row;
        changed = true;
        return reconcileRowSelectionToBalance({...row, schedule_qty: Number(match.schedule_qty ?? match.totalqty ?? match.total_qty ?? 0), shortage_qty_percentage: Math.max(0, Math.min(100, Number(match.shortage_qty_percentage) || 0))}, catalogBal);
      });
      if (!changed) return prev;
      formItemsRef.current = nextItems;
      return { ...prev, items: nextItems };
    });
  }, [scheduleCatalogActive, inHandItemCatalog, form.items.length]);

  const getItemById = useCallback(
    (id) => {
      const rawId = String(id ?? "").trim();
      if (!rawId) return Promise.resolve({ data: null });

      if (Array.isArray(inHandItemCatalog)) {
        // Schedule catalog: never resolve by item_dcode alone (same item can exist on multiple Sch Nos).
        const match =
          inHandItemCatalog.find((item) => String(item.id) === rawId) ||
          (rawId.includes("::")
            ? inHandItemCatalog.find((item) => {
                const [schno, dcode] = rawId.split("::");
                return String(item.schno ?? "") === String(schno) && String(item.itemdcode) === String(dcode);
              })
            : scheduleCatalogActive
              ? null
              : inHandItemCatalog.find(
                  (item) => String(item.itemdcode) === rawId || String(item.item_dcode) === rawId
                ));
        if (match) return Promise.resolve({ data: match });
      }

      if (scheduleCatalogActive) {
        const fromForm = (formItemsRef.current || []).find((row) => {
          if (!row?.item_dcode) return false;
          const key = scheduleCatalogSelectionKey(row);
          if (key && key === rawId) return true;
          if (rawId.includes("::")) {
            const [schno, dcode] = rawId.split("::");
            return String(row.schno ?? "") === String(schno) && String(row.item_dcode) === String(dcode);
          }
          return false;
        });
        if (fromForm?.item_dcode) {
          const schno =
            fromForm.schno != null && String(fromForm.schno).trim() !== ""
              ? String(fromForm.schno).trim()
              : "";
          const bal = Math.max(0, Number(fromForm.source_dispatch_qty ?? 0));
          const fg = Number(fromForm.fg_qty ?? 0);
          return Promise.resolve({
            data: {
              id: schno ? `${schno}::${fromForm.item_dcode}` : String(fromForm.item_dcode),
              itemdcode: String(fromForm.item_dcode),
              item_dcode: String(fromForm.item_dcode),
              item_code: fromForm.item_code || String(fromForm.item_dcode),
              itemdesc: fromForm.itemdesc || "",
              schno,
              balance_qty: bal,
              source_dispatch_qty: bal,
              shortage_qty_percentage: Math.max(0, Math.min(100, Number(fromForm.shortage_qty_percentage) || 0)),
              fg_stock_qty: fg,
              fg_zero: !(fg > 0),
              schedule_hint: [
                schno ? `Sch ${schno}` : null,
                `Bal ${bal.toLocaleString()}`,
                `FG ${fg.toLocaleString()}`,
              ]
                .filter(Boolean)
                .join(" · "),
            },
          });
        }
        return Promise.resolve({ data: null });
      }

      return masterService.getItemViewById(id, {
        permission_module: "forwarding_note_master",
        permission_action: "view",
      });
    },
    [inHandItemCatalog, scheduleCatalogActive]
  );

  const itemDcodeUsedOnOtherRows = useCallback((dcode, currentIdx) => {
    const code = String(dcode ?? "").trim();
    if (!code) return false;
    return (formItemsRef.current || []).some((row, rowIdx) => {
      if (rowIdx === currentIdx) return false;
      return String(row?.item_dcode ?? "").trim() === code;
    });
  }, []);

  const scheduleOptionClassNameForRow = useCallback(
    (currentIdx) => (item) => {
      const dcode = String(item?.itemdcode ?? item?.item_dcode ?? "").trim();
      // Same item already on another row (different Sch) — show, different color.
      if (itemDcodeUsedOnOtherRows(dcode, currentIdx)) {
        return "bg-violet-50 text-violet-800 border-l-2 border-l-violet-500 opacity-80";
      }
      if (!scheduleCatalogActive) return "";
      if (item?.fg_zero) {
        return "bg-rose-50 text-rose-700 border-l-2 border-l-rose-400";
      }
      if (item?.balance_zero) {
        return "bg-slate-100/90 text-slate-500";
      }
      return "";
    },
    [scheduleCatalogActive, itemDcodeUsedOnOtherRows]
  );

  const scheduleOptionDisabledForRow = useCallback(
    (currentIdx) => (item) => {
      const dcode = String(item?.itemdcode ?? item?.item_dcode ?? "").trim();
      // Duplicate item_dcode (other Sch) — visible but not selectable.
      if (itemDcodeUsedOnOtherRows(dcode, currentIdx)) return true;

      if (!scheduleCatalogActive) return false;
      if (!item?.fg_zero && !item?.balance_zero) return false;
      const id = String(item.id ?? "");
      const alreadyOnNote = (formItemsRef.current || []).some((row) => {
        if (!row?.item_dcode) return false;
        return scheduleCatalogSelectionKey(row) === id;
      });
      return !alreadyOnNote;
    },
    [scheduleCatalogActive, itemDcodeUsedOnOtherRows]
  );

  const buildInHandItemFetchService = useCallback((catalog, currentIdx) => {
    return async ({ search = "", page = 1, limit = 50 } = {}) => {
      if (!Array.isArray(catalog)) return { data: [] };

      // Exact lines already on other rows → hide (previous flow).
      // Same item_dcode on another Sch No → keep visible (colored + disabled below).
      const selectedExactKeys = new Set();
      (formItemsRef.current || []).forEach((row, rowIdx) => {
        if (rowIdx === currentIdx) return;
        if (!row?.item_dcode) return;
        if (scheduleCatalogActive) {
          selectedExactKeys.add(scheduleCatalogSelectionKey(row));
        } else {
          selectedExactKeys.add(String(row.item_dcode).trim());
        }
      });

      let list = catalog.filter((item) => {
        const id = scheduleCatalogActive
          ? String(item.id ?? "")
          : String(item.itemdcode ?? item.item_dcode ?? item.id ?? "").trim();
        if (!id) return false;
        const code = String(item.item_code ?? "").trim();
        if (!code) return false;
        return !selectedExactKeys.has(id);
      });

      const q = String(search || "").trim();
      if (q) {
        list = applyClientSearch(list, q, {
          getParts: (item) =>
            [item.item_code, item.itemdesc, item.item_desc, item.schno, item.schedule_hint].filter(Boolean),
          skipSort: true,
        });
      }

      list = sortSelectRowsAsc(list, "item_code", ["itemdesc", "schno"]);
      const isDisabled = scheduleOptionDisabledForRow(currentIdx);
      list = [...list.filter((item) => !isDisabled(item)), ...list.filter((item) => isDisabled(item))];

      const start = (Math.max(1, Number(page) || 1) - 1) * (Number(limit) || 50);
      return { data: list.slice(start, start + (Number(limit) || 50)), total: list.length };
    };
  }, [scheduleCatalogActive, scheduleOptionDisabledForRow]);

  const itemRowFetchServices = useMemo(() => {
    if (!Array.isArray(inHandItemCatalog)) {
      return form.items.map(() => async () => ({ data: [] }));
    }
    return form.items.map((_, idx) => buildInHandItemFetchService(inHandItemCatalog, idx));
  }, [form.items.length, inHandItemCatalog, buildInHandItemFetchService]);

  const itemRowOptionClassNames = useMemo(
    () => form.items.map((_, idx) => scheduleOptionClassNameForRow(idx)),
    // Rebind when items change so used-dcode colors stay fresh after select.
    [form.items, scheduleOptionClassNameForRow]
  );

  const itemRowOptionDisabled = useMemo(
    () => form.items.map((_, idx) => scheduleOptionDisabledForRow(idx)),
    [form.items, scheduleOptionDisabledForRow]
  );

  const fetchItemStockBundle = useCallback(async (itemDcode, packingCategoryId, excludeFuid) => {
    const body = {
      item_dcode: itemDcode,
      packing_category_id: Number(packingCategoryId),
    };
    if (excludeFuid) body.exclude_fuid = excludeFuid;
    const [stockRes, erpRes] = await Promise.all([
      forwardingNoteService.getAvailableBoxes(body),
      forwardingNoteService.getErpStock(body),
    ]);
    const erp_qty = erpRes?.success !== false ? Number(erpRes?.total) || 0 : 0;
    const erp_by_packing =
      erpRes?.by_packing && typeof erpRes.by_packing === "object" ? erpRes.by_packing : {};
    const fifoBoxes = stockRes?.success
      ? sortBoxesForFifo(enrichForwardingBoxesWithPackingStd(stockRes.data || []))
      : [];
    return { fifoBoxes, erp_qty, erp_by_packing, ok: Boolean(stockRes?.success) };
  }, []);

    // ── Bootstrap (open form fast; stock fills in background with exclusive FIFO) ─
    const hydrateFromDispatchPlan = useCallback(async (prefill) => {
      const rows = Array.isArray(prefill)
        ? prefill
        : Array.isArray(prefill?.rows)
          ? prefill.rows
          : prefill
            ? [prefill]
            : [];
      if (!rows.length) {
        throw new Error("No schedule items to load.");
      }

      const headerRow = prefill?.anchorRow ?? rows[0];
      const accCode = headerRow?.acc_code;

      let categoryOptions = [];
      let packingCategoryId = "";
      const prefillCategory =
        prefill?.packing_category_id != null && String(prefill.packing_category_id).trim() !== ""
          ? String(prefill.packing_category_id).trim()
          : "";

      // Prefer category already chosen in schedule picker — skip waiting on API when possible.
      if (prefillCategory) {
        packingCategoryId = prefillCategory;
        if (accCode) {
          forwardingNoteService
            .getCustomerCategory({ acc_code: Number(accCode) })
            .then((catRes) => {
              const options = Array.isArray(catRes?.data?.options) ? catRes.data.options : [];
              setCategoryOpts(options);
            })
            .catch(() => {});
        }
      } else if (accCode) {
        try {
          const catRes = await forwardingNoteService.getCustomerCategory({ acc_code: Number(accCode) });
          categoryOptions = Array.isArray(catRes?.data?.options) ? catRes.data.options : [];
          const defaultId = catRes?.data?.packing_category_id;
          packingCategoryId =
            defaultId != null && defaultId !== ""
              ? String(defaultId)
              : categoryOptions[0]?.id != null
                ? String(categoryOptions[0].id)
                : "";
        } catch {
          categoryOptions = [];
        }
        setCategoryOpts(categoryOptions);
      }

      const itemRows = rows.map((row) => skeletonItemFromDispatchRow(row));
      const uniqueSchnos = [
        ...new Set(itemRows.map((i) => String(i.schno ?? "").trim()).filter(Boolean)),
      ];
      const headerSchno =
        uniqueSchnos[0] ||
        (headerRow?.schno != null && headerRow?.schno !== "" ? String(headerRow.schno).trim() : "");

      prevCategoryRef.current = packingCategoryId || "";

      return {
        form: {
          ...INITIAL_FORM,
          acc_code: accCode != null && accCode !== "" ? String(accCode) : "",
          packing_category_id: packingCategoryId,
          schno: headerSchno,
          items: itemRows,
        },
        packingCategoryId,
        enrich: true,
      };
    }, []);

    const fillScheduleItemStock = useCallback(
      async (items, packingCategoryId, cancelledRef) => {
        if (!packingCategoryId || !items?.length) return;

        // One stock fetch per item_dcode (not per row) — then exclusive FIFO allocate in row order.
        const uniqueDcodes = [
          ...new Set(items.map((i) => String(i.item_dcode ?? "").trim()).filter(Boolean)),
        ];
        const stockByDcode = new Map();
        await mapWithConcurrency(uniqueDcodes, 3, async (dcode) => {
          if (cancelledRef?.current) return;
          try {
            const bundle = await fetchItemStockBundle(dcode, packingCategoryId);
            stockByDcode.set(dcode, bundle);
          } catch {
            stockByDcode.set(dcode, { fifoBoxes: [], erp_qty: 0, erp_by_packing: {}, ok: false });
          }
        });
        if (cancelledRef?.current) return;

        const claimedByDcode = new Map(); // dcode → Set of box keys already allocated
        const enriched = items.map((itemRow) => {
          const dcode = String(itemRow.item_dcode ?? "").trim();
          // FIFO target = user target or original balance — never mutate balance/schno here.
          const dispatchQty = getItemFifoTarget(itemRow);
          const bundle = stockByDcode.get(dcode);
          if (!dcode || !bundle) {
            return { ...itemRow, fetching: false, boxes_edited: true };
          }
          if (!claimedByDcode.has(dcode)) claimedByDcode.set(dcode, new Set());
          const claimed = claimedByDcode.get(dcode);
          const remaining = (bundle.fifoBoxes || []).filter((box) => {
            const key = forwardingBoxKey(box);
            return !key || !claimed.has(key);
          });
          const built = buildDispatchFromTarget(
            { ...itemRow, available_boxes: remaining, loose_priority: false },
            dispatchQty
          );
          for (const box of built.selected_boxes || []) {
            const key = forwardingBoxKey(box);
            if (key) claimed.add(key);
          }
          return {
            ...itemRow,
            available_boxes: bundle.fifoBoxes || [],
            loose_priority: false,
            fg_qty: sumQty(bundle.fifoBoxes || []),
            erp_qty: bundle.erp_qty,
            erp_by_packing: bundle.erp_by_packing,
            fetching: false,
            ...built,
          };
        });

        if (cancelledRef?.current) return;

        setForm((prev) => {
          if (!prev.items?.length) return prev;
          // Replace by index when lengths match (schedule hydrate); preserve user edits mid-load.
          if (prev.items.length !== enriched.length) {
            return { ...prev, items: enriched };
          }
          const nextItems = prev.items.map((cur, idx) => {
            const fresh = enriched[idx];
            if (!fresh) return { ...cur, fetching: false };
            if (cur.boxes_edited && !cur.fetching && (cur.selected_boxes?.length || 0) > 0) {
              // User already changed this row — keep selection, attach stock pool if missing.
              if ((cur.available_boxes?.length || 0) > 0) return { ...cur, fetching: false };
              return {
                ...cur,
                available_boxes: fresh.available_boxes,
                fg_qty: fresh.fg_qty,
                erp_qty: fresh.erp_qty,
                erp_by_packing: fresh.erp_by_packing,
                fetching: false,
              };
            }
            return fresh;
          });
          return { ...prev, items: nextItems };
        });

        if (!enriched.some((item) => (item?.available_boxes?.length || 0) > 0)) {
          toast.info("No in-hand stock for these items in the selected category.");
        }
      },
      [fetchItemStockBundle]
    );

  useEffect(() => {
    if (!open) {
      setFormReady(false);
      setForm(INITIAL_FORM);
      setTransporterOpts([]);
      prevCategoryRef.current = "";
      return undefined;
    }

    let cancelled = false;
    const cancelledRef = { current: false };
    setFormReady(false);
    setErrors({});

    const hydrate = async () => {
      const fuid = parseInt(String(editData?.fuid ?? "").trim(), 10);
      const needsFetch = Boolean(fuid > 0 && (isEdit || isApprove));

      if (!needsFetch && isFromSchedule && dispatchPrefill) {
        try {
          const hydrated = await hydrateFromDispatchPlan(dispatchPrefill);
          if (cancelled) return;
          setForm(hydrated.form);
          setFormReady(true);
          // Stock/FIFO fills in background so the drawer opens immediately.
          if (hydrated.enrich && hydrated.packingCategoryId) {
            void fillScheduleItemStock(
              hydrated.form.items,
              hydrated.packingCategoryId,
              cancelledRef
            );
          }
        } catch (err) {
          if (!cancelled) {
            toast.error(err?.message || "Failed to load schedule item for forwarding note.");
            setForm({ ...INITIAL_FORM, items: [{ ...INITIAL_ITEM_ROW }] });
            setFormReady(true);
          }
        }
        return;
      }

      if (!needsFetch) {
        if (!cancelled) {
          setForm({ ...INITIAL_FORM, items: [{ ...INITIAL_ITEM_ROW }] });
          setFormReady(true);
        }
        return;
      }

      try {
        const res = await forwardingNoteService.getById(fuid);
        if (cancelled) return;
        if (!res.success || !res.data) {
          throw new Error(res?.message || "Failed to load forwarding note details.");
        }
        const fullData = res.data;

        let defaultCategoryId = null;
        let categoryOptions = [];
        if (fullData.acc_code) {
          try {
            const catRes = await forwardingNoteService.getCustomerCategory({ acc_code: Number(fullData.acc_code) });
            categoryOptions = Array.isArray(catRes?.data?.options) ? catRes.data.options : [];
            defaultCategoryId = catRes?.data?.packing_category_id ?? null;
            if (!cancelled) setCategoryOpts(categoryOptions);
          } catch {
            if (!cancelled) setCategoryOpts([]);
          }
        }

        const resolvedCategoryId =
          fullData.packing_category_id != null && fullData.packing_category_id !== ""
            ? fullData.packing_category_id
            : defaultCategoryId;

        const masterSchno =
          fullData.schno != null && String(fullData.schno).trim() !== ""
            ? String(fullData.schno).trim()
            : "";

        // Open edit immediately with saved breakdowns — stock pool loads in background (FIFO-safe).
        const quickItems = (fullData.items || []).map((i) => {
          const itemSchno =
            i.schno != null && String(i.schno).trim() !== ""
              ? String(i.schno).trim()
              : masterSchno;
          const itemDcode = i.item_dcode != null && String(i.item_dcode).trim() !== ""
            ? String(i.item_dcode).trim()
            : "";
          return {
            item_dcode: itemDcode,
            item_code: i.item_code,
            itemdesc: i.itemdesc,
            schno: itemSchno,
            available_boxes: [],
            selected_boxes: [],
            loose_priority:
              Array.isArray(i.breakdowns) &&
              i.breakdowns.some(
                (bd) => Number(bd?.loose_box || 0) > 0 || Number(bd?.loose_box_qty || 0) > 0
              ),
            fg_qty: Number(i.total_qty) || 0,
            erp_qty: 0,
            erp_by_packing: {},
            dispatch_target: i.total_qty || "",
            dispatch_qty: i.total_qty || "",
            dispatch_std: i.total_qty || "",
            source_dispatch_qty: 0,
            shortage_qty_percentage: 0,
            use_system_std: false,
            fetching: Boolean(i.item_dcode && resolvedCategoryId),
            boxes_edited: false,
            original_breakdowns: i.breakdowns || [],
            fifo_start_packing_key: null,
          };
        });

        const categoryKey =
          resolvedCategoryId != null && resolvedCategoryId !== ""
            ? String(resolvedCategoryId)
            : "";
        prevCategoryRef.current = categoryKey;

        if (cancelled) return;
        const isScheduleLinked = Boolean(
          masterSchno || quickItems.some((row) => String(row.schno || "").trim())
        );
        setLoadedAsScheduleNote(isScheduleLinked);
        setForm({
          acc_code: fullData.acc_code || "",
          packing_category_id: categoryKey,
          po_number: fullData.po_number || "",
          schno: masterSchno,
          transporter_sel_id: "",
          transporter_name: fullData.transporter_name || "",
          transporter_id: fullData.transporter_id || "",
          vehicle_number: fullData.vehicle_number || "",
          cartage: fullData.cartage ?? "",
          customer_qty: fullData.customer_qty ?? "",
          remarks: fullData.remarks || "",
          approved: isApprove ? (fullData?.approved ?? false) : false,
          items: quickItems,
        });
        setFormReady(true);

        // Background: attach FIFO stock pool without wiping saved breakdowns.
        if (resolvedCategoryId && quickItems.length) {
          const uniqueDcodes = [
            ...new Set(quickItems.map((i) => String(i.item_dcode ?? "").trim()).filter(Boolean)),
          ];
          const stockByDcode = new Map();
          await mapWithConcurrency(uniqueDcodes, 3, async (dcode) => {
            if (cancelledRef.current) return;
            try {
              const bundle = await fetchItemStockBundle(dcode, resolvedCategoryId, fuid);
              stockByDcode.set(dcode, bundle);
            } catch {
              stockByDcode.set(dcode, { fifoBoxes: [], erp_qty: 0, erp_by_packing: {}, ok: false });
            }
          });
          if (cancelledRef.current) return;

          setForm((prev) => ({
            ...prev,
            items: prev.items.map((cur) => {
              const dcode = String(cur.item_dcode ?? "").trim();
              const bundle = stockByDcode.get(dcode);
              if (!bundle) return { ...cur, fetching: false };
              const fifoBoxes = bundle.fifoBoxes || [];
              // Keep saved breakdown path (boxes_edited false). Only attach pool for +/- later.
              const hasSavedBreakdowns =
                !cur.boxes_edited && (cur.original_breakdowns?.length || 0) > 0;
              const previewTarget = fifoPreviewTargetForRow(cur);
              const previewSelected =
                !hasSavedBreakdowns && previewTarget > 0
                  ? selectBoxesByQty(fifoOrderedBoxesForItem(cur, fifoBoxes), previewTarget)
                  : cur.selected_boxes;
              const inferredFifoStart = hasSavedBreakdowns
                ? inferFifoStartFromSavedBreakdowns(cur, fifoBoxes)
                : cur.fifo_start_packing_key;
              return {
                ...cur,
                available_boxes: fifoBoxes,
                selected_boxes: cur.boxes_edited || hasSavedBreakdowns ? cur.selected_boxes : previewSelected,
                fg_qty: sumQty(fifoBoxes),
                erp_qty: bundle.erp_qty,
                erp_by_packing: bundle.erp_by_packing,
                fetching: false,
                fifo_start_packing_key: inferredFifoStart,
                // Never flip boxes_edited here — edit save must keep original_breakdowns until user edits.
                boxes_edited: cur.boxes_edited,
                original_breakdowns: cur.original_breakdowns,
              };
            }),
          }));
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(err?.message || "Failed to load forwarding note details.");
          setForm({ ...INITIAL_FORM, items: [{ ...INITIAL_ITEM_ROW }] });
          setFormReady(true);
        }
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
      cancelledRef.current = true;
    };
  }, [open, editData?.fuid, isEdit, isApprove, isFromSchedule, dispatchPrefill, hydrateFromDispatchPlan, fillScheduleItemStock, fetchItemStockBundle]);

  // ── Form helpers ───────────────────────────────────────────────────────────
  const handleInputChange = (k, value) => {
    setForm((prev) => ({ ...prev, [k]: value }));
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: "" }));
  };

  const buildStockRequestBody = useCallback(
    (itemDcode, categoryId) => {
      const body = {
        item_dcode: itemDcode,
        exclude_fuid: editingFuid ?? undefined,
      };
      const catId = categoryId != null && String(categoryId).trim() !== "" ? Number(categoryId) : null;
      if (Number.isFinite(catId) && catId > 0) body.packing_category_id = catId;
      return body;
    },
    [editingFuid]
  );

  const loadCustomerCategory = useCallback(async (accCode) => {
    if (!accCode) {
      setCategoryOpts([]);
      setCategoryLoading(false);
      return;
    }
    setCategoryLoading(true);
    try {
      const res = await forwardingNoteService.getCustomerCategory({ acc_code: Number(accCode) });
      const options = Array.isArray(res?.data?.options) ? res.data.options : [];
      setCategoryOpts(options);
      const defaultId = res?.data?.packing_category_id;
      setForm((prev) => ({
        ...prev,
        packing_category_id:
          defaultId != null && defaultId !== ""
            ? String(defaultId)
            : options[0]?.id != null
              ? String(options[0].id)
              : "",
      }));
    } catch {
      setCategoryOpts([]);
    } finally {
      setCategoryLoading(false);
    }
  }, []);

  const handleAccCodeChange = (id) => {
    setForm((prev) => ({
      ...prev,
      acc_code: id ?? "",
      packing_category_id: "",
      transporter_sel_id: "",
      transporter_name: "",
      transporter_id: "",
      ...(scheduleCatalogActive && mode === "add"
        ? { items: [{ ...INITIAL_ITEM_ROW }] }
        : {}),
    }));
    if (id) void loadCustomerCategory(id);
    else setCategoryOpts([]);
    if (errors.acc_code) setErrors((prev) => ({ ...prev, acc_code: "" }));
  };

  const loadTransporterSuggestions = useCallback(async (accCode, search = "") => {
    if (!accCode) { setTransporterOpts([]); return; }
    try {
      const res = await forwardingNoteService.getTransporters({
        acc_code: Number(accCode),
        search,
      });
      const list = Array.isArray(res?.data) ? res.data : [];
      setTransporterOpts(withSortedViewsData(list, "transporter_name"));
    } catch {
      setTransporterOpts([]);
    }
  }, []);

  const loadVehicleSuggestions = useCallback(async (accCode, search = "") => {
    if (!accCode) { setVehicleOpts([]); return; }
    try {
      const res = await forwardingNoteService.getVehicles({
        acc_code: Number(accCode),
        search,
      });
      const list = Array.isArray(res?.data) ? res.data : [];
      setVehicleOpts(withSortedViewsData(list, "vehicle_number"));
    } catch {
      setVehicleOpts([]);
    }
  }, []);

  useEffect(() => {
    if (!open || !formReady) return;
    if (!form.acc_code) {
      setTransporterOpts([]);
      setVehicleOpts([]);
      return;
    }
    loadTransporterSuggestions(form.acc_code, "");
    loadVehicleSuggestions(form.acc_code, "");
  }, [open, formReady, form.acc_code, loadTransporterSuggestions, loadVehicleSuggestions]);

  const handleTransporterPick = (opt) => {
    setForm((prev) => ({
      ...prev,
      transporter_name: opt?.transporter_name ?? prev.transporter_name,
      transporter_id: opt?.transporter_id ?? prev.transporter_id,
    }));
  };

  const handleVehiclePick = (opt) => {
    setForm((prev) => ({
      ...prev,
      vehicle_number: opt?.vehicle_number ?? prev.vehicle_number,
    }));
  };

  // ── Item Row Helpers ───────────────────────────────────────────────────────
  const updateItemRow = (idx, updates) => {
    setForm((prev) => {
      const nextItems = prev.items.map((item, i) => (i === idx ? { ...item, ...updates } : item));
      formItemsRef.current = nextItems;
      return { ...prev, items: nextItems };
    });
  };

  const focusLoose = (i) => setTimeout(() => formRef.current?.querySelector(`[data-fn-loose="${i}"]`)?.focus(), 0);
  const addRow = () => {
    const i = form.items.length;
    setForm((p) => ({ ...p, items: [...p.items, { ...INITIAL_ITEM_ROW }] }));
    focusLoose(i);
  };

  const removeRow = (idx) => {
    if (form.items.length === 1) {
      updateItemRow(0, INITIAL_ITEM_ROW);
      return;
    }
    setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }));
  };

  const fetchItemStock = useCallback(
    async (idx, itemDcode, categoryId, { resetSelection = true } = {}) => {
      const catId = categoryId != null && String(categoryId).trim() !== "" ? String(categoryId) : "";
      if (!catId) {
        updateItemRow(idx, {
          available_boxes: [],
          selected_boxes: [],
          loose_priority: false,
          fifo_start_packing_key: null,
          fg_qty: 0,
          erp_qty: 0,
          erp_by_packing: {},
          dispatch_qty: "",
          fetching: false,
          boxes_edited: true,
          original_breakdowns: [],
        });
        return;
      }

      updateItemRow(idx, { fetching: true });
      try {
        const body = buildStockRequestBody(itemDcode, categoryId);
        const [res, erpRes] = await Promise.all([
          forwardingNoteService.getAvailableBoxes(body),
          forwardingNoteService.getErpStock(body),
        ]);

        const erp_qty = erpRes?.success !== false ? Number(erpRes?.total) || 0 : 0;
        const erp_by_packing =
          erpRes?.by_packing && typeof erpRes.by_packing === "object" ? erpRes.by_packing : {};

        if (res.success) {
          const fifoBoxes = sortBoxesForFifo(enrichForwardingBoxesWithPackingStd(res.data || []));
          const fg_qty = sumQty(fifoBoxes);
          const updates = {
            available_boxes: fifoBoxes,
            fg_qty,
            erp_qty,
            erp_by_packing,
            fetching: false,
          };
          if (resetSelection) {
            // Apply stock, then exclusive FIFO when multiple schedule lines share this item.
            setForm((prev) => {
              let nextItems = prev.items.map((item, i) =>
                i === idx ? { ...item, ...updates } : item
              );
              const dcode = String(itemDcode ?? "").trim();
              const siblingCount = nextItems.filter(
                (r) => String(r?.item_dcode ?? "").trim() === dcode
              ).length;

              if (siblingCount >= 2) {
                nextItems = reallocateExclusiveFifoForDcode(nextItems, itemDcode);
              } else {
                const sourceQty = Number(nextItems[idx]?.source_dispatch_qty ?? 0);
                if (sourceQty > 0) {
                  const built = buildDispatchFromTarget(nextItems[idx], sourceQty);
                  nextItems = nextItems.map((item, i) =>
                    i === idx
                      ? {
                          ...item,
                          loose_priority: false,
                          original_breakdowns: [],
                          ...built,
                        }
                      : item
                  );
                } else {
                  nextItems = nextItems.map((item, i) =>
                    i === idx
                      ? {
                          ...item,
                          selected_boxes: [],
                          loose_priority: false,
                          dispatch_qty: "",
                          boxes_edited: true,
                          original_breakdowns: [],
                        }
                      : item
                  );
                }
              }
              formItemsRef.current = nextItems;
              return { ...prev, items: nextItems };
            });
          } else {
            updateItemRow(idx, updates);
          }
          if (fifoBoxes.length === 0) {
            toast.info("No stock for this item in the selected category.");
          }
        } else {
          updateItemRow(idx, {
            available_boxes: [],
            fg_qty: 0,
            erp_qty,
            erp_by_packing,
            fetching: false,
            ...(resetSelection
              ? {
                  selected_boxes: [],
                  dispatch_qty: "",
                  boxes_edited: true,
                  original_breakdowns: [],
                }
              : {}),
          });
        }
      } catch (err) {
        updateItemRow(idx, { fetching: false });
        toast.error(err?.message || "Failed to fetch available stock for this item.");
      }
    },
    [buildStockRequestBody]
  );

  const handleCategoryChange = (categoryId) => {
    if (!categoryId) return;
    // Stock reload is handled by the packing_category_id effect (avoids double API hit).
    handleInputChange("packing_category_id", categoryId);
  };

  useEffect(() => {
    if (!open || !formReady || categoryLoading) return;
    const cat = String(form.packing_category_id ?? "");
    const prev = prevCategoryRef.current;
    prevCategoryRef.current = cat;
    // Only refetch when category changes from one value to another — not on the
    // initial assignment after edit/approve hydrate (that would wipe saved qty/boxes).
    if (!cat || cat === prev || !prev) return;

    if (isFromSchedule || scheduleCatalogActive) {
      // Re-allocate exclusive FIFO for all schedule rows (same item must not double-claim).
      const snapshot = (formItemsRef.current || []).map((item) => ({
        ...item,
        fetching: Boolean(item.item_dcode),
        selected_boxes: [],
        boxes_edited: false,
      }));
      setForm((prevForm) => ({
        ...prevForm,
        items: snapshot,
      }));
      void fillScheduleItemStock(snapshot, cat, { current: false });
      return;
    }

    formItemsRef.current.forEach((item, idx) => {
      if (item.item_dcode) void fetchItemStock(idx, item.item_dcode, cat);
    });
  }, [
    open,
    formReady,
    categoryLoading,
    form.packing_category_id,
    fetchItemStock,
    isFromSchedule,
    scheduleCatalogActive,
    fillScheduleItemStock,
  ]);

  // ── Item select — fetch boxes from API ────────────────────────────────────
  const handleItemChange = async (idx, id, rawData) => {
    if (!id) {
      updateItemRow(idx, INITIAL_ITEM_ROW);
      return;
    }

    const scheduleSchno =
      rawData?.schno != null && String(rawData.schno).trim() !== ""
        ? String(rawData.schno).trim()
        : String(String(id).includes("::") ? String(id).split("::")[0] : "").trim();
    const itemDcode = String(
      rawData?.itemdcode ??
        rawData?.item_dcode ??
        (String(id).includes("::") ? String(id).split("::")[1] : id) ??
        ""
    ).trim();

    if (!itemDcode) {
      toast.warning("Invalid item selection.");
      return;
    }

    const duplicateSelected = form.items.some((row, rowIdx) => {
      if (rowIdx === idx) return false;
      // One item once per FN — same item from another Sch No is also blocked.
      return String(row.item_dcode) === String(itemDcode);
    });
    if (duplicateSelected) {
      toast.warning("This item is already on this note. Same item cannot be added twice.");
      return;
    }

    if (categoryLoading) {
      toast.info("Category is still loading. Please wait a moment.");
      return;
    }
    if (form.acc_code && !form.packing_category_id) {
      toast.error("Please select a category before adding items.");
      return;
    }

    if (scheduleCatalogActive) {
      const fg = Number(rawData?.fg_stock_qty ?? 0);
      if (!(fg > 0) || rawData?.fg_zero) {
        toast.warning("This item has no FG stock and cannot be added.");
        return;
      }
      const balCheck = Number(rawData?.balance_qty ?? rawData?.source_dispatch_qty ?? 0);
      if (!(balCheck > 0) || rawData?.balance_zero) {
        toast.warning("This item has no remaining schedule balance and cannot be added.");
        return;
      }
    }

    const balanceQty = scheduleCatalogActive
      ? Math.max(
          0,
          Number.isFinite(Number(rawData?.balance_qty ?? rawData?.source_dispatch_qty))
            ? Number(rawData.balance_qty ?? rawData.source_dispatch_qty)
            : 0
        )
      : 0;

    updateItemRow(idx, {
      item_dcode:      itemDcode,
      item_code:       rawData?.item_code || "",
      itemdesc:        rawData?.itemdesc  || "",
      schno:           scheduleCatalogActive ? scheduleSchno : "",
      source_dispatch_qty: scheduleCatalogActive ? balanceQty : 0,
      schedule_qty: scheduleCatalogActive ? Math.max(0, Number(rawData?.schedule_qty ?? rawData?.totalqty ?? rawData?.total_qty ?? 0)) : 0,
      shortage_qty_percentage: Math.max(0, Math.min(100, Number(rawData?.shortage_qty_percentage) || 0)),
      available_boxes: [],
      selected_boxes:  [],
      loose_priority:  false,
      fifo_start_packing_key: null,
      fg_qty:          0,
      erp_qty:         0,
      erp_by_packing:  {},
      dispatch_qty:    "",
      dispatch_target: scheduleCatalogActive && balanceQty > 0 ? String(balanceQty) : "",
      dispatch_std:    "",
      fetching:        true,
      boxes_edited:    false,
      original_breakdowns: [],
    });

    await fetchItemStock(idx, itemDcode, form.packing_category_id, { resetSelection: true });
  };

  const handleDispatchQtyFocus = (idx) => {
    const item = form.items[idx];
    if (item) {
      const displayQty = item.dispatch_qty || item.dispatch_target || "";
      if (displayQty && String(item.dispatch_target ?? "") !== String(displayQty)) {
        updateItemRow(idx, { dispatch_target: String(displayQty) });
      }
    }
    setEditingDispatchIdx(idx);
  };

  const handleDispatchQtyChange = (idx, val) => {
    if (val === "" || val == null) {
      updateItemRow(idx, { dispatch_target: "" });
      return;
    }
    if (!/^\d+$/.test(String(val))) return;
    const item = form.items[idx];
    if (!item) return;
    updateItemRow(idx, { dispatch_target: formatDispatchQtyInput(item, val) });
  };

  const handleDispatchQtyBlur = (idx) => {
    const item = form.items[idx];
    if (!item) {
      setEditingDispatchIdx((cur) => (cur === idx ? null : cur));
      return;
    }

    let raw =
      item.dispatch_target === "" || item.dispatch_target == null
        ? ""
        : String(item.dispatch_target);
    const pooled = { ...item, available_boxes: fifoPoolForRow(form.items, idx) };
    const cap = getTypedDispatchCap(pooled);
    // Toast only when over-dispatch % is set — balance target may exceed std qty (full-box FIFO).
    let overMax = false;
    if (raw !== "" && getItemShortagePct(pooled) > 0) {
      const typed = Number(raw);
      if (Number.isFinite(typed) && typed > cap) {
        overMax = true;
        raw = String(cap);
      }
    }
    const cappedRaw = raw;

    setEditingDispatchIdx((cur) => (cur === idx ? null : cur));
    setForm((prev) => {
      const row = prev.items[idx];
      if (!row) return prev;
      const pooledPrev = { ...row, available_boxes: fifoPoolForRow(prev.items, idx) };
      const bal = Number(row.source_dispatch_qty ?? 0);

      let nextItems;
      if (bal > 0 || cappedRaw !== "") {
        const next = resolveDispatchQtySelection(pooledPrev, cappedRaw, {
          emptyMeansSystem: bal > 0,
        });
        if (!next) return prev;
        // Qty / boxes only — never touch schno or source_dispatch_qty (original balance).
        nextItems = prev.items.map((r, i) => (i === idx ? { ...r, ...next } : r));
      } else {
        nextItems = prev.items.map((r, i) =>
          i === idx
            ? {
                ...r,
                dispatch_target: "",
                dispatch_qty: "",
                selected_boxes: [],
                dispatch_std: "",
                use_system_std: false,
                boxes_edited: true,
              }
            : r
        );
      }

      const dcode = String(nextItems[idx]?.item_dcode ?? "").trim();
      if (
        dcode &&
        nextItems.filter((r) => String(r?.item_dcode ?? "").trim() === dcode).length >= 2
      ) {
        nextItems = reallocateExclusiveFifoForDcode(nextItems, dcode);
      }
      formItemsRef.current = nextItems;
      return { ...prev, items: nextItems };
    });
    // Defer toast past React's event flush — ToastContainer (`dt`) must not update mid-modal-render.
    if (overMax) {
      setTimeout(() => toast.error("Cannot exceed maximum allowed quantity"), 0);
    }
  };

  const handleBoxChange = (idx, type) => {
    setForm((prev) => {
      const item = prev.items[idx];
      if (!item) return prev;
      const pooled = { ...item, available_boxes: fifoPoolForRow(prev.items, idx) };
      const orderedBoxes = fifoOrderedBoxesForItem(pooled);
      if (!orderedBoxes.length) return prev;

      let prefix = getFifoPrefixFromSelection(orderedBoxes, item.selected_boxes);

      if (!item.boxes_edited && item.original_breakdowns?.length > 0 && prefix.length === 0) {
        prefix = bootstrapSelectionFromSavedBreakdowns(item, orderedBoxes);
      } else if (
        !item.boxes_edited &&
        prefix.length === 0 &&
        getItemFifoTarget(item) > 0
      ) {
        prefix = selectBoxesByQty(orderedBoxes, getItemFifoTarget(item));
      }

      let newCount =
        prefix.length > 0
          ? prefix.length
          : Array.isArray(item.selected_boxes)
            ? item.selected_boxes.length
            : 0;

      const fifoLimit = maxFifoBoxesForItem(
        { ...item, available_boxes: orderedBoxes },
        orderedBoxes
      );

      if (type === "add") {
        if (newCount >= fifoLimit || newCount >= orderedBoxes.length) return prev;
        newCount += 1;
      } else {
        if (newCount <= 0) return prev;
        newCount -= 1;
      }

      const newSelected = orderedBoxes.slice(0, newCount);
      const stdQty = sumQty(newSelected);
      const balanceCap = Number(item.source_dispatch_qty ?? 0);
      const targetForRow = stdQty;

      let nextItems = prev.items.map((row, i) =>
        i === idx
          ? {
              ...row,
              selected_boxes: newSelected,
              dispatch_qty: stdQty > 0 ? String(stdQty) : "",
              dispatch_std: stdQty > 0 ? String(stdQty) : "",
              dispatch_target: targetForRow > 0 ? String(targetForRow) : "",
              use_system_std:
                balanceCap > 0 && targetForRow === balanceCap && stdQty > balanceCap,
              boxes_edited: true,
              original_breakdowns: [],
            }
          : row
      );

      const dcode = String(nextItems[idx]?.item_dcode ?? "").trim();
      if (
        dcode &&
        nextItems.filter((r) => String(r?.item_dcode ?? "").trim() === dcode).length >= 2
      ) {
        nextItems = reallocateExclusiveFifoForDcode(nextItems, dcode);
      }
      formItemsRef.current = nextItems;
      return { ...prev, items: nextItems };
    });
  };

  const handleLoosePriorityToggle = (idx, checked) => {
    const item = form.items[idx];
    const pooled = {
      ...item,
      loose_priority: checked,
      available_boxes: fifoPoolForRow(form.items, idx),
    };
    const target = getItemFifoTarget(pooled);
    const next =
      target > 0
        ? buildDispatchFromTarget(pooled, target)
        : {
            dispatch_target: "",
            dispatch_qty: "",
            selected_boxes: [],
            dispatch_std: "",
            use_system_std: false,
            boxes_edited: true,
          };
    setEditingDispatchIdx((cur) => (cur === idx ? null : cur));
    updateItemRow(idx, { loose_priority: checked, ...next });
  };

  const handleFifoStartPacking = (idx, packingKey) => {
    if (!canFifoStartPacking || isApprove) return;
    setForm((prev) => {
      const row = prev.items[idx];
      if (!row) return prev;
      const nextKey = packingKey ? String(packingKey).trim() : null;
      const pooled = {
        ...row,
        fifo_start_packing_key: nextKey,
        available_boxes: fifoPoolForRow(prev.items, idx),
      };
      const target = getItemFifoTarget(pooled);
      const built =
        target > 0
          ? buildDispatchFromTarget(pooled, target)
          : {
              dispatch_target: "",
              dispatch_qty: "",
              selected_boxes: [],
              dispatch_std: "",
              use_system_std: false,
              boxes_edited: true,
            };
      let nextItems = prev.items.map((r, i) =>
        i === idx ? { ...r, fifo_start_packing_key: nextKey, ...built, original_breakdowns: [] } : r
      );
      const dcode = String(nextItems[idx]?.item_dcode ?? "").trim();
      if (
        dcode &&
        nextItems.filter((r) => String(r?.item_dcode ?? "").trim() === dcode).length >= 2
      ) {
        nextItems = reallocateExclusiveFifoForDcode(nextItems, dcode);
      }
      formItemsRef.current = nextItems;
      return { ...prev, items: nextItems };
    });
  };

  // ── Save ───────────────────────────────────────────────────────────────────
  const handleSave = async (statusOverride = null, actionKey = "save") => {
    const newErrors = {};
    if (!form.acc_code?.toString().trim()) newErrors.acc_code = "Customer / Account required";
    if (!form.po_number?.trim()) newErrors.po_number = "PO Number required";
    if (Object.keys(newErrors).length) {
      setErrors(newErrors);
      toast.error("Please fill all required fields before saving.");
      focusFirstError(newErrors, FIELD_ORDER, (key) =>
        formRef.current?.querySelector(`[data-field="${key}"]`)
      );
      return;
    }

    if (form.items.some((i) => i.fetching)) {
      toast.info("Stock is still loading. Please wait, then save.");
      return;
    }

    const validItems = form.items.filter(
      (i) => i.item_dcode && (i.selected_boxes.length > 0 || (!i.boxes_edited && i.original_breakdowns?.length > 0))
    );
    if (!validItems.length) return toast.error("Please add at least one item with boxes to proceed.");
    if (!sopAckRef.current?.assertAcknowledged()) return;

    setActiveSubmit(actionKey);
    setSaving(true);
    try {
      let finalApproved = form.approved;
      if (statusOverride !== null) {
        finalApproved = statusOverride;
      } else if (isEdit && editData?.approved) {
        finalApproved = false;
      }

      const { transporter_sel_id: _tid, ...formRest } = form;
      const payload = {
        ...formRest,
        acc_code: parseInt(form.acc_code) || null,
        packing_category_id: form.packing_category_id ? parseInt(form.packing_category_id, 10) : null,
        schno:
          form.schno?.trim() ||
          validItems.map((i) => String(i.schno ?? "").trim()).find(Boolean) ||
          null,
        cartage: parseFloat(form.cartage) || 0,
        customer_qty: parseInt(form.customer_qty) || 0,
        approved: finalApproved,
        total_items: validItems.reduce((s, i) => s + itemStdQty(i), 0),
        items:       isApprove && !form.items.some((i) => i.boxes_edited) ? [] : validItems.flatMap(i => {
          const itemSchno =
            i.schno != null && String(i.schno).trim() !== ""
              ? String(i.schno).trim()
              : form.schno?.trim() || null;
          // Edit/approve hydrate may hold preview selected_boxes.
          // If user has not edited this row, always keep the saved breakdown payload.
          if (!i.boxes_edited && i.original_breakdowns?.length > 0) {
            return i.original_breakdowns.map(bd => ({
              item_dcode: i.item_dcode,
              item_code:  i.item_code,
              itemdesc:   i.itemdesc,
              schno:      itemSchno || (bd.schno != null ? String(bd.schno).trim() : null),
              qty:        bd.total_qty,
              packing_number: bd.packing_number,
              box:        bd.box,
              box_qty:    bd.box_qty,
              loose_box:  bd.loose_box,
              loose_box_qty: bd.loose_box_qty,
              total_qty:  bd.total_qty,
              is_pre_calculated: true
            }));
          }
          if (i.selected_boxes.length > 0) {
            return [{
              item_dcode: i.item_dcode,
              item_code:  i.item_code,
              itemdesc:   i.itemdesc,
              schno:      itemSchno,
              qty:        sumQty(i.selected_boxes),
              dispatch_target: i.dispatch_target !== "" && i.dispatch_target != null
                ? Number(i.dispatch_target)
                : null,
              use_system_std: Boolean(i.use_system_std),
              selected_boxes: i.selected_boxes,
              ...(canFifoStartPacking && i.fifo_start_packing_key
                ? { fifo_start_packing_number: String(i.fifo_start_packing_key).trim() }
                : {}),
              loose_priority: Boolean(i.loose_priority),
            }];
          }
          return [];
        }),
      };

      if (isEdit || isApprove) {
        await forwardingNoteService.update(editData.fuid, payload);
        toast.success("Forwarding note updated successfully.");
      } else {
        await forwardingNoteService.create(payload);
        toast.success("Forwarding note created successfully.");
      }
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err?.message || "An unexpected error occurred.");
    } finally {
      setSaving(false);
      setActiveSubmit(null);
    }
  };

  const hydrateLabel = isApprove
    ? "Loading approval data..."
    : isEdit
      ? "Loading forwarding note..."
      : "Preparing form...";

  const hydrateHint = isEdit || isApprove
    ? "Note opens first; FG stock fills in background."
    : isFromSchedule
      ? "Form opens first; FG stock / FIFO fills in background."
      : "Setting up a new forwarding note.";

  // ── Derived ────────────────────────────────────────────────────────────────
  const confirmedTotal = form.items.reduce((s, i) => s + itemStdQty(i), 0);
  const customerQty    = parseInt(form.customer_qty) || 0;
  const isQtyExceeded  = !isFromSchedule && customerQty > 0 && confirmedTotal > customerQty;
  const stockLoading   = form.items.some((i) => i.fetching);
  const saveDisabled   = !formReady || saving || stockLoading;

  // ── Footer ─────────────────────────────────────────────────────────────────
  const footer = (
    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
      
      {/* Left: warning or empty */}
      {isQtyExceeded ? (
        <div className="flex items-center gap-2 text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 w-full sm:w-auto">
          <AlertCircle size={14} className="shrink-0" />
          <span className="text-[11px] font-bold leading-snug">
            Dispatched quantity ({confirmedTotal.toLocaleString()}) exceeds customer order quantity ({customerQty.toLocaleString()})
          </span>
        </div>
      ) : stockLoading ? (
        <div className="flex items-center gap-2 text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2 w-full sm:w-auto">
          <Loader2 size={14} className="shrink-0 animate-spin" />
          <span className="text-[11px] font-bold leading-snug">Loading FG stock / FIFO…</span>
        </div>
      ) : <div className="hidden sm:block" />}

      {/* Right — buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto shrink-0">
        <button onClick={onClose} disabled={saving} className="px-5 py-2.5 text-sm font-bold text-slate-500 w-full sm:w-auto">
          Cancel
        </button>
        {isApprove ? (
          <>
            <button
              onClick={() => handleSave(false, "keep_pending")}
              disabled={saveDisabled}
              className="px-5 py-2.5 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all disabled:opacity-40 w-full sm:w-auto"
            >
              {saving && activeSubmit === "keep_pending" ? (
                <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Saving...</span>
              ) : "Keep Pending"}
            </button>
            <button
              onClick={() => handleSave(true, "approve")}
              disabled={saveDisabled}
              className="min-w-[140px] w-full sm:w-auto px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-100 disabled:opacity-40"
            >
              {saving && activeSubmit === "approve" ? <Loader2 size={18} className="animate-spin" /> : <Shield size={18} />} Approve
            </button>
          </>
        ) : (
          <>
            {isEdit && canAuthorize && (
              <button
                onClick={() => handleSave(true, "approve")}
                disabled={saveDisabled || isQtyExceeded}
                className="min-w-[160px] w-full sm:w-auto px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-100 disabled:opacity-40"
              >
                {saving && activeSubmit === "approve" ? <Loader2 size={18} className="animate-spin" /> : <Shield size={18} />} Save & Approve
              </button>
            )}
            <button
              onClick={() => handleSave(null, "save")}
              disabled={saveDisabled || isQtyExceeded}
              title="Ctrl+S"
              className="min-w-[140px] w-full sm:w-auto px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 disabled:bg-indigo-400 disabled:cursor-not-allowed"
            >
              {saving && activeSubmit === "save" ? (
                <><Loader2 size={18} className="animate-spin" /> Saving...</>
              ) : (
                <><Check size={18} /> Save</>
              )}
            </button>
          </>
        )}
      </div>
    </div>
  );
  

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={() => {
        if (!formReady || saving || form.items.some((i) => i.fetching)) return;
        handleSave(isApprove ? true : undefined);
      }}
      title={isApprove ? "Approve Note" : isEdit ? "Edit Note" : "New Forwarding Note"}
      description={
        isFromSchedule
          ? scheduleSchnos.length > 1
            ? `${scheduleSchnos.length} schedules · one customer`
            : `From schedule ${scheduleLabel}`
          : "Create note for dispatch"
      }
      footer={footer}
      maxWidth="max-w-4xl"
    >
      <div ref={formRef} className="space-y-4 pb-4">
        {!formReady ? (
          <FormPanelLoader label={hydrateLabel} hint={hydrateHint} minHeight="min-h-[280px]" />
        ) : (
        <>
        {isFromSchedule && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-indigo-50 border border-indigo-200">
            <AlertCircle size={16} className="text-indigo-500 mt-0.5 shrink-0" />
            <p className="text-[11px] text-indigo-700 font-medium leading-normal">
              One customer · each item row has its own Sch No + Balance (multiple schedules OK). Change{" "}
              <span className="font-bold text-indigo-900 uppercase">Category</span> or{" "}
              <span className="font-bold text-indigo-900 uppercase">Dispatch Qty</span> as needed, remove extra rows, then fill PO and save.
              {form.items.some((i) => i.fetching) ? (
                <span className="block mt-1 text-indigo-500 font-semibold">Loading FG stock…</span>
              ) : null}
            </p>
          </div>
        )}

        {isEdit && editData?.approved && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200">
            <AlertCircle size={16} className="text-amber-500 mt-0.5 shrink-0" />
            <p className="text-[11px] text-amber-700 font-medium leading-normal">
              Editing this authorized forwarding note will reset its status to <span className="font-bold text-amber-900 uppercase">Pending</span>. It will require re-approval.
            </p>
          </div>
        )}

        {/* ── Header fields ── */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 pt-1">
          <div className={`space-y-1 relative ${isFromSchedule ? "md:col-span-2 pointer-events-none" : "md:col-span-2"}`} data-field="acc_code">
            <SearchableSelect 
              label="Customer / Account"
              required
              value={form.acc_code}
              onChange={handleAccCodeChange}
              error={errors.acc_code || ""}
              disabled={isFromSchedule}
              fetchService={(params) => masterService.getLedgersViews({ 
                ...params, 
                permission_module: "forwarding_note_master", 
                permission_action: "view" 
              })}
              getByIdService={(id) => masterService.getLedgerViewById(id, { 
                permission_module: "forwarding_note_master", 
                permission_action: "view" 
              })}
              dataKey="id"
              labelKey="acc_name"
            />
          </div>

          {/* {form.acc_code ? ( */}
            <div className="md:col-span-1 space-y-1">
              <label className={FORM_LABEL_CLASS}>Category</label>
              <select
                value={String(form.packing_category_id ?? "")}
                onChange={(e) => handleCategoryChange(e.target.value)}
                disabled={!form.acc_code || categoryLoading}
                className={`${OK_INPUT} rounded-lg border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed`}
              >
                {!form.acc_code ? (
                  <option value="">Select customer first</option>
                ) : categoryLoading ? (
                  <option value="">Loading category…</option>
                ) : categoryOpts.length === 0 ? (
                  <option value="">No categories</option>
                ) : (
                  categoryOpts.map((opt) => (
                    <option key={opt.id} value={String(opt.id)}>{opt.name}</option>
                  ))
                )}
              </select>
            </div>
          {/* ) : null} */}

          {/* Sch No lives on each item row — header field is unused for multi-schedule. */}

          {/* Transporter — suggestions from previous forwarding notes (per customer) + manual entry */}
          <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0">
            <div className="md:col-span-2 space-y-1 relative">
              <label className={FORM_LABEL_CLASS}>Transporter Name</label>
              {/* <input
                value={form.transporter_name}
                onChange={(e) => {
                  const v = e.target.value;
                  handleInputChange("transporter_name", v);
                  if (form.acc_code) loadTransporterSuggestions(form.acc_code, v);
                  setTransporterOpen(true);
                }}
                placeholder={form.acc_code ? "Type or pick from suggestions…" : "Select customer first"}
                disabled={!form.acc_code}
                className={`${OK_INPUT} rounded-lg border-slate-200`}
                onFocus={() => setTransporterOpen(true)}
                onBlur={() => setTimeout(() => setTransporterOpen(false), 120)}
              /> */}

              <input
                value={form.transporter_name}
                onChange={(e) => {
                  const v = e.target.value;
                  handleInputChange("transporter_name", v);
                  if (form.acc_code) loadTransporterSuggestions(form.acc_code, v);
                  setTransporterOpen(true);
                  setTransporterHighlight(-1);
                }}
                placeholder={form.acc_code ? "Type or pick from suggestions…" : "Select customer first"}
                disabled={!form.acc_code}
                className={`${OK_INPUT} rounded-lg border-slate-200`}
                onFocus={() => setTransporterOpen(true)}
                onBlur={() => setTimeout(() => setTransporterOpen(false), 120)}
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    setTransporterOpen(false);
                    setTransporterHighlight(-1);
                    return;
                  }
                  if (!transporterOpen || transporterOpts.length === 0) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setTransporterHighlight((prev) => Math.min(prev + 1, transporterOpts.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setTransporterHighlight((prev) => Math.max(prev - 1, 0));
                  } else if (e.key === "Enter" && transporterHighlight >= 0) {
                    e.preventDefault();
                    handleTransporterPick(transporterOpts[transporterHighlight]);
                    setTransporterOpen(false);
                    setTransporterHighlight(-1);
                  } else if (e.key === "Escape") {
                    setTransporterOpen(false);
                    setTransporterHighlight(-1);
                  }
                }}
              />

              {/* {transporterOpen && form.acc_code && transporterOpts.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-[80] max-h-56 overflow-auto">
                  {transporterOpts.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onMouseDown={(e) => {
                        // keep focus stable; prevent blur closing before click
                        e.preventDefault();
                        handleTransporterPick(o);
                        setTransporterOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-indigo-50/40"
                    >
                      <div className="text-[11px] font-bold text-slate-700">{o.transporter_name}</div>
                      {o.transporter_id ? (
                        <div className="text-[10px] text-slate-400 font-mono">ID: {o.transporter_id}</div>
                      ) : null}
                    </button>
                  ))}
                </div>
              )} */}

              {transporterOpen && form.acc_code && transporterOpts.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-[80] max-h-56 overflow-auto">
                  {transporterOpts.map((o, idx) => (
                    <button
                      key={o.id}
                      type="button"
                      tabIndex={-1}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleTransporterPick(o);
                        setTransporterOpen(false);
                        setTransporterHighlight(-1);
                      }}
                      onMouseEnter={() => setTransporterHighlight(idx)}
                      className={`w-full text-left px-3 py-2 ${transporterHighlight === idx ? "bg-indigo-50" : "hover:bg-indigo-50/40"}`}
                    >
                      <div className="text-[11px] font-bold text-slate-700">{o.transporter_name}</div>
                      {o.transporter_id ? (
                        <div className="text-[10px] text-slate-400 font-mono">ID: {o.transporter_id}</div>
                      ) : null}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1">
              <label className={FORM_LABEL_CLASS}>Transporter ID</label>
              <input
                value={form.transporter_id}
                onChange={(e) => handleInputChange("transporter_id", e.target.value)}
                placeholder="GST / ID"
                disabled={!form.acc_code}
                className={`${OK_INPUT} rounded-lg border-slate-200`}
              />
            </div>
          </div>

          {/* PO Number */}
          <div className="space-y-1">
            <label className={FORM_LABEL_CLASS}>PO Number *</label>
            <input
              data-field="po_number"
              value={form.po_number}
              onChange={(e) => handleInputChange("po_number", e.target.value)}
              placeholder="PO-XXXX"
              className={`${OK_INPUT} rounded-lg ${errors.po_number ? "border-rose-500 bg-rose-50" : "border-slate-200"}`}
            />
            {errors.po_number && (
              <p className={FORM_ERROR_CLASS}>
                <AlertCircle size={10} /> {errors.po_number}
              </p>
            )}
          </div>

          {/* Vehicle No — suggestions from previous forwarding notes (per customer) */}
          <div className="space-y-1 relative">
            <label className={FORM_LABEL_CLASS}>Vehicle No</label>
            <input
              value={form.vehicle_number}
              onChange={(e) => {
                const v = e.target.value;
                handleInputChange("vehicle_number", v);
                if (form.acc_code) loadVehicleSuggestions(form.acc_code, v);
                setVehicleOpen(true);
                setVehicleHighlight(-1);
              }}
              placeholder={form.acc_code ? "Type or pick from suggestions…" : "Select customer first"}
              disabled={!form.acc_code}
              className={`${OK_INPUT} text-[11px] h-[38px] rounded-lg border-slate-200`}
              onFocus={() => setVehicleOpen(true)}
              onBlur={() => setTimeout(() => setVehicleOpen(false), 120)}
              onKeyDown={(e) => {
                if (e.key === "Tab") {
                  setVehicleOpen(false);
                  setVehicleHighlight(-1);
                  return;
                }
                if (!vehicleOpen || vehicleOpts.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setVehicleHighlight((prev) => Math.min(prev + 1, vehicleOpts.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setVehicleHighlight((prev) => Math.max(prev - 1, 0));
                } else if (e.key === "Enter" && vehicleHighlight >= 0) {
                  e.preventDefault();
                  handleVehiclePick(vehicleOpts[vehicleHighlight]);
                  setVehicleOpen(false);
                  setVehicleHighlight(-1);
                } else if (e.key === "Escape") {
                  setVehicleOpen(false);
                  setVehicleHighlight(-1);
                }
              }}
            />
            {vehicleOpen && form.acc_code && vehicleOpts.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-[80] max-h-56 overflow-auto">
                {vehicleOpts.map((o, idx) => (
                  <button
                    key={o.id || o.vehicle_number}
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleVehiclePick(o);
                      setVehicleOpen(false);
                      setVehicleHighlight(-1);
                    }}
                    onMouseEnter={() => setVehicleHighlight(idx)}
                    className={`w-full text-left px-3 py-2 ${vehicleHighlight === idx ? "bg-indigo-50" : "hover:bg-indigo-50/40"}`}
                  >
                    <div className="text-[11px] font-bold text-slate-700 font-mono uppercase">
                      {o.vehicle_number}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Cartage */}
          <div className="space-y-1 min-w-0">
            <label className={FORM_LABEL_CLASS}>Cartage</label>
            <input
              type="number"
              value={form.cartage}
              onChange={(e) => handleInputChange("cartage", e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); focusLoose(0); }
              }}
              placeholder="0"
              className={`${OK_INPUT} w-full rounded-lg border-slate-200`}
            />
          </div>
        </div>

        {/* ── Item Section ── */}
        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-3 shadow-inner">
          <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                  <Package size={14} className="text-indigo-600" />
                  <h3 className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">Item Breakdown</h3>
              </div>
              <div className="flex items-center gap-2">
                  {customerQty > 0 && !isFromSchedule && (
                      <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                          isQtyExceeded
                          ? "bg-rose-50 border-rose-200 text-rose-600"
                          : confirmedTotal === customerQty
                          ? "bg-emerald-50 border-emerald-200 text-emerald-600"
                          : "bg-indigo-50 border-indigo-200 text-indigo-600"
                      }`}>
                          <span>{confirmedTotal.toLocaleString()} / {customerQty.toLocaleString()}</span>
                      </div>
                  )}
              </div>
          </div>

          {/* ── Item Rows ── */}
          <div className="space-y-3">
            {form.items.map((item, idx) => {
              // Prefill rows stay locked; empty Add Row lines can pick an item.
              const scheduleItemLocked = isFromSchedule && Boolean(String(item.item_dcode ?? "").trim());
              return (
              <div key={idx} className="bg-white rounded-lg border border-slate-200 p-2.5 space-y-2.5 relative group/row shadow-sm">
                
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span className={`${FORM_MICRO_LABEL_CLASS} text-slate-400`}>Row #{idx + 1}</span>
                    {item.schno ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10px] font-black uppercase tracking-wide text-indigo-800 font-mono">
                        Sch {item.schno}
                      </span>
                    ) : null}
                    {(isFromSchedule || scheduleCatalogActive || Number(item.source_dispatch_qty) > 0) &&
                    (item.schno || Number(item.source_dispatch_qty) > 0) ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wide shadow-sm tabular-nums ${
                          Number(item.source_dispatch_qty) > 0
                            ? "bg-amber-100 border-amber-300 text-amber-900"
                            : "bg-slate-100 border-slate-300 text-slate-600"
                        }`}
                      >
                        <span className="opacity-80 font-bold">Balance</span>
                        <span>
                          {item.fetching ? "…" : Number(item.source_dispatch_qty || 0).toLocaleString()}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className={`inline-flex items-center gap-1.5 ${FORM_MICRO_LABEL_CLASS} text-slate-500`}>
                      <input
                        type="checkbox"
                        data-fn-loose={idx}
                        checked={!!item.loose_priority}
                        onChange={(e) => handleLoosePriorityToggle(idx, e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-amber-600"
                      />
                      Loose Priority
                    </label>
                    {form.items.length > 1 && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => removeRow(idx)}
                        className="p-1 text-rose-400 hover:bg-rose-50 rounded-md transition-colors"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-2 items-end">
                  {/* Search Item */}
                  <div className={`col-span-2 sm:col-span-4 lg:col-span-3 text-[11px] min-w-0 ${scheduleItemLocked ? "pointer-events-none" : ""}`}>
                    <SearchableSelect
                      label="Search Item"
                      value={
                        scheduleCatalogActive && item.schno && item.item_dcode
                          ? `${item.schno}::${item.item_dcode}`
                          : item.item_dcode
                      }
                      onChange={(id, raw) => handleItemChange(idx, id, raw)}
                      fetchService={itemRowFetchServices[idx]}
                      getByIdService={getItemById}
                      dataKey="id"
                      labelKey="item_code"
                      subLabelKey={scheduleCatalogActive ? "schedule_hint" : "itemdesc"}
                      getOptionClassName={itemRowOptionClassNames[idx]}
                      isOptionDisabled={itemRowOptionDisabled[idx]}
                      preserveApiOrder
                      disabled={scheduleItemLocked || !form.acc_code || categoryLoading || !form.packing_category_id}
                      emptyMessage={
                        !form.acc_code
                          ? "Select a customer first"
                          : categoryLoading
                            ? "Loading category…"
                            : !form.packing_category_id
                              ? "Select a category first"
                              : scheduleCatalogActive
                                ? "No open schedule items for this customer"
                                : "No items with in-hand stock"
                      }
                    />
                  </div>

                  {/* ERP Stock */}
                  <div className="lg:col-span-2 space-y-0.5 min-w-0">
                    <label className={`${FORM_MICRO_LABEL_CLASS} text-slate-600 block ml-1`}>ERP Stock</label>
                    <div className="bg-slate-700 text-white text-center font-black h-[38px] flex items-center justify-center rounded-lg shadow-sm text-xs">
                      {item.fetching ? (
                        <Loader2 size={14} className="animate-spin opacity-80" />
                      ) : (
                        (Number(item.erp_qty) || 0).toLocaleString()
                      )}
                    </div>
                  </div>

                  {/* FG Stock */}
                  <div className="lg:col-span-2 space-y-0.5 min-w-0">
                    <label
                      className={`${FORM_MICRO_LABEL_CLASS} block ml-1 ${
                        Number(item.fg_qty) > 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      FG Stock
                    </label>
                    <div
                      className={`text-white text-center font-black h-[38px] flex items-center justify-center rounded-lg shadow-sm text-xs ${
                        Number(item.fg_qty) > 0 ? "bg-emerald-600" : "bg-rose-500"
                      }`}
                    >
                      {item.fetching ? (
                        <Loader2 size={14} className="animate-spin opacity-80" />
                      ) : (
                        (Number(item.fg_qty) || 0).toLocaleString()
                      )}
                    </div>
                  </div>

                  {/* Dispatch Qty — system FIFO qty after user target */}
                  <div className="lg:col-span-2 space-y-0.5 min-w-0">
                    <label className={`${FORM_MICRO_LABEL_CLASS} block ml-1`}>Dispatch Qty</label>
                    <input
                      type="number"
                      value={
                        editingDispatchIdx === idx
                          ? (item.dispatch_target ?? "")
                          : (item.dispatch_qty ?? "")
                      }
                      onFocus={() => handleDispatchQtyFocus(idx)}
                      onChange={(e) => handleDispatchQtyChange(idx, e.target.value)}
                      onBlur={() => handleDispatchQtyBlur(idx)}
                      min={0}
                      max={getTypedDispatchCap(item) || undefined}
                      title={
                        item.source_dispatch_qty > 0
                          ? "Type qty up to maximum allowed quantity"
                          : "Type qty, then Tab/click away — system FIFO total fills here"
                      }
                      className={`${OK_INPUT} text-center font-bold text-slate-700 h-[38px] text-[11px] rounded-lg border-slate-200`}
                      placeholder="0"
                    />
                  </div>

                  {/* Boxes (FIFO) */}
                  <div className="lg:col-span-2 space-y-0.5">
                    <label className={`${FORM_MICRO_LABEL_CLASS} block ml-1`}>Boxes</label>
                    <div className="flex items-center justify-between gap-1 h-[38px] px-1.5 border border-slate-200 rounded-lg bg-white shadow-sm">
                      <button
                        onClick={() => handleBoxChange(idx, 'remove')}
                        disabled={itemSelectedBoxCount(item) === 0}
                        className="w-7 h-7 flex items-center justify-center text-rose-500 hover:bg-rose-50 rounded-md transition-all disabled:opacity-30 font-black text-lg border border-rose-50"
                      >-</button>
                      <div className="flex flex-col items-center justify-center min-w-[40px]">
                        <span className="text-[11px] font-black text-slate-700 leading-none">
                          {itemSelectedBoxCount(item)}
                        </span>
                        <div className="h-[1px] w-3 bg-slate-200 my-0.5" />
                        <span className="text-[11px] sm:text-xs font-bold text-slate-400 leading-none">{item.available_boxes.length}</span>
                      </div>
                      <button
                        onClick={() => handleBoxChange(idx, 'add')}
                        disabled={!canAddMoreFifoBoxes(item)}
                        title={
                          !canAddMoreFifoBoxes(item)
                            ? Number(item.source_dispatch_qty) > 0
                              ? getItemShortagePct(item) > 0
                                ? `Cannot exceed maximum allowed quantity (${getTypedDispatchCap(item).toLocaleString()})`
                                : undefined
                              : Number(item.fg_qty) > 0
                                ? `FIFO max for FG stock ${Number(item.fg_qty).toLocaleString()}`
                                : undefined
                            : undefined
                        }
                        className="w-7 h-7 flex items-center justify-center text-indigo-500 hover:bg-indigo-50 rounded-md transition-all disabled:opacity-30 font-black text-lg border border-indigo-50"
                      >+</button>
                    </div>
                  </div>

                  {/* Dispatch Std QTY */}
                  <div className="lg:col-span-1 space-y-0.5">
                    <label className={`${FORM_MICRO_LABEL_CLASS} text-indigo-600 block ml-1`}>Std QTY</label>
                    <div className="bg-indigo-600 text-white text-center font-black h-[38px] flex items-center justify-center rounded-lg shadow-sm text-xs">
                      {itemStdQty(item).toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* ERP by packing — collapsed by default, total already in box above */}
                {/* 
                {item.item_dcode && !item.fetching && erpPackingEntries(item).length > 0 && (
                  <details className="mt-1 rounded-md border border-slate-200 overflow-hidden text-xs group">
                    <summary className="flex items-center justify-between gap-2 px-2 py-1 bg-slate-50 cursor-pointer select-none hover:bg-slate-100 list-none [&::-webkit-details-marker]:hidden">
                      <span className="flex items-center gap-1 text-[10px] font-bold text-slate-600 min-w-0">
                        <ChevronRight
                          size={12}
                          className="shrink-0 text-slate-400 transition-transform group-open:rotate-90"
                        />
                        ERP by packing
                        <span className="font-normal text-slate-400">({erpPackingEntries(item).length})</span>
                      </span>
                      <span className="text-[9px] text-slate-400 shrink-0">tap to view</span>
                    </summary>
                    <div className="border-t border-slate-100 bg-white max-h-24 overflow-y-auto divide-y divide-slate-50">
                      {erpPackingEntries(item).map(({ packingNo, qty }) => (
                        <div
                          key={packingNo}
                          className="flex items-center justify-between gap-2 px-2 py-0.5 hover:bg-slate-50/80"
                        >
                          <span className="font-bold text-slate-500">#{packingNo}</span>
                          <span className="font-black text-slate-700 tabular-nums">{qty.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
                */}

                {/* Table Breakdown */}
                {item.item_dcode && (() => {
                  const display = itemBoxDisplay(item);
                  const showTable = display.fromSelection
                    ? display.boxes.length > 0
                    : (display.breakdowns?.length > 0);
                  const pool = fifoPoolForRow(form.items, idx);
                  const packingKeys =
                    pool.length && !item.fetching
                      ? listPackingKeysInDefaultFifoOrder(pool)
                      : [];
                  const showFifoStart =
                    showTable &&
                    canFifoStartPacking &&
                    !isApprove &&
                    !item.fetching &&
                    packingKeys.length >= 2;
                  if (!showTable) return null;
                  const startKey = fifoStartKeyForItem(item) || "";
                  const fifoSelectClass =
                    "block w-full font-bold text-slate-600 bg-white border border-slate-200 focus:border-indigo-400 focus:outline-none normal-case touch-manipulation h-9 py-0 pl-2.5 pr-9 text-[11px] rounded-lg md:h-6 md:min-h-0 md:max-w-[148px] md:w-auto md:py-0 md:pl-1 md:pr-5 md:text-[10px] md:rounded";
                  const packingCellClass =
                    "px-1.5 py-1.5 md:px-2 md:py-1 align-top md:align-middle";
                  const packingNumClass = "font-bold text-slate-600 whitespace-nowrap text-[10px] md:text-xs";
                  const packingQtyClass =
                    "font-bold leading-snug break-words text-[10px] md:text-xs max-w-[5.5rem] mx-auto md:max-w-none md:mx-0";
                  const renderFifoStartSelect = () => (
                    <select
                      value={startKey}
                      onChange={(e) =>
                        handleFifoStartPacking(idx, e.target.value || null)
                      }
                      title="Standard order = normal FIFO. Super admin only: pick a packing to start this row from there."
                      aria-label="Packing FIFO start"
                      className={fifoSelectClass}
                    >
                      <option value="">Standard order</option>
                      {packingKeys.map((key, pos) => (
                        <option key={key} value={key}>
                          Start at {pos + 1}: #{key}
                        </option>
                      ))}
                    </select>
                  );
                  return (
                  <div className="mt-1.5 border border-slate-100 rounded-md overflow-hidden">
                    {showFifoStart ? (
                      <div className="md:hidden px-2.5 py-2.5 bg-slate-50 border-b border-slate-100 space-y-1.5">
                        <span className="block text-[9px] font-black uppercase text-slate-400 tracking-wide">
                          Start packing from
                        </span>
                        {renderFifoStartSelect()}
                      </div>
                    ) : null}
                    <div className="overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
                    <table className="w-full min-w-[292px] md:min-w-[280px] text-[10px] md:text-xs">
                      <thead className="bg-slate-50 border-b border-slate-100">
                        <tr>
                          <th className={`${packingCellClass} text-left font-black text-slate-400 uppercase sticky left-0 z-[1] bg-slate-50 md:static md:z-auto`}>
                            {showFifoStart ? (
                              <div className="space-y-0.5 hidden md:block">
                                <span className="block text-[10px] leading-none">Packing #</span>
                                {renderFifoStartSelect()}
                              </div>
                            ) : (
                              "Packing #"
                            )}
                            {showFifoStart ? (
                              <span className="md:hidden font-black uppercase text-[9px]">Packing #</span>
                            ) : null}
                          </th>
                          <th className={`${packingCellClass} text-center font-black text-slate-400 uppercase`}>
                            <span className="md:hidden">Open</span>
                            <span className="hidden md:inline">Open Boxes</span>
                          </th>
                          <th className={`${packingCellClass} text-center font-black text-slate-400 uppercase`}>
                            <span className="md:hidden">Loose</span>
                            <span className="hidden md:inline">Loose Boxes</span>
                          </th>
                          <th className={`${packingCellClass} text-right font-black text-slate-400 uppercase whitespace-nowrap`}>
                            Total
                          </th>
                          <th className={`${packingCellClass} text-right font-black text-yellow-500 uppercase whitespace-nowrap`}>
                            <span className="md:hidden">ERP</span>
                            <span className="hidden md:inline">ERP Stock</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {display.fromSelection ? (
                          (() => {
                            const groups = [];
                            const groupMap = new Map();
                            display.boxes.forEach(box => {
                              const pNo = box.packing_number || "N/A";
                              if (!groupMap.has(pNo)) {
                                const newGroup = { packingNo: pNo, boxes: [] };
                                groupMap.set(pNo, newGroup);
                                groups.push(newGroup);
                              }
                              groupMap.get(pNo).boxes.push(box);
                            });
                            return groups.map(({ packingNo, boxes }) => {
                              const openBoxes = boxes.filter(b => !isForwardingLooseBox(b));
                              const looseBoxes = boxes.filter(b => isForwardingLooseBox(b));
                              const openQty = sumQty(openBoxes);
                              const looseQty = sumQty(looseBoxes);
                              const boxFmtOpts = item.loose_priority ? { qtyOrder: "selection" } : undefined;
                              return (
                                <tr key={packingNo} className="hover:bg-slate-50/30 transition-colors">
                                  <td className={`${packingCellClass} ${packingNumClass} sticky left-0 z-[1] bg-white md:static md:z-auto`}>#{packingNo}</td>
                                  <td className={`${packingCellClass} text-center`}>
                                    {openBoxes.length > 0 ? (
                                      <span className={`text-indigo-600 ${packingQtyClass}`}>{formatBoxQtyGroups(openBoxes, boxFmtOpts)}</span>
                                    ) : "—"}
                                  </td>
                                  <td className={`${packingCellClass} text-center`}>
                                    {looseBoxes.length > 0 ? (
                                      <span className={`text-amber-600 ${packingQtyClass}`}>{formatBoxQtyGroups(looseBoxes, boxFmtOpts)}</span>
                                    ) : "—"}
                                  </td>
                                  <td className={`${packingCellClass} text-right font-black text-slate-700 tabular-nums whitespace-nowrap`}>{(openQty + looseQty).toLocaleString()}</td>
                                  <td className={`${packingCellClass} text-right font-bold text-slate-700 tabular-nums whitespace-nowrap`}>{erpQtyForPacking(item, packingNo).toLocaleString()}</td>
                                </tr>
                              );
                            });
                          })()
                        ) : (
                          display.breakdowns.map((bd, bidx) => (
                            <tr key={bidx} className="hover:bg-slate-50/30 transition-colors">
                              <td className={`${packingCellClass} ${packingNumClass} sticky left-0 z-[1] bg-white md:static md:z-auto`}>#{bd.packing_number}</td>
                              <td className={`${packingCellClass} text-center`}>
                                {bd.box > 0 ? (
                                  <span className={`text-indigo-600 ${packingQtyClass}`}>{formatAggregatedBoxCount(bd.box, bd.box_qty)}</span>
                                ) : "—"}
                              </td>
                              <td className={`${packingCellClass} text-center`}>
                                {bd.loose_box > 0 ? (
                                  <span className={`text-amber-600 ${packingQtyClass}`}>{formatAggregatedBoxCount(bd.loose_box, bd.loose_box_qty)}</span>
                                ) : "—"}
                              </td>
                              <td className={`${packingCellClass} text-right font-black text-slate-700 tabular-nums whitespace-nowrap`}>{bd.total_qty.toLocaleString()}</td>
                              <td className={`${packingCellClass} text-right font-bold text-slate-700 tabular-nums whitespace-nowrap`}>
                                {erpQtyForPacking(item, bd.packing_number).toLocaleString()}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                    </div>
                  </div>
                  );
                })()}
              </div>
            );
            })}
          </div>
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={addRow}
              className="w-full md:w-auto flex items-center justify-center gap-1 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold rounded-md transition-all shadow-sm"
            >
              <Plus size={12} /> Add Row
            </button>
          </div>
        </div>

        {/* ── Remarks (full row, same as other modals) ── */}
        <div className="space-y-3 min-w-0">
          <FormTextarea
            label="Remarks"
            value={form.remarks}
            onChange={(e) => handleInputChange("remarks", e.target.value)}
            placeholder="Dispatch notes, instructions, references…"
            rows={4}
          />
        </div>

        {/* ── Approval Toggle ── */}
        {showApproval ? (
          <div className={`p-3 rounded-xl border transition-all flex items-center justify-between ${form.approved ? "bg-emerald-600 border-emerald-700 shadow-sm" : "bg-slate-50 border-slate-200"}`}>
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${form.approved ? "bg-white/20 text-white" : "bg-slate-200 text-slate-500"}`}>
                <Shield size={16} />
              </div>
              <div>
                <p className={`text-xs font-bold ${form.approved ? "text-white" : "text-slate-700"}`}>Approval Status</p>
                <p className={`text-[9px] uppercase font-bold tracking-tight ${form.approved ? "text-emerald-100" : "text-slate-400"}`}>
                  {form.approved ? "Final & Locked" : "Draft Mode"}
                </p>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" checked={form.approved} onChange={(e) => handleInputChange("approved", e.target.checked)} className="sr-only peer" />
              <div className="w-10 h-5.5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-emerald-400" />
            </label>
          </div>
        ) : (
          <div className="p-3 bg-slate-50 rounded-lg border border-dashed border-slate-200 flex items-center gap-2">
            <AlertCircle size={16} className="text-slate-400" />
            <p className="text-[10px] text-slate-500 italic">Forwarding note will be marked as 'Pending' until authorized.</p>
          </div>
        )}

        <ModuleSopAcknowledgment
          ref={sopAckRef}
          key={`${open}-${sopPermissionType}-${editData?.fuid ?? "new"}`}
          moduleSlug="forwarding_note_master"
          permissionType={sopPermissionType}
          isOpen={open && formReady}
        />
        </>
        )}
      </div>
    </Drawer>
  );
}

