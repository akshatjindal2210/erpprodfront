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
import RootCardCoilPanel, { appendCoil, savedCoils } from "./RootCardCoilPanel";
import RootCardReference from "./RootCardReference";

const READER_ID = "root-card-scan-qr";
const NO_RM = { coils: [], mrn: "" };
const EMPTY = { machine: "", jc: "", bin_id: "", ...NO_RM };
const str = (v) => (v == null ? "" : String(v));


/**
 * Generate Root Card — shared by In-Process Request and Bin Management.
 * Phone: scan first. Desktop: all fields. Both follow Production Entry input settings.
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
        setMachines(card?.maccode && !machineList.some((m) => String(m.maccode) === String(card.maccode))
          ? [...machineList, { maccode: card.maccode, macname: card.macname, macno: card.macno }]
          : machineList);
        setBins(card?.binid && !binList.some((b) => String(b.id) === String(card.binid))
          ? [...binList, { id: card.binid, code: card.bin_code }]
          : binList);
        if (card) {
          setEditCard(card);
          const coils = savedCoils(card.coils || []);
          setForm({
            machine: str(card.maccode),
            jc: card.pjobcardno || "",
            bin_id: str(card.binid),
            coils,
            // A Root Card may hold an MRN without coil lines, for example after a transfer.
            mrn: coils.length ? "" : card.mrnuid || "",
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
            return { ...prev, jc, ...NO_RM };
          });
        }
      })
      .catch((err) => { if (!cancelled) toast.error(err?.message || "Could not load job cards."); });
    return () => { cancelled = true; };
  }, [open, form.machine, editCard]);

  // Loads the process, RM rule and existing Root Cards for the selected machine and job card.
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

  // An edited card keeps showing the RM it was saved with.
  const sameCard = Boolean(editCard) && editCard.pjobcardno === form.jc && str(editCard.maccode) === form.machine;
  const savedRm = Boolean(editCard?.coils?.length || editCard?.mrnuid);
  const needsRm = Boolean(ctx?.rm);
  const showRm = needsRm || (sameCard && savedRm) || Boolean(ctx?.failed && form.machine && form.jc);
  const rmRequired = needsRm && !(sameCard && !savedRm);
  const missingRm = rmRequired && !form.coils.length && !form.mrn;

  // A coil scanned for a process without RM is not used.
  const ignoredRm = Boolean(ctx && !ctx.failed && form.machine && form.jc && !showRm && form.coils.length);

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
    // Either field can be selected first; fill the other when there is only one match.
    if (key === "jc") {
      let machine = form.machine;
      if (next && !machine) {
        const available = machinesOf(next);
        if (available.length === 1) machine = available[0];
        else toast.info(available.length ? "Multiple machines found. Select one." : "No active machine on this job card.");
      }
      setForm((prev) => ({ ...prev, jc: next, machine, ...NO_RM }));
      return;
    }
    // Keep the job card and RM when switching to another machine of the same job card.
    const dropJc = key === "machine" && (form.machine || !next) && !(next && machinesOf(form.jc).includes(next));
    setForm((prev) => ({ ...prev, [key]: next, ...(dropJc ? { jc: "", ...NO_RM } : {}) }));
  };

  /** Apply a scanned machine, job card, RM coil or bin to the form. */
  const fillFromScan = (f) => {
    // Coils of an already saved Root Card are not reused.
    const prev = saved ? { ...form, ...NO_RM } : form;
    setSaved(null);
    if (f.bin_id) return setForm({ ...prev, bin_id: str(f.bin_id) });

    const machine = str(f.machine) || ((f.machines || []).map(str).includes(prev.machine) ? prev.machine : "");
    if (!f.jc) {
      if (prev.jc && (!prev.machine || machinesOf(prev.jc).includes(machine))) return setForm({ ...prev, machine });
      // Rescanning the same machine does not reload its job cards.
      const jc = machine && machine === prev.machine && jcs.length === 1 ? jcs[0].pjobcardno : "";
      return setForm({ ...prev, machine, jc, ...NO_RM });
    }
    const sameJob = f.jc === prev.jc;
    const base = sameJob ? prev : { ...prev, ...NO_RM };
    const coils = f.coil ? appendCoil(base.coils, f.coil, f.next_lot) : null;
    setForm({
      ...base,
      jc: f.jc,
      machine: f.coil && sameJob ? prev.machine || machine : machine,
      ...(coils ? { coils, mrn: "" } : {}),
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

  const onScan = (code) => {
    if (!str(code).trim()) return;
    return run(async () => {
      const res = await entryService.scanRouteCard({ code, exclude_root: editId });
      if (res?.fill) fillFromScan(res.fill);
      else if (editing) toast.info("This is a saved Root Card. Scan a machine, job card, RM coil or bin to edit.");
      else printCard(res);
    }, "Could not open the Root Card.");
  };

  const save = () => {
    if (busyRef.current || (editing && !editCard)) return;
    setShowErrors(true);
    if (!form.machine || !form.jc) return toast.error("Select a machine and a job card.");
    if (!ctx) return toast.info("Process details are still loading. Please try again.");
    if (missingRm) return toast.error(`RM coil is required for ${ctx.process}.`);
    const coils = showRm ? form.coils : [];
    const noLot = coils.find((c) => !(Number(c.lot) > 0));
    if (noLot) return toast.error(`Enter a lot number for coil ${noLot.coil_no_uid}.`);

    return run(async () => {
      const body = {
        machine: Number(form.machine),
        jc: form.jc,
        coils: coils.map(({ coil_no_uid, qty, lot, consume }) => ({ coil_no_uid, qty, lot: Number(lot), consume })),
        bin_id: Number(form.bin_id) || null,
      };
      let res;
      if (editing) {
        res = (await binManageService.updateRootCard({ ...body, docno: editId, keep_mrn: showRm && Boolean(form.mrn) }))?.data;
        toast.success(res?.doccode !== editCard.doccode ? `Root Card updated to ${res.doccode}. Print it again.` : "Root Card updated.");
        onUpdated?.();
      } else {
        res = await entryService.createRootCard(body);
        setSaved(res);
        toast.success(`Root Card ${res.root_card_uid || `#${res.docno}`} created.`);
        onUpdated?.();
        printCard(res);
      }
      if (res?.warning) toast.error(res.warning, { autoClose: 8000 });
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

  const fields = [
    {
      key: "machine", label: "Machine", required: true, placeholder: "Select machine…",
      options: machines
        // A selected job card limits the list to the machines running that job card.
        .filter((m) => !form.jc || machinesOf(form.jc).includes(str(m.maccode)))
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
    {
      key: "bin_id", label: "Bin (optional)", placeholder: "Select or scan bin…",
      options: bins.map((b) => ({ id: String(b.id), label: String(b.code) })),
    },
  ];

  const visible = fields.filter((f) => !isPhone || form[f.key]
    || (canPick && ((f.key === "jc" && form.machine) || (f.key === "machine" && form.jc))));
  const item = jcs.find((r) => r.pjobcardno === form.jc);

  const renderField = (f) => {
    const selected = f.options.find((o) => o.id === form[f.key]);
    // Phone shows scanned values; desktop follows the Production Entry dropdown setting.
    const showPicker = !isPhone || !form[f.key];
    const showSelected = Boolean(form[f.key]) && (!showPicker || !inputSettings.enableDropdown);
    const error = showErrors && f.required && !form[f.key] ? `${f.label} is required.` : "";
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
              onSelect={(id) => changeField(f.key, id)}
              onEnterCode={(code) => {
                const q = String(code).trim().toLowerCase();
                const matches = f.options.filter((o) =>
                  [o.label, ...(o.aliases || [])].some((v) => v != null && String(v).trim().toLowerCase() === q)
                );
                // QR codes and saved Root Card UIDs use the general scan handler.
                if (matches.length === 1) changeField(f.key, matches[0].id);
                else void onScan(code);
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
            <span className="uppercase tracking-tight font-bold">{isPhone ? "Scan machine, job card, RM or bin" : "Create a Root Card for a running job"}</span>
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
        <div className="space-y-4 pb-4">
          {/* One laser capture recognizes any Root Card, machine, job card, RM coil or bin. */}
          {inputSettings.enableLaser ? (
            <LaserScanField active={open && !busy} onScanned={onScan} requireArmButton={false} />
          ) : null}

          {isPhone ? (
            inputSettings.enableType || inputSettings.enableQr ? (
              <SmartSelectInput
                label="Scan: Root card · Machine · Bin · RM coil"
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
                {inputSettings.enableLaser ? "Scan a Root Card, machine, job card, RM coil or bin." : "No input method is enabled. Turn on Scan/Type in device settings."}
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
                <button type="button" disabled={busy} onClick={() => void onScan(saved.root_card_uid)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                  <Printer size={14} /> Print again
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {visible.length ? (
                <div className={isPhone ? "space-y-3" : "grid grid-cols-1 sm:grid-cols-2 gap-4 items-start"}>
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

              {showRm ? (
                <div>
                  <RootCardCoilPanel
                    key={form.jc}
                    saving={busy}
                    jc={form.jc}
                    rootId={editId}
                    required={rmRequired}
                    coils={form.coils}
                    onChange={(coils) => setForm((prev) => (prev.jc === form.jc ? { ...prev, coils, mrn: "" } : prev))}
                    input={inputSettings}
                    cameraOn={cameraOpen}
                    onToggleCamera={toggleCamera}
                  />
                  {form.mrn ? (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <p className="text-xs font-mono font-semibold text-slate-700 truncate">MRN {form.mrn}</p>
                      <button type="button" disabled={busy} onClick={() => setForm((prev) => ({ ...prev, mrn: "" }))}
                        className="shrink-0 text-slate-400 hover:text-rose-600" aria-label="Remove"><X size={14} /></button>
                    </div>
                  ) : null}
                  {showErrors && missingRm ? <p className={`mt-1.5 ${FORM_ERROR_CLASS}`}>RM coil is required.</p> : null}
                </div>
              ) : null}

              {isPhone && showErrors && (!form.machine || !form.jc) ? (
                <p className={FORM_ERROR_CLASS}>
                  {[!form.machine && "Machine", !form.jc && "Job Card"].filter(Boolean).join(", ")} required.
                </p>
              ) : null}
            </>
          )}

          {contextKey ? (
            <RootCardReference
              loading={!ctx}
              cards={ctx?.cards || []}
              total={ctx?.total || 0}
              scope={form.jc || machines.find((m) => str(m.maccode) === form.machine)?.macname || "this machine"}
              highlight={saved?.docno}
              disabled={busy}
              onPrint={editing ? null : (code) => void onScan(code)}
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
