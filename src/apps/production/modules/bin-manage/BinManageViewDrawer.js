"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import Drawer from "@/ui/primitives/Drawer";
import { binManageService } from "@/apps/production/lib/services/binManage";
import { binManageTypeLabel } from "@/apps/production/lib/helpers/binManageHelper";
import BinManageDetailPanel from "@/apps/production/modules/bin-manage/BinManageDetailPanel";

/** Live pending / pool View — same IMS panel as register View. */
export default function BinManageViewDrawer({ open, row, kind = "register", onClose }) {
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (!open || !row) {
      setDetail(null);
      return;
    }
    let alive = true;
    (async () => {
      if (kind === "register" && Number(row.id) > 0) {
        setLoading(true);
        try {
          const res = await binManageService.getById(row.id);
          if (!alive) return;
          setDetail(res?.data || row);
        } catch {
          if (!alive) return;
          setDetail(row);
        } finally {
          if (alive) setLoading(false);
        }
        return;
      }
      setDetail(row);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [open, row, kind]);

  const d = detail || row;
  const type = String(d?.type || "").toLowerCase();
  const isLive = kind === "pending" || kind === "bins";
  const title = isLive
    ? d?.code || `Bin #${d?.id || "—"}`
    : `${binManageTypeLabel(type)} #${d?.id || "—"}`;

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      title={title}
      description={isLive ? (d?.pjobcardno ? `Live bin · JC ${d.pjobcardno}` : "Live bin") : d?.pjobcardno ? `JC ${d.pjobcardno}` : "Register"}
      maxWidth="max-w-xl"
      headerVariant="form"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2 text-sm font-bold text-slate-600 rounded-xl border border-slate-200 hover:bg-slate-50"
        >
          Close
        </button>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400">
          <Loader2 size={22} className="animate-spin" />
        </div>
      ) : (
        <BinManageDetailPanel row={d} kind={kind} />
      )}
    </Drawer>
  );
}
