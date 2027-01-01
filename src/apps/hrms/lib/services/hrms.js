import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/hrms/lib/config/endpoints";

export const attendanceLogService = {
  list(body = {}) {
    return api(ENDPOINTS.ATTENDANCE_LOG.LIST, { method: "POST", body });
  },
  sync(body = {}) {
    return api(ENDPOINTS.ATTENDANCE_LOG.SYNC, { method: "POST", body });
  },
  delete(id) {
    return api(ENDPOINTS.ATTENDANCE_LOG.DELETE, { method: "POST", body: typeof id === "object" ? id : { id } });
  },
  image(body = {}) {
    return api(ENDPOINTS.ATTENDANCE_LOG.IMAGE, { method: "POST", body });
  },
};

export const attendanceService = {
  list(body = {}) {
    return api(ENDPOINTS.ATTENDANCE.LIST, { method: "POST", body });
  },
  preview(body) {
    return api(ENDPOINTS.ATTENDANCE.PREVIEW, { method: "POST", body });
  },
  calc(body) {
    return api(ENDPOINTS.ATTENDANCE.CALC, { method: "POST", body });
  },
  submit(body) {
    return api(ENDPOINTS.ATTENDANCE.SUBMIT, { method: "POST", body });
  },
  update(body) {
    return api(ENDPOINTS.ATTENDANCE.UPDATE, { method: "POST", body });
  },
  delete(id) {
    return api(ENDPOINTS.ATTENDANCE.DELETE, { method: "POST", body: typeof id === "object" ? id : { id } });
  },
};

export const otApprovalService = {
  list(body = {}) {
    return api(ENDPOINTS.OT_APPROVAL.LIST, { method: "POST", body });
  },
  approve(body) {
    return api(ENDPOINTS.OT_APPROVAL.APPROVE, { method: "POST", body });
  },
  reject(body) {
    return api(ENDPOINTS.OT_APPROVAL.REJECT, { method: "POST", body });
  },
};

export const gatePassService = {
  list(body = {}) {
    return api(ENDPOINTS.GATE_PASS.LIST, { method: "POST", body });
  },
  submit(body) {
    return api(ENDPOINTS.GATE_PASS.SUBMIT, { method: "POST", body });
  },
  update(body) {
    return api(ENDPOINTS.GATE_PASS.UPDATE, { method: "POST", body });
  },
  verifyApprove(body) {
    return api(ENDPOINTS.GATE_PASS.VERIFY_APPROVE, { method: "POST", body });
  },
  verifyManager(body) {
    return api(ENDPOINTS.GATE_PASS.VERIFY_MANAGER, { method: "POST", body });
  },
  view(id) {
    return api(ENDPOINTS.GATE_PASS.VIEW, { method: "POST", body: { id } });
  },
  scan(body) {
    return api(ENDPOINTS.GATE_PASS.SCAN, { method: "POST", body });
  },
  delete(id) {
    return api(ENDPOINTS.GATE_PASS.DELETE, { method: "POST", body: typeof id === "object" ? id : { id } });
  },
};

export const leaveService = {
  list(body = {}) {
    return api(ENDPOINTS.LEAVE.LIST, { method: "POST", body });
  },
  submit(body) {
    return api(ENDPOINTS.LEAVE.SUBMIT, { method: "POST", body });
  },
  update(body) {
    return api(ENDPOINTS.LEAVE.UPDATE, { method: "POST", body });
  },
  verifyApprove(body) {
    return api(ENDPOINTS.LEAVE.VERIFY_APPROVE, { method: "POST", body });
  },
  verifyManager(body) {
    return api(ENDPOINTS.LEAVE.VERIFY_MANAGER, { method: "POST", body });
  },
  delete(id) {
    return api(ENDPOINTS.LEAVE.DELETE, { method: "POST", body: typeof id === "object" ? id : { id } });
  },
};

export const loanService = {
  list(body = {}) {
    return api(ENDPOINTS.LOAN.LIST, { method: "POST", body });
  },
  submit(body) {
    return api(ENDPOINTS.LOAN.SUBMIT, { method: "POST", body });
  },
  update(body) {
    return api(ENDPOINTS.LOAN.UPDATE, { method: "POST", body });
  },
  verifyApprove(body) {
    return api(ENDPOINTS.LOAN.VERIFY_APPROVE, { method: "POST", body });
  },
  verifyManager(body) {
    return api(ENDPOINTS.LOAN.VERIFY_MANAGER, { method: "POST", body });
  },
  delete(id) {
    return api(ENDPOINTS.LOAN.DELETE, { method: "POST", body: typeof id === "object" ? id : { id } });
  },
  deductionsList(body) {
    return api(ENDPOINTS.LOAN.DEDUCTIONS_LIST, { method: "POST", body });
  },
};

export const loanDeductionService = {
  list(body = {}) {
    return api(ENDPOINTS.LOAN_DEDUCTION.LIST, { method: "POST", body });
  },
  detail(body) {
    return api(ENDPOINTS.LOAN_DEDUCTION.DETAIL, { method: "POST", body });
  },
  mark(body) {
    return api(ENDPOINTS.LOAN_DEDUCTION.MARK, { method: "POST", body });
  },
  undo(body) {
    return api(ENDPOINTS.LOAN_DEDUCTION.UNDO, { method: "POST", body });
  },
  approve(body) {
    return api(ENDPOINTS.LOAN_DEDUCTION.APPROVE, { method: "POST", body });
  },
  extra(body) {
    return api(ENDPOINTS.LOAN_DEDUCTION.EXTRA, { method: "POST", body });
  },
  extraUpdate(body) {
    return api(ENDPOINTS.LOAN_DEDUCTION.EXTRA_UPDATE, { method: "POST", body });
  },
  extraDelete(body) {
    return api(ENDPOINTS.LOAN_DEDUCTION.EXTRA_DELETE, { method: "POST", body });
  },
  delete(id) {
    return api(ENDPOINTS.LOAN_DEDUCTION.EXTRA_DELETE, { method: "POST", body: { id } });
  },
};

