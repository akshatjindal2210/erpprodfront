"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Upload } from "lucide-react";
import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { uploadAccept, uploadUrl } from "@/lib/documents";
import { api } from "@/platform/api/apiClient";
import { ENDPOINTS } from "@/apps/rmstore/lib/config/endpoints";

const PAD = "px-2 py-1.5";
const CELL = "box-border w-full h-8 px-2 text-[11px] rounded-md border border-slate-200 bg-white outline-none focus:border-indigo-400 disabled:bg-slate-50";
const TYPES = ["DROPDOWN", "MIN", "MAX", "RANGE"];
const SYMBOLS = { MIN: "≥", MAX: "≤" };

// Separate an existing comparison symbol from the expected value.
function splitExpected(value) {
  const text = String(value || "");
  const match = text.match(/^\s*(<=|>=|≤|≥|<|>)\s*/);
  return match ? { symbol: match[1], value: text.slice(match[0].length) } : { symbol: "", value: text };
}

// MIN → ≥ 20, MAX → ≤ 650, same as the Spec Master rows.
function expectedForType(type, value) {
  const { symbol, value: rest } = splitExpected(value);
  if (!SYMBOLS[type]) return rest;
  if (!rest.trim()) return "";
  const keep = (type === "MIN" && symbol === ">") || (type === "MAX" && symbol === "<");
  return `${keep ? symbol : SYMBOLS[type]} ${rest}`;
}

export const NEW_EXTRA_SPEC = { spec_name: "", inspection_method: "", spec_type: "", print_val: "", actual_value: "", result: "", document_note: null };
function DocCell({ spec, editable, onPick }) {
  const name = spec.document_file?.name || String(spec.document_note || "").split("/").pop();

  if (!editable) {
    if (!spec.document_note) return null;
    return (
      <FilePreviewLink href={uploadUrl(spec.document_note, "rm_qc_check")} fileName={name} className="block truncate text-[10px] font-bold text-indigo-700 hover:underline">
        {name}
      </FilePreviewLink>
    );
  }

  return (
    <label className={`${CELL} relative inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 focus-within:border-indigo-400 focus-within:ring-1 focus-within:ring-indigo-300`} title={name || "Optional"}>
      <Upload size={11} className="shrink-0 text-slate-500" />
      <span className="truncate text-slate-600">{name || "Upload"}</span>
      <input type="file" accept={uploadAccept("rm_qc_check")} className="sr-only" onChange={(e) => onPick(e.target.files?.[0] || null)} />
    </label>
  );
}

/** Extra QC spec rows in the QC table. Selecting a saved spec fills its details; user picks Pass / Fail. */
const specKey = (name) => String(name || "").trim().toUpperCase();

