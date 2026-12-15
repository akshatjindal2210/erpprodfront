"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { ArrowDown } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { ENG_MODULES } from "@/apps/engineering/lib/config/modules";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { primeItemMasterService, primeItemMasterHelpers } from "@/apps/engineering/lib/services/primeItemMaster";
import { finishProcessMasterService, finishProcessMasterHelpers } from "@/apps/engineering/lib/services/finishProcessMaster";
import ProcessStagesBlock, { SELECT_H, asList, createNewStage, stagesFromJson, normalizeRmItems, stampItemRmOnStages, fetchEngSettings, processFlags, allMcOption, hasEndProcess } from "@/apps/engineering/modules/process-mapping/ProcessStagesBlock";
import ProcessMappingView from "@/apps/engineering/modules/process-mapping/ProcessMappingView";
import ProcessItemHeader from "@/apps/engineering/modules/process-mapping/ProcessItemHeader";
import { ItemProcessApprovalPanel, ItemProcessDrawerFooter, ItemProcessEditBanner, ItemProcessViewMeta, itemProcessDrawerTitle, persistItemProcessPlan, useItemProcessDrawerMode } from "@/apps/engineering/modules/process-mapping/itemProcessDrawerHelpers";
import { PROCESS_STAGE } from "@/apps/engineering/modules/process-master/processStages";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";

const CFG = {
  prime: {
    module: ENG_MODULES.PRIME_ITEM_MASTER,
    service: primeItemMasterService,
    helpers: primeItemMasterHelpers,
    itemLabel: "Prime Item",
    accent: "indigo",
    processFilters: { prime: true, stages: [PROCESS_STAGE.START, PROCESS_STAGE.MID, PROCESS_STAGE.END] },
    trailingStage: PROCESS_STAGE.CONNECTIVITY,
    trailingLabel: "Connecting Stage",
    trailingBadge: "C",
    planKey: "prime_process",
    saveMsg: "Prime process saved.",
    pickMsg: "Select a prime item.",
    existsToast: "Prime already exists.",
    viewDesc: "Prime item process",
    formDesc: "Prime item → RM → stages → processes → machines",
  },
  fg: {
    module: ENG_MODULES.FINISH_PROCESS_MASTER,
    service: finishProcessMasterService,
    helpers: finishProcessMasterHelpers,
    itemLabel: "Finish Item",
    accent: "emerald",
    processFilters: { fg: true, stages: [PROCESS_STAGE.START, PROCESS_STAGE.MID] },
    trailingStage: PROCESS_STAGE.END,
    trailingLabel: "End Stage",
    trailingBadge: "E",
    planKey: "fg_process",
    primeKey: "prime_process",
    saveMsg: "Finish process saved.",
    pickMsg: "Select a finish item.",
    existsToast: "Finish already exists.",
    primeMissingMsg: "No prime process for this item's prime item. Save and approve it in Prime Process Master first.",
    viewDesc: "Finish item process",
    formDesc: "Finish item → prime (locked) → finish stages",
  },
};

