"use client";

/**
 * Pending tab — Hold + Extend awaiting authorize.
 * Accept → board reflects · Reject → no change.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, CheckCircle, Loader2, MessageSquareQuote, RefreshCcw, Shield, XCircle } from "lucide-react";
import { toast } from "react-toastify";

import { planService } from "@/apps/production/lib/services/plan";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import Drawer from "@/ui/primitives/Drawer";
import ActionButton from "@/ui/primitives/ActionButton";
import DataTable from "@/ui/primitives/DataTable";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { FormLabel } from "@/ui/common/Constants";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { ListPageToolbar, ListPageToolbarLayout, LIST_PAGE_ACTION_CLASS } from "@/ui/common/list/ListPageToolbar";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import AppListFooter, { FOOTER_TEXT_CLASS } from "@/ui/common/list/listPageFooter";
import { IMS_TABLE_CELL_DATE, IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";
import { DrawerSection, DrawerDetailField } from "@/apps/production/modules/shortage/primeItem";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_APPROVE } from "@/apps/ims/lib/helpers/masterListUi";
import { PLANNING_MODULE } from "@/apps/production/modules/job-card-board/board";

const DECIDE = {
  approve: {
    label: "Accept",
    icon: CheckCircle,
    pick: "border-emerald-600 bg-emerald-50 text-emerald-700",
    idle: "border-emerald-300 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-50",
  },
  reject: {
    label: "Reject",
    icon: XCircle,
    pick: "border-rose-600 bg-rose-50 text-rose-700",
    idle: "border-rose-300 bg-rose-50/70 text-rose-700 hover:bg-rose-50",
  },
};

const BTN_REJECT =
  "shrink-0 min-w-[140px] px-6 py-2.5 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-all inline-flex items-center justify-center gap-2 shadow-lg shadow-rose-100 disabled:opacity-50";

function fmtJc(no) {
  const s = String(no || "").trim();
  if (!s) return "—";
  return /^JC/i.test(s) ? s : `JC-${s}`;
}

function fmtWhen(v) {
  if (!v) return "—";
  return (
    formatDateTime(v, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) || "—"
  );
}

function PendingDecideDrawer({ item, onClose, onSaved }) {
  const [type, setType] = useState(null);
  const [remark, setRemark] = useState("");
  const [saving, setSaving] = useState(false);
  if (!item) return null;

  const isHold = String(item.kind || "").toLowerCase() === "hold";
  const kindLabel = isHold ? "Hold" : "Extend";
  const close = () => !saving && onClose();
  const saveClass = type === "reject" ? BTN_REJECT : type ? IMS_DRAWER_BTN_APPROVE : `${IMS_DRAWER_BTN_APPROVE} opacity-50`;
  const hours = !isHold && item.extend_hours != null ? `+${Math.round(Number(item.extend_hours) * 10) / 10}h` : null;
  const details = [
    item.machine_name || (item.maccode != null ? `M${item.maccode}` : null),
    item.process_name,
    item.stage_no != null ? `Stage ${item.stage_no}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const submit = async () => {
    if (saving) return;
    if (!type) return toast.error("Please select Accept or Reject.");
    setSaving(true);
    try {
      const note = String(remark || "").trim() || undefined;
      const res =
        type === "approve"
          ? await planService.extendApprove(item.id, { remark: note })
          : await planService.extendReject(item.id, { reject_remark: note, remark: note });
      if (res?.success === false) throw new Error(res?.message || "Action failed.");
      toast.success(
        res?.message || (type === "approve" ? `${kindLabel} approved.` : `${kindLabel} rejected.`)
      );
      onSaved?.(type);
    } catch (err) {
      toast.error(err?.message || "Action failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen
      onClose={close}
      onSubmit={() => void submit()}
      title={`Accept / Reject ${kindLabel}`}
      description={item.pjobcardno ? fmtJc(item.pjobcardno) : undefined}
      maxWidth="max-w-2xl"
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" onClick={close} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving || !type}
            title="Ctrl+S"
            className={saveClass}
          >
            {saving ? (
              <Loader2 size={18} className="animate-spin" />
            ) : type === "reject" ? (
              <XCircle size={18} />
            ) : (
              <Shield size={18} />
            )}
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        <DrawerSection title={`${kindLabel} Request`} bar={isHold ? "bg-amber-500" : "bg-sky-500"}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
            <DrawerDetailField
              label="Job Card No"
              value={<span className="font-mono font-bold text-indigo-700">{fmtJc(item.pjobcardno)}</span>}
            />
            <DrawerDetailField
              label="Type"
              value={
                <span className={`font-semibold ${isHold ? "text-amber-700" : "text-sky-700"}`}>
                  {kindLabel}
                </span>
              }
            />
            {hours ? (
              <DrawerDetailField
                label="Extend Hours"
                value={<span className="tabular-nums font-semibold text-violet-700">{hours}</span>}
              />
            ) : null}
            <DrawerDetailField label="Details" value={details || "—"} wide />
            <DrawerDetailField
              label="Seq"
              value={
                <span className="tabular-nums">
                  {item.seq != null && item.seq !== "" && Number.isFinite(Number(item.seq)) ? String(item.seq) : "—"}
                </span>
              }
            />
            <DrawerDetailField
              label="MP Doc"
              value={
                <span className="font-mono tabular-nums">
                  {item.mpdocno != null && Number(item.mpdocno) > 0 ? String(item.mpdocno) : "—"}
                </span>
              }
            />
            <DrawerDetailField label="Requested By" value={item.requested_by || "—"} />
            <DrawerDetailField label="Requested At" value={<span className="tabular-nums">{fmtWhen(item.requested_at)}</span>} />
            <DrawerDetailField label="Request Remark" value={item.remark || "—"} wide />
          </div>
        </DrawerSection>

        <div className="pt-1 space-y-4">
          <div className="space-y-1.5">
            <FormLabel required>Decision</FormLabel>
            <div className="grid grid-cols-2 gap-2 w-full">
              {["approve", "reject"].map((key) => {
                const t = DECIDE[key];
                const Icon = t.icon;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={saving}
                    onClick={() => setType(key)}
                    aria-pressed={type === key}
                    className={`w-full min-w-0 h-9 border rounded-none flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase transition-colors disabled:opacity-50 ${
                      type === key ? t.pick : t.idle
                    }`}
                  >
                    <Icon size={14} />
                    {t.label}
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
            placeholder="Optional notes"
            disabled={saving}
          />
        </div>
      </div>
    </Drawer>
  );
}

/**
 * @param {{
 *   visible?: boolean,
 *   refreshKey?: number,
 *   pageTab?: string,
 *   onPageTabChange?: (id: string) => void,
 *   tabs?: { id: string, label: string, icon?: unknown }[],
 *   pendingView?: string,
 *   onPendingViewChange?: (id: string) => void,
 *   onPendingCount?: (n: number) => void,
 *   onDecided?: (type: string) => void,
 * }} props
 */
