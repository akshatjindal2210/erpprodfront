import { ROUTES } from "@/config/routes";
import { ROUTES as RMSTORE_ROUTES } from "@/apps/rmstore/lib/utils/routes";
import { ROUTES as HRMS_ROUTES } from "@/apps/hrms/lib/utils/routes";
import { ROUTES as PURCHASE_ROUTES } from "@/apps/purchase/lib/utils/routes";
import { ROUTES as PRODUCTION_ROUTES } from "@/apps/production/lib/utils/routes";
import { ROUTES as ENGINEERING_ROUTES } from "@/apps/engineering/lib/utils/routes";
import { ROUTES as CRM_ROUTES } from "@/apps/crm/lib/utils/routes";
import { FileText, Activity, Shield, Clock, History, Zap, ClipboardCheck, ShieldCheck, ShieldX, LogOut, BarChart3, CheckSquare, Recycle, LayoutDashboard, ListTodo, AlertTriangle, Truck, Boxes, ClipboardList, ClipboardPen, FileSearch, Layers, Warehouse, User, UserCheck, ListCheck, Briefcase, Award, Tags, Video, PencilRuler, Package, Users, CalendarCheck, ScrollText, ShoppingCart, Factory, GitBranch, Cpu, Wrench, LayoutGrid, CalendarDays, Table2, CalendarClock, SlidersHorizontal } from "lucide-react";
import { getShellAppFromPathname } from "@/config/appsRegistry";

/** Permission-filtered; Home / role-only links when no module. */
const IMS = [
  { id: "home", label: "Home", icon: <FileText size={13} />, path: ROUTES.DASHBOARD },
  { id: "packing-entry", label: "Packing Entry", icon: <Truck size={13} />, path: ROUTES.PACKING_ENTRY, module: "packing_entry" },
  { id: "boxes", label: "Boxes", icon: <Boxes size={13} />, path: ROUTES.BOX_TABLE, module: "boxes" },
  { id: "store-in", label: "Store In", icon: <ClipboardCheck size={13} />, path: ROUTES.INVENTORY_INWARD, module: "inventory_inwards" },
  { id: "schedule", label: "Schedule", icon: <ClipboardList size={13} />, path: ROUTES.SCHEDULE_PLANNING, module: "schedule_planning" },
  { id: "forwarding", label: "Forwarding Note", icon: <FileSearch size={13} />, path: ROUTES.FORWARDING_NOTE, module: "forwarding_note_master" },
  { id: "store-out", label: "Store Out", icon: <LogOut size={13} />, path: ROUTES.OUT_ENTRY, module: "out_entry" },
  { id: "inventory", label: "Inventory Report", icon: <BarChart3 size={13} />, path: ROUTES.ANALYTICS, module: "inventory_report" },
  { id: "modules", label: "Module", icon: <Activity size={13} />, path: ROUTES.MODULES, module: "modules" },
  { id: "users", label: "User Management", icon: <Shield size={13} />, path: ROUTES.USERS, module: "users" },
  { id: "logs", label: "Activity Logs", icon: <Clock size={13} />, path: ROUTES.LOGS, module: "activity_logs" },
  { id: "box-tx", label: "Box Transaction Logs", icon: <History size={13} />, path: ROUTES.BOX_TRANSACTION_LOGS, module: "box_transaction_logs" },
];

