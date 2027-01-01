"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Briefcase, Check, FileText, Loader2, Shield, X, XCircle, ArrowDown, ArrowUp, ListChecks, Plus, Trash2 } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import TypeableSuggestField from "@/ui/common/forms/TypeableSuggestField";
import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { uploadUrl } from "@/lib/documents";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import RichTextEditor from "@/apps/task/lib/ui/common/RichTextEditor";
import RichTextDisplay from "@/apps/task/lib/ui/common/RichTextDisplay";
import { TimelineItem } from "@/apps/task/modules/tasks/SubPageExtra";
import { hrmsPill } from "@/apps/hrms/lib/columns/recruitmentColumns";
import { recruitmentService } from "@/apps/hrms/lib/services/hrms";
import { FILE_ACCEPT, JOB_STATUS, careersUrl, jobPayload, listPicker } from "@/apps/hrms/lib/recruitmentUtils";

import { Field, FilePickBox, Input, Section, Select } from "./CandidateForm";

const TITLES = { add: "New Job", edit: "Edit Job", approve: "Approve Job" };
/** Today as YYYY-MM-DD (IST), so a copied job does not start with a past target date. */
const todayIst = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const toOptions = (list) => list.map((o) => [o.value, o.label]);
const jobMatchHint = (job) => [job.slug || `#${job.docno}`, job.department, job.location, job.statusdisplay].filter(Boolean).join(" · ");
const NO_TITLE_MATCHES = [];

/** Limits come from backend masters; the server validates everything again. */
function validate(f, limits) {
  const L = limits || {};
  const money = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
  const e = {};
  const num = (v) => (v === "" || v == null ? null : Number(v));
  if (!String(f.title).trim()) e.title = "Required";
  if (!f.department) e.department = "Required";
  if (!(Number(f.positions) >= 1)) e.positions = "Min 1";
  if (!f.targetdt) e.targetdt = "Required";
  if (num(f.expmin) == null || num(f.expmin) < 0) e.expmin = "Required";
  if (num(f.expmax) != null && num(f.expmax) < num(f.expmin)) e.expmax = "Less than min";
  if (num(f.positions) > L.maxPositions) e.positions = `Max ${L.maxPositions}`;
  const per = f.salper === "month" ? 12 : 1;
  for (const k of ["salmin", "salmax"]) {
    const v = num(f[k]);
    if (v != null && (v * per < L.minSalary || v * per > L.maxSalary)) {
      e[k] = `Salary ${money(Math.ceil(L.minSalary / per))} – ${money(Math.floor(L.maxSalary / per))} per ${f.salper}`;
    }
  }
  if (!e.salmax && num(f.salmax) != null && num(f.salmin) != null && num(f.salmax) < num(f.salmin)) e.salmax = "Less than min";
  const formErr = formFieldsError(f.form);
  if (formErr) e.form = formErr;
  return e;
}

function Line({ label, value }) {
  return (
    <p className="min-w-0 break-words">
      <span className="font-bold text-slate-500">{label}:</span> {value || "—"}
    </p>
  );
}

const MAX_NEW_FILES = 5;

function DocLink({ file }) {
  return (
    <FilePreviewLink href={uploadUrl(file.path)} fileName={file.name} className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline text-left min-w-0">
      <FileText size={13} className="shrink-0" /> <span className="truncate">{file.name}</span>
    </FilePreviewLink>
  );
}

