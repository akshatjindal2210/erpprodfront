"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle, CheckCircle2, ClipboardList, Layers, Loader2, MessageSquareQuote, Shield, XCircle } from "lucide-react";
import { toast } from "react-toastify";
import { rmShortageService } from "@/apps/purchase/lib/services/shortage";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import DataTable from "@/ui/primitives/DataTable";
import Drawer from "@/ui/primitives/Drawer";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import { ListPageApproveButton, ListPageDeleteButton, LIST_PAGE_OUTLINE_ACTION } from "@/ui/common/list/listPageCrud";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import { IMS_LIST_PAGE_SHELL, IMS_TABLE_CELL_NUMBER, IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";
import AppListFooter, { ListPageFooterContextStrip } from "@/ui/common/list/listPageFooter";
import { MasterRefreshButton } from "@/apps/purchase/lib/helpers/masterListUi";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_APPROVE } from "@/apps/ims/lib/helpers/masterListUi";
import { DrawerSection, DrawerDetailField } from "@/apps/production/modules/shortage/primeItem";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { auditPair } from "@/platform/utils/list/auditListUi";
import { FormLabel, OK_INPUT } from "@/ui/common/Constants";
import FormTextarea from "@/ui/common/forms/FormTextarea";

const MODULE = "purchase_rm_shortage";
const PENDING = 1;
const ACCEPTED = 2;
const REJECTED = 4;
const TABS = [
  { id: "register", label: "Register", icon: CheckCircle2 },
  { id: "pending", label: "Pending", icon: ClipboardList },
];
const VIEW_OPTIONS = [
  { label: "Pending", value: "pending" },
  { label: "Report", value: "report" },
];
const STATUS_OPTIONS = [
  { label: "All Status", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Accepted", value: "accepted" },
  { label: "Rejected", value: "rejected" },
  { label: "Complete", value: "complete" },
];
const STATUS_BADGE = {
  1: ["Pending", "bg-amber-50 text-amber-600 border-amber-100"],
  2: ["Accepted", "bg-indigo-50 text-indigo-600 border-indigo-100"],
  3: ["Complete", "bg-emerald-50 text-emerald-600 border-emerald-100"],
  4: ["Rejected", "bg-rose-50 text-rose-600 border-rose-100"],
};
const QTY_INPUT = `${OK_INPUT} !w-40 tabular-nums font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`;
const DECIDE = {
  accept: {
    label: "Accept",
    icon: CheckCircle,
    pick: "border-emerald-700 bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-emerald-400 hover:text-emerald-700 hover:bg-emerald-50",
  },
  reject: {
    label: "Reject",
    icon: XCircle,
    pick: "border-rose-700 bg-rose-600 text-white shadow-sm ring-2 ring-rose-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-rose-400 hover:text-rose-700 hover:bg-rose-50",
  },
};
const BTN_REJECT =
  "shrink-0 min-w-[140px] px-6 py-2.5 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-all inline-flex items-center justify-center gap-2 shadow-lg shadow-rose-100 disabled:opacity-50";

const statusCell = (v, row) => {
  const [label, cls] = STATUS_BADGE[Number(row.statuscode)] || ["—", "bg-slate-50 text-slate-600 border-slate-200"];
  return <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${cls}`}>{label}</span>;
};

const ITEM_HEADERS = [
  ["Doc No", "docno", (v) => <span className={IMS_TABLE_CELL_NUMBER}>{v || "—"}</span>, { width: "80px" }],
  ["Accept Doc No", "accdocno", (v) => <span className={IMS_TABLE_CELL_NUMBER}>{v || "—"}</span>, { width: "110px" }],
  ["RM Item", "rmitemcode", (v) => <span className="font-mono text-[10px] font-bold tracking-tighter">{v || "—"}</span>, { width: "120px" }],
  ["Description", "rmitemdesc", (v) => <span className={`${IMS_TABLE_CELL_TEXT} uppercase`}>{v || "—"}</span>, { width: "180px" }],
  ["Prime Item", "itemcode", (v) => <span className="font-mono text-[10px] font-bold tracking-tighter">{v || "—"}</span>, { width: "110px" }],
  ["Shortage", "qty", (v) => <span className="font-bold text-rose-700 text-[11px] tabular-nums">{Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })}</span>, { width: "90px" }],
  ["Status", "statuscode", statusCell, { width: "90px" }],
  ...auditPair("Created", "userc", "datec"),
  ...auditPair("Updated", "usere", "datee", { hideUnlessNameKey: "usere" }),
];

function ReportHeaders({ onDrill }) {
  return [
    ["RM Item", "rmitemcode", (v, row) => (
      <button type="button" className="font-mono text-[10px] font-bold tracking-tighter text-indigo-700 underline" onClick={() => onDrill(row)}>
        {v || "—"}
      </button>
    ), { width: "120px" }],
    ["Description", "rmitemdesc", (v) => <span className={`${IMS_TABLE_CELL_TEXT} uppercase`}>{v || "—"}</span>, { width: "180px" }],
    ["Shortage", "qty", (v) => <span className="font-bold text-rose-700 text-[11px] tabular-nums">{Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })}</span>, { width: "90px" }],
  ];
}

const searchParts = (row) => [row.docno, row.accdocno, row.rmitemcode, row.rmitemdesc, row.itemcode, row.itemdesc, row.userc, row.status];

export default function RmShortagePage() {
  const [tab, setTab] = useState("pending");
  const [view, setView] = useState("pending");
  const [status, setStatus] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ key: "", dir: "desc" });
  const [reloadTick, setReloadTick] = useState(0);
  const [selected, setSelected] = useState(null);
  const [rmFilter, setRmFilter] = useState(null);
  const [drawer, setDrawer] = useState(null);
  const [viewMode, handleViewMode] = useViewMode();

  const isRegister = tab === "register";
  const isReport = !isRegister && view === "report";
  const queryKey = JSON.stringify({ tab, view, status, fromDate, toDate, reloadTick });
  const [loaded, setLoaded] = useState({ key: "", rows: [] });
  const loading = loaded.key !== queryKey;
  const reload = () => setReloadTick((n) => n + 1);

  useEffect(() => {
    let alive = true;
    async function load() {
      let rows = [];
      try {
        const body = isReport
          ? { view: "report" }
          : {
              status: isRegister ? status : "pending",
              from_date: isRegister ? fromDate : "",
              to_date: isRegister ? toDate : "",
            };
        const res = await rmShortageService.list(body);
        if (Array.isArray(res?.data)) rows = res.data;
      } catch (err) {
        toast.error(err?.message || "Failed to load RM shortage.");
      }
      if (alive) setLoaded({ key: queryKey, rows });
    }
    void load();
    return () => {
      alive = false;
    };
  }, [queryKey, isReport, isRegister, status, fromDate, toDate]);

  const drillToRegister = useCallback((row) => {
    if (!row?.rmitemdcode) return;
    setTab("register");
    setStatus("all");
    setFromDate("");
    setToDate("");
    setSelected(null);
    setRmFilter({ rmitemdcode: row.rmitemdcode, label: row.rmitemcode || String(row.rmitemdcode) });
  }, []);

  const headers = useMemo(() => (isReport ? ReportHeaders({ onDrill: drillToRegister }) : ITEM_HEADERS), [isReport, drillToRegister]);

  const rows = useMemo(() => {
    let data = loaded.rows;
    if (isRegister && rmFilter) data = data.filter((r) => Number(r.rmitemdcode) === Number(rmFilter.rmitemdcode));
    if (search.trim()) data = applyClientSearch(data, search, { getParts: searchParts, skipSort: true });
    return sortRowsByKey(data, sort.key, sort.dir);
  }, [loaded.rows, isRegister, rmFilter, search, sort]);

  const selectedRecord = rows.find((r) => (isReport ? r.rmitemdcode : r.docno) === selected) || null;
  const canApprove = !isReport && Number(selectedRecord?.statuscode) === PENDING;
  const canDelete = !isReport && selectedRecord && (Number(selectedRecord.statuscode) === ACCEPTED || Number(selectedRecord.statuscode) === REJECTED);
  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: isReport ? "RM Shortage Report" : isRegister ? "RM Shortage Register" : "RM Shortage Pending",
    rows,
    headers,
  });

  const switchTab = (id) => {
    setTab(id);
    setView("pending");
    setSelected(null);
    setRmFilter(null);
    setSearch("");
    setDrawer(null);
  };

  return (
    <div className={`${IMS_LIST_PAGE_SHELL} font-sans`}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={<ImsSegmentedTabs active={tab} onChange={switchTab} tabs={TABS} />}
            actions={
              <>
                <ListPageDeleteButton module={MODULE} disabled={!canDelete} onClick={() => setDrawer({ kind: "delete", row: selectedRecord })} />
                <ListPageApproveButton
                  module={MODULE}
                  variant="outline"
                  label="Approve"
                  disabled={!canApprove}
                  record={selectedRecord}
                  onClick={() => setDrawer({ kind: "decide", row: selectedRecord })}
                  className={`${LIST_PAGE_OUTLINE_ACTION} text-emerald-600`}
                  title="Accept / Reject selected RM shortage"
                />
                <MasterRefreshButton loading={loading} onClick={reload} />
              </>
            }
            viewToggle={
              <ListPageExportToggle viewMode={viewMode} setMode={handleViewMode} exporting={exporting} disabled={loading || exportDisabled} onExport={handleExport} />
            }
          />
        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            key={tab}
            showDate={isRegister}
            showSearchButton={isRegister}
            fromDate={isRegister ? fromDate : ""}
            toDate={isRegister ? toDate : ""}
            extraFilters={
              isRegister
                ? [{ label: "Status", key: "status", value: status, options: STATUS_OPTIONS, variant: "quick" }]
                : [{ label: "View", key: "view", value: view, options: VIEW_OPTIONS, variant: "quick" }]
            }
            extraFiltersBeforeDate={["status", "view"]}
            applyOnSearchEnter={false}
            searchVariant="quick"
            onApply={(data) => {
              if (data.status) setStatus(data.status);
              if (data.view) setView(data.view);
              if (isRegister) {
                setFromDate(String(data.fromDate || "").slice(0, 10));
                setToDate(String(data.toDate || "").slice(0, 10));
              }
              setSelected(null);
            }}
            onReset={() => {
              setSearch("");
              setStatus("all");
              setView("pending");
              setFromDate("");
              setToDate("");
              setRmFilter(null);
              setSelected(null);
            }}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Doc no, accept doc no, RM item, prime item"
            searchLabel="RM Shortage search"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={headers}
            data={rows}
            loading={loading}
            viewMode={viewMode}
            showSelection
            allowCopy
            sortKey={sort.key}
            sortDir={sort.dir}
            onSort={(key) => setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }))}
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(row) => (isReport ? row.rmitemdcode : row.docno)}
            emptyIcon={Layers}
            cardConfig={
              isReport
                ? { titleKey: "rmitemcode", badgeIndices: ["qty"], detailIndices: ["rmitemdesc", "entry_count"] }
                : { titleKey: "rmitemcode", badgeIndices: ["qty", "statuscode"], detailIndices: ["docno", "accdocno", "itemcode"] }
            }
          />
        </div>

        <AppListFooter
          shown={rows.length}
          total={rows.length}
          noun={isReport ? "RM wires" : "RM shortages"}
          selected={selected}
          selectedRecord={selectedRecord}
          onClearSelection={() => setSelected(null)}
          contextHint={
            isRegister && rmFilter ? (
              <ListPageFooterContextStrip tone="cyan" onClear={() => setRmFilter(null)} clearLabel="Show all entries">
                {`Register · ${rmFilter.label}`}
              </ListPageFooterContextStrip>
            ) : null
          }
        />
      </div>

      {drawer?.kind === "decide" ? <DecideDrawer row={drawer.row} onClose={() => setDrawer(null)} onSaved={reload} /> : null}
      {drawer?.kind === "delete" ? (
        <DeleteModal
          item={drawer.row}
          onClose={() => setDrawer(null)}
          onSuccess={reload}
          service={rmShortageService}
          entityLabel="RM Shortage"
          idKey="docno"
          titleKey="rmitemcode"
          moduleSlug={MODULE}
        />
      ) : null}
    </div>
  );
}

function DecideDrawer({ row, onClose, onSaved }) {
  const [type, setType] = useState("");
  const [qty, setQty] = useState(String(row.qty ?? ""));
  const [remark, setRemark] = useState("");
  const [saving, setSaving] = useState(false);
  const remarkRequired = type === "reject";
  const qtyInvalid = type !== "reject" && !(Number(qty) > 0);

  let saveClass = `${IMS_DRAWER_BTN_APPROVE} opacity-50`;
  if (type === "accept") saveClass = IMS_DRAWER_BTN_APPROVE;
  if (type === "reject") saveClass = BTN_REJECT;

  const submit = async () => {
    if (!type) return toast.warning("Select Accept or Reject.");
    if (remarkRequired && !remark.trim()) return toast.error("Please enter a remark to reject.");
    if (qtyInvalid) return toast.error("Enter a qty greater than 0.");
    setSaving(true);
    try {
      const res = type === "accept"
        ? await rmShortageService.accept({ docno: row.docno, qty: Number(qty) })
        : await rmShortageService.reject({ docno: row.docno, remark: remark.trim() });
      toast.success(res?.message || "Saved.");
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen
      onClose={onClose}
      onSubmit={() => void submit()}
      title="Accept / Reject RM Shortage"
      description={`Doc No ${row.docno} · Accept Doc No ${row.accdocno || "—"}`}
      maxWidth="max-w-2xl"
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" onClick={onClose} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={saving || !type || (remarkRequired && !remark.trim()) || qtyInvalid} title="Ctrl+S" className={saveClass}>
            {saving ? <Loader2 size={18} className="animate-spin" /> : type === "reject" ? <XCircle size={18} /> : <Shield size={18} />}
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        <DrawerSection title="RM Shortage Details" bar="bg-indigo-500">
          <div className="px-4 py-2.5 grid grid-cols-2 gap-x-4 gap-y-2">
            <DrawerDetailField label="RM Item" value={<span className="font-bold uppercase text-slate-900">{row.rmitemcode || "—"}</span>} />
            <DrawerDetailField label="Description" value={row.rmitemdesc || "—"} />
            <DrawerDetailField label="Prime Item" value={<span className="font-bold uppercase text-slate-900">{row.itemcode || "—"}</span>} />
            <DrawerDetailField label="Accept Doc No" value={row.accdocno || "—"} />
            <DrawerDetailField
              label="Shortage Qty"
              value={
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  disabled={saving || type === "reject"}
                  title="Increase or decrease qty"
                  className={QTY_INPUT}
                />
              }
            />
          </div>
        </DrawerSection>

        <div className="pt-1 space-y-4">
          <div className="space-y-1.5">
            <FormLabel required>Decision</FormLabel>
            <div className="grid grid-cols-2 gap-2 w-full">
              {Object.entries(DECIDE).map(([key, d]) => {
                const Icon = d.icon;
                const on = type === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={saving}
                    onClick={() => setType(on ? "" : key)}
                    aria-pressed={on}
                    className={`w-full min-w-0 h-9 border rounded-none flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase transition-colors disabled:opacity-50 ${on ? d.pick : d.idle}`}
                  >
                    <Icon size={14} className="shrink-0" />
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          <FormTextarea
            label="Remarks"
            labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
            rows={3}
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            required={remarkRequired}
            placeholder={remarkRequired ? "Reason for rejection" : "Optional notes"}
            disabled={saving}
          />
        </div>
      </div>
    </Drawer>
  );
}
