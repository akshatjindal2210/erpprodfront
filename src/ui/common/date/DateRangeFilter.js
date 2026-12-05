"use client";
import { useState, useEffect, useMemo, useCallback } from "react";
import { RotateCcw, Send, SlidersHorizontal } from "lucide-react";
import FilterDateInput from "@/ui/common/date/FilterDateInput";
import ListPageSearchField, { listPageFilterLabelClass, LIST_PAGE_FILTER_VALUE_CLASS, LIST_PAGE_FILTER_FIELD_WRAP_CLASS, LIST_PAGE_FILTER_ACTION_BTN_CLASS, listPageFilterBoxClass } from "@/ui/common/list/ListPageSearchField";
import { CheckboxMultiFilter, TriggerSearchMultiFilter, LIST_FILTER_TYPES } from "@/ui/common/filters";
import { useMobileFilterStrip } from "@/ui/common/list/ListPageFilterStrip";
import { sortFilterOptionsAsc } from "@/platform/utils/form/sortSelectOptions";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import Drawer from "@/ui/primitives/Drawer";

const FILTER_ALL_ID = "__filter_all__";
const EMPTY_FILTERS = [];

function isAllFilterOption(opt) {
  if (opt == null || typeof opt !== "object") return false;
  const v = opt.value;
  if (v === "" || v == null) return true;
  if (String(v).trim().toLowerCase() === "all") return true;
  const label = String(opt.label ?? "").trim().toLowerCase();
  return label === "all" || label.startsWith("all ");
}

function isFilterValueActive(v) {
  if (v == null || v === "") return false;
  return String(v).trim().toLowerCase() !== "all";
}

function isCheckboxGroupActive(value, options = []) {
  if (!value || typeof value !== "object") return false;
  return options.some((opt) => {
    const k = String(opt.value);
    return value[opt.value] === false || value[k] === false;
  });
}

function resolveExtraFilterVariant(filter, { showInstantExtras = false } = {}) {
  // Explicit wins — "quick" = indigo (client), "server" = white (API)
  if (filter?.variant === "quick" || filter?.variant === "server") return filter.variant;
  if (showInstantExtras) return "quick";
  return "server";
}

function StaticSearchableFilter({
  filter,
  filterVariant,
  value,
  disabled,
  onValueChange,
}) {
  const options = useMemo(() => {
    const raw = Array.isArray(filter.options) ? filter.options : [];
    const mapOpt = (opt) => {
      const tone = opt?.tone && typeof opt.tone === "object" ? opt.tone : null;
      if (isAllFilterOption(opt)) {
        return {
          label: opt.label,
          value: FILTER_ALL_ID,
          rawValue: opt.value === undefined || opt.value === null ? "" : opt.value,
          tone,
        };
      }
      return {
        label: opt.label,
        value: String(opt.value),
        rawValue: opt.value,
        tone,
      };
    };
    /** Keep "All Users" / "All …" pinned at top — never sort into the middle. */
    const allRaw = raw.filter((opt) => isAllFilterOption(opt));
    const restRaw = raw.filter((opt) => !isAllFilterOption(opt));
    const rest = filter.preserveOrder ? restRaw : sortFilterOptionsAsc(restRaw);
    return [...allRaw.map(mapOpt), ...rest.map(mapOpt)];
  }, [filter.options, filter.preserveOrder]);

  const selectValue = useMemo(() => {
    if (value === "" || value == null || String(value).trim().toLowerCase() === "all") {
      return FILTER_ALL_ID;
    }
    return String(value);
  }, [value]);

  const hasAllOption = useMemo(
    () => options.some((opt) => opt.value === FILTER_ALL_ID),
    [options],
  );

  const fetchService = useCallback(
    async ({ search = "", page = 1, limit = 50 } = {}) => {
      const q = String(search || "").trim().toLowerCase();
      const allOpt = options.find((opt) => opt.value === FILTER_ALL_ID);
      const rest = options.filter((opt) => opt.value !== FILTER_ALL_ID);
      const matchedRest = q
        ? rest.filter((opt) => String(opt?.label ?? "").toLowerCase().includes(q))
        : rest;
      /** All … stays first when search is empty or label still matches. */
      const keepAll =
        allOpt && (!q || String(allOpt.label ?? "").toLowerCase().includes(q)) ? [allOpt] : [];
      const filtered = [...keepAll, ...matchedRest];
      const start = Math.max(0, (Number(page) - 1) * Number(limit || 50));
      const slice = filtered.slice(start, start + Number(limit || 50));
      return { data: slice, total: filtered.length };
    },
    [options],
  );

  const getByIdService = useCallback(
    async (id) => {
      if (id === undefined || id === null) return null;
      return options.find((opt) => String(opt.value) === String(id)) || null;
    },
    [options],
  );

  return (
    <SearchableSelect
      key={filter.key}
      variant="toolbar"
      filterVariant={filterVariant === "quick" ? "quick" : "server"}
      className="w-full min-w-0"
      label={filter.label}
      placeholder={filter.placeholder || `Search ${filter.label || ""}…`}
      value={selectValue}
      onChange={(id) => {
        if (id == null || id === "" || id === FILTER_ALL_ID) {
          const allOpt = options.find((o) => o.value === FILTER_ALL_ID);
          onValueChange(allOpt ? allOpt.rawValue : "");
          return;
        }
        const match = options.find((o) => String(o.value) === String(id));
        onValueChange(match ? match.rawValue : id);
      }}
      fetchService={fetchService}
      getByIdService={getByIdService}
      dataKey="value"
      labelKey="label"
      disabled={disabled}
      emptyMessage="No results found"
      clearSearchOnOpen={hasAllOption}
      getOptionStyle={(item) => item?.tone || undefined}
      getOptionClassName={(item) => (item?.tone ? "font-semibold" : undefined)}
    />
  );
}

