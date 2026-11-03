"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { FormLabel, ERR_INPUT, OK_INPUT } from "@/ui/common/Constants";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY } from "@/apps/production/lib/helpers/masterListUi";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { entryService } from "@/apps/production/lib/services/entry";
import { planService } from "@/apps/production/lib/services/plan";
import { jobCardService } from "@/apps/production/lib/services/jobCard";

const MODULE = "production_entry";
const FIELD_ORDER = ["docdt", "shift", "jc", "machine"];
const FIELD =
  "min-h-9 h-9 sm:h-[38px] w-full text-sm sm:text-[11px] rounded-lg border-slate-200 text-slate-900 placeholder:text-slate-500";

function hm(v) {
  const s = String(v || "").trim();
  if (!s) return "";
  return s.length >= 5 ? s.slice(0, 5) : s;
}

function toTime(v) {
  const s = hm(v);
  return s ? `${s}:00`.slice(0, 8) : null;
}

function filterJcRows(rows, search) {
  const q = String(search || "").trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) =>
    [r.pjobcardno, r.item_code, r.item_desc, r.label].some((v) => String(v || "").toLowerCase().includes(q))
  );
}

const EMPTY = {
  jc: "",
  docdt: "",
  shift: 1,
  run_proc: "",
  next_proc: "",
  operator: "",
  qc_person: "",
  machine: null,
  cavity: "",
  cycle: "",
  prd_qty: "",
  rej_qty: "0",
  bin: "",
  start_time: "",
  end_time: "",
};

function toForm(row) {
  if (!row) {
    const today = new Date().toISOString().slice(0, 10);
    return { ...EMPTY, docdt: today };
  }
  return {
    jc: row.jc || "",
    docdt: String(row.docdt || "").slice(0, 10),
    shift: Number(row.shift) || 1,
    run_proc: row.run_proc ?? "",
    next_proc: row.next_proc ?? "",
    operator: row.operator || row.manpower || "",
    qc_person: row.qc_person || "",
    machine: row.machine != null ? Number(row.machine) : null,
    cavity: row.cavity ?? "",
    cycle: row.cycle ?? "",
    prd_qty: row.prd_qty ?? "",
    rej_qty: row.rej_qty ?? "0",
    bin: row.bin || "",
    start_time: hm(row.start_time ?? row.start_tm ?? row.start),
    end_time: hm(row.end_time ?? row.end_tm ?? row.end),
  };
}

