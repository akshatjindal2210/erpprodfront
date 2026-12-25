import { createCrudService } from "@/apps/ims/lib/crud/createCrudService";
import { ENDPOINTS } from "@/apps/ims/lib/config/endpoints";
import { api } from "@/platform/api/apiClient";

export function createShortageService(endpoints) {
  const service = createCrudService(endpoints);
  if (endpoints.MASTER_LIST) {
    service.getMasterList = (body = {}) =>
      api(endpoints.MASTER_LIST, {
        method: "POST",
        body,
      });
  }
  if (endpoints.PRIME_LIST) {
    /** Reports › Primary Report: shortage grouped by prime item. body = { filters } (same as the list). */
    service.getPrimeList = (body = {}) => api(endpoints.PRIME_LIST, { method: "POST", body });
  }
  if (endpoints.COMPLETE) {
    /** Complete Approved / Accepted entries. Example: service.complete([1572, 1573]) */
    service.complete = (ids, { remarks } = {}) => api(endpoints.COMPLETE, { method: "POST", body: { ids, remarks } });
  }
  if (endpoints.REJECT) {
    /** Action Pending → Rejected → Reject: entry becomes inactive. `remarks` = normal Remarks (optional, saved). */
    service.reject = (id, { remarks } = {}) => api(endpoints.REJECT, { method: "POST", body: { id, remarks } });
  }
  if (endpoints.BULK) {
    service.bulkCreate = (records, month, type = "PPC") =>
      api(endpoints.BULK, {
        method: "POST",
        body: { data: records, month, type },
      });
  }
  if (endpoints.BULK_PREVIEW) {
    service.bulkPreview = (rows, month, type = "PPC") =>
      api(endpoints.BULK_PREVIEW, {
        method: "POST",
        body: { data: rows, month, type },
      });
  }
  return service;
}

export const shortageService = createShortageService(ENDPOINTS.SHORTAGE);

/** UI labels — must match backend shortage.config.js (API validates on save). */
export const SHORTAGE_TYPES = ["PPC", "WIP", "Deviation", "Additional"];
export const SHORTAGE_BULK_IMPORT_TYPES = ["PPC", "WIP"];

export function createPackingDeviation(body) {
  return api(ENDPOINTS.SHORTAGE.PACKING_DEVIATION, { method: "POST", body });
}

/** New Sticker — auto create Deviation for excess qty. */
export function autoPackingDeviation(body) {
  return api(ENDPOINTS.SHORTAGE.AUTO_PACKING_DEVIATION, { method: "POST", body });
}
