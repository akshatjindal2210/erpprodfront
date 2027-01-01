import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/ims/lib/config/endpoints";
import { applyClientSearch, fetchAllListPages } from "@/ui/common/list/clientListSearch";
import { compareAscStrings, resolveRowSortLabel, sortSelectRowsAsc } from "@/platform/utils/form/sortSelectOptions";
import { withSortedViewsData } from "@/apps/ims/lib/helpers/sortDropdownResponse";

function missingHelperPage(method) {
  return {
    success: false,
    message: `${method}: permission_module required — pass current page (e.g. out_entry, packing_entry)`,
    data: [],
    total: 0,
  };
}

/**
 * Master IMS data: use `getItems` / `getLedgers` / … → `MASTER.*.LIST` (full list for pages).
 * Use `getItemsViews` / `getLedgersViews` / … → `MASTER.*.VIEWS` (`/helper`, compact for dropdowns).
 */
// Internal cache to avoid redundant API calls and enable instant frontend search for dropdowns
const cache = {
  items: null,
  /** Items with `in_hand_inventory` filter (forwarding note, etc.) — one API warm per session. */
  itemsInHand: null,
  ledgers: null,
  partyRates: null,
  dailyProd: null
};

const FY_LIST_LS = "imsFinancialYearList";
let fyListInflight = null;

function readFyListFromStorage() {
  if (typeof window === "undefined") return null;
  try {
    const rows = JSON.parse(localStorage.getItem(FY_LIST_LS) || "null");
    return Array.isArray(rows) && rows.length ? rows : null;
  } catch {
    return null;
  }
}

const DAILY_PROD_LIST_SLICE_TTL_MS = 60_000;
/** @type {Map<string, { at: number, data: unknown[], total: number }>} */
const dailyProdListSliceCache = new Map();

function dailyProdListCacheKey(params = {}) {
  const f = params?.filters || {};
  const search = String(params?.search ?? "").trim().toLowerCase();
  return `${f.sticker_status || "pending"}|${f.from_date || ""}|${f.to_date || ""}|${f.sticker_generated ?? ""}|${search}`;
}

export function peekDailyProdListCache(params = {}) {
  const key = dailyProdListCacheKey(params);
  const hit = dailyProdListSliceCache.get(key);
  if (!hit || Date.now() - hit.at > DAILY_PROD_LIST_SLICE_TTL_MS) return null;
  return { data: [...hit.data], total: hit.total };
}

export function invalidateDailyProdListCache(params = {}) {
  const key = dailyProdListCacheKey(params);
  dailyProdListSliceCache.delete(key);
}

function wantsInHandInventoryFilter(params = {}) {
  const f = params?.filters ?? params;
  return (
    f?.in_hand_inventory === true ||
    String(f?.in_hand_inventory || "").toLowerCase() === "true"
  );
}

let itemsInHandInflight = null;

/** Full in-warehouse stock list (all pages) — used by forwarding note breakdown. */
async function warmItemsInHandCache(permission_module, permission_action) {
  if (cache.itemsInHand) return cache.itemsInHand;
  if (itemsInHandInflight) return itemsInHandInflight;

  itemsInHandInflight = (async () => {
    const { data } = await fetchAllListPages(
      async (page, limit) => {
        const res = await api(ENDPOINTS.MASTER.ITEMS.VIEWS, {
          method: "POST",
          body: {
            permission_module,
            permission_action,
            filters: { in_hand_inventory: true },
            page,
            limit,
          },
        });
        const rows = Array.isArray(res?.data) ? res.data : [];
        return {
          data: rows.map((item) => ({ ...item, id: item.itemdcode ?? item.id })),
          total: res?.total ?? rows.length,
        };
      },
      1000,
      50000
    );
    cache.itemsInHand = data;
    return data;
  })();

  try {
    return await itemsInHandInflight;
  } finally {
    itemsInHandInflight = null;
  }
}

/** FY + packing IMS `pack` — same key = one network round-trip per session. */
const packByFyDocCache = new Map();
const packByFyInflight = new Map();

