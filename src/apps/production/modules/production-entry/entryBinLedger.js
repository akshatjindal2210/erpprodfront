/**
 * Production Entry bins — split OK qty, validate, save id:qty on entry, build live bin_flow.
 * Backend apply/reverse appends PE rows to prod_bin_transaction_log (source=production_entry, sourceref=PE).
 */

function normBins(bins) {
  if (!Array.isArray(bins)) return bins && Number(bins.id) > 0 ? [bins] : [];
  return bins.filter((b) => Number(b?.id) > 0);
}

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
  const list = normBins(bins);
  const parts = splitQtyAcrossBins(totalQty, list.length);
  return list.map((b, i) => ({ ...b, ok_qty: parts[i] ?? 0 }));
}

export function sumBinOkQty(bins = []) {
  return normBins(bins).reduce((s, b) => s + Math.max(0, Math.floor(Number(b?.ok_qty) || 0)), 0);
}

function idQty(bins) {
  const parts = normBins(bins).map((b) => `${Number(b.id)}:${Math.max(0, Math.floor(Number(b.ok_qty) || 0))}`);
  return parts.length ? parts.join(", ") : null;
}

function codeQty(bins) {
  return normBins(bins)
    .map((b) => {
      const code = String(b.code || "").trim() || `#${b.id}`;
      const q = Math.max(0, Math.floor(Number(b.ok_qty) || 0));
      return q > 0 ? `${code}:${q}` : code;
    })
    .join(", ");
}

/** prod_entry fields + optional human label for remarks. */
export function formatEntryBinFields(binMode, inputBins, outputBins) {
  if (binMode === "assign") {
    return { inbin: null, outbin: idQty(outputBins), label: codeQty(outputBins) || null };
  }
  if (binMode === "relieve") {
    return { inbin: idQty(inputBins), outbin: null, label: codeQty(inputBins) || null };
  }
  const from = codeQty(inputBins);
  const to = codeQty(outputBins);
  return {
    inbin: idQty(inputBins),
    outbin: idQty(outputBins),
    label: from && to ? `${from} → ${to}` : from || to || null,
  };
}

/**
 * View rows with side: "in" | "out" | null.
 * Modern PE lines use type in/out; legacy transfer → one in + one out when codes exist.
 */
export function binQtyDisplayRows(binText, ledgerLines = []) {
  if (Array.isArray(ledgerLines) && ledgerLines.length) {
    const out = [];
    let n = 0;
    for (const line of ledgerLines) {
      const type = String(line.type || "").toLowerCase();
      const qty = Number(line.qty) || 0;
      if (type === "in" || type === "relieve") {
        out.push({
          n: ++n,
          side: "in",
          label: String(line.label || line.start_code || "—").trim(),
          qty,
        });
        continue;
      }
      if (type === "out" || type === "assign") {
        out.push({
          n: ++n,
          side: "out",
          label: String(line.label || line.end_code || "—").trim(),
          qty,
        });
        continue;
      }
      if (type === "transfer") {
        const sc = String(line.start_code || "").trim();
        const ec = String(line.end_code || "").trim();
        if (sc) out.push({ n: ++n, side: "in", label: sc, qty });
        if (ec) out.push({ n: ++n, side: "out", label: ec, qty });
        if (!sc && !ec) {
          out.push({
            n: ++n,
            side: null,
            label: String(line.label || "—").trim(),
            qty,
          });
        }
        continue;
      }
      out.push({
        n: ++n,
        side: null,
        label: String(line.label || line.end_code || line.start_code || "—").trim(),
        qty,
      });
    }
    return out;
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
      return { n: i + 1, side: null, label, qty: Number.isFinite(qty) ? qty : null };
    });
}

/** Split view rows into Input / Output (fallback “other” if side unknown). */
export function groupBinQtyDisplayRows(rows = []) {
  const inputs = [];
  const outputs = [];
  const other = [];
  for (const row of rows || []) {
    if (row.side === "in") inputs.push(row);
    else if (row.side === "out") outputs.push(row);
    else other.push(row);
  }
  return { inputs, outputs, other };
}

/** Fallback when /bins empty — parse prod_entry inbin/outbin `id:qty, id:qty`. */
export function binPairsFieldToRows(text, side) {
  const raw = String(text || "").trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p, i) => {
      const m = p.match(/^(\d+)(?::(\d+))?$/);
      if (m) {
        return {
          n: i + 1,
          side,
          label: `#${m[1]}`,
          qty: m[2] != null ? Number(m[2]) : null,
        };
      }
      const m2 = p.match(/^(.+?)(?::\s*(\d+))?$/);
      return {
        n: i + 1,
        side,
        label: String(m2?.[1] || p).trim(),
        qty: m2?.[2] != null ? Number(m2[2]) : null,
      };
    });
}

