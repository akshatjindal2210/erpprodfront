"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileText, Loader2, Star, UserRound } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { uploadUrl } from "@/lib/documents";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { TimelineItem } from "@/apps/task/modules/tasks/SubPageExtra";
import { hrmsPill } from "@/apps/hrms/lib/columns/recruitmentColumns";
import { recruitmentService } from "@/apps/hrms/lib/services/hrms";
import {
  GENDER, MODE_OPTIONS, RESULT, RESULT_OPTIONS, SOURCE, STAGE, listPicker, rupeesLabel, userPicker,
} from "@/apps/hrms/lib/recruitmentUtils";

import { Field, Input, Section } from "./CandidateForm";

export function DocLink({ file }) {
  return (
    <FilePreviewLink
      href={uploadUrl(file.path)}
      fileName={file.name}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 bg-slate-50 text-[11px] font-semibold text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50 text-left max-w-full"
    >
      <FileText size={12} className="shrink-0" /> <span className="truncate">{file.name}</span>
    </FilePreviewLink>
  );
}

function Info({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400 leading-none mb-1">{label}</p>
      <p className="text-xs font-semibold text-slate-800 truncate" title={value || ""}>{value || "—"}</p>
    </div>
  );
}

const fmtDate = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");

/** Buttons show only when the backend flow (`next`) allows them. */
const FLOW_ACTIONS = [
  { key: "reject", stage: "rejected", label: "Reject", cls: "bg-rose-600 text-white hover:bg-rose-700" },
  { key: "accept", stage: "shortlisted", label: "Accept (Shortlist)", cls: "bg-indigo-600 text-white hover:bg-indigo-700" },
  { key: "select", stage: "selected", label: "Select Candidate", cls: "bg-emerald-600 text-white hover:bg-emerald-700" },
];

const MODE_PICKER = listPicker(MODE_OPTIONS);
const RESULT_PICKER = listPicker(RESULT_OPTIONS);

function ScheduleForm({ users, round, onSave }) {
  const [form, setForm] = useState({ intdt: "", mode: "online", interviewer: "" });
  const [saving, setSaving] = useState(false);
  const picker = useMemo(() => userPicker(users), [users]);

  async function save() {
    if (!form.intdt || !form.interviewer) return toast.error("Date and interviewer are required.");
    setSaving(true);
    try {
      const ok = await onSave({ ...form, intdt: new Date(form.intdt).toISOString() });
      if (ok) setForm({ intdt: "", mode: "online", interviewer: "" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/30 p-3 space-y-3">
      <p className="text-[11px] font-black uppercase tracking-widest text-indigo-700">Schedule round {round}</p>
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
      <Field label="Date & time" required className="sm:col-span-4">
        <Input type="datetime-local" value={form.intdt} onChange={(e) => setForm({ ...form, intdt: e.target.value })} />
      </Field>
      <div className="sm:col-span-3">
        <SearchableSelect
          label="Mode"
          required
          value={form.mode}
          onChange={(mode) => setForm({ ...form, mode: mode || "" })}
          fetchService={MODE_PICKER.fetchService}
          getByIdService={MODE_PICKER.getByIdService}
          dataKey="value"
          labelKey="label"
          subLabelKey="detail"
          preserveApiOrder
        />
      </div>
      <div className="sm:col-span-5">
        <SearchableSelect
          label="Interviewer"
          required
          value={form.interviewer}
          onChange={(username) => setForm({ ...form, interviewer: username || "" })}
          fetchService={picker.fetchService}
          getByIdService={picker.getByIdService}
          dataKey="username"
          labelKey="name"
          subLabelKey="detail"
        />
      </div>
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={save} disabled={saving} className="px-5 h-9 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50">
          {saving ? <Loader2 size={14} className="animate-spin mx-auto" /> : "Schedule Interview"}
        </button>
      </div>
    </div>
  );
}

export function FeedbackForm({ interview, onSave, onCancel }) {
  const [form, setForm] = useState({ rating: interview.rating || 0, result: interview.result || "", feedback: interview.feedback || "" });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!form.rating || !form.result || !form.feedback.trim()) return toast.error("Rating, result and feedback are required.");
    setSaving(true);
    try {
      await onSave({ docno: interview.docno, ...form });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-2">
      <div className="flex items-end gap-3 flex-wrap">
        <Field label="Rating">
          <div className="flex gap-0.5 h-9 items-center">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setForm({ ...form, rating: n })}>
                <Star size={18} className={n <= form.rating ? "fill-amber-400 text-amber-400" : "text-slate-300"} />
              </button>
            ))}
          </div>
        </Field>
        <div className="w-64">
          <SearchableSelect
            label="Result"
            required
            value={form.result}
            onChange={(result) => setForm({ ...form, result: result || "" })}
            fetchService={RESULT_PICKER.fetchService}
            getByIdService={RESULT_PICKER.getByIdService}
            dataKey="value"
            labelKey="label"
            subLabelKey="detail"
            preserveApiOrder
          />
        </div>
      </div>
      <FormTextarea label="Feedback" required rows={2} maxLength={2000} value={form.feedback} onChange={(e) => setForm({ ...form, feedback: e.target.value })} />
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={saving} className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50">
          {saving ? "Saving…" : interview.result ? "Save change" : "Submit feedback"}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel} disabled={saving} className="px-4 py-2 rounded-lg text-xs font-bold text-slate-500 hover:bg-slate-100">Cancel</button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Application state + actions, shared by the drawer (Job Applications page) and the inline panel (job page).
 * `appDocno` null = nothing loaded. `onChanged` runs after every saved change; `onLoadFail` when it cannot load.
 */
