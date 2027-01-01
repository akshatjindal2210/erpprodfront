"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Mail, Phone, Search, X } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL } from "@/apps/ims/lib/helpers/masterListUi";
import { applyClientSearch } from "@/ui/common/list/clientListSearch";
import { selectUser, selectRole } from "@/platform/store/slices/authSlice";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { canViewAllSalesContacts, crmNameMatchesUser } from "@/apps/crm/lib/utils/crmSpecialPermissions";
import { crmMasterService } from "@/apps/crm/lib/services/master";
import { contactMasterService } from "@/apps/crm/lib/services/contactMaster";
import CustomerMasterPage from "@/apps/ims/modules/master/CustomerMaster";
import ContactMasterDetailDrawer from "@/apps/crm/modules/contact-master/ContactMasterDetailDrawer";

const HIDDEN_KEYS = new Set(["id", "acccode", "spcode", "grpcode", "groupcode"]);

const COLUMN_LABELS = {
  accname: "Customer Name",
  address: "Address",
  city: "City",
  state: "State",
  gstin: "GSTIN",
  spname: "Salesperson",
  accgrp: "Account Group",
};

function keyName(key) {
  return String(key || "").toLowerCase().replace(/[\s_]+/g, "");
}

function cellText(value) {
  if (value == null) return "—";
  const text = String(value).trim();
  return text || "—";
}

function columnKeys(rows) {
  const keys = [];
  const seen = new Set();
  for (const row of rows || []) {
    Object.keys(row || {}).forEach((key) => {
      const name = keyName(key);
      if (!name || HIDDEN_KEYS.has(name) || seen.has(name)) return;
      seen.add(name);
      keys.push(key);
    });
  }
  const nameKeys = keys.filter((key) => keyName(key) === "accname");
  const otherKeys = keys.filter((key) => keyName(key) !== "accname");
  return [...nameKeys, ...otherKeys];
}

function columnLabel(key) {
  return COLUMN_LABELS[keyName(key)] || String(key || "").replace(/_/g, " ");
}

function searchParts(row) {
  const seen = new Set();
  const parts = [];
  Object.entries(row || {}).forEach(([key, value]) => {
    const name = keyName(key);
    if (!name || HIDDEN_KEYS.has(name) || seen.has(name)) return;
    seen.add(name);
    if (value == null) return;
    const type = typeof value;
    if (type === "string" || type === "number") parts.push(value);
  });
  return parts;
}

function renderNameCell(value) {
  const text = cellText(value);
  return (
    <span className="font-bold text-slate-700 text-[11px] md:text-xs uppercase tracking-tight py-1 block whitespace-normal break-words hyphens-auto leading-snug">
      {text}
    </span>
  );
}

function renderFieldCell(value) {
  return (
    <span className="font-medium text-slate-700 text-[11px] leading-snug whitespace-normal break-words hyphens-auto">
      {cellText(value)}
    </span>
  );
}

const EMPTY_CARD_CONFIG = {
  titleKey: "acc_name",
  detailKeys: [],
  hideEmptyDetails: true,
  className: "rounded-none border border-slate-200 shadow-none",
};

function getHeaders(rows) {
  return columnKeys(rows).map((key) => [
    columnLabel(key),
    key,
    keyName(key) === "accname" ? renderNameCell : renderFieldCell,
    { wrap: true },
  ]);
}

function getCardConfig(rows) {
  const keys = columnKeys(rows);
  if (!keys.length) return EMPTY_CARD_CONFIG;
  return {
    titleKey: keys.find((key) => keyName(key) === "accname") || "acc_name",
    detailKeys: keys.filter((key) => keyName(key) !== "accname"),
    hideEmptyDetails: true,
    className: "rounded-none border border-slate-200 shadow-none",
  };
}

function hideEmployeeRows(rows) {
  return (rows || []).filter((row) => Number(row?.type) !== 2);
}

