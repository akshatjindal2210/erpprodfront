import { formatDate } from "@/platform/utils/core/utilHelper";
import { JOB_STATUS, PRIORITY, SOURCE, STAGE, STAGE_GROUP, rupeesLabel } from "@/apps/hrms/lib/recruitmentUtils";
import { hrmsAuditAtField, hrmsAuditBy, hrmsEmpCodeCell, hrmsEmpty, hrmsNameCell } from "./hrmsListCells";

export function hrmsPill(label, cls = "bg-slate-50 text-slate-600 border-slate-200") {
  if (!label) return <span className="text-[10px] text-slate-400">—</span>;
  return <span className={`px-2 py-0.5 border text-[9px] font-black uppercase tracking-widest whitespace-nowrap ${cls}`}>{label}</span>;
}

/** IMS status: ● approved (published / closed) · ○ not approved (pending / rejected). */
const jobStatusCell = (v, row) => hrmsPill(`${row.approved ? "●" : "○"} ${v}`, JOB_STATUS[row.status]?.color);
const dueCell = (_, row) => hrmsPill(row.duedisplay, row.duestate === "overdue" ? "bg-rose-50 text-rose-600 border-rose-100" : undefined);
const stageCell = (v) => hrmsPill(STAGE[v]?.label || v, STAGE[v]?.color);
const dateCell = (v) => <span className="text-[10px] font-bold text-slate-700 tabular-nums">{v ? formatDate(v) : "—"}</span>;
const countCell = (v) => <span className="text-[11px] font-black text-indigo-600 tabular-nums">{v ?? 0}</span>;
const positionsCell = (_, row) => <span className="text-[11px] font-black text-slate-700 tabular-nums">{row.filled} / {row.positions}</span>;

export const JOB_HEADERS = [
  ["Docno", "docno", hrmsEmpCodeCell, { fixed: true, width: "70px" }],
  ["Job No", "slug", hrmsEmpCodeCell, { width: "110px" }],
  ["Title", "title", hrmsNameCell, { width: "200px" }],
  ["Department", "department", hrmsEmpty, { width: "130px" }],
  ["Filled / Positions", "filled", positionsCell, { width: "110px", align: "center" }],
  ["Applications", "applied", countCell, { width: "100px", align: "center" }],
  ["Priority", "prioritydisplay", (v, row) => hrmsPill(v, PRIORITY[row.priority]?.color), { width: "90px" }],
  ["Target Date", "targetdt", dateCell, { width: "100px" }],
  ["Due", "duedisplay", dueCell, { width: "100px" }],
  ["Status", "statusdisplay", jobStatusCell, { width: "120px" }],
  ["Created By", "userc", hrmsAuditBy, { width: "130px" }],
  ["Created At", "datec", (_, row) => hrmsAuditAtField(row, "datec"), { width: "150px" }],
  ["Updated By", "usere", hrmsAuditBy, { width: "130px" }],
  ["Updated At", "datee", (_, row) => hrmsAuditAtField(row, "datee"), { width: "150px" }],
  ["Approved By", "usera", hrmsAuditBy, { width: "130px" }],
  ["Approved At", "datea", (_, row) => hrmsAuditAtField(row, "datea"), { width: "150px" }],
  ["Remark", "remark", hrmsAuditBy, { width: "160px" }],
];
export const JOB_STATUS_COLUMN = 9;

export const REGISTER_HEADERS = [
  ["Docno", "docno", hrmsEmpCodeCell, { fixed: true, width: "70px" }],
  ["Application No", "appno", hrmsEmpCodeCell, { width: "120px" }],
  ["Candidate", "name", hrmsNameCell, { width: "160px" }],
  ["Mobile", "mobile", hrmsEmpty, { width: "110px" }],
  ["Job No", "slug", hrmsEmpCodeCell, { width: "110px" }],
  ["Job", "jobtitle", hrmsNameCell, { width: "200px" }],
  ["Status", "stagegroup", (v) => hrmsPill(STAGE_GROUP[v]?.label), { width: "110px" }],
  ["Stage", "stage", stageCell, { width: "110px" }],
  ["Experience", "expdisplay", hrmsEmpty, { width: "110px" }],
  ["Expected CTC", "expsal", (v) => hrmsEmpty(rupeesLabel(v)), { width: "120px" }],
  ["Source", "source", (v) => hrmsEmpty(SOURCE[v] || v), { width: "110px" }],
  ["Filled By", "userc", hrmsAuditBy, { width: "150px" }],
  ["Applied At", "datec", (_, row) => hrmsAuditAtField(row, "datec"), { width: "150px" }],
  ["Updated By", "usere", hrmsAuditBy, { width: "130px" }],
  ["Updated At", "datee", (_, row) => hrmsAuditAtField(row, "datee"), { width: "150px" }],
  ["Reject Reason", "rejreason", hrmsAuditBy, { width: "160px" }],
];
export const REGISTER_STATUS_COLUMN = 6;
