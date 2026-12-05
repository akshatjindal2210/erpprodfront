/**
 * Shared DataTable selection helpers — reuse on any list page.
 *
 * ── Recipes ──────────────────────────────────────────────────────────────
 *
 * 1) Copy + single cell focus (no multi ticks):
 *    <DataTable allowCopy selectedId={id} onSelect={setId} getRowId={…} />
 *
 * 2) Excel multi-select (cell drag / Shift / checkbox drag) + Ctrl+C rows:
 *    const sel = useDataTableMultiSelect();
 *    <DataTable
 *      allowCopy
 *      data={rows}
 *      getRowId={(r) => r.id}
 *      {...sel.dataTableProps}
 *    />
 *    // sel.selectedIds / sel.rowsFrom(rows) → toolbar Approve / Delete
 *
 * 3) Opt out of cell chrome (keep row checkboxes only):
 *    <DataTable multiSelect … enableCellSelection={false} />
 *
 * Behavior (built into DataTable):
 * - multiSelect=true  → cell range paints + syncs row ticks; Ctrl+C = checked rows
 *     (optional getCopyRows so select-all beyond the loaded chunk still copies)
 *     Ctrl+click on a data cell toggles the side checkbox; plain click still selects
 * - multiSelect=false → one cell + one row; no range drag
 */

import { useCallback, useMemo, useState } from "react";
import { parseCellCoordKey } from "@/platform/utils/list/dataTableCellSelection";

/** Normalize Set | array | null → unique id array (table order not preserved). */
export function normalizeIdList(selectedIds) {
  if (selectedIds instanceof Set) return [...selectedIds];
  if (Array.isArray(selectedIds)) return [...new Set(selectedIds)];
  return [];
}

export function selectionHasId(selectedIds, id) {
  if (id == null || id === "") return false;
  const key = String(id);
  if (selectedIds instanceof Set) {
    if (selectedIds.has(id) || selectedIds.has(key)) return true;
    for (const v of selectedIds) if (String(v) === key) return true;
    return false;
  }
  if (Array.isArray(selectedIds)) return selectedIds.some((v) => String(v) === key);
  return false;
}

/** Row ids covered by an Excel cell-range Set ("row,col" keys). */
export function rowIdsFromCellSet(cellSet, data, getId) {
  if (!cellSet?.size || !Array.isArray(data) || typeof getId !== "function") return [];
  const rowIdxs = new Set();
  for (const key of cellSet) {
    const { row } = parseCellCoordKey(key);
    if (Number.isFinite(row)) rowIdxs.add(row);
  }
  return [...rowIdxs]
    .sort((a, b) => a - b)
    .map((r) => (r >= 0 && r < data.length ? getId(data[r], r) : null))
    .filter((id) => id != null && id !== "");
}

export function emptyCheckboxDragState() {
  return {
    active: false,
    startIndex: -1,
    moved: false,
    suppressClick: false,
    startX: 0,
    startY: 0,
  };
}

/**
 * Drop-in multi-select state for any DataTable list.
 * Spread `dataTableProps` onto DataTable; use `selectedIds` / `rowsFrom` for actions.
 */
export function useDataTableMultiSelect() {
  const [selectedIds, setSelectedIds] = useState(() => []);
  const [selectedId, setSelectedId] = useState(null);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
    setSelectedId(null);
  }, []);

  const setSelectionIds = useCallback((ids) => {
    const next = normalizeIdList(ids);
    setSelectedIds(next);
    setSelectedId(next.length ? next[next.length - 1] : null);
  }, []);

  const toggleSelectedId = useCallback((id) => {
    setSelectedIds((prev) => {
      const key = String(id);
      const has = prev.some((v) => String(v) === key);
      const next = has ? prev.filter((v) => String(v) !== key) : [...prev, id];
      setSelectedId(next.length ? next[next.length - 1] : null);
      return next;
    });
  }, []);

  /** Resolve selected row objects from a row list (filtered / full). */
  const rowsFrom = useCallback(
    (rows, getId = (r) => r?.id) => {
      if (!selectedIds.length || !Array.isArray(rows)) return [];
      const byId = new Map(rows.map((r, i) => [String(getId(r, i)), r]));
      return selectedIds.map((id) => byId.get(String(id))).filter(Boolean);
    },
    [selectedIds]
  );

  const dataTableProps = useMemo(
    () => ({
      multiSelect: true,
      selectedId,
      selectedIds,
      onSelect: (id) => {
        if (id == null) clearSelection();
        else setSelectionIds([id]);
      },
      onToggleSelect: toggleSelectedId,
      onSelectIds: setSelectionIds,
    }),
    [selectedId, selectedIds, clearSelection, setSelectionIds, toggleSelectedId]
  );

  return {
    selectedId,
    selectedIds,
    setSelectedId,
    setSelectionIds,
    toggleSelectedId,
    clearSelection,
    rowsFrom,
    /** Spread onto <DataTable allowCopy … /> */
    dataTableProps,
  };
}
