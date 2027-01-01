export const ENDPOINTS = {
  MASTER: {
    LEDGERS: {
      LIST: "/crm/master/ledgers/list",
    },
    PARTY_RATES: {
      LIST: "/crm/master/party-rates/list",
    },
  },
  CONTACT_MASTER: {
    LIST: "/crm/contact-master/list",
    HISTORY: "/crm/contact-master/history",
    CHECK_PHONE: "/crm/contact-master/check-phone",
    CREATE: "/crm/contact-master/create",
    UPDATE: "/crm/contact-master/update",
    UPDATE_COMPANY: "/crm/contact-master/update-company",
    DELETE: "/crm/contact-master/delete",
    COMPANY_HELPER: "/crm/contact-master/company-helper",
    EMPLOYEE_HELPER: "/crm/contact-master/employee-helper",
    DESIGNATION_HELPER: "/crm/contact-master/designation-helper",
    DEPARTMENT_HELPER: "/crm/contact-master/department-helper",
  },
  SCHEDULE_PLANNING: {
    LIST: "/crm/schedule-planning/list",
    ACTION_DATES: "/crm/schedule-planning/action-dates",
    TRANSACTIONS: "/crm/schedule-planning/transactions",
    SAVE: "/crm/schedule-planning/save",
    REJECT: "/crm/schedule-planning/reject",
    HOLD: "/crm/schedule-planning/hold",
    READY_TO_DISPATCH: "/crm/schedule-planning/ready-to-dispatch",
    SHORTAGE: "/crm/schedule-planning/shortage",
    DELETE: "/crm/schedule-planning/delete",
    DISPATCH_HELPER: "/crm/schedule-planning/dispatch-helper",
    COMPLETE: "/crm/schedule-planning/complete",
  },
};
