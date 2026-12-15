"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Plus, Edit3, Trash2, Users, Check, Loader2, AlertCircle } from "lucide-react";
import { toast } from "react-toastify";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { notificationTemplateService } from "@/apps/settings/lib/services/notificationTemplateService";
import { APP_TYPE_LABELS } from "@/config/moduleAppRegistry";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import { FormLabel, OK_INPUT, ERR_INPUT, OK_TEXTAREA, ERR_TEXTAREA } from "@/ui/common/Constants";
import { TRIGGER_EVENT_OPTIONS, TRIGGER_EVENT_LABELS, WHATSAPP_OPTIONS, SYSTEM_VARIABLES, DEFAULT_MODULE_NOTIFY_SUBJECT, DEFAULT_MODULE_NOTIFY_MESSAGE, AUDIENCE_DIM_OPTIONS, normalizeAudience, audienceHasAny, roleLabel, createEmptyAudience, CONDITION_OPERATOR_OPTIONS, CONDITION_LOGIC_OPTIONS, emptyCondition } from "./moduleTemplateConfig";

const ALL_ID = "*";
const FIELD_ORDER = ["module_id", "name", "trigger_events", "audience", "channels", "message"];
const FIELD_INPUT = "text-[11px] h-[38px] rounded-lg";
const SELECT_CLS = `${OK_INPUT} ${FIELD_INPUT} appearance-none`;
const ERR_TXT = "text-[9px] text-rose-500 font-bold ml-1 flex items-center gap-1";

const EMPTY_FORM = {
  module_id: "",
  name: "",
  subject: DEFAULT_MODULE_NOTIFY_SUBJECT,
  message: DEFAULT_MODULE_NOTIFY_MESSAGE,
  trigger_events: [],
  audience: createEmptyAudience(),
  conditions: [],
  condition_logic: "AND",
  pwa_enabled: true,
  email_enabled: false,
  send_via: "none",
  is_active: true,
};

function sortAz(rows) {
  return [...rows].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }));
}

function makeStaticServices(rows, allLabel, { preserveOrder = false } = {}) {
  const ordered = preserveOrder ? [...rows] : sortAz(rows);
  const list = allLabel ? [{ id: ALL_ID, name: allLabel }, ...ordered] : ordered;
  const byId = new Map(list.map((r) => [String(r.id), r]));

  return {
    fetchService: async ({ search = "", page = 1, limit = 50 } = {}) => {
      const q = String(search).trim().toLowerCase();
      let filtered;
      if (!q) filtered = list;
      else {
        const rest = ordered.filter((r) => {
          const name = String(r.name || "").toLowerCase();
          const id = String(r.id || "").toLowerCase();
          return name.includes(q) || id.includes(q);
        });
        const allHit = allLabel && String(allLabel).toLowerCase().includes(q);
        filtered = allHit ? [{ id: ALL_ID, name: allLabel }, ...rest] : rest;
      }
      const start = (Math.max(1, Number(page) || 1) - 1) * (Number(limit) || 50);
      return { data: filtered.slice(start, start + (Number(limit) || 50)), total: filtered.length };
    },
    getByIdService: async (id) => byId.get(String(id)) ?? null,
  };
}

/** Same SearchableSelect UX as IMS / audience pickers (search + portal list). */
function StaticSearchSelect({value, onChange, rows, placeholder, disabled, allowFreeText = false, preserveOrder = false, className = ""}) {
  const { fetchService, getByIdService } = useMemo(
    () => makeStaticServices(rows, null, { preserveOrder }),
    [rows, preserveOrder]
  );

  return (
    <SearchableSelect
      value={value || null}
      onChange={(id) => onChange(id ?? "")}
      fetchService={fetchService}
      getByIdService={getByIdService}
      dataKey="id"
      labelKey="name"
      placeholder={placeholder}
      disabled={disabled}
      allowFreeText={allowFreeText}
      preserveApiOrder={preserveOrder}
      heightClass="h-[38px]"
      className={className}
      emptyMessage="No matching options"
    />
  );
}

function selectValue(dim) {
  if (dim?.all) return [ALL_ID];
  return Array.isArray(dim?.ids) ? dim.ids.map(String) : [];
}