/** Parse `id:qty, id:qty` → [{ id, ok_qty }] (merge same id). */
export function parseIdQtyPairs(text) {
  const raw = String(text || "").trim();
  if (!raw) return [];
  const byId = new Map();
  for (const part of raw.split(",")) {
    const s = part.trim();
    if (!s) continue;
    const m = s.match(/^(\d+)\s*:\s*(\d+(?:\.\d+)?)\s*$/);
    if (!m) continue;
    const id = Number(m[1]);
    const ok_qty = Math.max(0, Math.floor(Number(m[2]) || 0));
    if (!(id > 0) || !(ok_qty > 0)) continue;
    byId.set(id, (byId.get(id) || 0) + ok_qty);
  }
  return [...byId.entries()].map(([id, ok_qty]) => ({ id, ok_qty }));
}

export function assertStartBinHasQty(bin, needQty = null) {
  const code = String(bin?.code || "").trim() || "Input bin";
  const have = Number(bin?.qty) || 0;
  if (!(have > 0)) throw new Error(`${code} has no qty. MID/END need stock on Input bin.`);
  if (needQty != null && Number(needQty) > 0 && have < Number(needQty)) {
    throw new Error(`${code} has only ${have}; need ${needQty}.`);
  }
}

function jcNorm(v) {
  return String(v || "")
    .trim()
    .replace(/^JC[\s\-]*/i, "")
    .toUpperCase();
}

/**
 * Mirror backend: Output = Free | same JC+run; Input = same JC + next_proc.
 * `run_stage` = current stage; `prev_stage` = route step before it (input bins come from there).
 * A process may repeat in another stage: when the bin and the run both know the stage, it must match too.
 */
export function assertTrayEligibleForPe(bin, { jc, role = "output", run_proc, run_stage = null, prev_stage = null } = {}) {
  const code = String(bin?.code || "").trim() || "Bin";
  const want = String(jc || "").trim();
  const side = String(role || "output").toLowerCase() === "input" ? "input" : "output";
  const run = Number(run_proc);
  const runStage = Number(run_stage) > 0 ? Number(run_stage) : null;
  const prevStage = Number(prev_stage) > 0 ? Number(prev_stage) : null;
  const binStage = Number(bin?.run_stage) > 0 ? Number(bin.run_stage) : null;
  const hold = String(bin?.pjobcardno || "").trim();
  const qty = Number(bin?.live ?? bin?.qty) || 0;
  const trayRun = Number(bin?.run_proc);
  const trayNext = Number(bin?.next_proc);

  if (want && hold && jcNorm(hold) !== jcNorm(want)) {
    throw new Error(`${code} is on JC ${hold} — not for ${want}.`);
  }
  if (!(run > 0)) return;

  if (side === "input") {
    if (!(qty > 0)) throw new Error(`${code} has no qty — cannot use as Input bin.`);
    if (trayNext > 0 && trayNext !== run) {
      throw new Error(`${code} stock is for next process ${trayNext}, not current run ${run}.`);
    }
    if (trayNext > 0 && prevStage && binStage && binStage !== prevStage) {
      throw new Error(`${code} stock is from Stage ${binStage}; Stage ${runStage} takes stock from Stage ${prevStage}.`);
    }
    if (!(trayNext > 0) && trayRun > 0 && trayRun !== run) {
      throw new Error(`${code} run process (${trayRun}) does not feed current process ${run}.`);
    }
    return;
  }

  // Output: free OK; same JC only when run_proc matches.
  const vacant = !hold && !(qty > 0);
  if (vacant) return;
  if (hold && want && jcNorm(hold) === jcNorm(want)) {
    if (trayRun > 0 && trayRun !== run) {
      throw new Error(`${code} is for run process ${trayRun}, not ${run}. Pick a free or matching Output bin.`);
    }
    if (trayRun === run && runStage && binStage && binStage !== runStage) {
      throw new Error(`${code} is for Stage ${binStage}, not current Stage ${runStage}. Pick a free or matching Output bin.`);
    }
    return;
  }
  if (trayRun > 0 && trayRun !== run) {
    throw new Error(`${code} is for run process ${trayRun}, not ${run}. Pick a free or matching Output bin.`);
  }
}

export function assertBinFreeForJc(bin, jc, role = "output") {
  const code = String(bin?.code || "").trim() || "Bin";
  const hold = String(bin?.pjobcardno || "").trim();
  const want = String(jc || "").trim();
  const stock = Number(bin?.qty) || 0;
  const occupied = bin?.occupied === true || Boolean(hold) || stock > 0;
  if (!want) throw new Error("Select job card first.");
  if (role === "input") {
    if (hold && hold !== want) throw new Error(`${code} is on JC ${hold} — not free for this JC.`);
    return;
  }
  if (occupied && hold !== want) {
    throw new Error(
      hold ? `${code} is on JC ${hold} — not free. Pick another bin.` : `${code} already has stock — not free. Pick another bin.`
    );
  }
}

function sides(binMode, inputBins, outputBins) {
  if (binMode === "assign") return [{ bins: outputBins, label: "Output bin" }];
  if (binMode === "relieve") return [{ bins: inputBins, label: "Input bin" }];
  return [
    { bins: inputBins, label: "Input bin" },
    { bins: outputBins, label: "Output bin" },
  ];
}