function LazyApiSearchableFilter({
  filter,
  filterVariant,
  value,
  disabled,
  onValueChange,
}) {
  const dataKey = filter.dataKey || "value";
  const labelKey = filter.labelKey || "label";
  const subLabelKey = filter.subLabelKey || "";
  const selectValue = value === "" || value == null || String(value).trim().toLowerCase() === "all" ? "" : String(value);

  return (
    <SearchableSelect
      key={filter.key}
      variant="toolbar"
      filterVariant={filterVariant === "quick" ? "quick" : "server"}
      className="w-full min-w-0"
      label={filter.label}
      placeholder={filter.placeholder || `Search ${filter.label || ""}…`}
      value={selectValue || null}
      onChange={(id, item) => {
        if (id == null || id === "") {
          onValueChange("");
          return;
        }
        onValueChange(item?.rawValue ?? item?.[dataKey] ?? id);
      }}
      fetchService={filter.fetchService}
      getByIdService={filter.getByIdService}
      dataKey={dataKey}
      labelKey={labelKey}
      subLabelKey={subLabelKey}
      disabled={disabled}
      emptyMessage={filter.emptyMessage || "No results found"}
      clearSearchOnOpen
      preserveApiOrder={Boolean(filter.preserveOrder)}
      resolvedOption={filter.resolvedOption}
    />
  );
}

