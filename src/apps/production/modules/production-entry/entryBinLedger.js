/**
 * Production Entry Root Card helpers.
 * Splits the OK quantity across Root Cards, validates the selection and builds the save payload.
 */
import { PRODUCTION_APP_CONFIG_KEYS } from "@/apps/production/lib/config/app.config";

/** Returns true for a valid Root Card docno. */
export function isBinId(id) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0;
}

/** Returns true when both rows are the same Root Card. */
export const sameBin = (a, b) => Number(a?.id) === Number(b?.id);

/** Returns true for a Root Card code or its QR (`?route_card=RC_…`). */
export const isRootCardScan = (raw) => /(^|[?&](route|root)_card=)RC_/i.test(String(raw ?? "").trim());

const wholeQty = (v) => Math.max(0, Math.floor(Number(v) || 0));

/** Whole quantity allowed below or above a Root Card qty for the configured percent. */
export function rootCardToleranceQty(qty, pct) {
  const q = Math.max(0, Number(qty) || 0);
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  return Math.floor((q * p) / 100);
}

export function rootCardMaxQty(qty, pct) {
  const have = Math.max(0, Number(qty) || 0);
  return have + rootCardToleranceQty(have, pct);
}

/** Reads Root Card tolerance (%) from Production app config rows. Default 1. */
export function rootCardTolerancePct(rows) {
  const hit = (Array.isArray(rows) ? rows : []).find((r) => String(r?.config_key ?? "") === PRODUCTION_APP_CONFIG_KEYS.ROOT_CARD_TOLERANCE_PCT);
  const pct = Number(hit?.config_value);
  return Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 1;
}

const cardName = (bin, fallback = "Root Card") => String(bin?.code || "").trim() || fallback;

function normBins(bins) {
  if (!Array.isArray(bins)) return bins && isBinId(bins.id) ? [bins] : [];
  return bins.filter((b) => isBinId(b?.id));
}

function jcNorm(v) {
  return String(v || "").trim().replace(/^JC[\s-]*/i, "").toUpperCase();
}

/* ───────────────────────── Quantity split ───────────────────────── */

/** Splits a quantity evenly; the last share takes the remainder. */
function splitQtyAcrossBins(total, count) {
  const n = wholeQty(count);
  const t = wholeQty(total);
  if (!n) return [];
  const base = Math.floor(t / n);
  return [...Array.from({ length: n - 1 }, () => base), t - base * (n - 1)];
}

export function applySplitQtyToBins(bins = [], totalQty) {
  const list = normBins(bins);
  const parts = splitQtyAcrossBins(totalQty, list.length);
  return list.map((b, i) => ({ ...b, ok_qty: parts[i] ?? 0 }));
}

export function sumBinOkQty(bins = []) {
  return normBins(bins).reduce((sum, b) => sum + wholeQty(b.ok_qty), 0);
}

/* ───────────────────────── Stored format ───────────────────────── */

function idQty(bins) {
  const parts = normBins(bins).map((b) => `${Number(b.id)}:${wholeQty(b.ok_qty)}`);
  return parts.length ? parts.join(", ") : null;
}

/** Builds the prod_entry inroot and outroot values. */
export function formatEntryBinFields(binMode, inputBins, outputBins) {
  return {
    inroot: binMode === "assign" ? null : idQty(inputBins),
    outroot: binMode === "relieve" ? null : idQty(outputBins),
  };
}

/** Parses `docno:qty, docno:qty` into [{ id, ok_qty }], merging repeated Root Cards. */
export function parseIdQtyPairs(text) {
  const byId = new Map();
  for (const part of String(text || "").split(",")) {
    const m = part.trim().match(/^(\d+)\s*:\s*(\d+(?:\.\d+)?)$/);
    if (!m) continue;
    const id = Number(m[1]);
    const qty = wholeQty(m[2]);
    if (isBinId(id) && qty > 0) byId.set(id, (byId.get(id) || 0) + qty);
  }
  return [...byId].map(([id, ok_qty]) => ({ id, ok_qty }));
}

/** Maps saved Root Card lines to view rows. */
export function binQtyDisplayRows(lines = []) {
  return lines.map((line, i) => ({
    n: i + 1,
    side: line.type === "in" || line.type === "out" ? line.type : null,
    label: String(line.label || "—").trim(),
    qty: Number(line.qty) || 0,
  }));
}