/** Read-only job (approve mode); all text comes from the backend. */
function JobInfo({ job, files, history }) {
  return (
    <>
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-[11px] text-slate-700">
        <Line label="Job No" value={job.slug} />
        <Line label="Department" value={job.department} />
        <Line label="Location" value={job.location} />
        <Line label="Employment type" value={job.jobtypedisplay} />
        <Line label="Opening type" value={job.openingdisplay} />
        <Line label="Positions" value={`${job.filled} filled / ${job.positions}`} />
        <Line label="Applications" value={String(job.applied)} />
        <Line label="Target date" value={job.targetdt} />
        <Line label="Due" value={job.duedisplay} />
        <Line label="Priority" value={job.prioritydisplay} />
        <Line label="Experience" value={job.experiencedisplay} />
        <Line label="Qualification" value={job.qualification} />
        <Line label="Salary" value={job.salarydisplay} />
        <Line label="Skills" value={job.skills} />
        <Line label="Remarks" value={job.reason} />
        <Line label="Created" value={`${formatDateTime(job.datec)} · ${job.userc}`} />
        {job.datee ? <Line label="Updated" value={`${formatDateTime(job.datee)} · ${job.usere}`} /> : null}
        {job.datea ? <Line label={job.approved ? "Approved" : "Rejected"} value={`${formatDateTime(job.datea)} · ${job.usera}`} /> : null}
        {job.remark ? <Line label="Approval remark" value={job.remark} /> : null}
      </div>

      {job.status === "published" && job.slug && careersUrl(job.slug, job.careersbase) ? (
        <a href={careersUrl(job.slug, job.careersbase)} target="_blank" rel="noreferrer" className="block text-xs font-semibold text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2 hover:underline truncate">
          {job.slug}{careersUrl(job.slug, job.careersbase) ? ` · ${careersUrl(job.slug, job.careersbase)}` : ""}
        </a>
      ) : null}

      <Section title="Job description">
        {job.description ? <RichTextDisplay value={job.description} /> : <p className="text-xs text-slate-400">—</p>}
      </Section>

      <Section title={`Attachments (${files.length})`}>
        {files.length ? (
          <div className="flex flex-col items-start gap-1">
            {files.map((f) => <DocLink key={f.uuid} file={f} />)}
          </div>
        ) : (
          <p className="text-xs text-slate-400">No attachments.</p>
        )}
      </Section>

      <Section title={`Apply form questions (${job.form.length})`}>
        {job.form.length ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1 text-[11px] text-slate-700">
            {job.form.map((q, i) => (
              <p key={q.key}>
                <span className="font-bold text-slate-500">{i + 1}.</span> {q.label}
                {q.required ? <span className="text-rose-500"> *</span> : null}
              </p>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400">No extra questions.</p>
        )}
      </Section>

      <Section title="History">
        {history.length ? (
          history
            .slice()
            .reverse()
            .map((h, i, arr) => <TimelineItem key={h.docno} action={h.message} performedBy={h.userc} time={h.datec} isLast={i === arr.length - 1} />)
        ) : (
          <p className="text-xs text-slate-400">—</p>
        )}
      </Section>
    </>
  );
}

/**
 * mode: add | edit | approve. Edit / approve load the job from the backend (labels, rights, history).
 * New job: type a title; matching jobs appear; pick one to fill the form. Save creates a new job
 * (attachments kept in the list are copied from the picked job). The source job is not changed.
 */
export default function JobDrawer({ open, mode, docno, masters, onClose, onSaved }) {
  const isNew = mode === "add";
  const creating = isNew;
  const readOnly = mode === "approve";
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(() => jobPayload(null));
  const [newFiles, setNewFiles] = useState([]);
  const [removeIds, setRemoveIds] = useState([]);
  const [remark, setRemark] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState("");
  const [sourceJobs, setSourceJobs] = useState([]);
  const [cloneFrom, setCloneFrom] = useState(null);
  const [filling, setFilling] = useState(false);

  const sopAckRef = useRef(null);
  /** Module SOP: must be acknowledged before save / approve when required. */
  const sopPermissionType = mode === "approve" ? "authorize" : creating ? "add" : "edit";
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const load = useCallback(async () => {
    try {
      const res = await recruitmentService.getJob(docno);
      setDetail(res.data);
      const next = jobPayload(res.data.job);
      setForm(next);
    } catch (e) {
      toast.error(e.message);
      closeRef.current();
    }
  }, [docno]);

  useEffect(() => {
    if (open && !isNew) load();
  }, [open, isNew, load]);

  useEffect(() => {
    if (!open || !isNew) return undefined;
    let live = true;
    recruitmentService
      .listJobs({ filters: {} })
      .then((res) => {
        if (live) setSourceJobs(Array.isArray(res.data) ? res.data : []);
      })
      .catch((e) => {
        if (live) toast.error(e.message);
      });
    return () => {
      live = false;
    };
  }, [open, isNew]);

  const job = detail?.job;
  /** value = months */
  const expOptions = useMemo(() => (masters.options.experience || []).map((o) => [String(o.value), o.label]), [masters.options.experience]);
  const departmentPicker = useMemo(() => listPicker(masters.departments.map((d) => ({ ...d, detail: "" }))), [masters.departments]);
  const titleMatches = useMemo(
    () =>
      [...sourceJobs]
        .sort((a, b) => Number(b.docno) - Number(a.docno))
        .map((j) => ({ docno: j.docno, title: j.title, hint: jobMatchHint(j) })),
    [sourceJobs]
  );
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function fillFromJob(opt) {
    const sourceDocno = Number(opt?.docno);
    if (!sourceDocno) return;
    setFilling(true);
    try {
      const res = await recruitmentService.getJob(sourceDocno);
      setDetail(res.data);
      const next = jobPayload(res.data.job);
      if (next.targetdt && next.targetdt < todayIst()) next.targetdt = todayIst();
      setForm(next);
      setCloneFrom(sourceDocno);
      setRemoveIds([]);
      setNewFiles([]);
      setErrors({});
    } catch (e) {
      toast.error(e.message);
    } finally {
      setFilling(false);
    }
  }

  async function save() {
    if (saving || filling) return; // Ctrl+S while saving / filling from a match
    if (sopAckRef.current && !sopAckRef.current.assertAcknowledged()) return; // SOP shown → must be ticked
    const next = validate(form, masters.limits);
    setErrors(next);
    if (Object.keys(next).length) return toast.error(next.form || "Please fix the highlighted fields.");
    setSaving("save");
    try {
      const body = { ...form, form: form.form.map(({ _id, optionstext, ...q }) => q) };
      const res = creating
        ? await recruitmentService.createJob(
            cloneFrom ? { ...body, clonefrom: cloneFrom, keepfiles: keptFiles.map((f) => f.uuid) } : body,
            newFiles
          )
        : await recruitmentService.updateJob({ ...body, docno }, newFiles, removeIds);
      toast.success(res.message);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving("");
    }
  }

  async function decide(action) {
    if (saving) return;
    if (sopAckRef.current && !sopAckRef.current.assertAcknowledged()) return; // SOP shown → must be ticked
    if (action === "reject" && !remark.trim()) return toast.warning("Remark is required to reject.");
    setSaving(action);
    try {
      const res = await recruitmentService.approveJob(docno, action, remark.trim());
      toast.success(res.message);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving("");
    }
  }

  const loading = !isNew && !job;
  const keptFiles = (detail?.files || []).filter((f) => !removeIds.includes(f.uuid));

  function addFiles(picked) {
    setNewFiles((list) => {
      const next = [...list, ...picked];
      if (next.length > MAX_NEW_FILES) toast.warning(`Up to ${MAX_NEW_FILES} new files per save.`);
      return next.slice(0, MAX_NEW_FILES);
    });
  }
  const busy = Boolean(saving) || loading || filling;

  let footer;
  if (mode === "approve") {
    footer = (
      <div className="flex flex-wrap items-center justify-end gap-2 w-full">
        <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-sm font-bold text-slate-500">Cancel</button>
        <button
          type="button"
          onClick={() => decide("reject")}
          disabled={busy || !job?.rights.approve}
          className="px-5 py-2 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg flex items-center gap-2 disabled:opacity-50"
        >
          {saving === "reject" ? <Loader2 size={16} className="animate-spin" /> : <XCircle size={16} />} Reject
        </button>
        <button
          type="button"
          onClick={() => decide("approve")}
          disabled={busy || !job?.rights.approve}
          className="px-5 py-2 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-2 disabled:opacity-50"
        >
          {saving === "approve" ? <Loader2 size={16} className="animate-spin" /> : <Shield size={16} />} Approve & Publish
        </button>
      </div>
    );
  } else {
    footer = (
      <div className="flex flex-wrap items-center justify-end gap-2 w-full">
        <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-sm font-bold text-slate-500">Cancel</button>
        <button
          type="button"
          onClick={save}
          disabled={busy}
          title="Ctrl+S"
          className="min-w-[140px] px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 disabled:opacity-50"
        >
          {saving === "save" ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
          {creating ? "Save" : "Update"}
        </button>
      </div>
    );
  }

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={readOnly ? undefined : save}
      title={isNew ? TITLES.add : `${TITLES[mode]} · #${docno}`}
      description={
        isNew
          ? "Type a job title. If a similar job exists, pick it to fill the form, change what you need, then save. Save sends the job for approval."
          : mode === "edit" && !job?.approved
            ? "Save sends the job for approval. Approve publishes it."
            : mode === "edit"
              ? "Saving an approved job takes it off the careers page until it is approved again."
              : undefined
      }
      footer={footer}
      maxWidth="max-w-4xl"
      headerVariant="form"
    >
      {loading ? (
        <div className="py-20 text-center">
          <Loader2 className="animate-spin text-indigo-500 mx-auto mb-3" size={28} />
          <p className="text-xs text-slate-500">Loading job…</p>
        </div>
      ) : (
        <div className="space-y-5 pb-6">
          {job && (!isNew || cloneFrom) ? (
            <div className="p-3 rounded-xl border border-indigo-100 bg-indigo-50/60 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 shadow-sm bg-indigo-600 text-white">
                <Briefcase size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-medium leading-none text-indigo-500">{cloneFrom ? "Filled from " : ""}Job #{job.docno} · {job.department}</p>
                <p className="text-lg font-bold leading-tight text-indigo-950 mt-1 truncate">{job.title}</p>
              </div>
              {cloneFrom ? hrmsPill("New copy", "bg-violet-50 text-violet-700 border-violet-200") : hrmsPill(job.statusdisplay, JOB_STATUS[job.status]?.color)}
            </div>
          ) : null}

          {readOnly ? (
            <>
              <JobInfo job={job} files={detail.files || []} history={detail.history} />
              {mode === "approve" ? (
                <FormTextarea label="Approval remark" hint="Required to reject" rows={2} maxLength={1000} value={remark} onChange={(e) => setRemark(e.target.value)} />
              ) : null}
            </>
          ) : (
            <>
              <Section title="1. Requirement">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    {isNew ? (
                      <TypeableSuggestField
                        label="Job title"
                        required
                        comboboxShell
                        portalMenu
                        heightClass="h-9"
                        placeholder="Type title — matching jobs appear to fill"
                        value={form.title}
                        onChange={(v) => setForm((f) => ({ ...f, title: v }))}
                        staticOptions={String(form.title || "").trim() ? titleMatches : NO_TITLE_MATCHES}
                        optionLabelKey="title"
                        optionIdKey="docno"
                        optionHintKey="hint"
                        preserveOrder
                        onPick={fillFromJob}
                        error={errors.title}
                      />
                    ) : (
                      <TypeableSuggestField
                        label="Job title"
                        required
                        comboboxShell
                        heightClass="h-9"
                        placeholder="Type or pick, e.g. CNC Machine Operator"
                        value={form.title}
                        onChange={(v) => setForm((f) => ({ ...f, title: v }))}
                        staticOptions={masters.suggest?.titles || []}
                        error={errors.title}
                      />
                    )}
                  </div>
                  <SearchableSelect
                    label="Department"
                    required
                    placeholder="Search department..."
                    value={form.department}
                    onChange={(department) => setForm((f) => ({ ...f, department: department || "" }))}
                    fetchService={departmentPicker.fetchService}
                    getByIdService={departmentPicker.getByIdService}
                    dataKey="value"
                    labelKey="label"
                    error={errors.department}
                  />
                  <Field label="No. of positions" required error={errors.positions}>
                    <Input type="number" min={1} max={masters.limits?.maxPositions} value={form.positions} onChange={set("positions")} error={errors.positions} />
                  </Field>
                  <Field label="Needed by" required error={errors.targetdt}>
                    <Input type="date" value={form.targetdt} onChange={set("targetdt")} error={errors.targetdt} />
                  </Field>
                  <Field label="Priority">
                    <Select value={form.priority} onChange={set("priority")} options={toOptions(masters.options.priority)} />
                  </Field>
                  <Field label="Employment type">
                    <Select value={form.jobtype} onChange={set("jobtype")} options={toOptions(masters.options.jobtype)} />
                  </Field>
                  <Field label="Opening">
                    <Select value={form.opening} onChange={set("opening")} options={toOptions(masters.options.opening)} />
                  </Field>
                  <TypeableSuggestField
                    label="Location"
                    comboboxShell
                    heightClass="h-9"
                    placeholder="Type or pick, e.g. Plant 2"
                    value={form.location}
                    onChange={(v) => setForm((f) => ({ ...f, location: v }))}
                    staticOptions={masters.suggest?.locations || []}
                  />
                </div>
              </Section>

              <Section title="2. Candidate needed">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <TypeableSuggestField
                    label="Qualification"
                    comboboxShell
                    heightClass="h-9"
                    placeholder="Type or pick, e.g. ITI / Diploma"
                    value={form.qualification}
                    onChange={(v) => setForm((f) => ({ ...f, qualification: v }))}
                    staticOptions={masters.suggest?.qualifications || []}
                  />
                  <Field label="Experience" required error={errors.expmin || errors.expmax}>
                    <div className="flex items-center gap-2">
                      <Select value={String(form.expmin)} onChange={set("expmin")} options={expOptions} error={errors.expmin} />
                      <span className="text-xs text-slate-400 shrink-0">to</span>
                      <Select placeholder="No max" value={form.expmax === "" || form.expmax == null ? "" : String(form.expmax)} onChange={set("expmax")} options={expOptions} error={errors.expmax} />
                    </div>
                  </Field>
                </div>
                <Field label="Salary (optional)" error={errors.salmin || errors.salmax}>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex shrink-0 border border-slate-300 overflow-hidden h-9">
                      {(masters.options.salper || []).map((o) => (
                        <button
                          key={o.value}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, salper: o.value }))}
                          className={`px-3 text-xs font-bold ${form.salper === o.value ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 flex-1">
                      <Input type="number" min={0} step={form.salper === "month" ? 500 : 1000} placeholder={form.salper === "month" ? "Min, e.g. 15000" : "Min, e.g. 180000"} value={form.salmin} onChange={set("salmin")} error={errors.salmin} />
                      <span className="text-xs text-slate-400 shrink-0">to</span>
                      <Input type="number" min={0} step={form.salper === "month" ? 500 : 1000} placeholder={form.salper === "month" ? "Max, e.g. 20000" : "Max, e.g. 240000"} value={form.salmax} onChange={set("salmax")} error={errors.salmax} />
                    </div>
                  </div>
                </Field>
                <Field label="Key skills">
                  <Input maxLength={1000} placeholder="Comma separated, e.g. CNC, VMC, Drawing reading" value={form.skills} onChange={set("skills")} />
                </Field>
              </Section>

              <Section title="3. Job description">
                <RichTextEditor compact resizable value={form.description} onChange={(html) => setForm((f) => ({ ...f, description: html }))} placeholder="Work, timing, benefits…" />
                <Field label="Attachments">
                  <FilePickBox multiple accept={FILE_ACCEPT} hint="JD, drawing, photo — PDF, DOC, DOCX, JPG or PNG · max 5 MB each, up to 5" onPick={addFiles} />
                  {keptFiles.length || newFiles.length ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1">
                      {keptFiles.map((f) => (
                        <div key={f.uuid} className="flex items-center justify-between gap-2">
                          <DocLink file={f} />
                          <button type="button" title="Remove" onClick={() => setRemoveIds((ids) => [...ids, f.uuid])} className="p-1 text-slate-400 hover:text-rose-600 shrink-0"><X size={13} /></button>
                        </div>
                      ))}
                      {newFiles.map((f, i) => (
                        <div key={`${f.name}-${i}`} className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 min-w-0">
                            <FileText size={13} className="shrink-0" /> <span className="truncate">{f.name}</span>
                            <span className="text-[10px] font-bold uppercase text-emerald-600">New</span>
                          </span>
                          <button type="button" title="Remove" onClick={() => setNewFiles((list) => list.filter((_, j) => j !== i))} className="p-1 text-slate-400 hover:text-rose-600 shrink-0"><X size={13} /></button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </Field>
                <FormTextarea label="Remarks for approver (optional)" rows={2} maxLength={1000} value={form.reason} onChange={set("reason")} />
              </Section>

              <Section title="4. Apply form (what the candidate fills)">
                <ApplyFieldsSetup
                  fields={form.fields}
                  candidateFields={masters.candidatefields || []}
                  modes={masters.options.fieldmode || []}
                  onChange={(fields) => setForm((f) => ({ ...f, fields }))}
                />
                <FormBuilder fields={form.form} onChange={(fields) => setForm((f) => ({ ...f, form: fields }))} fieldTypes={masters.options.fieldtype} fieldWidths={masters.options.fieldwidth} />
              </Section>
            </>
          )}
          <ModuleSopAcknowledgment ref={sopAckRef} key={`${open}-${sopPermissionType}`} isOpen={open} moduleSlug="hrms_job_opening" permissionType={sopPermissionType} />
        </div>
      )}
    </Drawer>
  );
}

/** Name, mobile and email are always required. */
function ApplyFieldsSetup({ fields, candidateFields, modes, onChange }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">Candidate details — choose what this job asks. Hidden fields are not shown on the careers page.</p>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 border border-slate-200 bg-white divide-y lg:divide-y-0 divide-slate-100">
        {candidateFields.map((f) => {
          const current = f.locked ? "required" : fields?.[f.key] || f.mode;
          return (
            <div key={f.key} className="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-slate-100">
              <span className={`text-xs font-semibold ${current === "hidden" ? "text-slate-400 line-through" : "text-slate-700"}`}>{f.label}</span>
              {f.locked ? (
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400 px-2">Always</span>
              ) : (
                <div className="flex border border-slate-200 overflow-hidden shrink-0">
                  {modes.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => onChange({ ...fields, [f.key]: m.value })}
                      className={`px-2 py-1 text-[10px] font-bold ${
                        current === m.value
                          ? m.value === "required" ? "bg-indigo-600 text-white" : m.value === "optional" ? "bg-slate-600 text-white" : "bg-rose-500 text-white"
                          : "bg-white text-slate-500 hover:bg-slate-50"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const NEW_FIELD = { key: "", label: "", type: "text", required: false, options: [], width: "half" };
let nextRowId = 0;
/** Stable React key per question row (saved questions have `key`; new rows get a local id). */
const rowKey = (f) => f.key || f._id;
const splitOptions = (text) => text.split(",").map((o) => o.trim()).filter(Boolean);

/** First problem in the question list, or null (server validates again). */
function formFieldsError(fields) {
  for (const f of fields) {
    if (!f.label.trim()) return "Every question needs a label.";
    if (f.type === "select" && !f.options.length) return `"${f.label}" needs at least one option.`;
  }
  return null;
}

/** Extra questions; name, mobile, email, DOB, qualification, experience, salary and resume are always asked. */
function FormBuilder({ fields, onChange, fieldTypes, fieldWidths, readOnly = false }) {
  const patch = (i, change) => onChange(fields.map((f, n) => (n === i ? { ...f, ...change } : f)));
  const move = (i, step) => {
    const j = i + step;
    if (j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        Extra questions for this job (asked after the candidate details above).
      </p>

      {fields.length === 0 ? (
        <div className="flex flex-col items-center gap-1 py-6 text-slate-400 border border-dashed border-slate-200 rounded-xl">
          <ListChecks size={20} />
          <p className="text-xs">No extra questions</p>
        </div>
      ) : null}

      {fields.map((f, i) => (
        <div key={rowKey(f)} className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <Field label={`Question ${i + 1}`} required className="sm:col-span-4">
              <Input value={f.label} maxLength={100} disabled={readOnly} placeholder="e.g. Current CTC" onChange={(e) => patch(i, { label: e.target.value })} />
            </Field>
            <Field label="Answer type" className="sm:col-span-3">
              <Select value={f.type} disabled={readOnly} onChange={(e) => patch(i, { type: e.target.value })} options={fieldTypes.map((t) => [t.value, t.label])} />
            </Field>
            <Field label="Width" className="sm:col-span-2">
              <div className="flex h-9 border border-slate-200 overflow-hidden">
                {(fieldWidths || []).map((w) => (
                  <button
                    key={w.value}
                    type="button"
                    disabled={readOnly}
                    onClick={() => patch(i, { width: w.value })}
                    className={`flex-1 text-[11px] font-bold ${(f.width || (f.type === "textarea" ? "full" : "half")) === w.value ? "bg-indigo-600 text-white" : "bg-white text-slate-500 hover:bg-slate-50"}`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </Field>
            <label className="sm:col-span-1 flex items-center gap-1.5 text-xs text-slate-600 h-9">
              <input type="checkbox" checked={f.required} disabled={readOnly} onChange={(e) => patch(i, { required: e.target.checked })} />
              Required
            </label>
            {!readOnly ? (
              <div className="sm:col-span-2 flex gap-1 justify-end">
                <button type="button" title="Move up" onClick={() => move(i, -1)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500"><ArrowUp size={14} /></button>
                <button type="button" title="Move down" onClick={() => move(i, 1)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500"><ArrowDown size={14} /></button>
                <button type="button" title="Remove" onClick={() => onChange(fields.filter((_, n) => n !== i))} className="p-2 rounded-lg hover:bg-rose-50 text-rose-500">
                  <Trash2 size={14} />
                </button>
              </div>
            ) : null}
          </div>
          {f.type === "select" ? (
            <Field label="Options (comma separated)" required>
              <Input
                disabled={readOnly}
                value={f.optionstext ?? f.options.join(", ")}
                placeholder="e.g. Day, Night"
                onChange={(e) => patch(i, { optionstext: e.target.value, options: splitOptions(e.target.value) })}
              />
            </Field>
          ) : null}
        </div>
      ))}

      {!readOnly ? (
        <button
          type="button"
          onClick={() => onChange([...fields, { ...NEW_FIELD, _id: `new-${(nextRowId += 1)}` }])}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-dashed border-indigo-300 text-indigo-700 bg-white hover:bg-indigo-50"
        >
          <Plus size={13} /> Add question
        </button>
      ) : null}
    </div>
  );
}
