"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, Search, Shield } from "lucide-react";
import { toast } from "react-toastify";
import { ROUTES } from "@/apps/settings/configuration/utils/routes";
import { moduleService } from "@/apps/settings/lib/services/moduleService";
import { fetchAllListPages } from "@/platform/utils/list/listSearch";
import { IMS_LIST_PAGE_SHELL, IMS_TABLE_CELL_TEXT, LIST_PAGE_TABLE_AREA_CLASS } from "@/ui/common/list/listPageShellClasses";
import { ListPageToolbar, ListPageToolbarLayout, LIST_PAGE_ACTION_CLASS } from "@/ui/common/list/ListPageToolbar";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import { DEFAULT_CRUD_FLAGS, DICTIONARY_APP_TABS, SPECIAL_PERM_DICTIONARY, mergeDictionaryWithLive, getNavModuleSlugs } from "@/apps/settings/identity/users/moduleCrudMeaning";
import { moduleAllowsPermField } from "@/config/moduleAppRegistry";

const APP_TABS = DICTIONARY_APP_TABS.map((t) => ({ id: t.id, label: t.label }));
const FLAG_FIELD = {
  view: "can_view",
  add: "can_add",
  edit: "can_edit",
  delete: "can_delete",
  authorize: "can_authorize",
};

function flagOf(entry, key) {
  if (entry.remapped) return entry.flags?.[key] || "";
  if (!moduleAllowsPermField(entry.module, FLAG_FIELD[key])) return "— not used";
  return DEFAULT_CRUD_FLAGS[key] || "";
}

function isOff(text) {
  const t = String(text || "").trim();
  return !t || t.startsWith("—") || /^not used/i.test(t);
}

function statusOf(entry) {
  if (entry.usage === "inactive") {
    return { label: "Off", cls: "bg-slate-200 text-slate-600" };
  }
  if (
    entry.usage === "not_in_nav" ||
    entry.usage === "orphan_unused" ||
    entry.usage === "missing_db"
  ) {
    return { label: "Unused", cls: "bg-amber-100 text-amber-800" };
  }
  return { label: "On", cls: "bg-emerald-100 text-emerald-800" };
}

/** True when a module leaves a CRUD flag unused on that screen. */
function hasFlagUnused(entry) {
  return ["view", "add", "edit", "delete", "authorize"].some((k) => isOff(flagOf(entry, k)));
}