/** Builds view rows from a stored inroot or outroot value while the saved lines load. */
export function binPairsFieldToRows(text, side) {
  return parseIdQtyPairs(text).map((p, i) => ({ n: i + 1, side, label: `#${p.id}`, qty: p.ok_qty }));
}

/** Groups view rows by side. */
export function groupBinQtyDisplayRows(rows = []) {
  return {
    inputs: rows.filter((r) => r.side === "in"),
    outputs: rows.filter((r) => r.side === "out"),
    other: rows.filter((r) => r.side !== "in" && r.side !== "out"),
  };
}

/* ───────────────────────── Validation ───────────────────────── */

export function assertStartBinHasQty(bin, needQty = null, tolerancePct = 0) {
  const code = cardName(bin, "Input Root Card");
  const have = Number(bin?.qty) || 0;
  const max = rootCardMaxQty(have, tolerancePct);
  if (!(have > 0)) throw new Error(`${code} has no quantity available.`);
  if (Number(needQty) > 0 && max < Number(needQty)) {
    throw new Error(`${code} has only ${max} available; ${needQty} is required.`);
  }
}

/** Checks that the Root Card belongs to the selected job card. */
export function assertBinFreeForJc(bin, jc) {
  const hold = String(bin?.pjobcardno || "").trim();
  const want = String(jc || "").trim();
  if (!want) throw new Error("Select a job card first.");
  if (hold && jcNorm(hold) !== jcNorm(want)) {
    throw new Error(`${cardName(bin)} belongs to job card ${hold}, not ${want}.`);
  }
}

/**
 * Mirrors the backend eligibility check.
 * Output: a new Root Card, or one of the same job card and run process.
 * Input: a Root Card of the same job card whose next process is the current run process.
 */
export function assertTrayEligibleForPe(bin, { jc, role = "output", run_proc, run_stage = null, prev_stage = null } = {}) {
  const code = cardName(bin);
  const want = String(jc || "").trim();
  const input = String(role || "output").toLowerCase() === "input";
  const run = Number(run_proc);
  const runStage = Number(run_stage) > 0 ? Number(run_stage) : null;
  const prevStage = Number(prev_stage) > 0 ? Number(prev_stage) : null;
  const binStage = Number(bin?.run_stage) > 0 ? Number(bin.run_stage) : null;
  const hold = String(bin?.pjobcardno || "").trim();
  const qty = Number(bin?.live ?? bin?.qty) || 0;
  const trayRun = Number(bin?.run_proc);
  const trayNext = Number(bin?.next_proc);

  if (want && hold && jcNorm(hold) !== jcNorm(want)) {
    throw new Error(`${code} belongs to job card ${hold}, not ${want}.`);
  }
  if (!(run > 0)) return;

  if (input) {
    if (!(qty > 0)) throw new Error(`${code} has no quantity and cannot be used as an Input Root Card.`);
    if (trayNext > 0 && trayNext !== run) {
      throw new Error(`${code} is for next process ${trayNext}, not the current process ${run}.`);
    }
    if (trayNext > 0 && prevStage && binStage && binStage !== prevStage) {
      throw new Error(`${code} is from Stage ${binStage}, but Stage ${runStage} takes material from Stage ${prevStage}.`);
    }
    if (!(trayNext > 0) && trayRun > 0 && trayRun !== run) {
      throw new Error(`${code} is from process ${trayRun}, which does not feed the current process ${run}.`);
    }
    return;
  }

  if (!hold && !(qty > 0)) return;
  if (trayRun > 0 && trayRun !== run) {
    throw new Error(`${code} is assigned to process ${trayRun}, not ${run}. Select another Root Card.`);
  }
  if (hold && want && trayRun === run && runStage && binStage && binStage !== runStage) {
    throw new Error(`${code} is assigned to Stage ${binStage}, not Stage ${runStage}. Select another Root Card.`);
  }
}

function sides(binMode, inputBins, outputBins) {
  const input = { bins: inputBins, label: "Input Root Card" };
  const output = { bins: outputBins, label: "Output Root Card" };
  if (binMode === "assign") return [output];
  if (binMode === "relieve") return [input];
  return [input, output];
}

