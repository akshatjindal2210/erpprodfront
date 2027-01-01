"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRightLeft, Inbox, Link2, Loader2, MapPin, Package } from "lucide-react";
import { toast } from "react-toastify";
import { binManageService } from "@/apps/production/lib/services/binManage";
import { productionLocationService } from "@/apps/production/lib/services/location";
import { parseBinScanForApi } from "@/apps/production/lib/helpers/binHelper";
import { rootCardMeta } from "@/apps/production/lib/helpers/binManageHelper";
import { extractLocationNo } from "@/apps/ims/lib/helpers/qrScan";
import { helperPerms } from "@/apps/ims/lib/helpers/helperPerms";
import { isRootCardScan, rootCardMaxQty, rootCardTolerancePct } from "@/apps/production/modules/production-entry/entryBinLedger";
import { appConfigService } from "@/apps/settings/lib/services/appConfigService";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { playScanSuccessBeep, prepareQrScanSession } from "@/platform/utils/global/scanFeedback";
import { SCAN_SNACK_MSG } from "@/platform/utils/global";
import BinManageImsScanLayout from "@/apps/production/modules/bin-manage/BinManageImsScanLayout";
import BinManageDetailPanel from "@/apps/production/modules/bin-manage/BinManageDetailPanel";
import FormTextarea from "@/ui/common/forms/FormTextarea";

const MOD = "production_bin_manage";
const SCANNER_ID = "bin-manage-action-scanner";

// Accept printed Root Card QR codes as well as existing bin scans.
function parseHandlingScan(rawInput) {
  const text = String(rawInput ?? "").trim();
  return isRootCardScan(text) ? { normalizedRaw: text, lookupKey: text, valid: true } : parseBinScanForApi(rawInput);
}

