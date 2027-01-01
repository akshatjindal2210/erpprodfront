export const RECRUITMENT_MODULE = "hrms_job_opening";
export const APPLICATION_MODULE = "hrms_job_application";

/** Pill colours only; job text comes from the backend `*display` fields. */
const TONE = {
  green: "bg-emerald-50 text-emerald-600 border-emerald-100",
  amber: "bg-amber-50 text-amber-600 border-amber-100",
  red: "bg-rose-50 text-rose-600 border-rose-100",
  slate: "bg-slate-50 text-slate-600 border-slate-200",
  indigo: "bg-indigo-50 text-indigo-600 border-indigo-100",
  violet: "bg-violet-50 text-violet-600 border-violet-100",
  orange: "bg-orange-50 text-orange-600 border-orange-100",
};

export const JOB_STATUS = {
  pending: { label: "Pending", color: TONE.amber },
  published: { label: "Published", color: TONE.green },
  closed: { label: "Closed", color: TONE.slate },
  rejected: { label: "Rejected", color: TONE.red },
};

export const STAGE = {
  applied: { label: "Applied", color: TONE.slate },
  shortlisted: { label: "Shortlisted", color: TONE.indigo },
  interview: { label: "Interview", color: TONE.violet },
  selected: { label: "Selected", color: TONE.green },
  rejected: { label: "Rejected", color: TONE.red },
};

export const PRIORITY = {
  low: { label: "Low", color: TONE.slate },
  medium: { label: "Medium", color: TONE.amber },
  high: { label: "High", color: TONE.red },
  urgent: { label: "Urgent", color: "bg-rose-600 text-white border-rose-600" },
};

export const RESULT = {
  pass: { label: "Pass", color: TONE.green },
  fail: { label: "Fail", color: TONE.red },
};

export const MODE_OPTIONS = [
  { value: "online", label: "Online", detail: "Video call (Meet / Zoom / Teams)" },
  { value: "offline", label: "Offline", detail: "In person at the office / plant" },
  { value: "phone", label: "Phone", detail: "Phone call" },
];
export const RESULT_OPTIONS = [
  { value: "pass", label: "Pass", detail: "Move ahead — next round or select" },
  { value: "fail", label: "Fail", detail: "Not suitable — reject" },
];

export function listPicker(rows) {
  return {
    fetchService: async ({ search = "" } = {}) => {
      const q = search.trim().toLowerCase();
      const data = rows.filter((r) => !q || `${r.label} ${r.detail}`.toLowerCase().includes(q));
      return { data, total: data.length };
    },
    getByIdService: async (value) => rows.find((r) => r.value === value) || null,
  };
}

/** File types the server accepts (checked by file bytes) for job attachments and "File upload" answers. */
export const FILE_ACCEPT = ".pdf,.doc,.docx,.jpg,.jpeg,.png";

export function careersUrl(slug, base) {
  const root = String(base || "").trim().replace(/\/+$/, "");
  if (typeof window === "undefined" || !slug || !root) return "";
  return `${root}/careers/${slug}`;
}

export function userPicker(users) {
  const rows = users.map((u) => ({
    ...u,
    detail: [u.designation, u.department].filter(Boolean).join(" · ") || u.username,
  }));
  return {
    fetchService: async ({ search = "" } = {}) => {
      const q = search.trim().toLowerCase();
      const data = rows.filter((u) => !q || `${u.name} ${u.username} ${u.detail}`.toLowerCase().includes(q));
      return { data, total: data.length };
    },
    getByIdService: async (username) => rows.find((u) => u.username === username) || null,
  };
}

const JOB_FIELDS = [
  "title", "description", "department", "location", "jobtype", "opening", "positions", "qualification",
  "expmin", "expmax", "salmin", "salmax", "salper", "skills", "reason", "priority", "targetdt",
];

/** Same body for create / update / form-builder save. Empty number = "". */
export function jobPayload(job) {
  const body = {};
  JOB_FIELDS.forEach((key) => {
    body[key] = job?.[key] ?? "";
  });
  body.form = job?.form || [];
  body.fields = job?.fields || {};
  body.priority = job?.priority || "medium";
  body.jobtype = job?.jobtype || "full_time";
  body.opening = job?.opening || "new";
  body.positions = job?.positions ?? 1;
  body.expmin = job?.expmin ?? 0;
  body.salper = job?.salper || "month";
  return body;
}

/** Applications pages still use these labels (jobs use backend `*display` fields). */
export const GENDER = { male: "Male", female: "Female", other: "Other" };
export const SOURCE = { public: "Careers page", website: "Website", hr: "HR", reference: "Reference" };

export const rupeesLabel = (n) => (n == null || n === "" ? "" : `₹${Number(n).toLocaleString("en-IN")}`);

export const STAGE_GROUP = {
  pending: { label: "Pending", stages: ["applied"] },
  process: { label: "In Process", stages: ["shortlisted", "interview"] },
  selected: { label: "Selected", stages: ["selected"] },
  rejected: { label: "Rejected", stages: ["rejected"] },
};
export const stageGroupOf = (stage) => Object.keys(STAGE_GROUP).find((g) => STAGE_GROUP[g].stages.includes(stage)) || "";
export const STAGE_GROUP_OPTIONS = [{ value: "", label: "All" }, ...Object.entries(STAGE_GROUP).map(([value, g]) => ({ value, label: g.label }))];
export const SOURCE_OPTIONS = [{ value: "", label: "All" }, ...Object.entries(SOURCE).map(([value, label]) => ({ value, label }))];
