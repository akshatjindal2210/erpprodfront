/** Area tag from saved row (location_no prefix or process_tag). */
export function parseProductionAreaTag(row) {
  const direct = String(row?.area_tag || row?.process_tag || "").trim().toUpperCase();
  if (direct) return direct;
  const no = String(row?.location_no || "").trim();
  const i = no.indexOf("_");
  return i > 0 ? no.slice(0, i).toUpperCase() : "";
}

/** Full production location code — prefer stored location_no (e.g. NF_A_48). */
export function getProductionLocationCode(row) {
  const no = String(row?.location_no || "").trim();
  if (no) return no.toUpperCase();
  const area = parseProductionAreaTag(row);
  const zone = String(row?.row_no || row?.shelf_no || "")
    .trim()
    .toUpperCase();
  const num = String(row?.rack_no ?? "").trim();
  if (area && zone && num) return `${area}_${zone}_${num}`;
  return "";
}

export function formatProductionRule(rule) {
  return String(rule || "include").toLowerCase() === "exclude"
    ? "Exclude — listed items blocked"
    : "Include — listed items only";
}
