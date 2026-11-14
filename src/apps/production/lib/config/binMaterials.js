export const BIN_PRODUCT = { code: "PRD", label: "Production" };

export const BIN_MATERIALS = [
  { code: "PLASTIC", label: "Plastic" },
  { code: "IRON", label: "Iron" },
];

/** Code segment defaults (PRD_A_1 → class A). */
export const BIN_CODE_CLASSES = ["A", "B"];

export function binMaterialLabel(code, materials = BIN_MATERIALS) {
  const key = String(code || "").trim().toUpperCase();
  const hit = (materials || []).find((row) => row.code === key);
  if (hit) return hit.label;
  if (key === BIN_PRODUCT.code) return BIN_PRODUCT.label;
  if (key === "PROD") return "Production (legacy)";
  return code || "—";
}
