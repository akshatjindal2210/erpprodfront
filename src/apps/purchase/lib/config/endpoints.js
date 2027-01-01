export const ENDPOINTS = {
  MASTER: {
    ITEMS: {
      LIST: "/purchase/master/items/list",
      GET: "/purchase/master/items/get",
      VIEWS: "/purchase/master/items/helper",
    },
  },
  SHORTAGE: {
    LIST: "/purchase/shortage/list",
    MASTER_LIST: "/purchase/shortage/master-list",
    GET: "/purchase/shortage/get",
    CREATE: "/purchase/shortage/create",
    UPDATE: "/purchase/shortage/update",
    DELETE: "/purchase/shortage/delete",
  },
  /** Purchase → Shortage → Pending Shortage / Register (BOP schedule). */
  SCHEDULE: {
    NEW_SHORTAGE: "/purchase/schedule/new-shortage",
    ACCEPT: "/purchase/schedule/accept",
    REJECT: "/purchase/schedule/reject",
    RESET: "/purchase/schedule/reset",
    ACTIVITY: "/purchase/schedule/activity",
    LIST: "/purchase/schedule/list",
    SAVE: "/purchase/schedule/save",
    COMPLETE: "/purchase/schedule/complete",
    DELETE: "/purchase/schedule/delete",
  },
  RM_SHORTAGE: {
    LIST: "/purchase/rm-shortage/list",
    ACCEPT: "/purchase/rm-shortage/accept",
    REJECT: "/purchase/rm-shortage/reject",
    DELETE: "/purchase/rm-shortage/delete",
  },
};
