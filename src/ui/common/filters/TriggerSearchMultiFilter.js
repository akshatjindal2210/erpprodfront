"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { LIST_PAGE_FILTER_VALUE_CLASS, listPageFilterBoxClass, listPageFilterLabelClass } from "@/ui/common/list/ListPageSearchField";

function checked(map, id) {
  const v = map?.[id] ?? map?.[String(id)];
  if (v !== undefined) return v !== false;
  return !map || Object.keys(map).length === 0;
}

function normalize(value, options) {
  const src = value && typeof value === "object" ? value : {};
  if (!Object.keys(src).length) {
    return Object.fromEntries(options.map((o) => [String(o.value), true]));
  }
  return Object.fromEntries(options.map((o) => [String(o.value), checked(src, o.value)]));
}

function summary(map, options, allLabel) {
  const on = options.filter((o) => checked(map, o.value));
  if (!on.length) return "None selected";
  if (on.length === options.length) return allLabel;
  if (on.length === 1) return on[0].label;
  return `${on.length} selected`;
}

/**
 * List toolbar multi-checkbox filter.
 * Closed: summary. Click: search in the same trigger; panel = All + options only.
 * DateRangeFilter type: `triggerSearchCheckbox` (LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI).
 */
export default function TriggerSearchMultiFilter({
  label,
  options = [],
  value,
  allLabel = "All",
  searchPlaceholder = "Search…",
  variant = "quick",
  disabled = false,
  stacked = false,
  onChange,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const allRef = useRef(null);

  const openFilter = () => {
    if (disabled || open) return;
    setOpen(true);
  };

  const closeFilter = () => {
    setOpen(false);
    setQuery("");
  };

  const map = useMemo(() => normalize(value, options), [value, options]);
  const allOn = options.length > 0 && options.every((o) => map[String(o.value)] !== false);
  const noneOn = options.length > 0 && options.every((o) => map[String(o.value)] === false);
  const tone = variant === "server" ? "server" : "quick";
  const q = query.trim().toLowerCase();

  const list = useMemo(() => {
    const base =
      allOn || noneOn
        ? options
        : [
            ...options.filter((o) => map[String(o.value)] !== false),
            ...options.filter((o) => map[String(o.value)] === false),
          ];
    if (!q) return base;
    return base.filter(
      (o) =>
        String(o.label ?? "").toLowerCase().includes(q) ||
        String(o.value ?? "").toLowerCase().includes(q)
    );
  }, [options, map, allOn, noneOn, q]);

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = !allOn && !noneOn;
  }, [allOn, noneOn]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (!rootRef.current?.contains(e.target)) closeFilter();
    };
    document.addEventListener("pointerdown", onDoc, true);
    const t = window.setTimeout(() => inputRef.current?.focus?.(), 0);
    return () => {
      document.removeEventListener("pointerdown", onDoc, true);
      window.clearTimeout(t);
    };
  }, [open]);

  const setAll = (on) => onChange?.(Object.fromEntries(options.map((o) => [String(o.value), on])));
  const setOne = (id, on) => {
    const next = normalize(map, options);
    next[String(id)] = on;
    onChange?.(next);
  };

  const summaryText = summary(map, options, allLabel);

  return (
    <div ref={rootRef} className="relative w-full min-w-0">
      <label className={`${listPageFilterLabelClass(tone)} ${stacked ? "" : "max-md:hidden"}`}>{label}</label>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={openFilter}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (open) closeFilter();
            else openFilter();
          }
          if (e.key === "Escape" && open) {
            e.preventDefault();
            closeFilter();
          }
        }}
        className={`${[
          listPageFilterBoxClass(tone),
          LIST_PAGE_FILTER_VALUE_CLASS,
          "flex h-8 md:h-9 w-full min-w-0 items-center gap-2 px-2 md:px-3 text-left outline-none",
        ].join(" ")}${disabled ? " opacity-50 cursor-not-allowed" : " cursor-pointer"}`}
      >
        {/** Summary always in layout (invisible when open) so width never jumps. */}
        <div className="relative min-w-0 flex-1">
          <span
            className={`block truncate text-[11px] font-bold uppercase tracking-wide ${
              open ? "invisible" : allOn ? "text-slate-600" : "text-indigo-800"
            }`}
          >
            {summaryText}
          </span>
          {open ? (
            <div
              className="absolute inset-0 flex items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <Search size={13} className="pointer-events-none shrink-0 text-indigo-500" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                placeholder={searchPlaceholder}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Escape") {
                    e.preventDefault();
                    closeFilter();
                  }
                }}
                className="h-7 min-w-0 flex-1 bg-transparent pl-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700 outline-none placeholder:font-medium placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400"
              />
            </div>
          ) : null}
        </div>
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={open ? "Close" : "Open"}
          className="shrink-0 text-slate-500"
          onClick={(e) => {
            e.stopPropagation();
            if (disabled) return;
            if (open) closeFilter();
            else openFilter();
          }}
        >
          <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {open ? (
        <div
          role="listbox"
          className="absolute left-0 top-full z-[100] mt-1 flex max-h-[min(20rem,55vh)] min-w-full w-max max-w-[min(18rem,90vw)] flex-col border border-slate-200 bg-white shadow-lg"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <label className="flex shrink-0 cursor-pointer items-center gap-2 border-b border-slate-100 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-600 hover:bg-slate-50">
            <input
              ref={allRef}
              type="checkbox"
              checked={allOn}
              onChange={(e) => setAll(e.target.checked)}
              className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 accent-indigo-600"
            />
            <span>{allLabel}</span>
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {list.length === 0 ? (
              <p className="px-3 py-3 text-center text-[10px] font-medium text-slate-400">No matches</p>
            ) : (
              list.map((opt) => {
                const key = String(opt.value);
                const on = map[key] !== false;
                return (
                  <label
                    key={key}
                    className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide hover:bg-indigo-50 ${
                      on ? "bg-indigo-50/60 text-indigo-900" : "text-slate-700"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => setOne(opt.value, e.target.checked)}
                      className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 accent-indigo-600"
                    />
                    <span className="min-w-0 truncate" title={opt.label}>
                      {opt.label}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
