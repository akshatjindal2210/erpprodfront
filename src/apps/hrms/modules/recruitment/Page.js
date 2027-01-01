"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BriefcaseBusiness, Clock, List, Loader2, Lock, LockOpen, RefreshCw } from "lucide-react";
import { toast } from "react-toastify";

import ServerListPage from "@/ui/common/list/ServerListPage";
import ActionButton from "@/ui/primitives/ActionButton";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import {
  ListPageAddButton, ListPageApproveButton, ListPageDeleteButton, ListPageEditButton, ListPageViewButton, LIST_PAGE_OUTLINE_ACTION,
} from "@/ui/common/list/listPageCrud";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { recruitmentService } from "@/apps/hrms/lib/services/hrms";
import { JOB_HEADERS, JOB_STATUS_COLUMN } from "@/apps/hrms/lib/columns/recruitmentColumns";
import { RECRUITMENT_MODULE as MODULE } from "@/apps/hrms/lib/recruitmentUtils";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import JobDetailPage from "./JobDetailPage";
import JobDrawer from "./JobDrawer";

const deleteService = { delete: (docno) => recruitmentService.deleteJob(docno) };
const closeService = { delete: (docno, remark) => recruitmentService.closeJob(docno, remark) };
const reopenService = { delete: (docno, remark) => recruitmentService.reopenJob(docno, remark) };
const EMPTY_MASTERS = { departments: [], users: [], candidatefields: [], options: { fieldmode: [], fieldwidth: [], experience: [], status: [], priority: [], jobtype: [], opening: [], salper: [], fieldtype: [], due: [] } };
const withAll = (list) => [{ value: "", label: "All" }, ...list];
const PAGE_TABS = [
  { id: "register", label: "Register", icon: List },
  { id: "pending", label: "Pending", icon: Clock },
];
const VIEW_OPTIONS = [
  { label: "Action Pending", value: "action" },
  { label: "Report", value: "report" },
];
const PENDING_ROW = "[&_td]:!bg-amber-50 [&_td:first-child]:!shadow-[inset_3px_0_0_0_#f59e0b]";
const REJECTED_ROW = "[&_td]:!bg-rose-50 [&_td:first-child]:!shadow-[inset_3px_0_0_0_#f43f5e]";
const jobNeedsAction = (row) => !row?.approved;
const jobInReport = (row) => row?.approved === true && row?.status === "published";
const IGNORE_JOBVIEW = ["jobview"];