/** Compact IMS-style ON / OFF cell */
function FlagCell({ text }) {
  if (isOff(text)) {
    return (
      <span className="inline-flex flex-col gap-0.5">
        <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-200 text-slate-500 w-fit">
          Off
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col gap-0.5 max-w-[140px]">
      <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 w-fit">
        On
      </span>
      <span className={`${IMS_TABLE_CELL_TEXT} leading-snug`}>{text}</span>
    </span>
  );
}

export default function PermissionDictionaryPage() {
  const router = useRouter();
  const role = useSelector((s) => s.auth?.role);
  const isSuperAdmin =
    String(role || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "_") === "super_admin";

  const [tab, setTab] = useState("ims");
  const [onlyOff, setOnlyOff] = useState(false);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [dbModules, setDbModules] = useState([]);
  const navSlugs = useMemo(() => getNavModuleSlugs(), []);

  useEffect(() => {
    if (role && !isSuperAdmin) router.replace(ROUTES.SETTINGS_DASHBOARD);
  }, [role, isSuperAdmin, router]);

  const loadDb = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await fetchAllListPages(
        async (page, limit) => {
          const body = await moduleService.getAll({
            page,
            limit,
            filters: {},
            sortBy: "sort_order",
            order: "ASC",
          });
          return { data: body?.data ?? [], total: body?.total ?? 0 };
        },
        500,
        20000
      );
      setDbModules(data);
    } catch (err) {
      toast.error(err?.message || "Failed to load modules");
      setDbModules([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSuperAdmin) void loadDb();
  }, [isSuperAdmin, loadDb]);

  const allModules = useMemo(
    () => mergeDictionaryWithLive(dbModules, navSlugs),
    [dbModules, navSlugs]
  );

  const query = q.trim().toLowerCase();

  const modules = useMemo(() => {
    return allModules.filter((e) => {
      if (tab === "special") return false;
      if (tab !== "all" && e.app !== tab) return false;
      if (onlyOff) {
        const s = statusOf(e).label;
        if (s !== "Off" && s !== "Unused" && !hasFlagUnused(e)) return false;
      }
      if (!query) return true;
      return [e.label, e.module, e.screen, e.note, ...Object.values(e.flags || {})]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [allModules, tab, onlyOff, query]);

  const specialFiltered = useMemo(() => {
    if (onlyOff) return [];
    const groups =
      tab === "special" || tab === "all"
        ? SPECIAL_PERM_DICTIONARY
        : SPECIAL_PERM_DICTIONARY.filter((g) => g.app === tab);
    if (!query) return groups;
    return groups
      .map((g) => {
        const items = g.items.filter((i) =>
          [i.label, i.key, i.use, i.desc].join(" ").toLowerCase().includes(query)
        );
        return items.length ? { ...g, items } : null;
      })
      .filter(Boolean);
  }, [tab, query, onlyOff]);

  if (!role) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading…
      </div>
    );
  }
  if (!isSuperAdmin) {
    return <div className="p-6 text-sm text-slate-500">Super Admin only.</div>;
  }

  const btn = LIST_PAGE_ACTION_CLASS;

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={<ImsSegmentedTabs active={tab} onChange={setTab} tabs={APP_TABS} />}
            actions={
              <>
                <button
                  type="button"
                  onClick={() => void loadDb()}
                  className={`${btn} px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center shadow-none`}
                  aria-label="Refresh"
                >
                  <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                </button>
              </>
            }
          />
        </ListPageToolbar>

        <div className="px-3 py-2 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search module / special…"
              className="w-full h-7 pl-7 pr-2 text-[11px] border border-slate-200 rounded bg-white outline-none focus:border-indigo-400"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-500 select-none">
            <input
              type="checkbox"
              checked={onlyOff}
              onChange={(e) => setOnlyOff(e.target.checked)}
              className="h-3 w-3 rounded border-slate-300 text-indigo-600"
            />
            Off / unused only
          </label>
          <span className="text-[10px] text-slate-400 ml-auto hidden lg:inline max-w-lg text-right leading-snug">
            View only ·{" "}
            <span className="text-emerald-700 font-bold">On</span> = in use ·{" "}
            <span className="text-slate-600 font-bold">Off</span> = inactive ·{" "}
            <span className="text-amber-700 font-bold">Unused</span> = not in menu · cell{" "}
            <span className="text-slate-600 font-bold">Off</span> = action not used here
          </span>
        </div>

        <div className={LIST_PAGE_TABLE_AREA_CLASS}>
          <div className="flex-1 min-h-0 overflow-auto">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
                <Loader2 size={16} className="animate-spin" /> Loading…
              </div>
            ) : (
              <div className="p-2 space-y-4">
                {tab !== "special" ? (
                  <div className="border border-slate-200 overflow-x-auto">
                    <table className="w-full min-w-[920px] text-left border-collapse">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-slate-100 border-b border-slate-200">
                          <th className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500 sticky left-0 bg-slate-100 min-w-[150px]">
                            Module
                          </th>
                          <th className="px-2 py-1.5 text-[10px] font-bold uppercase text-slate-500 w-14">Status</th>
                          <th className="px-2 py-1.5 text-[10px] font-bold uppercase text-slate-500 min-w-[110px]">Add</th>
                          <th className="px-2 py-1.5 text-[10px] font-bold uppercase text-slate-500 min-w-[110px]">Edit</th>
                          <th className="px-2 py-1.5 text-[10px] font-bold uppercase text-slate-500 min-w-[100px]">Delete</th>
                          <th className="px-2 py-1.5 text-[10px] font-bold uppercase text-slate-500 min-w-[110px]">Approve</th>
                          <th className="px-2 py-1.5 text-[10px] font-bold uppercase text-slate-500 min-w-[90px]">View</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {modules.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                              No modules
                            </td>
                          </tr>
                        ) : (
                          modules.map((e) => {
                            const st = statusOf(e);
                            return (
                              <tr
                                key={`${e.app}-${e.module}`}
                                className="hover:bg-slate-50"
                              >
                                <td className="px-2.5 py-2 sticky left-0 bg-inherit align-top border-r border-slate-100">
                                  <p className="text-[12px] font-bold text-slate-800 leading-tight">
                                    {e.label}
                                  </p>
                                  <p className="text-[9px] text-slate-400 mt-0.5">{e.screen}</p>
                                  {e.note && e.remapped ? (
                                    <p className="text-[9px] text-amber-700 mt-0.5 leading-snug">{e.note}</p>
                                  ) : null}
                                </td>
                                <td className="px-2 py-2 align-top min-w-[88px]">
                                  <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${st.cls}`}>
                                    {st.label}
                                  </span>
                                </td>
                                <td className="px-2 py-2 align-top">
                                  <FlagCell text={flagOf(e, "add")} />
                                </td>
                                <td className="px-2 py-2 align-top">
                                  <FlagCell text={flagOf(e, "edit")} />
                                </td>
                                <td className="px-2 py-2 align-top">
                                  <FlagCell text={flagOf(e, "delete")} />
                                </td>
                                <td className="px-2 py-2 align-top">
                                  <FlagCell text={flagOf(e, "authorize")} />
                                </td>
                                <td className="px-2 py-2 align-top">
                                  <FlagCell text={flagOf(e, "view")} />
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {specialFiltered.length > 0 ? (
                  <div className="border border-slate-200">
                    <div className="px-2.5 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center gap-1.5">
                      <Shield size={12} className="text-slate-500" />
                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        Special permissions
                      </span>
                      <span className="text-[9px] text-slate-400">Users → Edit → app → Special</span>
                    </div>
                    {specialFiltered.map((g) => (
                      <div key={g.app} className="border-b border-slate-100 last:border-0">
                        <div className="px-2.5 py-1 bg-slate-50 text-[11px] font-bold text-slate-700">
                          {g.appLabel}
                          <span className="ml-2 font-normal text-[9px] text-slate-400">{g.where}</span>
                        </div>
                        <table className="w-full text-left">
                          <thead>
                            <tr className="border-b border-slate-100">
                              <th className="px-2.5 py-1 text-[9px] font-bold uppercase text-slate-400 w-[24%]">
                                Special
                              </th>
                              <th className="px-2.5 py-1 text-[9px] font-bold uppercase text-slate-400 w-[28%]">
                                Where
                              </th>
                              <th className="px-2.5 py-1 text-[9px] font-bold uppercase text-slate-400">What</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {g.items.map((i) => (
                              <tr key={i.key} className="hover:bg-slate-50">
                                <td className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-800">{i.label}</td>
                                <td className="px-2.5 py-1.5 text-[11px] text-slate-600">{i.use || "—"}</td>
                                <td className="px-2.5 py-1.5 text-[11px] text-slate-600">{i.desc}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