const HOME = [
  { id: "home", label: "Home", icon: <FileText size={13} />, path: ROUTES.HOME },
  { id: "ims", label: "IMS", icon: <Package size={13} />, path: ROUTES.DASHBOARD, appKey: "ims" },
  { id: "rmstore", label: "RM Store", icon: <Warehouse size={13} />, path: RMSTORE_ROUTES.RM_STORE_DASHBOARD, appKey: "rmstore" },
  { id: "task", label: "Task", icon: <CheckSquare size={13} />, path: "/task/dashboard", appKey: "task" },
  { id: "hrms", label: "HRMS", icon: <Users size={13} />, path: HRMS_ROUTES.HRMS_DASHBOARD, appKey: "hrms" },
  { id: "purchase", label: "Purchase", icon: <ShoppingCart size={13} />, path: PURCHASE_ROUTES.PURCHASE_DASHBOARD, appKey: "purchase" },
  { id: "production", label: "Production", icon: <Factory size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_DASHBOARD, appKey: "production" },
  { id: "engineering", label: "Engineering", icon: <PencilRuler size={13} />, path: ENGINEERING_ROUTES.ENGINEERING_DASHBOARD, appKey: "engineering" },
  { id: "crm", label: "CRM", icon: <User size={13} />, path: CRM_ROUTES.CRM_DASHBOARD, appKey: "crm" },
  { id: "users", label: "User Management", icon: <Shield size={13} />, path: ROUTES.USERS, module: "users" },
  { id: "modules", label: "Module", icon: <Activity size={13} />, path: ROUTES.MODULES, module: "modules" },
  { id: "logs", label: "Activity Logs", icon: <Clock size={13} />, path: ROUTES.LOGS, module: "activity_logs" },
];

const RMSTORE = [
  { id: "home", label: "Home", icon: <Zap size={13} />, path: RMSTORE_ROUTES.RM_STORE_DASHBOARD },
  { id: "mrn", label: "MRN Entry", icon: <ClipboardCheck size={13} />, path: RMSTORE_ROUTES.RM_MRN_PORTAL, module: "rm_mrn_portal" },
  { id: "coils", label: "Coils", icon: <Layers size={13} />, path: RMSTORE_ROUTES.RM_COIL_TABLE, module: "rm_coils" },
  { id: "store-in", label: "Store In", icon: <Warehouse size={13} />, path: RMSTORE_ROUTES.RM_STORE_IN, module: "rm_inventory_inwards" },
  { id: "qc", label: "QC Check", icon: <ShieldCheck size={13} />, path: RMSTORE_ROUTES.RM_QC_CHECK, module: "rm_qc_check" },
  { id: "rejection", label: "RM Rejection", icon: <ShieldX size={13} />, path: RMSTORE_ROUTES.RM_REJECTION, module: "rm_rejection" },
  { id: "issue", label: "Issue Request", icon: <ClipboardList size={13} />, path: RMSTORE_ROUTES.RM_ISSUE_REQUEST, module: "rm_issue_request" },
  { id: "out", label: "Store Out", icon: <LogOut size={13} />, path: RMSTORE_ROUTES.RM_STORE_OUT, module: "rm_out_entry" },
  { id: "inv", label: "RM Inventory", icon: <BarChart3 size={13} />, path: RMSTORE_ROUTES.RM_INVENTORY_REPORT, module: "rm_inventory_report" },
  { id: "logs", label: "Activity Logs", icon: <History size={13} />, path: RMSTORE_ROUTES.RM_ACTIVITY_LOGS, module: "rm_activity_logs" },
];

const TASK = [
  { id: "home", label: "Dashboard", icon: <LayoutDashboard size={13} />, path: "/task/dashboard" },
  { id: "tasks", label: "Tasks", icon: <CheckSquare size={13} />, path: "/task/dashboard/tasks" },
  { id: "reports", label: "Reports", icon: <BarChart3 size={13} />, path: "/task/dashboard/reports", reportMenu: true },
  { id: "recurring", label: "Recurring", icon: <Recycle size={13} />, path: "/task/dashboard/recurring-task" },
  { id: "cl-master", label: "CL Task Master", icon: <ClipboardList size={13} />, path: "/task/dashboard/cl-task", module: "cl_task_master" },
  { id: "cl-tasks", label: "CL Task", icon: <ListTodo size={13} />, path: "/task/dashboard/cl-tasks", module: "cl_task" },
  { id: "cl-verify", label: "CL Verification", icon: <UserCheck size={13} />, path: "/task/dashboard/cl-task/verification", module: "cl_task_verification" },
  { id: "cl-report", label: "CL Report", icon: <ListCheck size={13} />, path: "/task/dashboard/cl-task/report", module: "task_report" },
  { id: "red-ticket", label: "Red Ticket", icon: <AlertTriangle size={13} />, path: "/task/dashboard/red-ticket", module: "red_ticket" },
];

