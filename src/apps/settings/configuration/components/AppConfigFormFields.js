"use client";

import { Check, Loader2, RefreshCw } from "lucide-react";
import { okInput, OK_TEXTAREA } from "@/ui/common/Constants";
import FormTextarea from "@/ui/common/forms/FormTextarea";

export const CONFIG_INPUT = `${okInput} text-[11px] h-[38px] rounded-lg border-slate-200`;
export const CONFIG_SELECT = CONFIG_INPUT;
export const CONFIG_TEXTAREA = `${OK_TEXTAREA} text-[11px] min-h-[72px]`;
export const CONFIG_LABEL = "text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1 block mb-1";

export function ConfigFormRow({ row, draft, setDraft, disabled }) {
  const value = draft[row.key] ?? "";
  const isBool = row.value_type === "boolean";
  const isSelect = row.value_type === "select" && Array.isArray(row.options) && row.options.length > 0;
  const isOn = String(value).toLowerCase() === "true" || value === "1";
  const label = row.key === "company_address" ? "Address" : row.label;
  const help = row.description ? String(row.description).trim() : "";

  if (isBool) {
    return (
      <div className="space-y-1 min-w-0">
        <label htmlFor={`cfg-${row.key}`} className={CONFIG_LABEL}>
          {label}
        </label>
        <select
          id={`cfg-${row.key}`}
          disabled={disabled}
          value={isOn ? "true" : "false"}
          onChange={(e) => setDraft((d) => ({ ...d, [row.key]: e.target.value }))}
          className={CONFIG_SELECT}
        >
          <option value="false">Disabled</option>
          <option value="true">Enabled</option>
        </select>
        {help ? <p className="text-[10px] text-slate-400 leading-snug ml-1">{help}</p> : null}
      </div>
    );
  }

  if (isSelect) {
    const allowed = row.options.map((o) => String(o.value));
    const selectValue = allowed.includes(String(value)) ? String(value) : String(row.options[0].value);
    return (
      <div className="space-y-1 min-w-0">
        <label htmlFor={`cfg-${row.key}`} className={CONFIG_LABEL}>
          {label}
        </label>
        <select
          id={`cfg-${row.key}`}
          disabled={disabled}
          value={selectValue}
          onChange={(e) => setDraft((d) => ({ ...d, [row.key]: e.target.value }))}
          className={CONFIG_SELECT}
        >
          {row.options.map((opt) => (
            <option key={String(opt.value)} value={String(opt.value)}>
              {opt.label ?? opt.value}
            </option>
          ))}
        </select>
        {help ? <p className="text-[10px] text-slate-400 leading-snug ml-1">{help}</p> : null}
      </div>
    );
  }

  if (row.value_type === "time") {
    const raw = String(value || "").trim();
    const m = raw.match(/^(\d{1,2}):(\d{2})/);
    const timeValue = m
      ? `${String(Number(m[1])).padStart(2, "0")}:${m[2]}`
      : "";
    return (
      <div className="space-y-1 min-w-0 max-w-xs">
        <label htmlFor={`cfg-${row.key}`} className={CONFIG_LABEL}>
          {label}
        </label>
        <input
          id={`cfg-${row.key}`}
          type="time"
          disabled={disabled}
          className={CONFIG_INPUT}
          value={timeValue}
          onChange={(e) => setDraft((d) => ({ ...d, [row.key]: e.target.value }))}
        />
        {help ? <p className="text-[10px] text-slate-400 leading-snug ml-1">{help}</p> : null}
      </div>
    );
  }

  return (
    <div className="space-y-1 min-w-0">
      {row.key === "company_address" ? (
        <FormTextarea
          id={`cfg-${row.key}`}
          label={label}
          labelClassName={CONFIG_LABEL}
          rows={2}
          disabled={disabled}
          value={value}
          onChange={(e) => setDraft((d) => ({ ...d, [row.key]: e.target.value }))}
          placeholder="Plot no., sector, city…"
          inputClassName="text-[11px] min-h-[72px]"
        />
      ) : (
        <>
          <label htmlFor={`cfg-${row.key}`} className={CONFIG_LABEL}>
            {label}
          </label>
          <input
            id={`cfg-${row.key}`}
            type={row.value_type === "number" ? "number" : row.value_type === "password" ? "password" : "text"}
            min={row.min}
            max={row.max}
            disabled={disabled}
            className={CONFIG_INPUT}
            value={value}
            onChange={(e) => setDraft((d) => ({ ...d, [row.key]: e.target.value }))}
            placeholder={
              row.value_type === "url" ? "https://example.com" : row.value_type === "number" ? String(row.min ?? 7) : ""
            }
          />
        </>
      )}
      {help ? <p className="text-[10px] text-slate-400 leading-snug ml-1">{help}</p> : null}
    </div>
  );
}

export function ConfigFieldRows({ layout, rowsByKey, draft, setDraft, disabled }) {
  return (
    <div className="space-y-4">
      {layout.map((rowKeys, idx) => (
        <div
          key={idx}
          className={
            rowKeys.length === 2
              ? "grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4"
              : "grid grid-cols-1 md:grid-cols-3 gap-x-5 gap-y-4"
          }
        >
          {rowKeys.map((key) => {
            const row = rowsByKey[key];
            if (!row) return null;
            return (
              <ConfigFormRow key={row.key} row={row} draft={draft} setDraft={setDraft} disabled={disabled} />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function AppConfigFormFooter({ saving, dirtyCount, onReset, submitLabel = "Save changes", onSync, syncing = false }) {
  return (
    <div className="shrink-0 px-4 py-3 border-t border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2">
      {onSync ? (
        <button
          type="button"
          disabled={saving || syncing}
          onClick={onSync}
          className="sm:mr-auto px-5 py-2.5 text-sm font-bold text-slate-700 border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center gap-2"
        >
          {syncing ? <Loader2 size={18} className="animate-spin" /> : <RefreshCw size={18} />}
          {syncing ? "Syncing…" : "Sync Website"}
        </button>
      ) : null}
      <button
        type="button"
        disabled={saving || syncing || dirtyCount === 0}
        onClick={onReset}
        className="px-5 py-2.5 text-sm font-bold text-slate-500 hover:text-slate-700 disabled:opacity-40"
      >
        Reset
      </button>
      <button
        type="submit"
        disabled={saving || syncing || dirtyCount === 0}
        className="min-w-[140px] px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-none transition-all flex items-center justify-center gap-2 shadow-none disabled:opacity-50"
      >
        {saving ? (
          <>
            <Loader2 size={18} className="animate-spin" /> Saving…
          </>
        ) : (
          <>
            <Check size={18} /> {submitLabel}
          </>
        )}
      </button>
    </div>
  );
}

export function AppConfigFormLoading() {
  return (
    <div className="flex items-center justify-center gap-2 py-20 text-slate-500">
      <Loader2 size={20} className="animate-spin text-indigo-600" />
      <span className="text-sm font-semibold">Loading…</span>
    </div>
  );
}
