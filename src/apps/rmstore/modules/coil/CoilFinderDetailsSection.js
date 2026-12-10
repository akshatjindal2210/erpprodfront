"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ClipboardCheck, FileText, History, Loader2, Printer } from "lucide-react";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import FilePreviewLink, { downloadFileInPlace } from "@/ui/common/system/FilePreviewLink";
import { buildQcSummary, coilHasQcLink, panelsFromCoilFinder, qcDocName, qcDocUrl, qcExpected, qcLineResult } from "@/apps/rmstore/lib/finder/coilFinderData";
import { printCoilReport } from "@/apps/rmstore/lib/utils/coilReportActions";

function Panel({ icon: Icon, iconClass, title, sub, count, actions, children }) {
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon size={14} className={`${iconClass} shrink-0`} />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-800">{title}</p>
            {sub ? <p className="text-[10px] text-slate-500 truncate">{sub}</p> : null}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {actions || null}
          {count != null ? (
            <span className="text-[10px] font-bold text-slate-500 uppercase">{count}</span>
          ) : null}
        </div>
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

function detailRowVisible(value) {
  if (value == null || value === "") return false;
  const t = String(value).trim();
  return t !== "" && t !== "—" && t !== "-";
}

function DetailGrid({ rows }) {
  const visible = rows.filter(({ value }) => detailRowVisible(value));
  if (!visible.length) {
    return <p className="text-[11px] text-slate-400 italic">No extra fields to show.</p>;
  }
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
      {visible.map(({ id, label, value }) => (
        <div key={id || label}>
          <dt className="text-[9px] font-bold text-slate-400 uppercase">{label}</dt>
          <dd className="text-[11px] font-semibold text-slate-800 break-all mt-0.5">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function StickersCollapse({ label, stickers, focusUid }) {
  const [open, setOpen] = useState(false);
  const focus = stickers.find((e) => String(e.coil_no_uid ?? "").trim() === focusUid);

  return (
    <div className="col-span-2 text-[10px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1 text-left text-slate-500 hover:text-slate-700"
      >
        <ChevronDown size={12} className={`shrink-0 transition-transform ${open ? "rotate-0" : "-rotate-90"}`} />
        <span>
          {label} ({stickers.length})
          {!open && focus ? (
            <span className="ml-1 font-semibold text-slate-800">· {focus.coil_no_uid}</span>
          ) : null}
        </span>
      </button>
      {open ? (
        <div className="mt-1 max-h-64 overflow-y-auto flex flex-wrap gap-x-1 gap-y-0.5 content-start border border-slate-100 px-1.5 py-1">
          {stickers.map((e) => (
            <span
              key={e.coil_no_uid}
              className="inline-flex max-w-full shrink-0 font-mono text-[9px] leading-tight whitespace-nowrap rounded px-2 py-1 bg-slate-100 text-slate-800 border border-slate-200"
              title={e.coil_no_uid}
            >
              {e.coil_no_uid}
              {Number.isFinite(Number(e.qty)) ? ` · qty ${e.qty}` : ""}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function JourneyTimeline({ events }) {
  if (!events.length) {
    return <p className="text-[11px] text-slate-400 italic">No journey events found.</p>;
  }

  return (
    <ol className="space-y-0 max-h-[400px] overflow-y-auto divide-y divide-slate-100">
      {events.map((ev, index) => {
        const lines = (ev.lines || []).filter(
          (l) => (l.stickers?.length) || (l.value && l.value !== "—")
        );
        return (
          <li key={ev.id} className="flex gap-2.5 py-2.5 first:pt-0 last:pb-0">
            <div className="flex flex-col items-center shrink-0 w-6">
              <span className="w-6 h-6 rounded-full bg-slate-800 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {index + 1}
              </span>
              {index < events.length - 1 ? <span className="w-px flex-1 bg-slate-200 mt-1" aria-hidden /> : null}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
                <span className={`px-1.5 py-0.5 border text-[9px] font-bold uppercase leading-none ${ev.badgeClass}`}>
                  {ev.title}
                </span>
                <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                  {ev.at ? formatDateTime(ev.at) : "—"}
                </span>
              </div>
              {lines.length ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
                  {lines.map(({ label, value, stickers, focusUid }) =>
                    stickers?.length ? (
                      <StickersCollapse
                        key={label}
                        label={label}
                        stickers={stickers}
                        focusUid={focusUid}
                      />
                    ) : (
                      <div key={label} className="contents">
                        <dt className="text-[10px] text-slate-400 whitespace-nowrap">{label}</dt>
                        <dd className="text-[10px] text-slate-800 font-semibold break-all min-w-0">{value}</dd>
                      </div>
                    )
                  )}
                </dl>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function DocRow({ doc }) {
  return (
    <div className="flex items-center gap-2 py-2 border-b border-slate-100 last:border-0">
      <FileText size={13} className="text-emerald-600 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold text-slate-800 truncate">{doc.label}</p>
        <p className="text-[9px] text-slate-500 truncate">{doc.sub}</p>
        <p className="text-[9px] text-slate-400 truncate mt-0.5">{doc.fileName}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <FilePreviewLink
          href={doc.url}
          fileName={doc.fileName}
          className="px-2 py-1 text-[9px] font-bold uppercase text-indigo-700 border border-indigo-100 rounded hover:bg-indigo-50"
          title={`Preview ${doc.fileName}`}
        >
          View
        </FilePreviewLink>
        <button
          type="button"
          onClick={() => void downloadFileInPlace(doc.url, doc.fileName)}
          className="inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold uppercase text-slate-700 border border-slate-200 rounded hover:bg-slate-50"
          title={`Download ${doc.fileName}`}
        >
          Save
        </button>
      </div>
    </div>
  );
}

function DocumentsPanel({ documents }) {
  if (!documents.length) return null;

  return (
    <Panel
      icon={FileText}
      iconClass="text-violet-600"
      title="Documents"
      sub="QC uploads · in-process rejection photos · TC / RMTC"
      count={`${documents.length} file${documents.length === 1 ? "" : "s"}`}
    >
      <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 px-2 max-h-[280px] overflow-y-auto">
        {documents.map((doc) => (
          <DocRow key={doc.id} doc={doc} />
        ))}
      </div>
    </Panel>
  );
}

function QcResult({ result }) {
  if (!result) return <span className="text-[9px] text-slate-300">—</span>;
  const pass = result === "pass";
  return (
    <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full ${pass ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
      {pass ? "Pass" : "Fail"}
    </span>
  );
}

function QcBlock({ checks }) {
  if (!checks.length) {
    return <p className="text-[11px] text-slate-400 italic">QC details could not be loaded.</p>;
  }
  return (
    <div className="space-y-3 max-h-[520px] overflow-y-auto">
      {checks.map((check) => (
        <div key={check.qc_check_uid} className="rounded-lg border border-sky-200 bg-sky-50/40 overflow-hidden">
          <p className="px-3 py-1.5 text-xs font-bold text-sky-900 bg-sky-50 border-b border-sky-100">
            QC Check #{check.qc_check_uid}
          </p>
          <div className="p-3 space-y-3">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              {buildQcSummary(check).map(({ label, value, tone }) => (
                <div key={label}>
                  <dt className="text-[9px] font-bold text-slate-400 uppercase">{label}</dt>
                  <dd
                    className={`text-[11px] font-semibold break-all mt-0.5 ${
                      tone === "pass" ? "text-emerald-700" : tone === "fail" ? "text-rose-700" : "text-slate-800"
                    }`}
                  >
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            {!check.items?.length ? (
              <p className="text-[11px] text-slate-400 italic">No spec lines.</p>
            ) : (
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full text-[10px] text-left">
                  <thead className="bg-slate-50 border-b uppercase text-[9px] text-slate-500">
                    <tr>
                      <th className="px-2 py-1">#</th>
                      <th className="px-2 py-1">Spec</th>
                      <th className="px-2 py-1">Inspection Method</th>
                      <th className="px-2 py-1">Expected</th>
                      <th className="px-2 py-1">Actual</th>
                      <th className="px-2 py-1">Result</th>
                      <th className="px-2 py-1">Document</th>
                    </tr>
                  </thead>
                  <tbody>
                    {check.items.map((spec) => {
                      const doc = qcDocUrl(spec.document_note);
                      return (
                        <tr key={`${spec.spec_id}-${spec.sno}`} className="border-b border-slate-100">
                          <td className="px-2 py-1 font-bold text-slate-400">{spec.sno}</td>
                          <td className="px-2 py-1 font-bold text-slate-800">{spec.spec_name || "—"}</td>
                          <td className="px-2 py-1 text-slate-600">
                            {spec.inspection_method ? String(spec.inspection_method) : "—"}
                          </td>
                          <td className="px-2 py-1 font-mono">{qcExpected(spec)}</td>
                          <td className="px-2 py-1 font-mono">{spec.actual_value ?? "—"}</td>
                          <td className="px-2 py-1">
                            <QcResult result={qcLineResult(spec)} />
                          </td>
                          <td className="px-2 py-1">
                            {doc ? (
                              <FilePreviewLink href={doc} fileName={qcDocName(spec.document_note) || "Document"} className="text-indigo-700 font-bold hover:underline inline-flex items-center gap-1">
                                <FileText size={11} />
                                {qcDocName(spec.document_note) || "View"}
                              </FilePreviewLink>
                            ) : spec.document_required ? (
                              <span className="text-rose-500 font-bold">Missing</span>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/** RM Store Coil Finder — details, QC, journey (not Location Finder). */
export default function CoilFinderDetailsSection({ coil }) {
  const [printBusy, setPrintBusy] = useState(false);
  const { details, events, qcChecks, documents } = useMemo(
    () => panelsFromCoilFinder(coil || null),
    [coil]
  );

  /** Same-page print preview via shared coilReportActions. */
  const handlePrintReport = async () => {
    if (!coil || printBusy) return;
    await printCoilReport({
      coil_no_uid: coil.coil_no_uid,
      printing: printBusy,
      setPrinting: setPrintBusy,
    });
  };

  if (!coil) return null;

  const showQc = coilHasQcLink(coil) || qcChecks.length > 0;
  const printDisabled = printBusy;

  return (
    <div className="space-y-4 pt-4 mt-2 border-t-2 border-slate-200">
      <Panel
        icon={History}
        iconClass="text-indigo-600"
        title="Full record details"
        sub="Print QC report"
        actions={
          <>
            <span className="relative inline-flex p-[1.5px] overflow-hidden rounded-md shrink-0">
              <span
                aria-hidden
                // className="pointer-events-none absolute inset-[-60%] animate-spin [animation-duration:2.8s] bg-[conic-gradient(from_0deg,#059669_0%,#a7f3d0_28%,transparent_55%,#059669_100%)]" // Green For future use (pass)
                className="pointer-events-none absolute inset-[-60%] animate-spin [animation-duration:2.8s] bg-[conic-gradient(from_0deg,#dc2626_0%,#fecaca_28%,transparent_55%,#dc2626_100%)]"
              />
              <button
                type="button"
                disabled={printDisabled}
                onClick={() => void handlePrintReport()}
                title="Print QC report"
                // className="relative z-[1] inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold uppercase rounded-[5px] bg-emerald-50 text-emerald-700 disabled:opacity-50"  // Green For future use (pass)
                className="relative z-[1] inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold uppercase rounded-[5px] bg-rose-50 text-rose-700 disabled:opacity-50"
              >
                {printBusy ? <Loader2 size={11} className="animate-spin" /> : <Printer size={11} />}
                Print QC
              </button>
            </span>
          </>
        }
      >
        <DetailGrid rows={details} />
      </Panel>

      <DocumentsPanel documents={documents} />

      {showQc ? (
        <Panel
          icon={ClipboardCheck}
          iconClass="text-sky-600"
          title="QC Check"
          sub="Specifications · pass / fail · documents"
          count={`${qcChecks.length} record${qcChecks.length === 1 ? "" : "s"}`}
        >
          <QcBlock checks={qcChecks} />
        </Panel>
      ) : null}

      <Panel
        icon={History}
        iconClass="text-indigo-600"
        title="Coil ledger / Journey"
        sub="Store In · Out · Consume · Reassign · Balance · newest first"
        count={`${events.length} events`}
      >
        <JourneyTimeline events={events} />
      </Panel>
    </div>
  );
}
