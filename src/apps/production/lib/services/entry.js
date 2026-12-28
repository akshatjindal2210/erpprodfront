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
  scanBin: (payload) =>
    api(ENDPOINTS.ENTRY.BIN_SCAN, {
      method: "POST",
      body: typeof payload === "string" ? { code: payload } : { ...(payload || {}) },
    }),
  getLinkedBins: ({ jc, machine, stage } = {}) => api(ENDPOINTS.ENTRY.LINKED_BINS, { method: "POST", body: { jc, machine, stage } }),
  getInputSettings: () => api(ENDPOINTS.ENTRY.INPUT_SETTINGS, { method: "POST", body: {} }),
  getBinOptions: ({ jc, machine, role, run_proc, run_stage, search, limit } = {}) =>
    api(ENDPOINTS.ENTRY.BIN_OPTIONS, { method: "POST", body: { jc, machine, role, run_proc, run_stage, search, limit } }),
  getBins: (docno) => api(ENDPOINTS.ENTRY.BINS, { method: "POST", body: { docno } }),
  getI4Qty: ({ mac, name, start, end } = {}) => api(ENDPOINTS.ENTRY.I4QTY, { method: "POST", body: { mac: mac || name, start, end } }),
  approve: (docno) => api(ENDPOINTS.ENTRY.APPROVE, { method: "POST", body: { docno } }),
  getRouteCard: (jcId, { docno } = {}) => {
    const id = encodeURIComponent(jcId);
    const q = Number(docno) > 0 ? `?docno=${Number(docno)}` : "";
    return api(`${ENDPOINTS.ENTRY.ROUTE_CARD}/${id}${q}`, { method: "GET" });
  },
  scanRouteCard: (body) => api(ENDPOINTS.ENTRY.ROUTE_CARD_SCAN, { method: "POST", body }),
  getRootCardOptions: (body = {}) => api(ENDPOINTS.ENTRY.ROUTE_CARD_OPTIONS, { method: "POST", body }),
  getRootCardContext: (body) => api(ENDPOINTS.ENTRY.ROUTE_CARD_CONTEXT, { method: "POST", body }),
  createRootCard: (body) => api(ENDPOINTS.ENTRY.ROUTE_CARD_CREATE, { method: "POST", body }),
  getRootCardCoils: (body) => api(ENDPOINTS.ENTRY.ROUTE_CARD_COILS, { method: "POST", body }),
  scanRootCardCoil: (body) => api(ENDPOINTS.ENTRY.ROUTE_CARD_COIL_SCAN, { method: "POST", body }),
};
