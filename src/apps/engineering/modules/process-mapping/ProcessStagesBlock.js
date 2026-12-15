"use client";

import { useEffect } from "react";
import { ArrowDown, Trash2, Plus } from "lucide-react";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { appConfigService } from "@/apps/settings/lib/services/appConfigService";
import { PROCESS_STAGE } from "@/apps/engineering/modules/process-master/processStages";

export const SELECT_H = "h-8";

/** Default MC → "All" sentinel (saved as flag, not every machine id). */
export const ALL_MC_ID = "all";
export const isAllMcPick = (machines) => asList(machines).some((m) => String(m?.machine_id ?? m).toLowerCase() === ALL_MC_ID);
export const allMcOption = () => ({ machine_id: ALL_MC_ID, machine_label: "All" });

/**
 * Engineering app config (one request):
 * - `rmSelectable` (`prime_item_rm_wire_selectable`): true → RM dropdown; false / null → prime item's RM shown locked.
 * - `repeatMid` (`eng_repeat_mid_process`): true → a MID process can be picked again in another stage.
 */
export async function fetchEngSettings() {
  try {
    const res = await appConfigService.list("engineering");
    const rows = asList(res?.data ?? res);
    const read = (key) => {
      const item = rows.find((r) => String(r?.config_key ?? r?.key ?? "") === key);
      const val = String(item?.config_value ?? item?.value ?? "").trim().toLowerCase();
      return val === "true" ? true : val === "false" ? false : null;
    };
    return { rmSelectable: read("prime_item_rm_wire_selectable"), repeatMid: read("eng_repeat_mid_process") === true };
  } catch {
    return { rmSelectable: null, repeatMid: false };
  }
}

let uid = 0;
export const createNewStage = () => ({ key: `stage-${++uid}`, processIds: [], processes: [] });
export const asList = (val) => (Array.isArray(val) ? val : []);

export const mapOptions = (ids, rows, existing, idKey, labelKey, fallbackLabelFn) => {
  const existingMap = new Map(existing.map((item) => [String(item[idKey]), item]));
  const rowsMap = new Map(asList(rows).map((row) => [String(row?.proccode ?? row?.maccode ?? row?.id), row]));
  return asList(ids).map((id) => {
    const key = String(id);
    return (
      existingMap.get(key) ?? {
        [idKey]: id,
        [labelKey]: fallbackLabelFn(rowsMap.get(key), id),
      }
    );
  });
};

/** RM for UI + save — code = short Item_Code, desc = ItemDesc (Item RM Master shape). */
export function normalizeRmItems(rmItems) {
  return asList(rmItems)
    .map((r) => {
      const dcode = typeof r === "object" ? r.rm_item_dcode ?? r.id ?? r.itemdcode : r;
      if (dcode == null || String(dcode).trim() === "") return null;
      const code = String((typeof r === "object" && (r.rm_item_code || r.item_code)) || "").trim() || `RM ${dcode}`;
      const desc = String((typeof r === "object" && (r.rm_item_desc ?? r.itemdesc ?? r.item_desc)) || "").trim() || null;
      return { id: dcode, rm_item_dcode: dcode, rm_item_code: code, rm_item_desc: desc, item_code: code, itemdesc: desc || code };
    })
    .filter(Boolean);
}

/** Stamp plan RM onto RM-wire processes (`force` replaces / clears). */
export function stampItemRmOnStages(stages, itemRm, { force = false } = {}) {
  const rm = normalizeRmItems(itemRm);
  if (!rm.length && !force) return stages;
  return asList(stages).map((stage) => ({
    ...stage,
    processes: asList(stage.processes).map((p) => ({
      ...p,
      rm_items: p.rm_wire === false ? [] : force || !asList(p.rm_items).length ? rm : p.rm_items,
    })),
  }));
}

/** Keep in sync with backend PROCESS_FLAGS — used when API puts flags on the row (not only under `.flags`). */
const PROCESS_FLAG_KEYS = [ "multi_jc", "default_mc", "rm_wire", "tooling", "fg", "prime", "rework", "inhouse", "jobwork", "bd_map" ];

/**
 * Process Master flags (`{ rm_wire, inhouse, … }`). Prefers `.flags`; else top-level keys present on the row.
 * Spread on the process too, so `p.rm_wire` / `p.inhouse` keep working.
 */
