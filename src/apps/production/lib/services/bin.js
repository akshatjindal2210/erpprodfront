import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";
import { imsApiViews } from "@/apps/ims/lib/helpers/sortDropdownResponse";

export const binService = {
  getViews: (params) => imsApiViews(ENDPOINTS.BINS.VIEWS, params, "code"),
  getTypes: () => api(ENDPOINTS.BINS.TYPES, { method: "POST", body: {} }),
  getCategoryTags: (params = {}) => api(ENDPOINTS.BINS.CATEGORY_TAGS, { method: "POST", body: params }),
  getBTypeTags: (params = {}) => api(ENDPOINTS.BINS.B_TYPE_TAGS, { method: "POST", body: params }),
  getClassTags: (params = {}) => api(ENDPOINTS.BINS.B_TYPE_TAGS, { method: "POST", body: params }),
  getKindTags: (params = {}) => api(ENDPOINTS.BINS.B_TYPE_TAGS, { method: "POST", body: params }),
  getVariantTags: (params = {}) => api(ENDPOINTS.BINS.B_TYPE_TAGS, { method: "POST", body: params }),
  getSubtypeTags: (params = {}) => api(ENDPOINTS.BINS.B_TYPE_TAGS, { method: "POST", body: params }),
  getMaterialTags: (params = {}) => api(ENDPOINTS.BINS.B_TYPE_TAGS, { method: "POST", body: params }),
  getTypeTags: (params = {}) => api(ENDPOINTS.BINS.B_TYPE_TAGS, { method: "POST", body: params }),
  previewBatch: (data) => api(ENDPOINTS.BINS.PREVIEW, { method: "POST", body: data }),
  getQrPayloads: (bins) =>
    api(ENDPOINTS.BINS.QR_PAYLOADS, {
      method: "POST",
      body: {
        bins: (Array.isArray(bins) ? bins : []).map((t) => ({
          id: t?.id ?? null,
          code: String(t?.code ?? "").trim().toUpperCase(),
        })),
      },
    }),
  getAll: (params) => api(ENDPOINTS.BINS.LIST, { method: "POST", body: params }),
  create: (data) => api(ENDPOINTS.BINS.CREATE, { method: "POST", body: data }),
  update: (id, data) => api(ENDPOINTS.BINS.UPDATE, { method: "POST", body: { id, ...data } }),
  updateBatch: (batch_id, data) => api(ENDPOINTS.BINS.UPDATE, { method: "POST", body: { batch_id, ...data } }),
  updateWeights: (weights) => api(ENDPOINTS.BINS.UPDATE, { method: "POST", body: { weights } }),
  approveBatch: (batch_id, approved, remark) =>
    api(ENDPOINTS.BINS.UPDATE, { method: "POST", body: { batch_id, approved, ...(remark !== undefined ? { remark } : {}) } }),
  deleteBatch: (batch_id) => api(ENDPOINTS.BINS.DELETE, { method: "POST", body: { batch_id } }),
  deleteByIds: (ids) => api(ENDPOINTS.BINS.DELETE, { method: "POST", body: { ids } }),
  delete: (id) => api(ENDPOINTS.BINS.DELETE, { method: "POST", body: { id } }),
  updateStatus: (id, status, remark) =>
    api(ENDPOINTS.BINS.UPDATE, { method: "POST", body: { id, status, ...(remark ? { remark } : {}) } }),
  updateStatusByIds: (ids, status, remark) =>
    api(ENDPOINTS.BINS.UPDATE, { method: "POST", body: { ids, status, ...(remark ? { remark } : {}) } }),
};
