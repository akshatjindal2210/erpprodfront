import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/crm/lib/config/endpoints";
import { normalizeLedgerRow, normalizePartyRateRow } from "@/apps/ims/lib/services/master";

export const crmMasterService = {
  getLedgers: async (params = {}) => {
    const body = {
      permission_module: "crm_customer_master",
      permission_action: "view",
      ...params,
    };
    const res = await api(ENDPOINTS.MASTER.LEDGERS.LIST, { method: "POST", body });
    if (res?.success) {
      const sourceRows = Array.isArray(res.data) ? res.data : Array.isArray(res.records) ? res.records : [];
      const mapped = sourceRows.map((l) => {
        const norm = normalizeLedgerRow(l);
        return {
          ...l,
          acc_code: norm.acc_code,
          acc_name: norm.acc_name,
          city: norm.city,
          spname: norm.spname,
          id: norm.acc_code,
        };
      });
      res.data = mapped;
    }
    return res;
  },

  getPartyRates: async (params) => {
    const res = await api(ENDPOINTS.MASTER.PARTY_RATES.LIST, { method: "POST", body: params });
    if (res?.success && Array.isArray(res.data)) {
      const mapped = res.data.map((pr) => {
        const norm = normalizePartyRateRow(pr);
        return { ...norm, id: `${norm.acc_code}_${norm.itemdcode}` };
      });
      res.data = mapped;
    }
    return res;
  },
};