/** Buttons show by page permission; enabled by `row.rights` from the backend. */
export default function RecruitmentPage() {
  const [masters, setMasters] = useState(EMPTY_MASTERS);
  const [drawer, setDrawer] = useState({ open: false, mode: "add", job: null });
  const [deleting, setDeleting] = useState(null);
  const [closing, setClosing] = useState(null);
  const [reopening, setReopening] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [detailKey, setDetailKey] = useState(0);
  const [pageTab, setPageTab] = useState("pending");
  const [pickedView, setPickedView] = useState(null);
  const [loadedJobs, setLoadedJobs] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const setListParamsRef = useRef(null);
  const registerRangeRef = useRef(null);
  const reloadRef = useRef(null);
  const router = useRouter();
  const pathname = usePathname();
  const jobParam = Number(useSearchParams().get("job")) || null;

  useEffect(() => {
    recruitmentService.masters().then((res) => setMasters(res.data)).catch((e) => toast.error(e.message));
  }, []);

  const reload = () => {
    reloadRef.current?.();
    setDetailKey((k) => k + 1);
  };
  const openDrawer = useCallback((mode, job = null) => setDrawer({ open: true, mode, job }), []);
  const openJob = useCallback((docno) => router.push(`${pathname}?job=${docno}`), [router, pathname]);
  const backToList = useCallback(() => router.push(pathname), [router, pathname]);

  const modals = (
    <>
      <JobDrawer
        key={drawer.open ? `${drawer.mode}-${drawer.job?.docno ?? "new"}` : "closed"}
        open={drawer.open}
        mode={drawer.mode}
        docno={drawer.job?.docno}
        masters={masters}
        onClose={() => setDrawer({ open: false, mode: "add", job: null })}
        onSaved={reload}
      />
      <DeleteModal
        item={deleting}
        onClose={() => setDeleting(null)}
        onSuccess={() => {
          if (jobParam) backToList();
          reload();
        }}
        service={deleteService}
        entityLabel="Job"
        idKey="docno"
        titleKey="title"
        moduleSlug={MODULE}
      />
      <DeleteModal
        item={closing}
        onClose={() => setClosing(null)}
        onSuccess={reload}
        service={closeService}
        entityLabel="Job"
        idKey="docno"
        titleKey="title"
        title="Close job"
        confirmPrompt="Close this job? It is removed from the careers page and takes no new applications. You can reopen it later."
        confirmButtonLabel="Close"
        showRemark
        remarkLabel="Remark"
        successMessage="Job closed."
      />
      <DeleteModal
        item={reopening}
        onClose={() => setReopening(null)}
        onSuccess={reload}
        service={reopenService}
        entityLabel="Job"
        idKey="docno"
        titleKey="title"
        title="Reopen job"
        confirmPrompt="Reopen this job? It goes back on the careers page (same link) and takes applications again."
        confirmButtonLabel="Reopen"
        showRemark
        remarkLabel="Remark"
        successMessage="Job reopened."
      />
    </>
  );

  const onSelectionChange = useCallback((id, record) => {
    setSelectedId(id ?? null);
    setSelectedRecord(record ?? null);
  }, []);

  const { openNewModal, openEditModal, openApproveModal, openDeleteModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: drawer.open || Boolean(deleting) || Boolean(closing) || Boolean(reopening),
    selectedId,
    getSelectedRow: () => selectedRecord,
    openAdd: () => openDrawer("add"),
    openEdit: (row) => openDrawer("edit", row),
    canEditSelection: () => Boolean(selectedRecord?.rights.edit),
    editBlockedMessage: "Job can be edited only before approval (after approval: super admin only). Saving an approved job sends it for approval again.",
    openApprove: (row) => openDrawer("approve", row),
    canApproveSelection: () => Boolean(selectedRecord?.rights.approve),
    approveBlockedMessage: "Only a pending job can be approved.",
    openDelete: (row) => setDeleting(row),
    canDeleteSelection: () => Boolean(selectedRecord?.rights.delete),
  });

  const isRegister = pageTab === "register";
  const fetchJobs = useCallback(async (body) => {
    const res = await recruitmentService.listJobs({
      ...body,
      filters: { ...body?.filters, tab: isRegister ? "register" : "pending" },
    });
    registerRangeRef.current = isRegister ? res?.filters || null : null;
    return res;
  }, [isRegister]);
  const extraFilters = useMemo(() => (
    isRegister
      ? [{ label: "Status", key: "status", variant: "quick", options: withAll(masters.options.status), preserveOrder: true }]
      : [{ label: "View", key: "jobview", variant: "quick", options: VIEW_OPTIONS, preserveOrder: true }]
  ), [isRegister, masters]);
  const moreFilters = useMemo(
    () => [
      { label: "Department", key: "department", variant: "quick", options: withAll(masters.departments) },
      { label: "Priority", key: "priority", variant: "quick", options: withAll(masters.options.priority), preserveOrder: true },
      { label: "Due", key: "duestate", variant: "quick", options: withAll(masters.options.due), preserveOrder: true },
    ],
    [masters]
  );
  const actionCount = useMemo(() => loadedJobs.filter(jobNeedsAction).length, [loadedJobs]);
  /** Pending View: user pick, else Action Pending while loading or when a job still needs action, else Report. */
  const jobView = pickedView || (listLoading || actionCount > 0 ? "action" : "report");
  const onListChange = useCallback(({ rows, loading, params, setParams }) => {
    setLoadedJobs(rows);
    setListLoading(loading);
    setListParamsRef.current = setParams;
    const from = registerRangeRef.current?.from_date;
    const to = registerRangeRef.current?.to_date;
    if (!isRegister || loading || (params.fromDate && params.toDate) || !from || !to) return;
    setParams((prev) => (prev.fromDate && prev.toDate ? prev : { ...prev, fromDate: from, toDate: to }));
  }, [isRegister]);
  useEffect(() => {
    if (isRegister || listLoading) return;
    setListParamsRef.current?.((prev) => (prev.jobview === jobView ? prev : { ...prev, jobview: jobView }));
  }, [isRegister, jobView, listLoading, loadedJobs]);
  const filterRows = useCallback((row) => {
    if (isRegister) return true;
    if (jobView === "report") return jobInReport(row);
    return jobNeedsAction(row);
  }, [isRegister, jobView]);
  const switchTab = useCallback((id) => {
    setPageTab(id);
    setPickedView(null);
    setLoadedJobs([]);
    setListLoading(true);
    setSelectedId(null);
    setSelectedRecord(null);
  }, []);

  if (jobParam) {
    return (
      <>
        <JobDetailPage
          key={jobParam}
          docno={jobParam}
          users={masters.users}
          reloadKey={detailKey}
          onBack={backToList}
          onOpenJob={openJob}
          actions={{
            edit: (job) => openDrawer("edit", job),
            approve: (job) => openDrawer("approve", job),
            remove: (job) => setDeleting(job),
            close: (job) => setClosing(job),
            reopen: (job) => setReopening(job),
          }}
        />
        {modals}
      </>
    );
  }

  return (
    <ServerListPage
      key={pageTab}
      emptyIcon={BriefcaseBusiness}
      fetchList={fetchJobs}
      headers={JOB_HEADERS}
      moduleName="Jobs"
      getRowId={(row) => row.docno}
      defaultToday={false}
      viewModule={isRegister ? MODULE : undefined}
      dateDefaultSpanDays={isRegister ? 0 : undefined}
      showDate={isRegister}
      tabs={<ImsSegmentedTabs active={pageTab} onChange={switchTab} tabs={PAGE_TABS} />}
      cardConfig={{ titleKey: "title", badgeIndices: [JOB_STATUS_COLUMN], detailKeys: ["slug", "department", "experiencedisplay", "targetdt"], footerKey: "statusdisplay" }}
      extraFilters={extraFilters}
      moreFilters={moreFilters}
      defaultExtraFilters={isRegister ? null : { jobview: "action" }}
      ignoreClientFilterKeys={IGNORE_JOBVIEW}
      filterRows={filterRows}
      onListChange={onListChange}
      onExtraFilterChange={(key, value) => {
        if (!isRegister && key === "jobview") setPickedView(value);
      }}
      onFiltersReset={() => setPickedView(null)}
      getRowClassName={(row) => (row.status === "pending" ? PENDING_ROW : row.status === "rejected" ? REJECTED_ROW : "")}
      searchPlaceholder="Title, department, location, JO…"
      clientQuickSearch
      applyExtrasOnChange
      showSearchButton={isRegister}
      tableHotkeyProps={tableHotkeyProps}
      onSelectionChange={onSelectionChange}
      onRowDoubleClick={(row) => openJob(row.docno)}
      toolbarActions={(api) => {
        reloadRef.current = api.reload;
        const row = api.selectedRecord;
        return (
          <>
            <ListPageAddButton module={MODULE} label="New Job" onClick={openNewModal} />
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
                  const res = await recruitmentService.syncWebsiteJobs();
                  if (res.data?.hostinger === false) toast.warn(res.message || "Published jobs synced locally.");
                  else toast.success(res.message || "Published jobs synced.");
                } catch (err) {
                  toast.error(err.message || "Website sync failed.");
                } finally {
                  setSyncing(false);
                }
              }}
            />
            <ListPageEditButton module={MODULE} disabled={!row?.rights.edit} record={row} onClick={openEditModal} />
            <ListPageViewButton module={MODULE} disabled={!row} record={row} onClick={() => openJob(row.docno)} />
            <ListPageApproveButton module={MODULE} disabled={!row?.rights.approve} record={row} onClick={openApproveModal} />
            <ListPageDeleteButton module={MODULE} disabled={!row?.rights.delete} onClick={openDeleteModal} />
            {row?.rights.reopen && (
              <ActionButton
                module={MODULE}
                action="edit"
                variant="outline"
                label="Reopen"
                icon={LockOpen}
                onClick={() => setReopening(row)}
                className={LIST_PAGE_OUTLINE_ACTION}
              />
            )}
            {row?.rights.close && (
              <ActionButton
                module={MODULE}
                action="edit"
                variant="outline"
                label="Close"
                icon={Lock}
                onClick={() => setClosing(row)}
                className={LIST_PAGE_OUTLINE_ACTION}
              />
            )}
          </>
        );
      }}
    >
      {modals}
    </ServerListPage>
  );
}
