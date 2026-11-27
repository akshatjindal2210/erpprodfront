/**
 * Production Entry → bin_flow (create only).
 *
 * UI: Input = start_bin · Output = end_bin
 * START → Output (+OK) · MID → Input → Output · END → Input (−OK)
 *
 * Multi-bin: equal split; last bin gets remainder. User may edit ok_qty.
 * bin.qty = stock on bin · bin.ok_qty = OK share for this entry.
 */

export function splitQtyAcrossBins(total, count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const t = Math.max(0, Math.floor(Number(total) || 0));
  if (!n) return [];
  if (n === 1) return [t];
  const base = Math.floor(t / n);
  const parts = Array.from({ length: n - 1 }, () => base);
  parts.push(t - base * (n - 1));
  return parts;
}

export function applySplitQtyToBins(bins = [], totalQty) {
  const list = (Array.isArray(bins) ? bins : []).filter((b) => Number(b?.id) > 0);
  const parts = splitQtyAcrossBins(totalQty, list.length);
  return list.map((b, i) => ({ ...b, ok_qty: parts[i] ?? 0 }));
}

export function sumBinOkQty(bins = []) {
  return (Array.isArray(bins) ? bins : []).reduce(
    (s, b) => s + Math.max(0, Math.floor(Number(b?.ok_qty) || 0)),
    0
  );
}

/** Save / display: `PRD_A_1:300, PRD_A_2:400` */
export function formatBinCodeQty(bins = []) {
  return (Array.isArray(bins) ? bins : [])
    .filter((b) => Number(b?.id) > 0 || String(b?.code || "").trim())
    .map((b) => {
      const code = String(b.code || "").trim() || `#${b.id}`;
      const q = Math.max(0, Math.floor(Number(b.ok_qty) || 0));
      return q > 0 ? `${code}:${q}` : code;
    })
    .join(", ");
}

export function formatEntryBinField(binMode, inputBins, outputBins) {
  if (binMode === "assign") return formatBinCodeQty(outputBins) || null;
  if (binMode === "relieve") return formatBinCodeQty(inputBins) || null;
  const from = formatBinCodeQty(inputBins);
  const to = formatBinCodeQty(outputBins);
  if (from && to) return `${from} → ${to}`;
  return from || to || null;
}

/**
 * View rows: Bin 1 / Bin 2 with qty (real only — no auto-split).
 * Prefers ledger lines; else parses saved `CODE:qty` text.
 */
