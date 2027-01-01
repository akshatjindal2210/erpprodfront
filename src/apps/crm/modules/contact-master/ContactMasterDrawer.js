"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { FormLabel, FieldError, OK_INPUT, ERR_INPUT } from "@/ui/common/Constants";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY } from "@/apps/ims/lib/helpers/masterListUi";
import { contactMasterService } from "@/apps/crm/lib/services/contactMaster";
import { digitsOnlyPhone, getPhoneFieldError, hydratePhoneForForm, normalizePhone } from "./normalizePhone";

const IMS_APPROVAL_TOGGLE = "w-10 h-5.5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-emerald-400";

function ImsRoundToggle({ checked, onChange, disabled = false, ariaLabel }) {
  return (
    <label className={`relative inline-flex items-center shrink-0 ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}>
      <input type="checkbox" checked={!!checked} disabled={disabled} aria-label={ariaLabel} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
      <div className={IMS_APPROVAL_TOGGLE} />
    </label>
  );
}

const EMPTY_FORM = {
  type: 0,
  name: "",
  phone: "",
  email: "",
  designation: "",
  department: "",
  code: "",
  company: "",
  address: "",
  city: "",
  state: "",
  gstin: "",
  spname: "",
  remark: "",
  active: true,
};

function formFromRow(row) {
  if (!row) return { ...EMPTY_FORM };
  return {
    type: Number(row.type) || 0,
    name: row.name || "",
    phone: hydratePhoneForForm(row.phone),
    email: row.email || "",
    designation: row.designation || "",
    department: row.department || "",
    code: row.code || "",
    company: row.company || "",
    address: row.address || "",
    city: row.city || "",
    state: row.state || "",
    gstin: row.gstin || "",
    spname: row.spname || "",
    remark: row.remark || "",
    active: row.active !== false,
  };
}

function applyCompany(prev, value, item) {
  return {
    ...prev,
    type: value ? (item?.type ?? 0) : 0,
    code: value || "",
    company: item?.company || "",
    address: item?.address || "",
    city: item?.city || "",
    state: item?.state || "",
    gstin: item?.gstin || "",
    spname: item?.spname || "",
  };
}

function companyAddress(row) {
  return [row?.address, row?.city, row?.state].map((value) => String(value || "").trim()).filter(Boolean).join(", ");
}

function departmentInList(departments, department) {
  const value = String(department || "").trim().toLowerCase();
  if (!value) return false;
  return departments.some((name) => name.toLowerCase() === value);
}

function CompanySelect({ value, onChange, fetchService, getByIdService, placeholder, disabled }) {
  return (
    <SearchableSelect
      value={value}
      onChange={onChange}
      fetchService={fetchService}
      getByIdService={getByIdService}
      dataKey="id"
      labelKey="label"
      subLabelKey="addressLine"
      placeholder={placeholder}
      disabled={disabled}
    />
  );
}

const FIELD_ROW = "grid grid-cols-1 sm:grid-cols-2 gap-4";
const FIELD_ROW_3 = "grid grid-cols-1 sm:grid-cols-3 gap-4";
const FIELD_BOX = "min-w-0 space-y-1";

function PhoneStatus({ status }) {
  if (status === "checking") {
    return <span className="flex items-center gap-1 text-[11px] text-slate-400 mt-0.5"><Loader2 size={10} className="animate-spin" />Checking…</span>;
  }
  if (status === "taken") {
    return <span className="flex items-center gap-1 text-[11px] text-rose-500 mt-0.5"><XCircle size={10} />Already taken</span>;
  }
  if (status === "available") {
    return <span className="flex items-center gap-1 text-[11px] text-emerald-500 mt-0.5"><CheckCircle2 size={10} />Available</span>;
  }
  return null;
}

export default function ContactMasterDrawer({ open, mode, editData, onClose, onSuccess, stackLevel = 0 }) {
  const isEdit = mode === "edit";
  const isAdd = mode === "add";
  const isCompany = mode === "company";
  const [form, setForm] = useState(() => formFromRow(editData));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [checkingPhone, setCheckingPhone] = useState(false);
  const [phoneStatus, setPhoneStatus] = useState("");
  const [phoneReady, setPhoneReady] = useState(!isAdd);
  const [designations, setDesignations] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [departmentsReady, setDepartmentsReady] = useState(false);
  const phoneCheckId = useRef(0);
  const lockOther = isAdd && !phoneReady;
  const companySelected = !!String(form.code || "").trim();

  useEffect(() => {
    if (!open || isCompany) return;
    contactMasterService.designationHelper({})
      .then((res) => {
        const names = (Array.isArray(res?.data) ? res.data : [])
          .map((row) => String(row.designation || "").trim())
          .filter(Boolean);
        setDesignations(names);
      })
      .catch(() => setDesignations([]));
    contactMasterService.departmentHelper({})
      .then((res) => {
        const names = (Array.isArray(res?.data) ? res.data : [])
          .map((row) => String(row.department || "").trim())
          .filter(Boolean);
        setDepartments(names);
        setDepartmentsReady(true);
      })
      .catch(() => {
        setDepartments([]);
        setDepartmentsReady(true);
      });
  }, [open, isCompany]);

  useEffect(() => {
    if (!open || isCompany || !departmentsReady || companySelected) return undefined;
    const department = String(form.department || "").trim();
    if (!department) return undefined;
    if (departmentInList(departments, department)) return undefined;
    const timer = setTimeout(() => {
      setForm((prev) => ({ ...prev, department: "" }));
    }, 0);
    return () => clearTimeout(timer);
  }, [open, isCompany, departmentsReady, companySelected, departments, form.department]);

  const checkPhoneValue = useCallback((rawPhone) => {
    const checkId = ++phoneCheckId.current;
    const phoneError = getPhoneFieldError(rawPhone);
    const phone = normalizePhone(rawPhone);
    if (phoneError || !phone) {
      setPhoneReady(false);
      setCheckingPhone(false);
      setPhoneStatus("");
      if (digitsOnlyPhone(rawPhone).length === 10 && phoneError) {
        setErrors((prev) => ({ ...prev, phone: phoneError }));
      }
      return;
    }
    setCheckingPhone(true);
    setPhoneReady(false);
    setPhoneStatus("checking");
    contactMasterService.checkPhone(phone, isEdit ? editData?.docno : undefined)
      .then((res) => {
        if (checkId !== phoneCheckId.current) return;
        if (res?.success === false) {
          const taken = res?.status === 409 || res?.data?.exists;
          setPhoneStatus(taken ? "taken" : "");
          setErrors((prev) => ({ ...prev, phone: taken ? "" : (res?.message || "Enter exactly 10 digits (no +91 or country code)") }));
          setPhoneReady(false);
          return;
        }
        setPhoneStatus("available");
        setErrors((prev) => ({ ...prev, phone: "" }));
        setPhoneReady(true);
      })
      .catch((err) => {
        if (checkId !== phoneCheckId.current) return;
        const taken = err?.payload?.data?.exists || /already|taken/i.test(String(err?.payload?.message || err?.message || ""));
        setPhoneStatus(taken ? "taken" : "");
        setErrors((prev) => ({ ...prev, phone: taken ? "" : (err?.payload?.message || err?.message || "Enter exactly 10 digits (no +91 or country code)") }));
        setPhoneReady(false);
      })
      .finally(() => {
        if (checkId === phoneCheckId.current) setCheckingPhone(false);
      });
  }, [isEdit, editData?.docno]);

  useEffect(() => {
    if (!open || isCompany) return undefined;
    const timer = setTimeout(() => checkPhoneValue(form.phone), 0);
    return () => {
      clearTimeout(timer);
      phoneCheckId.current += 1;
    };
  }, [open, isCompany, form.phone, checkPhoneValue]);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const companyListType = isCompany && Number(editData?.type) === 1 ? 1 : 0;
  const fetchCompanies = useCallback(async (params = {}) => {
    const res = await contactMasterService.companyHelper({ search: params?.search || "", type: companyListType });
    const data = (Array.isArray(res?.data) ? res.data : []).map((row) => ({
      ...row,
      id: row.code,
      label: row.company,
      addressLine: companyAddress(row),
    }));
    return { data, total: data.length };
  }, [companyListType]);

  const fetchListed = useCallback((names, current, includeCurrent = true) => async (params = {}) => {
    const search = String(params?.search || "").trim().toLowerCase();
    const data = names
      .filter((name) => !search || name.toLowerCase().includes(search))
      .map((name) => ({ id: name, label: name }));
    if (includeCurrent && current && !data.some((row) => row.id.toLowerCase() === String(current).toLowerCase())) {
      data.unshift({ id: current, label: current });
    }
    return { data, total: data.length };
  }, []);

  const fetchDesignations = useMemo(() => fetchListed(designations, form.designation), [fetchListed, designations, form.designation]);
  const fetchDepartments = useMemo(() => fetchListed(departments, form.department, false), [fetchListed, departments, form.department]);

  const title = useMemo(() => {
    if (isEdit) return "Edit Contact";
    if (isCompany) return "Update Company";
    return "New Contact";
  }, [isEdit, isCompany]);

  const validate = () => {
    const next = {};
    if (!String(form.name || "").trim()) next.name = "Contact name is required";
    const phoneError = getPhoneFieldError(form.phone);
    if (phoneError) next.phone = phoneError;
    else if (phoneStatus === "taken") next.phone = "";
    else if (!phoneReady) next.phone = errors.phone || "Enter exactly 10 digits (no +91 or country code)";
    if (String(form.email || "").trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(form.email).trim())) next.email = "Enter a valid email";
    if (companySelected && !String(form.department || "").trim()) next.department = "Department is required";
    if (companySelected && !String(form.designation || "").trim()) next.designation = "Designation is required";
    const department = String(form.department || "").trim();
    if (department) {
      if (!departmentInList(departments, department) && companySelected) next.department = "Select a department from the list";
    }
    setErrors(next);
    if (phoneStatus === "taken") return false;
    return Object.keys(next).filter((key) => next[key]).length === 0;
  };

  const applyDuplicate = (payload) => {
    const message = payload?.message || "Could not save contact.";
    const field = payload?.data?.field || payload?.field || "";
    if (field) setErrors((prev) => ({ ...prev, [field]: message }));
    toast.error(message);
  };

  const save = async () => {
    if (isCompany) {
      setSaving(true);
      try {
        const res = await contactMasterService.updateCompany(editData.docno, form.code || "");
        if (res?.success === false) {
          applyDuplicate(res);
          return;
        }
        toast.success(form.code ? "Company updated." : "Company cleared.");
        onSuccess?.();
      } catch (err) {
        applyDuplicate(err?.payload || { message: err?.message });
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = {
        type: 0,
        name: form.name,
        phone: normalizePhone(form.phone),
        email: form.email,
        designation: form.designation,
        department: (!companySelected && form.department && !departmentInList(departments, form.department))
          ? ""
          : form.department,
        remark: form.remark,
        active: form.active !== false,
        code: isEdit ? undefined : (form.code || ""),
      };
      const res = isEdit
        ? await contactMasterService.update(editData.docno, payload)
        : await contactMasterService.create(payload);
      if (res?.success === false) {
        applyDuplicate(res);
        return;
      }
      toast.success(isEdit ? "Contact updated." : "Contact saved.");
      onSuccess?.();
    } catch (err) {
      applyDuplicate(err?.payload || { message: err?.message });
    } finally {
      setSaving(false);
    }
  };

  const inputCls = (key) => `${errors[key] || (key === "phone" && phoneStatus === "taken") ? ERR_INPUT : OK_INPUT}`;
  const lockField = lockOther;

  const listedSelect = (field, fetchService, placeholder, allowFreeText) => (
    <SearchableSelect
      value={form[field]}
      onChange={(value) => setField(field, value || "")}
      fetchService={fetchService}
      getByIdService={async (id) => {
        const name = String(id || "").trim();
        if (!name) return { success: false, data: null };
        return { success: true, data: { id: name, label: name } };
      }}
      dataKey="id"
      labelKey="label"
      placeholder={placeholder}
      disabled={lockField}
      allowFreeText={allowFreeText && !lockField}
      resolvedOption={form[field] ? { id: form[field], label: form[field] } : null}
    />
  );

  const findCompany = async (id) => {
    const res = await fetchCompanies({});
    const row = (res.data || []).find((r) => String(r.code) === String(id));
    return row ? { success: true, data: row } : { success: false, data: null };
  };

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={lockOther ? undefined : save}
      title={title}
      description="Contact Master"
      headerVariant="form"
      maxWidth="max-w-3xl"
      stackLevel={stackLevel}
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" className={IMS_DRAWER_BTN_CANCEL} onClick={onClose}>Cancel</button>
          <button type="button" className={IMS_DRAWER_BTN_PRIMARY} onClick={save} disabled={saving || lockOther || checkingPhone}>
            {saving || checkingPhone ? <Loader2 size={14} className="animate-spin" /> : null}
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-5 pb-2">
        {isCompany ? (
          <div className="space-y-5">
            <div className={`${FIELD_BOX} space-y-2`}>
              <FormLabel>Current company</FormLabel>
              <input className={OK_INPUT} value={editData?.company || "No company"} disabled />
            </div>
            <div className={`${FIELD_BOX} space-y-2`}>
              <FormLabel>Company</FormLabel>
              <CompanySelect
                value={form.code}
                onChange={(value, item) => setForm((prev) => applyCompany(prev, value, item))}
                fetchService={fetchCompanies}
                getByIdService={findCompany}
                placeholder="Search company or clear..."
              />
              <FieldError msg={errors.code} />
              {form.code ? (
                <button
                  type="button"
                  className="text-[12px] font-medium text-slate-600 hover:text-slate-900"
                  onClick={() => setForm((prev) => applyCompany(prev, "", null))}
                >
                  Clear company
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className={FIELD_ROW_3}>
              <div className={FIELD_BOX}>
                <FormLabel required>Phone</FormLabel>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  placeholder="10-digit mobile"
                  className={inputCls("phone")}
                  value={form.phone}
                  onChange={(e) => setField("phone", digitsOnlyPhone(e.target.value))}
                />
                {errors.phone ? <FieldError msg={errors.phone} /> : <PhoneStatus status={phoneStatus} />}
              </div>
              <div className={FIELD_BOX}>
                <FormLabel required>Name</FormLabel>
                <input className={inputCls("name")} value={form.name} disabled={lockField} onChange={(e) => setField("name", e.target.value)} />
                <FieldError msg={errors.name} />
              </div>
              <div className={FIELD_BOX}>
                <FormLabel>Email</FormLabel>
                <input className={inputCls("email")} value={form.email} disabled={lockField} onChange={(e) => setField("email", e.target.value)} />
                <FieldError msg={errors.email} />
              </div>
            </div>
            {isAdd ? (
              <div className={`${FIELD_BOX} space-y-2`}>
                <FormLabel>Company</FormLabel>
                <CompanySelect
                  value={form.code}
                  onChange={(value, item) => setForm((prev) => applyCompany(prev, value, item))}
                  fetchService={fetchCompanies}
                  getByIdService={findCompany}
                  placeholder="Search company..."
                  disabled={lockOther}
                />
              </div>
            ) : null}
            <div className={FIELD_ROW}>
              <div className={FIELD_BOX}>
                <FormLabel required={companySelected}>Department</FormLabel>
                {listedSelect("department", fetchDepartments, "Select department...", false)}
                <FieldError msg={errors.department} />
              </div>
              <div className={FIELD_BOX}>
                <FormLabel required={companySelected}>Designation</FormLabel>
                {listedSelect("designation", fetchDesignations, "Select or type designation...", true)}
                <FieldError msg={errors.designation} />
              </div>
            </div>
            <div>
              <FormTextarea
                label="Remark"
                rows={3}
                value={form.remark}
                onChange={(e) => setField("remark", e.target.value)}
                placeholder="Optional notes"
                disabled={lockField}
              />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <span className="text-[12px] font-semibold text-slate-800">Active</span>
              <ImsRoundToggle checked={form.active !== false} ariaLabel="Active" disabled={lockField} onChange={(v) => setField("active", v)} />
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
}
