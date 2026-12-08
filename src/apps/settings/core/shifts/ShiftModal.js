"use client";

import { useState, useEffect } from "react";
import { X, Save, Clock } from "lucide-react";
import { toast } from "react-toastify";
import { shiftService } from "@/apps/settings/lib/services/shiftService";
import { shiftTimeToInputValue, isOvernight, shiftHours, formatShiftTime, classifyShiftKind, LUNCH_MIN } from "@/apps/settings/lib/utils/shiftTimeFormat";
import { FormLabel, OK_INPUT } from "@/ui/common/Constants";
import { useEscapeKey } from "@/platform/hooks/system/useEscapeKey";
import OverlayModal from "@/ui/primitives/OverlayModal";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

export default function ShiftModal({ open, onClose, onSuccess, editData, mode = "add", dayStart = "" }) {
  const isEdit = mode === "edit";
  const isClone = mode === "clone";
  const [loading, setLoading] = useState(false);
  useEscapeKey(onClose, open);
  const [form, setForm] = useState({
    code: "",
    start_time: "",
    end_time: "",
    lunch: false,
    setting_allow: false,
    active_days: ALL_DAYS,
  });

  useEffect(() => {
    if (editData && (isEdit || isClone)) {
      setForm({
        /** Clone → blank code (must be unique); keep times / days / flags. */
        code: isClone ? "" : editData.code || "",
        start_time: shiftTimeToInputValue(editData.start_time),
        end_time: shiftTimeToInputValue(editData.end_time),
        lunch: !!editData.lunch,
        setting_allow: !!editData.setting_allow,
        active_days: Array.isArray(editData.active_days) && editData.active_days.length ? [...editData.active_days] : ALL_DAYS,
      });
    } else {
      setForm({
        code: "",
        start_time: "",
        end_time: "",
        lunch: false,
        setting_allow: false,
        active_days: ALL_DAYS,
      });
    }
  }, [editData, open, isEdit, isClone]);

  if (!open) return null;

  const nextDay = form.start_time && form.end_time && isOvernight(form.start_time, form.end_time);
  const hours =
    form.start_time && form.end_time ? shiftHours(form.start_time, form.end_time, form.lunch) : null;
  const kind =
    form.start_time && form.end_time
      ? classifyShiftKind(form.start_time, form.end_time, dayStart)
      : null;
  const beforeDayStart = kind === "night" && !nextDay;

  const save = async (e) => {
    e.preventDefault();
    const code = String(form.code || "").trim().toUpperCase();
    if (!code) return toast.error("Code required");
    if (!form.start_time || !form.end_time) return toast.error("Start / end required");
    if (form.start_time === form.end_time) return toast.error("Times cannot be same");
    if (!form.active_days?.length) return toast.error("Select at least one day");

    setLoading(true);
    try {
      const body = {
        code,
        start_time: form.start_time,
        end_time: form.end_time,
        lunch: !!form.lunch,
        setting_allow: !!form.setting_allow,
        active_days: [...form.active_days].sort((a, b) => a - b),
      };
      const res = isEdit
        ? await shiftService.update(editData.id, body)
        : await shiftService.create(body);
      toast.success(res?.message || (isClone ? "Cloned" : "Saved"));
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Save failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <OverlayModal
      open={open}
      zIndex={100}
      onBackdropClick={onClose}
      className="bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative flex w-full max-w-md flex-col overflow-hidden rounded-none border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center bg-indigo-600">
              <Clock size={16} className="text-white" />
            </div>
            <h3 className="text-sm font-black uppercase tracking-tight text-slate-800">
              {isClone ? "Clone Shift" : isEdit ? "Edit Shift" : "New Shift"}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={save} className="flex flex-col">
          <div className="space-y-4 p-5">
            <div className="space-y-1">
              <FormLabel required>Code</FormLabel>
              <input
                autoFocus
                type="text"
                maxLength={20}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="A / BB / CCC"
                className={`${OK_INPUT} h-10 font-mono uppercase tracking-wide`}
              />
            </div>
            {dayStart ? (
              <p className="text-[10px] font-medium text-slate-400">
                Day starts at{" "}
                <span className="font-bold tabular-nums text-slate-600">{formatShiftTime(dayStart)}</span>
                <span className="ml-1">— before that is still night</span>
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <FormLabel required>Start</FormLabel>
                <input
                  type="time"
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  className={`${OK_INPUT} h-10`}
                />
              </div>
              <div className="space-y-1">
                <FormLabel required>End</FormLabel>
                <input
                  type="time"
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  className={`${OK_INPUT} h-10`}
                />
              </div>
            </div>
            {beforeDayStart ? (
              <p className="rounded-none border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] font-semibold text-amber-800">
                This starts before {formatShiftTime(dayStart)}, so it is still night — not the start of the day.
              </p>
            ) : null}
            <div className="space-y-1">
              <FormLabel required>Active days</FormLabel>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                {DAYS.map((label, i) => {
                  const day = i + 1;
                  const checked = form.active_days.includes(day);
                  return (
                    <label key={day} className="flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? form.active_days.filter((d) => d !== day)
                            : [...form.active_days, day].sort((a, b) => a - b);
                          setForm({ ...form, active_days: next });
                        }}
                        className="h-3.5 w-3.5 border-slate-300 text-indigo-600"
                      />
                      {label}
                    </label>
                  );
                })}
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={!!form.lunch}
                onChange={(e) => setForm({ ...form, lunch: e.target.checked })}
                className="h-3.5 w-3.5 border-slate-300 text-indigo-600"
              />
              Lunch (−{LUNCH_MIN}m)
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-[11px] font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={!!form.setting_allow}
                onChange={(e) => setForm({ ...form, setting_allow: e.target.checked })}
                className="mt-0.5 h-3.5 w-3.5 border-slate-300 text-indigo-600"
              />
              <span>
                Setting allow
                <span className="mt-0.5 block text-[10px] font-medium text-slate-400">
                  On = machine setup time can run on this shift
                </span>
              </span>
            </label>
            {hours != null ? (
              <p className="text-[11px] font-semibold text-slate-500">
                <span className="font-black tabular-nums text-slate-800">{hours}h</span>
                {nextDay ? <span className="ml-1 text-[9px] font-bold uppercase text-indigo-600">+1</span> : null}
                {kind ? (
                  <span
                    className={`ml-1.5 text-[9px] font-bold uppercase tracking-wider ${
                      kind === "night" ? "text-indigo-600" : "text-emerald-600"
                    }`}
                  >
                    {kind}
                  </span>
                ) : null}
                <span className="ml-1.5 text-slate-400">
                  {formatShiftTime(form.start_time)}
                  {nextDay ? " → " : " – "}
                  {formatShiftTime(form.end_time)}
                  {nextDay ? " next day" : ""}
                </span>
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-5 text-[11px] font-bold uppercase tracking-wider text-slate-500 hover:text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex h-9 items-center gap-2 bg-indigo-600 px-6 text-[11px] font-bold uppercase tracking-widest text-white hover:bg-indigo-700 disabled:bg-indigo-400"
            >
              {loading ? (
                <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              ) : (
                <Save size={14} />
              )}
              {isEdit ? "Update" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </OverlayModal>
  );
}
