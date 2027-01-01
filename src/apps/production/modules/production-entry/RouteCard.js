"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "react-toastify";
import ActionButton from "@/ui/primitives/ActionButton";
import { printFromBackendHtml } from "@/apps/ims/lib/utils/printHtmlDocument";
import { entryService } from "@/apps/production/lib/services/entry";

const MODULE = "production_entry";
const BTN = "rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0 bg-white border-slate-300";

/** Print the Root Card of the selected Production Entry. Same print as Material Handling. */
export default function RouteCard({ jc, docno = null }) {
  const [printing, setPrinting] = useState(false);
  const jcNo = String(jc || "").trim();
  const entryDocno = Number(docno) > 0 ? Number(docno) : null;

  const print = async () => {
    if (!entryDocno || printing) return;
    setPrinting(true);
    try {
      const res = await entryService.getRouteCard(jcNo, { docno: entryDocno });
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
      disabled={!entryDocno || printing}
      onClick={print}
      title={entryDocno ? "Print Root Card of the selected entry" : "Select an entry"}
      className={BTN}
    />
  );
}
