"use client";

import dayjs from "dayjs";

export const toHm = (v) => String(v || "").trim().slice(0, 5);
export const toTimeSql = (v) => (toHm(v) ? `${toHm(v)}:00`.slice(0, 8) : null);
export const addDaysYmd = (ymd, n = 1) => (ymd ? dayjs(ymd).add(n, "day").format("YYYY-MM-DD") : "");
export const isOvernightHm = (a, b) => !!(toHm(a) && toHm(b) && toHm(b) <= toHm(a));

const toLocal = (ymd, hm) => (ymd ? `${String(ymd).slice(0, 10)}T${(toHm(hm) || "00:00").slice(0, 5)}` : "");
const fromLocal = (v) => {
  const [ymd = "", t = ""] = String(v || "").split("T");
  return { ymd: ymd.slice(0, 10), hm: t.slice(0, 5) };
};

/** Native datetime-local input. Calls onChange(ymd, hm) on change. */
export default function DateTimePicker({
  valueYmd = "",
  valueHm = "",
  onChange,
  value,
  className = "",
  disabled = false,
  min,
  max,
  "aria-label": ariaLabel,
}) {
  const ymd = valueYmd || fromLocal(value).ymd;
  const hm = toHm(valueHm) || fromLocal(value).hm;
  return (
    <input
      type="datetime-local"
      value={toLocal(ymd, hm)}
      disabled={disabled}
      min={min || undefined}
      max={max || undefined}
      aria-label={ariaLabel || "Date and time"}
      onChange={(e) => {
        const n = fromLocal(e.target.value);
        onChange?.(n.ymd, n.hm);
      }}
      className={`${String(className || "").replace(/\bappearance-none\b/g, "")} appearance-auto`.trim()}
    />
  );
}