function packByFyCacheKey(params) {
  const fy = String(params?.financial_year ?? "").trim();
  const doc = String(params?.doc_no ?? params?.packing_number ?? "").trim();
  return fy && doc ? `${fy}::${doc}` : "";
}

/**
 * Helper to perform local search/pagination on cached data
 */
const getFilteredFromCache = (data, params = {}) => {
  const { search = "", page = 1, limit = 50 } = params;

  let filtered = [...data];
  if (search) {
    filtered = applyClientSearch(filtered, search, {
      tieBreaker: (a, b) =>
        compareAscStrings(resolveRowSortLabel(a), resolveRowSortLabel(b)),
      skipSort: true,
    });
  } else {
    filtered = sortSelectRowsAsc(filtered);
  }

  const start = (page - 1) * limit;
  return {
    success: true,
    data: filtered.slice(start, start + limit),
    total: filtered.length,
    fromCache: true
  };
};

function normalizeItemRow(row = {}) {
  return {
    itemdcode: row.itemdcode ?? row.ItemDcode ?? row.Itemdcode ?? null,
    item_code: row.item_code ?? row.Item_Code ?? null,
    itemdesc: row.itemdesc ?? row.ItemDesc ?? row.Itemdesc ?? null,
    grpname: row.grpname ?? row.Grpname ?? null,
    minqty: row.minqty ?? row.Minqty ?? 0,
    maxqty: row.maxqty ?? row.Maxqty ?? 0,
    reorderqty: row.reorderqty ?? row.Reorderqty ?? 0,
    primitem_code: row.primitem_code ?? row.Primitem_code ?? row.PrimItem_Code ?? null,
    primitemdesc: row.primitemdesc ?? row.primItemDesc ?? row.PrimItemdesc ?? null,
    weight: row.weight ?? row.Weight ?? null,
    apvitem: row.apvitem ?? row.Apvitem ?? row.ITAPV ?? null,
  };
}

export function normalizeLedgerRow(row = {}) {
  return {
    acc_code: row.acc_code ?? row.Acc_Code ?? row.Acc_code ?? null,
    acc_name: row.acc_name ?? row.Acc_Name ?? row.Acc_name ?? null,
    city: row.city ?? row.City ?? null,
    spname: row.spname ?? row.SpName ?? row.Spname ?? row.sp_name ?? null,
  };
}

export function normalizePartyRateRow(row = {}) {
  return {
    acc_code: row.acc_code ?? row.Acc_code ?? row.Acc_Code ?? null,
    itemdcode: row.itemdcode ?? row.ItemDcode ?? row.Itemdcode ?? null,
    narr1: row.narr1 ?? row.Narr1 ?? null,
    itapv: row.itapv ?? row.ITAPV ?? row.ItApv ?? null,
    acc_name: row.acc_name ?? row.Acc_Name ?? row.Acc_name ?? null,
    item_code: row.item_code ?? row.Item_Code ?? row.ItemCode ?? null,
    itemdesc: row.itemdesc ?? row.ItemDesc ?? row.Itemdesc ?? null,
    grpname: row.grpname ?? row.Grpname ?? null,
  };
}

function normalizeDailyProdRow(row = {}) {
  return {
    ...row,
    doc_no: row.doc_no ?? row.docno ?? row.Doc_No ?? null,
    doc_dt: row.doc_dt ?? row.docdt ?? row.Doc_Dt ?? null,
    job_card_no: row.job_card_no ?? row.jobcardno ?? row.Job_Card_No ?? null,
    acc_code: row.acc_code ?? row.Acc_Code ?? row.Acc_code ?? null,
    acc_name: row.acc_name ?? row.Acc_Name ?? row.Acc_name ?? null,
    itemdcode: row.itemdcode ?? row.ItemDcode ?? row.Itemdcode ?? null,
    item_code: row.item_code ?? row.Item_Code ?? row.ItemCode ?? null,
    item_desc: row.item_desc ?? row.itemdesc ?? row.ItemDesc ?? row.Itemdesc ?? null,
    total_qty: row.total_qty ?? row.QTY ?? row.qty ?? null,
    internal_create_user: row.internal_create_user ?? row.userc ?? row.UserC ?? null,
    internal_create_date: row.internal_create_date ?? row.datec ?? row.DateC ?? null,
  };
}