export default function ItemProcessModal({ kind, open, onClose, onSuccess, editData = null, mode = "add", onOpenExisting = null }) {
  const c = CFG[kind] || CFG.prime;
  const isFg = kind === "fg";
  const canAccess = useCanAccess();
  const canApprove = canAccess(c.module, "authorize").allowed;
  const canAdd = canAccess(c.module, "add").allowed;
  const canEdit = canAccess(c.module, "edit").allowed;
  const { isEdit, isView, isApprove, isForm, sopPermissionType, itemLocked } = useItemProcessDrawerMode(mode);
  const isClone = mode === "clone";
  const PERMS = helperPerms(c.module, sopPermissionType);

  const sopAckRef = useRef(null);
  const cloneStagesRef = useRef(null);
  const applyGenRef = useRef(0);
  const [itemDcode, setItemDcode] = useState(null);
  const [primeItemCode, setPrimeItemCode] = useState(null);
  const [primeStages, setPrimeStages] = useState([]);
  const [defaultRm, setDefaultRm] = useState([]);
  const [stages, setStages] = useState([]);
  const [connectingProcessId, setConnectingProcessId] = useState(null);
  const [connectingName, setConnectingName] = useState("");
  const [primeConnectingId, setPrimeConnectingId] = useState(null);
  const [primeConnectingName, setPrimeConnectingName] = useState("");
  const [rmSelectable, setRmSelectable] = useState(null);
  /** Setting `eng_repeat_mid_process`: a MID process may be picked in more than one stage. */
  const [repeatMid, setRepeatMid] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeSubmit, setActiveSubmit] = useState(null);
  const [draftApproved, setDraftApproved] = useState(false);
  /** Add on an RM-only row: keep existing RM locked (do not overwrite). */
  const [rmFromExisting, setRmFromExisting] = useState(false);
  const reservedIds = useMemo(() => {
    if (!isFg) return [];
    const ids = primeStages.flatMap((s) => asList(s.processIds));
    if (primeConnectingId) ids.push(primeConnectingId);
    return ids;
  }, [isFg, primeStages, primeConnectingId]);

  const applyTrailing = (plan) => {
    const cid = Number(plan?.connecting_process_id);
    setConnectingProcessId(cid > 0 ? cid : null);
    setConnectingName(plan?.connecting_process_name || "");
  };

  const hasTrailing = !isFg && c.trailingStage != null;

  const applyPrimeMeta = (row, rm, { stampRm = true } = {}) => {
    setPrimeItemCode(row?.prime_item_code || null);
    const plan = row?.[c.primeKey];
    setPrimeStages(asList(plan?.stages).length ? stagesFromJson(plan, stampRm ? rm : null) : []);
    const pcid = Number(plan?.connecting_process_id);
    setPrimeConnectingId(pcid > 0 ? pcid : null);
    setPrimeConnectingName(plan?.connecting_process_name || "");
  };

  const applyRow = async (row) => {
    const gen = ++applyGenRef.current;
    const still = () => gen === applyGenRef.current;
    const rm = normalizeRmItems(row?.rm_items);
    if (!still()) return;
    setDefaultRm(rm);
    const stampRm = !isView;
    if (isFg) {
      applyPrimeMeta(row, rm, { stampRm });
      if (!still()) return;
      const plan = row?.[c.planKey];
      const hadConnectingOnly =
        Number(plan?.connecting_process_id) > 0 &&
        !hasEndProcess(asList(plan?.stages).map((st) => ({ processes: asList(st.processes) })));
      let nextStages = asList(plan?.stages).length || hadConnectingOnly
        ? stagesFromJson(plan, stampRm ? rm : null, { absorbConnectingAsEnd: true })
        : [createNewStage()];
      const cid = Number(plan?.connecting_process_id);
      if (hadConnectingOnly && cid > 0) {
        try {
          const res = await processMasterService.getViewById(cid, PERMS);
          if (!still()) return;
          const master = res?.data;
          if (master && nextStages.length) {
            const last = nextStages[nextStages.length - 1];
            const flags = processFlags(master);
            const defaultMc = flags.default_mc === true;
            const procs = asList(last.processes).map((p) => {
              if (String(p.process_id) !== String(cid)) return p;
              return {
                ...p,
                process_name: master.procname || p.process_name,
                stage: Number(master.stage) || PROCESS_STAGE.END,
                ...flags,
                all_mc: defaultMc || p.all_mc,
                machines: defaultMc ? [allMcOption()] : p.machines,
              };
            });
            nextStages = [
              ...nextStages.slice(0, -1),
              { ...last, processIds: procs.map((p) => p.process_id), processes: procs },
            ];
          }
        } catch {
          /* keep absorbed row */
        }
      }
      if (!still()) return;
      setStages(nextStages);
      setConnectingProcessId(null);
      setConnectingName("");
    } else {
      if (!still()) return;
      setStages(
        asList(row?.[c.planKey]?.stages).length
          ? stagesFromJson(row[c.planKey], stampRm ? rm : null)
          : isView ? [] : [createNewStage()]
      );
      applyTrailing(row?.[c.planKey]);
      setPrimeConnectingId(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchEngSettings().then((v) => {
      if (!alive) return;
      setRmSelectable(v.rmSelectable);
      setRepeatMid(v.repeatMid);
    });
    return () => { alive = false; };
  }, [open]);

  // Add fills blanks only — existing process → View (never overwrite). Clone still blocks.
  const blockExistingItem = () => {
    toast.error(c.existsToast);
    setItemDcode(null);
    setRmFromExisting(false);
  };

  const planExists = (row) => {
    const plan = row?.[c.planKey];
    if (!plan) return false;
    return asList(plan.stages).length > 0 || Number(plan.connecting_process_id) > 0;
  };

  // Existing RM is never updated (Add / Edit / Approve) — only a blank RM can be filled.
  const rmLocked =
    !isFg &&
    (((isEdit || isApprove) && normalizeRmItems(editData?.rm_items).length > 0) ||
      (rmFromExisting && normalizeRmItems(defaultRm).length > 0));

  useEffect(() => {
    if (!open) {
      applyGenRef.current += 1;
      setItemDcode(null);
      setDefaultRm([]);
      setPrimeItemCode(null);
      setPrimeStages([]);
      setStages([]);
      setConnectingProcessId(null);
      setConnectingName("");
      setPrimeConnectingId(null);
      setPrimeConnectingName("");
      setDraftApproved(false);
      setRmFromExisting(false);
      cloneStagesRef.current = null;
      return;
    }
    if ((isEdit || isView || isApprove) && editData?.item_dcode != null) {
      setItemDcode(editData.item_dcode);
      setRmFromExisting(false);
      void applyRow(editData);
      return;
    }
    if (isClone && editData) {
      setItemDcode(null);
      setRmFromExisting(false);
      void applyRow(editData);
      cloneStagesRef.current = asList(editData?.[c.planKey]?.stages);
      setDraftApproved(false);
    }
  }, [open, isEdit, isView, isApprove, isClone, editData]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !isForm || isEdit || isApprove) return;
    const seeded = isClone ? cloneStagesRef.current : null;

    if (!itemDcode) {
      if (!seeded) {
        setDefaultRm([]);
        setPrimeItemCode(null);
        setPrimeStages([]);
        setStages([]);
        setConnectingProcessId(null);
        setConnectingName("");
        setPrimeConnectingId(null);
        setPrimeConnectingName("");
        setRmFromExisting(false);
      }
      return;
    }

    if (!seeded) {
      setDefaultRm([]);
      setPrimeItemCode(null);
      setPrimeStages([]);
      setStages([createNewStage()]);
      setConnectingProcessId(null);
      setConnectingName("");
      setPrimeConnectingId(null);
      setPrimeConnectingName("");
      setRmFromExisting(false);
    }

    let alive = true;
    (async () => {
      try {
        const res = await c.service.getByItem(itemDcode);
        const row = res?.data;
        if (!alive) return;

        // Process already filled → View only (Add never updates existing Prime/FG).
        if (planExists(row)) {
          if (isClone || typeof onOpenExisting !== "function") {
            blockExistingItem();
            return;
          }
          toast.info(c.existsToast);
          onOpenExisting(row);
          return;
        }

        const hasRm = !isFg && normalizeRmItems(row?.rm_items).length > 0;

        if (seeded) {
          const rm = normalizeRmItems(row?.rm_items);
          setDefaultRm(rm);
          setRmFromExisting(hasRm);
          if (isFg) {
            applyPrimeMeta(row, rm);
            const src = editData?.[c.planKey] || {};
            const mapped = stagesFromJson(
              {
                stages: seeded,
                connecting_process_id: src.connecting_process_id,
                connecting_process_name: src.connecting_process_name,
              },
              null,
              { absorbConnectingAsEnd: true }
            );
            setStages(stampItemRmOnStages(mapped, rm, { force: true }));
            setConnectingProcessId(null);
            setConnectingName("");
          } else {
            const mapped = seeded.length ? stagesFromJson({ stages: seeded }) : [createNewStage()];
            setStages(stampItemRmOnStages(mapped, rm, { force: true }));
            applyTrailing(editData?.[c.planKey]);
          }
          return;
        }

        if (!row) return;
        const rm = normalizeRmItems(row.rm_items);
        setDefaultRm(rm);
        // RM already filled → lock it; Add may only fill the blank process next.
        setRmFromExisting(hasRm);
        if (isFg) {
          await applyRow(row);
          if (!alive) return;
        } else {
          setStages((prev) => stampItemRmOnStages(prev, rm));
        }
      } catch (err) {
        if (alive && isFg) toast.error(err?.message || "Could not load the prime process of this item.");
      }
    })();
    return () => { alive = false; };
  }, [itemDcode, open, isForm, isEdit, isApprove, isClone, c, isFg, onOpenExisting]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async (statusOverride = null, actionKey = "save") => {
    if (!itemDcode) return toast.info(c.pickMsg);
    if (isFg && !primeStages.length) return toast.info(c.primeMissingMsg);
    // Add always creates blanks only. Edit permission does not turn Add into Edit.
    const isAddLike = isClone || mode === "add";
    if (isAddLike) {
      if (!canAdd) return toast.error("You do not have add permission.");
    } else if (isEdit || isApprove) {
      if (!canEdit && !canApprove) return toast.error("You do not have edit or authorize permission.");
    }
    if (statusOverride === true && !canApprove) return toast.error("You do not have authorize permission.");
    if (!sopAckRef.current?.assertAcknowledged()) return;
    setActiveSubmit(actionKey);
    setLoading(true);
    try {
      let rmForSave = defaultRm;
      if (isAddLike) {
        const latest = (await c.service.getByItem(itemDcode))?.data;
        if (planExists(latest)) {
          if (!isClone && typeof onOpenExisting === "function") {
            toast.info(c.existsToast);
            onOpenExisting(latest);
          } else {
            toast.error(c.existsToast);
            setItemDcode(null);
          }
          return;
        }
        // Existing RM stays as-is (disabled) — Add never changes it.
        const latestRm = normalizeRmItems(latest?.rm_items);
        if (rmFromExisting && latestRm.length > 0) {
          rmForSave = latestRm;
          setDefaultRm(latestRm);
        }
      }
      const res = await persistItemProcessPlan({
        service: c.service,
        editData: isAddLike ? null : editData,
        isEdit: isAddLike ? false : isEdit,
        isApprove: isAddLike ? false : isApprove,
        itemDcode,
        stages,
        defaultRm: rmForSave,
        requireRm: !isFg,
        requireEndSingle: isFg,
        ...(hasTrailing ? { connectingProcessId, trailingRequiredLabel: c.trailingLabel } : {}),
        statusOverride,
        draftApproved: canApprove ? draftApproved : false,
        wasAuthorized: isAddLike ? false : editData?.is_approved === true,
        canApprove,
        canEdit,
      });
      toast.success(res?.message || c.saveMsg);
      onSuccess?.();
      onClose?.();
    } catch (err) {
      if (err?.isValidation) toast.info(err.message);
      else toast.error(err?.message || "Save failed");
    } finally {
      setLoading(false);
      setActiveSubmit(null);
    }
  };

  const primeTitle = useMemo(
    () => (isFg ? `Prime process${primeItemCode ? ` · ${primeItemCode}` : ""}` : "Prime process"),
    [isFg, primeItemCode]
  );

  const footer = (
    <ItemProcessDrawerFooter
      isView={isView}
      isApprove={isApprove}
      isEdit={isEdit}
      canApprove={canApprove}
      loading={loading}
      activeSubmit={activeSubmit}
      onClose={onClose}
      onSave={handleSave}
    />
  );

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={() => handleSave(isApprove ? true : null, isApprove ? "approve" : "save")}
      title={itemProcessDrawerTitle(kind, mode)}
      description={isView ? c.viewDesc : c.formDesc}
      footer={footer}
      maxWidth="max-w-7xl"
    >
      <div className={`pb-3 ${isFg ? "space-y-3" : "space-y-2"}`}>
        {isView ? (
          <>
            <ItemProcessViewMeta row={editData} />
            <ProcessItemHeader label={c.itemLabel} itemCode={editData?.item_code} itemDesc={editData?.item_desc} accent={c.accent} />
            {isFg ? (
              <>
                <ProcessMappingView
                  key={`prime-view-${editData?.id || itemDcode || "x"}`}
                  title={primeTitle}
                  stages={primeStages}
                  accent="indigo"
                  emptyHint="No prime process mapped yet."
                  connectingName={primeConnectingName}
                  collapsible
                  defaultCollapsed
                />
                <div className="flex justify-center py-1 text-slate-400"><ArrowDown size={16} strokeWidth={2.25} /></div>
                <ProcessMappingView
                  title="Finish process"
                  stages={stages}
                  accent="emerald"
                  emptyHint="No finish process saved."
                  connectingName={
                    connectingName && !hasEndProcess(stages) ? connectingName : undefined
                  }
                  connectingLabel={c.trailingLabel}
                  connectingBadge={c.trailingBadge}
                />
              </>
            ) : (
              <ProcessMappingView
                title="Prime process"
                stages={stages}
                accent="indigo"
                emptyHint="No prime process saved."
                connectingName={connectingName}
                connectingLabel={c.trailingLabel}
                connectingBadge={c.trailingBadge}
              />
            )}
          </>
        ) : (
          <>
            <ItemProcessEditBanner show={isEdit && editData?.is_approved === true} />
            <SearchableSelect
              label={c.itemLabel}
              required
              value={itemDcode}
              onChange={(id) => setItemDcode(id || null)}
              disabled={itemLocked || loading}
              heightClass={SELECT_H}
              fetchService={(params) => c.helpers.getProductionItemsViews({ ...params, ...PERMS })}
              getByIdService={(id) => c.helpers.getProductionItemViewById(id, PERMS)}
              dataKey="id"
              labelKey="item_code"
              subLabelKey="itemdesc"
              showDuplicateSubLabel
              preserveApiOrder
              usePortal={false}
            />
            {isClone && !itemDcode ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                <p className="text-[11px] font-medium text-amber-800">
                  Clone preview (read-only). Select a {c.itemLabel.toLowerCase()} below to apply — then you can edit RM / stages / machines.
                </p>
              </div>
            ) : null}
            {!isFg && (itemDcode || (isClone && stages.length > 0)) ? (
              <SearchableSelect
                multiple
                showTags
                maxVisibleTags={4}
                label="RM Items (Raw Material)"
                required={!!itemDcode}
                value={defaultRm.map((r) => r.rm_item_dcode)}
                onChange={(ids, rows) => {
                  const next = normalizeRmItems(asList(rows).length ? rows : ids);
                  setDefaultRm(next);
                  setStages((prev) => stampItemRmOnStages(prev, next, { force: true }));
                }}
                disabled={loading || !itemDcode || rmLocked}
                heightClass={SELECT_H}
                fetchService={(params) => c.helpers.getRmItemsViews({ ...params, ...PERMS })}
                getByIdService={(id) => c.helpers.getRmItemViewById(id, PERMS)}
                dataKey="id"
                labelKey="item_code"
                subLabelKey="itemdesc"
                showDuplicateSubLabel
                preserveApiOrder
                usePortal={false}
                helperText={
                  !itemDcode
                    ? "Pick a prime item first."
                    : rmLocked
                      ? "RM already locked."
                      : "Select one or more raw materials for this prime item."
                }
              />
            ) : null}
            {(itemDcode || (isClone && (stages.length > 0 || connectingProcessId))) && (
              <>
                {isFg && (itemDcode ? primeStages.length > 0 : isClone) ? (
                  <>
                    <ProcessMappingView
                      key={`prime-form-${itemDcode || "clone"}`}
                      title={itemDcode ? `${primeTitle} (locked)` : "Prime process (source — locked)"}
                      stages={primeStages}
                      accent="indigo"
                      emptyHint={itemDcode ? "No prime process mapped yet." : "Pick a finish item to load its prime process."}
                      connectingName={primeConnectingName}
                      collapsible
                      defaultCollapsed
                    />
                    <div className="flex justify-center py-1 text-slate-400"><ArrowDown size={16} strokeWidth={2.25} /></div>
                  </>
                ) : null}
                <div className="space-y-1">
                  <p className={`text-[10px] font-black uppercase tracking-wide ${isFg ? "text-emerald-700" : "text-indigo-700"}`}>
                    {isFg ? "Finish process" : "Prime process"}
                    {isClone && !itemDcode ? " · clone preview" : ""}
                  </p>
                  <ProcessStagesBlock
                    stages={stages}
                    onChange={setStages}
                    defaultRm={defaultRm}
                    rmSelectable={rmSelectable}
                    perms={PERMS}
                    rmHelpers={c.helpers}
                    accent={c.accent}
                    processSelectMode="tags"
                    processFilters={c.processFilters}
                    reservedIds={reservedIds}
                    repeatMid={repeatMid}
                    readOnly={!itemDcode}
                    {...(hasTrailing
                      ? {
                          connectingId: connectingProcessId,
                          onConnectingChange: setConnectingProcessId,
                          trailingStage: c.trailingStage,
                          trailingLabel: c.trailingLabel,
                          trailingBadge: c.trailingBadge,
                        }
                      : {})}
                  />
                </div>
              </>
            )}
            <ItemProcessApprovalPanel
              showApproval={canApprove && (mode === "add" || isClone)}
              isApprove={isApprove}
              isEdit={isEdit}
              canApprove={canApprove}
              approved={draftApproved}
              onApprovedChange={setDraftApproved}
            />
            <ModuleSopAcknowledgment ref={sopAckRef} key={`${open}-${sopPermissionType}`} moduleSlug={c.module} permissionType={sopPermissionType} isOpen={open} />
          </>
        )}
      </div>
    </Drawer>
  );
}
