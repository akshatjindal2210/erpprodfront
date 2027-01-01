"use client";

import SchedulePlanningPage from "@/apps/ims/modules/schedule-planning/Page";
import { SchedulePlanningPageProvider } from "@/apps/ims/modules/schedule-planning/schedulePlanningPageContext";
import { crmSchedulePlanningService } from "@/apps/crm/lib/services/schedulePlanning";

export default function CrmSchedulePlanningPage() {
  return (
    <SchedulePlanningPageProvider permissionModule="crm_schedule_planning" service={crmSchedulePlanningService}>
      <SchedulePlanningPage />
    </SchedulePlanningPageProvider>
  );
}
