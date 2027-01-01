"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardList, Loader2, Check, RefreshCw } from "lucide-react";
import { toast } from "react-toastify";

import ServerListPage from "@/ui/common/list/ServerListPage";
import ActionButton from "@/ui/primitives/ActionButton";
import { ListPageAddButton, ListPageDeleteButton, ListPageEditButton, ListPageViewButton, LIST_PAGE_OUTLINE_ACTION } from "@/ui/common/list/listPageCrud";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import { recruitmentService } from "@/apps/hrms/lib/services/hrms";
import { REGISTER_HEADERS, REGISTER_STATUS_COLUMN } from "@/apps/hrms/lib/columns/recruitmentColumns";
import { APPLICATION_MODULE as MODULE, SOURCE_OPTIONS, STAGE_GROUP_OPTIONS, stageGroupOf, SOURCE, listPicker } from "@/apps/hrms/lib/recruitmentUtils";
import Drawer from "@/ui/primitives/Drawer";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";

import ApplicationDrawer from "./ApplicationDrawer";
import { CandidateFields, EMPTY_CANDIDATE, RESUME_ACCEPT, candidateErrors, DynamicFields, FilePickBox, modeOf, Field, Section } from "./CandidateForm";

async function fetchRegister(body) {
  const res = await recruitmentService.listApplications(body);
  return { ...res, data: res.data.map((r) => ({ ...r, stagegroup: stageGroupOf(r.stage) })) };
}

