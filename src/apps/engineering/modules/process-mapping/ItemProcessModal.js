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
import ProcessStagesBlock, {
  SELECT_H,
  asList,
  createNewStage,
  stagesFromJson,
  normalizeRmItems,
  stampItemRmOnStages,
  fetchRmSelectable,
} from "@/apps/engineering/modules/process-mapping/ProcessStagesBlock";
import ProcessMappingView from "@/apps/engineering/modules/process-mapping/ProcessMappingView";
import ProcessItemHeader from "@/apps/engineering/modules/process-mapping/ProcessItemHeader";
import {
  ItemProcessApprovalPanel,
  ItemProcessDrawerFooter,
  ItemProcessEditBanner,
  ItemProcessViewMeta,
  itemProcessDrawerTitle,
  persistItemProcessPlan,
  useItemProcessDrawerMode,
} from "@/apps/engineering/modules/process-mapping/itemProcessDrawerHelpers";
import { PROCESS_STAGE } from "@/apps/engineering/modules/process-master/processStages";

/**
 * Prime → stages + last Connecting (CONNECTIVITY).
 * FG → stages (START/MID/END). If stages already have END (e.g. Packing in Stage 1) → no End block.
 * Else after a process is picked → End Stage (END) required, same pattern as Connecting.
 */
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
    existsToast: "This item already has a prime process — saving will update it.",
    existsNoEditToast: "This item already has a prime process. You need edit permission to change it.",
    viewDesc: "Prime item process",
    formDesc: "Prime item → RM → stages → processes → machines",
  },
  fg: {
    module: ENG_MODULES.FINISH_PROCESS_MASTER,
    service: finishProcessMasterService,
    helpers: finishProcessMasterHelpers,
    itemLabel: "Finish Item",
    accent: "emerald",
    processFilters: { fg: true, stages: [PROCESS_STAGE.START, PROCESS_STAGE.MID, PROCESS_STAGE.END] },
    trailingStage: PROCESS_STAGE.END,
    trailingLabel: "End Stage",
    trailingBadge: "E",
    planKey: "fg_process",
    primeKey: "prime_process",
    saveMsg: "Finish process saved.",
    pickMsg: "Select a finish item.",
    existsToast: "This item already has a finish process — saving will update it.",
    existsNoEditToast: "This item already has a finish process. You need edit permission to change it.",
    primeMissingMsg: "No prime process for this item's prime item. Save and approve it in Prime Process Master first.",
    viewDesc: "Finish item process",
    formDesc: "Finish item → prime (locked) → finish stages",
  },
};