const HRMS = [
  { id: "home", label: "Dashboard", icon: <Zap size={13} />, path: HRMS_ROUTES.HRMS_DASHBOARD },
  { id: "employees", label: "Employee Master", icon: <Users size={13} />, path: HRMS_ROUTES.HRMS_EMPLOYEES, module: "hrms_employee" },
  { id: "attendance", label: "Daily Attendance", icon: <CalendarCheck size={13} />, path: HRMS_ROUTES.HRMS_ATTENDANCE, module: "hrms_attendance" },
  { id: "attendance-log", label: "Attendance Log", icon: <ScrollText size={13} />, path: HRMS_ROUTES.HRMS_ATTENDANCE_LOG, module: "hrms_attendance_log" },
  { id: "logs", label: "Activity Logs", icon: <History size={13} />, path: HRMS_ROUTES.HRMS_ACTIVITY_LOGS, module: "hrms_activity_logs" },
];

const PURCHASE = [
  { id: "home", label: "Dashboard", icon: <Zap size={13} />, path: PURCHASE_ROUTES.PURCHASE_DASHBOARD },
  { id: "product-master", label: "Product Master", icon: <Layers size={13} />, path: PURCHASE_ROUTES.PURCHASE_MASTER, module: "purchase_master" },
  { id: "shortage", label: "Shortage", icon: <AlertTriangle size={13} />, path: PURCHASE_ROUTES.PURCHASE_SHORTAGE, module: "purchase_shortage" },
  { id: "bop-shortage", label: "BOP Shortage", icon: <CalendarClock size={13} />, path: PURCHASE_ROUTES.PURCHASE_BOP_SHORTAGE, module: "purchase_bop_shortage" },
  { id: "rm-shortage", label: "RM Shortage", icon: <Layers size={13} />, path: PURCHASE_ROUTES.PURCHASE_RM_SHORTAGE, module: "purchase_rm_shortage" },
  { id: "logs", label: "Activity Logs", icon: <History size={13} />, path: PURCHASE_ROUTES.PURCHASE_ACTIVITY_LOGS, module: "purchase_activity_logs" },
];

const PRODUCTION = [
  { id: "home", label: "Dashboard", icon: <Zap size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_DASHBOARD },
  { id: "product-master", label: "Product Master", icon: <Layers size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_MASTER, module: "production_master" },
  { id: "tooling", label: "Tooling", icon: <Wrench size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_TOOLING, module: "production_tooling" },
  { id: "job-card", label: "Maintain Job Card", icon: <ClipboardList size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_JOB_CARD, module: "production_job_card" },
  { id: "job-card-board", label: "Sequence", icon: <LayoutGrid size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_JOB_CARD_BOARD, module: "production_sequence" },
  { id: "job-card-calendar", label: "Manpower", icon: <CalendarDays size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_JOB_CARD_CALENDAR, module: "production_manpower" },
  { id: "planning-table", label: "Table", icon: <Table2 size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_PLANNING_TABLE, module: "production_table" },
  { id: "production-entry", label: "Production Entry", icon: <ClipboardPen size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_ENTRY, module: "production_entry" },
  { id: "logs", label: "Activity Logs", icon: <History size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_ACTIVITY_LOGS, module: "production_activity_logs" },
  { id: "bin-transaction-log", label: "Bin Transaction Log", icon: <Package size={13} />, path: PRODUCTION_ROUTES.PRODUCTION_BIN_LOGS, module: "production_bin_manage" },
];

