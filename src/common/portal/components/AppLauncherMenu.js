"use client";

import { useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

const LAUNCHER_COLS = 3;
const CELL_PX = 84;
const HEADER_PX = 40;
const GRID_PAD_PX = 8;
const TILE_GAP_PX = 4;
const EXTRA_BOTTOM_PX = 0;
const PANEL_WIDTH = LAUNCHER_COLS * CELL_PX + (LAUNCHER_COLS - 1) * TILE_GAP_PX + GRID_PAD_PX * 2;

function AppLauncherTile({ app, onSelect }) {
  const Icon = app.icon;
  const disabled = app.comingSoon;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => !disabled && onSelect(app.href)}
      className={`group flex flex-col items-center gap-1.5 rounded-lg px-1 py-2.5 ${
        disabled ? "opacity-60 cursor-not-allowed" : "hover:bg-slate-50"
      }`}
      style={{ minHeight: CELL_PX }}
    >
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-white shadow-sm bg-gradient-to-br ${app.accent || "from-slate-500 to-slate-700"} ${disabled ? "" : "group-hover:scale-[1.03]"}`}>
        <Icon size={20} strokeWidth={1.75} />
      </div>
      <span className="text-[11px] font-semibold text-slate-800 leading-tight text-center line-clamp-2">{app.name}</span>
      {app.comingSoon && <span className="text-[8px] font-bold uppercase text-amber-600">Soon</span>}
    </button>
  );
}

export default function AppLauncherMenu({ apps, open, onClose, anchor, onReposition }) {
  const router = useRouter();
  const panelRef = useRef(null);
  const gridRef = useRef(null);
  const visibleApps = useMemo(() => apps.filter((app) => app.available !== false), [apps]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    const onClick = (e) => panelRef.current && !panelRef.current.contains(e.target) && onClose();
    const onMove = () => onReposition?.();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    if (gridRef.current) gridRef.current.scrollTop = 0;
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, onClose, onReposition]);

  if (!open || !anchor || typeof document === "undefined") return null;

  return createPortal(
    <div ref={panelRef} role="dialog" aria-label="Applications" className="fixed z-[200] animate-in fade-in zoom-in-95 duration-150" style={{ top: anchor.top, right: anchor.right, width: PANEL_WIDTH }}>
      <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden" style={{ maxHeight: `calc(100vh - ${anchor.top}px - 12px)` }}>
        <p className="px-3 border-b border-slate-100 text-[10px] font-bold uppercase tracking-widest text-slate-500 flex items-center" style={{ minHeight: HEADER_PX }}>JFL Apps</p>
        <div
          ref={gridRef}
          className="grid content-start overflow-y-auto"
          style={{
            gridTemplateColumns: `repeat(${LAUNCHER_COLS}, minmax(0, 1fr))`,
            gap: TILE_GAP_PX,
            paddingTop: GRID_PAD_PX,
            paddingRight: GRID_PAD_PX,
            paddingLeft: GRID_PAD_PX,
            paddingBottom: GRID_PAD_PX + EXTRA_BOTTOM_PX,
          }}
        >
          {visibleApps.map((app) => (
            <AppLauncherTile key={app.id} app={app} onSelect={(href) => { onClose(); router.push(href); }} />
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
