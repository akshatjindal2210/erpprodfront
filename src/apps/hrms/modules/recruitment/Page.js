"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BriefcaseBusiness, Copy, Lock, LockOpen } from "lucide-react";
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
import JobDetailPage from "./JobDetailPage";
import JobDrawer from "./JobDrawer";

const deleteService = { delete: (docno) => recruitmentService.deleteJob(docno) };
const closeService = { delete: (docno, remark) => recruitmentService.closeJob(docno, remark) };
const reopenService = { delete: (docno, remark) => recruitmentService.reopenJob(docno, remark) };
const EMPTY_MASTERS = { departments: [], users: [], candidatefields: [], options: { fieldmode: [], fieldwidth: [], experience: [], status: [], priority: [], jobtype: [], opening: [], salper: [], fieldtype: [], due: [] } };
const withAll = (list) => [{ value: "", label: "All" }, ...list];

/** Buttons show by page permission; enabled by `row.rights` from the backend. */
export default function RecruitmentPage() {
  const [masters, setMasters] = useState(EMPTY_MASTERS);
  const [drawer, setDrawer] = useState({ open: false, mode: "add", job: null });
  const [deleting, setDeleting] = useState(null);
  const [closing, setClosing] = useState(null);
  const [reopening, setReopening] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [detailKey, setDetailKey] = useState(0);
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

  /** Opens the drawer filled from this job; the new job is created only on Save. */
  const cloneJob = (row) => openDrawer("clone", row);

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
        confirmPrompt="Close this job? It is removed from the careers page and takes no more applications."
        confirmButtonLabel="Close Job"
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
        confirmButtonLabel="Reopen Job"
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
    editBlockedMessage: "Job can be edited only before approval (after approval: super admin only).",
    openApprove: (row) => openDrawer("approve", row),
    canApproveSelection: () => Boolean(selectedRecord?.rights.approve),
    approveBlockedMessage: "Only a pending job can be approved.",
    openDelete: (row) => setDeleting(row),
    canDeleteSelection: () => Boolean(selectedRecord?.rights.delete),
  });

  /** Date range filters on the backend; status and more filters run in the browser. */
  const extraFilters = useMemo(
    () => [{ label: "Status", key: "status", variant: "quick", options: withAll(masters.options.status), preserveOrder: true }],
    [masters]
  );
  const moreFilters = useMemo(
    () => [
      { label: "Department", key: "department", variant: "quick", options: withAll(masters.departments) },
      { label: "Priority", key: "priority", variant: "quick", options: withAll(masters.options.priority), preserveOrder: true },
      { label: "Due", key: "duestate", variant: "quick", options: withAll(masters.options.due), preserveOrder: true },
    ],
    [masters]
  );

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
            clone: cloneJob,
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
      emptyIcon={BriefcaseBusiness}
      fetchList={recruitmentService.listJobs}
      headers={JOB_HEADERS}
      moduleName="Jobs"
      getRowId={(row) => row.docno}
      defaultToday={false}
      cardConfig={{ titleKey: "title", badgeIndices: [JOB_STATUS_COLUMN], detailKeys: ["department", "experiencedisplay", "targetdt"], footerKey: "statusdisplay" }}
      extraFilters={extraFilters}
      moreFilters={moreFilters}
      searchPlaceholder="Title, department, location…"
      clientQuickSearch
      applyExtrasOnChange
      showSearchButton={false}
      tableHotkeyProps={tableHotkeyProps}
      onSelectionChange={onSelectionChange}
      onRowDoubleClick={(row) => openJob(row.docno)}
      toolbarActions={(api) => {
        reloadRef.current = api.reload;
        const row = api.selectedRecord;
        return (
          <>
            <ListPageAddButton module={MODULE} label="New Job" onClick={openNewModal} />
            <ListPageEditButton module={MODULE} disabled={!row?.rights.edit} record={row} onClick={openEditModal} />
            <ListPageViewButton module={MODULE} disabled={!row} record={row} onClick={() => openJob(row.docno)} />
            <ListPageApproveButton module={MODULE} disabled={!row?.rights.approve} record={row} onClick={openApproveModal} />
            <ListPageDeleteButton module={MODULE} disabled={!row?.rights.delete} onClick={openDeleteModal} />
            <ActionButton
              module={MODULE}
              action="add"
              variant="outline"
              label="Clone"
              icon={Copy}
              disabled={!row?.rights.clone}
              onClick={() => cloneJob(row)}
              className={LIST_PAGE_OUTLINE_ACTION}
            />
            <ActionButton
              module={MODULE}
              action="edit"
              variant="outline"
              label="Close"
              icon={Lock}
              disabled={!row?.rights.close}
              onClick={() => setClosing(row)}
              className={LIST_PAGE_OUTLINE_ACTION}
            />
            {row?.rights.reopen ? (
              <ActionButton
                module={MODULE}
                action="edit"
                variant="outline"
                label="Reopen"
                icon={LockOpen}
                onClick={() => setReopening(row)}
                className={LIST_PAGE_OUTLINE_ACTION}
              />
            ) : null}
          </>
        );
      }}
    >
      {modals}
    </ServerListPage>
  );
}
