"use client";
import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Loader2, Search, X, AlertCircle, CheckCircle2 } from "lucide-react";
import { FORM_ERROR_CLASS, FORM_HINT_CLASS, FORM_LABEL_CLASS } from "@/ui/common/Constants";
import { listPageFilterLabelClass, LIST_PAGE_FILTER_VALUE_CLASS, listPageFilterBoxClass } from "@/ui/common/list/ListPageSearchField";
import { sortSelectRowsAsc } from "@/platform/utils/form/sortSelectOptions";

const PAGE_SIZE = 50;

/** Keep the portal list on the field: same left edge, just under or just above the field. */
function searchableSelectDropdownPlace({
  triggerLeft = 0,
  triggerTop = 0,
  triggerBottom = 0,
  triggerWidth = 0,
  viewportWidth = 0,
  viewportHeight = 0,
  margin = 8,
  gap = 4,
  minBelow = 180,
} = {}) {
  const maxW = Math.max(0, Number(viewportWidth) - margin * 2);
  let width = Math.min(Number(triggerWidth) || 0, maxW);
  let left = Number(triggerLeft) || 0;
  const maxLeft = Math.max(margin, Number(viewportWidth) - margin - width);
  if (left > maxLeft) left = maxLeft;
  if (left < margin) left = margin;

  const spaceBelow = Number(viewportHeight) - Number(triggerBottom) - margin;
  const spaceAbove = Number(triggerTop) - margin;
  const openUp = spaceBelow < minBelow && spaceAbove > spaceBelow;
  return {
    width,
    left,
    openUp,
    top: openUp ? null : Number(triggerBottom) + gap,
    bottom: openUp ? Number(viewportHeight) - Number(triggerTop) + gap : null,
    room: (openUp ? spaceAbove : spaceBelow) - gap,
  };
}

/** Default chip next to an option label (e.g. "Already used"). */
const OPTION_CHIP_CLASS =
  "px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wide bg-slate-200 text-slate-600 border border-slate-300";

function toSearchText(value) {
  return String(value ?? "");
}

/** Normalize getOptionBadges() → [{ label, className }]. */
function normalizeOptionBadges(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((b) => {
      const label = String(b?.label ?? "").trim();
      if (!label) return null;
      const className = String(b?.className || "").trim();
      return { label, className: className || OPTION_CHIP_CLASS };
    })
    .filter(Boolean);
}

function getDisplayLabel(item, labelKey) {
  if (!item || typeof item !== "object") return "";
  return toSearchText(item[labelKey]).trim();
}

/** Keep wheel inside dropdown list (drawer / body scroll-lock). */
function handleDropdownListWheel(e) {
  const el = e.currentTarget;
  e.stopPropagation();
  if (el.scrollHeight <= el.clientHeight + 1) return;
  const atTop = el.scrollTop <= 0;
  const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
  if ((e.deltaY < 0 && atTop) || (e.deltaY > 0 && atBottom)) {
    e.preventDefault();
  }
}

