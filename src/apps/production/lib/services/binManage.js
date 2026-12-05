import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";
import { imsApiViews } from "@/apps/ims/lib/helpers/sortDropdownResponse";

const EP = ENDPOINTS.BIN_MANAGE;

export const binManageService = {
  getAll: (params) => api(EP.LIST, { method: "POST", body: params }),
  /** Append-only bin history (PE + Bin Manage). */
  getTxLog: (params) => api(EP.TX_LOG, { method: "POST", body: params }),
  getPending: (params) => api(EP.PENDING, { method: "POST", body: params || {} }),
  reportSummary: () => api(EP.REPORT_SUMMARY, { method: "POST", body: {} }),
  reportBins: (params) => api(EP.REPORT_BINS, { method: "POST", body: params || {} }),
  getById: (id) => api(EP.GET, { method: "POST", body: { id } }),
  scan: (code) => api(EP.SCAN, { method: "POST", body: { code } }),
  assign: (body) => api(EP.ASSIGN, { method: "POST", body }),
  transfer: (body) => api(EP.TRANSFER, { method: "POST", body }),
  relieve: (body) => api(EP.RELIEVE, { method: "POST", body }),
  location: (body) => api(EP.LOCATION, { method: "POST", body }),
  /** Many lines → one register row (Manage Tray style). */
  batch: (body) => api(EP.BATCH, { method: "POST", body }),
  update: (body) => api(EP.UPDATE, { method: "POST", body }),
  delete: (id) => api(EP.DELETE, { method: "POST", body: { id } }),
  getBinViews: (params) => imsApiViews(EP.BINS_HELPER, params, "code"),
  getJcPlan: (jc) => api(EP.JC_PLAN, { method: "POST", body: { jc } }),
  getJcsByMachine: (maccode) => api(EP.JCS_BY_MACHINE, { method: "POST", body: { maccode } }),
};
