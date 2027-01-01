"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import { LIST_FILTER_TYPES } from "@/ui/common/filters";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import { STATUS_FILTER_OPEN, STATUS_FILTER_OPTIONS } from "@/apps/production/modules/job-card-board/board";

/** URL sentinel: every checkbox unchecked (show nothing). All selected → omit param. */
export const FILTER_NONE = "__none__";

function parseCsvIds(raw) {
  if (!raw) return [];
  return String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** All selected → []; none selected → [FILTER_NONE]; else selected ids. */
export function checkboxToIds(value, options) {
  if (!options.length) return [];
  const selected = options
    .filter((o) => {
      const v = value?.[o.value];
      if (v !== undefined) return v !== false;
      const s = value?.[String(o.value)];
      if (s !== undefined) return s !== false;
      return !value || Object.keys(value).length === 0;
    })
    .map((o) => String(o.value));
  if (selected.length === options.length) return [];
  if (selected.length === 0) return [FILTER_NONE];
  return selected;
}

export function idsToCheckbox(ids, options) {
  if (!ids.length) return Object.fromEntries(options.map((o) => [String(o.value), true]));
  if (ids.length === 1 && ids[0] === FILTER_NONE) {
    return Object.fromEntries(options.map((o) => [String(o.value), false]));
  }
  const set = new Set(ids.map(String));
  return Object.fromEntries(options.map((o) => [String(o.value), set.has(String(o.value))]));
}

/** Default open (no Complete) → URL omit []. All 5 / partial → CSV. None → __none__. */
function statusCheckboxToIds(value, options) {
  if (!options.length) return [];
  const selected = options
    .filter((o) => {
      const v = value?.[o.value];
      if (v !== undefined) return v !== false;
      const s = value?.[String(o.value)];
      if (s !== undefined) return s !== false;
      return false;
    })
    .map((o) => String(o.value));
  if (selected.length === 0) return [FILTER_NONE];
  const openOnly =
    selected.length === STATUS_FILTER_OPEN.length &&
    STATUS_FILTER_OPEN.every((s) => selected.includes(s)) &&
    !selected.includes("Complete");
  if (openOnly) return [];
  return selected;
}

/** [] = default open (Complete off). __none__ = none. Else exact set. */
function statusIdsToCheckbox(ids, options) {
  if (!ids.length) {
    const open = new Set(STATUS_FILTER_OPEN.map(String));
    return Object.fromEntries(options.map((o) => [String(o.value), open.has(String(o.value))]));
  }
  if (ids.length === 1 && ids[0] === FILTER_NONE) {
    return Object.fromEntries(options.map((o) => [String(o.value), false]));
  }
  if (ids.length === 1 && ids[0] === "all") {
    const open = new Set(STATUS_FILTER_OPEN.map(String));
    return Object.fromEntries(options.map((o) => [String(o.value), open.has(String(o.value))]));
  }
  const set = new Set(ids.map(String));
  return Object.fromEntries(options.map((o) => [String(o.value), set.has(String(o.value))]));
}

export function useProductionFilterIds() {
  const searchParams = useSearchParams();
  const process = searchParams.get("process") || "";
  const machine = searchParams.get("machine") || "";
  const shift = searchParams.get("shift") || "";
  const status = searchParams.get("status") || "";
  const loadOnly = searchParams.get("load_only") === "1";
  return useMemo(() => {
    const rawStatus = parseCsvIds(status);
    /** Old bookmark ?status=all → same as default open (no param). */
    const statusIds = rawStatus.length === 1 && rawStatus[0] === "all" ? [] : rawStatus;
    return {
      processIds: parseCsvIds(process),
      machineIds: parseCsvIds(machine),
      shiftIds: parseCsvIds(shift),
      statusIds,
      loadOnly,
    };
  }, [process, machine, shift, status, loadOnly]);
}

/**
 * Shared filters for Board, Calendar, Planning Table.
 * URL: ?process=1,2&machine=3,4&status=Running,Hold&shift=1,2
 * Status (Board only): default open = Pending/Planning/Running/Hold (Complete off).
 */
export default function ProductionFilters({
  processOptions = [],
  machineOptions = [],
  search = "",
  onSearchChange,
  searchLabel = "Search",
  searchPlaceholder = "Search job card, item, process…",
  statusOptions = STATUS_FILTER_OPTIONS,
  /** Board only — Status multi-select (Calendar hides; no status filter there). */
  showStatusFilter = true,
  /** Calendar only — show Shift multi-select */
  showShiftFilter = false,
  /** Settings → Shifts codes (empty = hide shift filter). */
  shifts = [],
  /** Planning Table — plan start From/To (IMS server filter) */
  showDate = false,
  fromDate = "",
  toDate = "",
  minDate = "",
  maxDate = "",
  onDateChange,
  onDateReset,
  /** Card Board Pending tab — View: Pending | Report (Bin Manage style). */
  pageView = null,
  pageViewOptions = null,
  onPageViewChange,
  /** Board / Calendar — All machines | Load only switch while a Process filter is set. */
  showLoadOnlyToggle = false,
  /** Board — process-level load chips for the cards now on screen. */
  loadChips = [],
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const processIds = useMemo(() => parseCsvIds(searchParams.get("process")), [searchParams]);
  const machineIds = useMemo(() => parseCsvIds(searchParams.get("machine")), [searchParams]);
  const shiftIds = useMemo(() => parseCsvIds(searchParams.get("shift")), [searchParams]);
  const statusIds = useMemo(() => {
    const raw = parseCsvIds(searchParams.get("status"));
    if (raw.length === 1 && raw[0] === "all") return [];
    return raw;
  }, [searchParams]);

  const shiftOptions = useMemo(
    () =>
      (Array.isArray(shifts) ? shifts : []).map((s) => ({
        label: s.code || s.label || s.short || String(s.id),
        value: String(s.id),
      })),
    [shifts]
  );

  const statusOpts = statusOptions?.length ? statusOptions : STATUS_FILTER_OPTIONS;
  const processValue = useMemo(() => idsToCheckbox(processIds, processOptions), [processIds, processOptions]);
  const machineValue = useMemo(() => idsToCheckbox(machineIds, machineOptions), [machineIds, machineOptions]);
  const shiftValue = useMemo(() => idsToCheckbox(shiftIds, shiftOptions), [shiftIds, shiftOptions]);
  const statusValue = useMemo(() => statusIdsToCheckbox(statusIds, statusOpts), [statusIds, statusOpts]);

  const writeParams = useCallback(
    (nextProcessIds, nextMachineIds, nextStatusIds, nextShiftIds) => {
      const q = new URLSearchParams(searchParams.toString());
      if (nextProcessIds.length) q.set("process", nextProcessIds.join(","));
      else q.delete("process");
      if (nextMachineIds.length) q.set("machine", nextMachineIds.join(","));
      else q.delete("machine");
      if (showStatusFilter) {
        if (nextStatusIds?.length) q.set("status", nextStatusIds.join(","));
        else q.delete("status");
      }
      if (showShiftFilter && nextShiftIds?.length) q.set("shift", nextShiftIds.join(","));
      else q.delete("shift");
      const qs = q.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams, showShiftFilter, showStatusFilter]
  );

  const extraFilters = useMemo(() => {
    const list = [];
    if (pageView != null && Array.isArray(pageViewOptions) && pageViewOptions.length) {
      list.push({
        label: "View",
        key: "pageView",
        value: pageView,
        options: pageViewOptions,
        preserveOrder: true,
        variant: "quick",
        className: "md:min-w-[9rem] md:max-w-[11rem]",
      });
    }
    if (showStatusFilter) {
      list.push({
        type: LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI,
        key: "statusIncludes",
        label: "Status",
        variant: "quick",
        options: statusOpts,
        value: statusValue,
        allLabel: "All statuses",
        className: "md:min-w-[10rem] md:max-w-[14rem]",
      });
    }
    /** Always show Process + Machine multi-select (same UI as each other). */
    list.push({
      type: LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI,
      key: "processIncludes",
      label: "Process",
      variant: "quick",
      options: processOptions,
      value: processValue,
      allLabel: "All processes",
      className: "md:min-w-[12rem] md:max-w-[16rem]",
    });
    list.push({
      type: LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI,
      key: "machineIncludes",
      label: "Machine",
      variant: "quick",
      options: machineOptions,
      value: machineValue,
      allLabel: "All machines",
      className: "md:min-w-[12rem] md:max-w-[16rem]",
    });
    if (showShiftFilter && shiftOptions.length) {
      list.push({
        type: LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI,
        key: "shiftIncludes",
        label: "Shift",
        variant: "quick",
        options: shiftOptions,
        value: shiftValue,
        allLabel: "All shifts",
        className: "md:min-w-[9rem] md:max-w-[11rem]",
      });
    }
    return list;
  }, [
    pageView,
    pageViewOptions,
    showStatusFilter,
    statusOpts,
    statusValue,
    processOptions,
    machineOptions,
    processValue,
    machineValue,
    showShiftFilter,
    shiftOptions,
    shiftValue,
  ]);

  const activeChips = useMemo(() => {
    const chips = [];
    if (showStatusFilter && statusIds.length) {
      const isNone = statusIds.length === 1 && statusIds[0] === FILTER_NONE;
      const names = isNone
        ? ["None"]
        : statusIds
            .map((id) => statusOpts.find((o) => String(o.value) === String(id))?.label || id)
            .slice(0, 2);
      const extra = !isNone && statusIds.length > 2 ? ` +${statusIds.length - 2}` : "";
      chips.push({
        key: "status",
        label: `Status: ${names.join(", ")}${extra}`,
        clear: () => writeParams(processIds, machineIds, [], shiftIds),
      });
    }
    if (processIds.length) {
      const isNone = processIds.length === 1 && processIds[0] === FILTER_NONE;
      const names = isNone
        ? ["None"]
        : processIds
            .map((id) => processOptions.find((o) => String(o.value) === String(id))?.label || id)
            .slice(0, 2);
      const extra = !isNone && processIds.length > 2 ? ` +${processIds.length - 2}` : "";
      chips.push({
        key: "process",
        label: `Process: ${names.join(", ")}${extra}`,
        clear: () => writeParams([], machineIds, statusIds, shiftIds),
      });
    }
    if (machineIds.length) {
      const isNone = machineIds.length === 1 && machineIds[0] === FILTER_NONE;
      const names = isNone
        ? ["None"]
        : machineIds
            .map((id) => machineOptions.find((o) => String(o.value) === String(id))?.label || id)
            .slice(0, 2);
      const extra = !isNone && machineIds.length > 2 ? ` +${machineIds.length - 2}` : "";
      chips.push({
        key: "machine",
        label: `Machine: ${names.join(", ")}${extra}`,
        clear: () => writeParams(processIds, [], statusIds, shiftIds),
      });
    }
    if (showShiftFilter && shiftIds.length) {
      const isNone = shiftIds.length === 1 && shiftIds[0] === FILTER_NONE;
      chips.push({
        key: "shift",
        label: isNone ? "Shift: None" : `Shift: ${shiftIds.map((id) => `S${id}`).join(", ")}`,
        clear: () => writeParams(processIds, machineIds, statusIds, []),
      });
    }
    // Date stays in From/To only (IMS) — do not chip it under Active.
    if (search.trim()) {
      chips.push({
        key: "search",
        label: `Search: “${search.trim().slice(0, 24)}${search.trim().length > 24 ? "…" : ""}”`,
        clear: () => onSearchChange?.(""),
      });
    }
    return chips;
  }, [
    statusIds,
    processIds,
    machineIds,
    shiftIds,
    search,
    statusOpts,
    processOptions,
    machineOptions,
    showStatusFilter,
    showShiftFilter,
    onSearchChange,
    writeParams,
  ]);

  const loadOnly = searchParams.get("load_only") === "1";
  const setLoadOnly = (on) => {
    const q = new URLSearchParams(searchParams.toString());
    if (on) q.set("load_only", "1");
    else q.delete("load_only");
    router.replace(`${pathname}?${q}`, { scroll: false });
  };

  const clearAll = () => {
    onSearchChange?.("");
    writeParams([], [], [], []);
    if (showDate) {
      if (onDateReset) onDateReset();
      else onDateChange?.("", "");
    }
  };

  return (
    <div className="border-b border-slate-200 bg-white">
      <ListPageFilterStrip>
        <DateRangeFilter
          showDate={showDate}
          fromDate={showDate ? fromDate : ""}
          toDate={showDate ? toDate : ""}
          minDate={showDate ? minDate || undefined : undefined}
          maxDate={showDate ? maxDate || undefined : undefined}
          instantClientExtras={!showDate}
          applyExtrasOnChange={showDate}
          /* Dates: Search button hits API. Typed search = quick (indigo) on loaded rows. */
          showSearchButton={showDate}
          applyOnSearchEnter={false}
          searchVariant="quick"
          searchValue={search}
          onSearchChange={onSearchChange}
          searchPlaceholder={searchPlaceholder}
          searchLabel={searchLabel}
          extraFilters={extraFilters}
          onExtraFilterChange={(key, value) => {
            if (key === "pageView") onPageViewChange?.(value);
          }}
          onApply={(data) => {
            if (data?.pageView != null) onPageViewChange?.(data.pageView);
            const nextStatusIds = showStatusFilter
              ? statusCheckboxToIds(data.statusIncludes ?? statusValue, statusOpts)
              : [];
            if (showDate) {
              onDateChange?.(String(data.fromDate || "").slice(0, 10), String(data.toDate || "").slice(0, 10));
            }
            writeParams(
              checkboxToIds(data.processIncludes ?? processValue, processOptions),
              checkboxToIds(data.machineIncludes ?? machineValue, machineOptions),
              nextStatusIds,
              showShiftFilter ? checkboxToIds(data.shiftIncludes ?? shiftValue, shiftOptions) : []
            );
          }}
          onReset={clearAll}
        />
      </ListPageFilterStrip>

      {activeChips.length || loadChips.length ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 bg-slate-50/80 px-2.5 py-1.5">
          <span className="text-[8px] font-black uppercase tracking-wide text-slate-400">Active</span>
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.clear}
              className="inline-flex max-w-[16rem] items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-800 hover:bg-indigo-100"
              title="Clear this filter"
            >
              <span className="truncate">{chip.label}</span>
              <X size={10} className="shrink-0 opacity-70" />
            </button>
          ))}
          {loadChips.map((chip) => {
            const oneProcess = processIds.length === 1 && processIds[0] !== FILTER_NONE;
            return (
              <span
                key={chip.key}
                className="inline-flex max-w-[22rem] items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800"
                title={`${chip.name} · ${chip.hoursText} · ${chip.shiftsText}. Total load of this process on the board.`}
              >
                <span>{oneProcess ? "Load:" : `${chip.name}:`}</span>
                <span className="font-black tabular-nums text-emerald-950">{chip.hoursText}</span>
                <span className="text-emerald-400">·</span>
                <span className="font-black tabular-nums text-emerald-950">{chip.shiftsText}</span>
              </span>
            );
          })}
          {showLoadOnlyToggle && processIds.length && processIds[0] !== FILTER_NONE ? (
            <div className="ml-1 inline-flex overflow-hidden rounded border border-slate-300 bg-white text-[9px] font-bold uppercase tracking-wide">
              {[["All machines", false], ["Load only", true]].map(([label, value]) => (
                <button
                  key={label}
                  type="button"
                  title={value ? "Only machines planned on job cards" : "Every machine of the selected process"}
                  aria-pressed={loadOnly === value}
                  onClick={() => setLoadOnly(value)}
                  className={`px-1.5 py-0.5 uppercase ${loadOnly === value ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            className="ml-auto text-[9px] font-bold uppercase tracking-wide text-slate-500 hover:text-rose-600"
            onClick={clearAll}
          >
            Clear all
          </button>
        </div>
      ) : null}
    </div>
  );
}
