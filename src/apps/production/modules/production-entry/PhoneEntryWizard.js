"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { ArrowLeft, CameraOff, Check, Loader2, QrCode, ScanLine } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import Snackbar from "@/ui/primitives/Snackbar";
import { toHm, addDaysYmd } from "@/ui/common/date/DateTimePicker";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
import { playScanSuccessBeep, prepareQrScanSession } from "@/platform/utils/global/scanFeedback";
import { SCAN_SNACK_MSG, useScanSnackbarActions } from "@/platform/utils/global";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { jobCardService } from "@/apps/production/lib/services/jobCard";
import { entryService } from "@/apps/production/lib/services/entry";
import { parseBinScanForApi } from "@/apps/production/lib/helpers/binHelper";
import { PROCESS_STAGE, stageMeta } from "@/apps/engineering/modules/process-master/processStages";
import { binModeForStage, binModeLabel, calcTargetQty, deriveQtyFields, qtyOrZero, resolveMachineFromScan } from "./phoneEntryHelpers";
import {
  applySplitQtyToBins,
  assertBinFreeForJc,
  assertEntryBinQtys,
  assertStartBinHasQty,
  buildProdEntryBinFlow,
  entryBinQtyMismatch,
  formatEntryBinField,
  primaryBinOkSum,
} from "./entryBinLedger";

const MODULE = "production_entry";
const SCANNER_ID = "phone-prod-entry-scanner";
const INITIAL_SNACK = { open: false, variant: "info", title: "", message: "", duration: 4000 };
const STEPS = ["shift", "machine", "jc", "bins", "qty"];

const toTsSql = (day, hm) => {
  const d = String(day || "").slice(0, 10);
  const t = toHm(hm);
  return d && t ? `${d} ${t}:00` : null;
};

const today = () => dayjs().format("YYYY-MM-DD");