export function processFlags(src) {
  if (!src || typeof src !== "object") return { flags: {} };
  if (src.flags && typeof src.flags === "object") {
    return { flags: src.flags, ...src.flags };
  }
  const flags = {};
  for (const k of PROCESS_FLAG_KEYS) {
    if (src[k] != null) flags[k] = src[k] === true;
  }
  return { flags, ...flags };
}

export function hasEndProcess(stages) {
  return asList(stages).some((st) => asList(st.processes).some((p) => Number(p?.stage) === PROCESS_STAGE.END));
}

/**
 * Map plan JSON → editor stages.
 * `absorbConnectingAsEnd` (FG): legacy `connecting_process_id` with no END in stages → last stage single end process.
 */
export function stagesFromJson(processJson, itemRm = null, { absorbConnectingAsEnd = false } = {}) {
  const stages = asList(processJson?.stages);
  if (!stages.length && !(absorbConnectingAsEnd && Number(processJson?.connecting_process_id) > 0)) {
    return [createNewStage()];
  }
  let mapped = stages.map((st) => {
    const processes = asList(st.processes).map((p) => {
      const flags = processFlags(p);
      const listed = asList(p.machines);
      const allMc = p.all_mc === true || (flags.default_mc === true && flags.inhouse === true && !listed.length);
      return {
        process_id: p.process_id,
        process_name: p.process_name || `Process ${p.process_id}`,
        stage: Number(p.stage) || null,
        ...flags,
        all_mc: allMc,
        machines: allMc
          ? [allMcOption()]
          : listed.map((m) => ({
              machine_id: m.machine_id,
              machine_label: m.machine_label || `Machine ${m.machine_id}`,
            })),
        rm_items: normalizeRmItems(p.rm_items),
      };
    });
    return {
      key: `stage-${++uid}`,
      processIds: processes.map((p) => p.process_id),
      processes,
    };
  });

  if (absorbConnectingAsEnd && !hasEndProcess(mapped)) {
    const cid = Number(processJson?.connecting_process_id);
    if (cid > 0) {
      const endProc = {
        process_id: cid,
        process_name: processJson?.connecting_process_name || `Process ${cid}`,
        stage: PROCESS_STAGE.END,
        ...processFlags({}),
        all_mc: false,
        machines: [],
        rm_items: [],
      };
      if (!mapped.length) mapped = [createNewStage()];
      const last = mapped[mapped.length - 1];
      if (!asList(last.processes).length) {
        mapped[mapped.length - 1] = { ...last, processIds: [cid], processes: [endProc] };
      } else {
        mapped = [...mapped, { key: `stage-${++uid}`, processIds: [cid], processes: [endProc] }];
      }
    }
  }

  return itemRm ? stampItemRmOnStages(mapped, itemRm) : mapped;
}

/** Process Master "Machine" (inhouse) ON → machines required; OFF → skip (FG / Prime only). */
function needsMachines(p) {
  return p?.inhouse !== false;
}

/** Shared chip shell — matches SearchableSelect "Already used" size. */
const PROCESS_FLAG_CHIP =
  "px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wide border";

/** Inhouse / Jobwork badges for process dropdown options (Process Master flags). */
function processFlagBadges(item) {
  const badges = [];
  if (item?.inhouse === true) {
    badges.push({
      label: "IH",
      className: `${PROCESS_FLAG_CHIP} bg-emerald-100 text-emerald-800 border-emerald-300`,
    });
  }
  if (item?.jobwork === true) {
    badges.push({
      label: "JW",
      className: `${PROCESS_FLAG_CHIP} bg-amber-100 text-amber-800 border-amber-300`,
    });
  }
  return badges;
}

