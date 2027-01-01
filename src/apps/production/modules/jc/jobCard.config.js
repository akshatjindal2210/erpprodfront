/**
 * Production time only (not calendar columns).
 * Calendar shift codes + per-day count come from Settings → Shifts.
 *
 *   SHIFT_HOURS = 8  → hours per shift (est. time / Qty·hours)
 */

export const SHIFT_HOURS = 8;

/**
 * Register list default span when From/To empty and can_view_days is unlimited.
 * Keep in sync with backend/src/apps/production/modules/jc/jobCard.config.js.
 */
export const JC_REGISTER_DEFAULT_DAYS = 90;

/**
 * Required Qty (KG) — same formula as backend `issueQtyKg` (Maintain Job Card + RM Store).
 * Keep ISSUE_QTY_EXTRA_PCT in sync with backend/src/apps/production/modules/jc/jobCard.config.js.
 */
export const ISSUE_QTY_EXTRA_PCT = 10;

export function issueQtyKg(gweight, qty) {
  const baseKg = Number(gweight) * Number(qty);
  if (!(baseKg > 0)) return null;
  const requiredKg = baseKg + (baseKg * ISSUE_QTY_EXTRA_PCT) / 100;
  return +requiredKg.toFixed(3);
}

/** Plan qty for create/edit — number > 0 (decimals allowed). */
export function parsePlanQty(raw) {
  if (raw === "" || raw == null) return { ok: false, message: "Qty is required." };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { ok: false, message: "Qty must be a valid number." };
  if (n <= 0) return { ok: false, message: "Qty must be greater than 0." };
  return { ok: true, value: n };
}

/** Valid shift index: 1…shiftsPerDay (from Settings). If max omitted, any n >= 1. */
export function isValidShift(n, shiftsPerDay) {
  const v = Number(n);
  if (!Number.isFinite(v) || !Number.isInteger(v) || v < 1) return false;
  if (shiftsPerDay == null || shiftsPerDay === "") return true;
  return v <= Math.max(1, Number(shiftsPerDay) || 1);
}

/** Next stage number after the current plan rows. */
export function nextStageNo(stages = []) {
  const nos = (Array.isArray(stages) ? stages : []).map((s) => Number(s?.stage_no) || 0);
  return Math.max(0, ...nos) + 1;
}

/** Saved plan stages that are not on the item prime route. */
export function extraStageNosFromPlan(primeStages = [], plan = []) {
  const prime = new Set((Array.isArray(primeStages) ? primeStages : []).map((s) => Number(s?.stage_no)));
  const extras = [];
  for (const step of Array.isArray(plan) ? plan : []) {
    const stageNo = Number(step?.stage_no);
    if (!stageNo || prime.has(stageNo) || extras.includes(stageNo)) continue;
    extras.push(stageNo);
  }
  return extras.sort((a, b) => a - b);
}

/** Prime stages plus extra Super Admin stages. Extra rows start with an empty mapped process list. */
export function planStagesWithExtras(stages = [], extraNos = []) {
  const base = Array.isArray(stages) ? stages : [];
  const have = new Set(base.map((s) => Number(s?.stage_no)));
  const extras = (Array.isArray(extraNos) ? extraNos : [])
    .map(Number)
    .filter((n) => n > 0 && !have.has(n))
    .map((stage_no) => ({ stage_no, processes: [], extra: true }));
  return [...base, ...extras].sort((a, b) => (Number(a.stage_no) || 0) - (Number(b.stage_no) || 0));
}

/** Keep a saved extra stage selectable when the editor is not Super Admin. */
export function fillExtraStagesFromPlan(stages = [], plan = []) {
  return (Array.isArray(stages) ? stages : []).map((stage) => {
    if (!stage?.extra) return stage;
    const step = (Array.isArray(plan) ? plan : []).find((s) => Number(s?.stage_no) === Number(stage.stage_no));
    if (!step?.process_id) return stage;
    const machines = (Array.isArray(step.machines) ? step.machines : []).map((m) => ({
      ...m,
      macname: m.macname || m.machine_name || m.name || null,
    }));
    const rmItems = Array.isArray(step.rm_items) ? step.rm_items : [];
    return {
      ...stage,
      processes: [{
        process_id: step.process_id,
        process_name: step.process_name,
        machines,
        rm_items: rmItems,
        rm_wire: step.rm_wire === true || rmItems.length > 0,
        tooling: step.tooling === true,
        inhouse: machines.length > 0,
      }],
    };
  });
}
