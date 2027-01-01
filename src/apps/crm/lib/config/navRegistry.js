"use client";

import { Zap, Users, Map, ClipboardList, Package, History } from "lucide-react";
import { ROUTES } from "@/apps/crm/lib/utils/routes";

export const CRM_NAV_REGISTRY = [
  { id: "dashboard", name: "Dashboard", icon: <Zap size={16} />, href: ROUTES.CRM_DASHBOARD, module: null },
  {
    id: "masters-group",
    name: "Masters",
    icon: <Package size={16} />,
    module: null,
    subItems: [
      { id: "customer-list", name: "Customer Master", icon: <Users size={14} />, href: ROUTES.CRM_CUSTOMER_MASTER, module: "crm_customer_master" },
      { id: "customer-item-code", name: "Customer Item Code", icon: <Map size={14} />, href: ROUTES.CRM_CUSTOMER_ITEM_CODE, module: "crm_customer_item_code" },
      { id: "contact-master", name: "Contact Master", icon: <Users size={14} />, href: ROUTES.CRM_CONTACT_MASTER, module: "crm_contact_master" },
    ],
  },
  { id: "schedule-planning", name: "Schedule Planning", icon: <ClipboardList size={16} />, href: ROUTES.CRM_SCHEDULE_PLANNING, module: "crm_schedule_planning" },
  {
    id: "crm-logs-group",
    name: "Logs",
    icon: <History size={16} />,
    module: null,
    subItems: [
      {
        id: "crm-activity-logs",
        name: "Activity Logs",
        icon: <History size={14} />,
        href: ROUTES.CRM_ACTIVITY_LOGS,
        module: "crm_activity_logs",
      },
    ],
  },
];
