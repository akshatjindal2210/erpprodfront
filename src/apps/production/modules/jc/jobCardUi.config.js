/**
 * Maintain Job Card UI — drawer, prime grid, process plan table (not sticky; see stickySize.config.js).
 */

export const JOB_CARD_DRAWER_MAX_WIDTH = "max-w-[1600px]";

export const JOB_CARD_PRIME_DETAIL_GRID =
  "grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 items-start [&>*]:min-w-0";

export const JOB_CARD_PLAN_RM_EMPTY_EDIT = "—";
export const JOB_CARD_PLAN_RM_EMPTY_VIEW = "--";

/** Static Tailwind classes only — dynamic `min-w-[${n}px]` is purged and crushed Process/M/C/RM cells. */
export const JOB_CARD_PLAN_TABLE_MIN_W_CLASS = "min-w-[1380px]";
export const JOB_CARD_PLAN_TABLE_MIN_W_WITH_STATUS_CLASS = "min-w-[1520px]";

export const JOB_CARD_PLAN_COL_WIDTH = {
  stage: "3rem",
  process: "12rem",
  machine: "13rem",
  rm: "13rem",
  rmRequired: "6.5rem",
  rmAvailable: "6.5rem",
  tooling: "5rem",
  machineStatus: "7.5rem",
  timeRequired: "7rem",
  shiftRequired: "6rem",
  currentLoad: "7rem",
  nextAvailable: "7rem",
};

export const JOB_CARD_PLAN_TH =
  "px-2 py-1.5 text-[10px] font-bold uppercase text-slate-700 bg-slate-100 border-b border-r border-slate-200 align-middle text-left whitespace-nowrap";

export const JOB_CARD_PLAN_TD = "px-1.5 py-1.5 border-b border-r border-slate-100 align-middle min-w-0 overflow-hidden";

export function jobCardPlanTableMinWidthClass(showMachineStatus = false) {
  return showMachineStatus ? JOB_CARD_PLAN_TABLE_MIN_W_WITH_STATUS_CLASS : JOB_CARD_PLAN_TABLE_MIN_W_CLASS;
}

export function jobCardPlanColgroupWidths(showMachineStatus = false) {
  const c = JOB_CARD_PLAN_COL_WIDTH;
  // Current Load sits right after M/C; Next Available stays last.
  const cols = [c.stage, c.process, c.machine, c.currentLoad, c.rm, c.rmRequired, c.rmAvailable, c.tooling];
  if (showMachineStatus) cols.push(c.machineStatus);
  cols.push(c.timeRequired, c.shiftRequired, c.nextAvailable);
  return cols;
}
