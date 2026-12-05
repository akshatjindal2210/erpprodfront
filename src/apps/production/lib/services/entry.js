import { api } from "@/platform/api/apiClient";
import { createCrudService } from "@/apps/production/lib/crud/createCrudService";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";

export const entryService = {
  ...createCrudService(ENDPOINTS.ENTRY, { idKey: "docno" }),
  getShifts: () => api(ENDPOINTS.ENTRY.SHIFTS, { method: "POST", body: {} }),
  getJcPlan: (jcOrBody) =>
    api(ENDPOINTS.ENTRY.JC_PLAN, {
      method: "POST",
      body: typeof jcOrBody === "string" ? { jc: jcOrBody } : { ...(jcOrBody || {}) },
    }),
  getRunningJcs: (params = {}) => api(ENDPOINTS.ENTRY.JCS_RUNNING, { method: "POST", body: params }),
  getJcsByMachine: (maccode) => api(ENDPOINTS.ENTRY.JCS_BY_MACHINE, { method: "POST", body: { maccode } }),
  getShiftOps: ({ maccode, date, shift }) => api(ENDPOINTS.ENTRY.SHIFT_OPS, { method: "POST", body: { maccode, date, shift } }),
  getEmployees: (params = {}) => api(ENDPOINTS.ENTRY.EMPLOYEES, { method: "POST", body: params }),
  scanBin: (code) => api(ENDPOINTS.ENTRY.BIN_SCAN, { method: "POST", body: { code } }),
  getLinkedBins: ({ jc, machine, stage } = {}) => api(ENDPOINTS.ENTRY.LINKED_BINS, { method: "POST", body: { jc, machine, stage } }),
  getBinOptions: ({ jc, machine, role, search, limit } = {}) => api(ENDPOINTS.ENTRY.BIN_OPTIONS, { method: "POST", body: { jc, machine, role, search, limit } }),
  getBins: (docno) => api(ENDPOINTS.ENTRY.BINS, { method: "POST", body: { docno } }),
  getI4Qty: ({ mac, name, start, end } = {}) => api(ENDPOINTS.ENTRY.I4QTY, { method: "POST", body: { mac: mac || name, start, end } }),
  approve: (docno) => api(ENDPOINTS.ENTRY.APPROVE, { method: "POST", body: { docno } }),
  getLog: (params = {}) => api(ENDPOINTS.ENTRY.LOG, { method: "POST", body: params }),
};
