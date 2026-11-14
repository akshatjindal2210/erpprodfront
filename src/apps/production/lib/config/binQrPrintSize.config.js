/**
 * Production Bin Master — print width×height (mm). Same sticker as IMS tray (50×25 mm).
 */
import { QR_LABEL_PRINT, qrLabelPrintSizeTextMm } from "@/platform/config/qrLabelPrintSize.config";

export const BIN_QR_PRINT_MM = QR_LABEL_PRINT.locationAndMachineMm;

export function binQrLabelSizeText() {
  return qrLabelPrintSizeTextMm(BIN_QR_PRINT_MM);
}
