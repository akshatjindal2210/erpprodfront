/** ROOT CARD print — thin client; sticker HTML/QR live on backend. */
import { planService } from "@/apps/production/lib/services/plan";
import { QR_LABEL_PRINT, qrLabelPrintSizeTextMm } from "@/platform/config/qrLabelPrintSize.config";
import { printFromBackendHtml } from "@/apps/ims/lib/utils/printHtmlDocument";

export function manpowerShiftLabelSizeText() {
  return qrLabelPrintSizeTextMm(QR_LABEL_PRINT.rmCoilStickerMm);
}

export async function printManpowerShiftStickers(slots = []) {
  const list = (Array.isArray(slots) ? slots : []).filter(Boolean);
  if (!list.length) return false;
  const res = await planService.printRootCardStickers(list);
  return res?.html ? printFromBackendHtml(res.html, { title: res.print_title || "ROOT CARD" }) : false;
}
