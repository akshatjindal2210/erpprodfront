"use client";

import { useEffect, useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";
import { toast } from "react-toastify";

import { jobCardService } from "@/apps/production/lib/services/jobCard";
import { JC_REGISTER_DEFAULT_DAYS } from "@/apps/production/modules/jc/jobCard.config";
import { formatShortageMonthDate } from "@/apps/production/modules/shortage/shortageColumns";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import AppListFooter from "@/ui/common/list/listPageFooter";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import DataTable from "@/ui/primitives/DataTable";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { auditPair } from "@/platform/utils/list/auditListUi";

/**
 * Maintain Job Card → Register → Shortage Log: prod_jc accept rows (deleted ones too), newest first.
 * Date filter on the accept date.
 */

const MODULE = "production_job_card";
const PAGE_CHUNK = 100;

const text = (v) => <span className="text-[10px] text-slate-600 truncate block">{v || "—"}</span>;
const num = (v) => <span className="font-black text-slate-700 text-[11px] tabular-nums">{v == null ? "—" : Number(v).toLocaleString()}</span>;
const badge = (label, tone) => <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${tone}`}>{label}</span>;

/** Pending = no job card yet · Linked = on a job card · Deleted = accept removed. */
function statusOf(row) {
  if (row.isdel) return ["Deleted", "bg-slate-100 text-slate-500 border-slate-200"];
  if (row.mjcdocno) return ["Linked", "bg-emerald-50 text-emerald-600 border-emerald-100"];
  return ["Pending", "bg-amber-50 text-amber-600 border-amber-100"];
}

/** toola: true Yes · false No · null Pending. */
function toolingOf(row) {
  if (row.toola === true) return "Yes";
  if (row.toola === false) return "No";
  return "Pending";
}

const itemsText = (row) => (row.items || []).map((it) => `${it.item_code} (${Number(it.qty).toLocaleString()})`).join(", ");

const HEADERS = [
  ["Doc No", "docno", (v) => <span className="font-mono text-indigo-600 font-bold text-[11px]">{v}</span>, { width: "90px" }],
  ["Prime Item", "prime_item_code", (v) => <span className="font-bold text-slate-800 uppercase text-[11px]">{v || "—"}</span>, { width: "150px" }],
  ["Item Description", "prime_item_desc", (v) => <span className="text-[10px] text-slate-500 italic truncate block">{v || "—"}</span>, { width: "220px" }],
  ["Month", "month", (v) => <span className="text-[10px] font-bold text-indigo-700 tabular-nums">{formatShortageMonthDate(v)}</span>, { width: "110px", copyValue: (row) => formatShortageMonthDate(row.month) }],
  ["Qty", "qty", num, { width: "110px", align: "center" }],
  ["Items (Qty)", "items", (v) => (
    <div className="flex flex-wrap gap-1 py-0.5">
      {(v || []).map((it) => (
        <span key={it.item_code} className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-50 text-slate-700 border border-slate-200 whitespace-nowrap">
          {it.item_code} <span className="text-indigo-600 tabular-nums">({Number(it.qty).toLocaleString()})</span>
        </span>
      ))}
    </div>
  ), { width: "300px", sortable: false, copyValue: itemsText }],
  ["Status", "status", (_v, row) => badge(...statusOf(row)), { width: "100px", copyValue: (row) => statusOf(row)[0] }],
  ["Job Card No", "job_card_no", (v) => <span className={v ? "font-mono text-indigo-600 font-bold text-[11px]" : "text-slate-400 text-[10px]"}>{v || "—"}</span>, { width: "130px" }],
  ["Tooling", "toola", (_v, row) => text(toolingOf(row)), { width: "90px", copyValue: toolingOf }],
  ["Tooling Remark", "toolr", text, { width: "180px" }],
  ["Remarks", "remarks", text, { width: "180px" }],
  ...auditPair("Accepted", "usera", "datea"),
  ...auditPair("Updated", "usere", "datee"),
  ...auditPair("Deleted", "userd", "dated"),
];

/**
 * Register → Shortage Log tab. Selecting a row loads its job card (linked JC, else the draft of the accept),
 * so the toolbar works the same as JC Register (New / Edit / Approve / Delete / View / Activity Log).
 */
export default function ShortageLogTab({ refreshKey, viewMode, onDataChange, onSelectCard }) {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(MODULE, "view"), [canAccess]);
  const dateDefaults = useViewDateFilterDefaults(viewAccess, JC_REGISTER_DEFAULT_DAYS);
  // null = default dates (they can change once permissions load)
  const [picked, setPicked] = useState(null);
  const range = picked || { from: dateDefaults.from, to: dateDefaults.to };
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ key: "docno", dir: "desc" });
  const [limit, setLimit] = useState(PAGE_CHUNK);
  const [selectedDocno, setSelectedDocno] = useState(null);

  /** Row → its job card for the toolbar. Example: accept 4 linked to JC 120 → card 120 · not linked → draft 4. */
  const selectRow = async (docno) => {
    const row = loaded.rows.find((r) => String(r.docno) === String(docno));
    setSelectedDocno(row ? row.docno : null);
    onSelectCard(null);
    if (!row) return;
    if (row.isdel) return toast.info("This accept is deleted — nothing to open.");
    try {
      const res = await jobCardService.getById(row.mjcdocno || row.docno);
      if (res?.data) onSelectCard(res.data);
    } catch (err) {
      toast.error(err?.message || "Could not load the job card.");
    }
  };

  // `loading` = rows for this query have not arrived yet
  const queryKey = JSON.stringify({ range, refreshKey });
  const [loaded, setLoaded] = useState({ key: "", rows: [] });
  const loading = loaded.key !== queryKey;

  useEffect(() => {
    let alive = true;
    async function load() {
      let rows = [];
      try {
        const res = await jobCardService.getShortageLog({ from_date: range.from || "", to_date: range.to || "" });
        if (Array.isArray(res?.data)) rows = res.data;
      } catch (err) {
        toast.error(err?.message || "Failed to load shortage log.");
      }
      if (alive) setLoaded({ key: queryKey, rows });
    }
    void load();
    return () => {
      alive = false;
    };
  }, [queryKey]); // eslint-disable-line react-hooks/exhaustive-deps -- range is inside queryKey

  const rows = useMemo(() => {
    let data = loaded.rows;
    if (search.trim()) {
      data = applyClientSearch(data, search, {
        skipSort: true,
        getParts: (r) => [r.docno, r.prime_item_code, r.prime_item_desc, r.job_card_no, statusOf(r)[0], ...(r.items || []).map((it) => it.item_code)],
      });
    }
    return sortRowsByKey(data, sort.key, sort.dir);
  }, [loaded.rows, search, sort]);

  const visibleRows = useMemo(() => rows.slice(0, limit), [rows, limit]);

  useEffect(() => {
    onDataChange?.({ rows, headers: HEADERS });
  }, [rows, onDataChange]);

  return (
    <>
      <ListPageFilterStrip>
        <DateRangeFilter
          showDate
          fromDate={range.from}
          toDate={range.to}
          minDate={dateDefaults.minDate || undefined}
          maxDate={dateDefaults.maxDate || undefined}
          showSearchButton
          applyOnSearchEnter={false}
          searchVariant="quick"
          onApply={(data) => {
            setPicked({ from: data.fromDate || "", to: data.toDate || "" });
            setLimit(PAGE_CHUNK);
          }}
          onReset={() => {
            setSearch("");
            setLimit(PAGE_CHUNK);
            setPicked(null);
          }}
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v);
            setLimit(PAGE_CHUNK);
          }}
          searchPlaceholder="Search doc no, prime item, item code, job card..."
          searchLabel="Search Shortage Log"
        />
      </ListPageFilterStrip>

      <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
        <DataTable
          headers={HEADERS}
          data={visibleRows}
          loading={loading}
          viewMode={viewMode}
          allowCopy
          sortKey={sort.key}
          sortDir={sort.dir}
          onSort={(key) => {
            setLimit(PAGE_CHUNK);
            setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }));
          }}
          getRowId={(r) => r.docno}
          showSelection
          selectedId={selectedDocno}
          onSelect={(docno) => void selectRow(docno)}
          getRowClassName={(r) => (r.isdel ? "[&_td]:text-slate-400" : "")}
          onLoadMore={() => setLimit((n) => n + PAGE_CHUNK)}
          hasMore={visibleRows.length < rows.length}
          totalItems={rows.length}
          emptyIcon={ClipboardList}
          emptyMessage="No shortage accepted in this period"
          cardConfig={{ titleKey: "prime_item_code", badgeIndices: ["status", "qty"], detailIndices: ["docno", "month", "job_card_no"], footerKey: "datea" }}
        />
      </div>

      <AppListFooter shown={visibleRows.length} total={rows.length} noun="Accepts" />
    </>
  );
}
