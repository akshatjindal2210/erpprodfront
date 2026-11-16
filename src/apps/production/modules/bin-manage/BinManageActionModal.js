"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CameraOff, Loader2, QrCode, ScanLine, X } from "lucide-react";
import { toast } from "react-toastify";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import { binManageService } from "@/apps/production/lib/services/binManage";
import { productionLocationService } from "@/apps/production/lib/services/location";
import { jobCardService } from "@/apps/production/lib/services/jobCard";
import { parseBinScanForApi } from "@/apps/production/lib/helpers/binHelper";
import { extractLocationNo } from "@/apps/ims/lib/helpers/qrScan";
import { helperPerms } from "@/apps/ims/lib/helpers/helperPerms";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { stageMeta } from "@/apps/engineering/modules/process-master/processStages";
import { resolveMachineFromScan } from "@/apps/production/modules/production-entry/phoneEntryHelpers";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
import { playScanSuccessBeep, prepareQrScanSession } from "@/platform/utils/global/scanFeedback";
import { SCAN_SNACK_MSG } from "@/platform/utils/global";

const MOD = "production_bin_manage";
const SELECT_H = "h-9";
const SCANNER_ID = "bin-manage-action-scanner";

const liveText = (live) =>
  live ? `Live: ${live.pjobcardno || "—"} · qty ${live.qty ?? 0}${live.lid ? ` · loc #${live.lid}` : ""}` : "";

