import { appConfigService } from "@/apps/settings/lib/services/appConfigService";
import { PRODUCTION_APP_CONFIG_KEYS } from "@/apps/production/lib/config/app.config";

const KEY = PRODUCTION_APP_CONFIG_KEYS.MAINTAIN_JOBCARD_TOOLING_REQUIRED;

/** true = tooling must be Yes before saving Maintain Job Card process plan */
export async function fetchMaintainJobcardToolingRequired() {
  try {
    const res = await appConfigService.list("production");
    const rows = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
    const item = rows.find((r) => String(r?.config_key ?? r?.key ?? "") === KEY);
    return String(item?.config_value ?? item?.value ?? "").trim().toLowerCase() === "true";
  } catch {
    return false;
  }
}

export function toolingBlocksMaintainJobCardSave({ toolingRequired, toolingStatus, processTooling }) {
  if (!toolingRequired || !processTooling) return null;
  if (toolingStatus === "yes" || toolingStatus === true) return null;
  if (toolingStatus === "no" || toolingStatus === false) {
    return "Tooling is No — set Tooling to Yes in Production → Tooling before saving the process plan.";
  }
  return "Tooling is pending — approve tooling in Production → Tooling before saving the process plan.";
}
