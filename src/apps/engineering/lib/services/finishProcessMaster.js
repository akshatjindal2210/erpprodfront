import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/engineering/lib/config/endpoints";
import { createProductionErpHelpers } from "@/apps/rmstore/lib/services/production";

const EP = ENDPOINTS.FINISH_PROCESS_MASTER;

export const finishProcessMasterService = {
  getAll: (params) => api(EP.LIST, { method: "POST", body: params }),
  getById: (id) => api(EP.GET, { method: "POST", body: { id } }),
  getByItem: (item_dcode) => api(EP.GET, { method: "POST", body: { item_dcode } }),
  create: (data) => api(EP.CREATE, { method: "POST", body: data }),
  update: (id, data) => api(EP.UPDATE, { method: "POST", body: { id, ...data } }),
  delete: (id) => api(EP.DELETE, { method: "POST", body: { id } }),
  approve: (id, approved = true) => api(EP.APPROVE, { method: "POST", body: { id, approved } }),
};

export const finishProcessMasterHelpers = createProductionErpHelpers(EP);
