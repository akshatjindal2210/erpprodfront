/** Bin QR — PRD sticker on IMS 50×25 mm label. QR = bin code; text = up to 3 rows. */
import {
  buildLocationLabelDataUrlsForRows,
  printLocationLabelDataUrls,
} from "@/apps/ims/lib/helpers/locationQrLabel";
import { binQrLabelSizeText } from "@/apps/production/lib/config/binQrPrintSize.config";
import { isBinPrintable, sortBinsAsc } from "@/apps/production/lib/helpers/binHelper";
import { binService } from "@/apps/production/lib/services/bin";

export function binLabelSizeText() {
  return binQrLabelSizeText();
}

const PRD = "PRD";
const CODE_RE = /^PRD_([A-Z0-9]{1,10})_(\d+)$/i;
const LEGACY_RE = /^PRD(\d+)$/i;

function upper(v) {
  return String(v ?? "").trim().toUpperCase();
}

function serialText(serial) {
  const n = Math.trunc(Number(serial));
  return Number.isFinite(n) ? String(n) : String(serial ?? "").trim();
}

/** Weight as small desc line, e.g. "2.5 kg". Empty if unset. */
function weightLine(weight) {
  if (weight == null || String(weight).trim() === "") return "";
  const n = Number(String(weight).trim().replace(/\s*kg\s*$/i, ""));
  if (!Number.isFinite(n)) return "";
  const num = String(n).replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
  return num ? `${num} kg` : "";
}

/**
 * Sticker text rows (QR still uses full code PRD_A_11):
 * 1) PRD  2) A_11  3) 2.5 kg (only if weight set)
 */
export function prdBinLabelLinesFromCode(code, weight = null) {
  const c = upper(code);
  const m = CODE_RE.exec(c);
  if (!m) return null;
  return buildPrdLines(m[1], m[2], weight);
}

function buildPrdLines(letter, serial, weight) {
  const no = serialText(serial);
  if (!no) return null;
  const letterPart = upper(letter);
  const lines = [PRD, letterPart ? `${letterPart}_${no}` : no];
  const w = weightLine(weight);
  if (w) lines.push(w);
  return lines;
}

function labelLinesForBin(bin) {
  const code = upper(bin?.code);
  const weight = bin?.weight;
  const fromCode = prdBinLabelLinesFromCode(code, weight);
  if (fromCode) return fromCode;

  if (upper(bin?.type || PRD) !== PRD) return null;
  const letter = bin?.letter ?? bin?.class ?? bin?.category ?? "";

  const legacy = LEGACY_RE.exec(code);
  if (legacy) return buildPrdLines(letter, legacy[1], weight);
  if (bin?.serial_number != null && String(bin.serial_number).trim() !== "") {
    return buildPrdLines(letter, bin.serial_number, weight);
  }
  return null;
}

async function qrPayloadsFor(rows) {
  const list = (rows || []).filter((t) => Number(t?.id) > 0 || String(t?.code || "").trim());
  if (!list.length) return {};
  try {
    const res = await binService.getQrPayloads(list);
    return res?.data?.payloads ?? {};
  } catch {
    return {};
  }
}

function qrValue(bin, payloads) {
  const code = upper(bin?.code);
  if (bin?.qr_value) return String(bin.qr_value).trim();
  if (code && payloads[code]) return String(payloads[code]).trim();
  const id = Number(bin?.id);
  if (id > 0 && payloads[String(id)]) return String(payloads[String(id)]).trim();
  return code;
}

export async function buildBinLabelDataUrlsForRows(rows = []) {
  const payloads = await qrPayloadsFor(rows);
  const shaped = rows.map((bin) => {
    const code = upper(bin?.code);
    const lines = labelLinesForBin(bin);
    return {
      location_id: bin?.id ?? null,
      location_no: code,
      qr_value: qrValue(bin, payloads),
      ...(lines?.length ? { label_lines: lines } : {}),
    };
  });
  return buildLocationLabelDataUrlsForRows(shaped);
}

export function printBinLabelDataUrls(dataUrls = []) {
  return printLocationLabelDataUrls(dataUrls);
}

export async function runBinLabelBulkExport(mode, rows = []) {
  const list = sortBinsAsc((Array.isArray(rows) ? rows : []).filter(isBinPrintable));
  if (!list.length) return { ok: false, reason: "empty" };

  const urls = [];
  for (let i = 0; i < list.length; i += 100) {
    urls.push(...(await buildBinLabelDataUrlsForRows(list.slice(i, i + 100))));
    await new Promise((r) => setTimeout(r, 0));
  }

  if (mode === "print") {
    const ok = printBinLabelDataUrls(urls);
    return ok ? { ok: true, count: list.length } : { ok: false, reason: "popup" };
  }

  for (let i = 0; i < list.length; i++) {
    const code = String(list[i]?.code || list[i]?.id || "label").trim();
    const link = document.createElement("a");
    link.download = `Bin_${code}.png`;
    link.href = urls[i];
    link.click();
    if (i < list.length - 1) await new Promise((r) => setTimeout(r, 120));
  }
  return { ok: true, count: list.length };
}
