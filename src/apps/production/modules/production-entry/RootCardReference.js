"use client";

import { Printer } from "lucide-react";

const STATUS = {
  Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Awaiting qty": "bg-amber-50 text-amber-700 border-amber-200",
  Complete: "bg-indigo-50 text-indigo-700 border-indigo-200",
};
const TH = "px-2 py-2 text-left text-[10px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap";
const TD = "px-2 py-2 align-middle whitespace-nowrap";

const when = (v) => (v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

/** Root Cards already created for the selected job card or machine, for reference. */
export default function RootCardReference({ loading, cards, total, scope, highlight, disabled, onPrint }) {
  const byMachine = cards.some((c) => c.pjobcardno !== scope);
  const hasRm = cards.some((c) => c.rm_code);

  return (
    <section className="pt-2">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="truncate text-xs font-bold uppercase text-slate-600">Existing Root Cards</h3>
        <span className="shrink-0 text-[11px] font-semibold text-slate-400">{scope}{loading ? "" : ` · ${total}`}</span>
      </div>

      {loading || !cards.length ? (
        <p className="border-y border-slate-200 py-3 text-center text-xs text-slate-400">
          {loading ? "Loading…" : "No Root Card created yet."}
        </p>
      ) : (
        <div className="max-h-72 overflow-auto border-y border-slate-200">
          <table className="w-full text-xs text-slate-700">
            <thead className="sticky top-0 bg-slate-50">
              <tr>
                <th className={TH}>Root Card</th>
                <th className={TH}>{byMachine ? "Job Card" : "Machine"}</th>
                <th className={TH}>Bin</th>
                <th className={TH}>Lot</th>
                {hasRm ? <th className={TH}>MRN</th> : null}
                <th className={`${TH} text-right`}>Qty</th>
                <th className={TH}>Status</th>
                {onPrint ? <th className={TH} aria-label="Print" /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cards.map((c) => {
                const process = c.ref && c.run_proc_name ? `${c.run_proc_name} → ${c.next_proc_name || "End"}` : null;
                return (
                  <tr key={c.id} className={Number(highlight) === c.id ? "bg-emerald-50/60" : "hover:bg-slate-50"}>
                    <td className={TD} title={[process, c.location_no && `Loc ${c.location_no}`, c.userc].filter(Boolean).join(" · ")}>
                      <p className="font-mono font-semibold text-slate-800">{c.rootcode}</p>
                      <p className="mt-0.5 max-w-[220px] truncate text-[10px] text-slate-400">{[when(c.datec), process].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className={TD}>{(byMachine ? c.pjobcardno : c.machine_name) || "—"}</td>
                    <td className={TD}>{c.code || "—"}</td>
                    <td className={TD}>{c.lot ?? "—"}</td>
                    {hasRm ? <td className={`${TD} max-w-[110px] truncate`} title={c.rm_code || ""}>{c.rm_code || "—"}</td> : null}
                    <td className={`${TD} text-right font-semibold text-slate-800`}>{c.qty > 0 ? Number(c.qty).toLocaleString("en-IN") : "—"}</td>
                    <td className={TD}>
                      <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${STATUS[c.rootstatus] || "bg-slate-50 text-slate-500 border-slate-200"}`}>
                        {c.rootstatus}
                      </span>
                    </td>
                    {onPrint ? (
                      <td className={`${TD} text-right`}>
                        <button type="button" disabled={disabled} onClick={() => onPrint(c.rootcode)} title="Print"
                          aria-label={`Print ${c.rootcode}`}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-40">
                          <Printer size={14} />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {total > cards.length ? (
        <p className="pt-1.5 text-[10px] text-slate-400">Showing {cards.length} of {total}</p>
      ) : null}
    </section>
  );
}
