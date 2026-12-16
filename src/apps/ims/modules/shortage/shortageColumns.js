import { Layers, List } from "lucide-react";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { latestShortageRemark, shortageStatusLabel, shortageStatusOf, SHORTAGE_STATUS } from "@/apps/ims/modules/shortage/shortageStatus";

/** Calendar YYYY-MM (date prefix, no TZ shift). */
export function shortageYearMonthKey(value) {
  const m = String(value ?? "").trim().match(/^(\d{4}-\d{2})(?:-\d{2})?/);
  return m ? m[1] : "";
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-01" → "Oct 2026". */
export function formatShortageMonthDate(value) {
  const ym = shortageYearMonthKey(value);
  if (!ym) return "—";
  const [year, month] = ym.split("-");
  const name = MONTH_SHORT[Number(month) - 1];
  return name ? `${name} ${year}` : "—";
}

const monthCell = (v) => (
  <span className="text-[10px] font-bold text-indigo-700 tabular-nums whitespace-nowrap">{formatShortageMonthDate(v)}</span>
);
const monthCol = (field) => ["Month", field, monthCell, { width: "110px", copyValue: (row) => formatShortageMonthDate(row[field]) }];

/** Item weight (KG) × qty, rounded to 2 decimals; null when item master has no weight. */
function weightKg(weight, qty) {
  if (weight == null || weight === "") return null;
  const n = Number(weight) * Number(qty ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function formatWeightKg(weight, qty) {
  const n = weightKg(weight, qty);
  return n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function weightKgTitle(weight, qty) {
  if (weight == null || weight === "") return "Item weight not set in item master";
  const q = Number(qty ?? 0);
  return `Item weight: ${Number(weight).toLocaleString(undefined, { maximumFractionDigits: 6 })} kg × Qty: ${q.toLocaleString()} = ${formatWeightKg(weight, q)} kg`;
}

// Virtual key (not on row) so Excel export uses copyValue (weight × qty), not raw item_weight.
const weightCol = (qtyField) => ["Weight (KG)", "shortage_weight_kg", (_v, row) => (
  <span className="font-semibold text-slate-700 text-[11px] tabular-nums cursor-help" title={weightKgTitle(row.item_weight, row[qtyField])}>
    {formatWeightKg(row.item_weight, row[qtyField])}
  </span>
), { width: "100px", align: "center", copyValue: (row) => weightKg(row.item_weight, row[qtyField]) ?? "—" }];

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
    row.remarks,
    row.created_by_name,
    row.created_by,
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
    row.remarks,
    row.created_by_name,
    row.created_by,
    row.job_card_no, // quick search by job card (e.g. JC-14322 / 14322)
  ];
}

export function buildShortageMasterHeaders({ onDrillToItems, showPendingAudit = false, showRejectAudit = false } = {}) {
  const cols = [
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
    weightCol("full_shortage_qty"), // total weight: all types incl. Deviation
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
  ];

  if (showPendingAudit) {
    cols.push(
      ["Remarks", "remarks", (v) => {
        const text = latestShortageRemark(v);
        return (
          <span className="text-[10px] text-slate-500 whitespace-pre-line block max-h-28 overflow-auto" title={text || ""}>
            {text || "—"}
          </span>
        );
      }, { width: "200px", copyValue: (row) => latestShortageRemark(row.remarks) || "—" }],
      ["Created By", "created_by_name", (v, row) => (
        <span className="text-[10px] text-slate-500">{v || row?.created_by || "—"}</span>
      ), { width: "110px" }],
      ["Created At", "created_at", (v) => (
        <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>
      ), { width: "150px" }],
    );
  }

  // Action Pending → Rejected: why / who / when Production rejected it.
  if (showRejectAudit) {
    cols.push(
      ["Reject Remark", "reject_remark", (v) => (
        <span className="text-[10px] text-rose-700 font-semibold whitespace-pre-line block max-h-28 overflow-auto" title={v || ""}>
          {v || "—"}
        </span>
      ), { width: "220px" }],
      ["Rejected By", "rejected_by", (v) => <span className="text-[10px] text-slate-600 font-semibold">{v || "—"}</span>, { width: "120px" }],
      ["Rejected At", "rejected_at", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
    );
  }

  return cols;
}

/** Item-wise status badge. */
function entryStatus(row) {
  const code = shortageStatusOf(row);
  const label = shortageStatusLabel(code);
  if (code === SHORTAGE_STATUS.CANCELLED) {
    return [label, "bg-slate-100 text-slate-500 border-slate-200"];
  }
  if (code === SHORTAGE_STATUS.REJECTED) {
    return [label, "bg-rose-50 text-rose-600 border-rose-100"];
  }
  if (code === SHORTAGE_STATUS.APPROVED || code === SHORTAGE_STATUS.ACCEPTED) {
    return [label, "bg-emerald-50 text-emerald-600 border-emerald-100"];
  }
  return [label, "bg-amber-50 text-amber-600 border-amber-100"];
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
    weightCol("qty"),
    ["Qty", "qty", (v) => <span className="font-black text-slate-700 text-[11px]">{v}</span>, { width: "80px", align: "center" }],
    ["Remarks", "remarks", (v) => {
      const text = latestShortageRemark(v);
      return (
        <span className="text-[10px] text-slate-500 whitespace-pre-line block max-h-28 overflow-auto" title={text || ""}>
          {text || "—"}
        </span>
      );
    }, { width: "240px", copyValue: (row) => latestShortageRemark(row.remarks) || "—" }],
    // Status = numeric status (0–3); badge Rejected (2) or Cancelled (3). Job card chip when linked.
    ["Status", "approved", (_, row) => {
      const [label, tone] = entryStatus(row);
      return (
        <span className="inline-flex flex-col gap-0.5 whitespace-nowrap">
          {/* same fixed width → status badge and job card chip (below it) line up */}
          <span className={`w-[88px] py-0.5 text-center text-[9px] font-black uppercase border ${tone}`}>{label}</span>
          {row.job_card_no ? (
            <span className="w-[88px] py-0.5 text-center text-[9px] font-black uppercase border bg-indigo-50 text-indigo-600 border-indigo-100">
              {row.job_card_no}
            </span>
          ) : null}
        </span>
      );
    }, { width: "120px", copyValue: (row) => [entryStatus(row)[0], row.job_card_no].filter(Boolean).join(" · ") }],
    ["Created By", "created_by_name", (v, row) => <span className="text-[10px] text-slate-500">{v || row?.created_by || "—"}</span>, { width: "110px" }],
    ["Created At", "created_at", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
    ["Updated By", "updated_by_name", (v, row) => <span className="text-[10px] text-slate-500">{v || row?.updated_by || "—"}</span>, { width: "110px" }],
    ["Updated At", "updated_at", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
    ["Approved By", "approved_by_name", (v, row) => <span className="text-[10px] text-slate-500">{v || row?.approved_by || "—"}</span>, { width: "110px" }],
    ["Approved At", "approved_at", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
  ];
}
