"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRightLeft, Inbox, Layers, Loader2, MapPin, Package } from "lucide-react";
import { toast } from "react-toastify";
import { binManageService } from "@/apps/production/lib/services/binManage";
import { productionLocationService } from "@/apps/production/lib/services/location";
import { parseBinScanForApi } from "@/apps/production/lib/helpers/binHelper";
import { rootCardMeta } from "@/apps/production/lib/helpers/binManageHelper";
import { extractLocationNo } from "@/apps/ims/lib/helpers/qrScan";
import { helperPerms } from "@/apps/ims/lib/helpers/helperPerms";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { PROCESS_STAGE, stageMeta } from "@/apps/engineering/modules/process-master/processStages";
import { resolveMachineFromScan } from "@/apps/production/modules/production-entry/phoneEntryHelpers";
import { isRootCardScan } from "@/apps/production/modules/production-entry/entryBinLedger";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
import { playScanSuccessBeep, prepareQrScanSession } from "@/platform/utils/global/scanFeedback";
import { SCAN_SNACK_MSG } from "@/platform/utils/global";
import BinManageImsScanLayout from "@/apps/production/modules/bin-manage/BinManageImsScanLayout";
import BinManageAssignForm from "@/apps/production/modules/bin-manage/BinManageAssignForm";
import BinManageDetailPanel from "@/apps/production/modules/bin-manage/BinManageDetailPanel";
import FormTextarea from "@/ui/common/forms/FormTextarea";

const MOD = "production_bin_manage";
const SCANNER_ID = "bin-manage-action-scanner";

// Accept printed Root Card QR codes as well as existing bin scans.
function parseHandlingScan(rawInput) {
  const text = String(rawInput ?? "").trim();
  return isRootCardScan(text) ? { normalizedRaw: text, lookupKey: text, valid: true } : parseBinScanForApi(rawInput);
}

/**
 * Process Master stage → bin_role (columns):
 * START → end_bin · END → start_bin · MID → start+end
 */
function binRoleFromStage(stage) {
  const s = Number(stage);
  if (s === PROCESS_STAGE.START) return "start";
  if (s === PROCESS_STAGE.END) return "end";
  if (s === PROCESS_STAGE.MID) return "mid";
  return "start";
}