function fromSelectIds(ids) {
  const list = (Array.isArray(ids) ? ids : []).map(String).filter(Boolean);
  const specifics = list.filter((id) => id !== ALL_ID);
  if (list.includes(ALL_ID) && !specifics.length) return { all: true, ids: [] };
  return { all: false, ids: specifics };
}

/** Value: DISTINCT options from API when field is set; user can still type a custom value. */
function ConditionValueSelect({ moduleId, field, value, onChange, disabled }) {
  const [rows, setRows] = useState([]);
  const fieldTrim = String(field || "").trim();

  useEffect(() => {
    if (!moduleId || !fieldTrim) return undefined;
    let cancelled = false;
    notificationTemplateService
      .getFieldValues(moduleId, fieldTrim)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setRows(list.map((v) => ({ id: String(v), name: String(v) })));
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [moduleId, fieldTrim]);

  const display = Array.isArray(value) ? value.join(", ") : value ?? "";

  return (
    <StaticSearchSelect
      value={display}
      onChange={(v) => onChange(v ?? "")}
      rows={rows}
      placeholder="Select or type value…"
      disabled={disabled || !fieldTrim}
      allowFreeText
    />
  );
}

/** allowCustom: typing a name not in the list offers "Use field: <name>" (any record field, nested too). */
function AudienceDropdown({ label, rows, allLabel, dim, onChange, disabled, allowCustom = false }) {
  const { fetchService, getByIdService } = useMemo(() => {
    const base = makeStaticServices(rows, allLabel);
    if (!allowCustom) return base;
    return {
      fetchService: async (params = {}) => {
        const res = await base.fetchService(params);
        const q = String(params.search || "").trim();
        const isNew = /^[a-z_][a-z0-9_]*$/i.test(q) && !rows.some((r) => r.id === q);
        return isNew ? { ...res, data: [{ id: q, name: `Use field: ${q}` }, ...res.data] } : res;
      },
      getByIdService: async (id) => (await base.getByIdService(id)) ?? (id ? { id: String(id), name: String(id) } : null),
    };
  }, [rows, allLabel, allowCustom]);

  return (
    <SearchableSelect
      label={label}
      multiple
      compactMulti
      preserveApiOrder
      value={selectValue(dim)}
      onChange={(ids) => onChange(fromSelectIds(ids))}
      fetchService={fetchService}
      getByIdService={getByIdService}
      dataKey="id"
      labelKey="name"
      placeholder={`Search ${label.toLowerCase()}…`}
      disabled={disabled}
    />
  );
}

/** Training cell: lockModule / lockEvents / presetEvents / viewOnly */
export default function NotificationTemplateModal({ slot, options, onClose, onSuccess, stackLevel = 0 }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const formRef = useRef(null);
  const messageRef = useRef(null);
  const ex = slot?.existingData;
  const viewOnly = slot?.viewOnly === true;
  const disabled = saving || viewOnly;
  const fromGrid = !!(slot?.lockModule && slot?.lockEvents);
  const eventLabel = TRIGGER_EVENT_LABELS[form.trigger_events?.[0]] || form.trigger_events?.[0] || "";
  const headerDesc = [slot.modLabel || ex?.module_label, eventLabel].filter(Boolean).join(" · ");

  useEffect(() => {
    if (ex) {
      setForm({
        module_id: ex.module_id ?? "",
        name: ex.name ?? "",
        subject: ex.subject ?? "",
        message: ex.message ?? "",
        trigger_events: Array.isArray(ex.trigger_events) ? ex.trigger_events.slice(0, 1) : [],
        audience: normalizeAudience(ex.audience),
        conditions: Array.isArray(ex.conditions) ? ex.conditions : [],
        condition_logic: ex.condition_logic === "OR" ? "OR" : "AND",
        pwa_enabled: ex.pwa_enabled !== false,
        email_enabled: !!ex.email_enabled,
        send_via: ex.send_via ?? "none",
        is_active: ex.is_active !== false,
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        audience: createEmptyAudience(),
        conditions: [],
        module_id: slot?.moduleId ?? "",
        trigger_events: slot?.presetEvents ?? [],
      });
    }
    setErrors({});
  }, [slot]);

  const set = useCallback((patch) => setForm((prev) => ({ ...prev, ...patch })), []);

  const setAudienceDim = (key, dim) =>
    setForm((prev) => ({ ...prev, audience: { ...prev.audience, [key]: dim } }));

  const moduleRows = useMemo(
    () =>
      (options?.modules ?? []).map((m) => ({
        id: m.id,
        name: `${m.label || m.name} · ${APP_TYPE_LABELS[m.app_type] ?? String(m.app_type || "").toUpperCase()}${m.is_active ? "" : " (inactive)"}`,
      })),
    [options]
  );
  const moduleServices = useMemo(() => makeStaticServices(moduleRows), [moduleRows]);

  const selectedModuleName = useMemo(() => {
    const row = (options?.modules ?? []).find((m) => String(m.id) === String(form.module_id));
    return row?.name ?? null;
  }, [form.module_id, options]);

  const recordVariables = useMemo(() => {
    if (!selectedModuleName) return [];
    return options?.record_variables_by_module?.[selectedModuleName] ?? [];
  }, [selectedModuleName, options]);

  /** Record fields that can hold a user for this module (backend list, e.g. assigned_user_id, requested_by). */
  const recordUserFieldRows = useMemo(
    () => (options?.record_user_fields_by_module?.[selectedModuleName] ?? []).map((k) => ({ id: k, name: k })),
    [options, selectedModuleName]
  );
  const supportsRecordUsers = recordUserFieldRows.length > 0;
  /** Module adds its own per-user variables (e.g. audit → {{my_locations}}). */
  const hasRecordUserVars = (options?.record_user_var_modules ?? []).includes(selectedModuleName);
  /** Audience that is actually saved: record users only where the module supports them. */
  const savedAudience = useMemo(() => {
    const a = normalizeAudience(form.audience);
    return { ...a, record_users: { all: false, ids: supportsRecordUsers ? a.record_users.ids : [] } };
  }, [form.audience, supportsRecordUsers]);

  const conditionFieldRows = useMemo(() => {
    const seen = new Set();
    const rows = [];
    const add = (id, name) => {
      const key = String(id || "").trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      rows.push({ id: key, name: name || key });
    };
    for (const h of recordVariables) {
      const key = h?.key || h;
      const label = h?.label ? String(h.label).trim() : "";
      add(key, label && label !== key ? `${key} · ${label}` : key);
    }
    for (const key of ["status", "department", "department_id"]) add(key, key);
    return rows;
  }, [recordVariables]);

  const conditionOperatorRows = useMemo(
    () => CONDITION_OPERATOR_OPTIONS.map((o) => ({ id: o.value, name: o.label })),
    []
  );

  const conditionLogicRows = useMemo(
    () => CONDITION_LOGIC_OPTIONS.map((o) => ({ id: o.value, name: o.label })),
    []
  );

  const dimRows = useMemo(() => {
    const o = options ?? {};
    return {
      departments: (o.departments ?? []).map((d) => ({ id: String(d.id), name: d.name })),
      designations: (o.designations ?? []).map((d) => ({ id: String(d.id), name: d.name })),
      attributes: (o.attributes ?? []).map((a) => ({ id: String(a.id), name: a.name })),
      roles: (o.roles ?? []).map((r) => ({ id: r, name: roleLabel(r) })),
      users: (o.users ?? []).map((u) => ({
        id: String(u.id),
        name: [u.name, u.usercode ? `#${u.usercode}` : null].filter(Boolean).join(" "),
      })),
    };
  }, [options]);

  const audienceKey = useMemo(() => JSON.stringify(form.audience), [form.audience]);

  useEffect(() => {
    if (!audienceHasAny(form.audience)) {
      setPreview(null);
      return undefined;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      notificationTemplateService
        .previewRecipients(form.audience)
        .then((res) => !cancelled && setPreview(res?.data ?? null))
        .catch(() => !cancelled && setPreview(null));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [audienceKey]);

  const toggleEvent = (value) => {
    if (slot.lockEvents || viewOnly) return;
    set({ trigger_events: form.trigger_events.includes(value) ? [] : [value] });
  };

  const insertVariable = (key) => {
    if (viewOnly) return;
    const token = `{{${key}}}`;
    const el = messageRef.current;
    const text = form.message || "";
    if (!el) {
      set({ message: text + token });
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    set({ message: text.slice(0, start) + token + text.slice(end) });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const handleSave = async () => {
    if (viewOnly) return;
    const e = {};
    if (!form.module_id) e.module_id = "Select a module";
    if (!String(form.name).trim()) e.name = "Template name is required";
    if (!form.trigger_events.length) e.trigger_events = "Select a trigger event";
    if (!audienceHasAny(savedAudience)) e.audience = "Select at least one recipient";
    if (!form.pwa_enabled && !form.email_enabled && form.send_via === "none") e.channels = "Enable PWA, Email, or WhatsApp";
    if (!String(form.message).trim()) e.message = "Message is required";

    if (Object.keys(e).length) {
      setErrors(e);
      toast.warning("Please fill required fields");
      focusFirstError(e, FIELD_ORDER, (key) => formRef.current?.querySelector(`[data-field="${key}"]`));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        module_id: Number(form.module_id),
        name: form.name.trim(),
        subject: form.subject.trim(),
        message: form.message.trim(),
        audience: savedAudience,
        conditions: (form.conditions || []).filter((c) => String(c.field || "").trim()),
        condition_logic: form.condition_logic === "OR" ? "OR" : "AND",
      };
      if (slot.isEdit) {
        await notificationTemplateService.update(slot.id, payload);
        toast.success("Template updated successfully");
      } else {
        await notificationTemplateService.create(payload);
        toast.success("Template saved successfully");
      }
      onSuccess();
    } catch (err) {
      toast.error(err?.message || "Operation failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (viewOnly) return;
    if (!confirm("Delete this template?")) return;
    setSaving(true);
    try {
      await notificationTemplateService.delete(slot.id);
      toast.success("Template deleted successfully");
      onSuccess();
    } catch (err) {
      toast.error(err?.message || "Failed to delete template");
    } finally {
      setSaving(false);
    }
  };

  const drawerFooter = (
    <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 w-full">
      {slot.isEdit && slot.canDelete !== false && !viewOnly ? (
        <button
          type="button"
          onClick={handleDelete}
          disabled={saving}
          className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors disabled:opacity-50"
        >
          <Trash2 size={16} /> Delete
        </button>
      ) : (
        <span className="hidden sm:block" />
      )}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 sm:ml-auto">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2.5 text-sm font-bold text-slate-500 hover:text-slate-700 rounded-xl"
        >
          {viewOnly ? "Close" : "Cancel"}
        </button>
        {!viewOnly && (
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full sm:w-auto sm:min-w-[140px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 size={18} className="animate-spin" /> Saving...
              </>
            ) : (
              <>
                <Check size={18} /> Save
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <Drawer
      isOpen={!!slot}
      onClose={onClose}
      onSubmit={viewOnly ? undefined : handleSave}
      title={viewOnly ? "View Notification" : slot.isEdit ? "Edit Notification" : "New Notification"}
      description={headerDesc || "Module notification template"}
      footer={drawerFooter}
      maxWidth="max-w-2xl"
      stackLevel={stackLevel}
    >
      <div ref={formRef} className="space-y-4 pb-4">
        {!fromGrid && (
          <div data-field="module_id">
            <SearchableSelect
              label="Module"
              required
              value={form.module_id || null}
              onChange={(id) => set({ module_id: id ?? "" })}
              fetchService={moduleServices.fetchService}
              getByIdService={moduleServices.getByIdService}
              dataKey="id"
              labelKey="name"
              placeholder="Search module…"
              disabled={disabled || !!slot.lockModule}
              error={errors.module_id || ""}
            />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-field="name">
          <div className="md:col-span-2 space-y-1">
            <FormLabel required>Template Name</FormLabel>
            <input
              className={`${errors.name ? ERR_INPUT : OK_INPUT} ${FIELD_INPUT}`}
              placeholder="e.g. User edited — notify heads"
              value={form.name}
              maxLength={150}
              disabled={disabled}
              onChange={(e) => set({ name: e.target.value })}
            />
            {errors.name && (
              <p className={ERR_TXT}>
                <AlertCircle size={10} /> {errors.name}
              </p>
            )}
          </div>
          <div className="space-y-1">
            <FormLabel>Status</FormLabel>
            <select
              className={SELECT_CLS}
              value={form.is_active ? "true" : "false"}
              disabled={disabled}
              onChange={(e) => set({ is_active: e.target.value === "true" })}
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>
        </div>

        {!fromGrid && (
          <div className="space-y-1" data-field="trigger_events">
            <FormLabel required>Trigger On</FormLabel>
            <div className="flex flex-wrap gap-2">
              {TRIGGER_EVENT_OPTIONS.map((o) => {
                const on = form.trigger_events.includes(o.value);
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => toggleEvent(o.value)}
                    disabled={disabled || !!slot.lockEvents}
                    className={`px-3 h-[38px] rounded-lg border text-[11px] font-bold uppercase tracking-wider transition-all disabled:opacity-50 ${
                      on
                        ? "bg-indigo-600 border-indigo-600 text-white"
                        : "bg-white border-slate-200 text-slate-600 hover:border-indigo-300"
                    }`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
            {errors.trigger_events && (
              <p className={ERR_TXT}>
                <AlertCircle size={10} /> {errors.trigger_events}
              </p>
            )}
          </div>
        )}

        <div className="h-px bg-slate-100" />

        <div className="space-y-3" data-field="audience">
          <div className="flex items-center justify-between gap-2">
            <FormLabel required>Send To</FormLabel>
            {preview ? (
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Users size={12} /> {preview.count} user{preview.count === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {AUDIENCE_DIM_OPTIONS.map((d) => (
              <AudienceDropdown
                key={d.key}
                label={d.label}
                rows={dimRows[d.key]}
                allLabel={d.allLabel}
                dim={form.audience[d.key]}
                onChange={(dim) => setAudienceDim(d.key, dim)}
                disabled={disabled}
              />
            ))}
            {supportsRecordUsers && (
              <AudienceDropdown
                label="Record User"
                rows={recordUserFieldRows}
                allLabel={null}
                allowCustom
                dim={form.audience.record_users}
                onChange={(dim) => setAudienceDim("record_users", dim)}
                disabled={disabled}
              />
            )}
          </div>
          {errors.audience && (
            <p className={ERR_TXT}>
              <AlertCircle size={10} /> {errors.audience}
            </p>
          )}
        </div>

        <div className="h-px bg-slate-100" />

        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(260px,300px)] md:items-end md:gap-4">
            <div className="min-w-0">
              <FormLabel>Conditions (optional)</FormLabel>
              <p className="text-[10px] text-slate-400 mt-0.5 leading-snug ml-1">
                Empty = always send. Use for multiple templates on the same trigger.
              </p>
            </div>
            <div className="min-w-0 w-full">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400 mb-1 md:sr-only">
                Match logic
              </p>
              <StaticSearchSelect
                value={form.condition_logic}
                onChange={(v) => set({ condition_logic: v || "AND" })}
                rows={conditionLogicRows}
                placeholder="Match logic…"
                disabled={disabled}
                preserveOrder
              />
            </div>
          </div>

          {(form.conditions || []).map((c, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 grid grid-cols-1 gap-2 min-[480px]:grid-cols-3"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Field</p>
                <StaticSearchSelect
                  value={c.field}
                  onChange={(field) => {
                    const next = [...form.conditions];
                    next[idx] = { ...next[idx], field, value: "" };
                    set({ conditions: next });
                  }}
                  rows={conditionFieldRows}
                  placeholder="Search field…"
                  disabled={disabled}
                  allowFreeText
                />
              </div>

              <div className="min-w-0 space-y-1">
                <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Operator</p>
                <StaticSearchSelect
                  value={c.operator}
                  onChange={(operator) => {
                    const next = [...form.conditions];
                    next[idx] = { ...next[idx], operator: operator || "equals" };
                    set({ conditions: next });
                  }}
                  rows={conditionOperatorRows}
                  placeholder="Operator…"
                  disabled={disabled}
                  preserveOrder
                />
              </div>

              <div className="min-w-0 space-y-1">
                <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Value</p>
                <div className="flex gap-2 items-center">
                  <div className="min-w-0 flex-1">
                    <ConditionValueSelect
                      key={`${form.module_id}-${c.field}-${idx}`}
                      moduleId={form.module_id}
                      field={c.field}
                      value={c.value}
                      disabled={disabled}
                      onChange={(val) => {
                        const next = [...form.conditions];
                        next[idx] = { ...next[idx], value: val };
                        set({ conditions: next });
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label="Remove condition"
                    className="shrink-0 h-[38px] w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                    onClick={() => set({ conditions: form.conditions.filter((_, i) => i !== idx) })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}

          <button
            type="button"
            disabled={disabled}
            onClick={() => set({ conditions: [...(form.conditions || []), emptyCondition()] })}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
          >
            <Plus size={12} /> Add condition
          </button>
        </div>

        <div className="h-px bg-slate-100" />

        <div className="space-y-1" data-field="channels">
          <FormLabel required>Channels</FormLabel>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <FormLabel>PWA (bell + tray)</FormLabel>
              <select
                className={SELECT_CLS}
                value={form.pwa_enabled ? "true" : "false"}
                disabled={disabled}
                onChange={(e) => set({ pwa_enabled: e.target.value === "true" })}
              >
                <option value="true">On</option>
                <option value="false">Off</option>
              </select>
            </div>
            <div className="space-y-1">
              <FormLabel>Email</FormLabel>
              <select
                className={SELECT_CLS}
                value={form.email_enabled ? "true" : "false"}
                disabled={disabled}
                onChange={(e) => set({ email_enabled: e.target.value === "true" })}
              >
                <option value="false">Off</option>
                <option value="true">On</option>
              </select>
            </div>
            <div className="space-y-1">
              <FormLabel>WhatsApp</FormLabel>
              <select
                className={SELECT_CLS}
                value={form.send_via}
                disabled={disabled}
                onChange={(e) => set({ send_via: e.target.value })}
              >
                {WHATSAPP_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {errors.channels && (
            <p className={ERR_TXT}>
              <AlertCircle size={10} /> {errors.channels}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <FormLabel>Subject</FormLabel>
          <input
            className={`${OK_INPUT} ${FIELD_INPUT}`}
            placeholder="Notification subject"
            value={form.subject}
            disabled={disabled}
            onChange={(e) => set({ subject: e.target.value })}
          />
        </div>

        <div className="space-y-1" data-field="message">
          <FormLabel required>Message</FormLabel>
          <textarea
            ref={messageRef}
            rows={5}
            className={`${errors.message ? ERR_TEXTAREA : OK_TEXTAREA} font-mono resize-y min-h-[110px]`}
            placeholder="Hi {{user_name}}, …"
            value={form.message}
            disabled={disabled}
            onChange={(e) => set({ message: e.target.value })}
          />
          {errors.message && (
            <p className={ERR_TXT}>
              <AlertCircle size={10} /> {errors.message}
            </p>
          )}
          {!viewOnly && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[9px] text-slate-500 font-medium">System variables</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ...SYSTEM_VARIABLES,
                  ...(hasRecordUserVars
                    ? [
                        { key: "my_locations", label: "Assigned user: their own locations" },
                        { key: "my_location_count", label: "Assigned user: number of their locations" },
                      ]
                    : []),
                ].map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => insertVariable(v.key)}
                    className="px-2 py-1 text-[10px] font-mono text-slate-600 bg-white border border-slate-200 rounded-lg hover:border-indigo-300 hover:text-indigo-700 transition-colors"
                    title={v.label}
                  >
                    {`{{${v.key}}}`}
                  </button>
                ))}
              </div>
              {recordVariables.length > 0 && (
                <>
                  <p className="text-[9px] text-slate-500 font-medium pt-0.5">
                    Record fields (from database table columns; list updates when the schema changes)
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {recordVariables.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() => insertVariable(v.key)}
                        className="px-2 py-1 text-[10px] font-mono text-emerald-800 bg-emerald-50/80 border border-emerald-200 rounded-lg hover:border-emerald-400 transition-colors"
                        title={v.label}
                      >
                        {`{{${v.key}}}`}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
}