export default function SearchableSelect({ value, onChange, fetchService, getByIdService, dataKey = "id", labelKey = "name", subLabelKey = "", 
  /** When set, closed trigger shows this field instead of labelKey (dropdown rows still use labelKey). */
  selectedLabelKey = "",
  error = "", required = false, disabled = false, placeholder = "Search...", label = "", className = "", helperText = "",
  /** Optional: show this field under each dropdown row (e.g. item D-Code for disambiguation). */
  listHintKey = "", listHintLabel = "D-Code",
  /**
   * When false (default), hide `subLabelKey` if it matches `labelKey` (case-insensitive).
   * When true, always show both lines when subLabel has text — even if identical to the label.
   */
  showDuplicateSubLabel = false,
  /**
   * When true, keep fetchService row order as returned (no A→Z re-sort).
   * Default false keeps existing alphabetical dropdown behaviour elsewhere.
   */
  preserveApiOrder = false,
  /** If true, don't show any options until user types something. */
  requireSearch = false,
  /** Minimum characters required before fetching (only used when requireSearch=true). */
  minSearchChars = 1,
  /** Render dropdown inside the component instead of document.body portal. */
  usePortal = true,
  /**
   * "form" — rounded corners like modal/drawer inputs (`rounded-lg`).
   * "toolbar" — sharp corners to match list filter strips next to `ListPageSearchField`.
   */
  variant = "form",
  /**
   * When `variant="toolbar"`: `"quick"` = indigo client filter (same as Quick Search),
   * `"server"` = white DB filter.
   */
  filterVariant = "server",
  emptyMessage = "No options available",
  /** Override trigger height to align with sibling inputs (e.g. "h-10"). */
  heightClass = "h-9",
  /** Input + list show only `labelKey` text — never raw id/value fallback. */
  labelOnlyDisplay = false,
  /** Multiple selection support */
  multiple = false,
  /** If true, show selected items as tags in multiple mode */
  showTags = true,
  /** Toolbar multi: fixed height + "N selected" instead of many tags */
  compactMulti = false,
  /** Pin "All" at top — clears selection (empty = no filter) */
  showAllOption = false,
  allOptionLabel = "All",
  /**
   * List filters with an "All …" option: clear the label when opening
   * so the full list shows (otherwise search="All Users" only matches itself).
   */
  clearSearchOnOpen = false,
  /** Max tags in trigger before "+N more" (when not compactMulti) */
  maxVisibleTags = 2,
  /** Fired when the dropdown opens (lazy-load parent options). */
  onDropdownOpen,
  /** Fired on hover/focus intent — prefetch options before open. */
  onDropdownIntent,
  /** Optional per-option class (e.g. muted zero-balance schedule lines). */
  getOptionClassName,
  /** Return true to block selecting an option (still shown in list). */
  isOptionDisabled,
  /** Optional short label when an option is disabled (e.g. "Selected", "Saved"). */
  getOptionDisabledLabel,
  /**
   * Extra chips on an option row (shown before the disabled label).
   * Return `[{ label, className? }, …]` — missing className uses the muted chip style.
   */
  getOptionBadges,
  /**
   * Pre-resolved option when value is known but getByIdService may not find it
   * (e.g. supplier prefilled from ERP MRN before ledger master sync).
   */
  resolvedOption = null,
  /** Optional inline styles on the trigger shell (e.g. spec color background). */
  triggerStyle = null,
  /** Optional per-row dropdown style — return { backgroundColor, ... }. */
  getOptionStyle = null,
  /** When true, `subLabelKey` row text uses semibold/bold styling. */
  subLabelBold = false,
  /** Allow typing values not in the list (single-select only). Commits on each keystroke. */
  allowFreeText = false,
  /**
   * Enter with typed text when no row is highlighted (or only one match).
   * Used for scan/type flows (e.g. bin code) without a second input.
   */
  onEnterSearch = null,
  /** Convert typed/displayed text to uppercase immediately (does not wait for blur). */
  uppercase = false,
  /** Open the option list on mount (e.g. after Load produced picker rows). */
  defaultOpen = false,
}) {
  const isToolbar = variant === "toolbar";
  const toolbarTone = filterVariant === "quick" ? "quick" : "server";
  const multiCompactMode = multiple && compactMulti;
  const multiTagsMode = multiple && showTags && !compactMulti;
  const dropdownRowLabelClass = isToolbar
    ? "text-[12px] font-medium text-slate-700"
    : "text-[13px] font-normal text-slate-700 leading-snug";
  /** Title row when a description line is shown underneath */
  const dropdownRowTitleWithDescClass = isToolbar
    ? "text-[12px] font-semibold text-slate-800"
    : "text-[13px] font-semibold text-slate-800 leading-snug";
  const dropdownRowSubLabelClass = isToolbar
    ? "text-[11px] text-slate-500 font-normal"
    : "text-[11px] text-slate-500 font-normal leading-snug";
  const triggerRadius = isToolbar ? "rounded-none" : "rounded-lg";
  const triggerShellClass = isToolbar
    ? `${listPageFilterBoxClass(toolbarTone)}${multiTagsMode ? " searchable-select-multi" : ""}`
    : `${
        multiTagsMode ? "min-h-9 h-auto" : "min-h-9 h-9"
      } w-full min-w-0 border border-slate-200 bg-white px-3 transition-all duration-200`;
  const dropdownSurface = isToolbar
    ? "rounded-none"
    : "rounded-lg shadow-md";

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchText = toSearchText(search);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState(multiple ? [] : null);

  const triggerHeightClass = multiTagsMode
    ? isToolbar
      ? "min-h-8 md:min-h-9 h-auto py-1"
      : "min-h-9 h-auto py-1"
    : isToolbar
      ? heightClass
      : "min-h-9 h-9";

  const selectedCount = multiple ? (selected?.length ?? 0) : 0;

  const [dropPos, setDropPos] = useState({ top: 0, bottom: null, left: 0, width: 0, room: 0 });
  const [openUp, setOpenUp] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [apiMessage, setApiMessage] = useState("");
  const [lastFetchedQuery, setLastFetchedQuery] = useState(null);

  const triggerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const dropdownRef = useRef(null);
  const debounceRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const lastFetchedQueryRef = useRef(null);
  const keyboardNavRef = useRef(false);

  const fetchServiceRef = useRef(fetchService);
  const getByIdServiceRef = useRef(getByIdService);
  const onDropdownOpenRef = useRef(onDropdownOpen);
  const onDropdownIntentRef = useRef(onDropdownIntent);
  const bootstrapOpenRef = useRef(false);
  const didDefaultOpenRef = useRef(false);

  useEffect(() => { fetchServiceRef.current = fetchService; }, [fetchService]);
  useEffect(() => { getByIdServiceRef.current = getByIdService; }, [getByIdService]);
  useEffect(() => { onDropdownOpenRef.current = onDropdownOpen; }, [onDropdownOpen]);
  useEffect(() => { onDropdownIntentRef.current = onDropdownIntent; }, [onDropdownIntent]);

  const fetchDataRef = useRef(null);

  const showAllRow = multiple && showAllOption && (!searchText.trim() || items.length > 0);
  const listIndexOffset = showAllRow ? 1 : 0;

  const resolvedSelectedLabelKey = selectedLabelKey || labelKey;

  const normalizeInput = useCallback((v) => {
    const text = toSearchText(v);
    return uppercase ? text.toUpperCase() : text;
  }, [uppercase]);

  const getSearchTextFromSelection = useCallback((sel) => {
    if (multiple) {
      if (showTags || compactMulti) return "";
      const labels = (sel || []).map(s => getDisplayLabel(s, labelKey)).filter(Boolean).join(", ");
      return labels || (sel?.length > 0 ? `${sel.length} items selected` : "");
    }
    const raw = sel ? (labelOnlyDisplay ? getDisplayLabel(sel, resolvedSelectedLabelKey) : toSearchText(sel[resolvedSelectedLabelKey])) : "";
    return normalizeInput(raw);
  }, [multiple, showTags, compactMulti, labelKey, labelOnlyDisplay, resolvedSelectedLabelKey, normalizeInput]);

  // 1. Position Calculation — viewport coords for fixed portal (works inside Drawer scroll-lock)
  const calcPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const place = searchableSelectDropdownPlace({
      triggerLeft: rect.left,
      triggerTop: rect.top,
      triggerBottom: rect.bottom,
      triggerWidth: rect.width,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });

    setOpenUp(place.openUp);
    // Open up → anchor the panel's bottom to the input's top, so it never covers the input or floats away
    setDropPos({
      width: place.width,
      left: place.left,
      top: place.top,
      bottom: place.bottom,
      room: place.room,
    });
  }, []);

  const prepareOpenSearch = useCallback(() => {
    if (!clearSearchOnOpen) return;
    setSearch("");
    setLastFetchedQuery(null);
    lastFetchedQueryRef.current = null;
  }, [clearSearchOnOpen]);

  // Open once when the picker appears (e.g. Stock Adjustment MRN UID after Load).
  useLayoutEffect(() => {
    if (!defaultOpen || disabled || didDefaultOpenRef.current) return;
    didDefaultOpenRef.current = true;
    prepareOpenSearch();
    calcPosition();
    setOpen(true);
    const id = requestAnimationFrame(() => {
      calcPosition();
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [defaultOpen, disabled, calcPosition, prepareOpenSearch]);

  /** Portal near the bottom of a scroll box (drawer body) → scroll the box so the list fits below the input. */
  const makeRoomBelow = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const want = 300; // list + gap
    const rect = trigger.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 8;
    if (below >= want) return;
    let box = trigger.parentElement;
    while (box && box !== document.body) {
      const oy = getComputedStyle(box).overflowY;
      if ((oy === "auto" || oy === "scroll") && box.scrollHeight > box.clientHeight) break;
      box = box.parentElement;
    }
    if (!box || box === document.body) return;
    const canScroll = box.scrollHeight - box.clientHeight - box.scrollTop;
    const keepVisible = rect.top - box.getBoundingClientRect().top - 8; // input stays inside the box
    const by = Math.min(want - below, canScroll, keepVisible);
    if (by > 0) box.scrollBy({ top: by });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    if (usePortal) makeRoomBelow();
    calcPosition();
    const id = requestAnimationFrame(() => {
      calcPosition();
      requestAnimationFrame(() => calcPosition());
    });
    return () => cancelAnimationFrame(id);
  }, [open, calcPosition, makeRoomBelow, usePortal]);

  // Page 1 must start at the top. Load-more keeps the current scroll.
  useLayoutEffect(() => {
    if (!open || page !== 1 || loadingMore) return;
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [open, page, items, loadingMore]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", calcPosition, true);
    window.addEventListener("resize", calcPosition);
    return () => {
      window.removeEventListener("scroll", calcPosition, true);
      window.removeEventListener("resize", calcPosition);
    };
  }, [open, calcPosition]);

  // 2. Fetch Data Logic
  const fetchData = useCallback(async (query, p = 1) => {
    const seq = ++fetchSeqRef.current;
    const queryChanged = p === 1 && lastFetchedQueryRef.current !== query;
    if (p === 1) {
      setLoading(true);
      setApiMessage("");
    } else {
      setLoadingMore(true);
    }

    try {
      const res = await fetchServiceRef.current({ search: query, page: p, limit: PAGE_SIZE });
      if (seq !== fetchSeqRef.current) return;

      const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);

      if (res?.message && list.length === 0) {
        setApiMessage(res.message);
      }

      setItems((prev) => {
        const merged = p === 1 ? list : [...prev, ...list];
        const ordered =
          preserveApiOrder || merged.length < 2 ? merged : sortSelectRowsAsc(merged, labelKey);
        return labelOnlyDisplay
          ? ordered.filter((item) => getDisplayLabel(item, labelKey))
          : ordered;
      });
      const totalFromApi = res?.total;
      setHasMore(
        totalFromApi != null && Number.isFinite(Number(totalFromApi))
          ? p * PAGE_SIZE < Number(totalFromApi)
          : list.length === PAGE_SIZE
      );
      setPage(p);
      setLastFetchedQuery(query);
      lastFetchedQueryRef.current = query;
      
      if (p === 1 && queryChanged) {
        setActiveIndex(list.length > 0 ? 0 : -1);
        if (listRef.current) listRef.current.scrollTop = 0;
      }
    } catch (err) {
      if (seq === fetchSeqRef.current && p === 1) setItems([]);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [labelKey, labelOnlyDisplay, preserveApiOrder]);

  fetchDataRef.current = fetchData;

  const runFetchAfterBootstrap = useCallback(() => {
    bootstrapOpenRef.current = false;
    lastFetchedQueryRef.current = null;
    fetchDataRef.current?.("", 1);
  }, []);

  const startOpenBootstrap = useCallback(() => {
    bootstrapOpenRef.current = true;
    setLoading(true);
    setItems([]);
    setApiMessage("");
    const result = onDropdownOpenRef.current?.();
    if (result && typeof result.then === "function") {
      result.finally(() => runFetchAfterBootstrap());
      return;
    }
    runFetchAfterBootstrap();
  }, [runFetchAfterBootstrap]);

  // 3. Single useEffect for Fetching
  useEffect(() => {
    if (!open) {
      bootstrapOpenRef.current = false;
      setLastFetchedQuery(null);
      lastFetchedQueryRef.current = null;
      return;
    }

    const q = searchText;
    const trimmed = q.trim();
    const minChars = Math.max(1, Number(minSearchChars) || 1);
    
    if (!trimmed) {
      if (requireSearch) {
        setItems([]);
        setHasMore(false);
        setPage(1);
        setActiveIndex(-1);
        lastFetchedQueryRef.current = null;
        return;
      }
      if (bootstrapOpenRef.current) return;
      const prevQuery = lastFetchedQueryRef.current;
      if (prevQuery === null) {
        if (onDropdownOpenRef.current) {
          startOpenBootstrap();
        } else {
          fetchData("", 1);
        }
      } else if (prevQuery !== "") {
        fetchData("", 1);
      }
      return;
    }

    if (requireSearch && trimmed.length < minChars) {
      setItems([]);
      setHasMore(false);
      setPage(1);
      setActiveIndex(-1);
      return;
    }

    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchData(trimmed, 1), 300);

    return () => clearTimeout(debounceRef.current);
  }, [searchText, open, fetchData, requireSearch, minSearchChars, startOpenBootstrap]);

  // 4. Pre-fill Logic (For Edit Mode)
  useEffect(() => {
    if (multiple) {
      if (!Array.isArray(value) || value.length === 0) {
        setSelected([]);
        if (!open) setSearch("");
        return;
      }

      // If we already have all selected items, just update the search label if not open
      const currentIds = (selected || []).map(s => String(s[dataKey]));
      const valueIds = value.map(v => String(v));
      const isMatch = currentIds.length === valueIds.length && valueIds.every(id => currentIds.includes(id));
      
      if (isMatch) {
        if (!open) {
          setSearch(getSearchTextFromSelection(selected));
        }
        return;
      }

      // Fetch items for the IDs
      const validIds = value.filter(id => id != null && id !== "" && typeof id !== "object");
      if (validIds.length === 0) {
        setSelected([]);
        if (!open) setSearch("");
        return;
      }

      Promise.all(validIds.map(id => getByIdServiceRef.current(id).catch(() => null)))
        .then((results) => {
          const items = results
            .map(res => res?.data || res)
            .filter(item => item && item[dataKey]);
          
          setSelected(items);
          if (!open) {
            setSearch(getSearchTextFromSelection(items));
          }
        });
    } else {
      if (allowFreeText) {
        if (!open) {
          setSearch(value != null && value !== "" ? normalizeInput(value) : "");
        }
        return;
      }

      // Non-multiple: value should be a single ID (integer or string)
      if (!value || (Array.isArray(value) && value.length === 0) || typeof value === "object") { 
        setSelected(null); 
        if (!open) setSearch(""); 
        return; 
      }
      if (selected?.[dataKey] == value) {
        if (!open) {
          setSearch(getSearchTextFromSelection(selected));
        }
        return;
      }

      if (typeof getByIdServiceRef.current !== "function") {
        if (!open) {
          setSearch(labelOnlyDisplay ? "" : String(value ?? ""));
        }
        return;
      }

      const seeded =
        resolvedOption &&
        typeof resolvedOption === "object" &&
        resolvedOption[dataKey] != null &&
        String(resolvedOption[dataKey]) === String(value)
          ? resolvedOption
          : null;
      if (seeded) {
        setSelected(seeded);
        if (!open) {
          const label = getDisplayLabel(seeded, resolvedSelectedLabelKey);
          setSearch(labelOnlyDisplay ? label : label || toSearchText(seeded[resolvedSelectedLabelKey]) || String(value));
        }
        return;
      }

      getByIdServiceRef.current(value).then((res) => {
        const item = res?.data || res;
        if (item?.[dataKey]) {
          setSelected(item);
          if (!open) {
            const label = getDisplayLabel(item, resolvedSelectedLabelKey);
            setSearch(labelOnlyDisplay ? label : label || toSearchText(item[resolvedSelectedLabelKey]) || String(value));
          }
        }
      }).catch(() => {
        if (!open) {
          setSearch(labelOnlyDisplay ? "" : String(value));
        }
      });
    }
  // Re-resolve when getById changes (e.g. schedule catalog finished loading on edit).
  }, [value, dataKey, labelKey, labelOnlyDisplay, multiple, open, getByIdService, resolvedOption, getSearchTextFromSelection, resolvedSelectedLabelKey, allowFreeText, normalizeInput]);

  // 5. Click Outside logic — capture phase so sibling inputs' stopPropagation still closes this dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      const dd = dropdownRef.current;
      const portals = document.querySelectorAll(".searchable-select-dropdown");
      const clickedInAnyPortal = Array.from(portals).some((el) => el.contains(e.target));
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        !(dd && dd.contains(e.target)) &&
        !clickedInAnyPortal
      ) {
        setOpen(false);
        if (allowFreeText && !multiple) {
          setSearch(value != null && value !== "" ? normalizeInput(value) : "");
        } else {
          setSearch(getSearchTextFromSelection(selected));
        }
      }
    };
    if (open) document.addEventListener("mousedown", handleClickOutside, true);
    return () => document.removeEventListener("mousedown", handleClickOutside, true);
  }, [open, selected, getSearchTextFromSelection, allowFreeText, multiple, value, normalizeInput]);

  const getVisibleSelectableItems = useCallback(() => {
    return items.filter((item) => {
      if (!item || item[dataKey] == null) return false;
      if (labelOnlyDisplay && !getDisplayLabel(item, labelKey)) return false;
      return true;
    });
  }, [items, dataKey, labelKey, labelOnlyDisplay]);

  const selectedIdSet = useCallback(() => {
    if (multiple) {
      return new Set((Array.isArray(selected) ? selected : []).map((s) => String(s[dataKey])));
    }
    if (selected?.[dataKey] != null) {
      return new Set([String(selected[dataKey])]);
    }
    return new Set();
  }, [selected, dataKey, multiple]);

  const unselectedListItems = useCallback(() => {
    const ids = selectedIdSet();
    return getVisibleSelectableItems().filter((item) => !ids.has(String(item[dataKey])));
  }, [getVisibleSelectableItems, selectedIdSet]);

  /** Toolbar multi: selected in a fixed top panel; bottom list scroll stays put when picking more. */
  const pinSelectedAtTop = multiCompactMode && !searchText.trim();

  const renderOptionRow = (item, idx, keyPrefix = "") => {
    const isItemSelected = selectedIdSet().has(String(item[dataKey]));
    const rowLabel = getDisplayLabel(item, labelKey) || (labelOnlyDisplay ? "" : toSearchText(item[labelKey]));
    if (labelOnlyDisplay && !rowLabel) return null;
    const subLabelText =
      subLabelKey && item[subLabelKey] != null
        ? String(item[subLabelKey]).trim()
        : "";
    const labelMatchesSub =
      subLabelText !== "" &&
      subLabelText.toLowerCase() === String(item[labelKey] ?? "").trim().toLowerCase();
    const showSubLabel =
      subLabelText !== "" && (showDuplicateSubLabel || !labelMatchesSub);
    const rowTitleClass =
      showSubLabel && !subLabelBold ? dropdownRowTitleWithDescClass : dropdownRowLabelClass;

    const extraOptionClass = typeof getOptionClassName === "function" ? String(getOptionClassName(item) || "").trim() : "";
    const optionStyle = typeof getOptionStyle === "function" ? getOptionStyle(item) || undefined : undefined;
    const hasCustomOptionStyle = Boolean(optionStyle?.backgroundColor);
    const optionFg = optionStyle?.color || undefined;
    const optionDisabled = typeof isOptionDisabled === "function" ? Boolean(isOptionDisabled(item)) : false;
    const disabledLabel = optionDisabled && typeof getOptionDisabledLabel === "function" ? String(getOptionDisabledLabel(item) || "").trim() : "";
    const optionBadges = typeof getOptionBadges === "function" ? normalizeOptionBadges(getOptionBadges(item)) : [];

    return (
      <li
        key={`${keyPrefix}${item[dataKey] ?? idx}`}
        onClick={() => {
          if (optionDisabled) return;
          handleSelect(item);
        }}
        onMouseEnter={() => !("ontouchstart" in window) && setActiveIndex(idx)}
        aria-disabled={optionDisabled || undefined}
        style={optionStyle}
        className={`px-3 py-2 border-b border-slate-50 last:border-0 transition-colors flex flex-col ${
          optionDisabled
            ? "cursor-not-allowed bg-slate-50/80 opacity-70"
            : hasCustomOptionStyle
              ? activeIndex === idx
                ? "cursor-pointer ring-1 ring-inset ring-indigo-300"
                : "cursor-pointer"
              : activeIndex === idx
                ? "cursor-pointer bg-indigo-50/50"
                : "cursor-pointer hover:bg-slate-50"
        } ${extraOptionClass}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
            <span
              className={`${rowTitleClass} ${optionDisabled ? "text-slate-500" : ""}`}
              style={!optionDisabled && optionFg ? { color: optionFg } : undefined}
            >
              {rowLabel}
            </span>
            {optionBadges.map((b) => (
              <span key={b.label} className={`shrink-0 ${b.className}`}>
                {b.label}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {disabledLabel ? <span className={OPTION_CHIP_CLASS}>{disabledLabel}</span> : null}
            {(item.box_count ?? item.location_coil_count) != null && (
              <span className="px-1.5 py-0.5 bg-slate-100 text-slate-500 rounded text-[10px] sm:text-xs font-bold border border-slate-200">
                {item.box_count != null ? `${item.box_count} Boxes` : `${item.location_coil_count} Coils`}
              </span>
            )}
            {multiple && isItemSelected ? (
              <CheckCircle2 size={12} className="text-indigo-600 shrink-0" />
            ) : null}
          </div>
        </div>
        {showSubLabel ? (
          <span
            className={`${
              subLabelBold
                ? isToolbar
                  ? "text-[12px] font-bold text-slate-800 leading-snug"
                  : "text-[12px] font-bold text-slate-800 leading-snug mt-0.5"
                : dropdownRowSubLabelClass
            } whitespace-normal break-words`}
          >
            {subLabelText}
          </span>
        ) : null}
        {!labelOnlyDisplay && listHintKey && item[listHintKey] != null && item[listHintKey] !== "" ? (
          <span className="text-[11px] font-mono text-slate-500 font-normal tracking-tight">
            {listHintLabel}: {String(item[listHintKey])}
          </span>
        ) : null}
      </li>
    );
  };

  const handleClearAll = () => {
    if (!multiple) return;
    setSelected([]);
    setSearch("");
    setLastFetchedQuery(null);
    lastFetchedQueryRef.current = null;
    onChange([], []);
    if (open) fetchData("", 1);
    inputRef.current?.focus();
  };

  /** All: with search → select every item in the current filtered list; without search → clear filter */
  const handleSelectAllVisible = () => {
    if (!multiple) return;
    const trimmedSearch = searchText.trim();

    if (!trimmedSearch) {
      handleClearAll();
      return;
    }

    const visible = getVisibleSelectableItems();
    if (!visible.length) return;

    const merged = new Map((selected || []).map((s) => [String(s[dataKey]), s]));
    visible.forEach((item) => merged.set(String(item[dataKey]), item));
    const nextSelected = Array.from(merged.values());
    setSelected(nextSelected);
    onChange(
      nextSelected.map((s) => s[dataKey]),
      nextSelected
    );
    if (showTags) {
      setSearch("");
      setLastFetchedQuery("");
      lastFetchedQueryRef.current = "";
    }
    inputRef.current?.focus();
  };

  const handleSelect = (item) => {
    if (typeof isOptionDisabled === "function" && isOptionDisabled(item)) return;
    if (multiple) {
      const isSelected = (selected || []).some(s => String(s[dataKey]) === String(item[dataKey]));
      let nextSelected;
      if (isSelected) {
        nextSelected = selected.filter(s => String(s[dataKey]) !== String(item[dataKey]));
      } else {
        nextSelected = [...(selected || []), item];
      }
      setSelected(nextSelected);
      const nextIds = nextSelected.map(s => s[dataKey]);
      onChange(nextIds, nextSelected);
      if (showTags) {
        setSearch("");
        setLastFetchedQuery("");
        lastFetchedQueryRef.current = "";
      }
      inputRef.current?.focus();
    } else {
      setSelected(item);
      setSearch(normalizeInput(getDisplayLabel(item, resolvedSelectedLabelKey) || (labelOnlyDisplay ? "" : toSearchText(item[resolvedSelectedLabelKey]))));
      onChange(item[dataKey], item);
      setOpen(false);
      lastFetchedQueryRef.current = "__selected__";
    }
  };

  const handleClear = (e) => {
    e.stopPropagation();
    if (multiple) {
      setSelected([]);
      setSearch("");
      onChange([], []);
    } else {
      setSelected(null);
      setSearch("");
      onChange(null, null);
    }
    setActiveIndex(-1);
    setLastFetchedQuery(null);
    lastFetchedQueryRef.current = null;
    if (open && multiple) fetchData("", 1);
  };

  const handleKeyDown = (e) => {
    if (!open) {
      // Keyboard-first UX: if user tabs into the input and starts typing,
      // open dropdown immediately (no need to press space / click).
      const isTypingChar =
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey;
      if (isTypingChar) {
        if (clearSearchOnOpen) {
          // Replace "All …" instead of appending into it
          e.preventDefault();
          setLastFetchedQuery(null);
          lastFetchedQueryRef.current = null;
          setSearch(normalizeInput(e.key));
          calcPosition();
          setOpen(true);
          return;
        }
        setOpen(true);
        calcPosition();
        return; // allow the character to be typed normally
      }
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        prepareOpenSearch();
        setOpen(true);
        calcPosition();
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        keyboardNavRef.current = true;
        setActiveIndex(prev => (prev < items.length - 1 ? prev + 1 : prev));
        break;
      case "ArrowUp":
        e.preventDefault();
        keyboardNavRef.current = true;
        setActiveIndex(prev => (prev > 0 ? prev - 1 : prev));
        break;
      case "Enter":
        e.preventDefault();
        if (activeIndex >= 0 && activeIndex < items.length) {
          handleSelect(items[activeIndex]);
        } else if (items.length === 1) {
          handleSelect(items[0]);
        } else if (typeof onEnterSearch === "function") {
          const q = searchText.trim();
          if (q) {
            onEnterSearch(q);
            setOpen(false);
            setSearch("");
            setActiveIndex(-1);
          }
        }
        break;
      case " ":
        // If searching, space is part of search. If just opened without search, maybe select?
        // Standard select opens on space. Let's keep it for opening but not for selecting once open.
        break;
      case "Escape":
        e.preventDefault();
        setOpen(false);
        setSearch(getSearchTextFromSelection(selected));
        break;
      case "Tab":
        // Single: commit highlighted row. Multi: leave field — never toggle selection on Tab.
        if (!multiple && activeIndex >= 0 && activeIndex < items.length) {
          handleSelect(items[activeIndex]);
        } else {
          setOpen(false);
          setSearch(getSearchTextFromSelection(selected));
        }
        break;
    }
  };

  // Scroll active item into view — keyboard only (mouse hover must not jump scroll position)
  useEffect(() => {
    if (!keyboardNavRef.current || activeIndex < 0 || !listRef.current || !open) return;
    keyboardNavRef.current = false;
    const activeEl = listRef.current.children[activeIndex + listIndexOffset];
    if (activeEl) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, open, listIndexOffset]);

  // Non-passive wheel so list scrolls inside drawers / scroll-locked modals
  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (!el) return;
    const onWheel = (e) => handleDropdownListWheel(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open, items.length]);

  const dropdownEl = open && dropPos.width > 0 ? (
    <div
      ref={dropdownRef}
      data-searchable-select-portal=""
      style={
        usePortal
          ? {
              ...(dropPos.bottom != null ? { bottom: dropPos.bottom } : { top: dropPos.top }),
              left: dropPos.left,
              width: dropPos.width,
              maxWidth: "calc(100vw - 16px)",
              position: "fixed",
              // Above GlobalDetailModal (z-9999) and similar full-screen overlays
              zIndex: 10050,
            }
          : {
              position: "absolute",
              left: 0,
              right: 0,
              width: "100%",
              zIndex: 50,
              ...(openUp ? { bottom: "calc(100% + 4px)" } : { top: "calc(100% + 4px)" }),
            }
      }
      className={`searchable-select-dropdown bg-white border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-100 ${dropdownSurface}`}
      onWheel={(e) => e.stopPropagation()}
    >
      {pinSelectedAtTop && selectedCount > 0 ? (
        <div className="border-b border-slate-200 bg-slate-50/60">
          <div className="flex items-center justify-between px-3 py-1">
            <span className="text-[10px] font-semibold text-slate-600">
              Selected · {selectedCount}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleClearAll();
              }}
              className="text-[10px] font-semibold text-slate-500 hover:text-rose-600"
            >
              Clear all
            </button>
          </div>
          <ul
            className="max-h-[96px] overflow-y-auto overscroll-y-contain touch-pan-y custom-scrollbar"
            style={{ touchAction: "pan-y" }}
            onWheel={handleDropdownListWheel}
          >
            {(selected || []).map((item, idx) => renderOptionRow(item, idx, "sel-"))}
          </ul>
        </div>
      ) : null}

      <ul
        ref={listRef}
        className={`overflow-y-auto overscroll-y-contain touch-pan-y custom-scrollbar ${pinSelectedAtTop && selectedCount > 0 ? "max-h-[124px]" : "max-h-[min(280px,42vh)]"}`}
        style={{
          touchAction: "pan-y",
          // Portal: never taller than the room next to the input (pinned "Selected" panel ≈ 130px)
          ...(usePortal && dropPos.room > 0
            ? { maxHeight: `min(${pinSelectedAtTop && selectedCount > 0 ? "124px" : "min(280px, 42vh)"}, ${Math.max(96, dropPos.room - (pinSelectedAtTop && selectedCount > 0 ? 130 : 0))}px)` }
            : {}),
        }}
        onWheel={handleDropdownListWheel}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 20 && hasMore && !loadingMore && !loading) {
            fetchData(searchText, page + 1);
          }
        }}
      >
        {loading && items.length === 0 && !(pinSelectedAtTop && selectedCount > 0) ? (
          <div className="p-10 flex flex-col items-center gap-2">
            <Loader2 size={20} className="animate-spin text-indigo-500" />
            <span className="text-xs text-slate-400 font-medium">Fetching data...</span>
          </div>
        ) : items.length === 0 && !(multiple && showAllOption) && !(pinSelectedAtTop && selectedCount > 0) ? (
          <li className="p-8 text-center text-slate-400 text-xs flex flex-col gap-2">
            <span>{searchText.trim() ? "No results found" : emptyMessage}</span>
            {!searchText.trim() && apiMessage ? (
              <span className="text-xs text-slate-500 font-normal leading-relaxed max-w-sm mx-auto">{apiMessage}</span>
            ) : null}
          </li>
        ) : (
          <>
          {showAllRow ? (
            <li
              onClick={() => handleSelectAllVisible()}
              onMouseEnter={() => !("ontouchstart" in window) && setActiveIndex(-1)}
              className={`px-3 py-2 cursor-pointer border-b border-slate-100 transition-colors flex items-center justify-between ${
                !searchText.trim() && selectedCount === 0 ? "bg-indigo-50/80" : "hover:bg-slate-50"
              }`}
            >
              <span className={dropdownRowLabelClass}>
                {searchText.trim() && items.length > 0
                  ? `${allOptionLabel} (${items.length})`
                  : allOptionLabel}
              </span>
              {!searchText.trim() && selectedCount === 0 ? (
                <CheckCircle2 size={12} className="text-indigo-600 shrink-0" />
              ) : null}
            </li>
          ) : null}

          {(pinSelectedAtTop ? unselectedListItems() : getVisibleSelectableItems()).map((item, idx) =>
            renderOptionRow(item, idx)
          )}
          </>
        )}
        {loadingMore && <li className="p-3 text-center border-t border-slate-50 bg-slate-50/30"><Loader2 size={16} className="animate-spin mx-auto text-indigo-400" /></li>}
      </ul>
    </div>
  ) : null;

  const dropdown = open
    ? (usePortal ? createPortal(dropdownEl, document.body) : dropdownEl)
    : null;

  return (
    <div className={`space-y-1 ${className} ${usePortal ? "" : "relative"}`}>
      {label && (
        <label className={isToolbar ? listPageFilterLabelClass(toolbarTone) : FORM_LABEL_CLASS}>
          {label}
          {required ? <span className="text-rose-500"> *</span> : null}
        </label>
      )}
      <div 
        ref={triggerRef} 
        style={triggerStyle || undefined}
        className={`w-full min-w-0 ${
          triggerStyle?.backgroundColor
            ? triggerShellClass.replace(/\bbg-\S+/g, "").trim()
            : triggerShellClass
        } ${triggerRadius} flex items-center gap-1.5 sm:gap-2 ${
          multiTagsMode ? "overflow-visible" : "overflow-hidden"
        } ${
          disabled
            ? triggerStyle?.backgroundColor
              ? "text-slate-600 cursor-not-allowed opacity-100"
              : "bg-slate-100 text-slate-600 cursor-not-allowed opacity-100 border-slate-200"
            : open
              ? "border-slate-500 shadow-sm cursor-text"
              : error
                ? "border-rose-400 ring-rose-50 ring-1 cursor-text"
                : "hover:border-slate-400 cursor-text"
        } ${triggerHeightClass}`}
        onMouseEnter={() => {
          if (!disabled) onDropdownIntentRef.current?.();
        }}
        onFocus={() => {
          if (!disabled) onDropdownIntentRef.current?.();
        }}
        onClick={(e) => {
          if (disabled) return;
          onDropdownIntentRef.current?.();
          const clickedInput =
            e.target === inputRef.current || inputRef.current?.contains(e.target);
          if (clickedInput) {
            if (!open) {
              prepareOpenSearch();
              calcPosition();
              setOpen(true);
            }
            setTimeout(() => inputRef.current?.focus(), 0);
            return;
          }
          if (open) {
            setOpen(false);
            setSearch(getSearchTextFromSelection(selected));
          } else {
            prepareOpenSearch();
            calcPosition();
            setOpen(true);
            setTimeout(() => inputRef.current?.focus(), 10);
          }
        }}
      >
        <Search
          size={13}
          style={triggerStyle?.color && !disabled ? { color: triggerStyle.color } : undefined}
          className={`shrink-0 self-center ${disabled ? "text-slate-300" : open ? "text-indigo-500" : "text-slate-400"}`}
        />

        <div className={`flex min-w-0 flex-1 items-center gap-1 ${multiTagsMode ? "flex-wrap py-0.5" : "overflow-hidden"}`}>
          {multiCompactMode && selectedCount > 0 ? (
            <span
              className={`shrink-0 inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                disabled
                  ? "border-slate-200 bg-slate-200/80 text-slate-500"
                  : "border-indigo-100 bg-indigo-50 text-indigo-700"
              }`}
            >
              {selectedCount} selected
            </span>
          ) : null}

          {multiTagsMode && selectedCount > 0
            ? selected.slice(0, maxVisibleTags).map((item) => (
                <span
                  key={item[dataKey]}
                  className={`inline-flex max-w-full sm:max-w-[45%] items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                    disabled
                      ? "border-slate-200 bg-slate-200/80 text-slate-500"
                      : "border-indigo-100 bg-indigo-50 text-indigo-700"
                  }`}
                >
                  <span className="truncate">{getDisplayLabel(item, labelKey)}</span>
                  {!disabled ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelect(item);
                      }}
                      className="shrink-0 hover:text-rose-500 transition-colors"
                    >
                      <X size={10} />
                    </button>
                  ) : null}
                </span>
              ))
            : null}

          {multiTagsMode && selectedCount > maxVisibleTags ? (
            <span className="shrink-0 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
              +{selectedCount - maxVisibleTags}
            </span>
          ) : null}

          <input
            ref={inputRef}
            type="text"
            value={searchText}
            style={triggerStyle?.color && !disabled ? { color: triggerStyle.color, caretColor: triggerStyle.color } : undefined}
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              if (disabled) return;
              const next = normalizeInput(e.target.value);
              fetchSeqRef.current += 1;
              setSearch(next);
              if (allowFreeText && !multiple) {
                onChange(next, next ? { [dataKey]: next, [labelKey]: next } : null);
              }
              if (!open) {
                setOpen(true);
                calcPosition();
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              disabled
                ? ""
                : multiCompactMode
                  ? selectedCount > 0
                    ? "Search to add…"
                    : allOptionLabel
                  : multiTagsMode && selectedCount > 0
                    ? "Add more…"
                    : placeholder
            }
            disabled={disabled}
            autoComplete="off"
            className={`${multiCompactMode ? "min-w-0" : "min-w-[4.5rem]"} flex-1 self-center bg-transparent outline-none ${
              multiTagsMode ? "min-h-7 leading-normal py-0.5" : "truncate min-h-7"
            } ${
              isToolbar
                ? LIST_PAGE_FILTER_VALUE_CLASS
                : disabled
                  ? "text-sm font-normal text-slate-500"
                  : "text-sm font-normal text-slate-800"
            } placeholder:text-slate-400${uppercase ? " uppercase" : ""}`}
          />
        </div>

        <div
          className={`flex shrink-0 items-center self-center gap-1 border-l pl-1.5 sm:pl-2 ${disabled ? "border-slate-200" : "border-slate-100"}`}
          style={triggerStyle?.color && !disabled ? { borderColor: triggerStyle.color, opacity: 0.85 } : undefined}
        >
          {(searchText || (allowFreeText && value)) && !disabled && (
            <button
              type="button"
              tabIndex={-1}
              onClick={handleClear}
              style={triggerStyle?.color ? { color: triggerStyle.color } : undefined}
              className="text-slate-300 hover:text-rose-500 transition-colors"
            >
              <X size={14} />
            </button>
          )}
          <ChevronDown
            size={14}
            style={triggerStyle?.color && !disabled ? { color: triggerStyle.color } : undefined}
            className={`transition-transform duration-200 ${disabled ? "text-slate-300" : open ? "rotate-180 text-slate-400" : "text-slate-400"}`}
          />
        </div>
      </div>
      {helperText ? (
        <p className={FORM_HINT_CLASS}>{helperText}</p>
      ) : null}
      {error && <p className={FORM_ERROR_CLASS}><AlertCircle size={12} /> {error}</p>}
      {dropdown}
    </div>
  );
}