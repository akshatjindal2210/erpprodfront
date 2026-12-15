"use client";

import { useState } from "react";
import { UserRoundX } from "lucide-react";
import { API_BASE_URL } from "@/platform/utils/core/lib";
import { ENDPOINTS } from "@/apps/hrms/lib/config/endpoints";
import FilePreviewLink from "@/ui/common/system/FilePreviewLink";

/** Machine face photo is portrait 352×432 → every box keeps that shape, so the whole face shows (no crop). */
const VARIANTS = {
  // Table: edge to edge — full column width, real portrait shape (so no crop); the row takes the photo's height,
  // so there is no white on any side.
  table: { box: "w-full", icon: 16 },
  card: { box: "w-16 shrink-0 rounded-md border border-slate-200", icon: 24 },
  view: { box: "w-32 shrink-0 rounded-lg border border-slate-200 shadow-sm", icon: 44 },
};

/**
 * Employee face photo from the machine.
 * Synced + photo_v → real face.
 * Synced without photo (or img load fail) → yellow bg + user icon (no pic).
 * Not on machine / not synced → light red bg + "no data".
 * photo_v changes when the face changes → new URL → fresh photo; same face → browser reuses it (lazy, cached).
 * Secure: only emp code + version go in the URL; the server fetches the photo (login + view permission).
 */
export default function EmployeePhotoThumb({ row, variant = "table" }) {
  const v = VARIANTS[variant] || VARIANTS.table;
  const synced = Boolean(String(row?.machine_sync_display ?? "").trim());
  const code = String(row?.emp_code ?? "").trim();
  const ver = String(row?.photo_v ?? "").trim();
  const src = synced && code && ver ? `${API_BASE_URL}${ENDPOINTS.EMPLOYEE.PHOTO}?code=${encodeURIComponent(code)}&v=${encodeURIComponent(ver)}` : "";
  const [failedSrc, setFailedSrc] = useState("");
  const show = Boolean(src && src !== failedSrc);
  const baseBox = `relative flex aspect-[352/432] items-center justify-center overflow-hidden ${v.box}`;
  const labelClass = variant === "table" ? "text-[8px] font-bold uppercase tracking-wide leading-none px-0.5 text-center" : "text-[10px] font-bold uppercase tracking-wide leading-tight px-1 text-center";

  // Not on machine / not synced → "no data" (light red).
  if (!synced) {
    return (
      <span className={`${baseBox} bg-red-50 text-red-500`} aria-label="No data">
        <span className={labelClass}>no data</span>
      </span>
    );
  }

  // Synced but no pic / load fail → yellow + user icon.
  if (!show) {
    return (
      <span className={`${baseBox} bg-amber-100 text-amber-600`} aria-label="No pic">
        <UserRoundX size={v.icon} />
      </span>
    );
  }

  const boxClass = `${baseBox} bg-slate-100 text-slate-400`;
  const name = String(row?.emp_name ?? "").trim();

  // Click → bigger photo in the app's common preview (zoom / rotate / full screen). Same URL → no extra request.
  // FilePreviewLink stops the click, so clicking the photo does not also select / open the row.
  return (
    <FilePreviewLink
      href={src}
      fileName={`${code}.jpg`}
      mimeType="image/jpeg"
      title="View photo"
      previewCaption={name ? `${code} · ${name}` : code}
      className={`${boxClass} cursor-zoom-in hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400`}
    >
      {/* Plain <img>: photo needs the login cookie from the API; next/image would fetch it without that. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        loading={variant === "view" ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={variant === "view" ? "high" : "low"}
        className="absolute inset-0 h-full w-full object-cover"
        onError={() => setFailedSrc(src)}
      />
    </FilePreviewLink>
  );
}