const shiftOpsToList = (data) => {
  const segs = Array.isArray(data?.segments)
    ? data.segments
    : Array.isArray(data?.operators)
      ? data.operators
      : data && (data.e || data.emp_code)
        ? [data]
        : [];
  const ops = [];
  const seen = new Set();
  for (const s of segs) {
    const codes = String(s?.e || s?.emp_code || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const names = String(s?.n || s?.emp_name || "")
      .split(",")
      .map((x) => x.trim());
    codes.forEach((code, i) => {
      if (seen.has(code)) return;
      seen.add(code);
      ops.push({ emp_code: code, emp_name: names[i] || names[0] || code });
    });
  }
  return ops;
};

export default function PhoneEntryWizard({ open, onClose, onSuccess }) {
  const helper = useMemo(() => helperPerms(MODULE, "add"), []);
  const [step, setStep] = useState("shift");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [scanKind, setScanKind] = useState("machine"); // machine | start_bin | end_bin
  const [snackbar, setSnackbar] = useState(INITIAL_SNACK);

  const [shifts, setShifts] = useState([]);
  const [docdt, setDocdt] = useState(today());
  const [shiftId, setShiftId] = useState(null);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [overnight, setOvernight] = useState(false);

  const [machine, setMachine] = useState(null);
  const [jcList, setJcList] = useState([]);
  const [jc, setJc] = useState("");
  const [itemdcode, setItemdcode] = useState(null);
  const [runProc, setRunProc] = useState(null);
  const [nextProc, setNextProc] = useState(null);
  const [procStage, setProcStage] = useState(PROCESS_STAGE.MID);
  const [cavity, setCavity] = useState("");
  const [cycle, setCycle] = useState("");
  const [operatorId, setOperatorId] = useState("");
  const [operatorName, setOperatorName] = useState("");

  const [inputBins, setInputBins] = useState([]);
  const [outputBins, setOutputBins] = useState([]);
  const [linkedStarts, setLinkedStarts] = useState([]);
  const [linkedEnds, setLinkedEnds] = useState([]);
  const [linkedPairs, setLinkedPairs] = useState([]);

  const [prdQty, setPrdQty] = useState("");
  const [rejQty, setRejQty] = useState("");

  const inputRef = useRef(null);
  const busyRef = useRef(false);
  const scanRef = useRef(async () => {});
  const toastRef = useRef({});
  const prevOpen = useRef(false);
  const inputBinsRef = useRef([]);
  const outputBinsRef = useRef([]);

  const closeSnackbar = useCallback(() => setSnackbar((s) => ({ ...s, open: false })), []);
  const { showScanToast, showScanSuccess } = useScanSnackbarActions(setSnackbar, toastRef);
  const { laserScan, keyboardType, showPhoneQr } = useDeviceScanSettings();
  const showLaser = laserScan || isLaserScanEnabled();

  const selectedShift = useMemo(
    () => shifts.find((s) => Number(s.id) === Number(shiftId)) || null,
    [shifts, shiftId]
  );
  const shiftHours = Number(selectedShift?.hours) || 0;
  const binMode = binModeForStage(procStage);
  const targetQty = calcTargetQty({ cavity, cycle, shiftHours });
  const qtyDerived = deriveQtyFields({ target_qty: targetQty, prd_qty: prdQty, rej_qty: rejQty });

  const reset = useCallback(() => {
    setStep("shift");
    setDocdt(today());
    setShiftId(null);
    setStartTime("");
    setEndTime("");
    setOvernight(false);
    setMachine(null);
    setJcList([]);
    setJc("");
    setItemdcode(null);
    setRunProc(null);
    setNextProc(null);
    setProcStage(PROCESS_STAGE.MID);
    setCavity("");
    setCycle("");
    setOperatorId("");
    setOperatorName("");
    setInputBins([]);
    setOutputBins([]);
    inputBinsRef.current = [];
    outputBinsRef.current = [];
    setLinkedStarts([]);
    setLinkedEnds([]);
    setLinkedPairs([]);
    setPrdQty("");
    setRejQty("");
    setCameraOn(false);
    setScanKind("machine");
    setBusy(false);
    busyRef.current = false;
  }, []);

  useEffect(() => {
    if (open && !prevOpen.current) {
      reset();
      setSnackbar(INITIAL_SNACK);
      (async () => {
        try {
          const res = await entryService.getShifts();
          const list = Array.isArray(res?.data) ? res.data : [];
          setShifts(list);
          if (list.length === 1) {
            const s = list[0];
            setShiftId(Number(s.id));
            setStartTime(toHm(s.start_time));
            setEndTime(toHm(s.end_time));
            setOvernight(!!s.overnight);
          }
        } catch {
          setShifts([]);
        }
      })();
    }
    if (!open) setCameraOn(false);
    prevOpen.current = open;
  }, [open, reset]);

  const applyShift = (id) => {
    const s = shifts.find((x) => Number(x.id) === Number(id));
    setShiftId(Number(id) || null);
    if (!s) return;
    setStartTime(toHm(s.start_time));
    setEndTime(toHm(s.end_time));
    setOvernight(!!s.overnight);
  };

  const loadPlanContext = async (macRow, jcNo) => {
    const planRes = await entryService.getJcPlan(jcNo);
    const plan = Array.isArray(planRes?.data) ? planRes.data : [];
    const mac = Number(macRow.maccode);
    const line = plan.find((r) => Number(r.maccode) === mac) || null;
    const run = Number(line?.proccode) || Number(macRow.macproccode) || null;
    const stageNo = Number(line?.stage_no);
    const next = Number.isFinite(stageNo)
      ? Number(plan.find((r) => Number(r.stage_no) === stageNo + 1)?.proccode) || null
      : null;

    let stage = PROCESS_STAGE.MID;
    if (run > 0) {
      try {
        const proc = (await processMasterService.getViewById(run, helper))?.data;
        stage = Number(proc?.stage) || PROCESS_STAGE.MID;
      } catch {
        /* keep MID */
      }
    }

    let item = null;
    try {
      const reg = await jobCardService.getRegister({ ...helper, approved: true, simple: true });
      const hit = (Array.isArray(reg?.data) ? reg.data : []).find(
        (r) => String(r?.pjobcardno || "").trim() === String(jcNo)
      );
      const items = Array.isArray(hit?.items) ? hit.items : [];
      item = items.find((x) => Number(x.itemdcode) === Number(hit?.itemdcode)) || items[0] || null;
      if (!item && Number(hit?.itemdcode) > 0) item = { itemdcode: hit.itemdcode };
    } catch {
      /* optional */
    }

    let ops = [];
    try {
      const opRes = await entryService.getShiftOps({
        maccode: mac,
        date: docdt,
        shift: shiftId,
      });
      ops = shiftOpsToList(opRes?.data);
    } catch {
      ops = [];
    }

    setRunProc(run);
    setNextProc(next);
    setProcStage(stage);
    setItemdcode(Number(item?.itemdcode) || null);
    setCavity(macRow.cavity != null && macRow.cavity !== "" ? String(macRow.cavity) : "");
    setCycle(Number(macRow.maccycletime) || "");
    if (ops.length) {
      setOperatorId(ops.map((o) => o.emp_code).join(","));
      setOperatorName(ops.map((o) => o.emp_name).join(", "));
    } else {
      setOperatorId("");
      setOperatorName("");
    }
    return { stage, run, item };
  };

  const applyLinkedSetupBins = async (macRow, jcNo, stage) => {
    try {
      const res = await entryService.getLinkedBins({
        jc: String(jcNo || "").trim(),
        machine: Number(macRow?.maccode) || null,
        stage: Number(stage) || null,
      });
      const data = res?.data || {};
      const starts = Array.isArray(data.starts) ? data.starts : [];
      const ends = Array.isArray(data.ends) ? data.ends : [];
      const pairs = Array.isArray(data.pairs) ? data.pairs : [];
      setLinkedStarts(starts);
      setLinkedEnds(ends);
      setLinkedPairs(pairs);
      const mode = binModeForStage(stage);
      if (mode === "assign" && ends.length) {
        setOutputBins(ends);
        outputBinsRef.current = ends;
        showScanSuccess(`link-e-${ends[0].id}`, `Linked ${ends.length} output bin(s)`, 2000);
        setStep("qty");
        return true;
      }
      if (mode === "relieve" && starts.length) {
        setInputBins(starts);
        inputBinsRef.current = starts;
        showScanSuccess(`link-s-${starts[0].id}`, `Linked ${starts.length} input bin(s)`, 2000);
        setStep("qty");
        return true;
      }
      if (mode === "transfer" && pairs.length) {
        const ins = pairs.map((p) => p.start).filter((b) => Number(b?.id) > 0);
        const outs = pairs.map((p) => p.end).filter((b) => Number(b?.id) > 0);
        setInputBins(ins);
        setOutputBins(outs);
        inputBinsRef.current = ins;
        outputBinsRef.current = outs;
        showScanSuccess(`link-p-${pairs[0].start?.id}`, `Linked ${pairs.length} pair(s)`, 2200);
        setStep("qty");
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const afterMachineResolved = async (macRow) => {
    setMachine(macRow);
    const mac = Number(macRow.maccode);
    const jcsRes = await entryService.getJcsByMachine(mac);
    const nos = (Array.isArray(jcsRes?.data) ? jcsRes.data : [])
      .map((r) => String(r.pjobcardno || "").trim())
      .filter(Boolean);
    setJcList(nos);
    if (!nos.length) {
      toast.info("No job card linked to this machine.");
      setStep("jc");
      return;
    }
    if (nos.length === 1) {
      setJc(nos[0]);
      const ctx = await loadPlanContext(macRow, nos[0]);
      const mode = binModeForStage(ctx.stage);
      setScanKind(mode === "assign" ? "end_bin" : "start_bin");
      setInputBins([]);
      setOutputBins([]);
      inputBinsRef.current = [];
      outputBinsRef.current = [];
      setLinkedStarts([]);
      setLinkedEnds([]);
      setLinkedPairs([]);
      showScanSuccess(`mac-${mac}`, `${macRow.macno || mac} → ${nos[0]}`, 2200);
      const linked = await applyLinkedSetupBins(macRow, nos[0], ctx.stage);
      if (!linked) setStep("bins");
      return;
    }
    setJc("");
    setStep("jc");
    showScanSuccess(`mac-${mac}`, macRow.macno || String(mac), 2000);
  };

  const onPickJc = async (jcNo) => {
    if (!machine || !jcNo) return;
    setBusy(true);
    try {
      setJc(jcNo);
      const ctx = await loadPlanContext(machine, jcNo);
      const mode = binModeForStage(ctx.stage);
      setScanKind(mode === "assign" ? "end_bin" : "start_bin");
      setInputBins([]);
      setOutputBins([]);
      inputBinsRef.current = [];
      outputBinsRef.current = [];
      setLinkedStarts([]);
      setLinkedEnds([]);
      setLinkedPairs([]);
      const linked = await applyLinkedSetupBins(machine, jcNo, ctx.stage);
      if (!linked) setStep("bins");
    } catch (err) {
      toast.error(err?.message || "Failed to load job card plan.");
    } finally {
      setBusy(false);
    }
  };

  const scanBin = async (raw) => {
    const { normalizedRaw, lookupKey, valid } = parseBinScanForApi(raw);
    if (!valid) throw new Error("Invalid bin scan.");
    const res = await entryService.scanBin(lookupKey || normalizedRaw);
    if (res?.success === false) throw new Error(res?.message || "Bin scan failed.");
    const bin = res?.data;
    if (!bin?.id) throw new Error("Bin not found.");
    return bin;
  };

  const processScan = useCallback(
    async (rawInput) => {
      if (!rawInput || busyRef.current || saving) return;
      busyRef.current = true;
      setBusy(true);
      try {
        if (scanKind === "machine" || step === "machine") {
          const macRow = await resolveMachineFromScan(rawInput, helper);
          // Ensure cavity/cycle from helper by id
          let full = macRow;
          try {
            full = { ...macRow, ...((await machineMasterService.getViewById(macRow.maccode, helper))?.data || {}) };
          } catch {
            /* keep */
          }
          await afterMachineResolved(full);
          void playScanSuccessBeep();
          return;
        }

        if (step !== "bins") return;

        const bin = await scanBin(rawInput);
        if (!String(jc || "").trim()) throw new Error("Select job card first.");

        const pushUnique = (listRef, setter, row, label) => {
          const cur = listRef.current || [];
          if (cur.some((b) => Number(b.id) === Number(row.id))) {
            showScanToast("error", "dup-bin", `${row.code} already added.`, 2000);
            return null;
          }
          const next = [...cur, row];
          listRef.current = next;
          setter(next);
          showScanSuccess(`bin-${row.id}`, `${label} ${row.code}`, 2000);
          void playScanSuccessBeep();
          return next;
        };

        if (binMode === "assign") {
          assertBinFreeForJc(bin, jc, "output");
          pushUnique(outputBinsRef, setOutputBins, bin, "Output");
          return;
        }
        if (binMode === "relieve") {
          assertBinFreeForJc(bin, jc, "input");
          assertStartBinHasQty(bin);
          pushUnique(inputBinsRef, setInputBins, bin, "Input");
          return;
        }
        // transfer: Input then Output (multi)
        if (scanKind !== "end_bin") {
          assertBinFreeForJc(bin, jc, "input");
          assertStartBinHasQty(bin);
          pushUnique(inputBinsRef, setInputBins, bin, "Input");
          setScanKind("end_bin");
          return;
        }
        if ((inputBinsRef.current || []).some((b) => Number(b.id) === Number(bin.id))) {
          showScanToast("error", "same-bin", "Output bin must be different.", 2000);
          return;
        }
        assertBinFreeForJc(bin, jc, "output");
        const outs = pushUnique(outputBinsRef, setOutputBins, bin, "Output");
        if (!outs) return;
        const ins = (inputBinsRef.current || []).length;
        setScanKind(outs.length < ins ? "end_bin" : "start_bin");
      } catch (err) {
        showScanToast("error", "scan-fail", err?.message || "Scan failed.", 2400);
      } finally {
        setBusy(false);
        busyRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scanKind, step, saving, helper, binMode, jc, showScanSuccess, showScanToast]
  );

  useEffect(() => {
    scanRef.current = processScan;
  }, [processScan]);

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: cameraOn,
    elementId: SCANNER_ID,
    onDecoded: (raw) => {
      setCameraOn(false);
      void scanRef.current(raw);
    },
    fps: 15,
    qrbox: { width: 250, height: 250 },
    onCameraFailed: () => {
      showScanToast("error", "camera", SCAN_SNACK_MSG.CAMERA, 4000);
      setCameraOn(false);
    },
  });

  const binsReady =
    (binMode === "assign" && outputBins.length > 0) ||
    (binMode === "relieve" && inputBins.length > 0) ||
    (binMode === "transfer" && inputBins.length > 0 && outputBins.length === inputBins.length);
  const phoneOkQty = Number(qtyDerived.ok_qty) || 0;
  const phoneBinMismatch = entryBinQtyMismatch(binMode, inputBins, outputBins, phoneOkQty);
  const phoneBinSum = primaryBinOkSum(binMode, inputBins, outputBins);
  const hasLinkedPick =
    (binMode === "assign" && linkedEnds.length > 0) ||
    (binMode === "relieve" && linkedStarts.length > 0) ||
    (binMode === "transfer" && linkedPairs.length > 0);

  useEffect(() => {
    inputBinsRef.current = inputBins;
  }, [inputBins]);
  useEffect(() => {
    outputBinsRef.current = outputBins;
  }, [outputBins]);

  useEffect(() => {
    if (step !== "qty") return;
    const prd = qtyOrZero(prdQty);
    const rej = qtyOrZero(rejQty);
    if (prd == null || rej == null) return;
    const ok = Math.max(0, prd - rej);
    if (!(ok > 0)) return;
    if (binMode === "assign" || binMode === "transfer") {
      setOutputBins((prev) => (prev.length ? applySplitQtyToBins(prev, ok) : prev));
    }
    if (binMode === "relieve" || binMode === "transfer") {
      setInputBins((prev) => (prev.length ? applySplitQtyToBins(prev, ok) : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, binMode, prdQty, rejQty, inputBins.length, outputBins.length]);

  const canSubmitShift = Number(shiftId) >= 1 && docdt && toHm(startTime) && toHm(endTime);

  const submit = async () => {
    if (!machine?.maccode || !jc) {
      toast.error("Machine and job card required.");
      return;
    }
    if (!(Number(itemdcode) > 0)) {
      toast.error("Job card item missing.");
      return;
    }
    if (!binsReady) {
      toast.error(`Scan ${binModeLabel(binMode)}.`);
      return;
    }
    if (!String(operatorId || "").trim()) {
      toast.error("No operator on this machine/shift. Set manpower first.");
      return;
    }
    const prd = qtyOrZero(prdQty);
    const rej = qtyOrZero(rejQty);
    if (prd == null || prd < 0) {
      toast.error("Enter produce qty.");
      return;
    }
    if (targetQty > 0 && prd > targetQty) {
      toast.error("Produce cannot exceed target.");
      return;
    }
    if (rej == null || rej < 0) {
      toast.error("Enter reject qty.");
      return;
    }
    if (rej > prd) {
      toast.error("Reject cannot exceed produce.");
      return;
    }

    const startDay = String(docdt).slice(0, 10);
    const startHm = toHm(startTime);
    const endHm = toHm(endTime);
    let endDay = overnight ? addDaysYmd(startDay, 1) : startDay;
    if (startHm && endHm && endHm <= startHm && endDay === startDay) endDay = addDaysYmd(startDay, 1);

    const ok = Math.max(0, prd - rej);
    if (ok <= 0) {
      toast.error("OK qty must be greater than 0 for bin.");
      return;
    }
    try {
      assertEntryBinQtys(binMode, inputBins, outputBins, ok);
    } catch (matchErr) {
      toast.error(matchErr?.message || "Bin qty must equal OK qty.");
      return;
    }
    const loose = Math.max(0, (targetQty || 0) - prd);
    const binLabel = formatEntryBinField(binMode, inputBins, outputBins);

    let binFlow;
    try {
      binFlow = buildProdEntryBinFlow({
        okQty: ok,
        binMode,
        inputBins,
        outputBins,
        jc,
        machine: machine?.maccode,
        stage: procStage,
      });
    } catch (binErr) {
      toast.error(binErr?.message || "Bin check failed.");
      return;
    }

    setSaving(true);
    try {
      const created = await entryService.create({
        dept: 0,
        jc,
        itemdcode: Number(itemdcode),
        docdt: startDay,
        shift: Number(shiftId),
        start_dt: startDay,
        end_dt: endDay,
        shift_start: toTsSql(startDay, startHm),
        shift_end: toTsSql(endDay, endHm),
        run_proc: runProc || null,
        next_proc: nextProc || null,
        operator_id: operatorId,
        operator: operatorName || null,
        machine: Number(machine.maccode),
        cavity: cavity || null,
        cycle: cycle === "" ? null : Number(cycle),
        target_qty: targetQty || 0,
        prd_qty: prd,
        loose_qty: loose,
        rej_qty: rej,
        ok_qty: ok,
        bin: binLabel || null,
        remark: `Phone entry · ${stageMeta(procStage).label} · ${binModeLabel(binMode)}`,
        bin_flow: binFlow,
      });
      if (created?.success === false) throw new Error(created?.message || "Entry create failed.");
      if (created?.bin_ok === false) {
        throw new Error(created?.message || "Entry saved, but bin failed.");
      }

      toast.success("Production entry saved.");
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const stepIndex = STEPS.indexOf(step);
  const title =
    step === "shift"
      ? "Date & Shift"
      : step === "machine"
        ? "Scan Machine"
        : step === "jc"
          ? "Select Job Card"
          : step === "bins"
            ? `Scan ${binModeLabel(binMode)}`
            : "Qty & Submit";

  const scanHint =
    scanKind === "machine"
      ? "Scan machine QR"
      : scanKind === "start_bin"
        ? "Scan Input bin"
        : "Scan Output bin";

  const footer = (
    <div className="flex items-center gap-2 w-full">
      <button
        type="button"
        disabled={saving}
        onClick={() => {
          if (step === "shift") onClose?.();
          else if (step === "machine") setStep("shift");
          else if (step === "jc") {
            setMachine(null);
            setJcList([]);
            setStep("machine");
            setScanKind("machine");
          } else if (step === "bins") {
            setInputBins([]);
            setOutputBins([]);
            inputBinsRef.current = [];
            outputBinsRef.current = [];
            if (jcList.length > 1) setStep("jc");
            else {
              setMachine(null);
              setJc("");
              setJcList([]);
              setStep("machine");
              setScanKind("machine");
            }
          } else if (step === "qty") {
            setStep("bins");
            setScanKind(binMode === "assign" ? "end_bin" : "start_bin");
          }
        }}
        className="h-11 px-4 rounded-xl border border-slate-200 text-slate-600 text-sm font-bold inline-flex items-center gap-1"
      >
        <ArrowLeft size={16} /> Back
      </button>
      <div className="flex-1" />
      {step === "shift" ? (
        <button
          type="button"
          disabled={!canSubmitShift}
          onClick={() => {
            setScanKind("machine");
            setStep("machine");
          }}
          className="h-11 px-5 rounded-xl bg-indigo-600 text-white text-sm font-bold disabled:opacity-40"
        >
          Next · Machine
        </button>
      ) : null}
      {step === "bins" && binsReady ? (
        <button
          type="button"
          onClick={() => setStep("qty")}
          className="h-11 px-5 rounded-xl bg-indigo-600 text-white text-sm font-bold"
        >
          Next · Qty
        </button>
      ) : null}
      {step === "qty" ? (
        <button
          type="button"
          disabled={saving}
          onClick={() => void submit()}
          className="h-11 px-5 rounded-xl bg-emerald-600 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          Submit
        </button>
      ) : null}
    </div>
  );

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      title="New Production Entry"
      description={`${title} · ${Math.max(1, stepIndex + 1)}/${STEPS.length}`}
      maxWidth="max-w-md"
      footer={footer}
    >
      <div className="flex flex-col gap-3 pb-2">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
          {STEPS.map((s, i) => (
            <span key={s} className={`px-1.5 py-0.5 rounded ${i === stepIndex ? "bg-indigo-100 text-indigo-700" : i < stepIndex ? "text-indigo-500" : ""}`}>
              {i + 1}
            </span>
          ))}
        </div>

        {step === "shift" ? (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase text-slate-500">Date</span>
              <input
                type="date"
                value={docdt}
                onChange={(e) => setDocdt(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase text-slate-500">Shift</span>
              <select
                value={shiftId || ""}
                onChange={(e) => applyShift(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="">Select shift…</option>
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code || s.id}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold uppercase text-slate-500">Start</span>
                <input
                  type="time"
                  value={toHm(startTime)}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold uppercase text-slate-500">End</span>
                <input
                  type="time"
                  value={toHm(endTime)}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm"
                />
              </label>
            </div>
            {overnight ? (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1.5">
                Overnight shift — end date = next day
              </p>
            ) : null}
          </div>
        ) : null}

        {step === "machine" || step === "bins" ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                {busy ? <Loader2 size={22} className="animate-spin" /> : <QrCode size={22} />}
              </div>
              <div className="min-w-0">
                <p className="text-base font-bold text-slate-900">{scanHint}</p>
                {machine ? (
                  <p className="text-[11px] text-slate-500 truncate">
                    {machine.macno} · {machine.macname || machine.label || ""}
                    {jc ? ` · JC ${jc}` : ""}
                    {runProc ? ` · ${stageMeta(procStage).label}` : ""}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400">Camera / laser / type</p>
                )}
              </div>
            </div>

            {step === "bins" ? (
              <div className="space-y-2">
                {(binMode === "transfer" || binMode === "relieve") && inputBins.length ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Input bin(s)</p>
                    {inputBins.map((b) => (
                      <p key={b.id} className="text-sm font-mono font-bold text-slate-800">
                        {b.code}
                        {Number(b.qty) > 0 ? <span className="ml-1 text-[10px] text-slate-400">stock {b.qty}</span> : null}
                      </p>
                    ))}
                  </div>
                ) : null}
                {(binMode === "transfer" || binMode === "assign") && outputBins.length ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Output bin(s)</p>
                    {outputBins.map((b) => (
                      <p key={b.id} className="text-sm font-mono font-bold text-slate-800">
                        {b.code}
                      </p>
                    ))}
                  </div>
                ) : null}
                {binMode === "transfer" ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setScanKind("start_bin")}
                      className={`h-8 px-3 rounded-lg text-[11px] font-bold ${scanKind !== "end_bin" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}
                    >
                      Scan Input
                    </button>
                    <button
                      type="button"
                      onClick={() => setScanKind("end_bin")}
                      className={`h-8 px-3 rounded-lg text-[11px] font-bold ${scanKind === "end_bin" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}
                    >
                      Scan Output
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {step === "bins" && hasLinkedPick ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">Assigned bins</p>
                {binMode === "assign"
                  ? linkedEnds.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          try {
                            assertBinFreeForJc(b, jc, "output");
                          } catch (err) {
                            toast.error(err?.message || "Bin not free.");
                            return;
                          }
                          const cur = outputBinsRef.current || [];
                          if (cur.some((x) => Number(x.id) === Number(b.id))) return;
                          const next = [...cur, b];
                          outputBinsRef.current = next;
                          setOutputBins(next);
                        }}
                        className="w-full h-12 rounded-xl border border-slate-200 bg-white px-4 text-left font-mono font-bold text-slate-800"
                      >
                        {b.code}
                      </button>
                    ))
                  : null}
                {binMode === "relieve"
                  ? linkedStarts.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          try {
                            assertBinFreeForJc(b, jc, "input");
                            assertStartBinHasQty(b);
                          } catch (err) {
                            toast.error(err?.message || "Bin not free.");
                            return;
                          }
                          const cur = inputBinsRef.current || [];
                          if (cur.some((x) => Number(x.id) === Number(b.id))) return;
                          const next = [...cur, b];
                          inputBinsRef.current = next;
                          setInputBins(next);
                        }}
                        className="w-full h-12 rounded-xl border border-slate-200 bg-white px-4 text-left font-mono font-bold text-slate-800"
                      >
                        {b.code}
                      </button>
                    ))
                  : null}
                {binMode === "transfer"
                  ? linkedPairs.map((p, idx) => (
                      <button
                        key={`${p.start?.id}-${p.end?.id}-${idx}`}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          try {
                            if (p.start?.id) assertBinFreeForJc(p.start, jc, "input");
                            if (p.end?.id) assertBinFreeForJc(p.end, jc, "output");
                          } catch (err) {
                            toast.error(err?.message || "Bin not free.");
                            return;
                          }
                          if (p.start?.id) {
                            const cur = inputBinsRef.current || [];
                            if (!cur.some((x) => Number(x.id) === Number(p.start.id))) {
                              const next = [...cur, p.start];
                              inputBinsRef.current = next;
                              setInputBins(next);
                            }
                          }
                          if (p.end?.id) {
                            const cur = outputBinsRef.current || [];
                            if (!cur.some((x) => Number(x.id) === Number(p.end.id))) {
                              const next = [...cur, p.end];
                              outputBinsRef.current = next;
                              setOutputBins(next);
                            }
                          }
                        }}
                        className="w-full h-12 rounded-xl border border-slate-200 bg-white px-4 text-left font-mono font-bold text-slate-800"
                      >
                        {p.start?.code} → {p.end?.code}
                      </button>
                    ))
                  : null}
              </div>
            ) : null}

            {step === "machine" || step === "bins" ? (
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1.5">
                  {showLaser && (
                    <LaserScanField
                      active={open && showLaser && !saving && (step === "machine" || step === "bins")}
                      onScanned={(v) => void processScan(v)}
                      keyboardInputRef={inputRef}
                      requireArmButton={false}
                    />
                  )}
                  {keyboardType && (
                    <div className="relative">
                      <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400" />
                      <ScanEnterInput
                        ref={inputRef}
                        placeholder={scanHint}
                        onEnter={(v) => void processScan(v)}
                        className="w-full h-11 pl-10 pr-4 bg-white border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
                    disabled={saving || busy}
                    onClick={() => {
                      prepareQrScanSession();
                      setCameraOn(true);
                    }}
                    className="h-11 w-11 shrink-0 rounded-xl bg-slate-900 text-white flex items-center justify-center"
                    title="Camera QR"
                  >
                    <QrCode size={18} />
                  </button>
                ) : (
                  <span className="h-11 w-11 shrink-0 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                    <CameraOff size={16} />
                  </span>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {step === "jc" ? (
          <div className="space-y-2">
            <p className="text-[12px] text-slate-600">
              Machine <span className="font-bold">{machine?.macno}</span> — pick one job card
            </p>
            {jcList.length ? (
              jcList.map((no) => (
                <button
                  key={no}
                  type="button"
                  disabled={busy}
                  onClick={() => void onPickJc(no)}
                  className="w-full h-12 rounded-xl border border-slate-200 bg-white px-4 text-left font-mono font-bold text-slate-800 hover:border-indigo-400 hover:bg-indigo-50"
                >
                  {no}
                </button>
              ))
            ) : (
              <p className="text-sm text-slate-400">No job cards for this machine.</p>
            )}
          </div>
        ) : null}

        {step === "qty" ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
              <p>
                <span className="font-bold text-slate-800">{jc}</span> · {machine?.macno} ·{" "}
                {stageMeta(procStage).label}
              </p>
              {(binMode === "transfer" || binMode === "relieve") && inputBins.length ? (
                <div className="space-y-1">
                  <p className="font-bold text-slate-500 uppercase text-[10px]">Input</p>
                  {inputBins.map((b, idx) => (
                    <div key={b.id} className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase text-slate-400 w-12 shrink-0">Bin {idx + 1}</span>
                      <span className="flex-1 font-mono font-semibold text-slate-800">{b.code}</span>
                      <input
                        type="number"
                        min={0}
                        value={b.ok_qty ?? ""}
                        onChange={(e) => {
                          const n = Math.max(0, Math.floor(Number(e.target.value) || 0));
                          setInputBins((prev) => prev.map((x) => (Number(x.id) === Number(b.id) ? { ...x, ok_qty: n } : x)));
                        }}
                        className="w-20 h-8 rounded-lg border border-slate-200 px-2 text-sm font-mono"
                      />
                    </div>
                  ))}
                </div>
              ) : null}
              {(binMode === "transfer" || binMode === "assign") && outputBins.length ? (
                <div className="space-y-1">
                  <p className="font-bold text-slate-500 uppercase text-[10px]">Output</p>
                  {outputBins.map((b, idx) => (
                    <div key={b.id} className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase text-slate-400 w-12 shrink-0">Bin {idx + 1}</span>
                      <span className="flex-1 font-mono font-semibold text-slate-800">{b.code}</span>
                      <input
                        type="number"
                        min={0}
                        value={b.ok_qty ?? ""}
                        onChange={(e) => {
                          const n = Math.max(0, Math.floor(Number(e.target.value) || 0));
                          setOutputBins((prev) => prev.map((x) => (Number(x.id) === Number(b.id) ? { ...x, ok_qty: n } : x)));
                        }}
                        className="w-20 h-8 rounded-lg border border-slate-200 px-2 text-sm font-mono"
                      />
                    </div>
                  ))}
                </div>
              ) : null}
              {phoneOkQty > 0 ? (
                <p className={`font-semibold ${phoneBinMismatch ? "text-rose-600" : "text-emerald-700"}`}>
                  Bin total {phoneBinSum} / OK {phoneOkQty}
                  {phoneBinMismatch ? " — must match exactly" : " ✓"}
                </p>
              ) : null}
              {operatorName ? <p>Ops: {operatorName}</p> : null}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold uppercase text-slate-500">Target</span>
                <input
                  type="number"
                  readOnly
                  value={qtyDerived.target_qty}
                  className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm bg-slate-50"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold uppercase text-slate-500">Produce *</span>
                <input
                  type="number"
                  value={prdQty}
                  onChange={(e) => setPrdQty(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold uppercase text-slate-500">Reject *</span>
                <input
                  type="number"
                  value={rejQty}
                  onChange={(e) => setRejQty(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold uppercase text-slate-500">OK / Loose</span>
                <input
                  type="text"
                  readOnly
                  value={`${qtyDerived.ok_qty ?? "—"} / ${qtyDerived.loose_qty ?? "—"}`}
                  className="w-full h-11 rounded-xl border border-slate-200 px-3 text-sm bg-slate-50"
                />
              </label>
            </div>
          </div>
        ) : null}
      </div>

      <QrScannerOverlay
        open={cameraOn}
        onClose={() => setCameraOn(false)}
        readerId={SCANNER_ID}
        hint={scanHint}
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
        allowDesktop
      />
      <Snackbar
        open={snackbar.open}
        variant={snackbar.variant}
        title={snackbar.title}
        message={snackbar.message}
        duration={snackbar.duration}
        onClose={closeSnackbar}
      />
    </Drawer>
  );
}
