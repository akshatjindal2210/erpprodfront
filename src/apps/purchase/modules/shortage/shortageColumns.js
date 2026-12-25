import { Layers, List } from "lucide-react";
import { formatDateTime, formatDocDate } from "@/platform/utils/core/utilHelper";
import { isShortageAuthorized, latestShortageRemark } from "@/apps/ims/modules/shortage/shortageStatus";

/** Calendar YYYY-MM (date prefix, no TZ shift). */
export function shortageYearMonthKey(value) {
  const m = String(value ?? "").trim().match(/^(\d{4}-\d{2})(?:-\d{2})?/);
  return m ? m[1] : "";
}

export function formatShortageMonthDate(value) {
  const ym = shortageYearMonthKey(value);
  return ym ? (formatDocDate(`${ym}-01`) || "—") : "—";
}

const monthCell = (v) => (
  <span className="text-[10px] font-bold text-indigo-700 tabular-nums whitespace-nowrap">{formatShortageMonthDate(v)}</span>
);
const monthCol = (field) => ["Month", field, monthCell, { width: "110px", copyValue: (row) => formatShortageMonthDate(row[field]) }];

/** item weight × qty → display text (same as IMS). */
function weightText(weight, qty) {
  if (weight == null || weight === "") return "—";
  const n = Number(weight) * Number(qty ?? 0);
  return Number.isFinite(n) ? (Math.round(n * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—";
}

function weightTitle(weight, qty) {
  if (weight == null || weight === "") return "Item weight not set in item master";
  const q = Number(qty ?? 0);
  return `RM weight: ${Number(weight).toLocaleString(undefined, { maximumFractionDigits: 6 })} kg × Qty: ${q.toLocaleString()} = ${weightText(weight, q)} kg`;
}

export const SHORTAGE_PAGE_TABS = [
  { id: "master", label: "Master-wise", icon: Layers },
  { id: "item-wise", label: "Item-wise", icon: List },
];

function typeBadgeClass(type) {
  if (type === "Deviation") return "bg-amber-50 text-amber-700 border border-amber-200";
  if (type === "PPC") return "bg-blue-50 text-blue-700 border border-blue-200";
  if (type === "WIP") return "bg-violet-50 text-violet-700 border border-violet-200";
  return "bg-slate-50 text-slate-600 border border-slate-200";
}

function drillButton(label, onClick, title) {
  if (!onClick) {
    return <span className="font-bold text-slate-800 uppercase text-[11px] tracking-tight">{label}</span>;
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="font-bold text-indigo-600 uppercase text-[11px] tracking-tight hover:underline cursor-pointer"
      title={title}
    >
      {label}
    </button>
  );
}

export function shortageMasterSearchParts(row) {
  return [
    row.item_code,
    row.itemcode,
    row.item_desc,
    row.primitem_code,
    row.grpname,
    row.total_shortage_qty,
    row.produced_qty,
    row.remaining_balance,
    row.entry_count,
    row.year_month,
    row.approved_by_name,
    ...(row.type_qty || []).map((x) => `${x.type} ${x.qty}`),
  ];
}

export function shortageItemWiseSearchParts(row) {
  return [
    row.id,
    row.item_code,
    row.itemcode,
    row.item_desc,
    row.primitem_code,
    row.grpname,
    row.type,
    row.qty,
    latestShortageRemark(row.remarks),
    row.created_by_name,
    row.created_by,
  ];
}

/** Master row = many entries: Authorized when all approved, Partial when some, else Pending. */
function masterApprovalStatus(row) {
  const total = Number(row?.entry_count ?? 0);
  const done = Number(row?.approved_count ?? 0);
  if (total > 0 && done >= total) return ["● Authorized", "bg-emerald-50 text-emerald-600 border-emerald-100"];
  if (done > 0) return [`◐ Partial (${done}/${total})`, "bg-sky-50 text-sky-600 border-sky-100"];
  return ["○ Pending", "bg-amber-50 text-amber-600 border-amber-100"];
}

export function buildShortageMasterHeaders({ onDrillToItems } = {}) {
  return [
    [
      "Item Code",
      "item_code",
      (v, row) =>
        drillButton(
          v || row.itemcode || "—",
          onDrillToItems ? () => onDrillToItems(row) : null,
          `View ${Number(row.entry_count ?? 0)} entr${Number(row.entry_count ?? 0) === 1 ? "y" : "ies"} in Item-wise`
        ),
      { fixed: true, width: "140px" },
    ],
    ["Primary", "primitem_code", (v) => (
      <span className="text-[10px] font-semibold text-slate-600 uppercase">{v || "—"}</span>
    ), { width: "120px" }],
    ["Group", "grpname", (v) => (
      <span className="text-[10px] font-medium text-slate-500 uppercase">{v || "—"}</span>
    ), { width: "120px" }],
    ["Description", "item_desc", (v) => <span className="text-[10px] text-slate-500 truncate block italic">{v || "—"}</span>, { width: "200px" }],
    /* Hide we not need currently, but keep for future reference
    [
      "Entries",
      "entry_count",
      (v, row) =>
        drillButton(
          <span className="font-black text-[11px] tabular-nums">{Number(v ?? 0).toLocaleString()}</span>,
          onDrillToItems ? () => onDrillToItems(row) : null,
          `Open ${Number(v ?? 0).toLocaleString()} entr${Number(v ?? 0) === 1 ? "y" : "ies"} in Item-wise`
        ),
      { width: "60px", align: "center" },
    ],
    */
    monthCol("year_month"),
    ["Types", "type_qty", (v) => {
      const list = Array.isArray(v) ? v : [];
      if (!list.length) return <span className="text-[10px] text-slate-400">—</span>;
      return (
        <div className="flex flex-wrap gap-1">
          {list.map(({ type, qty }) => (
            <span key={type} className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${typeBadgeClass(type)}`}>
              {type} ({Number(qty).toLocaleString()})
            </span>
          ))}
        </div>
      );
    }, { width: "180px", copyValue: (row) => (row.type_qty || []).map(({ type, qty }) => `${type} (${qty})`).join(", ") }],
    ["Weight (KG)", "item_weight", (_v, row) => (
      <span className="font-semibold text-slate-700 text-[11px] tabular-nums cursor-help" title={weightTitle(row.item_weight, row.total_shortage_qty)}>
        {weightText(row.item_weight, row.total_shortage_qty)}
      </span>
    ), { width: "100px", align: "center", copyValue: (row) => weightText(row.item_weight, row.total_shortage_qty) }],
    ["Total Shortage", "total_shortage_qty", (v) => (
      <span className="font-black text-slate-800 text-[11px] tabular-nums">{Number(v ?? 0).toLocaleString()}</span>
    ), { width: "120px", align: "center" }],
    ["Pack", "produced_qty", (v) => (
      <span className="font-bold text-indigo-700 text-[11px] tabular-nums">{Number(v ?? 0).toLocaleString()}</span>
    ), { width: "110px", align: "center" }],
    ["Balance", "remaining_balance", (v) => {
      const n = Number(v ?? 0);
      const tone = n < 0 ? "text-rose-600" : n === 0 ? "text-slate-500" : "text-emerald-700";
      return <span className={`font-black text-[11px] tabular-nums ${tone}`}>{n.toLocaleString()}</span>;
    }, { width: "110px", align: "center" }],
    /*
    Commented out because we don't need these columns for now, but keep for future reference 16-12-2026 by me
    ["Approved Status", "approved", (_v, row) => {
      const [label, tone] = masterApprovalStatus(row);
      return (
        <span className={`px-2 py-0.5 text-[9px] font-black uppercase border whitespace-nowrap ${tone}`}>{label}</span>
      );
    }, { width: "140px", copyValue: (row) => masterApprovalStatus(row)[0] }],
    ["Approved By", "approved_by_name", (v, row) => (
      <span className="text-[10px] text-slate-500 truncate block" title={v || row?.approved_by || ""}>{v || row?.approved_by || "—"}</span>
    ), { width: "140px" }],
    */
    ["Approved At", "approved_at", (v) => (
      <span className="text-[10px] text-slate-400 font-medium">{v ? formatDateTime(v) : "—"}</span>
    ), { width: "150px", copyValue: (row) => (row.approved_at ? formatDateTime(row.approved_at) : "—") }],
  ];
}

export function buildShortageItemWiseHeaders() {
  return [
    ["Shortage No", "id", (v) => <span className="font-mono text-indigo-600 font-bold text-[10px]">{v}</span>, { fixed: true, width: "80px" }],
    ["Item Code", "item_code", (v, row) => (
      <span className="font-bold text-slate-800 uppercase text-[11px] tracking-tight">{v || row.itemcode || "—"}</span>
    ), { fixed: true, width: "140px" }],
    ["Primary", "primitem_code", (v) => (
      <span className="text-[10px] font-semibold text-slate-600 uppercase">{v || "—"}</span>
    ), { width: "120px" }],
    ["Group", "grpname", (v) => (
      <span className="text-[10px] font-medium text-slate-500 uppercase">{v || "—"}</span>
    ), { width: "120px" }],
    ["Description", "item_desc", (v) => <span className="text-[10px] text-slate-500 truncate block italic">{v || "—"}</span>, { width: "180px" }],
    monthCol("month"),
    ["Type", "type", (v) => (
      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${typeBadgeClass(v)}`}>{v}</span>
    ), { width: "110px" }],
    ["Weight (KG)", "item_weight", (_v, row) => (
      <span className="font-semibold text-slate-700 text-[11px] tabular-nums cursor-help" title={weightTitle(row.item_weight, row.qty)}>
        {weightText(row.item_weight, row.qty)}
      </span>
    ), { width: "100px", align: "center", copyValue: (row) => weightText(row.item_weight, row.qty) }],
    ["Qty", "qty", (v) => <span className="font-black text-slate-700 text-[11px]">{v}</span>, { width: "80px", align: "center" }],
    ["Remarks", "remarks", (v) => {
      const text = latestShortageRemark(v);
      return (
        <span className="text-[10px] text-slate-500 truncate block" title={text || ""}>
          {text || "—"}
        </span>
      );
    }, { width: "160px", copyValue: (row) => latestShortageRemark(row.remarks) || "—" }],
    ["Status", "statuscode", (_v, row) => (
      <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${isShortageAuthorized(row) ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-amber-50 text-amber-600 border-amber-100"}`}>
        {isShortageAuthorized(row) ? "● AUTHORIZED" : "○ PENDING"}
      </span>
    ), { width: "120px", copyValue: (row) => (isShortageAuthorized(row) ? "Authorized" : "Pending") }],
    ["Created By", "created_by_name", (v, row) => <span className="text-[10px] text-slate-500">{v || row?.created_by || "—"}</span>, { width: "110px" }],
    ["Created At", "created_at", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
    ["Updated By", "updated_by_name", (v, row) => <span className="text-[10px] text-slate-500">{v || row?.updated_by || "—"}</span>, { width: "110px" }],
    ["Updated At", "updated_at", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
    ["Approved By", "approved_by_name", (v, row) => <span className="text-[10px] text-slate-500">{v || row?.approved_by || "—"}</span>, { width: "110px" }],
    ["Approved At", "approved_at", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
  ];
}
