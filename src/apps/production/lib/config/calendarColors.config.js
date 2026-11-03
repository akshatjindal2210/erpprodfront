/** Job Card Calendar — simple blocks (use date + manpower) */

export const CARD = {
  /** Manpower on day · shift — light block on dark grid */
  run: { bg: "#E5E7EB", text: "#111827", border: "#D1D5DB" },
  /** JC start (first manpower slot) when est_setup > 0 + shift.setting_allow */
  setup: { bg: "#2563EB", text: "#FFFFFF", border: "#1D4ED8" },
  /** JC use date — solid black (white ring so it reads on dark bg) */
  use: { bg: "#0A0A0A", text: "#FAFAFA", border: "#FAFAFA" },
  /** Waste band (occupied cell leftover) */
  waste: { bg: "#1F1F1F", text: "#CBD5E1", border: "#525252" },
};

/** Simple view: manpower = light block. */
export const slotCardColors = () => CARD.run;

/** Dark body + light chrome — reuse these everywhere */
export const C = {
  bg: "#0A0A0A",
  bg2: "#171717",
  bg3: "#1F1F1F",
  line: "#333333",
  /** Machine row separator — stronger than cell grid */
  rowLine: "#525252",
  fg: "#E5E5E5",
  muted: "#A3A3A3",

  soft: "#FFFFFF",
  soft2: "#F8FAFC",
  softLine: "#CBD5E1",
  softFg: "#0F172A",
  softMuted: "#64748B",

  today: "#D1FAE5",
  todayFg: "#064E3B",
  todayBody: "#052E16",
  week: "#FFF1F2",
  weekFg: "#E11D48",
  ring: "#818CF8",
};

export const CALENDAR_LEGEND = [
  { key: "empty", label: "Empty / add", swatch: C.muted, kind: "plus" },
  { key: "use", label: "Use date", swatch: CARD.use.bg, kind: "bar" },
  { key: "setup", label: "Setup", swatch: CARD.setup.bg, kind: "bar" },
  { key: "manpower", label: "Manpower", swatch: CARD.run.bg, kind: "bar" },
  { key: "waste", label: "Waste (+ next)", swatch: CARD.waste.bg, kind: "bar" },
  { key: "past", label: "Past", swatch: C.bg2, kind: "block" },
];