/** Prime / Finish process drawer — IMS approval + save (eng_item_process). */
export default function ItemProcessModal({ kind, open, onClose, onSuccess, editData = null, mode = "add" }) {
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
  const [loading, setLoading] = useState(false);
  const [activeSubmit, setActiveSubmit] = useState(null);
  const [draftApproved, setDraftApproved] = useState(false);
  /** Add/clone: plan id if the picked item already has a row (update needs edit). */
  const [existingPlanId, setExistingPlanId] = useState(null);
  const [existingApproved, setExistingApproved] = useState(false);

  // Finish: prime (+ connecting) reserved — cannot pick again.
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

  const stagesHaveEnd = useMemo(
    () => asList(stages).some((s) => asList(s.processes).some((p) => Number(p?.stage) === PROCESS_STAGE.END)),
    [stages]
  );
  const stagesHaveProcess = useMemo(
    () => asList(stages).some((s) => asList(s.processes).length > 0),
    [stages]
  );
  // Prime: always Connecting. FG: End Stage only when stages have a process but no END yet.
  const hasTrailing = isFg ? stagesHaveProcess && !stagesHaveEnd : c.trailingStage != null;

  // FG: Stage 1 itself is END → drop End Stage pick.
  useEffect(() => {
    if (!isFg || !stagesHaveEnd) return;
    setConnectingProcessId(null);
    setConnectingName("");
  }, [isFg, stagesHaveEnd]);

  /** View = DB stages as returned (process/machine names from Eng masters). Edit/add may stamp Item RM defaults. */
  const applyPrimeMeta = (row, rm, { stampRm = true } = {}) => {
    setPrimeItemCode(row?.prime_item_code || null);
    const plan = row?.[c.primeKey];
    setPrimeStages(asList(plan?.stages).length ? stagesFromJson(plan, stampRm ? rm : null) : []);
    const pcid = Number(plan?.connecting_process_id);
    setPrimeConnectingId(pcid > 0 ? pcid : null);
    setPrimeConnectingName(plan?.connecting_process_name || "");
  };

  const applyRow = (row) => {
    const rm = normalizeRmItems(row?.rm_items);
    setDefaultRm(rm);
    /** View must not fill empty process RM from Item RM defaults — show DB as saved. */
    const stampRm = !isView;
    if (isFg) {
      applyPrimeMeta(row, rm, { stampRm });
      setStages(
        asList(row?.[c.planKey]?.stages).length
          ? stagesFromJson(row[c.planKey], stampRm ? rm : null)
          : [createNewStage()]
      );
      applyTrailing(row?.[c.planKey]);
    } else {
      setStages(
        asList(row?.[c.planKey]?.stages).length
          ? stagesFromJson(row[c.planKey], stampRm ? rm : null)
          : []
      );
      applyTrailing(row?.[c.planKey]);
      setPrimeConnectingId(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchRmSelectable().then((v) => alive && setRmSelectable(v));
    return () => { alive = false; };
  }, [open]);

  const notifyExistingPlan = (planId) => {
    if (!(Number(planId) > 0)) return;
    if (canEdit || canApprove) toast.info(c.existsToast);
    else toast.error(c.existsNoEditToast);
  };

  useEffect(() => {
    if (!open) {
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
      setExistingPlanId(null);
      setExistingApproved(false);
      cloneStagesRef.current = null;
      return;
    }
    if ((isEdit || isView || isApprove) && editData?.item_dcode != null) {
      setItemDcode(editData.item_dcode);
      setExistingPlanId(editData.id || null);
      setExistingApproved(editData.is_approved === true);
      applyRow(editData);
      return;
    }
    if (isClone && editData) {
      setItemDcode(null);
      setExistingPlanId(null);
      setExistingApproved(false);
      applyRow(editData);
      cloneStagesRef.current = asList(editData?.[c.planKey]?.stages);
      setDraftApproved(false);
    }
  }, [open, isEdit, isView, isApprove, isClone, editData]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !isForm || isEdit || isApprove) return;
    const seeded = isClone ? cloneStagesRef.current : null;

    if (!itemDcode) {
      setExistingPlanId(null);
      setExistingApproved(false);
      if (!seeded) {
        setDefaultRm([]);
        setPrimeItemCode(null);
        setPrimeStages([]);
        setStages([]);
        setConnectingProcessId(null);
        setConnectingName("");
        setPrimeConnectingId(null);
        setPrimeConnectingName("");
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
      setExistingPlanId(null);
      setExistingApproved(false);
    }

    let alive = true;
    (async () => {
      try {
        const res = await c.service.getByItem(itemDcode);
        const row = res?.data;
        if (!alive) return;
        const planId = Number(row?.id) > 0 ? Number(row.id) : null;
        setExistingPlanId(planId);
        setExistingApproved(planId ? row?.is_approved === true : false);

        if (seeded) {
          // Clone: keep stages/machines; RM wire from the *target* item (force replace source RM).
          const rm = normalizeRmItems(row?.rm_items);
          setDefaultRm(rm);
          if (isFg) applyPrimeMeta(row, rm);
          const mapped = seeded.length ? stagesFromJson({ stages: seeded }) : [createNewStage()];
          setStages(stampItemRmOnStages(mapped, rm, { force: true }));
          applyTrailing(editData?.[c.planKey]);
          notifyExistingPlan(planId);
          return;
        }

        if (!row) return;
        const rm = normalizeRmItems(row.rm_items);
        setDefaultRm(rm);
        if (isFg) applyRow(row);
        else if (asList(row[c.planKey]?.stages).length) {
          setStages(stagesFromJson(row[c.planKey], rm));
          applyTrailing(row[c.planKey]);
        } else {
          setStages((prev) => stampItemRmOnStages(prev, rm));
        }
        if (planId && (isFg || asList(row[c.planKey]?.stages).length)) notifyExistingPlan(planId);
      } catch (err) {
        if (alive && isFg) toast.error(err?.message || "Could not load the prime process of this item.");
      }
    })();
    return () => { alive = false; };
  }, [itemDcode, open, isForm, isEdit, isApprove, isClone, c, isFg]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async (statusOverride = null, actionKey = "save") => {
    if (!itemDcode) return toast.info(c.pickMsg);
    if (isFg && !primeStages.length) return toast.info(c.primeMissingMsg);
    const isAddLike = isClone || mode === "add";
    // Permission: add → create · existing item → edit · edit/authorize → update · authorize → approve
    if (isAddLike) {
      if (!canAdd) return toast.error("You do not have add permission.");
      if (existingPlanId && !canEdit && !canApprove) return toast.error(c.existsNoEditToast);
    } else if (isEdit || isApprove) {
      if (!canEdit && !canApprove) return toast.error("You do not have edit or authorize permission.");
    }
    if (statusOverride === true && !canApprove) return toast.error("You do not have authorize permission.");
    if (!sopAckRef.current?.assertAcknowledged()) return;
    setActiveSubmit(actionKey);
    setLoading(true);
    try {
      const res = await persistItemProcessPlan({
        service: c.service,
        editData: isClone ? null : editData,
        isEdit: isClone ? false : isEdit,
        isApprove: isClone ? false : isApprove,
        itemDcode,
        stages,
        defaultRm,
        requireRm: !isFg,
        ...(hasTrailing ? { connectingProcessId, trailingRequiredLabel: c.trailingLabel } : {}),
        existingPlanId: isAddLike && existingPlanId && (canEdit || canApprove) ? existingPlanId : null,
        statusOverride,
        draftApproved: canApprove ? draftApproved : false,
        wasAuthorized: isAddLike ? existingApproved : editData?.is_approved === true,
        canApprove,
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
                <ProcessMappingView title={primeTitle} stages={primeStages} accent="indigo" emptyHint="No prime process mapped yet." connectingName={primeConnectingName} />
                <div className="flex justify-center py-1 text-slate-400"><ArrowDown size={16} strokeWidth={2.25} /></div>
                <ProcessMappingView
                  title="Finish process"
                  stages={stages}
                  accent="emerald"
                  emptyHint="No finish process saved."
                  connectingName={connectingName || undefined}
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
            {!isFg && itemDcode ? (
              <SearchableSelect
                multiple
                showTags
                maxVisibleTags={4}
                label="RM Items (Raw Material)"
                required
                value={defaultRm.map((r) => r.rm_item_dcode)}
                onChange={(ids, rows) => {
                  const next = normalizeRmItems(asList(rows).length ? rows : ids);
                  setDefaultRm(next);
                  setStages((prev) => stampItemRmOnStages(prev, next, { force: true }));
                }}
                disabled={loading}
                heightClass={SELECT_H}
                fetchService={(params) => c.helpers.getRmItemsViews({ ...params, ...PERMS })}
                getByIdService={(id) => c.helpers.getRmItemViewById(id, PERMS)}
                dataKey="id"
                labelKey="item_code"
                subLabelKey="itemdesc"
                showDuplicateSubLabel
                preserveApiOrder
                usePortal={false}
                helperText="Select one or more raw materials for this prime item."
              />
            ) : null}
            {itemDcode && (
              <>
                {isFg ? (
                  <>
                    <ProcessMappingView title={`${primeTitle} (locked)`} stages={primeStages} accent="indigo" emptyHint="No prime process mapped yet." connectingName={primeConnectingName} />
                    <div className="flex justify-center py-1 text-slate-400"><ArrowDown size={16} strokeWidth={2.25} /></div>
                  </>
                ) : null}
                <div className="space-y-1">
                  <p className={`text-[10px] font-black uppercase tracking-wide ${isFg ? "text-emerald-700" : "text-indigo-700"}`}>
                    {isFg ? "Finish process" : "Prime process"}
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
