import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";

function withSortedViewsData(res, sortKey = "location_no") {
  const data = Array.isArray(res?.data) ? [...res.data] : [];
  data.sort((a, b) => String(a?.[sortKey] ?? "").localeCompare(String(b?.[sortKey] ?? ""), undefined, { numeric: true }));
  return { ...res, data };
}

export const productionLocationService = {
  getAll: (params) => api(ENDPOINTS.LOCATION.LIST, { method: "POST", body: params }),
  getById: (id) => api(ENDPOINTS.LOCATION.GET, { method: "POST", body: { id } }),
  create: (data) => api(ENDPOINTS.LOCATION.CREATE, { method: "POST", body: data }),
  update: (id, data) => api(ENDPOINTS.LOCATION.UPDATE, { method: "POST", body: { id, ...data } }),
  delete: (id) => api(ENDPOINTS.LOCATION.DELETE, { method: "POST", body: { id } }),
  getViews: (params) =>
    api(ENDPOINTS.LOCATION.VIEWS, { method: "POST", body: params }).then((res) => withSortedViewsData(res, "location_no")),
  getAreaTags: (params = {}) => api(ENDPOINTS.LOCATION.AREA_TAGS, { method: "POST", body: params }),
};
