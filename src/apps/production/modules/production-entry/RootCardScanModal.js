"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Printer, X } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import SmartSelectInput from "@/ui/common/forms/SmartSelectInput";
import { FormLabel, FORM_ERROR_CLASS } from "@/ui/common/Constants";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY } from "@/apps/production/lib/helpers/masterListUi";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { useInputSettings } from "@/platform/hooks/input/useInputSettings";
import { isMobileDevice } from "@/platform/utils/pwa/pwa";
import { prepareQrScanSession, unlockScanAudio } from "@/platform/utils/global/scanFeedback";
import { printFromBackendHtml } from "@/apps/ims/lib/utils/printHtmlDocument";
import { entryService } from "@/apps/production/lib/services/entry";
import { binManageService } from "@/apps/production/lib/services/binManage";
import RootCardReference from "./RootCardReference";

const READER_ID = "root-card-scan-qr";
const EMPTY = { machine: "", jc: "", coil_uid: "", bin_id: "" };
const str = (v) => (v == null ? "" : String(v));
const ONE_NO_BIN_MSG = "This job card already has a Root Card without a bin. Select a bin.";

/**
 * Generate Root Card — shared by In-Process Request and Bin Management.
 * Start with an RM coil or previous Root Card. Machine and job card stay hidden until a scan fills them.
 * Phone: scan only. Desktop follows Production Entry input settings after that first scan.
 */
