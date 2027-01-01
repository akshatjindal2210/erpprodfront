"use client";

import { createContext, useContext } from "react";
import { schedulePlanningService } from "@/apps/ims/lib/services/schedulePlanning";

const DEFAULT_SCHEDULE_PLANNING_PAGE = {
  permissionModule: "schedule_planning",
  service: schedulePlanningService,
};

const SchedulePlanningPageContext = createContext(DEFAULT_SCHEDULE_PLANNING_PAGE);

export function SchedulePlanningPageProvider({ permissionModule, service, children }) {
  return (
    <SchedulePlanningPageContext.Provider
      value={{
        permissionModule: permissionModule || DEFAULT_SCHEDULE_PLANNING_PAGE.permissionModule,
        service: service || DEFAULT_SCHEDULE_PLANNING_PAGE.service,
      }}
    >
      {children}
    </SchedulePlanningPageContext.Provider>
  );
}

export function useSchedulePlanningPage() {
  return useContext(SchedulePlanningPageContext);
}