export function assertEntryBinQtys(binMode, inputBins, outputBins, okQty) {
  const need = wholeQty(okQty);
  for (const side of sides(binMode, inputBins, outputBins)) {
    const sum = sumBinOkQty(side.bins);
    if (sum !== need) throw new Error(`${side.label} quantity (${sum}) must equal the OK quantity (${need}).`);
  }
}

export function entryBinQtyMismatch(binMode, inputBins, outputBins, okQty) {
  const need = wholeQty(okQty);
  return need > 0 && sides(binMode, inputBins, outputBins).some((s) => sumBinOkQty(s.bins) !== need);
}

/* ───────────────────────── Save payload ───────────────────────── */

/** Keeps the entered shares when they add up to the total; otherwise splits evenly. */
function withOk(list, total) {
  const rows = list.map((b) => ({ ...b, ok_qty: wholeQty(b.ok_qty) }));
  const valid = rows.every((b) => b.ok_qty > 0) && sumBinOkQty(rows) === total;
  return valid ? rows : applySplitQtyToBins(list, total);
}

/** Builds the bin_flow payload that updates Root Card quantities. */
export function buildProdEntryBinFlow({ okQty, binMode, inputBins = null, outputBins = null, jc, machine = null, stage = null, tolerancePct = 0 } = {}) {
  const qty = Math.max(0, Number(okQty) || 0);
  if (!(qty > 0)) throw new Error("OK quantity must be greater than 0.");
  const pjobcardno = String(jc || "").trim();
  if (!pjobcardno) throw new Error("Job card is required.");

  const inputs = normBins(inputBins);
  const outputs = normBins(outputBins);
  for (const b of [...inputs, ...outputs]) assertBinFreeForJc(b, pjobcardno);

  const meta = {
    pjobcardno,
    ...(Number(machine) > 0 ? { machine: Number(machine) } : {}),
    ...(Number(stage) > 0 ? { stage: Number(stage) } : {}),
  };

  if (binMode === "assign") {
    if (!outputs.length) throw new Error("Output Root Card is required.");
    const rows = withOk(outputs, qty);
    assertEntryBinQtys("assign", [], rows, qty);
    return { mode: "assign", lines: rows.map((b) => ({ end_bin: Number(b.id), qty: b.ok_qty })), qty, ...meta };
  }

  if (binMode === "transfer") {
    if (!inputs.length || !outputs.length) throw new Error("Input and Output Root Cards are required.");
    const inRows = withOk(inputs, qty);
    const outRows = withOk(outputs, qty);
    assertEntryBinQtys("transfer", inRows, outRows, qty);

    const line = (from, to, share) => {
      if (sameBin(from, to)) throw new Error("Input and Output Root Cards must be different.");
      if (!(share > 0)) throw new Error("Each Root Card must have a quantity greater than 0.");
      return { start_bin: Number(from.id), end_bin: Number(to.id), qty: share };
    };

    let lines;
    if (inRows.length === 1) {
      assertStartBinHasQty(inRows[0], qty, tolerancePct);
      lines = outRows.map((to) => line(inRows[0], to, to.ok_qty));
    } else if (outRows.length === 1) {
      lines = inRows.map((from) => {
        assertStartBinHasQty(from, from.ok_qty, tolerancePct);
        return line(from, outRows[0], from.ok_qty);
      });
    } else if (inRows.length === outRows.length) {
      lines = inRows.map((from, i) => {
        assertStartBinHasQty(from, from.ok_qty, tolerancePct);
        if (from.ok_qty !== outRows[i].ok_qty) {
          throw new Error(`${cardName(from)} and ${cardName(outRows[i])} must have the same quantity.`);
        }
        return line(from, outRows[i], from.ok_qty);
      });
    } else {
      throw new Error("Use one Input with several Outputs, several Inputs with one Output, or an equal number of each.");
    }
    return { mode: "transfer", lines, qty, ...meta };
  }

  if (!inputs.length) throw new Error("Input Root Card is required.");
  const rows = withOk(inputs, qty);
  for (const b of rows) assertStartBinHasQty(b, b.ok_qty, tolerancePct);
  assertEntryBinQtys("relieve", rows, [], qty);
  return { mode: "relieve", lines: rows.map((b) => ({ start_bin: Number(b.id), qty: b.ok_qty })), qty, ...meta };
}
