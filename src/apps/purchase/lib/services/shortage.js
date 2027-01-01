import { createCrudService } from "@/apps/purchase/lib/crud/createCrudService";
import { ENDPOINTS } from "@/apps/purchase/lib/config/endpoints";
import { api } from "@/platform/api/apiClient";

/** Purchase shows only these shortage types (must match backend SHORTAGE_LIST_TYPES). */
export const SHORTAGE_LIST_TYPES = ["PPC", "Additional"];

export const shortageService = createCrudService(ENDPOINTS.SHORTAGE);

shortageService.getMasterList = (body = {}) =>
  api(ENDPOINTS.SHORTAGE.MASTER_LIST, { method: "POST", body });

/** Purchase schedule (Pending Shortage / Register). Every call is POST with a JSON body. */
const post = (url, body = {}) => api(url, { method: "POST", body });

export const scheduleService = {
  getNewShortage: (body) => post(ENDPOINTS.SCHEDULE.NEW_SHORTAGE, body),
  accept: (body) => post(ENDPOINTS.SCHEDULE.ACCEPT, body),
  reject: (body) => post(ENDPOINTS.SCHEDULE.REJECT, body),
  reset: (body) => post(ENDPOINTS.SCHEDULE.RESET, body),
  activity: (docno) => post(ENDPOINTS.SCHEDULE.ACTIVITY, { docno }),
  list: (body) => post(ENDPOINTS.SCHEDULE.LIST, body),
  save: (body) => post(ENDPOINTS.SCHEDULE.SAVE, body),
  complete: (docno) => post(ENDPOINTS.SCHEDULE.COMPLETE, { docno }),
  // DeleteModal calls service.delete(id)
  delete: (docno) => post(ENDPOINTS.SCHEDULE.DELETE, { docno }),
};

export const rmShortageService = {
  list: (body = {}) => post(ENDPOINTS.RM_SHORTAGE.LIST, body),
  accept: (body) => post(ENDPOINTS.RM_SHORTAGE.ACCEPT, body),
  reject: (body) => post(ENDPOINTS.RM_SHORTAGE.REJECT, body),
  delete: (docno) => post(ENDPOINTS.RM_SHORTAGE.DELETE, { docno }),
};