export function binQtyDisplayRows(binText, ledgerLines = []) {
  if (Array.isArray(ledgerLines) && ledgerLines.length) {
    return ledgerLines.map((line, i) => ({
      n: i + 1,
      label: String(line.label || line.end_code || line.start_code || "—").trim(),
      qty: Number(line.qty) || 0,
    }));
  }
  const raw = String(binText || "").trim();
  if (!raw) return [];
  return raw
    .split(/→|,/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((p, i) => {
      const m = p.match(/^(.+?)(?::\s*(\d+))?$/);
      const label = String(m?.[1] || p).trim();
      const qty = m?.[2] != null ? Number(m[2]) : null;
      return { n: i + 1, label, qty: Number.isFinite(qty) ? qty : null };
    });
}

export function assertStartBinHasQty(bin, needQty = null) {
  const code = String(bin?.code || "").trim() || "Input bin";
  const have = Number(bin?.qty) || 0;
  if (!(have > 0)) {
    throw new Error(`${code} has no qty. MID/END need stock on Input bin.`);
  }
  if (needQty != null && Number(needQty) > 0 && have < Number(needQty)) {
    throw new Error(`${code} has only ${have}; need ${needQty}.`);
  }
}

/**
 * Bin occupancy vs this JC.
 * - output (START / MID To): must be free, or already this JC (top-up).
 * - input (MID From / END): must not belong to another JC.
 */
export function assertBinFreeForJc(bin, jc, role = "output") {
  const code = String(bin?.code || "").trim() || "Bin";
  const hold = String(bin?.pjobcardno || "").trim();
  const want = String(jc || "").trim();
  const stock = Number(bin?.qty) || 0;
  const occupied = bin?.occupied === true || Boolean(hold) || stock > 0;

  if (!want) throw new Error("Select job card first.");

  if (role === "input") {
    if (hold && hold !== want) {
      throw new Error(`${code} is on JC ${hold} — not free for this JC.`);
    }
    return;
  }

  // output: another JC / foreign stock → not free
  if (occupied && hold !== want) {
    throw new Error(
      hold
        ? `${code} is on JC ${hold} — not free. Pick another bin.`
        : `${code} already has stock — not free. Pick another bin.`
    );
  }
}

/** Sides that must total OK qty for this process mode. */
export function binQtySides(binMode, inputBins, outputBins) {
  if (binMode === "assign") return [{ bins: outputBins, label: "Output bin" }];
  if (binMode === "relieve") return [{ bins: inputBins, label: "Input bin" }];
  return [
    { bins: inputBins, label: "Input bin" },
    { bins: outputBins, label: "Output bin" },
  ];
}

export function assertBinOkQtyMatch(bins = [], okQty, label = "Bin") {
  const need = Math.max(0, Math.floor(Number(okQty) || 0));
  const sum = sumBinOkQty(bins);
  if (sum !== need) {
    throw new Error(`${label} qty ${sum} must equal OK qty ${need}.`);
  }
}

/** Validate all sides for the entry mode. */
export function assertEntryBinQtys(binMode, inputBins, outputBins, okQty) {
  for (const side of binQtySides(binMode, inputBins, outputBins)) {
    assertBinOkQtyMatch(side.bins, okQty, side.label);
  }
}

/** True when any side total ≠ OK (UI disable / hint). */
export function entryBinQtyMismatch(binMode, inputBins, outputBins, okQty) {
  const need = Math.max(0, Math.floor(Number(okQty) || 0));
  if (!(need > 0)) return false;
  return binQtySides(binMode, inputBins, outputBins).some((s) => sumBinOkQty(s.bins) !== need);
}

/** Display total for the primary side (Output on START, Input otherwise). */
export function primaryBinOkSum(binMode, inputBins, outputBins) {
  return binMode === "assign" ? sumBinOkQty(outputBins) : sumBinOkQty(inputBins);
}

function normBinList(bins) {
  if (!Array.isArray(bins)) return bins && Number(bins.id) > 0 ? [bins] : [];
  return bins.filter((b) => Number(b?.id) > 0);
}

function readOkQty(b) {
  if (b?.ok_qty == null || b.ok_qty === "") return null;
  return Math.max(0, Math.floor(Number(b.ok_qty) || 0));
}

/** Keep user ok_qty when sum matches OK; otherwise equal-split. */
export function binsWithOkQty(bins = [], totalQty) {
  const list = normBinList(bins);
  const qty = Math.max(0, Math.floor(Number(totalQty) || 0));
  if (!list.length) return [];

  const edited = list.every((b) => readOkQty(b) != null);
  if (edited) {
    const withQty = list.map((b) => ({ ...b, ok_qty: readOkQty(b) }));
    const sum = sumBinOkQty(withQty);
    if (sum === qty && withQty.every((b) => Number(b.ok_qty) > 0)) return withQty;
  }
  return applySplitQtyToBins(list, qty);
}

/** Build bin_flow for create (multi Input/Output). */
export function buildProdEntryBinFlow({
  okQty,
  binMode,
  inputBins = null,
  outputBins = null,
  jc,
  machine = null,
  stage = null,
} = {}) {
  const qty = Math.max(0, Number(okQty) || 0);
  if (!(qty > 0)) throw new Error("OK qty must be greater than 0 for bin.");

  const pjobcardno = String(jc || "").trim();
  if (!pjobcardno) throw new Error("Job card required for bin.");

  const inputs = normBinList(inputBins);
  const outputs = normBinList(outputBins);
  for (const b of inputs) assertBinFreeForJc(b, pjobcardno, "input");
  for (const b of outputs) assertBinFreeForJc(b, pjobcardno, "output");

  const meta = {
    pjobcardno,
    ...(Number(machine) > 0 ? { machine: Number(machine) } : {}),
    ...(Number(stage) > 0 ? { stage: Number(stage) } : {}),
  };

  if (binMode === "assign") {
    if (!outputs.length) throw new Error("Output bin required.");
    const rows = binsWithOkQty(outputs, qty);
    assertBinOkQtyMatch(rows, qty, "Output bin");
    return {
      mode: "assign",
      lines: rows.map((b) => ({ end_bin: Number(b.id), qty: Number(b.ok_qty) || 0, code: b.code || null })),
      end_bin: Number(rows[0].id),
      qty,
      ...meta,
    };
  }

  if (binMode === "transfer") {
    if (!inputs.length || !outputs.length) throw new Error("Input and output bins required.");
    if (inputs.length !== outputs.length) {
      throw new Error("MID needs the same number of Input and Output bins.");
    }
    const inRows = binsWithOkQty(inputs, qty);
    const outRows = binsWithOkQty(outputs, qty);
    assertBinOkQtyMatch(inRows, qty, "Input bin");
    assertBinOkQtyMatch(outRows, qty, "Output bin");

    const lines = inRows.map((ib, i) => {
      assertStartBinHasQty(ib, Number(ib.ok_qty) || 0);
      if (Number(ib.id) === Number(outRows[i].id)) {
        throw new Error("Input and Output bin cannot be the same.");
      }
      return {
        start_bin: Number(ib.id),
        end_bin: Number(outRows[i].id),
        qty: Number(ib.ok_qty) || 0,
        start_code: ib.code || null,
        end_code: outRows[i].code || null,
      };
    });
    if (lines.some((L) => !(L.qty > 0))) throw new Error("Each transfer line needs qty > 0.");

    return {
      mode: "transfer",
      lines,
      start_bin: lines[0].start_bin,
      end_bin: lines[0].end_bin,
      qty,
      ...meta,
    };
  }

  if (!inputs.length) throw new Error("Input bin required.");
  const rows = binsWithOkQty(inputs, qty);
  for (const b of rows) assertStartBinHasQty(b, Number(b.ok_qty) || 0);
  assertBinOkQtyMatch(rows, qty, "Input bin");
  return {
    mode: "relieve",
    lines: rows.map((b) => ({ start_bin: Number(b.id), qty: Number(b.ok_qty) || 0, code: b.code || null })),
    start_bin: Number(rows[0].id),
    qty,
    ...meta,
  };
}
