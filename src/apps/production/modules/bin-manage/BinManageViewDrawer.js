"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import Drawer from "@/ui/primitives/Drawer";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CLOSE } from "@/apps/ims/lib/helpers/masterListUi";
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
    ? d?.rootcode ? "View Root Card" : "View Bin"
    : `${binManageTypeLabel(type)} #${d?.id || "—"}`;

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      title={title}
      description={isLive
        ? [d?.rootcode || d?.code, d?.pjobcardno].filter(Boolean).join(" · ")
        : d?.pjobcardno ? `JC ${d.pjobcardno}` : "Register"}
      maxWidth={isLive ? "max-w-3xl" : "max-w-2xl"}
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" onClick={onClose} className={IMS_DRAWER_BTN_CLOSE}>
            Close
          </button>
        </div>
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
