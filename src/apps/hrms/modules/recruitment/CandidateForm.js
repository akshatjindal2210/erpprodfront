"use client";

import { useRef } from "react";
import { Paperclip, Upload } from "lucide-react";
import { ERR_INPUT, FORM_ERROR_CLASS, FORM_LABEL_CLASS, OK_INPUT } from "@/ui/common/Constants";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { FILE_ACCEPT, GENDER } from "@/apps/hrms/lib/recruitmentUtils";

export function FilePickBox({ accept, multiple = false, onPick, title, hint, selected, error }) {
  const ref = useRef(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        className={`w-full flex items-center gap-3 px-4 py-3 border border-dashed text-left transition-colors ${
          error ? "border-rose-300 bg-rose-50" : selected ? "border-emerald-300 bg-emerald-50" : "border-slate-300 bg-slate-50 hover:border-indigo-300 hover:bg-indigo-50"
        }`}
      >
        <span className={`w-9 h-9 shrink-0 flex items-center justify-center border bg-white ${selected ? "border-emerald-200 text-emerald-600" : "border-slate-200 text-indigo-600"}`}>
          {selected ? <Paperclip size={16} /> : <Upload size={16} />}
        </span>
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-slate-700 truncate">{selected || title || (multiple ? "Click to attach files" : "Click to choose a file")}</span>
          <span className="block text-[10px] text-slate-400">{selected ? "Click to change" : hint}</span>
        </span>
      </button>
      <input
        ref={ref}
        type="file"
        multiple={multiple}
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = "";
          if (files.length) onPick(files);
        }}
      />
    </>
  );
}

export function Field({ label, required, error, className = "", children }) {
  return (
    <div className={`min-w-0 space-y-1 ${className}`}>
      <label className={FORM_LABEL_CLASS}>
        {label}
        {required ? <span className="text-rose-500"> *</span> : null}
      </label>
      {children}
      {error ? <p className={FORM_ERROR_CLASS}>{error}</p> : null}
    </div>
  );
}

export function Input({ error, ...props }) {
  return <input className={`${error ? ERR_INPUT : OK_INPUT} text-sm`} {...props} />;
}

/** `options` = [[value, label]]. */
export function Select({ error, options, placeholder, ...props }) {
  return (
    <select className={`${error ? ERR_INPUT : OK_INPUT} text-sm`} {...props}>
      {placeholder ? <option value="">{placeholder}</option> : null}
      {options.map(([value, text]) => (
        <option key={value} value={value}>{text}</option>
      ))}
    </select>
  );
}

export function Section({ title, children }) {
  return (
    <div className="space-y-3">
      <h4 className="text-[10px] font-black text-slate-600 uppercase tracking-widest">{title}</h4>
      {children}
    </div>
  );
}

export const EMPTY_CANDIDATE = {
  name: "", mobile: "", email: "", dob: "", gender: "", address: "", city: "",
  qualification: "", exp: "", company: "", cursal: "", expsal: "",
  notice: "", skills: "", letter: "",
};

/** Resume: PDF / DOC / DOCX; the server checks file bytes and size. */
export const RESUME_ACCEPT = ".pdf,.doc,.docx";

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

function ageOn(dob) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const [y, m, d] = dob.split("-").map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

/** Name / mobile / email are always required. */
const FIELD_LABELS = {
  name: "Full name", mobile: "Mobile", email: "Email", dob: "Date of birth", gender: "Gender", address: "Address", city: "City",
  qualification: "Qualification", exp: "Total experience", company: "Current company", notice: "Notice period",
  cursal: "Current salary", expsal: "Expected salary", skills: "Skills", letter: "Cover letter",
};
const LOCKED = ["name", "mobile", "email"];
/** Defaults when a job has no setting yet (same as backend CANDIDATE_FIELDS). */
const DEFAULT_MODE = { dob: "required", gender: "required", qualification: "required", exp: "required", resume: "required" };

/** required | optional | hidden; `fields` from the backend has every key. */
export function modeOf(fields, key) {
  if (LOCKED.includes(key)) return "required";
  return fields?.[key] || DEFAULT_MODE[key] || "optional";
}

/** Digits only (for mobile / notice / monthly salary). */
function digitsOnly(v) {
  return String(v ?? "").replace(/\D/g, "");
}

