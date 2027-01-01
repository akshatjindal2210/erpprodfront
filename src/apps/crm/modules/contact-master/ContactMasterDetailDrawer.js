"use client";

import { Building2, Edit3 } from "lucide-react";
import Drawer from "@/ui/primitives/Drawer";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL } from "@/apps/ims/lib/helpers/masterListUi";
import { formatDateTime } from "@/platform/utils/core/utilHelper";

const ACTION_BTN = "h-7 px-2.5 border text-[10px] font-bold uppercase inline-flex items-center gap-1";
const ACTION_EDIT = `${ACTION_BTN} border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100`;
const ACTION_CLEAR = `${ACTION_BTN} border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-50`;

function hasValue(value) {
  return !!String(value ?? "").trim();
}

function companyName(row) {
  const name = String(row?.company || "").trim();
  if (name) return name;
  if (String(row?.code || "").trim()) return "Company not found";
  return "";
}

function dateText(value) {
  if (!value) return "";
  const text = formatDateTime(value);
  return text === "—" ? "" : text;
}

function Line({ label, value }) {
  if (!hasValue(value)) return null;
  return (
    <div className="min-w-0 grid grid-cols-[96px_minmax(0,1fr)] gap-x-2 text-[11px] leading-4">
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</span>
      <span className="min-w-0 whitespace-normal break-words font-semibold text-slate-800">{String(value).trim()}</span>
    </div>
  );
}

function StatusBadge({ active }) {
  const on = active !== false;
  return (
    <span className={`inline-flex items-center h-4 px-1.5 text-[9px] font-bold uppercase tracking-wide ${on ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
      {on ? "Active" : "Inactive"}
    </span>
  );
}

function CurrentCard({ row, children }) {
  return (
    <div className="border border-indigo-100 bg-white">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between bg-indigo-50 px-3 py-2 border-b border-indigo-100">
        <div className="min-w-0 text-[13px] sm:text-[14px] font-black tracking-tight text-slate-900 break-words">
          {row?.name || "—"}
        </div>
        <div className="shrink-0 flex items-center gap-1.5">
          <span className="text-[9px] font-bold uppercase tracking-wide text-indigo-600 bg-white border border-indigo-100 px-1.5 py-0.5">Current</span>
          <StatusBadge active={row?.active} />
        </div>
      </div>
      <div className="px-3 py-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
        <Line label="Phone" value={row?.phone} />
        <Line label="Email" value={row?.email} />
        <Line label="Department" value={row?.department} />
        <Line label="Designation" value={row?.designation} />
        <Line label="Company" value={row?.company} />
        <Line label="CRM" value={row?.spname} />
        {hasValue(row?.remark) ? (
          <div className="sm:col-span-2">
            <Line label="Remark" value={row?.remark} />
          </div>
        ) : null}
        <Line label="Updated by" value={row?.usere || row?.userc} />
        <Line label="Updated at" value={dateText(row?.datee || row?.datec)} />
      </div>
      {children ? (
        <div className="px-3 py-1.5 border-t border-indigo-100 bg-indigo-50/60">
          {children}
        </div>
      ) : null}
    </div>
  );
}

function PastRow({ row }) {
  const title = companyName(row);
  const changedAt = dateText(row?.datec);
  const showBody = hasValue(row?.spname) || hasValue(row?.userc) || hasValue(row?.remark);
  return (
    <div className="border border-slate-200 bg-white">
      <div className="flex items-start justify-between gap-2 px-3 py-1.5 bg-slate-50 border-b border-slate-200">
        <div className="min-w-0 text-[12px] font-black uppercase tracking-tight text-slate-900 break-words">
          {title || "\u00a0"}
        </div>
        <div className="shrink-0 text-[10px] font-semibold text-slate-500">{changedAt}</div>
      </div>
      {showBody ? (
        <div className="px-3 py-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
          <Line label="CRM" value={row?.spname} />
          <Line label="Changed by" value={row?.userc} />
          {hasValue(row?.remark) ? (
            <div className="sm:col-span-2">
              <Line label="Remark" value={row?.remark} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default function ContactMasterDetailDrawer({
  open,
  contact,
  pastRows,
  loading,
  canEdit,
  canUpdateCompany,
  clearing,
  onClose,
  onEdit,
  onUpdateCompany,
  onClearCompany,
  stackLevel = 0,
}) {
  const hasCompany = !!String(contact?.code || "").trim();
  const showActions = canEdit || canUpdateCompany;
  const historyRows = pastRows || [];

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      title={contact?.name || "Contact"}
      description="Current contact and past company history"
      maxWidth="max-w-3xl"
      uppercaseHeader={false}
      stackLevel={stackLevel}
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" className={IMS_DRAWER_BTN_CANCEL} onClick={onClose}>Close</button>
        </div>
      }
    >
      <div className="space-y-3 pb-2 min-w-0">
        {contact ? (
          <CurrentCard row={contact}>
            {showActions ? (
              <div className="flex flex-wrap gap-1.5">
                {canEdit ? (
                  <button type="button" className={ACTION_EDIT} onClick={onEdit}>
                    <Edit3 size={12} />
                    Edit
                  </button>
                ) : null}
                {canUpdateCompany ? (
                  <button type="button" className={ACTION_EDIT} onClick={onUpdateCompany}>
                    <Building2 size={12} />
                    Update Company
                  </button>
                ) : null}
                {canUpdateCompany && hasCompany ? (
                  <button type="button" className={ACTION_CLEAR} onClick={onClearCompany} disabled={clearing}>
                    Clear company
                  </button>
                ) : null}
              </div>
            ) : null}
          </CurrentCard>
        ) : null}

        <div className="min-w-0">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">Company history</div>
            {!loading ? (
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400 shrink-0">
                {historyRows.length
                  ? `${historyRows.length} ${historyRows.length === 1 ? "record" : "records"}`
                  : "No records"}
              </div>
            ) : null}
          </div>
          {loading ? (
            <div className="border border-slate-200 bg-slate-50 px-3 py-3 text-center text-[12px] text-slate-500">Loading history...</div>
          ) : historyRows.length ? (
            <div className="space-y-1.5">
              {historyRows.map((row) => (
                <PastRow key={row.docno} row={row} />
              ))}
            </div>
          ) : (
            <div className="border border-slate-200 bg-slate-50 px-3 py-3 text-center text-[12px] text-slate-500">
              No past company history.
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
}
