/** Digits only, max 10. Same input rule as the User form. */
export function digitsOnlyPhone(raw) {
  return String(raw ?? "").replace(/\D/g, "").slice(0, 10);
}

/** Exactly 10 digits only. Spaces and other characters are stripped for validation. */
export function normalizePhoneTo10Digits(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  return digits.length === 10 ? digits : null;
}

function isAllSameDigit10(digits) {
  return /^(\d)\1{9}$/.test(digits);
}

function isFullAscendingOrDescending10(digits) {
  let asc = true;
  let desc = true;
  for (let i = 1; i < digits.length; i++) {
    const prev = digits.charCodeAt(i - 1);
    const next = digits.charCodeAt(i);
    if (next !== prev + 1) asc = false;
    if (next !== prev - 1) desc = false;
  }
  return asc || desc;
}

/** null = valid; otherwise the User form error message. */
export function getPhoneFieldError(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "Phone number is required";
  const digits = normalizePhoneTo10Digits(text);
  if (!digits) return "Enter exactly 10 digits (no +91 or country code)";
  if (!/^[6-9]\d{9}$/.test(digits)) return "Mobile must start with 6, 7, 8, or 9";
  if (isAllSameDigit10(digits)) return "Enter a real mobile number (not repeated digits)";
  if (isFullAscendingOrDescending10(digits)) return "Enter a real mobile number (not a simple pattern like 123…)";
  return null;
}

/** Return a valid 10-digit mobile, or null. */
export function normalizePhone(raw) {
  if (getPhoneFieldError(raw)) return null;
  return normalizePhoneTo10Digits(raw);
}

/** Form display: 10 digits. Legacy 91 + 10 digits is trimmed once for editing. */
export function hydratePhoneForForm(stored) {
  const digits = String(stored ?? "").replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length < 10) return digits;
  return "";
}

export const CONTACT_TYPE_OPTIONS = [
  { value: 0, label: "Customer" },
  { value: 1, label: "Supplier / Vendor" },
  { value: 2, label: "Employee" },
];

export function contactTypeLabel(value) {
  const n = Number(value);
  return CONTACT_TYPE_OPTIONS.find((row) => row.value === n)?.label || "—";
}