export const employeeService = {
  list(body = {}) {
    return api(ENDPOINTS.EMPLOYEE.LIST, { method: "POST", body });
  },
  sync(body = {}) {
    return api(ENDPOINTS.EMPLOYEE.SYNC, { method: "POST", body });
  },
  helper(body = {}) {
    return api(ENDPOINTS.EMPLOYEE.HELPER, { method: "POST", body });
  },
  updateMachine(body = {}) {
    return api(ENDPOINTS.EMPLOYEE.MACHINE_UPDATE, { method: "POST", body });
  },
  deactivateMachine(body = {}) {
    return api(ENDPOINTS.EMPLOYEE.MACHINE_DEACTIVATE, { method: "POST", body });
  },
};

const R = ENDPOINTS.RECRUITMENT;
const post = (url, body = {}) => api(url, { method: "POST", body });

/** Candidate fields + answers + resume as multipart. File answers go as `file_<key>`, the rest as JSON. */
function candidateForm(body, resume) {
  const form = new FormData();
  const { answers = {}, ...fields } = body;
  Object.entries(fields).forEach(([key, value]) => {
    if (value != null) form.append(key, String(value));
  });
  const text = {};
  Object.entries(answers).forEach(([key, value]) => {
    if (value instanceof File) form.append(`file_${key}`, value);
    else text[key] = value;
  });
  form.append("answers", JSON.stringify(text));
  if (resume) form.append("resume", resume);
  return form;
}

/** Job fields as multipart (form = JSON) + new `attachments` (common documents upload) + `removefiles` (document ids). */
function jobForm(body, attachments = [], removeFiles = []) {
  const form = new FormData();
  Object.entries(body).forEach(([key, value]) => {
    if (value == null) return;
    form.append(key, typeof value === "object" ? JSON.stringify(value) : String(value));
  });
  attachments.forEach((file) => form.append("attachments", file));
  if (removeFiles.length) form.append("removefiles", JSON.stringify(removeFiles));
  return form;
}

export const recruitmentService = {
  listJobs: (body) => post(R.JOB_LIST, body),
  getJob: (docno) => post(R.JOB_GET, { docno }),
  createJob: (body, attachments) => post(R.JOB_CREATE, jobForm(body, attachments)),
  updateJob: (body, attachments, removeFiles) => post(R.JOB_UPDATE, jobForm(body, attachments, removeFiles)),
  approveJob: (docno, action, remark) => post(R.JOB_APPROVE, { docno, action, remark }),
  closeJob: (docno, remark) => post(R.JOB_CLOSE, { docno, remark }),
  reopenJob: (docno, remark) => post(R.JOB_REOPEN, { docno, remark }),
  deleteJob: (docno) => post(R.JOB_DELETE, { docno }),
  syncWebsiteJobs: () => post(R.JOB_SYNC, {}),
  /** Job discussion, or one application's (`appdocno`): text + files (field `files`). Returns the whole chat. */
  addChat: ({ jobdocno, appdocno, message, replyto }, files = []) => {
    const form = new FormData();
    form.append("jobdocno", String(jobdocno));
    if (appdocno) form.append("appdocno", String(appdocno));
    form.append("message", message || "");
    if (replyto) form.append("replyto", String(replyto));
    files.forEach((file) => form.append("files", file));
    return post(R.CHAT_ADD, form);
  },
  deleteChat: (docno) => post(R.CHAT_DELETE, { docno }),
  /** One application's discussion + history: { chat, history }. */
  getAppThread: (jobdocno, appdocno) => post(R.CHAT_APP, { jobdocno, appdocno }),

  listApplications: (body) => post(R.APP_LIST, body),
  syncWebsite: () => post(R.APP_SYNC, {}),
  getApplication: (docno) => post(R.APP_GET, { docno }),
  createApplication: (body, resume) => post(R.APP_CREATE, candidateForm(body, resume)),
  changeStage: (docno, stage, reason) => post(R.APP_STAGE, { docno, stage, reason }),
  /** Fix candidate details / source / text answers (edit permission). */
  updateApplication: (body) => post(R.APP_UPDATE, { ...body, answers: JSON.stringify(body.answers || {}) }),
  /** Soft delete with a reason (delete permission). */
  deleteApplication: (docno, reason) => post(R.APP_DELETE, { docno, reason }),

  scheduleInterview: (body) => post(R.INTERVIEW_SCHEDULE, body),
  submitFeedback: (body) => post(R.INTERVIEW_FEEDBACK, body),


  /** Dropdowns for the Job Openings page (helper, its own view permission). */
  masters: () => post(R.HELPER_MASTERS, { permission_module: "hrms_job_opening", permission_action: "view" }),
  /** Job Applications page: job list (`canapply`) + dropdowns via helpers — no Job Openings permission needed. */
  applicationJobs: () => post(R.HELPER_JOBS, { permission_module: "hrms_job_application", permission_action: "view" }),
  applicationMasters: () => post(R.HELPER_MASTERS, { permission_module: "hrms_job_application", permission_action: "view" }),

  /** Careers page (Job Openings view permission): open jobs, one job, apply. */
  publicJobs: () => api(R.CAREERS),
  publicJob: (slug) => api(`${R.CAREERS}/${encodeURIComponent(slug)}`),
  publicApply: (slug, body, resume) => post(`${R.CAREERS}/${encodeURIComponent(slug)}/apply`, candidateForm(body, resume)),

};
