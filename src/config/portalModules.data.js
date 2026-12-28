/** Keep in sync with backend/src/config/portal/portalModules.js */

export const APP_GATES = {
  core: "app_core",
  ims: "app_ims",
  rmstore: "app_rmstore",
  task: "app_task",
  hrms: "app_hrms",
  purchase: "app_purchase",
  production: "app_production",
  engineering: "app_engineering",
};

export const APP_META = {
  core: { label: "Admin Console", permissions: true },
  ims: { label: "IMS", permissions: true },
  rmstore: { label: "RM Store", permissions: true },
  task: { label: "Task", permissions: true },
  hrms: { label: "HRMS", permissions: true },
  purchase: { label: "Purchase", permissions: true },
  production: { label: "Production", permissions: true },
  engineering: { label: "Engineering", permissions: true },
};

export const APP_TYPE_LABELS = Object.fromEntries(
  Object.entries(APP_META).map(([key, meta]) => [key, meta.label])
);

export const MODULES = {
  core: [
    { name: "users", label: "User Management" },
    { name: "modules", label: "System Module" },
    { name: "training_videos", label: "Training Videos" },
    { name: "departments", label: "Departments" },
    { name: "designations", label: "Designations" },
  ],
  ims: [
    { name: "product_master", label: "Product Master" },
    { name: "customer_master", label: "Customer Master" },
    { name: "customer_item_code", label: "Customer Item Code" },
    { name: "packing_standard", label: "Packing Standard" },
    { name: "location_master", label: "Store Location Master" },
    { name: "tray_master", label: "Tray Master" },
    { name: "packing_entry", label: "Packing Entry" },
    { name: "manage_tray", label: "Manage Tray" },
    { name: "boxes", label: "Boxes" },
    { name: "inventory_inwards", label: "Store In" },
    { name: "forwarding_note_master", label: "Forwarding Note" },
    { name: "out_entry", label: "Store Out" },
    { name: "gate_entry", label: "Gate Entry" },
    { name: "invoice_receiving", label: "Invoice Receiving" },
    { name: "change_override_customer", label: "Change / Override Customer" },
    { name: "stock_adjustment", label: "Stock Adjustment" },
    { name: "inventory_report", label: "Inventory Report" },
    { name: "erp_stock_report", label: "ERP Stock Report" },
    { name: "activity_logs", label: "Activity Logs" },
    { name: "box_transaction_logs", label: "Box Transaction Logs" },
    { name: "sticker_download_logs", label: "Sticker Download Logs" },
    { name: "audit", label: "Inventory Audit" },
    { name: "qc_hold_material", label: "QC Hold Material" },
    { name: "schedule_planning", label: "Schedule Planning" },
    { name: "shortage", label: "Shortage" },
  ],
  rmstore: [
    { name: "rm_product_master", label: "RM Product Master" },
    { name: "rm_production_master", label: "Production Master" },
    { name: "rm_spec_master", label: "RM Spec Master" },
    { name: "rm_store_location_master", label: "RM Store Location Master" },
    { name: "rm_mrn_portal", label: "MRN Entry" },
    { name: "rm_coils", label: "Coils" },
    { name: "rm_inventory_inwards", label: "Store In" },
    { name: "rm_qc_check", label: "QC Check" },
    { name: "rm_rejection", label: "RM Rejection" },
    { name: "rm_issue_request", label: "Issue Request" },
    { name: "rm_in_process_request", label: "In-Process Request" },
    { name: "rm_out_entry", label: "Store Out" },
    { name: "rm_stock_adjustment", label: "Stock Adjustment" },
    { name: "rm_inventory_report", label: "RM Inventory" },
    { name: "rm_inventory_audit", label: "Inventory Audit" },
    { name: "rm_activity_logs", label: "Activity Logs" },
    { name: "rm_coil_transaction_logs", label: "Coil Transaction Logs" },
    { name: "rm_coil_download_logs", label: "Coil Download Logs" },
  ],
  task: [
    { name: "cl_task_master", label: "CL Task Master" },
    { name: "cl_task", label: "CL Task" },
    { name: "cl_task_verification", label: "CL Task Verification" },
    { name: "task_report", label: "CL Task Report" },
    { name: "red_ticket", label: "Red Ticket" },
    { name: "category", label: "Category" },
    { name: "holiday", label: "Holiday" },
  ],
  hrms: [
    { name: "hrms_attendance_log", label: "Attendance Log" },
    { name: "hrms_attendance", label: "Attendance" },
    { name: "hrms_ot_approval", label: "OT Approval" },
    { name: "hrms_employee", label: "Employee Master" },
    { name: "hrms_job_opening", label: "Job Openings" },
    { name: "hrms_job_application", label: "Job Applications" },
    { name: "hrms_gate_pass", label: "Gate Pass" },
    { name: "hrms_leave", label: "Leave" },
    { name: "hrms_loan", label: "Loan" },
    { name: "hrms_activity_logs", label: "Activity Logs" },
  ],
  purchase: [
    { name: "purchase_master", label: "Product Master" },
    { name: "purchase_shortage", label: "Shortage" },
    { name: "purchase_bop_shortage", label: "BOP Shortage" },
    { name: "purchase_activity_logs", label: "Activity Logs" },
  ],
  // Order = Production sidebar (Masters → Tooling → JC → Planning → Entry → Bin → Logs)
  production: [
    { name: "production_master", label: "Product Master" },
    { name: "production_location_master", label: "Production Location Master" },
    { name: "production_bin_master", label: "Bin Master" },
    { name: "production_tooling", label: "Tooling" },
    { name: "production_job_card", label: "Maintain Job Card" },
    { name: "production_sequence", label: "Production Sequence" },
    { name: "production_manpower", label: "Production Manpower" },
    { name: "production_table", label: "Production Table" },
    { name: "production_entry", label: "Production Entry" },
    { name: "production_bin_manage", label: "Material Handling" },
    { name: "production_activity_logs", label: "Activity Logs" },
  ],
  engineering: [
    { name: "eng_process_master", label: "Process Master" },
    { name: "eng_machine_master", label: "Machine Master" },
    { name: "eng_prime_item_master", label: "Prime Process Master" },
    { name: "eng_finish_process_master", label: "Finish Process Master" },
  ],
};

export const PORTAL_APP_KEYS = ["core", "ims", "rmstore", "task", "hrms", "purchase", "production", "engineering"];

export const SETTINGS_MODULES = ["users", "modules", "training_videos", "departments", "designations"];