/** `limits` come from the backend config; the server checks the same rules again. */
export function candidateErrors(c, limits, fields) {
  const L = limits || {};
  const e = {};
  const text = (k) => (modeOf(fields, k) === "hidden" ? "" : String(c[k] ?? "").trim());
  const int = (k) => (text(k) === "" ? null : Number(text(k)));
  const monthLo = L.minMonthSalary ?? Math.ceil((L.minSalary || 50000) / 12);
  const monthHi = L.maxMonthSalary ?? Math.floor((L.maxSalary || 10000000) / 12);
  for (const [k, label] of Object.entries(FIELD_LABELS)) {
    if (modeOf(fields, k) === "required" && !text(k)) e[k] = `${label} is required.`;
  }
  if (text("name") && !/^[\p{L}][\p{L} .'-]*[\p{L}.]$/u.test(text("name"))) e.name = "Letters, spaces and dots only.";
  const mobile = digitsOnly(text("mobile")).replace(/^91(?=\d{10}$)/, "").replace(/^0(?=\d{10}$)/, "");
  if (text("mobile")) {
    if (/\D/.test(String(c.mobile ?? ""))) e.mobile = "Mobile number can contain digits only.";
    else if (!/^[6-9]\d{9}$/.test(mobile)) e.mobile = "Enter a valid 10 digit mobile number (starts with 6–9).";
  }
  if (text("email") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text("email"))) e.email = "Enter a valid email.";
  const age = ageOn(text("dob"));
  if (text("dob") && (age == null || age < L.minAge || age > L.maxAge)) e.dob = `Age must be ${L.minAge}–${L.maxAge} years.`;
  const exp = int("exp"); // months
  if (exp != null && (!Number.isInteger(exp) || exp < 0 || exp > L.maxExp * 12)) e.exp = `0 to ${L.maxExp} years.`;
  else if (exp != null && age != null && !e.dob && exp > Math.max(age - L.workStartAge, 0) * 12) e.exp = `Max ${Math.max(age - L.workStartAge, 0)} years at age ${age}.`;
  for (const k of ["cursal", "expsal"]) {
    const raw = text(k);
    if (!raw) continue;
    if (/\D/.test(raw)) e[k] = "Enter numbers only (monthly CTC in ₹).";
    else {
      const v = Number(raw);
      if (!Number.isInteger(v) || v < monthLo || v > monthHi) e[k] = `${rupees(monthLo)} to ${rupees(monthHi)} per month.`;
    }
  }
  const noticeRaw = text("notice");
  if (noticeRaw) {
    if (/\D/.test(noticeRaw)) e.notice = "Notice period must be a whole number of days.";
    else {
      const notice = Number(noticeRaw);
      if (!Number.isInteger(notice) || notice < 0 || notice > L.maxNotice) e.notice = `0 to ${L.maxNotice} days.`;
    }
  }
  return e;
}

/** Total months as a string ("" = not filled), so no fractions like 1.333. */
function ExperienceInput({ months, maxYears = 45, error, onChange }) {
  const total = months === "" || months == null ? null : Number(months);
  const years = total == null ? "" : String(Math.floor(total / 12));
  const rest = total == null ? "" : String(total % 12);
  const update = (y, m) => onChange(y === "" && m === "" ? "" : String(Number(y || 0) * 12 + Number(m || 0)));
  return (
    <div className="flex items-center gap-2">
      <Select
        placeholder="Years"
        value={years}
        onChange={(e) => update(e.target.value, rest)}
        options={Array.from({ length: maxYears + 1 }, (_, y) => [String(y), y === 0 ? "0 years" : `${y} year${y === 1 ? "" : "s"}`])}
        error={error}
      />
      <Select
        placeholder="Months"
        value={rest}
        onChange={(e) => update(years, e.target.value)}
        options={Array.from({ length: 12 }, (_, m) => [String(m), `${m} month${m === 1 ? "" : "s"}`])}
        error={error}
      />
    </div>
  );
}

export function CandidateFields({ value, onChange, errors = {}, limits, fields }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
  /** Keep only digits while typing (mobile, notice days, monthly salary). */
  const setDigits = (key, maxLen) => (e) => {
    onChange({ ...value, [key]: digitsOnly(e.target.value).slice(0, maxLen) });
  };
  const L = limits || {};
  const monthLo = L.minMonthSalary ?? Math.ceil((L.minSalary || 50000) / 12);
  const monthHi = L.maxMonthSalary ?? Math.floor((L.maxSalary || 10000000) / 12);
  const mode = (k) => modeOf(fields, k);
  const show = (k) => mode(k) !== "hidden";
  const req = (k) => mode(k) === "required";
  const field = (k, label, control, className = "") =>
    show(k) ? (
      <Field label={label} required={req(k)} error={errors[k]} className={className}>
        {control}
      </Field>
    ) : null;

  const personal = ["dob", "gender", "address", "city"].some(show);
  const work = ["qualification", "exp", "company", "notice", "skills"].some(show);
  const salary = ["cursal", "expsal"].some(show);

  return (
    <div className="space-y-5">
      <Section title="Personal details">
        <Field label="Full name" required error={errors.name}>
          <Input maxLength={150} value={value.name} onChange={set("name")} error={errors.name} />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Mobile" required error={errors.mobile}>
            <Input
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              pattern="[0-9]*"
              maxLength={10}
              placeholder="10 digit mobile"
              value={value.mobile}
              onChange={setDigits("mobile", 10)}
              error={errors.mobile}
            />
          </Field>
          <Field label="Email" required error={errors.email}>
            <Input type="email" maxLength={150} value={value.email} onChange={set("email")} error={errors.email} />
          </Field>
          {field("dob", "Date of birth", <Input type="date" value={value.dob} onChange={set("dob")} error={errors.dob} />)}
          {field("gender", "Gender", <Select placeholder="Select" value={value.gender} onChange={set("gender")} options={Object.entries(GENDER)} error={errors.gender} />)}
          {field("address", "Address", <Input maxLength={500} value={value.address} onChange={set("address")} error={errors.address} />)}
          {field("city", "City", <Input maxLength={100} value={value.city} onChange={set("city")} error={errors.city} />)}
        </div>
      </Section>

      {work || !personal ? (
        <Section title="Education & experience">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {field("qualification", "Highest qualification", <Input maxLength={150} placeholder="e.g. ITI Fitter, B.Tech Mechanical" value={value.qualification} onChange={set("qualification")} error={errors.qualification} />)}
            {field("exp", "Total experience", <ExperienceInput months={value.exp} maxYears={L.maxExp} error={errors.exp} onChange={(m) => onChange({ ...value, exp: m })} />)}
            {field("company", "Current / last company", <Input maxLength={150} value={value.company} onChange={set("company")} error={errors.company} />)}
            {field(
              "notice",
              "Notice period (days)",
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                min={0}
                placeholder={`0–${L.maxNotice ?? 180}`}
                value={value.notice}
                onChange={setDigits("notice", 3)}
                error={errors.notice}
              />
            )}
            {field("skills", "Skills", <Input maxLength={1000} placeholder="Comma separated" value={value.skills} onChange={set("skills")} error={errors.skills} />, "sm:col-span-2")}
          </div>
        </Section>
      ) : null}

      {salary ? (
        <Section title="Salary (CTC per month, ₹)">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {field(
              "cursal",
              "Current salary (monthly)",
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={7}
                placeholder={`e.g. ${monthLo}`}
                value={value.cursal}
                onChange={setDigits("cursal", 7)}
                error={errors.cursal}
              />
            )}
            {field(
              "expsal",
              "Expected salary (monthly)",
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={7}
                placeholder={`e.g. ${Math.min(monthHi, 50000)}`}
                value={value.expsal}
                onChange={setDigits("expsal", 7)}
                error={errors.expsal}
              />
            )}
          </div>
          <p className="text-[11px] text-slate-500">Enter monthly CTC in rupees only ({rupees(monthLo)} – {rupees(monthHi)}).</p>
        </Section>
      ) : null}

      {show("letter") ? (
        <div>
          <FormTextarea
            label="Cover letter"
            required={req("letter")}
            rows={4}
            maxLength={3000}
            placeholder="Why are you a good fit for this role?"
            value={value.letter}
            onChange={set("letter")}
          />
          {errors.letter ? <p className={FORM_ERROR_CLASS}>{errors.letter}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Renders a job's `form` JSON (extra questions). `answers` = { [key]: value | File }. */
export function DynamicFields({ form, answers, onChange }) {
  if (!form?.length) return null;

  return (
    <Section title="Job questions">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {form.map((field) => {
          const value = answers[field.key] ?? "";
          // full = whole row, half = one column (long text defaults to full).
          const span = (field.width || (field.type === "textarea" ? "full" : "half")) === "full" ? "sm:col-span-2" : "";
          const set = (e) => onChange({ ...answers, [field.key]: e.target.value });

          if (field.type === "textarea") {
            return (
              <div key={field.key} className={span}>
                <FormTextarea label={field.label} required={field.required} rows={3} maxLength={1000} value={value} onChange={set} />
              </div>
            );
          }
          if (field.type === "file") {
            return (
              <Field key={field.key} label={field.label} required={field.required} className={span}>
                <FilePickBox
                  accept={FILE_ACCEPT}
                  hint="PDF, DOC, DOCX, JPG or PNG · max 5 MB"
                  selected={value instanceof File ? value.name : ""}
                  onPick={(files) => onChange({ ...answers, [field.key]: files[0] })}
                />
              </Field>
            );
          }
          if (field.type === "select") {
            return (
              <Field key={field.key} label={field.label} required={field.required} className={span}>
                <Select placeholder="Select" value={value} onChange={set} options={field.options.map((o) => [o, o])} />
              </Field>
            );
          }
          return (
            <Field key={field.key} label={field.label} required={field.required} className={span}>
              <Input
                type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                maxLength={1000}
                value={value}
                onChange={set}
              />
            </Field>
          );
        })}
      </div>
    </Section>
  );
}
