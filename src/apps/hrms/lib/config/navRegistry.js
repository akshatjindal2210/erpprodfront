"use client";

import { Zap, CalendarCheck, Users, ScrollText, History, DoorOpen, CalendarDays, Wallet, Timer, Banknote, Radio, BriefcaseBusiness, ClipboardList } from "lucide-react";
import { ROUTES } from "@/apps/hrms/lib/utils/routes";

export const HRMS_NAV_REGISTRY = [
  { id: "dashboard", name: "Dashboard", icon: <Zap size={16} />, href: ROUTES.HRMS_DASHBOARD, module: null },
  { id: "hrms-employees", name: "Employee Master", icon: <Users size={16} />, href: ROUTES.HRMS_EMPLOYEES, module: "hrms_employee" },
  { id: "attendance", name: "Daily Attendance", icon: <CalendarCheck size={16} />, href: ROUTES.HRMS_ATTENDANCE, module: "hrms_attendance" },
  { id: "ot-approval", name: "OT Approval", icon: <Timer size={16} />, href: ROUTES.HRMS_OT_APPROVAL, module: "hrms_ot_approval" },
  { id: "gate-pass", name: "Gate Pass", icon: <DoorOpen size={16} />, href: ROUTES.HRMS_GATE_PASS, module: "hrms_gate_pass" },
  { id: "job-openings", name: "Job Openings", icon: <BriefcaseBusiness size={16} />, href: ROUTES.HRMS_JOB_OPENINGS, module: "hrms_job_opening" },
  { id: "job-applications", name: "Job Applications", icon: <ClipboardList size={16} />, href: ROUTES.HRMS_JOB_APPLICATIONS, module: "hrms_job_application" },
  { id: "leave", name: "Leave", icon: <CalendarDays size={16} />, href: ROUTES.HRMS_LEAVE, module: "hrms_leave" },
  { id: "loan", name: "Loan", icon: <Wallet size={16} />, href: ROUTES.HRMS_LOAN, module: "hrms_loan" },
  { id: "deduction", name: "Deduction", icon: <Banknote size={16} />, href: ROUTES.HRMS_DEDUCTION, module: "hrms_deduction" },
  { id: "attendance-log", name: "Attendance Log", icon: <ScrollText size={16} />, href: ROUTES.HRMS_ATTENDANCE_LOG, module: "hrms_attendance_log" },
  {
    id: "attendance-live",
    name: "Live Attendance",
    icon: <Radio size={16} />,
    href: ROUTES.HRMS_ATTENDANCE_LIVE,
    module: null,
    roles: ["super_admin"],
  },
  {
    id: "hrms-logs-group",
    name: "Logs",
    icon: <History size={16} />,
    module: null,
    subItems: [
      {
        id: "activity-logs",
        name: "Activity Logs",
        icon: <History size={14} />,
        href: ROUTES.HRMS_ACTIVITY_LOGS,
        module: "hrms_activity_logs",
      },
    ],
  },
];
