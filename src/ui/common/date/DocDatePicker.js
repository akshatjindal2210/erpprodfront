"use client";

import { useRef } from "react";
import { Calendar } from "lucide-react";
import { formatDocDate } from "@/platform/utils/core/utilHelper";

function displayDate(iso) {
  if (!iso) return "DD/MM/YYYY";
  return formatDocDate(iso) || "DD/MM/YYYY";
}

function openPicker(inputRef) {
  const el = inputRef?.current;
  if (!el) return;
  el.focus();
  if (typeof el.showPicker === "function") {
    try {
      el.showPicker();
    } catch {
      // browser may block programmatic picker
    }
  }
}

/**
 * Packing-entry style date field — shows DD/MM/YYYY, stores YYYY-MM-DD.
 */
export default function DocDatePicker({
  value = "",
  onChange,
  className = "",
  boxClassName = "",
  placeholder = "DD/MM/YYYY",
  disabled = false,
  title,
  "aria-label": ariaLabel,
}) {
  const inputRef = useRef(null);
  const hasValue = Boolean(value);
  const shown = hasValue ? displayDate(value) : placeholder;

  return (
    <div
      className={`relative flex min-w-0 items-center gap-1.5 ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${boxClassName}`}
      onClick={() => !disabled && openPicker(inputRef)}
      title={title}
    >
      <span
        className={`pointer-events-none block min-w-0 flex-1 truncate text-xs sm:text-[11px] leading-normal tabular-nums ${
          hasValue ? "text-slate-900" : "text-slate-500"
        }`}
      >
        {shown}
      </span>
      <Calendar size={14} strokeWidth={1.75} className="pointer-events-none shrink-0 text-slate-400" aria-hidden />
      <input
        ref={inputRef}
        type="date"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.value)}
        aria-label={ariaLabel || "Date"}
        className={`absolute inset-0 z-10 h-full w-full cursor-pointer border-0 bg-transparent opacity-0 ${className}`}
      />
    </div>
  );
}
