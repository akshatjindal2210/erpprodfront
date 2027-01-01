import { createSchedulePlanningService } from "@/apps/ims/lib/services/schedulePlanning";
import { ENDPOINTS } from "@/apps/crm/lib/config/endpoints";

export const crmSchedulePlanningService = createSchedulePlanningService(ENDPOINTS.SCHEDULE_PLANNING);