export function useApplication(appDocno, { onChanged, onLoadFail } = {}) {
  const [detail, setDetail] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editingFeedback, setEditingFeedback] = useState(null);
  const sopAckRef = useRef(null);
  const cbRef = useRef({ onChanged, onLoadFail });
  // Application on screen now: a reload that finishes after a switch must not overwrite the new one.
  const docnoRef = useRef(appDocno);
  useEffect(() => {
    cbRef.current = { onChanged, onLoadFail };
    docnoRef.current = appDocno;
  });

  const load = useCallback(async () => {
    try {
      const res = await recruitmentService.getApplication(appDocno);
      if (docnoRef.current === appDocno) setDetail(res.data);
    } catch (e) {
      toast.error(e.message);
      cbRef.current.onLoadFail?.();
    }
  }, [appDocno]);

  useEffect(() => {
    if (!appDocno) return undefined;
    let live = true;
    recruitmentService
      .getApplication(appDocno)
      .then((res) => live && setDetail(res.data))
      .catch((e) => {
        if (!live) return;
        toast.error(e.message);
        cbRef.current.onLoadFail?.();
      });
    return () => {
      live = false;
    };
  }, [appDocno]);

  const reloadAll = () => {
    load();
    cbRef.current.onChanged?.();
  };

  async function run(fn, okMsg) {
    if (sopAckRef.current && !sopAckRef.current.assertAcknowledged()) return false; // SOP shown → must be ticked
    setBusy(true);
    try {
      await fn();
      toast.success(okMsg);
      reloadAll();
      return true;
    } catch (e) {
      toast.error(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { detail, busy, run, rejecting, setRejecting, editingFeedback, setEditingFeedback, sopAckRef, reloadAll };
}

/** Hint + Accept / Reject / Select buttons (only those the backend flow `next` allows). `onClose` adds a Close button. */
/** `compact` = small task-style buttons (job page). */
export function ApplicationActions({ state, onClose, className = "", compact = false }) {
  const { detail, busy, run, setRejecting, sopAckRef } = state;
  const app = detail?.application;
  const next = detail?.next;
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full ${className}`}>
      <p className={`${compact ? "text-[11px]" : "text-[11px] sm:text-xs"} text-slate-500 order-2 sm:order-1`}>{next?.hint}</p>
      <div className="flex flex-wrap items-center justify-end gap-2 order-1 sm:order-2 shrink-0">
        {onClose ? (
          <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-sm font-bold text-slate-500">
            Close
          </button>
        ) : null}
        {app && next
          ? FLOW_ACTIONS.filter((a) => next[a.key]).map((a) => (
              <button
                key={a.key}
                type="button"
                disabled={busy}
                onClick={() => (a.stage === "rejected" ? (!sopAckRef.current || sopAckRef.current.assertAcknowledged()) && setRejecting(app) : run(() => recruitmentService.changeStage(app.docno, a.stage), `${a.label} done.`))}
                style={compact ? { borderRadius: 12 } : undefined}
                className={`${compact ? "px-3 py-1.5 text-xs font-semibold shadow-sm" : "px-4 py-2 text-sm font-bold rounded-lg"} disabled:opacity-50 ${a.cls}`}
              >
                {a.label}
              </button>
            ))
          : null}
      </div>
    </div>
  );
}

/**
 * Candidate, documents, interviews (schedule / feedback), history + reject modal + SOP. `active` = shown on screen.
 * `showHistory` false when the history is shown elsewhere (job page shows it inside the chat).
 */
export function ApplicationBody({ state, users, active = true, showHistory = true }) {
  const { detail } = state;
  const app = detail?.application;

  if (!app) {
    return (
      <div className="py-20 text-center">
        <Loader2 className="animate-spin text-indigo-500 mx-auto mb-3" size={28} />
        <p className="text-xs text-slate-500">Loading application…</p>
      </div>
    );
  }

  return (
    <>
        <div className="space-y-4 pb-6">
          <div className="flex items-start gap-3 border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="w-9 h-9 shrink-0 bg-white border border-slate-200 flex items-center justify-center text-indigo-600">
              <UserRound size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-800 truncate">{app.name}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {app.appno || `#${app.docno}`} · {app.slug || `Job #${app.jobdocno}`} {app.jobtitle} · {SOURCE[app.source] || app.source} · {formatDateTime(app.datec)}
              </p>
            </div>
            {hrmsPill(STAGE[app.stage]?.label, STAGE[app.stage]?.color)}
          </div>
          {app.stage === "rejected" && app.rejreason ? (
            <p className="text-xs px-3 py-2 border border-rose-200 bg-rose-50 text-rose-700">Reject reason: {app.rejreason}</p>
          ) : null}

          <Section title="Candidate">
            <div className="border border-slate-200 bg-white p-3 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5">
                <Info label="Mobile" value={app.mobile} />
                <Info label="Email" value={app.email} />
                <Info label="Age" value={app.dob ? `${app.age} yrs (${fmtDate(app.dob)})` : ""} />
                <Info label="Gender" value={GENDER[app.gender] || app.gender} />
                <Info label="City" value={app.city} />
                <Info label="Qualification" value={app.qualification} />
                <Info label="Experience" value={app.expdisplay} />
                <Info label="Company" value={app.company} />
                <Info label="Notice" value={app.notice != null ? `${app.notice} days` : ""} />
                <Info label="Current CTC (monthly)" value={rupeesLabel(app.cursal)} />
                <Info label="Expected CTC (monthly)" value={rupeesLabel(app.expsal)} />
                <Info label="Filled by" value={app.userc} />
              </div>
              {app.address || app.skills || app.letter ? (
                <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-xs text-slate-700">
                  {app.address ? <p><b className="text-[10px] uppercase text-slate-400 mr-1.5">Address</b>{app.address}</p> : null}
                  {app.skills ? <p><b className="text-[10px] uppercase text-slate-400 mr-1.5">Skills</b>{app.skills}</p> : null}
                  {app.letter ? <p className="whitespace-pre-line"><b className="text-[10px] uppercase text-slate-400 mr-1.5">Cover letter</b>{app.letter}</p> : null}
                </div>
              ) : null}
            </div>
          </Section>

          <Section title="Documents & answers">
            <div className="border border-slate-200 bg-white p-3 space-y-2">
              <div className="flex flex-wrap gap-2">
                {app.resumefile ? <DocLink file={app.resumefile} /> : <span className="text-xs text-slate-400">Resume not uploaded</span>}
                {app.answers.filter((x) => x.type === "file" && x.file).map((x) => <DocLink key={x.key} file={x.file} />)}
              </div>
              {app.answers.filter((x) => x.type !== "file").map((x) => (
                <p key={x.key} className="text-xs text-slate-700 break-words">
                  <b className="text-[10px] uppercase text-slate-400 mr-1.5">{x.label}</b>{x.value || "—"}
                </p>
              ))}
            </div>
          </Section>

          <Section title={`Interviews (${detail.interviews.length})`}>
            <ApplicationInterviews state={state} users={users} />
          </Section>

          {showHistory ? (
            <Section title="History">
              {detail.history.length === 0 ? <p className="text-xs text-slate-400">—</p> : null}
              {detail.history
                .slice()
                .reverse()
                .map((h, i, arr) => (
                  <TimelineItem key={h.docno} action={h.message} performedBy={h.userc} time={h.datec} isLast={i === arr.length - 1} />
                ))}
            </Section>
          ) : null}
        </div>

      <ApplicationModals state={state} active={active} />
    </>
  );
}

/**
 * Interview rounds (result, rating, feedback; give / edit feedback) + schedule next round when the flow allows.
 * `feedbackInChat` (job page): an interviewer without manage rights fills feedback in the chat, so the form is not shown here.
 */
export function ApplicationInterviews({ state, users, feedbackInChat = false }) {
  const { detail, run, editingFeedback, setEditingFeedback } = state;
  const app = detail.application;
  const manage = detail.rights.manage;
  const next = detail.next;
  return (
    <>
      {detail.interviews.length === 0 ? <p className="text-xs text-slate-400">No interview scheduled.</p> : null}
      {detail.interviews.map((iv) => {
        const isLast = iv.docno === detail.interviews.at(-1).docno;
        const open = app.stage === "interview";
        const giveFeedback = open && !iv.result && (iv.interviewer === detail.me || manage);
        const canChange = open && iv.result && manage && isLast;
        const editing = editingFeedback === iv.docno;
        return (
          <div key={iv.docno} className="rounded-lg border border-slate-200 p-3">
            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600">
              <span className="font-bold text-slate-800">Round {iv.round}</span>
              <span>{formatDateTime(iv.intdt)}</span>
              <span className="capitalize">· {iv.mode}</span>
              <span>· {iv.interviewername}</span>
              <span className="ml-auto">{iv.result ? hrmsPill(RESULT[iv.result]?.label, RESULT[iv.result]?.color) : hrmsPill("Feedback pending", "bg-amber-50 text-amber-700 border-amber-200")}</span>
            </div>
            {iv.result && !editing ? (
              <div className="mt-2 rounded-lg bg-slate-50 border border-slate-100 p-2 text-xs text-slate-600 space-y-1">
                <p className="text-amber-500 tracking-widest">{"★".repeat(iv.rating)}<span className="text-slate-300">{"★".repeat(5 - iv.rating)}</span> <span className="text-slate-500">{iv.rating}/5</span></p>
                <p className="whitespace-pre-line text-slate-700">{iv.feedback}</p>
                <div className="flex items-center gap-2 text-[10px] text-slate-400">
                  <span>By {iv.usere} · {formatDateTime(iv.datee)}</span>
                  {canChange ? (
                    <button type="button" onClick={() => setEditingFeedback(iv.docno)} className="ml-auto font-bold text-indigo-600 hover:underline">Edit feedback</button>
                  ) : null}
                </div>
              </div>
            ) : null}
            {giveFeedback && feedbackInChat && !manage ? (
              <p className="mt-2 text-[11px] font-semibold text-indigo-600">Give your feedback in the chat →</p>
            ) : giveFeedback || editing ? (
              <FeedbackForm
                interview={iv}
                onCancel={editing ? () => setEditingFeedback(null) : null}
                onSave={(body) => run(() => recruitmentService.submitFeedback(body), "Feedback saved.").then((ok) => ok && setEditingFeedback(null))}
              />
            ) : null}
          </div>
        );
      })}
      {next?.schedule ? (
        <ScheduleForm users={users} round={detail.interviews.length + 1} onSave={(body) => run(() => recruitmentService.scheduleInterview({ ...body, appdocno: app.docno }), "Interview scheduled.")} />
      ) : null}
    </>
  );
}

/** Reject-reason modal + SOP acknowledgment (must be ticked before a change). */
export function ApplicationModals({ state, active = true }) {
  const { detail, rejecting, setRejecting, sopAckRef, reloadAll } = state;
  const app = detail?.application;
  if (!app) return null;
  const manage = detail.rights.manage;
  return (
    <>
      <DeleteModal
        item={rejecting}
        onClose={() => setRejecting(null)}
        onSuccess={reloadAll}
        service={{ delete: (docno, reason) => recruitmentService.changeStage(docno, "rejected", reason) }}
        entityLabel="Application"
        idKey="docno"
        titleKey="name"
        title="Reject candidate"
        confirmPrompt="Reject this candidate? The reason is saved in the history."
        confirmButtonLabel="Reject"
        requireRemark
        remarkLabel="Reject reason"
        successMessage="Candidate rejected."
      />
      {manage && !["selected", "rejected"].includes(app.stage) ? (
        <div className="pb-4">
          <ModuleSopAcknowledgment ref={sopAckRef} key={`${active}-${app.docno}`} isOpen={active} moduleSlug="hrms_job_application" permissionType="edit" />
        </div>
      ) : null}
    </>
  );
}

export default function ApplicationDrawer({ open, appDocno, users, onClose, onChanged }) {
  const state = useApplication(open ? appDocno : null, { onChanged, onLoadFail: onClose });
  const app = state.detail?.application;
  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      title={app ? `Application · #${app.docno}` : "Application"}
      footer={<ApplicationActions state={state} onClose={onClose} />}
      maxWidth="max-w-4xl"
      headerVariant="form"
    >
      <ApplicationBody state={state} users={users} active={open} />
    </Drawer>
  );
}