export const masterService = {
  // Clear cache manually if needed
  clearCache: (key) => {
    if (key) cache[key] = null;
    else {
      cache.items = null;
      cache.itemsInHand = null;
      cache.ledgers = null;
      cache.partyRates = null;
      cache.dailyProd = null;
      dailyProdListSliceCache.clear();
      packByFyDocCache.clear();
      packByFyInflight.clear();
    }
  },

  // Items — `MASTER.ITEMS.LIST` requires Product Master view (see `accessControl` on route).
  getItems: async (params = {}) => {
    const body = {
      permission_module: "product_master",
      permission_action: "view",
      ...params,
    };
    const res = await api(ENDPOINTS.MASTER.ITEMS.LIST, { method: "POST", body });
    if (res?.success && Array.isArray(res.data)) {
      const mapped = res.data.map((item) => {
        const norm = normalizeItemRow(item);
        return { ...norm, id: norm.itemdcode };
      });
      cache.items = mapped;
      res.data = mapped;
    }
    return res;
  },
  getItemById: (id, perms = {}) =>
    api(ENDPOINTS.MASTER.ITEMS.GET, {
      method: "POST",
      body: {
        id,
        permission_module: perms.permission_module ?? "product_master",
        permission_action: perms.permission_action ?? "view",
      },
    }).then((res) => {
      if (res?.success && res?.data) {
        const norm = normalizeItemRow(res.data);
        return { ...res, data: { ...norm, id: norm.itemdcode } };
      }
      return res;
    }),

  // Ledger — `MASTER.LEDGERS.LIST` requires Customer Master view.
  getLedgers: async (params = {}) => {
    const body = {
      permission_module: "customer_master",
      permission_action: "view",
      ...params,
    };
    const res = await api(ENDPOINTS.MASTER.LEDGERS.LIST, { method: "POST", body });
    if (res?.success) {
      const sourceRows = Array.isArray(res.data) ? res.data : Array.isArray(res.records) ? res.records : [];
      const mapped = sourceRows.map((l) => {
        const norm = normalizeLedgerRow(l);
        return { ...norm, id: norm.acc_code };
      });
      res.data = mapped;
    }
    return res;
  },
  getLedgerById: (id, perms = {}) =>
    api(ENDPOINTS.MASTER.LEDGERS.GET, {
      method: "POST",
      body: {
        id,
        permission_module: perms.permission_module ?? "customer_master",
        permission_action: perms.permission_action ?? "view",
      },
    }).then((res) => {
      if (res?.success && res?.data) {
        const norm = normalizeLedgerRow(res.data);
        return { ...res, data: { ...norm, id: norm.acc_code } };
      }
      return res;
    }),

  // Helper Views (Optimized with Cache for Dropdowns)
  getItemsViews: async (params = {}) => {
    const { permission_module, permission_action = "view", ...rest } = params;
    if (!permission_module) return missingHelperPage("getItemsViews");
    const inHandOnly = wantsInHandInventoryFilter(rest);
    const mustUseServerFilter =
      rest?.filters?.sticker_generated === true ||
      String(rest?.filters?.sticker_generated || "").toLowerCase() === "true" ||
      inHandOnly ||
      rest?.filters === "fg" ||
      rest?.filters?.type === "fg" ||
      rest?.filters?.fg === true ||
      Boolean(String(rest?.filters?.grpname || rest?.grpname || "").trim());

    if (!mustUseServerFilter && cache.items) {
      return getFilteredFromCache(cache.items, rest);
    }

    if (inHandOnly) {
      await warmItemsInHandCache(permission_module, permission_action);
      return getFilteredFromCache(cache.itemsInHand, rest);
    }

    const warmBody = {
      permission_module,
      permission_action,
      ...(mustUseServerFilter && rest.filters != null ? { filters: rest.filters } : {}),
    };
    const res = await api(ENDPOINTS.MASTER.ITEMS.VIEWS, {
      method: "POST",
      body: mustUseServerFilter ? { permission_module, permission_action, ...rest } : warmBody,
    });
    if (res?.success && Array.isArray(res.data)) {
      const mapped = res.data.map((item) => ({ ...item, id: item.itemdcode }));
      if (!mustUseServerFilter) {
        cache.items = mapped;
        return getFilteredFromCache(cache.items, rest);
      }
      return withSortedViewsData({ ...res, data: mapped }, "item_code");
    }
    return res;
  },

  /** Items that have in-hand warehouse stock (forwarding note breakdown). */
  getInHandItemsViews: async (perms = {}) => {
    const permission_module = perms.permission_module ?? "forwarding_note_master";
    const permission_action = perms.permission_action ?? "view";
    const data = await warmItemsInHandCache(permission_module, permission_action);
    return { success: true, data: data ?? [], total: data?.length ?? 0 };
  },

  getItemViewById: (id, perms = {}) => api(ENDPOINTS.MASTER.ITEMS.VIEWS, { method: "POST", body: { id, ...perms } }),

  /** Dropdowns — `/master/ledgers/helper` (not `/ledgers/list`). */
  getLedgersViews: async (params = {}) => {
    const { permission_module, permission_action = "view", itemdcode, item_dcode, ...rest } = params;
    if (!permission_module) return missingHelperPage("getLedgersViews");

    const itemFilter = itemdcode ?? item_dcode;
    const skipLedgerCache =
      (permission_module === "packing_entry" || permission_module === "stock_adjustment") &&
      itemFilter != null &&
      String(itemFilter).trim() !== "";

    if (!skipLedgerCache && !cache.ledgers) {
      try {
        const { data } = await fetchAllListPages(
          async (page, limit) => {
            const res = await api(ENDPOINTS.MASTER.LEDGERS.VIEWS, {
              method: "POST",
              body: {
                permission_module,
                permission_action,
                page,
                limit,
              },
            });
            if (!res?.success) {
              return { data: [], total: 0 };
            }
            const list = Array.isArray(res.data) ? res.data : [];
            return {
              data: list.map((l) => ({ ...l, id: l.id ?? l.acc_code })),
              total: Number(res.total ?? list.length),
            };
          },
          1000,
          50000
        );
        cache.ledgers = sortSelectRowsAsc(data, "acc_name");
      } catch {
        cache.ledgers = null;
      }
    }

    if (!skipLedgerCache && cache.ledgers) {
      return getFilteredFromCache(cache.ledgers, rest);
    }

    const res = await api(ENDPOINTS.MASTER.LEDGERS.VIEWS, {
      method: "POST",
      body: {
        permission_module,
        permission_action,
        ...(itemFilter != null && String(itemFilter).trim() !== "" ? { itemdcode: itemFilter } : {}),
        ...rest,
        page: rest.page ?? 1,
        limit: 1000,
      },
    });
    if (res?.success && Array.isArray(res.data)) {
      const mapped = res.data.map((l) => ({ ...l, id: l.id ?? l.acc_code }));
      return withSortedViewsData(
        { ...res, data: mapped, total: Number(res.total ?? mapped.length) },
        "acc_name"
      );
    }
    return res;
  },

  getLedgerViewById: (id, perms = {}) => api(ENDPOINTS.MASTER.LEDGERS.VIEWS, { method: "POST", body: { id, ...perms } }),

  /** `/master/party-rates/helper` — compact rows for pickers; not full `party-rates/list`. */
  getPartyRatesViews: async (params = {}) => {
    const body = {
      permission_module: "customer_item_code",
      permission_action: "view",
      ...params,
    };
    if (cache.partyRates) {
      return getFilteredFromCache(cache.partyRates, params);
    }
    const res = await api(ENDPOINTS.MASTER.PARTY_RATES.VIEWS, { method: "POST", body });
    if (res?.success && Array.isArray(res.data)) {
      cache.partyRates = sortSelectRowsAsc(
        res.data.map((pr) => {
          const norm = normalizePartyRateRow(pr);
          return { ...norm, id: norm.id ?? `${norm.acc_code}_${norm.itemdcode}` };
        }),
        "item_code"
      );
      return getFilteredFromCache(cache.partyRates, params);
    }
    return res;
  },

  /** `/master/daily-prod/helper` — compact rows for pickers; not full `daily-prod/list`. */
  getDailyProdViews: async (params = {}) => {
    const body = {
      permission_module: "packing_entry",
      permission_action: "view",
      ...params,
    };
    if (cache.dailyProd) {
      return getFilteredFromCache(cache.dailyProd, params);
    }
    const res = await api(ENDPOINTS.MASTER.DAILY_PROD.VIEWS, { method: "POST", body });
    if (res?.success && Array.isArray(res.data)) {
      cache.dailyProd = sortSelectRowsAsc(
        res.data.map((dp) => {
          const norm = normalizeDailyProdRow(dp);
          return { ...norm, id: norm.doc_no ?? norm.id };
        }),
        "doc_no"
      );
      return getFilteredFromCache(cache.dailyProd, params);
    }
    return res;
  },

  // Party Rate
  /** Sticker cust. code (narr1) for one acc_code + itemdcode — server checks packing_entry view/add/edit. */
  resolvePartyRateCustCode: (body = {}) =>
    api(ENDPOINTS.MASTER.PARTY_RATES.RESOLVE_CUST_CODE, {
      method: "POST",
      body,
    }),

  getPartyRates: async (params) => {
    const res = await api(ENDPOINTS.MASTER.PARTY_RATES.LIST, { method: "POST", body: params });
    if (res?.success && Array.isArray(res.data)) {
      const mapped = res.data.map((pr) => {
        const norm = normalizePartyRateRow(pr);
        return { ...norm, id: `${norm.acc_code}_${norm.itemdcode}` };
      });
      cache.partyRates = mapped;
      res.data = mapped;
    }
    return res;
  },

  // Daily Prod
  getDailyProd: async (params) => {
    const res = await api(ENDPOINTS.MASTER.DAILY_PROD.LIST, { method: "POST", body: params });
    if (res?.success && Array.isArray(res.data)) {
      const mapped = res.data.map((dp) => {
        const norm = normalizeDailyProdRow(dp);
        return { ...norm, id: norm.doc_no };
      });
      cache.dailyProd = mapped;
      res.data = mapped;
      const key = dailyProdListCacheKey(params);
      dailyProdListSliceCache.set(key, {
        at: Date.now(),
        data: mapped,
        total: Number(res.total ?? mapped.length),
      });
    }
    return res;
  },

  /** IMS `pack` for Indian FY + doc no — cached by `financial_year` + `doc_no`/`packing_number`. */
  getPackByFinancialYearDoc: async (params = {}) => {
    const key = packByFyCacheKey(params);
    if (!key) {
      return api(ENDPOINTS.MASTER.DAILY_PROD.PACK_BY_FY, { method: "POST", body: params });
    }
    if (packByFyDocCache.has(key)) {
      const hit = packByFyDocCache.get(key);
      return Promise.resolve(
        hit && typeof hit === "object"
          ? { ...hit, records: Array.isArray(hit.records) ? [...hit.records] : [] }
          : hit
      );
    }
    if (packByFyInflight.has(key)) {
      return packByFyInflight.get(key);
    }
    const promise = api(ENDPOINTS.MASTER.DAILY_PROD.PACK_BY_FY, { method: "POST", body: params })
      .then((res) => {
        if (res && typeof res === "object" && res.success) packByFyDocCache.set(key, res);
        packByFyInflight.delete(key);
        return res;
      })
      .catch((e) => {
        packByFyInflight.delete(key);
        throw e;
      });
    packByFyInflight.set(key, promise);
    return promise;
  },

  getFinancialYears: () => {
    const cached = readFyListFromStorage();
    if (cached) return Promise.resolve({ success: true, data: cached });
    if (fyListInflight) return fyListInflight;
    fyListInflight = api(ENDPOINTS.MASTER.FINANCIAL_YEARS, { method: "POST" })
      .then((res) => {
        if (res?.success && res.data?.length) {
          localStorage.setItem(FY_LIST_LS, JSON.stringify(res.data));
        }
        fyListInflight = null;
        return res;
      })
      .catch((e) => {
        fyListInflight = null;
        throw e;
      });
    return fyListInflight;
  },
};

