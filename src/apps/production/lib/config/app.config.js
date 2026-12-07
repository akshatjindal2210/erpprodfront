/**
 * Production settings UI — App Configuration → Production tab
 * Backend: backend/src/apps/production/lib/config/app.config.js
 */

export const PRODUCTION_APP_CONFIG_KEYS = Object.freeze({
  MAINTAIN_JOBCARD_TOOLING_REQUIRED: "production_maintain_jobcard_tooling_required",
  MAINTAIN_JOBCARD_FINISH_VALIDATION: "production_maintain_jobcard_finish_validation",
  COMPLETE_QTY_GATE_ENABLED: "production_complete_qty_gate_enabled",
  COMPLETE_QTY_TOLERANCE_PCT: "production_complete_qty_tolerance_pct",
  PE_LOCK_I4_QTY: "production_pe_lock_i4_qty",
  ENABLE_DROPDOWN_SELECT: "enable_dropdown_select",
});

const K = PRODUCTION_APP_CONFIG_KEYS;

export const PRODUCTION_APP_CONFIG = {
  appId: "production",
  tab: { id: "production", label: "Production", group: "app" },
  sections: [
    {
      id: "production",
      title: "Application settings",
      description: "Production app-level options.",
      layout: [
        [K.MAINTAIN_JOBCARD_TOOLING_REQUIRED, K.MAINTAIN_JOBCARD_FINISH_VALIDATION, K.COMPLETE_QTY_GATE_ENABLED],
        [K.COMPLETE_QTY_TOLERANCE_PCT, K.PE_LOCK_I4_QTY, K.ENABLE_DROPDOWN_SELECT],
      ],
    },
  ],
};
