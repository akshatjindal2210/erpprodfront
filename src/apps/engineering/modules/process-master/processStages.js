/** stage int — keep values in sync with backend PROCESS_STAGE. Add next as 5, 6, … */
export const PROCESS_STAGE = { START: 1, MID: 2, END: 3, CONNECTIVITY: 4 };
export const DEFAULT_STAGE = PROCESS_STAGE.MID;

export const PROCESS_STAGES = [
  { value: 1, label: "START", tone: "bg-emerald-50 text-emerald-700 border-emerald-100" },
  { value: 2, label: "MID", tone: "bg-slate-50 text-slate-600 border-slate-100" },
  { value: 3, label: "END", tone: "bg-rose-50 text-rose-700 border-rose-100" },
  { value: 4, label: "CONNECTIVITY", tone: "bg-sky-50 text-sky-700 border-sky-100" },
];

export const toStage = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_STAGE;
};

export const stageMeta = (v) => {
  const value = toStage(v);
  return PROCESS_STAGES.find((s) => s.value === value) || { value, label: String(value), tone: "bg-slate-50 text-slate-600 border-slate-100" };
};