export default function EntryModal({ open, mode = "add", editData, onClose, onSuccess }) {
  const isEdit = mode === "edit";
  const sopAction = isEdit ? "edit" : "add";
  const helper = useMemo(() => helperPerms(MODULE, sopAction), [sopAction]);

  const [form, setForm] = useState(EMPTY);
  const [operatorCodes, setOperatorCodes] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [shifts, setShifts] = useState([]);
  const jcCacheRef = useRef(null);
  const sopAckRef = useRef(null);
  const formRef = useRef(null);
  const editId = editData?.docno ?? null;

  useEffect(() => {
    if (!open) return;
    setForm(toForm(isEdit ? editData : null));
    setOperatorCodes([]);
    setErrors({});
    jcCacheRef.current = null;
    let alive = true;
    planService
      .getShifts()
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setShifts(list);
        if (!isEdit && list.length) {
          const first = list[0];
          setForm((f) => ({
            ...f,
            shift: Number(first.id) || 1,
            start_time: hm(first.start_time) || f.start_time,
            end_time: hm(first.end_time) || f.end_time,
          }));
        }
      })
      .catch(() => {
        if (alive) setShifts([]);
      });
    return () => {
      alive = false;
    };
  }, [open, isEdit, editId]);

  const loadJcRegister = async () => {
    if (Array.isArray(jcCacheRef.current)) return jcCacheRef.current;
    const res = await jobCardService.getRegister({ ...helper, approved: true, simple: true });
    const rows = (Array.isArray(res?.data) ? res.data : [])
      .map((r) => {
        const pjobcardno = String(r.pjobcardno || "").trim();
        const item_code = String(r.item_code || "").trim();
        const item_desc = String(r.item_desc || "").trim();
        /** Image-2 style: "JC-xxxx (CODE)" + desc below */
        const label = item_code ? `${pjobcardno} (${item_code})` : pjobcardno;
        return { pjobcardno, item_code, item_desc, label };
      })
      .filter((r) => r.pjobcardno);
    jcCacheRef.current = rows;
    return rows;
  };

  const set = (key, val) => {
    setForm((f) => ({ ...f, [key]: val }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: "" }));
  };

  /** Pull operator + booked hours from plan manpower (optional; user can still edit). */
  const fillFromPlan = async (mac, date, shiftNo, base = {}) => {
    if (!(Number(mac) > 0) || !date || !(Number(shiftNo) >= 1)) return { form: base, codes: null };
    try {
      const res = await planService.getShiftOp({ maccode: Number(mac), date, shift: Number(shiftNo) });
      const segs = Array.isArray(res?.data?.segments) ? res.data.segments : [];
      if (!segs.length) return { form: base, codes: null };
      const names = [...new Set(segs.map((s) => String(s.n || s.emp_name || "").trim()).filter(Boolean))];
      const codes = [...new Set(segs.map((s) => String(s.e || s.emp_code || "").trim()).filter(Boolean))];
      return {
        form: {
          ...base,
          operator: names.length ? names.join(", ") : base.operator,
        },
        codes: codes.length ? codes : null,
      };
    } catch {
      return { form: base, codes: null };
    }
  };

  const applyPlanFill = (next, filled) => {
    if (!filled?.form || filled.form === next) return;
    setForm((cur) =>
      cur.machine === next.machine && cur.docdt === next.docdt && Number(cur.shift) === Number(next.shift)
        ? { ...cur, ...filled.form }
        : cur
    );
    if (filled.codes) setOperatorCodes(filled.codes);
  };

  const applyShiftTimes = (shiftId, list = shifts) => {
    const s = list.find((x) => Number(x.id) === Number(shiftId));
    if (!s) {
      set("shift", Number(shiftId));
      return;
    }
    setForm((f) => {
      const next = {
        ...f,
        shift: Number(shiftId),
        start_time: hm(s.start_time) || f.start_time,
        end_time: hm(s.end_time) || f.end_time,
      };
      void fillFromPlan(next.machine, next.docdt, next.shift, next).then((filled) => applyPlanFill(next, filled));
      return next;
    });
    if (errors.shift) setErrors((e) => ({ ...e, shift: "" }));
  };

  const applyMachineRates = (maccode, m = {}) => {
    const cavity = m.cavity != null && m.cavity !== "" ? String(m.cavity) : "";
    const cycle = Number(m.maccycletime) > 0 ? Number(m.maccycletime) : "";
    setForm((f) => {
      const next = {
        ...f,
        machine: Number(maccode),
        cavity,
        cycle,
      };
      void fillFromPlan(next.machine, next.docdt, next.shift, next).then((filled) => applyPlanFill(next, filled));
      return next;
    });
  };

  const onMachine = async (maccode, row) => {
    if (!maccode) {
      setForm((f) => ({ ...f, machine: null, cavity: "", cycle: "" }));
      setErrors((e) => ({ ...e, machine: "" }));
      return;
    }
    setErrors((e) => ({ ...e, machine: "" }));
    if (row && (row.cavity != null || row.maccycletime != null)) {
      applyMachineRates(maccode, row);
      return;
    }
    try {
      const res = await machineMasterService.getViewById(maccode, helper);
      applyMachineRates(maccode, res?.data || {});
    } catch {
      set("machine", Number(maccode));
    }
  };

  const onJc = (val, row) => {
    set("jc", String(val || row?.pjobcardno || "").trim());
    if (errors.jc) setErrors((e) => ({ ...e, jc: "" }));
  };

  const onOperators = (_ids, rows) => {
    const list = Array.isArray(rows) ? rows : [];
    const codes = list.map((r) => String(r?.emp_code || r?.id || "").trim()).filter(Boolean);
    const names = list.map((r) => String(r?.emp_name || "").trim()).filter(Boolean);
    setOperatorCodes(codes);
    set("operator", names.join(", "));
  };

  const validate = () => {
    const e = {};
    if (!form.docdt) e.docdt = "Date required";
    if (!(Number(form.shift) >= 1)) e.shift = "Shift required";
    if (!String(form.jc || "").trim()) e.jc = "Job card required";
    if (!(Number(form.machine) > 0)) e.machine = "Machine required";
    return e;
  };

  const save = async () => {
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error("Please fix the highlighted fields before saving.");
      focusFirstError(e, FIELD_ORDER, (key) => formRef.current?.querySelector(`[data-field="${key}"]`));
      return;
    }
    if (!sopAckRef.current?.assertAcknowledged()) return;

    setSaving(true);
    try {
      const body = {
        jc: form.jc || null,
        docdt: form.docdt,
        shift: Number(form.shift),
        start_time: toTime(form.start_time),
        end_time: toTime(form.end_time),
        run_proc: form.run_proc === "" ? null : Number(form.run_proc),
        next_proc: form.next_proc === "" ? null : Number(form.next_proc),
        operator: form.operator || null,
        qc_person: form.qc_person || null,
        machine: Number(form.machine),
        cavity: form.cavity || null,
        cycle: form.cycle === "" ? null : Number(form.cycle),
        prd_qty: form.prd_qty === "" ? 0 : Number(form.prd_qty),
        rej_qty: form.rej_qty === "" ? 0 : Number(form.rej_qty),
        bin: form.bin || null,
      };
      if (isEdit) await entryService.update(editData.docno, body);
      else await entryService.create(body);
      toast.success(isEdit ? "Entry logged (new row)" : "Entry created");
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={save}
      title={isEdit ? `Edit Entry #${editData?.docno || ""}` : "New Production Entry"}
      description="Select JC / operator, fill fields, then save"
      maxWidth="max-w-3xl"
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" className={IMS_DRAWER_BTN_CANCEL} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className={IMS_DRAWER_BTN_PRIMARY} onClick={save} disabled={saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : null}
            {isEdit ? "Update" : "Create"}
          </button>
        </div>
      }
    >
      <div ref={formRef} className="space-y-4 pb-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1" data-field="docdt">
            <FormLabel required>Date</FormLabel>
            <input
              type="date"
              value={form.docdt}
              onChange={(e) => {
                const docdt = e.target.value;
                setForm((f) => {
                  const next = { ...f, docdt };
                  void fillFromPlan(next.machine, next.docdt, next.shift, next).then((filled) =>
                    applyPlanFill(next, filled)
                  );
                  return next;
                });
                if (errors.docdt) setErrors((er) => ({ ...er, docdt: "" }));
              }}
              className={`${errors.docdt ? ERR_INPUT : OK_INPUT} ${FIELD}`}
            />
            {errors.docdt ? (
              <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1">
                <AlertCircle size={10} />
                {errors.docdt}
              </p>
            ) : null}
          </div>
          <div className="space-y-1" data-field="shift">
            <FormLabel required>Shift</FormLabel>
            <select
              value={form.shift}
              onChange={(e) => applyShiftTimes(Number(e.target.value))}
              className={`${errors.shift ? ERR_INPUT : OK_INPUT} ${FIELD}`}
            >
              {(shifts.length ? shifts : [{ id: 1, code: "1" }]).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code || s.id}
                  {s.hours != null ? ` · ${s.hours}h` : ""}
                </option>
              ))}
            </select>
            {errors.shift ? (
              <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1">
                <AlertCircle size={10} />
                {errors.shift}
              </p>
            ) : null}
          </div>

          <div className="space-y-1 md:col-span-2" data-field="jc">
            <SearchableSelect
              label="Job Card"
              required
              placeholder="Search job card..."
              value={form.jc || null}
              onChange={onJc}
              dataKey="pjobcardno"
              labelKey="label"
              subLabelKey="item_desc"
              fetchService={async ({ search = "" } = {}) => {
                const rows = await loadJcRegister();
                const data = filterJcRows(rows, search);
                return { data, total: data.length };
              }}
              getByIdService={async (id) => {
                const rows = await loadJcRegister();
                return (
                  rows.find((r) => String(r.pjobcardno) === String(id)) || {
                    pjobcardno: String(id),
                    label: String(id),
                  }
                );
              }}
              preserveApiOrder
            />
            {errors.jc ? (
              <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1">
                <AlertCircle size={10} />
                {errors.jc}
              </p>
            ) : null}
          </div>

          <div className="space-y-1" data-field="machine">
            <SearchableSelect
              label="Machine"
              required
              placeholder="Select machine..."
              value={form.machine}
              onChange={onMachine}
              dataKey="maccode"
              labelKey="macname"
              subLabelKey="macno"
              fetchService={(p) => machineMasterService.getViews({ ...p, ...helper, filters: { approved: true } })}
              getByIdService={(id) => machineMasterService.getViewById(id, helper)}
            />
            {errors.machine ? (
              <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1">
                <AlertCircle size={10} />
                {errors.machine}
              </p>
            ) : null}
          </div>

          <div className="space-y-1 md:col-span-1">
            <SearchableSelect
              multiple
              showTags
              maxVisibleTags={4}
              label="Operator"
              placeholder="Search employees…"
              value={operatorCodes}
              onChange={onOperators}
              fetchService={(params) => planService.getEmployeesViews(params)}
              getByIdService={(id) => planService.getEmployeesViews({ id })}
              dataKey="emp_code"
              labelKey="emp_code"
              selectedLabelKey="emp_name"
              subLabelKey="emp_name"
              listHintKey="deptname"
              listHintLabel="Dept"
              preserveApiOrder
            />
            {form.operator && !operatorCodes.length ? (
              <p className="text-[9px] text-slate-400 truncate" title={form.operator}>
                Saved: {form.operator}
              </p>
            ) : null}
          </div>

            <div className="space-y-1">
              <FormLabel>Cavity</FormLabel>
              <input
                value={form.cavity}
                onChange={(e) => set("cavity", e.target.value)}
                className={`${OK_INPUT} ${FIELD}`}
              />
            </div>
            <div className="space-y-1">
              <FormLabel>Cycle (sec)</FormLabel>
              <input
                type="number"
                value={form.cycle}
                onChange={(e) => set("cycle", e.target.value)}
                className={`${OK_INPUT} ${FIELD}`}
              />
            </div>
            <div className="space-y-1">
              <FormLabel>Prd Qty</FormLabel>
              <input
                type="number"
                value={form.prd_qty}
                onChange={(e) => set("prd_qty", e.target.value)}
                className={`${OK_INPUT} ${FIELD}`}
              />
            </div>
            
          <div className="space-y-1">
            <FormLabel>Reject Qty</FormLabel>
            <input
              type="number"
              value={form.rej_qty}
              onChange={(e) => set("rej_qty", e.target.value)}
              className={`${OK_INPUT} ${FIELD}`}
            />
          </div>
          <div className="space-y-1">
            <FormLabel>QC Person</FormLabel>
            <input
              value={form.qc_person}
              onChange={(e) => set("qc_person", e.target.value)}
              className={`${OK_INPUT} ${FIELD}`}
            />
          </div>
          <div className="space-y-1">
            <FormLabel>Bin</FormLabel>
            <input value={form.bin} onChange={(e) => set("bin", e.target.value)} className={`${OK_INPUT} ${FIELD}`} />
          </div>
          <div className="space-y-1">
            <FormLabel>Run Proc</FormLabel>
            <input
              type="number"
              value={form.run_proc}
              onChange={(e) => set("run_proc", e.target.value)}
              className={`${OK_INPUT} ${FIELD}`}
            />
          </div>
          <div className="space-y-1">
            <FormLabel>Next Proc</FormLabel>
            <input
              type="number"
              value={form.next_proc}
              onChange={(e) => set("next_proc", e.target.value)}
              className={`${OK_INPUT} ${FIELD}`}
            />
          </div>
          <div className="space-y-1">
            <FormLabel>Start Time</FormLabel>
            <input
              type="time"
              value={form.start_time}
              onChange={(e) => set("start_time", e.target.value)}
              className={`${OK_INPUT} ${FIELD}`}
            />
          </div>
          <div className="space-y-1">
            <FormLabel>End Time</FormLabel>
            <input
              type="time"
              value={form.end_time}
              onChange={(e) => set("end_time", e.target.value)}
              className={`${OK_INPUT} ${FIELD}`}
            />
          </div>
        </div>

        <ModuleSopAcknowledgment
          ref={sopAckRef}
          key={`${open}-${sopAction}`}
          moduleSlug={MODULE}
          permissionType={sopAction}
          isOpen={open}
        />
      </div>
    </Drawer>
  );
}
