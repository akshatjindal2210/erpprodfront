import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/ims/lib/config/endpoints";
import { getSelectedFinancialYear } from "@/platform/utils/global/financialYear";

function finYearBody(extra = {}) {
  const { id } = getSelectedFinancialYear();
  const fin_year_id = id != null ? String(id).trim() : "";
  if (!fin_year_id) {
    throw new Error("Please select a financial year.");
  }
  return { fin_year_id, ...extra };
}

/** Same schedule calls for IMS and CRM. Pass that app's SCHEDULE_PLANNING endpoints. */
export function createSchedulePlanningService(ep) {
  const service = {
    list: (filters = {}) =>
      api(ep.LIST, {
        method: "POST",
        body: finYearBody(filters),
      }),

    actionDates: async () => {
      const res = await api(ep.ACTION_DATES, {
        method: "POST",
        body: finYearBody(),
      });
      const nested = res?.data && typeof res.data === "object" && !Array.isArray(res.data) ? res.data : null;
      const reasons = Array.isArray(res?.reasons)
        ? res.reasons
        : Array.isArray(nested?.reject_reasons)
          ? nested.reject_reasons
          : [];
      return { ...res, reasons };
    },

    save: (body) =>
      api(ep.SAVE, {
        method: "POST",
        body: finYearBody(body),
      }),

    reject: (body) =>
      api(ep.REJECT, {
        method: "POST",
        body: finYearBody(body),
      }),

    hold: (body) =>
      api(ep.HOLD, {
        method: "POST",
        body: finYearBody(body),
      }),

    readyToDispatch: (body) =>
      api(ep.READY_TO_DISPATCH, {
        method: "POST",
        body: finYearBody(body),
      }),

    transactions: (body) =>
      api(ep.TRANSACTIONS, {
        method: "POST",
        body: finYearBody(body),
      }),

    shortage: (body) =>
      api(ep.SHORTAGE, {
        method: "POST",
        body: finYearBody(body),
      }),

    complete: (body) =>
      api(ep.COMPLETE, {
        method: "POST",
        body: finYearBody(body),
      }),

    remove: (body) =>
      api(ep.DELETE, {
        method: "POST",
        body: finYearBody(body),
      }),

    /** Today Dispatch Plan — pass fin_year_id for Complete tab month scope. */
    dispatchHelper: (body = {}) =>
      api(ep.DISPATCH_HELPER, {
        method: "POST",
        body: finYearBody(body),
      }),
  };

  if (ep.CUSTOMER_MONTH_SCHEDULES) {
    /** Current-month Plan/Hold lines for one customer (FN item picker). Passes fin_year for IMS merge. */
    service.customerMonthSchedules = (body = {}) =>
      api(ep.CUSTOMER_MONTH_SCHEDULES, {
        method: "POST",
        body: finYearBody(body),
      });

    /** Mark a dispatch plan item as complete. fin_year_id must be included in body (taken from row data). */
    service.dispatchComplete = (body = {}) =>
      api(ep.COMPLETE, {
        method: "POST",
        body,
      });

    /** Reschedule a dispatch plan item to a new target date. fin_year_id must be included in body (taken from row data). */
    service.dispatchReschedule = (body = {}) =>
      api(ep.SAVE, {
        method: "POST",
        body,
      });
  }

  return service;
}

export const schedulePlanningService = createSchedulePlanningService(ENDPOINTS.SCHEDULE_PLANNING);
