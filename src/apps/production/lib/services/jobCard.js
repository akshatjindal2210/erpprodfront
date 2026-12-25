import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";
import { api } from "@/platform/api/apiClient";

/** Maintain Job Card API — job card = mjcnew, pending accept = prod_jc (draft); key = docno (one series). */
export const jobCardService = {
  getRegister: (body = {}) =>
    api(body.permission_module ? ENDPOINTS.JC.REGISTER_HELPER : ENDPOINTS.JC.REGISTER, {
      method: "POST",
      body,
    }),
  getPending: (body = {}) => api(ENDPOINTS.JC.PENDING, { method: "POST", body }),
  /** Register → Shortage Log: prod_jc accept rows — optional { from_date, to_date } (YYYY-MM-DD) on the accept date. */
  getShortageLog: (body = {}) => api(ENDPOINTS.JC.SHORTAGE_LOG, { method: "POST", body }),
  /** Pending Job Work — optional { from_date, to_date } (YYYY-MM-DD) on the shortage date. */
  getPendingShortage: (body = {}) => api(ENDPOINTS.JC.PENDING_SHORTAGE, { method: "POST", body }),
  /** Job card history (mst_activity_logs) — newest first, with "what changed". */
  getActivity: (docno) => api(ENDPOINTS.JC.ACTIVITY, { method: "POST", body: { docno } }),
  getById: (docno, perms = {}) =>
    api(perms.permission_module ? ENDPOINTS.JC.GET_HELPER : ENDPOINTS.JC.GET, {
      method: "POST",
      body: { docno, ...perms },
    }),
  getPrimeProcess: (itemDcode, itemDcodes = []) =>
    api(ENDPOINTS.JC.PRIME_PROCESS, {
      method: "POST",
      body: { item_dcode: itemDcode, ...(itemDcodes.length ? { item_dcodes: itemDcodes } : {}) },
    }),
  estimateProduction: (item_dcode, qty, process_plan) =>
    api(ENDPOINTS.JC.ESTIMATE_PRODUCTION, { method: "POST", body: { item_dcode, qty, process_plan } }),
  /** Board-style open load: { [machine_id]: { jc, shifts, hours } }. */
  getMachineLoad: (machine_ids = []) =>
    api(ENDPOINTS.JC.MACHINE_LOAD, {
      method: "POST",
      body: { machine_ids },
    }),
  suggestErpJobcardno: (body = {}) => api(ENDPOINTS.JC.SUGGEST_ERP_NO, { method: "POST", body }),
  create: (primeKey, shortageIds, processPlan, remarks = "", extra = {}) =>
    api(ENDPOINTS.JC.CREATE, {
      method: "POST",
      body: { prime_key: primeKey, shortage_ids: shortageIds, process_plan: processPlan, remarks, ...extra },
    }),
  update: (docno, data = {}) =>
    api(data.permission_module ? ENDPOINTS.JC.UPDATE_HELPER : ENDPOINTS.JC.UPDATE, {
      method: "POST",
      body: { docno, ...data },
    }),
  approve: (docno, data = {}) => api(ENDPOINTS.JC.APPROVE, { method: "POST", body: { docno, ...data } }),
  delete: (docno) => api(ENDPOINTS.JC.DELETE, { method: "POST", body: { docno } }),
};