/** First problem in the stages (toast text), else null. `allowEmpty` → FG end-only plans OK. */
export function validateStages(stages, { allowEmpty = false, requireEndSingle = false } = {}) {
  const list = asList(stages);
  const filled = list.filter((s) => asList(s.processes).length > 0);
  if (!filled.length) return allowEmpty ? null : "Add at least one stage.";
  if (requireEndSingle && list.length) {
    const endProcs = asList(list[list.length - 1]?.processes);
    if (endProcs.length !== 1) return "End Stage needs exactly one process.";
    if (Number(endProcs[0]?.stage) !== PROCESS_STAGE.END) return "End Stage needs an END process.";
    for (let i = 0; i < list.length - 1; i++) {
      const bad = asList(list[i]?.processes).find((p) => Number(p?.stage) === PROCESS_STAGE.END);
      if (bad) return `${bad.process_name} belongs in End Stage only.`;
    }
  }
  for (let sIdx = 0; sIdx < list.length; sIdx++) {
    const stage = list[sIdx];
    if (!asList(stage?.processes).length) continue;
    const missing = stage.processes.find((p) => needsMachines(p) && !p.all_mc && !isAllMcPick(p.machines) && !asList(p.machines).length);
    if (missing) return `Select at least one machine for ${missing.process_name} (Stage ${sIdx + 1}).`;
  }
  return null;
}

/** Process JSON payload (machines only; RM = column via body.rm_items). */
export function buildProcessPayload(stages, itemDcode) {
  return {
    item_dcode: itemDcode,
    stages: stages.map((stage, sIdx) => ({
      stage_no: sIdx + 1,
      processes: stage.processes.map((p, pIdx) => {
        const allMc = needsMachines(p) && (p.all_mc === true || isAllMcPick(p.machines));
        return {
          process_id: p.process_id,
          process_name: p.process_name,
          process_order: pIdx + 1,
          all_mc: allMc,
          machines: !needsMachines(p) || allMc ? [] : asList(p.machines),
        };
      }),
    })),
  };
}

/**
 * Stage editor. Same process id once only — other stages, trailing, or `reservedIds` (prime → finish).
 * `repeatMid` (setting `eng_repeat_mid_process`): a MID process may also be picked in another stage
 * (never twice in one stage; reserved / connecting stay blocked).
 */
