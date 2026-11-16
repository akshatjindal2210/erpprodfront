import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";
import { imsApiViews } from "@/apps/ims/lib/helpers/sortDropdownResponse";

const EP = ENDPOINTS.BIN_MANAGE;

export const binManageService = {
  getAll: (params) => api(EP.LIST, { method: "POST", body: params }),
  getById: (id) => api(EP.GET, { method: "POST", body: { id } }),
  scan: (code) => api(EP.SCAN, { method: "POST", body: { code } }),
  assign: (body) => api(EP.ASSIGN, { method: "POST", body }),
  transfer: (body) => api(EP.TRANSFER, { method: "POST", body }),
  relieve: (body) => api(EP.RELIEVE, { method: "POST", body }),
  location: (body) => api(EP.LOCATION, { method: "POST", body }),
  update: (body) => api(EP.UPDATE, { method: "POST", body }),
  delete: (id) => api(EP.DELETE, { method: "POST", body: { id } }),
  getBinViews: (params) => imsApiViews(EP.BINS_HELPER, params, "code"),
  /** Assign flow — same data as entry, but bin_manage ACL (no production_entry needed). */
  getJcPlan: (jc) => api(EP.JC_PLAN, { method: "POST", body: { jc } }),
  getJcsByMachine: (maccode) => api(EP.JCS_BY_MACHINE, { method: "POST", body: { maccode } }),
};
