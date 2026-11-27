import { api } from "@/platform/api/apiClient";
import { createCrudService } from "@/apps/production/lib/crud/createCrudService";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";

export const entryService = {
  ...createCrudService(ENDPOINTS.ENTRY, { idKey: "docno" }),
  getShifts: () => api(ENDPOINTS.ENTRY.SHIFTS, { method: "POST", body: {} }),
  getJcPlan: (jc) => api(ENDPOINTS.ENTRY.JC_PLAN, { method: "POST", body: { jc } }),
  getJcsByMachine: (maccode) => api(ENDPOINTS.ENTRY.JCS_BY_MACHINE, { method: "POST", body: { maccode } }),
  getShiftOps: ({ maccode, date, shift }) => api(ENDPOINTS.ENTRY.SHIFT_OPS, { method: "POST", body: { maccode, date, shift } }),
  getEmployees: (params = {}) => api(ENDPOINTS.ENTRY.EMPLOYEES, { method: "POST", body: params }),
  scanBin: (code) => api(ENDPOINTS.ENTRY.BIN_SCAN, { method: "POST", body: { code } }),
  getLinkedBins: ({ jc, machine, stage } = {}) => api(ENDPOINTS.ENTRY.LINKED_BINS, { method: "POST", body: { jc, machine, stage } }),
  getBins: (docno) => api(ENDPOINTS.ENTRY.BINS, { method: "POST", body: { docno } }),
};