export function assertEntryBinQtys(binMode, inputBins, outputBins, okQty) {
  const need = Math.max(0, Math.floor(Number(okQty) || 0));
  for (const side of sides(binMode, inputBins, outputBins)) {
    const sum = sumBinOkQty(side.bins);
    if (sum !== need) throw new Error(`${side.label} qty ${sum} must equal OK qty ${need}.`);
  }
}

export function entryBinQtyMismatch(binMode, inputBins, outputBins, okQty) {
  const need = Math.max(0, Math.floor(Number(okQty) || 0));
  if (!(need > 0)) return false;
  return sides(binMode, inputBins, outputBins).some((s) => sumBinOkQty(s.bins) !== need);
}

export function primaryBinOkSum(binMode, inputBins, outputBins) {
  return binMode === "assign" ? sumBinOkQty(outputBins) : sumBinOkQty(inputBins);
}

function withOk(bins, totalQty) {
  const list = normBins(bins);
  const qty = Math.max(0, Math.floor(Number(totalQty) || 0));
  if (!list.length) return [];
  const edited = list.every((b) => b?.ok_qty != null && b.ok_qty !== "");
  if (edited) {
    const rows = list.map((b) => ({ ...b, ok_qty: Math.max(0, Math.floor(Number(b.ok_qty) || 0)) }));
    if (sumBinOkQty(rows) === qty && rows.every((b) => Number(b.ok_qty) > 0)) return rows;
  }
  return applySplitQtyToBins(list, qty);
}

/** Live tray update payload (no register row). */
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

  const inputs = normBins(inputBins);
  const outputs = normBins(outputBins);
  for (const b of inputs) assertBinFreeForJc(b, pjobcardno, "input");
  for (const b of outputs) assertBinFreeForJc(b, pjobcardno, "output");

  const meta = {
    pjobcardno,
    ...(Number(machine) > 0 ? { machine: Number(machine) } : {}),
    ...(Number(stage) > 0 ? { stage: Number(stage) } : {}),
  };

  if (binMode === "assign") {
    if (!outputs.length) throw new Error("Output bin required.");
    const rows = withOk(outputs, qty);
    assertEntryBinQtys("assign", [], rows, qty);
    return {
      mode: "assign",
      lines: rows.map((b) => ({ end_bin: Number(b.id), qty: Number(b.ok_qty) || 0, code: b.code || null })),
      qty,
      ...meta,
    };
  }

  if (binMode === "transfer") {
    if (!inputs.length || !outputs.length) throw new Error("Input and output bins required.");
    const inRows = withOk(inputs, qty);
    const outRows = withOk(outputs, qty);
    assertEntryBinQtys("transfer", inRows, outRows, qty);

    /** 1→N: one input split across outputs (START-like). N→1: many inputs into one out. N→N: pair by index. */
    let lines;
    if (inRows.length === 1) {
      const ib = inRows[0];
      assertStartBinHasQty(ib, qty);
      lines = outRows.map((ob) => {
        if (Number(ib.id) === Number(ob.id)) throw new Error("Input and Output bin cannot be the same.");
        return {
          start_bin: Number(ib.id),
          end_bin: Number(ob.id),
          qty: Number(ob.ok_qty) || 0,
          start_code: ib.code || null,
          end_code: ob.code || null,
        };
      });
    } else if (outRows.length === 1) {
      const ob = outRows[0];
      lines = inRows.map((ib) => {
        assertStartBinHasQty(ib, Number(ib.ok_qty) || 0);
        if (Number(ib.id) === Number(ob.id)) throw new Error("Input and Output bin cannot be the same.");
        return {
          start_bin: Number(ib.id),
          end_bin: Number(ob.id),
          qty: Number(ib.ok_qty) || 0,
          start_code: ib.code || null,
          end_code: ob.code || null,
        };
      });
    } else if (inRows.length === outRows.length) {
      lines = inRows.map((ib, i) => {
        assertStartBinHasQty(ib, Number(ib.ok_qty) || 0);
        if (Number(ib.id) === Number(outRows[i].id)) throw new Error("Input and Output bin cannot be the same.");
        return {
          start_bin: Number(ib.id),
          end_bin: Number(outRows[i].id),
          qty: Number(ib.ok_qty) || 0,
          start_code: ib.code || null,
          end_code: outRows[i].code || null,
        };
      });
    } else {
      throw new Error("MID: 1 input→many outputs, many inputs→1 output, or equal Input/Output pairs.");
    }

    if (lines.some((L) => !(L.qty > 0))) throw new Error("Each transfer line needs qty > 0.");
    return { mode: "transfer", lines, qty, ...meta };
  }

  if (!inputs.length) throw new Error("Input bin required.");
  const rows = withOk(inputs, qty);
  for (const b of rows) assertStartBinHasQty(b, Number(b.ok_qty) || 0);
  assertEntryBinQtys("relieve", rows, [], qty);
  return {
    mode: "relieve",
    lines: rows.map((b) => ({ start_bin: Number(b.id), qty: Number(b.ok_qty) || 0, code: b.code || null })),
    qty,
    ...meta,
  };
}