export default function DateRangeFilter({
  fromDate: externalFromDate,
  toDate: externalToDate,
  onApply,
  onReset,
  showDate = true,
  extraFilters = [],
  /**
   * Secondary filters (e.g. Status / Priority / Category) — opened via a side panel
   * so the main strip stays focused on search + primary scopes.
   */
  moreFilters = [],
  moreFiltersTitle = "More filters",
  /** When true with no date pickers: extra dropdowns apply on change and Reset/Search are hidden. */
  instantClientExtras = false,
  /** When true (with date pickers): all extras call onApply on change. Quick (tinted) extras always apply on change. */
  applyExtrasOnChange = false,
  /**
   * When false, hide Search — From/To then apply on change (no Search click).
   * Reset remains. Extras use applyExtrasOnChange.
   */
  showSearchButton = true,
  searchValue,
  onSearchChange,
  onSearchEnter,
  /** When false, Enter in the search field does not run Apply (client-side search only). */
  applyOnSearchEnter = true,
  searchPlaceholder = "Search...",
  searchLabel = "Search",
  /**
   * `quick` = indigo — filters rows already loaded (default for CL / list pages).
   * `server` = white — only when Search hits API / DB.
   */
  searchVariant = "quick",
  /** Optional desktop width for the search field (default md:w-[16rem]). */
  searchFieldClassName = "",
  /** Optional desktop width for From/To date fields (default md:w-[10.5rem]). */
  dateFieldClassName = "",
  minDate,
  maxDate,
  /** Extra dropdown keys rendered before From/To date (e.g. month). */
  extraFiltersBeforeDate = [],
  /** When true, date pickers are visible but not editable (e.g. journey search mode). */
  dateDisabled = false,
  /** Called when an extra dropdown value changes (before Search). */
  onExtraFilterChange,
  /** Live quick search only — hide Reset / Search (e.g. RM Store In Unassigned, QC Pending). */
  quickSearchOnly = false,
}) {
  const [localFrom, setLocalFrom] = useState(externalFromDate || "");
  const [localTo, setLocalTo] = useState(externalToDate || "");
  const [localExtras, setLocalExtras] = useState({});
  const [moreOpen, setMoreOpen] = useState(false);
  const mobileFilterStrip = useMobileFilterStrip();

  const primaryFilters = Array.isArray(extraFilters) ? extraFilters : EMPTY_FILTERS;
  const secondaryFilters = Array.isArray(moreFilters) ? moreFilters : EMPTY_FILTERS;
  const allDropdownFilters = useMemo(
    () => [...primaryFilters, ...secondaryFilters],
    [primaryFilters, secondaryFilters],
  );

  const extraFilterCount = primaryFilters.length + secondaryFilters.length;
  const isExtraFilterActive = (f) => {
    const v = localExtras[f.key] ?? f.value;
    if (f.type === LIST_FILTER_TYPES.CHECKBOX_MULTI || f.type === LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI) {
      return isCheckboxGroupActive(v, f.options);
    }
    return isFilterValueActive(v);
  };

  const moreActiveCount = secondaryFilters.filter((f) => isExtraFilterActive(f)).length;
  const showInstantExtras = Boolean(instantClientExtras && !showDate);
  const allowSearchButton = showSearchButton !== false;
  const isQuickSearch = searchVariant === "quick";
  const hasSearchField = onSearchChange !== undefined;

  const extraFilterVariantContext = useMemo(
    () => ({ showInstantExtras }),
    [showInstantExtras],
  );
  const getExtraFilterVariant = useCallback(
    (filter) => resolveExtraFilterVariant(filter, extraFilterVariantContext),
    [extraFilterVariantContext],
  );
  /** Date ranges or server-backed extra filters keep Apply/Reset; client-only extras do not. */
  const showActionButtons = Boolean(showDate) || (extraFilterCount > 0 && !showInstantExtras);
  /**
   * Action row: hide entirely for instantClientExtras or quickSearchOnly.
   * Otherwise show Reset whenever there are dates/extras/search; Search when allowSearchButton.
   */
  const showResetButton = quickSearchOnly
    ? false
    : !showInstantExtras &&
      (showActionButtons || hasSearchField || (!allowSearchButton && typeof onReset === "function"));
  const showSearchAction = quickSearchOnly
    ? false
    : !showInstantExtras && allowSearchButton && (showActionButtons || hasSearchField);
  const showActionsColumn = secondaryFilters.length > 0 || showResetButton || showSearchAction;
  /** Dates apply on change only when Search is hidden. */
  const applyDatesOnChange = Boolean(showDate && !allowSearchButton);

  useEffect(() => {
    setLocalFrom((prev) => {
      const next = externalFromDate || "";
      return prev === next ? prev : next;
    });
    setLocalTo((prev) => {
      const next = externalToDate || "";
      return prev === next ? prev : next;
    });
  }, [externalFromDate, externalToDate]);

  useEffect(() => {
    if (allDropdownFilters.length === 0) return;
    setLocalExtras((prev) => {
      let changed = false;
      const next = { ...prev };
      allDropdownFilters.forEach((f) => {
        if (f.type === "text" || !f.key) return;
        if (f.value !== undefined && f.value !== null && prev[f.key] !== f.value) {
          next[f.key] = f.value;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [allDropdownFilters]);

  const emitApply = (patch = {}, { searchSubmit = false } = {}) => {
    onApply?.({
      fromDate: localFrom,
      toDate: localTo,
      ...localExtras,
      ...patch,
      ...(searchSubmit ? { searchSubmit: true } : {}),
    });
  };

  const handleApply = () => {
    emitApply({}, { searchSubmit: true });
    mobileFilterStrip?.collapseMobile?.();
    setMoreOpen(false);
  };

  const handleInternalReset = () => {
    setLocalFrom(externalFromDate || "");
    setLocalTo(externalToDate || "");
    setLocalExtras({});
    onReset?.();
    mobileFilterStrip?.collapseMobile?.();
    setMoreOpen(false);
  };

  const applyExtraValue = (filter, v) => {
    if (filter.disabled) return;
    const nextExtras = { ...localExtras, [filter.key]: v };
    setLocalExtras(nextExtras);
    onExtraFilterChange?.(filter.key, v, nextExtras);
    const variant = getExtraFilterVariant(filter);
    // quick (tinted) = instant client; server (white) waits for Search unless applyExtrasOnChange.
    if (showInstantExtras || applyExtrasOnChange) {
      onApply?.({ fromDate: externalFromDate || "", toDate: externalToDate || "", ...nextExtras });
      if (showInstantExtras) mobileFilterStrip?.collapseMobile?.();
      return;
    }
    if (variant === "quick" && filter.key) {
      onApply?.({ fromDate: externalFromDate || "", toDate: externalToDate || "", [filter.key]: v });
    }
  };

  const clearMoreFilters = () => {
    const cleared = { ...localExtras };
    secondaryFilters.forEach((f) => {
      if (!f.key) return;
      const allOpt = (f.options || []).find((o) => isAllFilterOption(o));
      cleared[f.key] = allOpt ? (allOpt.value === undefined || allOpt.value === null ? "" : allOpt.value) : "All";
    });
    setLocalExtras(cleared);
    if (showInstantExtras || applyExtrasOnChange) {
      onApply?.({ fromDate: externalFromDate || "", toDate: externalToDate || "", ...cleared });
    }
  };

  /** Phone: two columns. Desktop: flex so short filters stay compact and the next control sits beside them. */
  const filterGridClass =
    "flex w-full min-w-0 flex-wrap items-end gap-x-1.5 gap-y-1 max-md:[&>*]:basis-[calc(50%-0.375rem)] max-md:[&>*]:grow md:gap-x-2.5 md:gap-y-2";

  const actionsLabelSpacer = (
    <span
      className={`${listPageFilterLabelClass("server")} max-md:hidden block min-h-[0.875rem] md:min-h-[1.125rem] shrink-0 select-none leading-tight opacity-0`}
      aria-hidden
    >
      {"\u00a0"}
    </span>
  );

  const beforeDateKeys = new Set((Array.isArray(extraFiltersBeforeDate) ? extraFiltersBeforeDate : []).map(String));
  const filtersBeforeDate = primaryFilters.filter((f) => beforeDateKeys.has(f.key));
  const filtersAfterDate = primaryFilters.filter((f) => !beforeDateKeys.has(f.key));

  const renderExtraFilter = (filter, index, { stacked = false } = {}) =>
    filter.type === LIST_FILTER_TYPES.CHECKBOX_MULTI ||
    filter.type === LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI ? (
      <div
        key={index}
        className={`${LIST_PAGE_FILTER_FIELD_WRAP_CLASS} ${
          stacked
            ? "w-full min-w-0"
            : filter.className || "md:min-w-[11rem] md:max-w-[13rem]"
        }`.trim()}
      >
        {filter.type === LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI ? (
          <TriggerSearchMultiFilter
            label={filter.label}
            options={filter.options}
            value={localExtras[filter.key] ?? filter.value ?? {}}
            allLabel={filter.allLabel}
            searchPlaceholder={filter.searchPlaceholder || "Search…"}
            variant={getExtraFilterVariant(filter)}
            disabled={Boolean(filter.disabled)}
            stacked={stacked}
            onChange={(v) => applyExtraValue(filter, v)}
          />
        ) : (
          <CheckboxMultiFilter
            label={filter.label}
            options={filter.options}
            value={localExtras[filter.key] ?? filter.value ?? {}}
            allLabel={filter.allLabel}
            searchable={filter.searchable !== false}
            searchPlaceholder={filter.searchPlaceholder || "Search…"}
            variant={getExtraFilterVariant(filter)}
            disabled={Boolean(filter.disabled)}
            stacked={stacked}
            onChange={(v) => applyExtraValue(filter, v)}
          />
        )}
      </div>
    ) : filter.type === "text" ? (
      <div key={index} className={stacked ? "w-full min-w-0" : "min-w-0"}>
        <ListPageSearchField
          label={filter.label}
          placeholder={filter.placeholder ?? ""}
          value={filter.value}
          onChange={filter.onChange}
          variant={filter.variant || getExtraFilterVariant(filter)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              filter.onEnter?.();
              handleApply();
            }
          }}
          containerClassName="w-full min-w-0 space-y-0 md:space-y-1"
        />
      </div>
    ) : filter.searchable && typeof filter.fetchService === "function" ? (
      <div
        key={index}
        className={`${LIST_PAGE_FILTER_FIELD_WRAP_CLASS} ${
          stacked
            ? "w-full min-w-0"
            : filter.className || "md:min-w-[12rem] md:flex-1 md:max-w-[16rem]"
        }`.trim()}
      >
        <LazyApiSearchableFilter
          filter={filter}
          filterVariant={getExtraFilterVariant(filter)}
          value={localExtras[filter.key] ?? filter.value ?? ""}
          disabled={Boolean(filter.disabled)}
          onValueChange={(v) => applyExtraValue(filter, v)}
        />
      </div>
    ) : filter.searchable ? (
      <div
        key={index}
        className={`${LIST_PAGE_FILTER_FIELD_WRAP_CLASS} ${
          stacked
            ? "w-full min-w-0"
            : filter.className || "md:min-w-[12rem] md:flex-1 md:max-w-[16rem]"
        }`.trim()}
      >
        <StaticSearchableFilter
          filter={filter}
          filterVariant={getExtraFilterVariant(filter)}
          value={localExtras[filter.key] ?? filter.value ?? ""}
          disabled={Boolean(filter.disabled)}
          onValueChange={(v) => applyExtraValue(filter, v)}
        />
      </div>
    ) : (
      (() => {
        const selectValue = localExtras[filter.key] ?? filter.value ?? "";
        const selectedOpt = (filter.options || []).find((opt) => String(opt.value) === String(selectValue));
        const selectedTone =
          selectedOpt?.tone && typeof selectedOpt.tone === "object" ? selectedOpt.tone : null;
        const boxClass = listPageFilterBoxClass(getExtraFilterVariant(filter));
        return (
          <div
            key={index}
            className={`${LIST_PAGE_FILTER_FIELD_WRAP_CLASS} ${
              stacked
                ? "w-full min-w-0"
                : filter.className || "md:min-w-[10.5rem] md:flex-1 md:max-w-[14rem]"
            }`.trim()}
          >
            <label className={`${listPageFilterLabelClass(getExtraFilterVariant(filter))} ${stacked ? "" : "max-md:hidden"}`}>
              {filter.label}
            </label>
            <select
              value={selectValue}
              disabled={Boolean(filter.disabled)}
              onChange={(e) => applyExtraValue(filter, e.target.value)}
              className={`${
                [
                  selectedTone?.backgroundColor ? boxClass.replace(/\bbg-\S+/g, "").trim() : boxClass,
                  LIST_PAGE_FILTER_VALUE_CLASS,
                  "cursor-pointer appearance-none outline-none pr-7 md:pr-8",
                ].join(" ")
              }${filter.disabled ? " opacity-50 cursor-not-allowed" : ""}`}
              style={{
                ...(selectedTone || {}),
                backgroundImage:
                  'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' fill=\'none\' viewBox=\'0 0 24 24\' stroke=\'%2364748b\'%3E%3Cpath stroke-linecap=\'round\' stroke-linejoin=\'round\' stroke-width=\'2\' d=\'M19 9l-7 7-7-7\'/%3E%3C/svg%3E")',
                backgroundRepeat: "no-repeat",
                backgroundPosition: "right 0.5rem center",
                backgroundSize: "0.875rem",
              }}
            >
              {(filter.preserveOrder ? filter.options : sortFilterOptionsAsc(filter.options)).map((opt) => (
                <option key={String(opt.value)} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        );
      })()
    );

  return (
    <>
      <div className={filterGridClass}>
        {onSearchChange !== undefined && (
          <div className={`min-w-0 w-full max-md:basis-full md:shrink-0 md:grow-0 ${searchFieldClassName || "md:w-[16rem]"}`.trim()}>
            <ListPageSearchField
              label={searchLabel}
              placeholder={searchPlaceholder}
              value={searchValue}
              onChange={onSearchChange}
              variant={searchVariant === "quick" ? "quick" : "server"}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (applyOnSearchEnter) handleApply();
                  onSearchEnter?.();
                }
              }}
              containerClassName="w-full min-w-0 space-y-0 md:space-y-1"
            />
          </div>
        )}

        {filtersBeforeDate.map((filter, index) => renderExtraFilter(filter, `before-${index}`))}

        {showDate && (
          <>
            <div className={`${dateFieldClassName || "md:w-[10.5rem]"} md:shrink-0 ${dateDisabled ? "pointer-events-none opacity-50" : ""}`.trim()}>
              <FilterDateInput
                label="From Date"
                variant={applyDatesOnChange ? "quick" : "server"}
                valueYmd={localFrom}
                onChangeYmd={(v) => {
                  setLocalFrom(v);
                  if (applyDatesOnChange) emitApply({ fromDate: v, toDate: localTo });
                }}
                disabled={dateDisabled}
                minYmd={minDate}
                maxYmd={localTo || maxDate}
                onEnter={allowSearchButton ? handleApply : undefined}
                aria-label="From date"
              />
            </div>

            <div className={`${dateFieldClassName || "md:w-[10.5rem]"} md:shrink-0 ${dateDisabled ? "pointer-events-none opacity-50" : ""}`.trim()}>
              <FilterDateInput
                label="To Date"
                variant={applyDatesOnChange ? "quick" : "server"}
                valueYmd={localTo}
                onChangeYmd={(v) => {
                  setLocalTo(v);
                  if (applyDatesOnChange) emitApply({ fromDate: localFrom, toDate: v });
                }}
                disabled={dateDisabled}
                minYmd={localFrom || minDate}
                maxYmd={maxDate}
                onEnter={allowSearchButton ? handleApply : undefined}
                aria-label="To date"
              />
            </div>
          </>
        )}

        {filtersAfterDate.map((filter, index) => renderExtraFilter(filter, `after-${index}`))}

        {showActionsColumn && (
          <div className={`${LIST_PAGE_FILTER_FIELD_WRAP_CLASS} max-md:basis-full md:w-auto md:shrink-0 md:grow-0`}>
            {actionsLabelSpacer}
            <div className="flex min-h-8 md:min-h-9 flex-row flex-nowrap gap-1 md:gap-2">
              {secondaryFilters.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setMoreOpen(true)}
                  className={`${LIST_PAGE_FILTER_ACTION_BTN_CLASS} border ${
                    moreActiveCount > 0
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                      : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                  aria-expanded={moreOpen}
                  title="More filters: status, priority, category"
                >
                  <SlidersHorizontal size={12} className="md:hidden shrink-0" />
                  <SlidersHorizontal size={14} className="hidden md:block shrink-0" />
                  More
                  {moreActiveCount > 0 ? (
                    <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-indigo-600 px-1 text-[9px] font-black text-white">
                      {moreActiveCount}
                    </span>
                  ) : null}
                </button>
              ) : null}
              {showResetButton ? (
                <>
                  <button
                    type="button"
                    onClick={handleInternalReset}
                    className={`${LIST_PAGE_FILTER_ACTION_BTN_CLASS} border border-slate-300 bg-white text-slate-600 hover:bg-slate-50${showSearchAction ? "" : " flex-1"}`}
                  >
                    <RotateCcw size={12} className="md:hidden" />
                    <RotateCcw size={14} className="hidden md:block" />
                    Reset
                  </button>
                  {showSearchAction ? (
                    <button
                      type="button"
                      onClick={handleApply}
                      className={`${LIST_PAGE_FILTER_ACTION_BTN_CLASS} bg-slate-800 text-white shadow-sm hover:bg-black`}
                    >
                      <Send size={12} className="md:hidden" />
                      <Send size={14} className="hidden md:block" />
                      Search
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {secondaryFilters.length > 0 && (
        <Drawer
          isOpen={moreOpen}
          onClose={() => setMoreOpen(false)}
          onSubmit={handleApply}
          title={moreFiltersTitle}
          maxWidth="max-w-sm"
          footer={
            <div className="flex w-full items-center gap-2">
              <button
                type="button"
                onClick={clearMoreFilters}
                disabled={moreActiveCount === 0}
                className={`${LIST_PAGE_FILTER_ACTION_BTN_CLASS} flex-1 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none`}
              >
                <RotateCcw size={14} />
                Clear
              </button>
              <button
                type="button"
                onClick={handleApply}
                className={`${LIST_PAGE_FILTER_ACTION_BTN_CLASS} flex-1 bg-slate-800 text-white hover:bg-black`}
              >
                <Send size={14} />
                {showSearchAction ? "Apply" : "Done"}
              </button>
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            {secondaryFilters.map((filter, index) =>
              renderExtraFilter(filter, `more-${index}`, { stacked: true }),
            )}
          </div>
        </Drawer>
      )}
    </>
  );
}
