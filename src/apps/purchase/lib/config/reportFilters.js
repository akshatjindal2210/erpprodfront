import dayjs from "dayjs";

/** `reportType` sent to the date helper: "default" = default range, "custom" = Month or From/To. */
export const SCHEDULE_REPORT_FILTER = {
  DEFAULT: "default",
  CUSTOM: "custom",
};

/**
 * Report filter (same as IMS Shortage):
 *   Default · Month (Month + Year, any year) · Date (From → To).
 */
export const REPORT_MODE = { DEFAULT: SCHEDULE_REPORT_FILTER.DEFAULT, MONTH: "month", DATE: "date" };

export const REPORT_MODE_OPTIONS = [
  { value: REPORT_MODE.DEFAULT, label: "Default" },
  { value: REPORT_MODE.MONTH, label: "Month" },
  { value: REPORT_MODE.DATE, label: "Date" },
];

/** January … December (value = month number). */
export const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: dayjs().month(i).format("MMMM"),
}));

/** Years from 2010 up to the current year, newest first (a new year appears on its own). */
const FIRST_YEAR = 2010;
export const YEAR_OPTIONS = Array.from({ length: dayjs().year() - FIRST_YEAR + 1 }, (_, i) => {
  const y = String(dayjs().year() - i);
  return { value: y, label: y };
});

export const CURRENT_MONTH = String(dayjs().month() + 1);
export const CURRENT_YEAR = String(dayjs().year());

/** First → last day of month/year (YYYY-MM-DD), or null if invalid. */
export function monthYearRange(month, year) {
  const start = dayjs(`${year}-${String(month).padStart(2, "0")}-01`);
  return start.isValid()
    ? { from: start.format("YYYY-MM-DD"), to: start.endOf("month").format("YYYY-MM-DD") }
    : null;
}
