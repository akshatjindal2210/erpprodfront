export const formatDate = (d) => d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", }) : "—";

/** Normalize API/DB date values for `<input type="date" />` (YYYY-MM-DD, IST calendar day). */
export function toDateInputValue(val) {
  if (val == null || val === "") return "";
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return "";
    return val.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  }
  const s = String(val).trim();
  if (/T18:30:00/i.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    }
  }
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}

function ymdToUtcMs(ymd) {
  const [y, mo, d] = ymd.split("-").map(Number);
  return Date.UTC(y, mo - 1, d);
}

function addDaysYmd(ymd, delta) {
  const dt = new Date(ymdToUtcMs(ymd) + delta * 864e5);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${day}`;
}

const TASK_DATE_YEAR_MIN = 1990;
const TASK_DATE_YEAR_MAX = new Date().getFullYear() + 100;

export function isValidTaskDateYmd(ymd) {
  const v = toDateInputValue(ymd);
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  if (y < TASK_DATE_YEAR_MIN || y > TASK_DATE_YEAR_MAX) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/** Returns error message or null. */
export function validateTaskDateYmd(ymd, { minYmd, required = false, label = "Date" } = {}) {
  const v = toDateInputValue(ymd);
  if (!v) return required ? `${label} is required` : null;
  if (!isValidTaskDateYmd(v)) {
    return `Enter a valid ${label.toLowerCase()} (year ${TASK_DATE_YEAR_MIN}–${TASK_DATE_YEAR_MAX})`;
  }
  if (minYmd && v < minYmd) {
    return `${label} cannot be before today`;
  }
  return null;
}

/** Default reminder from due date (day before due, or today when due is today/tomorrow). */
export function calcAutoReminder(due) {
  const dueYmd = toDateInputValue(due);
  if (!dueYmd || !/^\d{4}-\d{2}-\d{2}$/.test(dueYmd)) return "";
  const today = new Date().toISOString().slice(0, 10);
  const diff = Math.round((ymdToUtcMs(dueYmd) - ymdToUtcMs(today)) / 864e5);
  if (diff <= 1) return today;
  return addDaysYmd(dueYmd, -1);
}

/** CL task scheduled_date / next_occurrence — date-only, IST calendar day (no −1 day shift) */
export function formatScheduledDate(val) {
  if (val == null || val === "") return "—";
  let ymd = "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    ymd = val.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  } else {
    const s = String(val).trim();
    // Recover IST local-midnight values serialized as prior UTC date (…T18:30:00.000Z)
    if (/T18:30:00/i.test(s)) {
      const d = new Date(s);
      if (!Number.isNaN(d.getTime())) {
        ymd = d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      }
    }
    if (!ymd) {
      const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
      ymd = m ? m[1] : "";
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return formatDateTime(val);
  const [y, mo, d] = ymd.split("-").map(Number);
  // Format via UTC noon on that calendar day — stable across timezones.
  return new Date(Date.UTC(y, mo - 1, d, 12)).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function istDateTimeParts(date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
}

function partsToDateTimeLocal(parts) {
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Normalize API/DB timestamps for `<input type="datetime-local" />` (IST wall clock). */
export function toDateTimeLocalInput(value) {
  if (value == null || value === "") return "";

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return partsToDateTimeLocal(istDateTimeParts(value));
  }

  const text = String(value).trim();
  const hasTz = /[Zz]$|[+-]\d{2}:\d{2}$/.test(text);
  const naive = text.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/);
  if (naive && !hasTz) return `${naive[1]}T${naive[2]}:${naive[3]}`;

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return "";
  return partsToDateTimeLocal(istDateTimeParts(parsed));
}

/** Pretty label for datetime-local value (IST wall clock, no UTC shift). */
export function formatDateTimeLocalLabel(value) {
  if (!value) return "";
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return formatDateTime(value);
  return formatDateTime(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+05:30`);
}

export function formatDateTime(date, options = {}) {
  if (!date) return "—";

  const defaultOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  };

  return new Date(date).toLocaleString(
    "en-IN",
    { ...defaultOptions, ...options, timeZone: "Asia/Kolkata" }
  );
}

export function getInitials(name = "") {
  if (!name) return "??";

  const words = name.trim().split(" ");

  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }

  return (
    words[0][0] + words[1][0]
  ).toUpperCase();
}

/** Task dropdown label — "Name (Department)" */
export function formatTaskUserOptionLabel(user) {
  const name = user?.name ?? "";
  const dept =
    user?.department?.name ??
    (typeof user?.department === "string" ? user.department : "");
  return dept ? `${name} (${dept})` : name;
}

export function mapTaskUserToOption(user) {
  return {
    ...user,
    id: user.id,
    name: formatTaskUserOptionLabel(user),
  };
}

export const extractList = (res) => {
  const d = res.data;
  const raw = d?.data?.items ?? d?.data?.data ?? d?.data ?? d ?? [];
  return Array.isArray(raw) ? raw : [];
};

export const maskTaskId = (id) => {
  if (!id) return "";
  const pattern = `TSK${id}Z${id * 7}`; 
  return btoa(pattern).replace(/=/g, "");
};

// recurringHelper.js
// helpers/recurringHelper.js
const WEEKDAYS_MAP = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const MONTHS_MAP = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// monthly ordinal helper
function getOrdinal(n) {
  const i = parseInt(n, 10);
  const j = i % 10, k = i % 100;
  if (j === 1 && k !== 11) return i + "st";
  if (j === 2 && k !== 12) return i + "nd";
  if (j === 3 && k !== 13) return i + "rd";
  return i + "th";
}

export function parseRecurrence(task) {
  if (!task.recurrence_type) return "-";

  switch (task.recurrence_type.toLowerCase()) {
    case "daily":
      return "Daily";

    case "weekly":
      if (!task.recurrence_weekdays) return "-";
      try {
        const days = JSON.parse(task.recurrence_weekdays); // ["2","3"]
        return days
          .map(d => WEEKDAYS_MAP[parseInt(d, 10)])
          .join(", ");
      } catch {
        return "-";
      }

    case "monthly":
      if (!task.recurrence_month_dates) return "-";
      try {
        const dates = JSON.parse(task.recurrence_month_dates);
        return dates.map(d => getOrdinal(d)).join(", ");
      } catch {
        return "-";
      }

    case "yearly":
      if (!task.recurrence_year_dates) return "-";
      try {
        const dates = JSON.parse(task.recurrence_year_dates); // ["03-09"]
        return dates
          .map(d => {
            const [month, day] = d.split("-").map(Number);
            return `${MONTHS_MAP[month - 1]} ${day}`;
          })
          .join(", ");
      } catch {
        return "-";
      }

    default:
      return "-";
  }
}