export default function BinManageActionModal({
  action,
  open,
  onClose,
  onSuccess,
  embedded = false,
  onBind,
  editData = null,
  /** Set by StartModal after Partial/Full card click (transfer only). */
  initialTransferMode = null,
}) {
  const isEdit = Boolean(editData?.id);
  const isAssign = action === "assign";
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);

  // Shared / non-assign bins
  const [binLive, setBinLive] = useState(null);
  const [fromLive, setFromLive] = useState(null);
  const [scanWhich, setScanWhich] = useState("to");

  // Assign setup: Bin → Start/End → Machine → JC → submit (no qty)
  const [binSetType, setBinSetType] = useState(null); // start | end
  const [firstBin, setFirstBin] = useState(null);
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
  /** Transfer/relieve qty moves are immutable on edit — lock bins, remark only. */
  const editLockedBins = isEdit && (action === "transfer" || action === "relieve");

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
    setRemark("");
    setCameraOn(false);
    setHydrating(false);
    busyRef.current = false;
    savingRef.current = false;
  }, [action, initialTransferMode]);

  // Hydrate edit once per open/id — avoid PERMS object churn loops
  useEffect(() => {
    if (!open) return;
    clear();
    if (!(editId > 0) || !editData) {
      setHydrating(false);
      return;
    }
    let alive = true;
    setHydrating(true);
    (async () => {
      try {
        const data = editData?.data && typeof editData.data === "object" ? editData.data : {};
        const role = String(data.bin_role || "").toLowerCase();
        const binId = Number(editData.end_bin || editData.start_bin) || null;
        const code = data.start_code || data.end_code || data.code || null;
        const binChip = binId
          ? {
              id: binId,
              code: code || `BIN ${binId}`,
              pjobcardno: editData.pjobcardno || null,
              qty:
                data.end_balance != null
                  ? Number(data.end_balance)
                  : editData.qty != null
                    ? Number(editData.qty)
                    : 0,
              lid: data.lid != null ? Number(data.lid) : null,
            }
          : null;

        if (!alive) return;
        setRemark(editData.remark || "");
        setQty(editData.qty != null && Number(editData.qty) > 0 ? String(editData.qty) : "");
        if (action === "transfer") {
          setTransferMode(editData.mode === "full" ? "full" : "partial");
        }
        setProcStage(data.stage != null ? Number(data.stage) : null);

        if (action === "assign") {
          setFirstBin(binChip);
          setBinSetType(role === "start" ? "start" : "end");
          setJobCardNo(editData.pjobcardno || null);
          const mac = Number(data.machine) > 0 ? Number(data.machine) : null;
          if (mac) {
            setMachine(mac);
            try {
              const m = (await machineMasterService.getViewById(mac, helperPerms(MOD, "edit")))?.data;
              if (!alive) return;
              setMachineLabel(String(m?.macname || m?.macno || mac).trim());
              const nos = ((await binManageService.getJcsByMachine(mac))?.data || [])
                .map((r) => String(r.pjobcardno || r.jc || "").trim())
                .filter(Boolean);
              if (!alive) return;
              setMachineJcList([...new Set(nos)]);
            } catch {
              if (alive) setMachineLabel(String(mac));
            }
          }
          return;
        }

        if (action === "location") {
          setBinLive(binChip);
          if (data.lid) {
            try {
              const locRes = await productionLocationService.getViews({
                id: Number(data.lid),
                ...helperPerms(MOD, "edit"),
              });
              if (!alive) return;
              const loc = Array.isArray(locRes?.data) ? locRes.data[0] : locRes?.data;
              setLocationLive(
                loc?.location_id
                  ? {
                      location_id: Number(loc.location_id),
                      location_no: String(loc.location_no || loc.location_id),
                      process_tag: loc.process_tag || null,
                    }
                  : {
                      location_id: Number(data.lid),
                      location_no: String(data.location_no || editData.location_no || data.lid),
                      process_tag: null,
                    }
              );
            } catch {
              if (alive) {
                setLocationLive({
                  location_id: Number(data.lid),
                  location_no: String(data.location_no || editData.location_no || data.lid),
                  process_tag: null,
                });
              }
            }
          }
          return;
        }

        if (action === "transfer") {
          if (editData.start_bin) {
            setFromLive({
              id: Number(editData.start_bin),
              code: data.start_code || `BIN ${editData.start_bin}`,
              pjobcardno: editData.pjobcardno || null,
              qty: data.start_balance != null ? Number(data.start_balance) : 0,
            });
          }
          setBinLive(binChip);
          return;
        }

        if (action === "relieve") setBinLive(binChip);
      } finally {
        if (alive) setHydrating(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once per open/edit id
  }, [open, action, clear, editId]);

  useEffect(() => {
    if (!open) setCameraOn(false);
  }, [open]);

  const resolveStageForJc = useCallback(
    async (jc, maccode) => {
      const planRes = await binManageService.getJcPlan(jc);
      const plan = Array.isArray(planRes?.data) ? planRes.data : [];
      const mac = Number(maccode);
      const line = plan.find((r) => Number(r.maccode) === mac) || null;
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

  const onPickJc = useCallback(
    async (jc) => {
      const no = String(jc || "").trim();
      setJobCardNo(no || null);
      setProcStage(null);
      if (!no || !machine) return;
      try {
        const { stage } = await resolveStageForJc(no, machine);
        toast.info(`Process · ${stageMeta(stage).label}`);
      } catch (err) {
        toast.error(err?.message || "Could not load JC plan.");
      }
    },
    [machine, resolveStageForJc]
  );

  const processAssignScan = useCallback(
    async (rawInput) => {
      if (!open || !rawInput || busyRef.current || saving || hydrating) return;
      busyRef.current = true;
      setScanning(true);
      try {
        // 1) Bin first
        if (!firstBin?.id) {
          const { normalizedRaw, lookupKey, valid } = parseBinScanForApi(rawInput);
          if (!valid) throw new Error("Invalid bin scan.");
          const res = await binManageService.scan(lookupKey || normalizedRaw);
          if (res?.success === false) throw new Error(res?.message || "Bin scan failed.");
          const bin = res?.data;
          if (!bin?.id) throw new Error("Bin not found. Use an active Production bin.");
          setFirstBin(bin);
          setBinSetType(null);
          setMachine(null);
          setMachineLabel("");
          setMachineJcList([]);
          setJobCardNo(null);
          setProcStage(null);
          toast.success(`Bin ${bin.code}`);
          void playScanSuccessBeep();
          return;
        }

        // 2) Machine (after Start/End chosen)
        if (!binSetType) {
          toast.info("Choose Start or End first.");
          return;
        }
        if (machine) {
          toast.info("Machine already set. Clear machine to rescan.");
          return;
        }
        const macRow = await resolveMachineFromScan(rawInput, helper);
        const mac = Number(macRow.maccode);
        setMachine(mac);
        setMachineLabel(String(macRow.macname || macRow.macno || mac).trim());
        setJobCardNo(null);
        setProcStage(null);
        const nos = ((await binManageService.getJcsByMachine(mac))?.data || [])
          .map((r) => String(r.pjobcardno || r.jc || "").trim())
          .filter(Boolean);
        const unique = [...new Set(nos)];
        setMachineJcList(unique);
        if (unique.length === 1) await onPickJc(unique[0]);
        else if (!unique.length) toast.info("No job card linked to this machine.");
        else toast.info("Multiple job cards — pick one");
        toast.success(macRow.macno || String(mac));
        void playScanSuccessBeep();
      } catch (err) {
        toast.error(err?.message || "Scan failed");
      } finally {
        setScanning(false);
        busyRef.current = false;
      }
    },
    [open, saving, hydrating, firstBin, binSetType, machine, helper, onPickJc]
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
      if (isEdit && (action === "transfer" || action === "relieve")) {
        toast.info("Bins are locked on edit — only remark can change.");
        return;
      }
      if (action === "transfer" && transferMode !== "partial" && transferMode !== "full") {
        toast.info("Choose Partial or Full first.");
        return;
      }
      busyRef.current = true;
      setScanning(true);
      try {
        // Location action: after bin → scan Production Location Master code
        if (action === "location" && binLive?.id && !locationLive?.location_id) {
          const loc = await resolveProductionLocation(rawInput);
          setLocationLive(loc);
          toast.success(loc.location_no);
          void playScanSuccessBeep();
          return;
        }

        const { normalizedRaw, lookupKey, valid } = parseBinScanForApi(rawInput);
        if (!valid) throw new Error("Invalid bin scan.");
        const res = await binManageService.scan(lookupKey || normalizedRaw);
        if (res?.success === false) throw new Error(res?.message || "Bin scan failed.");
        const bin = res?.data;
        if (!bin?.id) throw new Error("Bin not found. Use an active Production bin.");

        const which =
          action === "transfer" && !fromLive?.id
            ? "from"
            : action === "transfer" && fromLive?.id && !binLive?.id
              ? "to"
              : scanWhich;

        if (action === "transfer" && which === "to" && fromLive?.id && Number(bin.id) === Number(fromLive.id)) {
          toast.error("End bin must be different from start bin.");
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
        toast.success(which === "from" ? `Start ${bin.code}` : `Bin ${bin.code}`);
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
      fromLive?.id,
      binLive?.id,
      locationLive?.location_id,
      scanWhich,
      resolveProductionLocation,
    ]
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

  const canSubmit = (() => {
    if (saving || hydrating) return false;
    if (isAssign) {
      // Setup only — no qty (qty later from manpower / production entry)
      return Boolean(firstBin?.id && binSetType && machine && jobCardNo);
    }
    if (action === "location") return Boolean(binLive?.id && locationLive?.location_id);
    if (isEdit && (action === "transfer" || action === "relieve")) return true; // remark update
    if (action === "transfer") {
      if (transferMode !== "partial" && transferMode !== "full") return false;
      if (!fromLive?.id || !binLive?.id) return false;
      if (transferMode === "partial") return Number(qty) > 0;
      return true;
    }
    if (action === "relieve") return Boolean(binLive?.id);
    return false;
  })();

  const submit = useCallback(async () => {
    if (savingRef.current || saving || hydrating || !canSubmit) return;
    savingRef.current = true;
    setSaving(true);
    try {
      let res;
      if (isEdit) {
        if (isAssign) {
          res = await binManageService.update({
            id: editData.id,
            setup: true,
            end_bin: firstBin.id,
            bin_role: binSetType === "end" ? "end" : "start",
            machine,
            stage: procStage,
            pjobcardno: jobCardNo,
            remark: remark || null,
          });
        } else if (action === "location") {
          res = await binManageService.update({
            id: editData.id,
            end_bin: binLive.id,
            lid: locationLive.location_id,
            location_no: locationLive.location_no || null,
            remark: remark || null,
          });
        } else {
          res = await binManageService.update({
            id: editData.id,
            remark: remark || null,
          });
        }
      } else if (isAssign) {
        res = await binManageService.assign({
          setup: true,
          machine,
          stage: procStage,
          remark: remark || null,
          pjobcardno: jobCardNo,
          end_bin: firstBin.id,
          bin_role: binSetType === "end" ? "end" : "start",
        });
      } else if (action === "transfer") {
        const body = {
          start_bin: fromLive.id,
          end_bin: binLive.id,
          mode: transferMode,
          remark: remark || null,
        };
        if (transferMode === "partial") body.qty = Number(qty);
        res = await binManageService.transfer(body);
      } else if (action === "relieve") {
        res = await binManageService.relieve({
          end_bin: binLive.id,
          qty: qty !== "" && Number(qty) > 0 ? Number(qty) : null,
          remark: remark || null,
        });
      } else {
        res = await binManageService.location({
          end_bin: binLive.id,
          lid: locationLive.location_id,
          location_no: locationLive.location_no || null,
          remark: remark || null,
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
    canSubmit,
    editData,
    embedded,
    firstBin,
    fromLive,
    hydrating,
    isAssign,
    isEdit,
    jobCardNo,
    locationLive,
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
    onBind?.({ submit, clear, canSubmit: canSubmit && !hydrating, saving: saving || hydrating });
  }, [embedded, onBind, submit, clear, canSubmit, saving, hydrating]);

  const Chip = ({ label, value, sub, onClear }) => (
    <div className="space-y-1">
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
        {label} <span className="text-rose-500">*</span>
      </span>
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-sm font-mono font-bold text-slate-800 truncate">{value}</p>
          {sub ? <p className="text-[10px] text-slate-500 truncate">{sub}</p> : null}
        </div>
        {typeof onClear === "function" ? (
          <button
            type="button"
            disabled={saving || hydrating}
            onClick={onClear}
            className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold uppercase text-rose-500 disabled:opacity-40"
          >
            <X size={12} /> Clear
          </button>
        ) : null}
      </div>
    </div>
  );

  // Assign scan order: bin → (Start/End) → machine
  const assignScanKind = !firstBin?.id
    ? "bin"
    : firstBin?.id && binSetType && !machine
      ? "machine"
      : null;

  const transferModeReady = action !== "transfer" || transferMode === "partial" || transferMode === "full";

  const simpleNeedsScan =
    action === "transfer"
      ? transferModeReady && (!fromLive?.id || !binLive?.id)
      : action === "location"
        ? !binLive?.id || !locationLive?.location_id
        : action !== "assign"
          ? !binLive?.id
          : false;

  const scanPrompt = isAssign
    ? assignScanKind === "bin"
      ? "Bin"
      : assignScanKind === "machine"
        ? "Machine"
        : null
    : action === "transfer" && !fromLive?.id
      ? "Start bin"
      : action === "transfer" && fromLive?.id && !binLive?.id
        ? "End bin"
        : action === "location" && binLive?.id && !locationLive?.location_id
          ? "Location"
          : "Bin";

  const showScanRow =
    !hydrating && !editLockedBins && transferModeReady && (isAssign ? Boolean(assignScanKind) : simpleNeedsScan);

  const showTransferBody = action !== "transfer" || transferModeReady || editLockedBins;

  return (
    <div className="space-y-3 pb-2">
      {hydrating ? (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600">
          <Loader2 size={14} className="animate-spin text-indigo-500" />
          Loading register…
        </div>
      ) : null}

      {action === "transfer" && transferModeReady && !editLockedBins ? (
        <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2">
          <p className="text-[11px] font-black uppercase tracking-wide text-indigo-800">
            {transferMode === "full" ? "Full transfer" : "Partial transfer"}
          </p>
          <p className="text-[10px] font-semibold text-slate-500">
            {transferMode === "full" ? "All qty from start" : "Enter qty after bins"}
          </p>
        </div>
      ) : null}

      {/* —— Assign: Bin → Start/End → Machine → JC —— */}
      {isAssign && firstBin?.id ? (
        <Chip
          label={binSetType === "start" ? "Start bin" : binSetType === "end" ? "End bin" : "Bin"}
          value={firstBin.code}
          sub={liveText(firstBin)}
          onClear={() => {
            setFirstBin(null);
            setBinSetType(null);
            setMachine(null);
            setMachineLabel("");
            setMachineJcList([]);
            setJobCardNo(null);
            setProcStage(null);
          }}
        />
      ) : null}

      {isAssign && firstBin?.id ? (
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Type <span className="text-rose-500">*</span>
          </span>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: "start", label: "Start" },
              { id: "end", label: "End" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={saving || hydrating}
                onClick={() => {
                  setBinSetType(opt.id);
                  setMachine(null);
                  setMachineLabel("");
                  setMachineJcList([]);
                  setJobCardNo(null);
                  setProcStage(null);
                }}
                className={`rounded-xl border px-3 py-2.5 text-[11px] font-black uppercase tracking-wide ${
                  binSetType === opt.id
                    ? "border-indigo-500 bg-indigo-50 text-indigo-800"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {isAssign && machine ? (
        <Chip
          label="Machine"
          value={machineLabel || machine}
          onClear={() => {
            setMachine(null);
            setMachineLabel("");
            setMachineJcList([]);
            setJobCardNo(null);
            setProcStage(null);
          }}
        />
      ) : null}

      {/* —— Transfer/Relieve/Location resolved bins —— */}
      {showTransferBody && !isAssign && action === "transfer" && fromLive?.id ? (
        <Chip
          label="Start bin"
          value={fromLive.code}
          sub={liveText(fromLive)}
          onClear={
            editLockedBins
              ? undefined
              : () => {
                  setFromLive(null);
                  setBinLive(null);
                  setScanWhich("from");
                }
          }
        />
      ) : null}
      {showTransferBody && !isAssign && binLive?.id && !(action === "transfer" && !fromLive?.id) ? (
        <Chip
          label={action === "transfer" ? "End bin" : "Bin"}
          value={binLive.code}
          sub={liveText(binLive)}
          onClear={
            editLockedBins
              ? undefined
              : () => {
                  setBinLive(null);
                  setLocationLive(null);
                  setScanWhich(action === "transfer" && fromLive?.id ? "to" : action === "transfer" ? "from" : "to");
                }
          }
        />
      ) : null}

      {action === "location" && locationLive?.location_id ? (
        <Chip
          label="Location"
          value={locationLive.location_no}
          sub={locationLive.process_tag ? `Area ${locationLive.process_tag}` : "Production Location Master"}
          onClear={() => setLocationLive(null)}
        />
      ) : null}

      {editLockedBins ? (
        <p className="text-[11px] text-slate-500 px-0.5">
          Transfer / relieve qty is locked — only remark can be updated.
        </p>
      ) : null}

      {/* Tray-style type / scan */}
      {showScanRow ? (
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            {scanPrompt} <span className="text-rose-500">*</span>
          </span>
          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1.5">
              {showLaser && (
                <LaserScanField
                  active={open && showLaser && !saving && !hydrating}
                  onScanned={(v) => void processScan(v)}
                  keyboardInputRef={inputRef}
                  requireArmButton={false}
                />
              )}
              {keyboardType && (
                <div className="relative">
                  {scanning ? (
                    <Loader2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400 animate-spin" />
                  ) : (
                    <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400" />
                  )}
                  <ScanEnterInput
                    key={`${action}-${scanPrompt}`}
                    ref={inputRef}
                    placeholder={`Scan or type ${String(scanPrompt || "code").toLowerCase()}…`}
                    onEnter={(v) => void processScan(v)}
                    className="w-full h-11 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              )}
              {!showLaser && !keyboardType && (
                <p className="text-xs text-slate-500">Enable scanner in Settings, or use camera.</p>
              )}
            </div>
            {showPhoneQr ? (
              <button
                type="button"
                disabled={saving || hydrating}
                onClick={() => {
                  if (cameraOn) {
                    setCameraOn(false);
                    return;
                  }
                  void (async () => {
                    const prep = await prepareQrScanSession();
                    if (!prep.cameraOk) {
                      toast.error(prep.cameraDenied ? SCAN_SNACK_MSG.CAMERA_DENIED : SCAN_SNACK_MSG.CAMERA);
                      return;
                    }
                    setCameraOn(true);
                  })();
                }}
                className={`w-12 h-11 shrink-0 rounded-xl border flex items-center justify-center disabled:opacity-40 ${
                  cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-indigo-600 border-indigo-700 text-white"
                }`}
                title="Camera QR"
              >
                {cameraOn ? <CameraOff size={20} /> : <QrCode size={20} />}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <QrScannerOverlay
        open={cameraOn}
        onClose={() => setCameraOn(false)}
        readerId={SCANNER_ID}
        hint={`Scan ${scanPrompt || "code"} QR`}
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
      />

      {/* Assign: JC after machine */}
      {isAssign && machine ? (
        <div className="space-y-2">
          {machineJcList.length > 1 && !jobCardNo ? (
            <div className="space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Job card <span className="text-rose-500">*</span>
              </span>
              <p className="text-[11px] text-slate-500">Multiple job cards — pick one</p>
              {machineJcList.map((no) => (
                <button
                  key={no}
                  type="button"
                  onClick={() => void onPickJc(no)}
                  className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400"
                >
                  {no}
                </button>
              ))}
            </div>
          ) : (
            <SearchableSelect
              label="Job card"
              required
              value={jobCardNo}
              onChange={(v) => void onPickJc(v)}
              heightClass={SELECT_H}
              fetchService={async (params) => {
                const res = await jobCardService.getRegister({ ...params, ...PERMS });
                let data = (Array.isArray(res?.data) ? res.data : []).map((r) => ({
                  ...r,
                  pjobcardno: r.pjobcardno || r.jc || r.id,
                  item_code: r.item_code || r.items?.[0]?.item_code || null,
                }));
                if (machineJcList.length) {
                  const allow = new Set(machineJcList);
                  data = data.filter((r) => allow.has(String(r.pjobcardno)));
                }
                return { ...res, data };
              }}
              dataKey="pjobcardno"
              labelKey="pjobcardno"
              subLabelKey="item_code"
              showDuplicateSubLabel
              preserveApiOrder
              usePortal={false}
            />
          )}

          {binSetType && (jobCardNo || procStage != null) ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                  {procStage != null ? `Process · ${stageMeta(procStage).label}` : "Bin set"}
                </p>
                <span className="text-[10px] font-semibold text-slate-500">
                  {binSetType === "end" ? "End bin" : "Start bin"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 px-0.5">
                Setup only — no qty here. Qty comes later from manpower / production entry on the same machine + JC.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Partial qty — after both bins scanned */}
      {showTransferBody &&
      !isAssign &&
      action === "transfer" &&
      !editLockedBins &&
      transferMode === "partial" &&
      fromLive?.id &&
      binLive?.id ? (
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Qty *</span>
          <input
            type="number"
            min="0"
            step="any"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
            placeholder="Qty to move"
          />
        </label>
      ) : null}

      {showTransferBody && !isAssign && action === "transfer" && !editLockedBins && transferMode === "full" ? (
        <p className="text-[11px] text-slate-500 px-0.5">Full moves all qty from the start bin.</p>
      ) : null}

      {showTransferBody && !isAssign && action === "relieve" && !editLockedBins ? (
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Qty (blank = all)</span>
          <input
            type="number"
            min="0"
            step="any"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
            placeholder="Leave blank to relieve all"
          />
        </label>
      ) : null}

      {showTransferBody ? (
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Remark</span>
          <input
            type="text"
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
            placeholder="Optional"
          />
        </label>
      ) : null}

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
            {saving ? "Processing..." : "Submit"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
