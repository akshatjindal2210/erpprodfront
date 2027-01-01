import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/crm/lib/config/endpoints";

export const contactMasterService = {
  list: (body = {}) => api(ENDPOINTS.CONTACT_MASTER.LIST, { method: "POST", body }),
  history: (body = {}) => api(ENDPOINTS.CONTACT_MASTER.HISTORY, { method: "POST", body }),
  checkPhone: (phone, docno) => api(ENDPOINTS.CONTACT_MASTER.CHECK_PHONE, { method: "POST", body: { phone, docno }, expectStatuses: [400, 409] }),
  create: (data) => api(ENDPOINTS.CONTACT_MASTER.CREATE, { method: "POST", body: data, expectStatuses: [400, 409] }),
  update: (docno, data) => api(ENDPOINTS.CONTACT_MASTER.UPDATE, { method: "POST", body: { docno, ...data }, expectStatuses: [400, 409] }),
  updateCompany: (docno, code) => api(ENDPOINTS.CONTACT_MASTER.UPDATE_COMPANY, { method: "POST", body: { docno, code }, expectStatuses: [400, 409] }),
  delete: (docno) => api(ENDPOINTS.CONTACT_MASTER.DELETE, { method: "POST", body: { docno } }),
  companyHelper: (body = {}) => api(ENDPOINTS.CONTACT_MASTER.COMPANY_HELPER, { method: "POST", body }),
  employeeHelper: (body = {}) => api(ENDPOINTS.CONTACT_MASTER.EMPLOYEE_HELPER, { method: "POST", body }),
  designationHelper: (body = {}) => api(ENDPOINTS.CONTACT_MASTER.DESIGNATION_HELPER, { method: "POST", body }),
  departmentHelper: (body = {}) => api(ENDPOINTS.CONTACT_MASTER.DEPARTMENT_HELPER, { method: "POST", body }),
};