export default function QcExtraSpecRows({ extras, startNo, editable, showDoc, onChange, qcId, existingSpecs = [] }) {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(null); // { index, input, style } of the open suggestion list
  const update = (index, patch) => onChange(extras.map((spec, i) => (i === index ? { ...spec, ...patch } : spec)));
  const remove = (index) => {
    setOpen(null);
    onChange(extras.filter((_, i) => i !== index));
  };

  const loadSuggestions = editable && extras.length > 0 && Boolean(qcId);
  useEffect(() => {
    if (!loadSuggestions) return;
    let active = true;
    api(`${ENDPOINTS.QC_CHECK.EXTRA_SPECS}/suggestions`, { method: "POST", body: { qc_check_uid: qcId } })
      .then((res) => { if (active) setSuggestions(Array.isArray(res?.data) ? res.data : []); })
      .catch(() => { /* The user can still type a new spec manually. */ });
    return () => { active = false; };
  }, [loadSuggestions, qcId]);

  // Render above the table because the table clips overflowing content.
  const openInput = open?.input;
  useEffect(() => {
    if (!openInput) return;
    const place = () => {
      const rect = openInput.getBoundingClientRect();
      const width = Math.min(380, window.innerWidth - 16);
      const below = window.innerHeight - rect.bottom;
      const up = below < 220 && rect.top > below;
      setOpen((prev) => prev && {
        ...prev,
        style: {
          position: "fixed",
          left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
          width,
          zIndex: 10000,
          maxHeight: Math.max(100, Math.min(240, (up ? rect.top : below) - 12)),
          ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
        },
      });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [openInput]);

  const textInput = (spec, index, key, placeholder) => (
    <input className={CELL} disabled={!editable} value={spec[key] || ""} placeholder={placeholder} onChange={(e) => update(index, { [key]: e.target.value })} />
  );

  return extras.map((spec, i) => {
    const type = String(spec.spec_type || "").trim().toUpperCase();
    const search = String(spec.spec_name || "").trim().toUpperCase();
    // A spec can appear only once in the same QC check.
    const used = new Set([...existingSpecs, ...extras.filter((_, index) => index !== i)].map((s) => specKey(s.spec_name)));
    const duplicate = editable && search && used.has(search);
    const matches = editable && open?.index === i
      ? suggestions.filter((s) => s.spec_name.includes(search) || s.inspection_method.toUpperCase().includes(search))
      : [];
    const expected = splitExpected(spec.print_val);
    const symbol = (type === "MIN" && expected.symbol === ">") || (type === "MAX" && expected.symbol === "<") ? expected.symbol : SYMBOLS[type];
    return (
    <tr key={`extra-${i}`} className={`border-b border-slate-100 align-middle ${spec.result === "fail" ? "bg-rose-50/50" : ""}`}>
      <td className={`${PAD} font-bold text-indigo-600`}>{startNo + i}</td>
      <td className={PAD}>
        <input
          className={CELL}
          disabled={!editable}
          value={spec.spec_name || ""}
          placeholder="Spec name"
          autoComplete="off"
          onFocus={(e) => setOpen({ index: i, input: e.currentTarget })}
          onClick={(e) => { if (open?.index !== i) setOpen({ index: i, input: e.currentTarget }); }}
          onBlur={() => setOpen(null)}
          onChange={(e) => {
            const input = e.currentTarget;
            setOpen((prev) => (prev?.input === input ? prev : { index: i, input }));
            update(i, { spec_name: e.target.value });
          }}
        />
        {matches.length > 0 && open?.style && createPortal(
          <div role="listbox" className="overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg" style={open.style}>
            {matches.map((s) => (
              <button
                type="button"
                role="option"
                aria-selected={false}
                disabled={used.has(specKey(s.spec_name))}
                key={JSON.stringify(s)}
                className="block w-full px-3 py-2 text-left text-[11px] enabled:hover:bg-indigo-50 disabled:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed border-b border-slate-100 last:border-0"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (used.has(specKey(s.spec_name))) return;
                  update(i, {
                    spec_name: s.spec_name,
                    inspection_method: s.inspection_method,
                    spec_type: s.spec_type,
                    print_val: SYMBOLS[s.spec_type] ? expectedForType(s.spec_type, s.print_val) : s.print_val,
                  });
                  setOpen(null);
                }}
              >
                <span className="font-bold text-slate-800">{s.spec_name}</span>
                {used.has(specKey(s.spec_name)) && <span className="ml-2 text-[10px] text-slate-500">Already added</span>}
                <span className="block text-[10px] text-slate-500">
                  {[s.inspection_method, s.spec_type, s.print_val].filter(Boolean).join(" · ")}
                </span>
              </button>
            ))}
          </div>,
          // Keep the list inside the drawer, which makes elements outside it inert.
          open.input.closest("[data-app-drawer-root]") || document.body
        )}
        {duplicate && <div className="mt-1 text-[10px] text-rose-600">This spec already exists.</div>}
      </td>
      <td className={PAD}>{textInput(spec, i, "inspection_method", "Method")}</td>
      <td className={PAD}>
        <select
          aria-label="Spec type"
          className={`${CELL} !px-1`}
          disabled={!editable}
          value={type}
          onChange={(e) => {
            const next = e.target.value;
            update(i, { spec_type: next, print_val: expectedForType(next, spec.print_val) });
          }}
        >
          <option value="">Select</option>
          {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          {type && !TYPES.includes(type) && <option value={type}>{type}</option>}
        </select>
      </td>
      <td className={PAD}>
        {SYMBOLS[type] ? (
          <div className={`${CELL} flex items-center gap-1 !px-1 focus-within:border-indigo-400`}>
            <select
              aria-label="Expected comparison"
              title="Change comparison symbol"
              className="w-8 shrink-0 bg-transparent text-[11px] outline-none cursor-pointer"
              disabled={!editable}
              value={symbol}
              onChange={(e) => update(i, { print_val: `${e.target.value} ${expected.value}` })}
            >
              <option value={SYMBOLS[type]}>{SYMBOLS[type]}</option>
              <option value={type === "MIN" ? ">" : "<"}>{type === "MIN" ? ">" : "<"}</option>
            </select>
            <input
              className="min-w-0 w-full bg-transparent text-[11px] outline-none"
              disabled={!editable}
              value={expected.value}
              placeholder="Expected"
              onChange={(e) => {
                const parsed = splitExpected(e.target.value);
                const next = (type === "MIN" && parsed.symbol === ">") || (type === "MAX" && parsed.symbol === "<") ? parsed.symbol : symbol;
                update(i, { print_val: `${next} ${parsed.value}` });
              }}
            />
          </div>
        ) : textInput(spec, i, "print_val", type === "RANGE" ? "Min – Max" : "Expected")}
      </td>
      <td className={PAD}>{textInput(spec, i, "actual_value", "Actual")}</td>
      <td className={`${PAD} min-w-[84px]`}>
        <select
          className={`${CELL} ${spec.result === "fail" ? "border-rose-400 text-rose-700" : spec.result === "pass" ? "text-emerald-700" : ""}`}
          disabled={!editable}
          value={spec.result || ""}
          onChange={(e) => update(i, { result: e.target.value })}
        >
          <option value="">Select</option>
          <option value="pass">Pass</option>
          <option value="fail">Fail</option>
        </select>
      </td>
      {showDoc && (
        <td className={PAD}>
          <DocCell spec={spec} editable={editable} onPick={(file) => update(i, { document_file: file })} />
        </td>
      )}
      {editable && (
        <td className={`${PAD} w-8 text-center`}>
          <button type="button" onClick={() => remove(i)} className="text-slate-400 hover:text-rose-600" title="Remove row">
            <X size={14} />
          </button>
        </td>
      )}
    </tr>
    );
  });
}
