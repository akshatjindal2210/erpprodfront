import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/rmstore/lib/config/endpoints";

/** Item RM Master — reads / writes `rm_items` on Engineering `eng_item_process` (one row per prime item). */
export function createProductionService(EP) {
  return {
    getAll: (params) => api(EP.LIST, { method: "POST", body: params }),
    getById: (item_dcode) => api(EP.GET, { method: "POST", body: { item_dcode } }),
    create: (data) => api(EP.CREATE, { method: "POST", body: data }),
    update: (item_dcode, data) => api(EP.UPDATE, { method: "POST", body: { item_dcode, ...data } }),
    delete: (item_dcode) => api(EP.DELETE, { method: "POST", body: { item_dcode } }),
  };
}

function viewsCall(url) {
  return async (params = {}) => {
    const { permission_module, permission_action = "view", ...rest } = params;
    if (!permission_module) {
      return { success: false, message: "permission_module required", data: [], total: 0 };
    }
    return api(url, { method: "POST", body: { permission_module, permission_action, ...rest } });
  };
}

const byIdCall = (url) => (id, perms = {}) => api(url, { method: "POST", body: { id, ...perms } });

export function createProductionErpHelpers(EP) {
  return {
    getProductionItemsViews: viewsCall(EP.PRODUCTION_ITEMS_VIEWS),
    getProductionItemViewById: byIdCall(EP.PRODUCTION_ITEMS_VIEWS),
    getRmItemsViews: viewsCall(EP.RM_ITEMS_VIEWS),
    getRmItemViewById: byIdCall(EP.RM_ITEMS_VIEWS),
    getPrdRunJcViews: viewsCall(EP.PRD_RUN_JC_VIEWS),
    getPrdRunJcViewById: byIdCall(EP.PRD_RUN_JC_VIEWS),
  };
}

export const productionService = createProductionService(ENDPOINTS.PRODUCTION);
export const productionErpHelpers = createProductionErpHelpers(ENDPOINTS.PRODUCTION);
