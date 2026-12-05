"use client";

/**
 * New Shortage → Merge drawer: plain summary anyone can read.
 *   1. One line: what will happen
 *   2. Three boxes: Current Qty · + New Shortage · Total After Merge
 *   3. Item-wise qty  4. Machine shifts (now → after)
 * Tables are column configs — add a column = add one entry.
 */
import { DrawerSection } from "@/apps/production/modules/shortage/primeItem";
import { PROCESS_STATUS_BADGE, PROCESS_STATUS_LABELS } from "@/apps/production/lib/constants/processStatus";
import { JOB_CARD_PLAN_TH, JOB_CARD_PLAN_TD } from "@/apps/production/modules/jc/jobCardUi.config";

const qty = (v) => (v == null ? "—" : Number(v).toLocaleString());
const shifts = (v) => (v == null ? "—" : Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }));

const Chip = ({ cls, children }) => <span className={`px-1.5 py-0.5 text-[9px] font-black uppercase border ${cls}`}>{children}</span>;

/** "15 → 16" — before red · after green (merge review only; no edits). */
const Change = ({ from, to, fmt }) => (
  <span className="tabular-nums whitespace-nowrap">
    <span className="font-semibold text-rose-600">{fmt(from)}</span>
    {" → "}
    <span className="font-bold text-emerald-700">{fmt(to)}</span>
  </span>
);

const ITEM_COLS = [
  { label: "Item", cell: (r) => <b className="uppercase">{r.item_code}</b> },
  { label: "Current Qty", num: true, cell: (r) => <span className="font-semibold text-rose-600">{qty(r.before)}</span> },
  { label: "Adding", num: true, cell: (r) => (r.adding ? <b className="text-indigo-600">+{qty(r.adding)}</b> : "—") },
  { label: "New Total", num: true, cell: (r) => <b className="text-emerald-700">{qty(r.after)}</b> },
];

const LINE_COLS = [
  { label: "Stage", cell: (r) => r.stage_no },
  { label: "Process", cell: (r) => r.process_name || "—" },
  { label: "Machine", cell: (r) => r.machine_name || "—" },
  {
    label: "Status",
    cell: (r) => <Chip cls={PROCESS_STATUS_BADGE[r.status] || PROCESS_STATUS_BADGE.pending}>{PROCESS_STATUS_LABELS[r.status] || r.status}</Chip>,
  },
  { label: "Shifts (Now → After)", num: true, cell: (r) => <Change from={r.shifts_before} to={r.shifts_after} fmt={shifts} /> },
];

function SimpleTable({ cols, rows }) {
  const td = (c) => `${JOB_CARD_PLAN_TD} text-[12px] text-slate-700 ${c.num ? "text-right" : ""}`;
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr>{cols.map((c) => <th key={c.label} className={`${JOB_CARD_PLAN_TH} ${c.num ? "text-right" : ""}`}>{c.label}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{cols.map((c) => <td key={c.label} className={td(c)}>{c.cell(r)}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

const QtyBox = ({ label, value, tone }) => (
  <div className={`border px-3 py-2 ${tone}`}>
    <p className="text-[10px] font-bold uppercase tracking-wide opacity-70">{label}</p>
    <p className="text-lg font-black tabular-nums">{value}</p>
  </div>
);

/** One line + Current / + New / Total boxes. Also used in the Maintain Job Card drawer. */
export function MergeSummary({ target }) {
  const jcNo = String(target.pjobcardno || target.job_card_no || "").trim();
  return (
    <div className="px-3 py-3 space-y-3">
      <p className="text-[13px] text-slate-700">
        {jcNo ? (
          <>
            Adding to <b>{jcNo}</b>
            {target.mode === "running" ? <span className="text-amber-700"> · Running</span> : null}
          </>
        ) : (
          "Job card no. not assigned yet"
        )}
      </p>
      <div className="grid grid-cols-3 gap-2">
        <QtyBox label="Current Qty" value={qty(target.qty)} tone="border-rose-200 bg-rose-50 text-rose-700" />
        <QtyBox label="+ New Shortage" value={`+${qty(target.adding_qty)}`} tone="border-indigo-200 bg-indigo-50 text-indigo-700" />
        <QtyBox label="Total After Merge" value={qty(target.after_qty)} tone="border-emerald-200 bg-emerald-50 text-emerald-700" />
      </div>
    </div>
  );
}

export default function MergeBreakdown({ target, statusBadge }) {
  const running = target.mode === "running";
  const items = target.items || [];
  const lines = target.lines || [];

  return (
    <>
      <DrawerSection title="What Will Happen" bar={running ? "bg-amber-500" : "bg-emerald-500"} badge={<Chip cls={statusBadge}>{target.status}</Chip>}>
        <MergeSummary target={target} />
      </DrawerSection>

      <DrawerSection title="Item-wise Qty" bar="bg-indigo-500">
        <SimpleTable cols={ITEM_COLS} rows={items} />
      </DrawerSection>

      {lines.length ? (
        <DrawerSection title="Machine Shifts" bar={running ? "bg-amber-500" : "bg-sky-500"}>
          <SimpleTable cols={LINE_COLS} rows={lines} />
          <p className="px-3 py-1.5 text-right text-[12px] font-bold text-slate-700">
            Total shifts: <Change from={target.shifts_before} to={target.shifts_after} fmt={shifts} />
          </p>
        </DrawerSection>
      ) : null}
    </>
  );
}