function hideSalesRows(rows, user, role) {
  const list = rows || [];
  if (canViewAllSalesContacts(user, role, list.map((row) => row?.spname))) return list;
  return list.filter((row) => {
    if (crmNameMatchesUser(user, row?.spname)) return true;
    if (String(row?.code || "").trim()) return false;
    return crmNameMatchesUser(user, row?.userc);
  });
}

function callHref(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits ? `tel:${digits}` : "";
}

function mailHref(email) {
  const value = String(email || "").trim();
  return value.includes("@") ? `mailto:${value}` : "";
}

function ContactActionLink({ href, label, children }) {
  if (!href) return null;
  return (
    <a
      href={href}
      title={label}
      aria-label={label}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="h-6 w-6 border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 hover:text-indigo-800 inline-flex items-center justify-center"
    >
      {children}
    </a>
  );
}

function hasValue(value) {
  return !!String(value ?? "").trim();
}

function ContactCardLine({ label, value }) {
  if (!hasValue(value)) return null;
  return (
    <div className="min-w-0 grid grid-cols-[96px_minmax(0,1fr)] gap-x-2 text-[11px] leading-4">
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</span>
      <span className="min-w-0 whitespace-normal break-words font-semibold text-slate-800">{String(value).trim()}</span>
    </div>
  );
}