export default function ExtendPendingPanel({
  visible = true,
  refreshKey = 0,
  pageTab = "pending",
  onPageTabChange,
  tabs = [],
  pendingView = "pending",
  onPendingViewChange,
  onPendingCount,
  onDecided,
}) {
  const [viewMode, handleViewMode] = useViewMode();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  const [tempSearch, setTempSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [decideItem, setDecideItem] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await planService.extendPending({});
      const next = Array.isArray(res?.data) ? res.data : [];
      setRows(next);
      setSelected((prev) => (prev && next.some((r) => String(r.id) === String(prev)) ? prev : null));
      onPendingCount?.(next.length);
      return next;
    } catch {
      setRows([]);
      setSelected(null);
      onPendingCount?.(0);
      return [];
    } finally {
      setLoading(false);
    }
  }, [onPendingCount]);

  useEffect(() => {
    if (!visible) return undefined;
    void load();
    return undefined;
  }, [visible, refreshKey, load]);

  const filtered = useMemo(() => {
    const q = String(tempSearch || "").trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const hay = [
        r.pjobcardno,
        fmtJc(r.pjobcardno),
        r.kind,
        r.kind === "hold" ? "hold" : "extend",
        r.machine_name,
        r.process_name,
        r.requested_by,
        r.remark,
        r.extend_hours,
        r.maccode != null ? `M${r.maccode}` : null,
      ]
        .filter((v) => v != null && v !== "")
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, tempSearch]);

  const selectedRow = useMemo(
    () => filtered.find((r) => String(r.id) === String(selected)) ?? null,
    [filtered, selected]
  );

  const openDecide = useCallback(() => {
    if (!selectedRow) return toast.info("Select a pending row first.");
    setDecideItem(selectedRow);
  }, [selectedRow]);

  const headers = useMemo(
    () => [
      ["#", "id", (_v, _row, i) => <span className={IMS_TABLE_CELL_TEXT}>{i + 1}</span>, { fixed: true, width: "50px", align: "center" }],
      [
        "JC",
        "pjobcardno",
        (v) => <span className={`${IMS_TABLE_CELL_TEXT} font-mono font-bold text-indigo-700`}>{fmtJc(v)}</span>,
        { width: "120px" },
      ],
      [
        "Type",
        "kind",
        (v) => {
          const hold = String(v || "").toLowerCase() === "hold";
          return (
            <span className={`${IMS_TABLE_CELL_TEXT} font-semibold ${hold ? "text-amber-700" : "text-sky-700"}`}>
              {hold ? "Hold" : "Extend"}
            </span>
          );
        },
        { width: "80px" },
      ],
      [
        "Detail",
        "extend_hours",
        (v, row) => {
          if (String(row.kind || "").toLowerCase() === "hold") {
            return <span className={`${IMS_TABLE_CELL_TEXT} text-slate-600`}>Pause job</span>;
          }
          return (
            <span className={`${IMS_TABLE_CELL_TEXT} tabular-nums font-semibold text-violet-700`}>
              {v != null ? `+${Math.round(Number(v) * 10) / 10}h` : "—"}
            </span>
          );
        },
        { width: "90px", align: "right" },
      ],
      [
        "Seq",
        "seq",
        (v) => (
          <span className={`${IMS_TABLE_CELL_TEXT} tabular-nums`}>
            {v != null && v !== "" && Number.isFinite(Number(v)) ? String(v) : "—"}
          </span>
        ),
        { width: "60px", align: "right" },
      ],
      [
        "MP",
        "mpdocno",
        (v) => (
          <span className={`${IMS_TABLE_CELL_TEXT} font-mono tabular-nums`}>
            {v != null && Number(v) > 0 ? String(v) : "—"}
          </span>
        ),
        { width: "70px", align: "right" },
      ],
      [
        "Details",
        "process_name",
        (_v, row) => {
          const parts = [
            row.machine_name || (row.maccode != null ? `M${row.maccode}` : null),
            row.process_name,
            row.stage_no != null ? `Stage ${row.stage_no}` : null,
          ].filter(Boolean);
          return (
            <div className="flex flex-col gap-0.5 py-1">
              <span className={`${IMS_TABLE_CELL_TEXT} text-slate-700`}>{parts.length ? parts.join(" · ") : "—"}</span>
              {row.remark ? <span className="text-[10px] text-slate-500">{row.remark}</span> : null}
            </div>
          );
        },
        { width: "280px" },
      ],
      ["Requested By", "requested_by", (v) => <span className={IMS_TABLE_CELL_TEXT}>{v || "—"}</span>, { width: "120px" }],
      ["Requested At", "requested_at", (v) => <span className={IMS_TABLE_CELL_DATE}>{fmtWhen(v)}</span>, { width: "160px" }],
    ],
    []
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
      {decideItem ? (
        <PendingDecideDrawer
          item={decideItem}
          onClose={() => setDecideItem(null)}
          onSaved={async (type) => {
            setDecideItem(null);
            setSelected(null);
            await load();
            onDecided?.(type);
          }}
        />
      ) : null}

      <ListPageToolbar>
        <ListPageToolbarLayout
          tabs={
            tabs.length ? (
              <ImsSegmentedTabs active={pageTab} onChange={onPageTabChange} tabs={tabs} />
            ) : null
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ActionButton
                module={PLANNING_MODULE}
                action="authorize"
                variant="outline"
                label="Accept / Reject"
                icon={CheckCircle}
                disabled={!selectedRow}
                record={selectedRow}
                onClick={openDecide}
                title="Accept or reject selected Hold / Extend (Ctrl+A)"
                className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300 text-emerald-600`}
              />
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className={`${LIST_PAGE_ACTION_CLASS} inline-flex items-center justify-center gap-2 border border-slate-300 bg-white px-3 text-slate-600 hover:bg-slate-50 disabled:opacity-60`}
                aria-label="Refresh"
              >
                <RefreshCcw size={14} className={`shrink-0 ${loading ? "animate-spin text-indigo-600" : ""}`} />
              </button>
            </div>
          }
          viewToggle={
            <ListPageExportToggle viewMode={viewMode} setMode={handleViewMode} viewToggleClassName="h-8" />
          }
        />
      </ListPageToolbar>

      <ListPageFilterStrip>
        <DateRangeFilter
          showDate={false}
          fromDate=""
          toDate=""
          searchValue={tempSearch}
          onSearchChange={(next) => {
            setTempSearch(String(next ?? ""));
            setSelected(null);
          }}
          searchPlaceholder="Search JC, machine, or requester…"
          searchLabel="Quick Search"
          searchVariant="quick"
          applyOnSearchEnter={false}
          instantClientExtras
          extraFilters={[
            {
              label: "View",
              key: "pageView",
              value: pendingView,
              preserveOrder: true,
              variant: "quick",
              options: [
                { label: "Pending", value: "pending" },
                { label: "Report", value: "report" },
              ],
            },
          ]}
          onExtraFilterChange={(key, value) => {
            if (key !== "pageView") return;
            onPendingViewChange?.(value === "report" ? "report" : "pending");
          }}
          onApply={() => {}}
          onReset={() => {
            setTempSearch("");
            setSelected(null);
          }}
        />
      </ListPageFilterStrip>

      <div className="relative z-0 isolate flex h-0 min-h-0 flex-1 flex-col overflow-hidden bg-white">
        <DataTable
          headers={headers}
          data={filtered}
          loading={loading && filtered.length === 0}
          viewMode={viewMode}
          showSelection
          enableCellSelection={false}
          idKey="id"
          selectedId={selected}
          onSelect={(id) => setSelected((prev) => (String(prev) === String(id) ? null : id))}
          emptyIcon={Activity}
          emptyMessage="No extend requests pending approval"
        />
      </div>

      <AppListFooter
        leftContent={
          <span className={FOOTER_TEXT_CLASS}>
            Showing {filtered.length} of {rows.length} pending extends
            {selectedRow ? ` · Selected ${fmtJc(selectedRow.pjobcardno)}` : ""}
          </span>
        }
      />
    </div>
  );
}
