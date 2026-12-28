"use client";

import { Zap, Package, History, ClipboardList, Wrench, LayoutGrid, CalendarDays, Factory, ClipboardPen, Table2, Locate } from "lucide-react";
import { ROUTES } from "@/apps/production/lib/utils/routes";

export const PRODUCTION_NAV_REGISTRY = [
  { id: "dashboard", name: "Dashboard", icon: <Zap size={16} />, href: ROUTES.PRODUCTION_DASHBOARD, module: null },
  {
    id: "masters-group",
    name: "Masters",
    icon: <Package size={16} />,
    module: null,
    subItems: [
      { id: "product-master", name: "Product Master", icon: <Package size={14} />, href: ROUTES.PRODUCTION_MASTER, module: "production_master" },
      { id: "production-location-master", name: "Location Master", icon: <Locate size={14} />, href: ROUTES.PRODUCTION_LOCATION_MASTER, module: "production_location_master" },
      { id: "bin-master", name: "Bin Master", icon: <Package size={14} />, href: ROUTES.PRODUCTION_BIN_MASTER, module: "production_bin_master" },
    ],
  },
  { id: "tooling", name: "Tooling", icon: <Wrench size={16} />, href: ROUTES.PRODUCTION_TOOLING, module: "production_tooling" },
  { id: "job-card", name: "Maintain Job Card", icon: <ClipboardList size={16} />, href: ROUTES.PRODUCTION_JOB_CARD, module: "production_job_card" },
  {
    id: "production-planning-group",
    name: "Production Planning",
    icon: <Factory size={16} />,
    module: null, // group opens if any sub-page has view
    subItems: [
      { id: "job-card-board", name: "Sequence", icon: <LayoutGrid size={14} />, href: ROUTES.PRODUCTION_JOB_CARD_BOARD, module: "production_sequence" },
      { id: "job-card-calendar", name: "Manpower", icon: <CalendarDays size={14} />, href: ROUTES.PRODUCTION_JOB_CARD_CALENDAR, module: "production_manpower" },
      { id: "planning-table", name: "Table", icon: <Table2 size={14} />, href: ROUTES.PRODUCTION_PLANNING_TABLE, module: "production_table" },
    ],
  },
  { id: "production-entry", name: "Production Entry", icon: <ClipboardPen size={16} />, href: ROUTES.PRODUCTION_ENTRY, module: "production_entry" },
  { id: "bin-management", name: "Material Handling", icon: <Package size={16} />, href: ROUTES.PRODUCTION_BIN_MANAGE, module: "production_bin_manage" },
  {
    id: "production-logs-group",
    name: "Logs",
    icon: <History size={16} />,
    module: null,
    subItems: [
      { id: "production-activity-logs", name: "Activity Logs", icon: <History size={14} />, href: ROUTES.PRODUCTION_ACTIVITY_LOGS, module: "production_activity_logs" },
      { id: "production-bin-logs", name: "Bin Transaction Log", icon: <Package size={14} />, href: ROUTES.PRODUCTION_BIN_LOGS, module: "production_bin_manage" },
    ],
  },
];
