"use client";

import { useEffect, useState } from "react";
import { ArrowRightLeft, CheckCircle2, FileText, Inbox, MapPin, Package, Split } from "lucide-react";
import Drawer from "@/ui/primitives/Drawer";
import RootCardScanModal from "@/apps/production/modules/production-entry/RootCardScanModal";
import BinManageActionModal from "@/apps/production/modules/bin-manage/BinManageActionModal";

const ACCENT = {
  sky: {
    card: "border-sky-200 bg-sky-50/60 hover:border-sky-400 hover:bg-sky-50",
    title: "text-sky-900",
    submit: "bg-sky-600 shadow-sky-100 hover:bg-sky-700",
  },
  indigo: {
    card: "border-indigo-200 bg-indigo-50/60 hover:border-indigo-400 hover:bg-indigo-50",
    title: "text-indigo-900",
    submit: "bg-indigo-600 shadow-indigo-100 hover:bg-indigo-700",
  },
  emerald: {
    card: "border-emerald-200 bg-emerald-50/60 hover:border-emerald-400 hover:bg-emerald-50",
    title: "text-emerald-800",
    submit: "bg-emerald-600 shadow-emerald-100 hover:bg-emerald-700",
  },
  amber: {
    card: "border-amber-200 bg-amber-50/60 hover:border-amber-400 hover:bg-amber-50",
    title: "text-amber-900",
    submit: "bg-amber-600 shadow-amber-100 hover:bg-amber-700",
  },
};

const OPTIONS = [
  // Temporarily hidden — Assign via Production Entry Input/Output bins for now.
  // {
  //   id: "assign",
  //   title: "Assign",
  //   description: "Link bin to machine + JC.",
  //   icon: Link2,
  //   accent: "sky",
  //   hint: "Scan bin · Scan machine",
  // },
  {
    id: "root_card",
    title: "Generate Root Card",
    description: "Create a Root Card with an optional bin.",
    icon: FileText,
    accent: "sky",
    hint: "Machine · Job Card · RM · Bin",
  },
  {
    id: "transfer",
    title: "Transfer",
    description: "Move material between Root Cards or bins.",
    icon: ArrowRightLeft,
    accent: "indigo",
    hint: "Scan start · Scan end",
  },
  {
    id: "location",
    title: "Location",
    description: "Set Root Card location.",
    icon: MapPin,
    accent: "amber",
    hint: "Scan Root Card · Scan location",
  },
  {
    id: "relieve",
    title: "Relieve",
    description: "Clear Root Card qty.",
    icon: Inbox,
    accent: "emerald",
    hint: "Scan Root Card",
  },
  {
    id: "handover",
    title: "Handover",
    description: "Hand over to the next process, stage or machine.",
    icon: Package,
    accent: "sky",
    hint: "Scan Root Card",
  },
  {
    id: "complete",
    title: "Complete",
    description: "Complete Root Card and free its bin.",
    icon: CheckCircle2,
    accent: "emerald",
    hint: "Scan Root Card",
  },
];

const TRANSFER_MODES = [
  {
    id: "partial",
    title: "Partial",
    description: "Move part qty.",
    icon: Split,
    accent: "indigo",
    hint: "Scan start · Scan end",
  },
  {
    id: "full",
    title: "Full",
    description: "Move all qty.",
    icon: Package,
    accent: "sky",
    hint: "Scan start · Scan end",
  },
];

const TITLES = { assign: "Assign", transfer: "Transfer", relieve: "Relieve", location: "Location", handover: "Handover", complete: "Complete" };

