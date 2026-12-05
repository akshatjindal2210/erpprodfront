import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";
import { api } from "@/platform/api/apiClient";

/** prod_plan — Board / Calendar / Table. */
export const planService = {
  getTable: (body = {}) => api(ENDPOINTS.PLAN.TABLE, { method: "POST", body }),
  getById: (docno) => api(ENDPOINTS.PLAN.GET, { method: "POST", body: { docno } }),
  update: (docno, data = {}) => api(ENDPOINTS.PLAN.UPDATE, { method: "POST", body: { docno, ...data } }),
  reorder: (body = {}) => api(ENDPOINTS.PLAN.REORDER, { method: "POST", body }),
  delete: (docno) => api(ENDPOINTS.PLAN.DELETE, { method: "POST", body: { docno } }),

  log: (body = {}) => api(ENDPOINTS.PLAN.LOG, { method: "POST", body }),
  mpLog: (body = {}) => api(ENDPOINTS.PLAN.MP_LOG, { method: "POST", body }),

  extendRequest: (docno, data = {}) => api(ENDPOINTS.PLAN.EXTEND, { method: "POST", body: { docno, ...data } }),
  extendPending: (body = {}) => api(ENDPOINTS.PLAN.EXTEND_PENDING, { method: "POST", body }),
  extendApprove: (id, data = {}) => api(ENDPOINTS.PLAN.EXTEND_APPROVE, { method: "POST", body: { id, ...data } }),
  extendReject: (id, data = {}) => api(ENDPOINTS.PLAN.EXTEND_REJECT, { method: "POST", body: { id, ...data } }),
  extendUpdate: (id, data = {}) => api(ENDPOINTS.PLAN.EXTEND_UPDATE, { method: "POST", body: { id, ...data } }),
  extendDelete: (id) => api(ENDPOINTS.PLAN.EXTEND_DELETE, { method: "POST", body: { id } }),

  getShifts: () => api(ENDPOINTS.PLAN.SHIFTS, { method: "POST", body: {} }),
  getShiftOp: (body) => api(ENDPOINTS.PLAN.SHIFT_OP_GET, { method: "POST", body }),
  saveShiftOp: (body) => api(ENDPOINTS.PLAN.SHIFT_OP_SAVE, { method: "POST", body }),
  updateShiftOp: (body) => api(ENDPOINTS.PLAN.SHIFT_OP_UPDATE, { method: "POST", body }),
  deleteShiftOp: (body) => api(ENDPOINTS.PLAN.SHIFT_OP_DELETE, { method: "POST", body }),

  getEmployeesViews: (params = {}) =>
    api(ENDPOINTS.PLAN.EMPLOYEES_HELPER, {
      method: "POST",
      body: { permission_module: "production_manpower", permission_action: "view", ...params },
    }),

  /** ROOT CARD — backend HTML; returns { html, print_title }. */
  printRootCardStickers: (slots = []) =>
    api(ENDPOINTS.PLAN.ROOT_CARD_PRINT, {
      method: "POST",
      body: { slots: Array.isArray(slots) ? slots : [] },
    }),
};