const ENGINEERING = [
  { id: "home", label: "Dashboard", icon: <Zap size={13} />, path: ENGINEERING_ROUTES.ENGINEERING_DASHBOARD },
  { id: "process-master", label: "Process Master", icon: <GitBranch size={13} />, path: ENGINEERING_ROUTES.ENGINEERING_PROCESS_MASTER, module: "eng_process_master" },
  { id: "machine-master", label: "Machine Master", icon: <Cpu size={13} />, path: ENGINEERING_ROUTES.ENGINEERING_MACHINE_MASTER, module: "eng_machine_master" },
  { id: "prime-item-master", label: "Prime Process Master", icon: <Factory size={13} />, path: ENGINEERING_ROUTES.ENGINEERING_PRIME_ITEM_MASTER, module: "eng_prime_item_master" },
  { id: "finish-process-master", label: "Finish Process Master", icon: <Factory size={13} />, path: ENGINEERING_ROUTES.ENGINEERING_FINISH_PROCESS_MASTER, module: "eng_finish_process_master" },
];

const CRM = [
  { id: "home", label: "Dashboard", icon: <Zap size={13} />, path: CRM_ROUTES.CRM_DASHBOARD },
  { id: "customer-master", label: "Customer Master", icon: <Users size={13} />, path: CRM_ROUTES.CRM_CUSTOMER_MASTER, module: "crm_customer_master" },
  { id: "customer-item-code", label: "Customer Item Code", icon: <Users size={13} />, path: CRM_ROUTES.CRM_CUSTOMER_ITEM_CODE, module: "crm_customer_item_code" },
  { id: "contact-master", label: "Contact Master", icon: <Users size={13} />, path: CRM_ROUTES.CRM_CONTACT_MASTER, module: "crm_contact_master" },
  { id: "schedule-planning", label: "Schedule Planning", icon: <ClipboardList size={13} />, path: CRM_ROUTES.CRM_SCHEDULE_PLANNING, module: "crm_schedule_planning" },
  { id: "logs", label: "Activity Logs", icon: <History size={13} />, path: CRM_ROUTES.CRM_ACTIVITY_LOGS, module: "crm_activity_logs" },
];

const SETTINGS = [
  { id: "home", label: "Dashboard", icon: <LayoutDashboard size={13} />, path: ROUTES.SETTINGS_DASHBOARD, roles: ["super_admin", "super admin"] },
  { id: "builder", label: "Dashboard Builder", icon: <PencilRuler size={13} />, path: ROUTES.SETTINGS_DASHBOARD_BUILDER, roles: ["super_admin", "super admin"] },
  { id: "users", label: "User Management", icon: <Shield size={13} />, path: ROUTES.USERS, module: "users" },
  { id: "departments", label: "Departments", icon: <Briefcase size={13} />, path: ROUTES.DEPARTMENTS, module: "departments" },
  { id: "designations", label: "Designations", icon: <Award size={13} />, path: ROUTES.DESIGNATIONS, module: "designations" },
  { id: "attributes", label: "Attributes", icon: <Tags size={13} />, path: ROUTES.ATTRIBUTES, module: "users" },
  { id: "modules", label: "Module", icon: <Activity size={13} />, path: ROUTES.MODULES, module: "modules" },
  { id: "training", label: "Training", icon: <Video size={13} />, path: ROUTES.TRAINING, module: "training_videos" },
  { id: "app-configuration", label: "Application Configuration", icon: <SlidersHorizontal size={13} />, path: ROUTES.APP_CONFIG, module: "app_configuration" },
];

const BY_APP = { home: HOME, ims: IMS, rmstore: RMSTORE, task: TASK, hrms: HRMS, purchase: PURCHASE, production: PRODUCTION, engineering: ENGINEERING, crm: CRM, settings: SETTINGS };

export function getQuickLinksForPathname(pathname) {
  return BY_APP[getShellAppFromPathname(pathname)?.id] ?? IMS;
}