export default function ProcessStagesBlock({
  stages,
  onChange,
  defaultRm = [],
  rmSelectable = null,
  perms,
  rmHelpers,
  readOnly = false,
  accent = "indigo",
  emptyHint = null,
  processSelectMode = "tags",
  processFilters = null,
  connectingId = null,
  onConnectingChange = null,
  /** Last picker only by stage: 4 CONNECTIVITY (prime) · 3 END (fg) */
  trailingStage = PROCESS_STAGE.CONNECTIVITY,
  trailingLabel = "Connecting Stage",
  trailingBadge = "C",
  reservedIds = null,
  repeatMid = false,
}) {
  // Pass functional updaters through — never apply against a stale `stages` prop.
  const setStages = (next) => {
    if (typeof next === "function") onChange((prev) => next(prev));
    else onChange(next);
  };
  const connectingValue = Number(connectingId) > 0 ? Number(connectingId) : null;
  /** Never reusable: prime processes (on finish) + the connecting process. */
  const locked = new Set([...asList(reservedIds).map(String), ...(connectingValue ? [String(connectingValue)] : [])]);
  const taken = new Set([...locked, ...stages.flatMap((s) => asList(s.processIds).map(String))]);
  // Connecting Stage = stage CONNECTIVITY only. End Stage = stage END + FG flag.
  const trailingQuery = {
    approved: true,
    stage: trailingStage,
    ...(trailingStage === PROCESS_STAGE.END && processFilters?.fg === true ? { fg: true } : {}),
  };

  const isFg = processFilters?.fg === true;
  const isEndProc = (p) => Number(p?.stage) === PROCESS_STAGE.END;

  /** FG: new picks on top; Packing / END always last (finish end). */
  const orderFgProcesses = (list, prevList) => {
    const prevIds = new Set(asList(prevList).map((p) => String(p.process_id)));
    const ends = list.filter(isEndProc);
    const rest = list.filter((p) => !isEndProc(p));
    const added = rest.filter((p) => !prevIds.has(String(p.process_id)));
    const kept = rest.filter((p) => prevIds.has(String(p.process_id)));
    return [...added, ...kept, ...ends];
  };

  const procFromRow = (row, id, existing = null) => {
    const name = row?.procname || row?.name || existing?.process_name || `Process ${id}`;
    const stageNo = Number(row?.stage ?? existing?.stage) || null;
    if (existing) return { ...existing, process_name: name, stage: stageNo ?? existing.stage };
    const flags = row ? processFlags(row) : {};
    const defaultMc = flags.default_mc === true;
    return {
      process_id: id,
      process_name: name,
      stage: stageNo,
      ...flags,
      all_mc: defaultMc,
      machines: defaultMc ? [allMcOption()] : [],
      rm_items: flags.rm_wire === false ? [] : normalizeRmItems(defaultRm),
    };
  };

  // Trailing Connecting (prime): exactly 1 free option → auto-select.
  useEffect(() => {
    if (readOnly || !onConnectingChange || connectingValue || isFg) return;
    let ok = true;
    processMasterService
      .getViews({ page: 1, limit: 50, ...perms, filters: trailingQuery })
      .then((res) => {
        const ids = asList(res?.data)
          .map((r) => Number(r?.proccode ?? r?.id))
          .filter((id) => id > 0 && !taken.has(String(id)));
        if (ok && ids.length === 1) onConnectingChange(ids[0]);
      })
      .catch(() => {});
    return () => {
      ok = false;
    };
  }, [connectingValue, readOnly, onConnectingChange, stages, perms, reservedIds, trailingStage, isFg]); // eslint-disable-line react-hooks/exhaustive-deps

  // FG End Stage (last): exactly 1 END process (like Prime Connecting) — default Packing.
  // Wait for reservedIds (prime processes) so we never auto-pick a process already on the prime plan.
  useEffect(() => {
    if (readOnly || !isFg || !stages.length) return;
    const reserved = new Set(asList(reservedIds).map(String));
    const endSt = stages[stages.length - 1];
    const endIds = asList(endSt?.processIds);

    // Already has >1 (legacy) → keep last only (prefer not reserved)
    if (endIds.length > 1) {
      setStages((prev) => {
        if (!prev.length) return prev;
        const end = prev[prev.length - 1];
        const list = asList(end?.processes);
        if (list.length <= 1) return prev;
        const keep = [...list].reverse().find((p) => !reserved.has(String(p.process_id))) || list[list.length - 1];
        const next = [...prev];
        next[next.length - 1] = { ...end, processIds: [keep.process_id], processes: [keep] };
        return next;
      });
      return;
    }

    // Single pick conflicts with prime → clear so Packing / another END can fill
    if (endIds.length === 1 && reserved.has(String(endIds[0]))) {
      setStages((prev) => {
        if (!prev.length) return prev;
        const end = prev[prev.length - 1];
        if (!asList(end?.processIds).some((id) => reserved.has(String(id)))) return prev;
        const next = [...prev];
        next[next.length - 1] = { ...end, processIds: [], processes: [] };
        return next;
      });
      return;
    }

    if (endIds.length) return;
    let ok = true;
    processMasterService
      .getViews({ page: 1, limit: 50, ...perms, filters: { approved: true, fg: true, stage: PROCESS_STAGE.END } })
      .then((res) => {
        if (!ok) return;
        const rows = asList(res?.data);
        const packing =
          rows.find((r) => /^packing$/i.test(String(r.procname || r.name || "").trim())) ||
          (rows.length === 1 ? rows[0] : null);
        if (!packing) return;
        const id = packing.proccode ?? packing.id;
        if (id == null || reserved.has(String(id))) return;
        const proc = procFromRow(packing, id);
        setStages((prev) => {
          if (!prev.length || asList(prev[prev.length - 1]?.processIds).length) return prev;
          // Re-check against latest stages + reserved (request may be stale)
          const reservedNow = new Set(asList(reservedIds).map(String));
          if (reservedNow.has(String(id))) return prev;
          const used = prev.flatMap((s) => asList(s.processIds).map(String));
          if (used.includes(String(id))) return prev;
          const next = [...prev];
          next[next.length - 1] = { ...next[next.length - 1], processIds: [id], processes: [proc] };
          return next;
        });
      })
      .catch(() => {});
    return () => {
      ok = false;
    };
  }, [readOnly, isFg, stages, perms, reservedIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const accentBorder = accent === "emerald" ? "border-emerald-200" : "border-indigo-200";
  const accentHead = accent === "emerald" ? "bg-emerald-50/60 border-emerald-100" : "bg-indigo-50/60 border-indigo-100";
  const accentText = accent === "emerald" ? "text-emerald-700" : "text-indigo-700";
  const accentBadge = accent === "emerald" ? "bg-emerald-600" : "bg-indigo-600";
  const accentDash = accent === "emerald" ? "border-emerald-300 text-emerald-600 hover:bg-emerald-50" : "border-indigo-300 text-indigo-600 hover:bg-indigo-50";

  if (!stages?.length && emptyHint) {
    return <p className="rounded border border-dashed border-slate-200 px-2 py-2 text-[10px] text-slate-500">{emptyHint}</p>;
  }

  /** FG: insert mid stage above last End Stage. */
  const handleAddStage = () =>
    setStages((prev) => {
      if (!isFg || prev.length < 1) return [...prev, createNewStage()];
      const next = [...prev];
      next.splice(next.length - 1, 0, createNewStage());
      return next;
    });

  const handleRemoveStage = (sIdx) => {
    setStages((prev) => {
      if (prev.length <= 1) return prev;
      // FG: never remove last End Stage
      if (isFg && sIdx === prev.length - 1) return prev;
      return prev.filter((_, i) => i !== sIdx);
    });
  };

  const syncProcessesInStage = (sIdx, selectedIds, rows, { single = false } = {}) => {
    const ids = single ? asList(selectedIds).slice(-1) : asList(selectedIds);
    setStages((prev) =>
      prev.map((stage, idx) => {
        if (idx !== sIdx) return stage;
        const currentMap = new Map(stage.processes.map((p) => [String(p.process_id), p]));
        const newRowsMap = new Map(asList(rows).map((r) => [String(r?.proccode ?? r?.id), r]));
        const updatedProcesses = ids.map((id) =>
          procFromRow(newRowsMap.get(String(id)), id, currentMap.get(String(id)))
        );
        const ordered = isFg && !single ? orderFgProcesses(updatedProcesses, stage.processes) : updatedProcesses;
        return {
          ...stage,
          processIds: ordered.map((p) => p.process_id),
          processes: ordered,
        };
      })
    );
  };

  const handleRemoveProcess = (sIdx, pIdx) => {
    setStages((prev) =>
      prev.map((stage, idx) => {
        if (idx !== sIdx) return stage;
        const targetId = String(stage.processes[pIdx]?.process_id);
        return {
          ...stage,
          processIds: stage.processIds.filter((id) => String(id) !== targetId),
          processes: stage.processes.filter((_, i) => i !== pIdx),
        };
      })
    );
  };

  const updateProcessData = (sIdx, pIdx, key, newValues) => {
    setStages((prev) =>
      prev.map((stage, i) => {
        if (i !== sIdx) return stage;
        return {
          ...stage,
          processes: stage.processes.map((proc, j) => (j === pIdx ? { ...proc, [key]: newValues } : proc)),
        };
      })
    );
  };

  // Keep current picks enabled; block if already used elsewhere.
  const blocked = (sIdx, item) => {
    const id = String(item?.proccode ?? item?.id);
    if (sIdx >= 0 && asList(stages[sIdx]?.processIds).some((x) => String(x) === id)) return false;
    if (sIdx < 0 && connectingValue && String(connectingValue) === id) return false;
    // Setting on: a MID process used in another stage stays pickable here.
    if (repeatMid && sIdx >= 0 && Number(item?.stage) === PROCESS_STAGE.MID) return locked.has(id);
    return taken.has(id);
  };

  /** FG: last card = End Stage (END processes only), same idea as Prime Connecting. */
  const endStageIdx = isFg && stages.length ? stages.length - 1 : -1;
  const addStageBtn = !readOnly ? (
    <button
      type="button"
      onClick={handleAddStage}
      className={`flex w-full items-center justify-center gap-1 rounded border border-dashed py-1 text-[10px] font-bold ${accentDash}`}
    >
      <Plus size={12} /> Add Stage
    </button>
  ) : null;

  return (
    <div className={`space-y-2 ${readOnly ? "pointer-events-none opacity-80" : ""}`}>
      {stages.map((stage, sIdx) => {
        const isEndStage = endStageIdx === sIdx;
        // End Stage: any END process, single pick (like Connecting). Mid: START/MID multi.
        const stageFilters = isEndStage
          ? { approved: true, fg: true, stage: PROCESS_STAGE.END }
          : { approved: true, ...(processFilters || {}) };
        const endProcessId = isEndStage ? (asList(stage.processIds)[0] ?? null) : null;
        return (
        <div key={stage.key} className="space-y-2">
          {/* FG: + Add Stage above End Stage */}
          {isEndStage ? addStageBtn : null}
          {sIdx > 0 && (
            <div className="flex justify-center py-0.5 text-slate-300">
              <ArrowDown size={14} />
            </div>
          )}

          <div className={`overflow-visible rounded-md border bg-white ${accentBorder}`}>
            <div className={`flex items-center gap-2 border-b px-2.5 py-1.5 ${accentHead}`}>
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${accentBadge}`}>
                {isEndStage ? "E" : sIdx + 1}
              </span>
              <span className={`min-w-0 flex-1 text-[10px] font-black uppercase tracking-wide ${accentText}`}>
                {isEndStage ? "End Stage" : `Stage ${sIdx + 1}`}
              </span>
              {!readOnly && stages.length > 1 && !isEndStage && (
                <button
                  type="button"
                  onClick={() => handleRemoveStage(sIdx)}
                  className="pointer-events-auto shrink-0 rounded p-0.5 text-slate-400 hover:text-rose-600"
                  title={`Remove Stage ${sIdx + 1}`}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>

            {/* Process pick — End Stage: single END (like Connecting) · mid: multi START/MID */}
            <div className="border-b border-slate-100 px-2.5 py-1.5">
              {isEndStage ? (
                <SearchableSelect
                  heightClass={SELECT_H}
                  disabled={readOnly}
                  preserveApiOrder
                  usePortal
                  value={endProcessId}
                  placeholder="Pick an end process…"
                  onChange={(id, row) =>
                    syncProcessesInStage(sIdx, id != null ? [id] : [], row ? [row] : [], { single: true })
                  }
                  fetchService={(params) =>
                    processMasterService.getViews({
                      ...params,
                      ...perms,
                      filters: stageFilters,
                    })
                  }
                  getByIdService={async (id) => {
                    const res = await processMasterService.getViewById(id, perms);
                    return res?.data ?? null;
                  }}
                  dataKey="proccode"
                  labelKey="procname"
                  subLabelKey="path_label"
                  showDuplicateSubLabel
                  labelOnlyDisplay
                  isOptionDisabled={(item) => blocked(sIdx, item)}
                  getOptionDisabledLabel={() => "Already used"}
                  getOptionBadges={processFlagBadges}
                />
              ) : (
                <SearchableSelect
                  multiple
                  compactMulti
                  heightClass={SELECT_H}
                  disabled={readOnly}
                  preserveApiOrder
                  usePortal
                  value={stage.processIds}
                  placeholder="Add process…"
                  onChange={(ids, rows) => syncProcessesInStage(sIdx, ids, rows)}
                  fetchService={(params) =>
                    processMasterService.getViews({
                      ...params,
                      ...perms,
                      filters: stageFilters,
                    })
                  }
                  getByIdService={async (id) => {
                    const res = await processMasterService.getViewById(id, perms);
                    return res?.data ?? null;
                  }}
                  dataKey="proccode"
                  labelKey="procname"
                  subLabelKey="path_label"
                  showDuplicateSubLabel
                  labelOnlyDisplay
                  isOptionDisabled={(item) => blocked(sIdx, item)}
                  getOptionDisabledLabel={() => "Already used"}
                  getOptionBadges={processFlagBadges}
                />
              )}
            </div>

            {stage.processes.length > 0 && (
              <div className="overflow-x-auto px-2 py-1.5">
                <table className="w-full table-fixed border-collapse text-left">
                  <colgroup>
                    <col className="w-[22%]" />
                    <col className="w-[39%]" />
                    <col className="w-[39%]" />
                  </colgroup>
                  <thead>
                    <tr className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
                      <th className="pb-1 pr-2 font-bold">Process</th>
                      <th className="pb-1 pr-2 font-bold">Machines</th>
                      <th className="pb-1 font-bold">RM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stage.processes.map((proc, pIdx) => (
                      <ProcessRow
                        key={proc.process_id}
                        proc={proc}
                        pIdx={pIdx}
                        rmSelectable={rmSelectable}
                        defaultRm={defaultRm}
                        perms={perms}
                        rmHelpers={rmHelpers}
                        readOnly={readOnly}
                        accentBadge={accentBadge}
                        onRemove={() => handleRemoveProcess(sIdx, pIdx)}
                        onUpdateMachines={(ids, rows) => {
                          const list = asList(ids);
                          const hasAll = list.some((id) => String(id).toLowerCase() === ALL_MC_ID);
                          const prevAll = isAllMcPick(proc.machines);
                          let nextMachines;
                          if (proc.default_mc && hasAll) {
                            nextMachines =
                              !prevAll || list.length === 1
                                ? [allMcOption()]
                                : mapOptions(
                                    list.filter((id) => String(id).toLowerCase() !== ALL_MC_ID),
                                    rows,
                                    proc.machines,
                                    "machine_id",
                                    "machine_label",
                                    (r, id) => r?.label || r?.name || `Machine ${id}`
                                  );
                          } else {
                            nextMachines = mapOptions(
                              list.filter((id) => String(id).toLowerCase() !== ALL_MC_ID),
                              rows,
                              proc.machines,
                              "machine_id",
                              "machine_label",
                              (r, id) => r?.label || r?.name || `Machine ${id}`
                            );
                          }
                          setStages((prev) =>
                            prev.map((stage, i) => {
                              if (i !== sIdx) return stage;
                              return {
                                ...stage,
                                processes: stage.processes.map((pr, j) =>
                                  j === pIdx
                                    ? { ...pr, machines: nextMachines, all_mc: isAllMcPick(nextMachines) }
                                    : pr
                                ),
                              };
                            })
                          );
                        }}
                        onUpdateRm={(ids, rows) => updateProcessData(sIdx, pIdx, "rm_items", normalizeRmItems(asList(rows).length ? rows : ids))}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        );
      })}

      {/* Prime / no FG end card → Add Stage at bottom. */}
      {endStageIdx < 0 ? addStageBtn : null}

      {typeof onConnectingChange === "function" ? (
        <div>
          {(stages.some((s) => asList(s.processes).length > 0) || stages.length > 0) && (
            <div className="flex justify-center py-0.5 text-slate-300">
              <ArrowDown size={14} />
            </div>
          )}
          <div className={`overflow-visible rounded-md border bg-white ${accentBorder}`}>
            <div className={`flex items-center gap-2 border-b px-2.5 py-1.5 ${accentHead}`}>
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${accentBadge}`}>
                {trailingBadge}
              </span>
              <span className={`min-w-0 flex-1 text-[10px] font-black uppercase tracking-wide ${accentText}`}>
                {trailingLabel}<span className="text-rose-500"> *</span>
              </span>
            </div>
            <div className="space-y-1 px-2.5 py-2">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Process</p>
              <SearchableSelect
                heightClass={SELECT_H}
                disabled={readOnly}
                preserveApiOrder
                usePortal
                value={connectingValue}
                placeholder={`Pick a ${String(trailingLabel).toLowerCase()} process…`}
                onChange={(id) => onConnectingChange(id || null)}
                fetchService={(params) =>
                  processMasterService.getViews({
                    ...params,
                    ...perms,
                    filters: trailingQuery,
                  })
                }
                getByIdService={async (id) => {
                  const res = await processMasterService.getViewById(id, perms);
                  return res?.data ?? null;
                }}
                dataKey="proccode"
                labelKey="procname"
                subLabelKey="path_label"
                showDuplicateSubLabel
                labelOnlyDisplay
                isOptionDisabled={(item) => blocked(-1, item)}
                getOptionDisabledLabel={() => "Already used"}
                getOptionBadges={processFlagBadges}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ProcessRow({
  proc,
  pIdx,
  rmSelectable,
  defaultRm,
  perms,
  rmHelpers,
  readOnly,
  accentBadge,
  onRemove,
  onUpdateMachines,
  onUpdateRm,
}) {
  // Controlled from process state only — never fall back to defaultRm in the select,
  // or unselect/clear would snap selection back to plan-level RM.
  const rmValue = asList(proc.rm_items).map((r) => r.rm_item_dcode);
  // App config `prime_item_rm_wire_selectable`: true → RM dropdown; else locked chips from top RM Items (no All RM…).
  const rmOff = proc.rm_wire === false; // Process Master "RM wire" is OFF
  const machineOff = proc.inhouse === false; // Process Master "Machine" is OFF → FG / Prime only
  const hasItemRm = asList(defaultRm).length > 0;
  const canSelectRm = !readOnly && !rmOff && rmSelectable === true;
  const rmDisplay = rmOff ? [] : asList(proc.rm_items).length ? normalizeRmItems(proc.rm_items) : normalizeRmItems(defaultRm);

  const emptyCell = <span className="text-[10px] text-slate-300">—</span>;

  return (
    <tr className="align-top border-t border-slate-100">
      <td className="py-1.5 pr-2 align-top">
        <div className="flex min-h-8 min-w-0 items-center gap-1">
          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${accentBadge}`}>
            {pIdx + 1}
          </span>
          <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-slate-800" title={proc.process_name}>
            {proc.process_name}
          </span>
          {!readOnly && (
            <button type="button" onClick={onRemove} className="shrink-0 rounded p-0.5 text-slate-300 hover:text-rose-600">
              <Trash2 size={11} />
            </button>
          )}
        </div>
      </td>
      <td className="py-1.5 pr-2 align-top">
        <div className="min-w-0 w-full">
          {machineOff ? emptyCell : (
            <SearchableSelect
              multiple
              showTags
              maxVisibleTags={6}
              heightClass="h-auto min-h-8"
              disabled={readOnly}
              preserveApiOrder
              usePortal
              value={proc.machines.map((m) => m.machine_id)}
              placeholder="Machines…"
              onChange={onUpdateMachines}
              fetchService={async (params) => {
                const res = await machineMasterService.getViews({
                  ...params,
                  ...perms,
                  filters: { macproccode: proc.process_id },
                });
                if (!proc.default_mc) return res;
                const page = Number(params?.page ?? 1);
                const q = String(params?.search ?? params?.q ?? "").trim().toLowerCase();
                const allRow = { maccode: ALL_MC_ID, label: "All", name: "All" };
                if (page > 1) return res;
                if (q && q !== ALL_MC_ID && !"all".startsWith(q)) return res;
                const data = asList(res?.data ?? res);
                return {
                  ...(res && typeof res === "object" && !Array.isArray(res) ? res : { data }),
                  data: [allRow, ...data.filter((r) => String(r?.maccode) !== ALL_MC_ID)],
                };
              }}
              getByIdService={async (id) => {
                if (String(id).toLowerCase() === ALL_MC_ID) return { maccode: ALL_MC_ID, label: "All", name: "All" };
                const res = await machineMasterService.getViewById(id, perms);
                const row = res?.data ?? res ?? null;
                if (row) return row;
                const local = asList(proc.machines).find((m) => String(m.machine_id) === String(id));
                return local
                  ? { maccode: id, label: local.machine_label || `Machine ${id}`, name: local.machine_label }
                  : null;
              }}
              dataKey="maccode"
              labelKey="label"
              labelOnlyDisplay
            />
          )}
        </div>
      </td>
      <td className="py-1.5 align-top">
        <div className="min-w-0 w-full text-left">
          {rmOff ? emptyCell : canSelectRm ? (
            <SearchableSelect
              multiple
              showTags
              maxVisibleTags={6}
              heightClass="h-auto min-h-8"
              preserveApiOrder
              usePortal
              value={rmValue}
              placeholder="RM…"
              onChange={onUpdateRm}
              fetchService={(params) => rmHelpers.getRmItemsViews({ ...params, ...perms })}
              getByIdService={(id) => rmHelpers.getRmItemViewById(id, perms)}
              dataKey="id"
              labelKey="item_code"
              subLabelKey="itemdesc"
              showDuplicateSubLabel
            />
          ) : (
            <div className="flex min-h-8 w-full flex-wrap items-center justify-start gap-1 rounded border border-slate-200 bg-white px-1.5 py-1">
              {rmDisplay.length ? (
                rmDisplay.map((r) => (
                  <span key={r.rm_item_dcode} className="max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700" title={r.rm_item_code}>
                    {r.rm_item_desc || r.rm_item_code}
                  </span>
                ))
              ) : (
                <span className="text-[10px] text-slate-400">{hasItemRm ? "No RM" : "Pick RM Items above"}</span>
              )}
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}
