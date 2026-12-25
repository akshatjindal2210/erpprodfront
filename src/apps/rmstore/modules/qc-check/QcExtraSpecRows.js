"use client";

import { X, Upload } from "lucide-react";
import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { uploadAccept, uploadUrl } from "@/lib/documents";

const PAD = "px-2 py-1.5";
const CELL = "box-border w-full h-8 px-2 text-[11px] rounded-md border border-slate-200 bg-white outline-none focus:border-indigo-400 disabled:bg-slate-50";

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

/** Extra QC spec rows in the QC table. User types everything and picks Pass / Fail. */
export default function QcExtraSpecRows({ extras, startNo, editable, showDoc, onChange }) {
  const update = (index, patch) => onChange(extras.map((spec, i) => (i === index ? { ...spec, ...patch } : spec)));
  const remove = (index) => onChange(extras.filter((_, i) => i !== index));

  const textInput = (spec, index, key, placeholder) => (
    <input className={CELL} disabled={!editable} value={spec[key] || ""} placeholder={placeholder} onChange={(e) => update(index, { [key]: e.target.value })} />
  );

  return extras.map((spec, i) => (
    <tr key={`extra-${i}`} className={`border-b border-slate-100 align-middle ${spec.result === "fail" ? "bg-rose-50/50" : ""}`}>
      <td className={`${PAD} font-bold text-indigo-600`}>{startNo + i}</td>
      <td className={PAD}>{textInput(spec, i, "spec_name", "Spec name")}</td>
      <td className={PAD}>{textInput(spec, i, "inspection_method", "Method")}</td>
      <td className={PAD}>{textInput(spec, i, "spec_type", "Type")}</td>
      <td className={PAD}>{textInput(spec, i, "print_val", "Expected")}</td>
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
  ));
}