export default function ApplicationsPage() {
  const [jobs, setJobs] = useState(null);
  const [users, setUsers] = useState([]);
  const [limits, setLimits] = useState(null);
  const [entry, setEntry] = useState({ open: false, mode: "add", docno: null });
  const [deleting, setDeleting] = useState(null);
  const [openDocno, setOpenDocno] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const reloadRef = useRef(null);

  useEffect(() => {
    recruitmentService.applicationJobs().then((res) => setJobs(res.data)).catch(() => setJobs([]));
    recruitmentService
      .applicationMasters()
      .then((res) => {
        setUsers(res.data.users);
        setLimits(res.data.limits);
      })
      .catch(() => setUsers([]));
  }, []);

  const reload = useCallback(() => reloadRef.current?.(), []);
  const closeEntry = useCallback(() => setEntry({ open: false, mode: "add", docno: null }), []);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const onSelectionChange = useCallback((id, record) => {
    setSelectedId(id ?? null);
    setSelectedRecord(record ?? null);
  }, []);

  const { openNewModal, openEditModal, openDeleteModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: entry.open || Boolean(deleting) || Boolean(openDocno),
    selectedId,
    getSelectedRow: () => selectedRecord,
    openAdd: () => setEntry({ open: true, mode: "add", docno: null }),
    openEdit: (row) => setEntry({ open: true, mode: "edit", docno: row.docno }),
    canEditSelection: () => Boolean(selectedRecord?.rights?.edit),
    editBlockedMessage: "You do not have edit permission.",
    openDelete: (row) => setDeleting(row),
    canDeleteSelection: () => Boolean(selectedRecord?.rights?.delete),
  });
  /** Jobs open for a new application — decided by the backend (`canapply`). */
  const openJobs = useMemo(() => (jobs || []).filter((j) => j.canapply), [jobs]);

  /** Date range filters on the backend; status and more filters run in the browser. */
  const extraFilters = useMemo(() => [{ label: "Status", key: "stagegroup", variant: "quick", options: STAGE_GROUP_OPTIONS, preserveOrder: true }], []);
  const moreFilters = useMemo(
    () => [
      { label: "Job", key: "jobdocno", variant: "quick", options: [{ value: "", label: "All" }, ...(jobs || []).map((j) => ({ value: String(j.docno), label: `${j.slug || `#${j.docno}`} ${j.title}` }))], preserveOrder: true },
      { label: "Source", key: "source", variant: "quick", options: SOURCE_OPTIONS, preserveOrder: true },
    ],
    [jobs]
  );

  return (
    <ServerListPage
      emptyIcon={ClipboardList}
      fetchList={fetchRegister}
      headers={REGISTER_HEADERS}
      moduleName="Job Applications"
      getRowId={(row) => row.docno}
      defaultToday={false}
      cardConfig={{ titleKey: "name", badgeIndices: [REGISTER_STATUS_COLUMN], detailKeys: ["appno", "slug", "jobtitle", "mobile", "qualification"], footerKey: "stage" }}
      extraFilters={extraFilters}
      moreFilters={moreFilters}
      searchPlaceholder="Name, mobile, job, JA, JO…"
      clientQuickSearch
      applyExtrasOnChange
      showSearchButton={false}
      tableHotkeyProps={tableHotkeyProps}
      onSelectionChange={onSelectionChange}
      onRowDoubleClick={(row) => setOpenDocno(row.docno)}
      toolbarActions={(api) => {
        reloadRef.current = api.reload;
        const row = api.selectedRecord;
        return (
          <>
            <ListPageAddButton module={MODULE} label="New Application" onClick={openNewModal} />
            <ActionButton
              module={MODULE}
              action="edit"
              variant="outline"
              label={syncing ? "Syncing…" : "Sync Website"}
              icon={syncing ? Loader2 : RefreshCw}
              disabled={syncing}
              className={LIST_PAGE_OUTLINE_ACTION}
              onClick={async () => {
                setSyncing(true);
                try {
                  const res = await recruitmentService.syncWebsite();
                  if (res.data?.skipped?.length || res.data?.hostinger === false) toast.warn(res.message || "Website synced.");
                  else toast.success(res.message || "Website synced.");
                  reload();
                } catch (err) {
                  toast.error(err.message || "Website sync failed.");
                } finally {
                  setSyncing(false);
                }
              }}
            />
            <ListPageEditButton module={MODULE} disabled={!row?.rights?.edit} record={row} onClick={openEditModal} />
            <ListPageViewButton module={MODULE} disabled={!row} record={row} onClick={() => setOpenDocno(row.docno)} />
            <ListPageDeleteButton module={MODULE} disabled={!row?.rights?.delete} onClick={openDeleteModal} />
            {jobs === null ? <Loader2 size={14} className="animate-spin text-slate-400" /> : null}
          </>
        );
      }}
    >
      <CandidateEntryDrawer
        key={entry.open ? `${entry.mode}-${entry.docno ?? "new"}` : "closed"}
        open={entry.open}
        mode={entry.mode}
        editDocno={entry.docno}
        jobs={openJobs}
        allJobs={jobs || []}
        limits={limits}
        onClose={closeEntry}
        onSaved={reload}
      />
      <DeleteModal
        item={deleting}
        onClose={() => setDeleting(null)}
        onSuccess={reload}
        service={{ delete: (docno, reason) => recruitmentService.deleteApplication(docno, reason) }}
        entityLabel="Application"
        idKey="docno"
        titleKey="name"
        title="Delete application"
        confirmPrompt="Delete this application? It is removed from the lists; the reason is saved in the history."
        requireRemark
        remarkLabel="Delete reason"
        successMessage="Application deleted."
        moduleSlug={MODULE}
      />
      <ApplicationDrawer key={openDocno || "none"} open={Boolean(openDocno)} appDocno={openDocno} users={users} onClose={() => setOpenDocno(null)} onChanged={reload} />
    </ServerListPage>
  );
}

const SOURCE_PICKER = listPicker([
  { value: "hr", label: "HR", detail: "Candidate came to HR / walk-in" },
  { value: "reference", label: "Reference", detail: "Referred by an employee or contact" },
]);
const CANDIDATE_KEYS = Object.keys(EMPTY_CANDIDATE);

/** Edit keeps job, stage and uploaded files; details, source and text answers can be corrected. */
function CandidateEntryDrawer({ open, mode, editDocno, jobs, allJobs, limits, onClose, onSaved }) {
  const isEdit = mode === "edit";
  const [jobDocno, setJobDocno] = useState("");
  const [candidate, setCandidate] = useState(EMPTY_CANDIDATE);
  const [source, setSource] = useState("hr");
  const [answers, setAnswers] = useState({});
  const [resume, setResume] = useState(null);
  const [current, setCurrent] = useState(null);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const sopAckRef = useRef(null);
  const job = (isEdit ? allJobs : jobs).find((j) => String(j.docno) === jobDocno) || null;
  const jobPicker = useMemo(
    () =>
      listPicker(
        jobs.map((j) => ({
          value: String(j.docno),
          label: `${j.slug || `#${j.docno}`} ${j.title}`,
          detail: [j.department, j.experiencedisplay, `${j.positions - j.filled} open`].filter(Boolean).join(" · "),
        }))
      ),
    [jobs]
  );

  useEffect(() => {
    if (!open || !isEdit || !editDocno) return;
    recruitmentService
      .getApplication(editDocno)
      .then((res) => {
        const a = res.data.application;
        setCurrent(a);
        setJobDocno(String(a.jobdocno));
        setSource(a.source);
        setCandidate(Object.fromEntries(CANDIDATE_KEYS.map((k) => [k, a[k] == null ? "" : String(a[k])])));
        setAnswers(Object.fromEntries(a.answers.filter((x) => x.type !== "file").map((x) => [x.key, x.value])));
      })
      .catch((e) => {
        toast.error(e.message);
        onClose();
      });
  }, [open, isEdit, editDocno, onClose]);

  async function save() {
    if (saving) return; // Ctrl+S while saving
    if (sopAckRef.current && !sopAckRef.current.assertAcknowledged()) return; // SOP shown → must be ticked
    if (!job) return toast.error("Select the job.");
    const errs = candidateErrors(candidate, limits, job.fields);
    setFieldErrors(errs);
    if (Object.keys(errs).length) return toast.error("Please correct the highlighted fields.");
    if (!isEdit && modeOf(job.fields, "resume") === "required" && !resume) return toast.error("Resume is required.");
    setSaving(true);
    try {
      if (isEdit) await recruitmentService.updateApplication({ ...candidate, docno: current.docno, source, answers });
      else await recruitmentService.createApplication({ ...candidate, source, jobdocno: job.docno, answers }, resume);
      toast.success(isEdit ? "Application updated." : "Application saved.");
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  const footer = (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
      <p className="text-[11px] sm:text-xs text-slate-500 order-2 sm:order-1">
        {isEdit ? "Changes are saved in the application history." : "Filled by you on behalf of the candidate."}
      </p>
      <div className="flex items-center justify-end gap-3 order-1 sm:order-2 shrink-0">
        <button type="button" onClick={onClose} disabled={saving} className="px-5 py-2.5 text-sm font-bold text-slate-500">
          Close
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving || (isEdit && !current)}
          title="Ctrl+S"
          className="min-w-[140px] px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 disabled:opacity-50"
        >
          {saving ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
          {saving ? "Saving…" : isEdit ? "Save changes" : "Save"}
        </button>
      </div>
    </div>
  );

  const loadingEdit = isEdit && !current;
  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={save}
      title={isEdit ? `Edit Application${current ? ` · #${current.docno}` : ""}` : "New Application"}
      footer={footer}
      maxWidth="max-w-4xl"
      headerVariant="form"
    >
      {loadingEdit ? (
        <div className="py-20 text-center">
          <Loader2 className="animate-spin text-indigo-500 mx-auto mb-3" size={28} />
          <p className="text-xs text-slate-500">Loading application…</p>
        </div>
      ) : (
        <div className="space-y-5 pb-6">
          <Section title="1. Job & source">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                {isEdit ? (
                  <Field label="Job">
                    <div className="h-9 px-3 flex items-center border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700 truncate">
                      {job?.slug || current.slug || `#${job?.docno}`} {job?.title ?? current.jobtitle}
                    </div>
                  </Field>
                ) : (
                  <SearchableSelect
                    label="Job (open for applications)"
                    required
                    placeholder={jobs.length ? "Search job..." : "No published job"}
                    value={jobDocno}
                    onChange={(v) => {
                      setJobDocno(v || "");
                      setAnswers({});
                      setFieldErrors({});
                    }}
                    fetchService={jobPicker.fetchService}
                    getByIdService={jobPicker.getByIdService}
                    dataKey="value"
                    labelKey="label"
                    subLabelKey="detail"
                    preserveApiOrder
                  />
                )}
              </div>
              {current?.source === "public" || current?.source === "website" ? (
                <Field label="Source">
                  <div className="h-9 px-3 flex items-center border border-slate-200 bg-slate-50 text-sm text-slate-600">{SOURCE[current.source]}</div>
                </Field>
              ) : (
                <SearchableSelect
                  label="Source"
                  required
                  value={source}
                  onChange={(v) => setSource(v || "hr")}
                  fetchService={SOURCE_PICKER.fetchService}
                  getByIdService={SOURCE_PICKER.getByIdService}
                  dataKey="value"
                  labelKey="label"
                  subLabelKey="detail"
                  preserveApiOrder
                />
              )}
            </div>
            {job ? (
              <p className="text-[11px] text-slate-500 border border-indigo-100 bg-indigo-50/60 px-3 py-2">
                <b className="text-indigo-700">{job.department}</b>
                {job.experiencedisplay ? ` · ${job.experiencedisplay}` : ""}
                {job.salarydisplay ? ` · ${job.salarydisplay}` : ""}
                {` · ${Math.max(job.positions - job.filled, 0)} of ${job.positions} open`}
              </p>
            ) : null}
          </Section>

          {!job ? (
            <div className="py-10 text-center border border-dashed border-slate-200 text-xs text-slate-400">
              Select the job — its application form appears here.
            </div>
          ) : (
            <>
              <CandidateFields value={candidate} onChange={setCandidate} errors={fieldErrors} limits={limits} fields={job.fields} />
              <DynamicFields form={isEdit ? (job.form || []).filter((f) => f.type !== "file") : job.form} answers={answers} onChange={setAnswers} />
              {isEdit ? (
                <p className="text-[11px] text-slate-400">Resume and uploaded files stay as they are (see View).</p>
              ) : modeOf(job.fields, "resume") !== "hidden" ? (
                <Section title="Resume">
                  <FilePickBox accept={RESUME_ACCEPT} hint="PDF, DOC or DOCX · max 5 MB" selected={resume?.name} onPick={(files) => setResume(files[0])} />
                </Section>
              ) : null}
            </>
          )}
          <ModuleSopAcknowledgment ref={sopAckRef} key={`${open}-${mode}`} isOpen={open} moduleSlug={MODULE} permissionType={isEdit ? "edit" : "add"} />
        </div>
      )}
    </Drawer>
  );
}