export default function BinManageActionModal({
  action,
  open,
  onClose,
  onSuccess,
  embedded = false,
  onBind,
  editData = null,
  readOnly = false,
  /** Set by StartModal after Partial/Full card click (transfer only). */
  initialTransferMode = null,
}) {
  const isEdit = Boolean(editData?.id) && !readOnly;
  const isView = Boolean(editData?.id) && readOnly;
  const isAssign = action === "assign";
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [viewDetail, setViewDetail] = useState(null);

  // Shared / non-assign bins
  const [binLive, setBinLive] = useState(null);
  const [fromLive, setFromLive] = useState(null);
  const [scanWhich, setScanWhich] = useState("to");

  // Assign: Machine → running JC → process → bins (START/END = 1, MID = From→To)
  const [binSetType, setBinSetType] = useState(null); // start | mid | end
  const [firstBin, setFirstBin] = useState(null); // edit hydrate / legacy
  const [machine, setMachine] = useState(null);
  const [machineLabel, setMachineLabel] = useState("");
  const [machineJcList, setMachineJcList] = useState([]);
  const [jobCardNo, setJobCardNo] = useState(null);
  const [procStage, setProcStage] = useState(null);

  const [qty, setQty] = useState("");
  const [transferMode, setTransferMode] = useState(
    initialTransferMode === "full" || initialTransferMode === "partial" ? initialTransferMode : null
  );
  /** Production Location Master row (Location action — type/scan). */
  const [locationLive, setLocationLive] = useState(null);
  /** Multi-line batch (one Submit → one register row). */
  const [lines, setLines] = useState([]);
  const [remark, setRemark] = useState("");
  const [hydrating, setHydrating] = useState(false);

  const inputRef = useRef(null);
  const busyRef = useRef(false);
  const savingRef = useRef(false);
  const scanRef = useRef(async () => {});

  const PERMS = useMemo(() => helperPerms(MOD, isEdit ? "edit" : "add"), [isEdit]);
  const helper = PERMS;
  const { laserScan, keyboardType, showPhoneQr } = useDeviceScanSettings();
  const showLaser = laserScan || isLaserScanEnabled();
  const editId = editData?.id != null ? Number(editData.id) : null;

  const clear = useCallback(() => {
    setBinLive(null);
    setFromLive(null);
    setScanWhich(action === "transfer" ? "from" : "to");
    setFirstBin(null);
    setMachine(null);
    setMachineLabel("");
    setMachineJcList([]);
    setJobCardNo(null);
    setProcStage(null);
    setBinSetType(null);
    setQty("");
    setTransferMode(
      initialTransferMode === "full" || initialTransferMode === "partial" ? initialTransferMode : null
    );
    setLocationLive(null);
    setLines([]);
    setRemark("");
    setCameraOn(false);
    setHydrating(false);
    busyRef.current = false;
    savingRef.current = false;
  }, [action, initialTransferMode]);

  // View / Edit: load full register row for shared DetailPanel
  useEffect(() => {
    if (!open || !(editId > 0) || (!isView && !isEdit)) {
      setViewDetail(null);
      return;
    }
    let alive = true;
    if (isView) setHydrating(true);
    (async () => {
      try {
        const res = await binManageService.getById(editId);
        if (!alive) return;
        setViewDetail(res?.data || editData);
      } catch {
        if (alive) setViewDetail(editData);
      } finally {
        if (alive && isView) setHydrating(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, isView, isEdit, editId, editData]);

  // Reset on open. Edit = remark only → just load remark (no bin/machine/location hydrate).
  useEffect(() => {
    if (!open || readOnly) return;
    clear();
    if (editId > 0 && editData) setRemark(editData.remark || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset once per open/edit id
  }, [open, readOnly, clear, editId]);

  useEffect(() => {
    if (!open) setCameraOn(false);
  }, [open]);

  const resolveStageForJc = useCallback(
    async (jc, maccode) => {
      const planRes = await binManageService.getJcPlan(jc);
      const plan = Array.isArray(planRes?.data) ? planRes.data : [];
      const mac = Number(maccode);
      const onMac = plan.filter((r) => Number(r.maccode) === mac);
      const line =
        onMac.find((r) => String(r.status || "").toLowerCase() === "running") || onMac[0] || null;
      let runProc = Number(line?.proccode) || 0;
      if (!(runProc > 0) && mac > 0) {
        try {
          const m = (await machineMasterService.getViewById(mac, helper))?.data || {};
          runProc = Number(m.macproccode) || 0;
        } catch {
          /* keep */
        }
      }
      let stage = 2;
      if (runProc > 0) {
        try {
          const p = (await processMasterService.getViewById(runProc, helper))?.data || {};
          stage = Number(p.stage) || 2;
        } catch {
          stage = 2;
        }
      }
      setProcStage(stage);
      return { stage };
    },
    [helper]
  );

  /** @param macOverride — pass when calling right after setMachine (state not updated yet). */
  const onPickJc = useCallback(
    async (jc, macOverride = null) => {
      const no = String(jc || "").trim();
      const mac = Number(macOverride) > 0 ? Number(macOverride) : machine;
      if (!no || !(mac > 0)) {
        setJobCardNo(null);
        setProcStage(null);
        setBinSetType(null);
        setBinLive(null);
        setLines([]);
        return false;
      }
      setBinLive(null);
      setLines([]);
      try {
        const { stage } = await resolveStageForJc(no, mac);
        const role = binRoleFromStage(stage);
        setJobCardNo(no);
        setBinSetType(role);
        if (role === "mid") {
          setLines([]);
          toast.info("Process · MID — scan end bin");
        } else if (firstBin?.id) {
          setLines([{ end_bin: Number(firstBin.id), code: firstBin.code, bin_role: role }]);
          toast.info(`Process · ${stageMeta(stage).label}`);
        } else {
          toast.info(`Process · ${stageMeta(stage).label}`);
        }
        return true;
      } catch (err) {
        setJobCardNo(null);
        setProcStage(null);
        setBinSetType(null);
        setLines([]);
        toast.error(err?.message || "Could not load JC plan.");
        return false;
      }
    },
    [machine, firstBin, resolveStageForJc]
  );

  const processAssignScan = useCallback(
    async (rawInput) => {
      if (!open || !rawInput || busyRef.current || saving || hydrating) return;
      busyRef.current = true;
      setScanning(true);
      try {
        // 1) Bin first (always)
        if (!firstBin?.id) {
          const { normalizedRaw, lookupKey, valid } = parseHandlingScan(rawInput);
          if (!valid) throw new Error("Invalid scan. Scan a Root Card or bin.");
          const res = await binManageService.scan(lookupKey || normalizedRaw);
          if (res?.success === false) throw new Error(res?.message || "Scan failed.");
          const bin = res?.data;
          if (!bin?.id) throw new Error("Root Card or bin not found.");
          const holdJc = String(bin.pjobcardno || "").trim();
          if (holdJc || bin.occupied) {
            throw new Error(`Bin ${bin.code} already assigned to JC ${holdJc || "—"}. Relieve or transfer first.`);
          }
          setFirstBin(bin);
          setBinLive(null);
          setLines([]);
          toast.success(`Bin ${bin.code}`);
          void playScanSuccessBeep();
          return;
        }

        // 2) Machine next
        if (!machine) {
          const macRow = await resolveMachineFromScan(rawInput, helper);
          const mac = Number(macRow.maccode);
          setMachine(mac);
          setMachineLabel(String(macRow.macname || macRow.macno || mac).trim());
          setJobCardNo(null);
          setProcStage(null);
          setBinSetType(null);
          setBinLive(null);
          setLines([]);
          const nos = ((await binManageService.getJcsByMachine(mac))?.data || [])
            .map((r) => String(r.pjobcardno || r.jc || "").trim())
            .filter(Boolean);
          const unique = [...new Set(nos)];
          setMachineJcList(unique);
          // Pass mac — React machine state not updated yet
          if (unique.length === 1) await onPickJc(unique[0], mac);
          else if (!unique.length) toast.info("No running JC on this machine.");
          else toast.info("Pick a running JC");
          toast.success(macRow.macno || String(mac));
          void playScanSuccessBeep();
          return;
        }

        if (!jobCardNo) {
          toast.info("Select a running JC first.");
          return;
        }

        // Process from JC plan stage (source of truth)
        const isMid = Number(procStage) === PROCESS_STAGE.MID || binSetType === "mid";
        const role = isMid ? "mid" : binSetType || binRoleFromStage(procStage);

        // START / END: one bin already scanned — ready
        if (!isMid) {
          if (firstBin?.id && !lines.length) {
            setLines([{ end_bin: Number(firstBin.id), code: firstBin.code, bin_role: role }]);
          }
          toast.info("Ready — Submit.");
          return;
        }

        // MID: first bin = start → must scan end bin
        if (binLive?.id) {
          toast.info("Pair ready — Submit, or clear end bin to rescan.");
          return;
        }
        const { normalizedRaw, lookupKey, valid } = parseHandlingScan(rawInput);
        if (!valid) throw new Error("Invalid scan. Scan a Root Card or bin.");
        const res = await binManageService.scan(lookupKey || normalizedRaw);
        if (res?.success === false) throw new Error(res?.message || "Scan failed.");
        const bin = res?.data;
        if (!bin?.id) throw new Error("Root Card or bin not found.");
        if (Number(bin.id) === Number(firstBin.id)) {
          toast.error("Destination must be different from the source.");
          return;
        }
        const holdJc = String(bin.pjobcardno || "").trim();
        if (holdJc || bin.occupied) {
          throw new Error(`Bin ${bin.code} already assigned to JC ${holdJc || "—"}. Relieve or transfer first.`);
        }
        setBinLive(bin);
        setBinSetType("mid");
        setLines([
          {
            start_bin: Number(firstBin.id),
            end_bin: Number(bin.id),
            start_code: firstBin.code,
            end_code: bin.code,
            bin_role: "mid",
          },
        ]);
        toast.success(`${firstBin.code} → ${bin.code}`);
        void playScanSuccessBeep();
      } catch (err) {
        toast.error(err?.message || "Scan failed");
      } finally {
        setScanning(false);
        busyRef.current = false;
      }
    },
    [open, saving, hydrating, firstBin, machine, jobCardNo, binSetType, procStage, binLive, lines.length, helper, onPickJc]
  );

  const resolveProductionLocation = useCallback(
    async (rawInput) => {
      const key = String(extractLocationNo(rawInput) || "").trim().toUpperCase();
      if (!key) throw new Error("Invalid location scan.");
      const isId = /^\d+$/.test(key);
      const res = await productionLocationService.getViews({
        page: 1,
        limit: 30,
        ...(isId ? { id: Number(key) } : { search: key }),
        ...PERMS,
      });
      if (res?.success === false) throw new Error(res?.message || "Location lookup failed.");
      const rows = Array.isArray(res?.data) ? res.data : [];
      const hit =
        rows.find((r) => String(r.location_no || "").trim().toUpperCase() === key) ||
        rows.find((r) => String(r.location_id) === key) ||
        (isId ? rows[0] : null);
      if (!hit?.location_id) throw new Error("Location not found in Production Location Master.");
      return {
        location_id: Number(hit.location_id),
        location_no: String(hit.location_no || hit.location_id).trim(),
        process_tag: hit.process_tag || null,
      };
    },
    [PERMS]
  );

  const processSimpleBinScan = useCallback(
    async (rawInput) => {
      if (!open || !rawInput || busyRef.current || saving || hydrating) return;
      if (isEdit) return; // Edit = remark only — no scanning
      if (action === "transfer" && transferMode !== "partial" && transferMode !== "full") {
        toast.info("Choose Partial or Full first.");
        return;
      }
      busyRef.current = true;
      setScanning(true);
      try {
        // Location: after bin → location → push line (keep location for next bins)
        if (action === "location" && binLive?.id && !locationLive?.location_id) {
          const loc = await resolveProductionLocation(rawInput);
          const line = {
            end_bin: Number(binLive.id),
            code: binLive.code,
            lid: Number(loc.location_id),
            location_no: loc.location_no,
          };
          setLines((prev) => (prev.some((L) => Number(L.end_bin) === line.end_bin) ? prev : [...prev, line]));
          setBinLive(null);
          setLocationLive(null);
          toast.success(`Linked ${line.code} → ${loc.location_no}`);
          void playScanSuccessBeep();
          return;
        }

        const { normalizedRaw, lookupKey, valid } = parseHandlingScan(rawInput);
        if (!valid) throw new Error("Invalid scan. Scan a Root Card or bin.");
        const res = await binManageService.scan(lookupKey || normalizedRaw);
        if (res?.success === false) throw new Error(res?.message || "Scan failed.");
        const bin = res?.data;
        if (!bin?.id) throw new Error("Root Card or bin not found.");

        const toSide = action === "transfer" && fromLive?.id;
        if (!bin.rootcode && !toSide) throw new Error(`Bin ${bin.code} has no Root Card.`);

        // Relieve / Handover / Complete: each scan queues a Root Card (Receive-style)
        if (action === "relieve" || action === "handover" || action === "complete") {
          if (lines.some((L) => Number(L.end_bin) === Number(bin.id))) {
            toast.info("This Root Card is already in the list.");
            return;
          }
          setLines((prev) => [...prev, { end_bin: Number(bin.id), code: bin.code, meta: rootCardMeta(bin) }]);
          setBinLive(null);
          toast.success(`Queued ${bin.code}`);
          void playScanSuccessBeep();
          return;
        }

        const which =
          action === "transfer" && !fromLive?.id
            ? "from"
            : action === "transfer" && fromLive?.id && !binLive?.id
              ? "to"
              : scanWhich;

        if (action === "transfer" && which === "to" && fromLive?.id) {
          if (Number(bin.id) === Number(fromLive.id)) throw new Error("Destination must be different from the source.");
          if (bin.pjobcardno && bin.pjobcardno !== fromLive.pjobcardno) throw new Error(`${bin.code} belongs to job card ${bin.pjobcardno}.`);
          if (!bin.rootcode && transferMode !== "full") throw new Error(`Bin ${bin.code} has no Root Card. Use Full transfer or scan another Root Card.`);
          if (bin.rootcode && !(Number(fromLive.qty) > 0)) throw new Error(`${fromLive.code} has no quantity. Scan an empty bin to place it.`);
        }
        if (action === "transfer" && which === "from" && transferMode === "partial" && !(Number(bin.qty) > 0)) {
          throw new Error(`${bin.code} has no quantity to transfer.`);
        }

        // Transfer: end scan → auto-add pair when Full (or Partial with qty)
        if (action === "transfer" && which === "to" && fromLive?.id) {
          if (transferMode === "partial" && !(Number(qty) > 0)) {
            setBinLive(bin);
            setScanWhich("from");
            toast.info("Enter qty, then Add pair — or set Full mode.");
            void playScanSuccessBeep();
            return;
          }
          const line = {
            start_bin: Number(fromLive.id),
            end_bin: Number(bin.id),
            start_code: fromLive.code,
            end_code: bin.code,
            mode: transferMode,
            ...(transferMode === "partial" ? { qty: Number(qty) } : {}),
          };
          setLines((prev) => [...prev, line]);
          setFromLive(null);
          setBinLive(null);
          setQty("");
          setScanWhich("from");
          toast.success(`Linked ${line.start_code} → ${line.end_code}`);
          void playScanSuccessBeep();
          return;
        }

        if (which === "from") {
          setFromLive(bin);
          setScanWhich("to");
        } else {
          setBinLive(bin);
          if (action === "transfer") setScanWhich("from");
          if (action === "location") setLocationLive(null);
        }
        toast.success(which === "from" ? `Start ${bin.code}` : bin.code);
        void playScanSuccessBeep();
      } catch (err) {
        toast.error(err?.message || "Scan failed");
      } finally {
        setScanning(false);
        busyRef.current = false;
      }
    },
    [
      open,
      saving,
      hydrating,
      isEdit,
      action,
      transferMode,
      qty,
      lines,
      fromLive?.id,
      fromLive?.code,
      fromLive?.qty,
      fromLive?.pjobcardno,
      binLive?.id,
      binLive?.code,
      locationLive?.location_id,
      scanWhich,
      resolveProductionLocation,
    ]
  );

  /** Dropdown choices for the current scan step, same input settings as Production Entry. */
  const pickLocation = action === "location" && Boolean(binLive?.id) && !locationLive?.location_id;
  const fromId = action === "transfer" ? Number(fromLive?.id) || 0 : 0;
  const fromJc = fromLive?.pjobcardno;
  const fetchOptions = useCallback(
    async ({ search = "", page = 1, limit = 30 } = {}) => {
      if (pickLocation) {
        const res = await productionLocationService.getViews({ search, page, limit, ...PERMS });
        const data = (res?.data || []).map((r) => ({ id: String(r.location_no || r.location_id), label: String(r.location_no || r.location_id) }));
        return { ...res, data };
      }
      search = String(search).replace(/^.*[?&](?:route|root)_card=/i, "");
      const res = await binManageService.getPending({ search, page, limit });
      const taken = new Set(lines.map((L) => Number(L.end_bin)));
      const data = (res?.data || [])
        .filter((r) => (fromId
          ? -r.id !== fromId && r.pjobcardno === fromJc
          : !taken.has(-r.id) && !(action === "transfer" && transferMode === "partial" && !(r.qty > 0))))
        .map((r) => ({ id: r.rootcode, label: `${r.rootcode} · ${rootCardMeta({ ...r, bincode: r.code })}` }));
      if (fromId && transferMode === "full" && page === 1) {
        const bins = await binManageService.reportBins({ byBin: true, pool: "vacant", search, limit });
        data.push(...(bins?.data || []).map((b) => ({ id: b.code, label: `${b.code} · Empty bin` })));
      }
      return { ...res, data };
    },
    [PERMS, action, fromId, fromJc, lines, pickLocation, transferMode]
  );

  const processScan = useCallback(
    (raw) => (isAssign ? processAssignScan(raw) : processSimpleBinScan(raw)),
    [isAssign, processAssignScan, processSimpleBinScan]
  );

  useEffect(() => {
    scanRef.current = processScan;
  }, [processScan]);

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: cameraOn && open,
    elementId: SCANNER_ID,
    onDecoded: (raw) => {
      setCameraOn(false);
      void scanRef.current(raw);
    },
    fps: 15,
    qrbox: { width: 250, height: 250 },
    onCameraFailed: () => {
      toast.error(SCAN_SNACK_MSG.CAMERA);
      setCameraOn(false);
    },
  });

  const buildAssignLines = useCallback(() => {
    const isMid = Number(procStage) === PROCESS_STAGE.MID || binSetType === "mid";
    const role = isMid ? "mid" : binSetType || binRoleFromStage(procStage);
    if (isMid) {
      if (lines.length && lines[0]?.start_bin && lines[0]?.end_bin) return lines;
      if (firstBin?.id && binLive?.id) {
        return [
          {
            start_bin: Number(firstBin.id),
            end_bin: Number(binLive.id),
            start_code: firstBin.code,
            end_code: binLive.code,
            bin_role: "mid",
          },
        ];
      }
      return [];
    }
    if (!firstBin?.id) return [...lines];
    if (lines.some((L) => Number(L.end_bin) === Number(firstBin.id) && !L.start_bin)) return [...lines];
    return [{ end_bin: Number(firstBin.id), code: firstBin.code, bin_role: role }];
  }, [binSetType, binLive, firstBin, lines, procStage]);

  const canSubmit = (() => {
    if (saving || hydrating) return false;
    if (isEdit) return true; // Edit = remark only (all types)
    if (isAssign) {
      if (!(machine && jobCardNo && firstBin?.id)) return false;
      const isMid = Number(procStage) === PROCESS_STAGE.MID || binSetType === "mid";
      if (isMid) return Boolean(binLive?.id && firstBin?.id);
      return true;
    }
    if (action === "location") return lines.length > 0;
    if (action === "relieve" || action === "handover" || action === "complete") return lines.length > 0;
    if (action === "transfer") {
      if (lines.length > 0) return true;
      if (transferMode !== "partial" && transferMode !== "full") return false;
      if (!fromLive?.id || !binLive?.id) return false;
      if (transferMode === "partial") return Number(qty) > 0;
      return true;
    }
    return false;
  })();

  const addTransferLine = useCallback(() => {
    if (!fromLive?.id || !binLive?.id) {
      toast.info("Scan source and destination first.");
      return;
    }
    if (transferMode === "partial" && !(Number(qty) > 0)) {
      toast.info("Enter transfer qty.");
      return;
    }
    if (transferMode === "partial" && Number(qty) > Number(fromLive.qty)) {
      toast.error(`Only ${fromLive.qty} is available on ${fromLive.code}.`);
      return;
    }
    const line = {
      start_bin: Number(fromLive.id),
      end_bin: Number(binLive.id),
      start_code: fromLive.code,
      end_code: binLive.code,
      mode: transferMode,
      ...(transferMode === "partial" ? { qty: Number(qty) } : {}),
    };
    setLines((prev) => [...prev, line]);
    setFromLive(null);
    setBinLive(null);
    setQty("");
    setScanWhich("from");
    toast.success(`Added ${line.start_code} → ${line.end_code}`);
  }, [binLive, fromLive, qty, transferMode]);

  const submit = useCallback(async () => {
    if (savingRef.current || saving || hydrating || !canSubmit) return;
    savingRef.current = true;
    setSaving(true);
    try {
      let res;
      if (isEdit) {
        // Edit = remark only (backend never touches bins on update).
        res = await binManageService.update({
          id: editData.id,
          remark: remark || null,
        });
      } else if (isAssign) {
        const assignLines = buildAssignLines();
        const role = binSetType || binRoleFromStage(procStage);
        res = await binManageService.batch({
          type: "assign",
          setup: true,
          machine,
          stage: procStage,
          pjobcardno: jobCardNo,
          bin_role: role,
          remark: remark || null,
          lines: assignLines.map((L) => ({ ...L, bin_role: L.bin_role || role })),
        });
      } else if (action === "transfer") {
        let transferLines = [...lines];
        if (!transferLines.length && fromLive?.id && binLive?.id) {
          transferLines = [
            {
              start_bin: Number(fromLive.id),
              end_bin: Number(binLive.id),
              start_code: fromLive.code,
              end_code: binLive.code,
              mode: transferMode,
              ...(transferMode === "partial" ? { qty: Number(qty) } : {}),
            },
          ];
        }
        res = await binManageService.batch({
          type: "transfer",
          mode: transferMode,
          remark: remark || null,
          lines: transferLines,
        });
      } else if (action === "handover" || action === "complete") {
        res = await binManageService.batch({
          type: action,
          remark: remark || null,
          lines: lines.map((L) => ({ end_bin: L.end_bin, code: L.code })),
        });
      } else if (action === "relieve") {
        res = await binManageService.batch({
          type: "relieve",
          remark: remark || null,
          lines: lines.map((L) => ({
            end_bin: L.end_bin,
            code: L.code,
            ...(qty !== "" && Number(qty) > 0 ? { qty: Number(qty) } : {}),
          })),
        });
      } else {
        res = await binManageService.batch({
          type: "location",
          remark: remark || null,
          lines,
        });
      }
      if (res?.success === false) throw new Error(res?.message || "Save failed");
      if (!embedded) toast.success(res?.message || "Saved.");
      onSuccess?.(res?.data);
    } catch (err) {
      toast.error(err?.message || "Save failed");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [
    action,
    binSetType,
    binLive,
    buildAssignLines,
    canSubmit,
    editData,
    embedded,
    fromLive,
    hydrating,
    isAssign,
    isEdit,
    jobCardNo,
    lines,
    machine,
    onSuccess,
    procStage,
    qty,
    remark,
    saving,
    transferMode,
  ]);

  useEffect(() => {
    if (!embedded) return;
    if (readOnly) {
      onBind?.({ submit: () => {}, clear: () => {}, canSubmit: false, saving: hydrating });
      return;
    }
    onBind?.({ submit, clear, canSubmit: canSubmit && !hydrating, saving: saving || hydrating });
  }, [embedded, onBind, submit, clear, canSubmit, saving, hydrating, readOnly]);

  // Keep Linked + binSetType in sync with process stage after JC pick
  useEffect(() => {
    if (!isAssign || isEdit || !jobCardNo || procStage == null || !firstBin?.id) return;
    const role = binRoleFromStage(procStage);
    setBinSetType(role);
    if (role === "mid") {
      if (!binLive?.id) setLines([]);
      return;
    }
    setLines([{ end_bin: Number(firstBin.id), code: firstBin.code, bin_role: role }]);
  }, [isAssign, isEdit, jobCardNo, procStage, firstBin?.id, firstBin?.code, binLive?.id]);

  // Process stage is source of truth for MID (need 2 bins)
  const assignIsMid =
    isAssign && jobCardNo && (Number(procStage) === PROCESS_STAGE.MID || binSetType === "mid");

  // Assign: bin → machine → JC → (MID: end bin)
  const assignScanKind = !firstBin?.id
    ? "bin"
    : !machine
      ? "machine"
      : !jobCardNo
        ? null
        : assignIsMid && !binLive?.id
          ? "to"
          : null;

  const transferModeReady = action !== "transfer" || transferMode === "partial" || transferMode === "full";

  const hero = (() => {
    if (isEdit) return { title: "Edit", sub: "", tone: "slate", Icon: Package };
    if (isAssign) {
      if (!firstBin?.id) return { title: "Scan bin", sub: "", tone: "sky", Icon: Package };
      if (!machine) return { title: "Scan machine", sub: firstBin.code, tone: "indigo", Icon: Layers };
      if (!jobCardNo) return { title: "Select JC", sub: machineLabel || String(machine), tone: "indigo", Icon: Layers };
      if (assignIsMid && !binLive?.id) {
        return { title: "Scan end bin", sub: `Start · ${firstBin.code}`, tone: "emerald", Icon: Layers };
      }
      return {
        title: "Ready",
        sub: procStage != null ? stageMeta(procStage).label : "",
        tone: "emerald",
        Icon: Package,
      };
    }
    if (action === "location") {
      if (binLive?.id && !locationLive?.location_id) {
        return { title: "Scan location", sub: `${binLive.code} → scan its location`, tone: "amber", Icon: MapPin };
      }
      return { title: "Scan Root Card", sub: "Scan Root Card, then location — repeat, then one submit.", tone: "amber", Icon: Package };
    }
    if (action === "relieve") {
      return { title: "Scan Root Cards", sub: "Keep scanning Root Cards to relieve, then one submit.", tone: "emerald", Icon: Inbox };
    }
    if (action === "handover") {
      return { title: "Scan Root Cards", sub: "Scan Root Cards to hand over to the next process, stage or machine, then submit.", tone: "sky", Icon: Package };
    }
    if (action === "complete") {
      return { title: "Scan Root Cards", sub: "Scan Root Cards to complete and free their bins, then submit.", tone: "emerald", Icon: Inbox };
    }
    if (action === "transfer") {
      if (!transferModeReady) return { title: "Partial or Full?", sub: "", tone: "indigo", Icon: ArrowRightLeft };
      if (!fromLive?.id) return { title: "Scan Root Card", sub: "Root Card to move material from", tone: "indigo", Icon: Package };
      if (!binLive?.id) return { title: "Scan destination", sub: `From ${fromLive.code} → scan Root Card or empty bin`, tone: "indigo", Icon: ArrowRightLeft };
      return { title: "Enter qty", sub: "Then Add pair, or Submit", tone: "indigo", Icon: ArrowRightLeft };
    }
    return { title: "Scan", sub: "", tone: "slate", Icon: Package };
  })();

  const scanPrompt = isAssign
    ? assignScanKind === "bin"
      ? "Bin"
      : assignScanKind === "machine"
        ? "Machine"
        : assignScanKind === "to"
          ? "End bin"
          : null
    : action === "transfer" && !fromLive?.id
      ? "Root Card"
      : action === "transfer" && fromLive?.id && !binLive?.id
        ? "Destination Root Card or bin"
        : action === "location" && binLive?.id && !locationLive?.location_id
          ? "Location"
          : "Root Card";

  const showScanRow =
    !hydrating &&
    !readOnly &&
    transferModeReady &&
    (isAssign
      ? Boolean(assignScanKind)
      : action === "location" || action === "relieve" || action === "handover" || action === "complete"
        ? true
        : action === "transfer"
          ? !fromLive?.id || !binLive?.id
          : false);

  if (isView) {
    return (
      <div className="space-y-3 pb-2">
        {hydrating && !viewDetail ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 size={22} className="animate-spin" />
          </div>
        ) : (
          <BinManageDetailPanel row={viewDetail || editData} kind="register" />
        )}
      </div>
    );
  }

  if (!isEdit) {
    const footer = !embedded ? (
      <div className="flex justify-end gap-3 pt-3">
        <button type="button" onClick={onClose} className="px-5 py-2 text-sm font-bold text-slate-500">
          Cancel
        </button>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={submit}
          className="min-w-[140px] px-6 py-2 text-sm font-bold text-white rounded-xl shadow-lg disabled:bg-slate-300 bg-indigo-600 hover:bg-indigo-700"
        >
          {saving ? "Processing..." : "Submit"}
        </button>
      </div>
    ) : null;

    // Assign = simple one-at-a-time form (tip on top + fields)
    if (isAssign) {
      return (
        <>
          <BinManageAssignForm
            hero={hero}
            scanning={scanning}
            saving={saving || hydrating}
            firstBin={firstBin}
            setFirstBin={setFirstBin}
            binLive={binLive}
            setBinLive={setBinLive}
            machine={machine}
            machineLabel={machineLabel}
            setMachine={setMachine}
            setMachineLabel={setMachineLabel}
            setMachineJcList={setMachineJcList}
            jobCardNo={jobCardNo}
            setJobCardNo={setJobCardNo}
            setProcStage={setProcStage}
            setBinSetType={setBinSetType}
            procStage={procStage}
            machineJcList={machineJcList}
            onPickJc={onPickJc}
            setLines={setLines}
            showScanRow={showScanRow}
            scanPrompt={scanPrompt}
            showLaser={showLaser}
            keyboardType={keyboardType}
            showPhoneQr={showPhoneQr}
            open={open}
            hydrating={hydrating}
            processScan={processScan}
            inputRef={inputRef}
            cameraOn={cameraOn}
            setCameraOn={setCameraOn}
            prepareQrScanSession={prepareQrScanSession}
            toast={toast}
            SCAN_SNACK_MSG={SCAN_SNACK_MSG}
            torchSupported={torchSupported}
            torchOn={torchOn}
            toggleTorch={toggleTorch}
            scannerId={SCANNER_ID}
            remark={remark}
            setRemark={setRemark}
          />
          {footer}
        </>
      );
    }

    return (
      <>
        <BinManageImsScanLayout
          action={action}
          hero={hero}
          scanning={scanning}
          saving={saving || hydrating}
          lines={lines}
          setLines={setLines}
          binLive={binLive}
          setBinLive={setBinLive}
          locationLive={locationLive}
          setLocationLive={setLocationLive}
          fromLive={fromLive}
          setFromLive={setFromLive}
          setScanWhich={setScanWhich}
          transferMode={transferMode}
          qty={qty}
          setQty={setQty}
          addTransferLine={addTransferLine}
          showScanRow={showScanRow}
          scanPrompt={scanPrompt}
          open={open}
          hydrating={hydrating}
          processScan={processScan}
          fetchOptions={fetchOptions}
          cameraOn={cameraOn}
          setCameraOn={setCameraOn}
          prepareQrScanSession={prepareQrScanSession}
          toast={toast}
          SCAN_SNACK_MSG={SCAN_SNACK_MSG}
          torchSupported={torchSupported}
          torchOn={torchOn}
          toggleTorch={toggleTorch}
          scannerId={SCANNER_ID}
          remark={remark}
          setRemark={setRemark}
        />
        {footer}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      {/* IMS Manage Tray order: remark → linked list */}
      <FormTextarea
        label="Remark (optional)"
        rows={2}
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        disabled={saving || hydrating}
        placeholder="Enter remark"
      />
      {hydrating ? (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600">
          <Loader2 size={14} className="animate-spin text-indigo-500" />
          Loading register…
        </div>
      ) : (
        <BinManageDetailPanel row={viewDetail || editData} kind="register" hideRemark />
      )}
      {!embedded ? (
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className="px-5 py-2 text-sm font-bold text-slate-500">
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={submit}
            className="min-w-[140px] px-6 py-2 text-sm font-bold text-white rounded-xl shadow-lg disabled:bg-slate-300 bg-indigo-600 hover:bg-indigo-700"
          >
            {saving ? "Processing..." : "Update"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
