import { createCrudService } from "@/apps/production/lib/crud/createCrudService";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";
import { api } from "@/platform/api/apiClient";

export const SHORTAGE_TYPES = ["PPC", "WIP", "Deviation", "Additional"];
export const SHORTAGE_LIST_TYPES = ["PPC", "Additional"];
export const SHORTAGE_BULK_IMPORT_TYPES = ["PPC", "WIP"];

export const shortageService = createCrudService(ENDPOINTS.SHORTAGE);

shortageService.getMasterList = (body = {}) =>
  api(ENDPOINTS.SHORTAGE.MASTER_LIST, { method: "POST", body });

shortageService.bulkCreate = (records, month, type = "PPC") =>
  api(ENDPOINTS.SHORTAGE.BULK, {
    method: "POST",
    body: { data: records, month, type },
  });

/**
 * Prime Item list.
 * Optional body: `statuses` (e.g. ["pending","rejected"] for Maintain JC New Shortage),
 * `wire_list: false` — skip RM name map (Yes/No + Required/Available only).
 * `pending_job_card: true` — Maintain Job Card cancelled rows also get Stage 1 Machine.
 */
shortageService.getPrimeItems = (body = {}) =>
  api(ENDPOINTS.SHORTAGE.PRIME_ITEMS, { method: "POST", body });

shortageService.getPrimeItemEntries = (prime_key, status) =>
  api(ENDPOINTS.SHORTAGE.PRIME_ENTRIES, { method: "POST", body: { prime_key, status } });

/** Existing JC this prime item can merge into (+ qty / stage-shift breakdown), or data: null. */
shortageService.getPrimeMergeTarget = (prime_key) =>
  api(ENDPOINTS.SHORTAGE.PRIME_MERGE_TARGET, { method: "POST", body: { prime_key } });

/**
 * `mergeDocno` → Merge into that JC.
 * Else Accept as a new draft JC. Optional `planqty` = JC qty override (shortage qty unchanged).
 * `forceNew` (SA / JC Force New) → Accept a separate draft JC even when a merge target exists.
 */
shortageService.approvePrimeItems = (primeItems, remark = "", mergeDocno = null, planqty = null, forceNew = false) =>
  api(ENDPOINTS.SHORTAGE.PRIME_APPROVE, {
    method: "POST",
    body: {
      prime_items: primeItems,
      remark,
      ...(mergeDocno ? { merge_docno: mergeDocno } : {}),
      ...(planqty != null && planqty !== "" ? { planqty } : {}),
      ...(forceNew ? { force_new: true } : {}),
    },
  });
shortageService.rejectPrimeItems = (primeItems, remark = "") =>
  api(ENDPOINTS.SHORTAGE.PRIME_REJECT, { method: "POST", body: { prime_items: primeItems, remark } });

shortageService.resetPrimeItems = (primeItems, remark = "") =>
  api(ENDPOINTS.SHORTAGE.PRIME_RESET, { method: "POST", body: { prime_items: primeItems, remark } });

shortageService.bulkPreview =(rows, month, type = "PPC") =>
  api(ENDPOINTS.SHORTAGE.BULK_PREVIEW, {
    method: "POST",
    body: { data: rows, month, type },
  });