export default function BinManageStartModal({ open, onClose, onDone, onCreated, editItem = null, readOnly = false }) {
  const isEdit = Boolean(editItem?.id) && !readOnly;
  const isView = Boolean(editItem?.id) && readOnly;
  const [action, setAction] = useState(null);
  const [transferMode, setTransferMode] = useState(null); // null | partial | full
  const [bind, setBind] = useState(null);
  const option = OPTIONS.find((o) => o.id === action) || null;
  const modeOption = TRANSFER_MODES.find((o) => o.id === transferMode) || null;
  const accent = ACCENT[option?.accent] || ACCENT.indigo;

  const needsTransferMode = action === "transfer" && !isEdit && !isView;
  const awaitingTransferMode = needsTransferMode && !transferMode;
  const showAction = Boolean(action) && !awaitingTransferMode;

  useEffect(() => {
    if (!open) {
      setAction(null);
      setTransferMode(null);
      setBind(null);
      return;
    }
    if (editItem?.id) {
      const t = String(editItem.type || "").toLowerCase();
      // Edit may still open legacy assign rows even while Assign is hidden from New.
      const allowed = new Set([...OPTIONS.map((o) => o.id), "assign"]);
      setAction(allowed.has(t) ? t : OPTIONS[0]?.id || "transfer");
      setTransferMode(null);
      setBind(null);
    } else {
      setAction(null);
      setTransferMode(null);
      setBind(null);
    }
  }, [open, editItem?.id, editItem?.type, readOnly]);

  const close = () => onClose?.();

  if (action === "root_card") {
    return <RootCardScanModal open={open} onClose={close} onBack={() => setAction(null)} onUpdated={onCreated} />;
  }

  const changeType = () => {
    setAction(null);
    setTransferMode(null);
    setBind(null);
  };

  const changeTransferMode = () => {
    setTransferMode(null);
    setBind(null);
  };

  const description = !action ? (
    "Select type"
  ) : awaitingTransferMode ? (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 normal-case tracking-normal font-semibold">
      <span className="uppercase tracking-tight font-bold">Select Partial or Full</span>
      <span className="text-slate-300 font-normal" aria-hidden>
        ·
      </span>
      <button
        type="button"
        onClick={changeType}
        className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 font-bold"
      >
        Change type
      </button>
    </span>
  ) : isView || isEdit ? (
    `${TITLES[action] || "Register"}${editItem.pjobcardno ? ` · ${editItem.pjobcardno}` : ""} · 1 line(s)${isEdit ? " — change the remark, then Update" : ""}`
  ) : (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 normal-case tracking-normal font-semibold">
      <span className="uppercase tracking-tight font-bold">
        {action === "transfer" && modeOption ? modeOption.hint : option.hint}
      </span>
      <span className="text-slate-300 font-normal" aria-hidden>
        ·
      </span>
      {action === "transfer" && transferMode ? (
        <button
          type="button"
          onClick={changeTransferMode}
          className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 font-bold"
        >
          Change mode
        </button>
      ) : (
        <button
          type="button"
          onClick={changeType}
          className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 font-bold"
        >
          Change type
        </button>
      )}
    </span>
  );

  const footer = action ? (
    <div className="flex justify-end gap-3 w-full">
      <button type="button" onClick={close} className="px-5 py-2 text-sm font-bold text-slate-500">
        {isView ? "Close" : "Cancel"}
      </button>
      {showAction && !isView ? (
        <>
          {!isEdit ? (
            <button
              type="button"
              onClick={() => bind?.clear?.()}
              disabled={bind?.saving || !bind?.clear}
              className="px-5 py-2 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-40"
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => bind?.submit?.()}
            disabled={!bind?.canSubmit}
            className={`min-w-[140px] px-6 py-2 text-sm font-bold text-white rounded-xl shadow-lg disabled:bg-slate-300 transition-all active:scale-95 ${accent.submit}`}
          >
            {bind?.saving ? "Saving..." : isEdit ? "Update" : "Submit"}
          </button>
        </>
      ) : null}
    </div>
  ) : null;

  return (
    <Drawer
      isOpen={open}
      onClose={close}
      onSubmit={() => {
        if (bind?.canSubmit) bind.submit();
      }}
      title={
        action
          ? isView
            ? `Register #${editItem.id}`
            : isEdit
              ? `Edit #${editItem.id}`
              : TITLES[action]
          : isView
            ? "View"
            : isEdit
              ? "Edit"
              : "New"
      }
      description={description}
      footer={footer}
      maxWidth={isView || isEdit ? "max-w-2xl" : "max-w-3xl"}
      bodyScrollable
      closeOnOutside={!action}
    >
      {!action ? (
        <div className="space-y-3 py-2">
          <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">Select type</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {OPTIONS.map((item) => {
              const tone = ACCENT[item.accent];
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setBind(null);
                    setTransferMode(null);
                    setAction(item.id);
                  }}
                  className={`p-3 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${tone.card}`}
                >
                  <div className={`flex items-center gap-2 ${tone.title}`}>
                    <Icon size={17} />
                    <span className="text-sm font-black uppercase tracking-wide">{item.title}</span>
                  </div>
                  <p className="text-[10px] text-slate-600 mt-1">{item.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      ) : awaitingTransferMode ? (
        <div className="space-y-3 py-2">
          <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">Select transfer mode</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {TRANSFER_MODES.map((item) => {
              const tone = ACCENT[item.accent];
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setBind(null);
                    setTransferMode(item.id);
                  }}
                  className={`p-4 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${tone.card}`}
                >
                  <div className={`flex items-center gap-2 ${tone.title}`}>
                    <Icon size={18} />
                    <span className="text-sm font-black uppercase tracking-wide">{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1.5">{item.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="animate-in fade-in duration-300">
          <BinManageActionModal
            key={
              editItem?.id
                ? `${isView ? "view" : "edit"}-${editItem.id}`
                : `new-${action}-${action === "transfer" ? transferMode || "mode" : "x"}`
            }
            embedded
            action={action}
            open={open}
            readOnly={isView}
            editData={editItem?.id ? editItem : null}
            initialTransferMode={action === "transfer" ? transferMode : null}
            onClose={close}
            onBind={setBind}
            onSuccess={() => {
              onDone?.();
              close();
            }}
          />
        </div>
      )}
    </Drawer>
  );
}