export default function RootCardScanModal({ open, onClose, onBack, editId = null, onUpdated }) {
  const editing = editId != null;
  const [editCard, setEditCard] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [machines, setMachines] = useState([]);
  const [jcs, setJcs] = useState([]);
  const [bins, setBins] = useState([]);
  const [showErrors, setShowErrors] = useState(false);
  const [saved, setSaved] = useState(null);
  const [isPhone, setIsPhone] = useState(false);
  const [context, setContext] = useState(null);
  // Previous Root Card used to create the Root Card of the next process.
  const [source, setSource] = useState(null);
  const [roots, setRoots] = useState([]);
  const [startCoils, setStartCoils] = useState([]);
  const busyRef = useRef(false);
  const inputSettings = useInputSettings({ enabled: open });
  const canPick = inputSettings.enableDropdown || inputSettings.enableType;
  const machinesOf = (jc) => (jcs.find((r) => r.pjobcardno === jc)?.machines || []).map(str);

  useEffect(() => {
    if (!open) return;
    void unlockScanAudio().catch(() => {});
    let cancelled = false;
    // Editing shows all saved fields on both phone and desktop.
    setIsPhone(!editing && isMobileDevice());
    setForm(EMPTY);
    setEditCard(null);
    setSaved(null);
    setContext(null);
    setSource(null);
    setShowErrors(false);
    Promise.all([
      entryService.getRootCardOptions(),
      editing ? binManageService.getRootCard(editId) : null,
    ])
      .then(([res, existing]) => {
        if (cancelled) return;
        const card = existing?.data || null;
        const machineList = res?.machines || [];
        const binList = res?.bins || [];
        setRoots(res?.roots || []);
        setStartCoils(res?.coils || []);
        setMachines(card?.maccode && !machineList.some((m) => String(m.maccode) === String(card.maccode))
          ? [...machineList, { maccode: card.maccode, macname: card.macname, macno: card.macno }]
          : machineList);
        setBins(card?.binid && !binList.some((b) => String(b.id) === String(card.binid))
          ? [...binList, { id: card.binid, code: card.bin_code }]
          : binList);
        if (card) {
          setEditCard(card);
          setForm({
            machine: str(card.maccode),
            jc: card.pjobcardno || "",
            coil_uid: card.mrnuid ? "saved" : "",
            bin_id: str(card.binid),
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(err?.message || "Could not load machines and bins.");
        if (editing) onClose();
      });
    return () => { cancelled = true; };
    // Load once when the drawer opens or the edited Root Card changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editId, editing]);

  // Load running job cards, filtered by the selected machine as in Production Entry.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setJcs([]);
    entryService.getRootCardOptions(form.machine ? { machine: Number(form.machine) } : { running: true })
      .then((res) => {
        if (cancelled) return;
        let list = res?.jcs || [];
        // Keep the saved job card and machine available when editing an older Root Card.
        if (editCard?.pjobcardno && (!form.machine || String(editCard.maccode) === String(form.machine))) {
          const existing = list.find((r) => r.pjobcardno === editCard.pjobcardno);
          if (!existing) {
            list = [...list, {
              pjobcardno: editCard.pjobcardno,
              machines: editCard.maccode != null ? [Number(editCard.maccode)] : [],
            }];
          } else if (editCard.maccode != null && !existing.machines.some((m) => Number(m) === Number(editCard.maccode))) {
            list = list.map((r) => r === existing ? { ...r, machines: [...r.machines, Number(editCard.maccode)] } : r);
          }
        }
        setJcs(list);
        if (form.machine) {
          setForm((prev) => {
            if (prev.jc && list.some((r) => r.pjobcardno === prev.jc)) return prev;
            const jc = list.length === 1 ? list[0].pjobcardno : "";
            return { ...prev, jc, coil_uid: "" };
          });
        }
      })
      .catch((err) => { if (!cancelled) toast.error(err?.message || "Could not load job cards."); });
    return () => { cancelled = true; };
  }, [open, form.machine, editCard]);

  // Loads the process, RM coils and existing Root Cards for the selected machine and job card.
  const contextKey = open && (form.machine || form.jc) ? `${form.machine}|${form.jc}|${saved?.docno || ""}` : "";
  useEffect(() => {
    if (!contextKey) return;
    let cancelled = false;
    entryService.getRootCardContext({ machine: Number(form.machine) || null, jc: form.jc || null, exclude_root: editId })
      .then((res) => { if (!cancelled) setContext({ ...res, key: contextKey }); })
      .catch((err) => {
        if (cancelled) return;
        setContext({ key: contextKey, failed: true, cards: [] });
        toast.error(err?.message || "Could not load Root Card details.");
      });
    return () => { cancelled = true; };
  }, [contextKey, form.machine, form.jc, editId]);
  const ctx = contextKey && context?.key === contextKey ? context : null;

  // RM is shown only for processes that use RM in Process Master.
  const sameCard = Boolean(editCard) && editCard.pjobcardno === form.jc && str(editCard.maccode) === form.machine;
  const showRm = Boolean(ctx?.rm) && !source?.mrnuid;
  // A Root Card that already has no current bin can stay that way. A new card cannot add another No bin when the setting is on.
  const cardStaysNoBin = editing && editCard && !editCard.binid && editCard.pjobcardno === form.jc;
  const binRequiredForNoBinLimit = Boolean(!saved && !cardStaysNoBin && ctx?.one_no_bin && ctx?.no_bin_card);
  const rmRequired = showRm && !(sameCard && !editCard.mrnuid);
  // Desktop starts from an RM coil or a previous Root Card. Machine and job card stay off the first screen.
  const startOpen = !editing && !source && !form.machine && !form.jc;
  const showRmStart = !isPhone && !editing && !source?.mrnuid && !showRm && (
    (canPick && startOpen) || (Boolean(form.coil_uid) && form.coil_uid !== "saved" && !ctx)
  );
  const showPrevRoot = !isPhone && !editing && !source && canPick && startOpen;

  // A coil scanned for a process without RM is not used.
  const ignoredRm = Boolean(ctx && !ctx.failed && form.machine && form.jc && !showRm && !source?.mrnuid && form.coil_uid && form.coil_uid !== "saved");

  const close = () => {
    if (busyRef.current) return;
    setCameraOpen(false);
    onClose();
  };

  const printCard = (res) => {
    if (!res?.html) toast.error("Root Card saved. Scan its UID to print it again.");
    else if (!printFromBackendHtml(res.html, { title: res.print_title || "ROOT CARD" })) toast.error("Could not open the Root Card.");
  };

  const changeField = (key, val) => {
    const next = str(val);
    if (form[key] === next) return;
    if (source && (source.error || key === "jc" || (key === "machine" && !source.machines.map(str).includes(next)))) setSource(null);
    // Either field can be selected first; fill the other when there is only one match.
    if (key === "jc") {
      let machine = form.machine;
      if (next && !machine) {
        const available = machinesOf(next);
        if (available.length === 1) machine = available[0];
        else toast.info(available.length ? "Multiple machines found. Select one." : "No active machine on this job card.");
      }
      setForm((prev) => ({ ...prev, jc: next, machine, coil_uid: "" }));
      return;
    }
    // Keep the job card and RM when switching to another machine of the same job card.
    const dropJc = key === "machine" && (form.machine || !next) && !(next && machinesOf(form.jc).includes(next));
    setForm((prev) => ({ ...prev, [key]: next, ...(dropJc ? { jc: "", coil_uid: "" } : {}) }));
  };

  /** Apply a scanned machine, job card, RM coil or bin to the form. */
  const fillFromScan = (f) => {
    const prev = saved ? { ...form, coil_uid: "" } : form;
    setSaved(null);
    if (f.bin_id) return setForm({ ...prev, bin_id: str(f.bin_id) });

    if (source) {
      // Keep the previous Root Card while the next-process machine or the same job card's coil is scanned.
      if (!f.jc && source.machines.map(str).includes(str(f.machine))) return setForm({ ...prev, machine: str(f.machine) });
      if (!source.error && f.coil_uid && f.jc === source.jc) return setForm({ ...prev, coil_uid: str(f.coil_uid) });
      setSource(null);
      return setForm({ ...EMPTY, bin_id: prev.bin_id, machine: str(f.machine), jc: f.jc || "", coil_uid: str(f.coil_uid) });
    }

    const machine = str(f.machine) || ((f.machines || []).map(str).includes(prev.machine) ? prev.machine : "");
    if (!f.jc) {
      if (prev.jc && (!prev.machine || machinesOf(prev.jc).includes(machine))) return setForm({ ...prev, machine });
      // Rescanning the same machine does not reload its job cards.
      const jc = machine && machine === prev.machine && jcs.length === 1 ? jcs[0].pjobcardno : "";
      return setForm({ ...prev, machine, jc, coil_uid: "" });
    }
    const sameJob = f.jc === prev.jc;
    setForm({
      ...prev,
      jc: f.jc,
      machine: f.coil_uid && sameJob ? prev.machine || machine : machine,
      coil_uid: str(f.coil_uid) || (sameJob ? prev.coil_uid : ""),
    });
  };

  const run = async (task, fallback) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await task();
    } catch (err) {
      toast.error(err?.message || fallback);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const reprint = (code) => run(async () => printCard(await entryService.scanRouteCard({ code })), "Could not print the Root Card.");

  /** A scanned Root Card fills in its job card and the machine of its next process. */
  const fillFromSource = (s) => {
    setSaved(null);
    setShowErrors(false);
    setSource(s);
    setForm(s.error ? EMPTY : {
      ...EMPTY,
      bin_id: saved ? "" : form.bin_id,
      jc: s.jc,
      machine: s.machines.length === 1 ? str(s.machines[0]) : "",
    });
  };

  const onScan = (code) => {
    if (!str(code).trim()) return;
    return run(async () => {
      const res = await entryService.scanRouteCard({ code, exclude_root: editId, next_stage: !editing });
      if (res?.source) fillFromSource(res.source);
      else if (res?.fill) fillFromScan(res.fill);
      else if (editing) toast.info("This is a saved Root Card. Scan a machine, job card, RM coil or bin to edit.");
      else printCard(res);
    }, "Could not open the Root Card.");
  };

  const save = () => {
    if (busyRef.current || (editing && !editCard)) return;
    setShowErrors(true);
    if (!form.machine || !form.jc) return toast.error("Select a machine and a job card.");
    if (!ctx) return toast.info("Process details are still loading. Please try again.");
    if (ctx.failed) return toast.error("Could not load the process details. Select the machine or job card again.");
    if (rmRequired && !form.coil_uid) return toast.error(`RM coil is required for ${ctx.process}.`);
    if (!form.bin_id && binRequiredForNoBinLimit) return toast.error(ONE_NO_BIN_MSG);

    return run(async () => {
      const coil = showRm ? form.coil_uid : "";
      const body = {
        machine: Number(form.machine),
        jc: form.jc,
        coil_uid: coil === "saved" ? coil : Number(coil) || null,
        bin_id: Number(form.bin_id) || null,
      };
      if (editing) {
        const res = (await binManageService.updateRootCard({ ...body, docno: editId }))?.data;
        toast.success(res?.doccode !== editCard.doccode ? `Root Card updated to ${res.doccode}. Print it again.` : "Root Card updated.");
        onUpdated?.();
      } else {
        const res = await entryService.createRootCard({ ...body, from_root: source?.docno || null });
        setSource(null);
        setSaved(res);
        toast.success(`Root Card ${res.root_card_uid || `#${res.docno}`} created.`);
        onUpdated?.();
        printCard(res);
      }
    }, editing ? "Could not update the Root Card." : "Could not create the Root Card.");
  };

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: cameraOpen,
    elementId: READER_ID,
    onDecoded: (text) => {
      setCameraOpen(false);
      onScan(text);
    },
    fps: 15,
    qrbox: { width: 250, height: 250 },
    onCameraFailed: () => {
      setCameraOpen(false);
      toast.error("Camera could not start.");
    },
  });

  const toggleCamera = async () => {
    if (cameraOpen) {
      setCameraOpen(false);
      return;
    }
    const prep = await prepareQrScanSession();
    if (!prep?.cameraOk) {
      toast.error(prep?.cameraDenied ? "Camera permission denied." : "Camera could not start.");
      return;
    }
    setCameraOpen(true);
  };

  const coilOption = (c) => ({
    id: str(c.coil_uid),
    label: `${c.coil_no_uid || c.coil_uid} · MRN ${c.mrn_uid} · ${c.qty} kg${c.status === "consumed" ? " · consumed" : ""}`,
    aliases: [c.coil_no_uid],
  });
  const coils = (showRm ? (ctx?.coils || []) : startCoils).map(coilOption);
  if (editCard?.mrnuid && editCard.pjobcardno === form.jc) {
    coils.unshift({ id: "saved", label: `MRN ${editCard.mrnuid}` });
  }
  const pickCoil = (id) => {
    const coil = coils.find((c) => c.id === str(id));
    // A start coil fills the job card and machine through the same scan used for a typed coil.
    if ((!form.jc || !form.machine) && (coil?.aliases?.[0] || id)) return void onScan(coil?.aliases?.[0] || id);
    changeField("coil_uid", id);
  };

  const fields = [
    // Machine and Job Card stay hidden until an RM coil, previous Root Card, or machine scan fills them.
    {
      key: "machine", label: "Machine", required: true, placeholder: "Select machine…",
      options: machines
        // A selected job card limits the list to the machines running that job card.
        .filter((m) => (source && !source.error ? source.machines.map(str).includes(str(m.maccode))
          : !form.jc || machinesOf(form.jc).includes(str(m.maccode))))
        .map((m) => ({
          id: String(m.maccode),
          label: String(m.macname || m.macno || m.maccode),
          aliases: [m.macname, m.macno],
        })),
    },
    {
      key: "jc", label: "Job Card", required: true, placeholder: "Search running job card…",
      options: jcs.map((jc) => ({
        id: String(jc.pjobcardno),
        label: jc.item_code ? `${jc.pjobcardno} (${jc.item_code})` : String(jc.pjobcardno),
        item_desc: jc.item_desc || "",
        is_last_completed: jc.is_last_completed,
        aliases: [jc.pjobcardno, String(jc.pjobcardno).replace(/^JC[\s-]*/i, "")],
      })),
    },
    ...((showRm || showRmStart) ? [{
      key: "coil_uid", label: "RM Coil", required: rmRequired,
      placeholder: coils.length ? "Select or scan RM coil…" : "No RM coil found",
      options: coils,
    }] : []),
    {
      key: "bin_id",
      label: binRequiredForNoBinLimit ? "Bin" : "Bin (optional)",
      required: binRequiredForNoBinLimit,
      placeholder: "Select or scan bin…",
      options: bins.map((b) => ({ id: String(b.id), label: String(b.code) })),
    },
  ];

  // Phone shows only scanned values. Desktop shows Machine after a job card, Job Card after a machine,
  // and Bin only after a machine.
  const visible = fields.filter((f) => {
    if (editing) return true;
    if (isPhone) return Boolean(form[f.key]);
    if (f.key === "machine") return Boolean(form.machine || form.jc);
    if (f.key === "jc") return Boolean(form.jc || form.machine);
    if (f.key === "bin_id") return Boolean(form.machine || form.bin_id);
    return true;
  });
  const item = jcs.find((r) => r.pjobcardno === form.jc);
  const showFieldGrid = visible.length > 0 || showPrevRoot;
  const needsBinForNoBinLimit = Boolean(binRequiredForNoBinLimit && !form.bin_id);

  const renderField = (f) => {
    const selected = f.options.find((o) => o.id === form[f.key]);
    // Phone shows scanned values only. Desktop follows the Production Entry dropdown setting.
    const showPicker = !isPhone;
    const showSelected = Boolean(form[f.key]) && (!showPicker || !inputSettings.enableDropdown);
    const error = showErrors && f.required && !form[f.key]
      ? (f.key === "bin_id" && binRequiredForNoBinLimit ? ONE_NO_BIN_MSG : `${f.label} is required.`)
      : "";
    return (
      <div key={f.key} className="space-y-1 min-w-0">
        {showSelected ? (
          <>
            <FormLabel required={f.required}>{f.label}</FormLabel>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-sm font-mono font-bold text-slate-800 truncate">{selected?.label || form[f.key]}</p>
              <button
                type="button"
                disabled={busy}
                className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold uppercase text-rose-500"
                onClick={() => changeField(f.key, null)}
              >
                <X size={12} /> Clear
              </button>
            </div>
          </>
        ) : null}
        {showPicker ? (
          canPick || !inputSettings.enableLaser ? (
            <SmartSelectInput
              label={showSelected ? "" : f.label}
              required={f.required}
              disabled={busy}
              placeholder={inputSettings.enableDropdown ? f.placeholder : `Type ${f.label.toLowerCase()} and press Enter…`}
              value={form[f.key] || null}
              dataKey="id"
              labelKey="label"
              subLabelKey={f.key === "jc" ? "item_desc" : ""}
              getOptionStyle={(o) => o?.is_last_completed
                ? { backgroundColor: "#ecfdf5", boxShadow: "inset 3px 0 0 0 #10b981" }
                : undefined}
              labelOnlyDisplay
              preserveApiOrder
              enableDropdown={inputSettings.enableDropdown}
              enableType={inputSettings.enableType}
              enableLaser={inputSettings.enableLaser}
              fetchService={async ({ search = "" } = {}) => {
                const q = String(search || "").trim().toLowerCase();
                const data = f.options.filter((o) =>
                  [o.label, o.item_desc, ...(o.aliases || [])].some((v) => String(v || "").toLowerCase().includes(q))
                );
                return { data, total: data.length };
              }}
              getByIdService={async (id) => f.options.find((o) => o.id === String(id)) || { id: String(id), label: String(id) }}
              onSelect={(id) => (f.key === "coil_uid" ? pickCoil(id) : changeField(f.key, id))}
              onEnterCode={(code) => {
                const q = String(code).trim().toLowerCase();
                const matches = f.options.filter((o) =>
                  [o.label, ...(o.aliases || [])].some((v) => v != null && String(v).trim().toLowerCase() === q)
                );
                // QR codes and saved Root Card UIDs use the general scan handler.
                if (matches.length === 1) {
                  if (f.key === "coil_uid") pickCoil(matches[0].id);
                  else changeField(f.key, matches[0].id);
                } else void onScan(code);
              }}
            />
          ) : !showSelected ? (
            <>
              <FormLabel required={f.required}>{f.label}</FormLabel>
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-400">Scan {f.label.toLowerCase()}</p>
            </>
          ) : null
        ) : null}
        {error ? <p className={FORM_ERROR_CLASS}>{error}</p> : null}
      </div>
    );
  };

  return (
    <>
      <Drawer
        isOpen={open}
        onClose={close}
        title={editing ? "Edit Root Card" : "Generate Root Card"}
        description={
          editing ? (editCard?.doccode || "Loading...") : (
          <span className="inline-flex flex-wrap items-center gap-x-1.5 normal-case tracking-normal font-semibold">
            <span className="uppercase tracking-tight font-bold">{isPhone ? "Scan Root Card, RM coil, machine or bin" : startOpen ? "Start with an RM coil or previous Root Card" : "Create a Root Card for a running job"}</span>
            {onBack ? (
              <>
                <span className="text-slate-300 font-normal" aria-hidden>·</span>
                <button
                  type="button"
                  onClick={() => {
                    if (busyRef.current) return;
                    setCameraOpen(false);
                    onBack();
                  }}
                  className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 font-bold"
                >
                  Change flow
                </button>
              </>
            ) : null}
          </span>
          )
        }
        maxWidth={isPhone ? "max-w-lg" : "max-w-3xl"}
        bodyScrollable={false}
        footer={
          <div className={IMS_DRAWER_FOOTER_WRAP}>
            <button type="button" onClick={close} disabled={busy} className={IMS_DRAWER_BTN_CANCEL}>
              {saved ? "Close" : "Cancel"}
            </button>
            {saved ? (
              <button
                type="button"
                onClick={() => {
                  setSaved(null);
                  setForm(EMPTY);
                  setShowErrors(false);
                }}
                className={IMS_DRAWER_BTN_PRIMARY}
              >
                New Root Card
              </button>
            ) : (
              <button
                type="button"
                onClick={save}
                disabled={busy || (editing && !editCard)}
                className={IMS_DRAWER_BTN_PRIMARY}
              >
                {busy ? "Please wait..." : editing ? "Update" : "Create & Print"}
              </button>
            )}
          </div>
        }
      >
        <div className="flex h-full min-h-0 flex-1 flex-col gap-4">
          <div className={`space-y-4 ${contextKey ? (isPhone ? "max-h-[55%] min-h-0 shrink-0 overflow-y-auto" : "shrink-0") : "min-h-0 flex-1 overflow-y-auto"}`}>
          {/* One laser capture recognizes any Root Card, machine, job card, RM coil or bin. */}
          {inputSettings.enableLaser ? (
            <LaserScanField active={open && !busy} onScanned={onScan} requireArmButton={false} />
          ) : null}

          {isPhone ? (
            inputSettings.enableType || inputSettings.enableQr ? (
              <SmartSelectInput
                label="Scan: Root Card · RM coil · Machine · Bin"
                disabled={busy}
                scanning={busy}
                placeholder="Scan or type code…"
                enableDropdown={false}
                enableType={inputSettings.enableType}
                enableLaser={inputSettings.enableLaser}
                enableQr={inputSettings.enableQr}
                qrOn={cameraOpen}
                onToggleQr={toggleCamera}
                onEnterCode={onScan}
              />
            ) : (
              <p className="text-xs text-slate-500">
                {inputSettings.enableLaser ? "Scan a Root Card, RM coil, machine or bin." : "No input method is enabled. Turn on Scan in device settings."}
              </p>
            )
          ) : null}

          {saved ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <CheckCircle2 size={22} className="shrink-0 text-emerald-600" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-emerald-800">Root Card #{saved.docno} created</p>
                <p className="text-xs font-mono text-slate-700 break-all">{saved.root_card_uid}</p>
              </div>
              {saved.html ? (
                <button type="button" disabled={busy} onClick={() => void reprint(saved.root_card_uid)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                  <Printer size={14} /> Print again
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {source ? (
                <div className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${source.error ? "border-amber-200 bg-amber-50" : "border-indigo-200 bg-indigo-50"}`}>
                  <div className="min-w-0 flex-1 space-y-0.5 text-xs text-slate-700">
                    <p className="font-mono font-bold text-slate-800 break-all">{source.rootcode}</p>
                    {source.process ? (
                      <p className="text-[11px] font-semibold uppercase text-indigo-600">{source.process} → {source.next_process || "End"}</p>
                    ) : null}
                    {source.error ? <p className="text-amber-800">{source.error}</p> : source.mrnuid || source.lot != null ? (
                      <p>{[source.mrnuid && `MRN ${source.mrnuid}`, source.lot != null && `Lot ${source.lot}`].filter(Boolean).join(" · ")} will be carried to the new Root Card.</p>
                    ) : null}
                  </div>
                  <button type="button" disabled={busy} onClick={() => void reprint(source.rootcode)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
                    <Printer size={14} /> Print
                  </button>
                  <button type="button" disabled={busy} aria-label="Clear previous Root Card"
                    onClick={() => { setSource(null); setForm(EMPTY); }}
                    className="text-rose-500">
                    <X size={16} />
                  </button>
                </div>
              ) : null}

              {showFieldGrid ? (
                <div className={isPhone ? "space-y-3" : "grid grid-cols-1 sm:grid-cols-2 gap-4 items-start"}>
                  {showPrevRoot ? (
                    <SmartSelectInput
                      label="Previous Root Card"
                      disabled={busy}
                      placeholder="Select or scan for the next process…"
                      value={null}
                      dataKey="id"
                      labelKey="label"
                      labelOnlyDisplay
                      preserveApiOrder
                      enableDropdown={inputSettings.enableDropdown}
                      enableType={inputSettings.enableType}
                      enableLaser={inputSettings.enableLaser}
                      fetchService={async ({ search = "" } = {}) => {
                        const q = String(search || "").trim().toLowerCase();
                        const data = roots.filter((code) => code.toLowerCase().includes(q)).map((code) => ({ id: code, label: code }));
                        return { data, total: data.length };
                      }}
                      getByIdService={async (id) => ({ id, label: id })}
                      onSelect={(id) => id && void onScan(id)}
                      onEnterCode={(code) => void onScan(code)}
                    />
                  ) : null}
                  {visible.map(renderField)}
                  {item?.item_code || item?.item_desc || ctx?.process ? (
                    <div className="min-w-0 self-end space-y-0.5 py-1 text-xs text-slate-600">
                      {item?.item_code || item?.item_desc ? (
                        <p className="truncate" title={item.item_desc}>
                          <span className="font-semibold text-slate-800">{item.item_code}</span>
                          {item.item_code && item.item_desc ? " · " : ""}{item.item_desc}
                        </p>
                      ) : null}
                      {ctx?.process ? <p className="truncate text-[11px] font-semibold uppercase text-indigo-600">{ctx.process}</p> : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {ignoredRm ? (
                <p className="text-xs text-amber-700">{ctx.process || "This process"} does not use RM, so the scanned coil will not be saved.</p>
              ) : null}

              {needsBinForNoBinLimit ? (
                <p className="text-xs text-amber-700">{ONE_NO_BIN_MSG}</p>
              ) : null}

              {isPhone && showErrors && (!form.machine || !form.jc || (rmRequired && !form.coil_uid && !canPick) || (binRequiredForNoBinLimit && !form.bin_id)) ? (
                <p className={FORM_ERROR_CLASS}>
                  {binRequiredForNoBinLimit && !form.bin_id
                    ? ONE_NO_BIN_MSG
                    : `${[!form.machine && "Machine", !form.jc && "Job Card", rmRequired && !form.coil_uid && "RM Coil"].filter(Boolean).join(", ")} required.`}
                </p>
              ) : null}
            </>
          )}
          </div>

          {contextKey ? (
            <RootCardReference
              loading={!ctx}
              cards={ctx?.cards || []}
              total={ctx?.total || 0}
              scope={form.jc || machines.find((m) => str(m.maccode) === form.machine)?.macname || "this machine"}
              disabled={busy}
              onPrint={editing ? null : (code) => void reprint(code)}
            />
          ) : null}
        </div>
      </Drawer>

      <QrScannerOverlay
        open={cameraOpen}
        readerId={READER_ID}
        hint="Scan a Root Card, machine, bin or coil QR code"
        onClose={() => setCameraOpen(false)}
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
      />
    </>
  );
}
