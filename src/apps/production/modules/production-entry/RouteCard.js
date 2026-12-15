"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "react-toastify";
import ActionButton from "@/ui/primitives/ActionButton";
import { printFromBackendHtml } from "@/apps/ims/lib/utils/printHtmlDocument";
import { entryService } from "@/apps/production/lib/services/entry";

const MODULE = "production_entry";
const BTN = "rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0 bg-white border-slate-300";

/** Print the selected JC root card. Qty = PE OK qty (selected entry when docno set). */
export default function RouteCard({ jc, docno = null }) {
  const [printing, setPrinting] = useState(false);
  const jcNo = String(jc || "").trim();

  const print = async () => {
    if (!jcNo || printing) return;
    setPrinting(true);
    try {
      const res = await entryService.getRouteCard(jcNo, { docno });
      const opened = res?.html ? printFromBackendHtml(res.html, { title: res.print_title || "ROOT CARD" }) : false;
      if (!opened) toast.error("Could not print root card.");
    } catch (err) {
      toast.error(err?.message || "Could not print root card.");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <ActionButton
      module={MODULE}
      action="view"
      variant="outline"
      label="Print Root Card"
      icon={Printer}
      disabled={!jcNo || printing}
      onClick={print}
      title={jcNo ? `Print root card for ${jcNo}` : "Select a job card"}
      className={BTN}
    />
  );
}