function CompanyContactCard({ row, onOpen }) {
  const call = callHref(row?.phone);
  const mail = mailHref(row?.email);
  const hasDetails = hasValue(row?.designation) || hasValue(row?.department) || hasValue(row?.phone) || hasValue(row?.email) || hasValue(row?.remark);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(row)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onOpen(row);
      }}
      className="w-full text-left border border-indigo-100 bg-white hover:bg-indigo-50/40 cursor-pointer"
    >
      <div className={`flex items-center justify-between gap-2 bg-indigo-50 px-3 py-1.5 ${hasDetails ? "border-b border-indigo-100" : ""}`}>
        <div className="min-w-0 text-[13px] font-black tracking-tight text-slate-900 break-words">
          {row?.name || "—"}
        </div>
        <div className="shrink-0 flex items-center gap-1">
          <ContactActionLink href={call} label={`Call ${row?.name || "contact"}`}>
            <Phone size={12} aria-hidden />
          </ContactActionLink>
          <ContactActionLink href={mail} label={`Email ${row?.name || "contact"}`}>
            <Mail size={12} aria-hidden />
          </ContactActionLink>
        </div>
      </div>
      {hasDetails ? (
        <div className="px-3 py-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
          <ContactCardLine label="Designation" value={row?.designation} />
          <ContactCardLine label="Department" value={row?.department} />
          <ContactCardLine label="Phone" value={row?.phone} />
          <ContactCardLine label="Email" value={row?.email} />
          {hasValue(row?.remark) ? (
            <div className="sm:col-span-2">
              <ContactCardLine label="Remark" value={row?.remark} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CompanyContactsDrawer({ customer, onClose }) {
  const canAccess = useCanAccess();
  const canViewContacts = canAccess("crm_contact_master", "view").allowed;
  const currentUser = useSelector(selectUser);
  const role = useSelector(selectRole);
  const [loading, setLoading] = useState(canViewContacts);
  const [contacts, setContacts] = useState([]);
  const [historyRows, setHistoryRows] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedContact, setSelectedContact] = useState(null);
  const code = String(customer?.acc_code || "").trim();
  const title = String(customer?.acc_name || "").trim() || "Customer";
  const crmPerson = String(customer?.spname || "").trim();

  useEffect(() => {
    if (!canViewContacts) return undefined;
    let alive = true;
    Promise.all([contactMasterService.list(), contactMasterService.history()])
      .then(([listBody, historyBody]) => {
        if (!alive) return;
        setContacts(Array.isArray(listBody?.data) ? listBody.data : []);
        setHistoryRows(Array.isArray(historyBody?.data) ? historyBody.data : []);
      })
      .catch((err) => {
        if (!alive) return;
        toast.error(err?.message || "Failed to load company contacts");
        setContacts([]);
        setHistoryRows([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [canViewContacts, customer]);

  const companyContacts = useMemo(() => {
    const rows = hideSalesRows(hideEmployeeRows(contacts), currentUser, role);
    return rows.filter((row) => String(row?.code || "").trim() === code);
  }, [contacts, currentUser, role, code]);

  const visibleContacts = useMemo(
    () => applyClientSearch(companyContacts, search, { getParts: (row) => [row?.name, row?.phone, row?.email, row?.designation, row?.department, row?.remark], skipSort: true }),
    [companyContacts, search]
  );

  const pastRows = useMemo(() => {
    if (!selectedContact) return [];
    return hideEmployeeRows(historyRows)
      .filter((row) => Number(row.contactdocno) === Number(selectedContact.docno))
      .sort((a, b) => new Date(b.datec || 0) - new Date(a.datec || 0));
  }, [selectedContact, historyRows]);

  return (
    <>
      <Drawer
        isOpen={!!customer}
        onClose={onClose}
        title={title}
        description={crmPerson ? `Company contacts · CRM: ${crmPerson}` : "Company contacts"}
        maxWidth="max-w-3xl"
        uppercaseHeader={false}
        footer={
          <div className={IMS_DRAWER_FOOTER_WRAP}>
            <button type="button" className={IMS_DRAWER_BTN_CANCEL} onClick={onClose}>Close</button>
          </div>
        }
      >
        <div className="space-y-3 pb-2 min-w-0">
          {!canViewContacts ? (
            <div className="border border-slate-200 bg-slate-50 px-3 py-3 text-center text-[12px] text-slate-500">
              Contact Master view permission is required to see company contacts.
            </div>
          ) : loading ? (
            <div className="border border-slate-200 bg-slate-50 px-3 py-3 text-center text-[12px] text-slate-500">Loading contacts...</div>
          ) : (
            <>
              {companyContacts.length ? (
                <div className="relative w-full">
                  <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 z-[1] -translate-y-1/2 text-indigo-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                    placeholder="Search name, designation, department, phone, email, remark..."
                    className="h-9 w-full rounded-none border border-indigo-300 bg-indigo-50 pl-8 pr-8 text-[11px] font-semibold text-slate-700 placeholder:font-medium placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                  {search ? (
                    <button type="button" onClick={() => setSearch("")} className="absolute right-2 top-1/2 z-[1] -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label="Clear search">
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
              ) : null}
              {visibleContacts.length ? (
                <div className="flex flex-col gap-1.5">
                  {visibleContacts.map((row) => (
                    <CompanyContactCard key={row.docno} row={row} onOpen={setSelectedContact} />
                  ))}
                </div>
              ) : (
                <div className="border border-slate-200 bg-slate-50 px-3 py-3 text-center text-[12px] text-slate-500">
                  {search.trim() ? "No matching contacts." : "No contacts for this company."}
                </div>
              )}
            </>
          )}
        </div>
      </Drawer>

      {selectedContact ? (
        <ContactMasterDetailDrawer
          key={selectedContact.docno}
          open
          contact={selectedContact}
          pastRows={pastRows}
          loading={false}
          canEdit={false}
          canUpdateCompany={false}
          stackLevel={1}
          onClose={() => setSelectedContact(null)}
        />
      ) : null}
    </>
  );
}

export default function CrmCustomerMasterPage() {
  const [companyRow, setCompanyRow] = useState(null);
  const openCompany = useCallback((row) => {
    if (row) setCompanyRow(row);
  }, []);

  return (
    <>
      <CustomerMasterPage
        loadLedgers={crmMasterService.getLedgers}
        getHeaders={getHeaders}
        getCardConfig={getCardConfig}
        getSearchParts={searchParts}
        searchAllFields={false}
        searchPlaceholder="Search any field"
        showCrmFilter
        onRowDoubleClick={openCompany}
      />
      {companyRow ? <CompanyContactsDrawer customer={companyRow} onClose={() => setCompanyRow(null)} /> : null}
    </>
  );
}