export default function BinManageActionModal({
  action,
  transferTo = null,
  open,
  onClose,
  onSuccess,
  embedded = false,
  onBind,
  editData = null,
  readOnly = false,
}) {
  const toRoot = action === "transfer" && transferTo === "root";
  const toBin = action === "transfer" && transferTo !== "root";
  const isEdit = Boolean(editData?.id) && !readOnly;
  const isView = Boolean(editData?.id) && readOnly;
  const isAssign = action === "assign";
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [viewDetail, setViewDetail] = useState(null);

  const [binLive, setBinLive] = useState(null);
  const [fromLive, setFromLive] = useState(null);
  const [scanWhich, setScanWhich] = useState("to");

  const [qty, setQty] = useState("");
  const [splitMode, setSplitMode] = useState("equal");
  const [binCount, setBinCount] = useState("");
  /** Production Location Master row (Location action — type/scan). */
  const [locationLive, setLocationLive] = useState(null);
  /** Multi-line batch (one Submit → one register row). */
  const [lines, setLines] = useState([]);
  const [remark, setRemark] = useState("");
  const [hydrating, setHydrating] = useState(false);
  const [rootTolPct, setRootTolPct] = useState(1);
  const sourceMax = rootCardMaxQty(fromLive?.qty, rootTolPct);

  const busyRef = useRef(false);
  const savingRef = useRef(false);
  const scanRef = useRef(async () => {});

  const PERMS = useMemo(() => helperPerms(MOD, isEdit ? "edit" : "add"), [isEdit]);
  const editId = editData?.id != null ? Number(editData.id) : null;

  const clear = useCallback(() => {
    setBinLive(null);
    setFromLive(null);
    setScanWhich(action === "transfer" ? "from" : "to");
    setQty("");
    setSplitMode("equal");
    setBinCount("");
    setLocationLive(null);
    setLines([]);
    setRemark("");
    setCameraOn(false);
    setHydrating(false);
    busyRef.current = false;
    savingRef.current = false;
  }, [action]);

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

  useEffect(() => {
    if (!open || action !== "transfer") return;
    let alive = true;
    appConfigService.list("production")
      .then((res) => {
        if (!alive) return;
        setRootTolPct(rootCardTolerancePct(Array.isArray(res?.data) ? res.data : []));
      })
      .catch(() => { if (alive) setRootTolPct(1); });
    return () => { alive = false; };
  }, [open, action]);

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

        // Assign: Root Card without a bin first, then an empty bin.
        if (action === "assign") {
          const isRoot = isRootCardScan(rawInput);
          if (!fromLive?.id && !isRoot) throw new Error("Scan a Root Card first.");
          if (fromLive?.id && isRoot) throw new Error(`Scan an empty bin for ${fromLive.code}.`);
          if (isRoot && bin.binid) throw new Error(`Root Card ${bin.code} is already on bin ${bin.bincode}.`);
          if (!isRoot && bin.rootcode) throw new Error(`Bin ${bin.bincode} already has Root Card ${bin.code}.`);
          if (lines.some((L) => Number(isRoot ? L.start_bin : L.end_bin) === Number(bin.id))) {
            toast.info(`${bin.code} is already in the list.`);
            return;
          }
          if (isRoot) {
            setFromLive(bin);
            toast.success(bin.code);
          } else {
            setLines((prev) => [...prev, { start_bin: Number(fromLive.id), end_bin: Number(bin.id), start_code: fromLive.code, end_code: bin.code }]);
            setFromLive(null);
            toast.success(`Linked ${fromLive.code} → ${bin.code}`);
          }
          void playScanSuccessBeep();
          return;
        }

        const toSide = action === "transfer" && fromLive?.id;
        if (!bin.rootcode && !toSide) throw new Error(`Bin ${bin.code} has no Root Card.`);

        if (action === "transfer") {
          if (!fromLive?.id) {
            if (!bin.rootcode) throw new Error("Scan a Root Card first.");
            if (toRoot && !(Number(bin.qty) > 0)) throw new Error(`${bin.code} has no quantity to transfer.`);
            setFromLive(bin);
            setBinLive(null);
            setQty("");
            toast.success(bin.code);
            void playScanSuccessBeep();
            return;
          }
          if (Number(bin.id) === Number(fromLive.id) || (bin.binid && Number(bin.binid) === Number(fromLive.binid) && fromLive.binid)) {
            throw new Error("Destination must be different from the source.");
          }
          if (toRoot && !bin.rootcode) throw new Error("Scan a Root Card.");
          if (toBin && bin.rootcode) throw new Error("Scan an empty bin.");
          if (toRoot && bin.pjobcardno && bin.pjobcardno !== fromLive.pjobcardno) {
            throw new Error(`${bin.code} belongs to job card ${bin.pjobcardno}.`);
          }
          if (toRoot && fromLive.rm_code && bin.rm_code && fromLive.rm_code !== bin.rm_code) {
            throw new Error(`${bin.code} has a different MRN.`);
          }
          if (toRoot && fromLive.lot != null && bin.lot != null && Number(fromLive.lot) !== Number(bin.lot)) {
            throw new Error(`${bin.code} has a different lot.`);
          }
          if (!toRoot && !(Number(bin.id) > 0)) throw new Error("Scan an empty bin.");
          if (lines.some((L) => Number(L.end_bin) === Number(bin.id))) {
            toast.info(`${bin.code} is already in the list.`);
            return;
          }
          const used = lines.reduce((s, L) => s + (Number(L.qty) || 0), 0);
          const left = Math.max(0, rootCardMaxQty(fromLive.qty, rootTolPct) - used);
          if (!(Number(fromLive.qty) > 0)) {
            if (toRoot || lines.length) throw new Error("This Root Card has no quantity. Place it on one empty bin.");
            setLines([{ start_bin: Number(fromLive.id), end_bin: Number(bin.id), start_code: fromLive.code, end_code: bin.code, qty: 0 }]);
            toast.success(`Place ${fromLive.code} on ${bin.code}`);
            void playScanSuccessBeep();
            return;
          }
          if (toBin && !(Number(binCount) > 0)) throw new Error("Enter bin count.");
          if (toBin && lines.length >= Number(binCount)) throw new Error(`Already selected ${binCount} bins.`);
          if (toRoot && lines.length) throw new Error("One Root Card is already selected. Remove it to scan another.");
          if (toBin) {
            const each = splitMode === "equal" && Number(qty) > 0 ? Number(qty) : 0;
            setLines((prev) => [...prev, { start_bin: Number(fromLive.id), end_bin: Number(bin.id), start_code: fromLive.code, end_code: bin.code, qty: each }]);
            toast.success(`${bin.code} · ${lines.length + 1} of ${binCount}`);
            void playScanSuccessBeep();
            return;
          }
          if (toRoot && !(Number(qty) > 0)) {
            setBinLive(bin);
            toast.success(bin.code);
            void playScanSuccessBeep();
            return;
          }
          const each = Number(qty);
          if (!(each > 0)) throw new Error("Enter transfer qty.");
          if (each > left) throw new Error(`Only ${left} is left on ${fromLive.code}.`);
          setLines((prev) => [...prev, { start_bin: Number(fromLive.id), end_bin: Number(bin.id), start_code: fromLive.code, end_code: bin.code, qty: each }]);
          toast.success(`${fromLive.code} → ${bin.code} · ${each}`);
          void playScanSuccessBeep();
          return;
        }

        // Relieve / Handover / Complete: each scan queues a Root Card (Receive-style)
        if (action === "relieve" || action === "handover" || action === "complete") {
          if (action === "relieve" && !bin.binid) throw new Error(`Root Card ${bin.code} is not attached to a bin.`);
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

        if (scanWhich === "from") {
          setFromLive(bin);
          setScanWhich("to");
        } else {
          setBinLive(bin);
          if (action === "location") setLocationLive(null);
        }
        toast.success(bin.code);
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
      splitMode,
      binCount,
      qty,
      lines,
      fromLive,
      toRoot,
      toBin,
      locationLive,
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
      const taken = new Set(lines.flatMap((L) => (action === "assign" || action === "transfer" ? [L.start_bin, L.end_bin] : [Number(L.end_bin)])));
      if ((action === "assign" || action === "transfer") && fromLive?.id) {
        const bins = await binManageService.reportBins({ byBin: true, pool: "vacant", search, page, limit });
        const empty = (bins?.data || []).filter((b) => !b.rootcode && !taken.has(b.id)).map((b) => ({ id: b.code, label: `${b.code} · Empty bin` }));
        if (action === "assign" || toBin || !(Number(fromLive.qty) > 0)) return { ...bins, data: empty };
        const res = await binManageService.getPending({ search, page, limit });
        const cards = (res?.data || [])
          .filter((r) => -r.id !== fromId && r.pjobcardno === fromJc && !taken.has(-r.id))
          .filter((r) => !fromLive.rm_code || !r.rm_code || r.rm_code === fromLive.rm_code)
          .filter((r) => fromLive.lot == null || r.lot == null || Number(r.lot) === Number(fromLive.lot))
          .map((r) => ({ id: r.rootcode, label: `${r.rootcode} · ${rootCardMeta({ ...r, bincode: r.code })}` }));
        return { ...res, data: cards };
      }
      const res = await binManageService.getPending({ search, page, limit, noBin: action === "assign" });
      const data = (res?.data || [])
        .filter((r) => !taken.has(-r.id) && !(action === "relieve" && !r.binid) && !(action === "transfer" && !(r.qty > 0) && (toRoot || r.binid)))
        .map((r) => ({ id: r.rootcode, label: `${r.rootcode} · ${rootCardMeta({ ...r, bincode: r.code })}` }));
      return { ...res, data };
    },
    [PERMS, action, fromId, fromJc, fromLive, lines, pickLocation, toBin, toRoot]
  );

  useEffect(() => {
    scanRef.current = processSimpleBinScan;
  }, [processSimpleBinScan]);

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
    if (isEdit) return true; // Edit = remark only (all types)
    if (action === "location") return lines.length > 0;
    if (isAssign || action === "relieve" || action === "handover" || action === "complete") return lines.length > 0;
    if (action === "transfer") {
      if (!lines.length) return false;
      if (toBin && !(Number(fromLive?.qty) > 0)) return lines.length === 1;
      if (toBin && Number(fromLive?.qty) > 0) {
        if (lines.length !== Number(binCount)) return false;
        if (lines.some((L) => !(Number(L.qty) > 0))) return false;
      }
      const used = lines.reduce((s, L) => s + (Number(L.qty) || 0), 0);
      return used > 0 && used <= sourceMax && lines.every((L) => Number.isInteger(Number(L.qty)));
    }
    return false;
  })();

  const addTransferLine = useCallback(() => {
    if (!fromLive?.id || !binLive?.id) {
      toast.info(toRoot ? "Scan the destination Root Card first." : "Scan the destination bin first.");
      return;
    }
    const move = Number(qty);
    const used = lines.reduce((s, L) => s + (Number(L.qty) || 0), 0);
    const left = Math.max(0, sourceMax - used);
    if (!(move > 0)) {
      toast.info("Enter transfer qty.");
      return;
    }
    if (move > left) {
      toast.error(`Only ${left} is left on ${fromLive.code}.`);
      return;
    }
    if (toBin && lines.length + 1 > Number(binCount)) {
      toast.error(`Bin count is ${binCount}.`);
      return;
    }
    if (toRoot && lines.length) {
      toast.error("One Root Card is already selected.");
      return;
    }
    setLines((prev) => [...prev, {
      start_bin: Number(fromLive.id),
      end_bin: Number(binLive.id),
      start_code: fromLive.code,
      end_code: binLive.code,
      qty: move,
    }]);
    setBinLive(null);
    setQty("");
    toast.success(`Added ${fromLive.code} → ${binLive.code}`);
  }, [binCount, binLive, fromLive, lines, qty, toBin, toRoot]);

  const changeBinCount = useCallback((value) => {
    setBinCount(value);
    const count = Number(value);
    if (count > 0) setLines((prev) => prev.slice(0, count));
  }, []);

  const changeSplitMode = useCallback((mode) => {
    setSplitMode(mode);
    setBinLive(null);
    if (mode === "equal") {
      const count = Math.max(1, Number(binCount) || 1);
      const maxEach = Math.floor(rootCardMaxQty(fromLive?.qty, rootTolPct) / count);
      const each = Math.min(Math.max(0, Math.floor(Number(qty) || 0)), maxEach);
      setQty(each > 0 ? String(each) : "");
      setLines((prev) => prev.map((L) => ({ ...L, qty: each })));
    }
  }, [binCount, fromLive?.qty, qty, rootTolPct]);

  const changeEqualQty = useCallback((value) => {
    if (value === "") {
      setQty("");
      if (splitMode === "equal") setLines((prev) => prev.map((L) => ({ ...L, qty: 0 })));
      return;
    }
    const source = rootCardMaxQty(fromLive?.qty, rootTolPct);
    const count = toRoot ? 1 : Math.max(1, Number(binCount) || 1);
    const maxEach = Math.floor(source / count);
    let each = Math.max(0, Math.floor(Number(value) || 0));
    if (each > maxEach) {
      each = maxEach;
      toast.error(`Only ${source} is available. Qty cannot be more than that.`);
    }
    setQty(String(each));
    if (!toRoot && splitMode === "equal") setLines((prev) => prev.map((L) => ({ ...L, qty: each })));
  }, [binCount, fromLive?.qty, splitMode, toRoot, rootTolPct]);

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
      } else if (action === "transfer") {
        res = await binManageService.batch({
          type: "transfer",
          remark: remark || null,
          lines,
        });
      } else if (action === "relieve" || action === "handover" || action === "complete") {
        res = await binManageService.batch({
          type: action,
          remark: remark || null,
          lines: lines.map((L) => ({ end_bin: L.end_bin, code: L.code })),
        });
      } else {
        res = await binManageService.batch({
          type: action,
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
    canSubmit,
    editData,
    embedded,
    hydrating,
    isEdit,
    lines,
    onSuccess,
    remark,
    saving,
  ]);

  useEffect(() => {
    if (!embedded) return;
    if (readOnly) {
      onBind?.({ submit: () => {}, clear: () => {}, canSubmit: false, saving: hydrating });
      return;
    }
    onBind?.({ submit, clear, canSubmit: canSubmit && !hydrating, saving: saving || hydrating });
  }, [embedded, onBind, submit, clear, canSubmit, saving, hydrating, readOnly]);

  const hero = (() => {
    if (isEdit) return { title: "Edit", sub: "", tone: "slate", Icon: Package };
    if (isAssign) {
      if (fromLive?.id) return { title: "Scan bin", sub: `${fromLive.code} → scan an empty bin`, tone: "sky", Icon: Link2 };
      return { title: "Scan Root Card", sub: "Root Card without a bin, then an empty bin — repeat, then one submit.", tone: "sky", Icon: Link2 };
    }
    if (action === "location") {
      if (binLive?.id && !locationLive?.location_id) {
        return { title: "Scan location", sub: `${binLive.code} → scan its location`, tone: "amber", Icon: MapPin };
      }
      return { title: "Scan Root Card", sub: "Scan Root Card, then location — repeat, then one submit.", tone: "amber", Icon: Package };
    }
    if (action === "relieve") {
      return { title: "Scan Root Cards", sub: "Scan Root Cards to remove them from their bins. Quantity stays on the Root Card.", tone: "emerald", Icon: Inbox };
    }
    if (action === "handover") {
      return { title: "Scan Root Cards", sub: "Scan Root Cards to hand over to the next process, stage or machine, then submit.", tone: "sky", Icon: Package };
    }
    if (action === "complete") {
      return { title: "Scan Root Cards", sub: "Scan Root Cards to complete and free their bins, then submit.", tone: "emerald", Icon: Inbox };
    }
    if (action === "transfer") {
      if (!fromLive?.id) return { title: "1. Scan Root Card", sub: "Qty will move from this Root Card", tone: "indigo", Icon: Package };
      if (toBin && Number(fromLive.qty) > 0 && !(Number(binCount) > 0)) return { title: "2. How many bins?", sub: `This Root Card has ${fromLive.qty}`, tone: "indigo", Icon: ArrowRightLeft };
      if (toBin && Number(fromLive.qty) > 0 && lines.length < Number(binCount)) {
        return { title: `2. Select bin ${lines.length + 1} of ${binCount}`, sub: "Scan or choose an empty bin", tone: "indigo", Icon: ArrowRightLeft };
      }
      if (toBin && Number(fromLive.qty) > 0 && lines.some((L) => !(Number(L.qty) > 0))) {
        return { title: "3. Enter qty", sub: splitMode === "equal" ? `Same qty on all ${binCount} bins` : "Type qty next to each bin", tone: "indigo", Icon: ArrowRightLeft };
      }
      if (toBin && Number(fromLive.qty) > 0) {
        const used = lines.reduce((s, L) => s + (Number(L.qty) || 0), 0);
        return { title: "Ready to submit", sub: `${binCount} bins · total ${used} of ${fromLive.qty}`, tone: "indigo", Icon: ArrowRightLeft };
      }
      if (toRoot && binLive?.id) return { title: "3. Enter qty", sub: `${binLive.code} · then Add`, tone: "indigo", Icon: ArrowRightLeft };
      if (toRoot) return { title: "2. Scan destination Root Card", sub: `Same job card, MRN and lot as ${fromLive.code}`, tone: "indigo", Icon: ArrowRightLeft };
      return { title: "2. Scan empty bin", sub: `Place ${fromLive.code} on one empty bin`, tone: "indigo", Icon: ArrowRightLeft };
    }
    return { title: "Scan", sub: "", tone: "slate", Icon: Package };
  })();

  const scanPrompt = isAssign
    ? fromLive?.id ? "Bin" : "Root Card"
    : action === "transfer" && !fromLive?.id
      ? "Root Card"
      : action === "transfer"
        ? toRoot ? "Destination Root Card" : `Empty bin ${lines.length + 1} of ${binCount || "?"}`
        : action === "location" && binLive?.id && !locationLive?.location_id
          ? "Location"
          : "Root Card";

  const showScanRow =
    !hydrating &&
    !readOnly &&
    (isAssign || action === "transfer" || action === "location" || action === "relieve" || action === "handover" || action === "complete") &&
    !(toBin && fromLive?.id && Number(fromLive.qty) > 0 && (!(Number(binCount) > 0) || lines.length >= Number(binCount)));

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
          transferTo={transferTo}
          splitMode={splitMode}
          setSplitMode={changeSplitMode}
          binCount={binCount}
          setBinCount={changeBinCount}
          qty={qty}
          setQty={action === "transfer" ? changeEqualQty : setQty}
          addTransferLine={addTransferLine}
          showScanRow={showScanRow}
          scanPrompt={scanPrompt}
          open={open}
          hydrating={hydrating}
          processScan={processSimpleBinScan}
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
