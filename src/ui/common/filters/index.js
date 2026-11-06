/**
 * List / toolbar filter dropdowns (DateRangeFilter `extraFilters`).
 *
 *   import { CheckboxMultiFilter, TriggerSearchMultiFilter, LIST_FILTER_TYPES } from "@/ui/common/filters";
 *
 *   CheckboxMultiFilter      — search inside open panel
 *   TriggerSearchMultiFilter — click closed box → search in same trigger
 *
 * Form pickers: `@/ui/common/forms/SearchableSelect`
 */

export { default as CheckboxMultiFilter } from "./CheckboxMultiFilter";
export { default as TriggerSearchMultiFilter } from "./TriggerSearchMultiFilter";

export const LIST_FILTER_TYPES = Object.freeze({
  CHECKBOX_MULTI: "checkboxGroup",
  TRIGGER_SEARCH_MULTI: "triggerSearchCheckbox",
});
