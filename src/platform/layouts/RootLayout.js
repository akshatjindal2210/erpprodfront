"use client";
import { useState, useMemo } from "react";
import Sidebar from "./Sidebar"; 
import Navbar from "./Navbar";
import { THEME_CONFIG } from "@/config/theme";
import { useSelector } from "react-redux";
import { selectUser, selectPermissions, selectRole } from "@/platform/store/slices/authSlice";
import { usePathname } from "next/navigation";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { ShieldAlert, Lock } from "lucide-react";
import { APP_SHELL, isPortalShell, isTaskShell } from "@/config/appsRegistry";
import { resolveShellBrand, resolveShellNavRegistry, ALL_SHELL_NAV_REGISTRIES } from "@/config/shellNav";
import { ROUTES } from "@/config/routes";
import { useEscapeKey } from "@/platform/hooks/system/useEscapeKey";
import QuickLaunchDialog from "@/platform/components/QuickLaunchDialog";

export default function RootLayout({ children, shell = APP_SHELL.IMS }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEscapeKey(() => setSidebarOpen(false), sidebarOpen);
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("sidebarCollapsed") === "true";
    }
    return false;
  });
  const userData = useSelector(selectUser);
  const role = useSelector(selectRole);
  const permissions = useSelector(selectPermissions);
  const pathname = usePathname();
  const canAccess = useCanAccess();
  const isPortal = isPortalShell(shell, pathname);
  const isTask = isTaskShell(shell, pathname);
  const hideNav = isPortal || shell === APP_SHELL.STANDALONE;
  // Show Quick Access on all shells; each link still filtered by view permission.
  const hideQuickLinks = false;
  const sidebarNav = useMemo(
    () => resolveShellNavRegistry(shell, { role, userData }),
    [shell, role, userData]
  );
  const sidebarBrand = resolveShellBrand(shell);
  const accessState = useMemo(() => {
    // 1. Find the module associated with current path
    let currentModule = null;
    let requiredRoles = null;
    const findModule = (items) => {
      for (const item of items) {
        if (item.href === pathname) {
          currentModule = item.module;
          requiredRoles = item.roles;
          return;
        }
        if (item.subItems) {
          const sub = item.subItems.find(s => s.href === pathname);
          if (sub) {
            currentModule = sub.module;
            requiredRoles = sub.roles;
            return;
          }
        }
      }
    };
    for (const registry of ALL_SHELL_NAV_REGISTRIES) {
      findModule(registry);
    }

    // Task app: RouteGuard + feature map own access. Do not block with portal
    // module canAccess here — that was causing CL Verification / module pages
    // to show as inaccessible (and soft-nav looked like "not found").
    if (isTask) {
      return { hasPageAccess: true, moduleDeactivated: false };
    }

    // 1.1 Check role restriction if any
    if (requiredRoles && !requiredRoles.includes(role?.toLowerCase()) && !requiredRoles.includes(role)) {
      return { hasPageAccess: false, moduleDeactivated: false };
    }

    // 2. If no module found, it's a public/unknown page (like Dashboard)
    if (!currentModule) return { hasPageAccess: true, moduleDeactivated: false };

    // 3. Gate layout by permission (same Access Restricted page for IMS / Settings / Task).
    // Deactivated module pages should still open and show deactivated messaging in-page.
    const access = canAccess(currentModule, "view");
    const hasPageAccess = access.allowed;
    const perm = permissions?.find((p) => p.module_name === currentModule);
    const statusCandidate = perm?.module_is_active;
    const moduleDeactivated =
      statusCandidate !== undefined &&
      statusCandidate !== null &&
      !(
        statusCandidate === true ||
        statusCandidate === 1 ||
        String(statusCandidate).trim().toLowerCase() === "true" ||
        String(statusCandidate).trim().toLowerCase() === "1" ||
        String(statusCandidate).trim().toLowerCase() === "active"
      );

    return { hasPageAccess, moduleDeactivated };
  }, [pathname, canAccess, permissions, role, isTask]);

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const newState = !prev;
      localStorage.setItem("sidebarCollapsed", newState.toString());
      return newState;
    });
  };

  const contentMargin = collapsed ? "md:ml-14" : "md:ml-56";

  // Full-bleed only on dashboard home widgets — list pages under /…/dashboard/… keep outer padding.
  const isDashboardHome =
    pathname === "/home" ||
    pathname === "/ims/dashboard" ||
    pathname === "/task/dashboard" ||
    pathname === "/rmstore/dashboard" ||
    pathname === "/hrms/dashboard" ||
    pathname === "/purchase/dashboard" ||
    pathname === "/production/dashboard" ||
    pathname === "/engineering/dashboard" ||
    pathname === "/crm/dashboard" ||
    pathname === "/settings/dashboard" ||
    pathname === "/settings/dashboard-builder";

  return (
    <div className={`imp-panel-no-select flex h-screen ${THEME_CONFIG.sidebarBg} overflow-hidden font-sans`}>
      <Sidebar
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        collapsed={collapsed}
        toggleCollapsed={handleToggleCollapse}
        hideNav={hideNav}
        navRegistry={sidebarNav}
        brandLabel={sidebarBrand}
      />

      <div className={`flex flex-col flex-1 min-w-0 transition-all duration-300 ml-0 ${contentMargin}`}>
        <Navbar
          setSidebarOpen={setSidebarOpen}
          collapsed={collapsed}
          hideQuickLinks={hideQuickLinks}
          hideSearch={false}
          whoAmi={{ name: userData?.name || "JFL Admin", email: userData?.email || "admin@jfl-dynamics.io" }}
        />

        <main className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#f0f4f8]">
          <div className="w-full flex-1 flex flex-col min-h-0 overflow-hidden bg-[#f0f4f8]">
            <div className={`mx-auto flex-1 flex flex-col min-h-0 w-full min-w-0 overflow-x-hidden ${
              isDashboardHome ? "overflow-y-auto p-0" : "overflow-hidden p-2"
            }`}>
              {accessState?.hasPageAccess ? (
                children
              ) : (
                <div className="flex flex-col items-center justify-center min-h-[80vh] text-center px-4">
                  <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mb-6 border-2 border-dashed border-rose-200 animate-pulse">
                    <Lock size={40} className="text-rose-500" />
                  </div>
                  <h1 className="text-2xl font-black text-slate-800 uppercase tracking-tight mb-2">Access Restricted</h1>
                  <p className="text-slate-500 text-sm max-w-md leading-relaxed mb-8">
                    You do not have the required permissions to view this module. Please contact authorized personnel for access.
                  </p>
                  <button 
                    onClick={() => { window.location.href = ROUTES.HOME; }}
                    className="px-8 py-3 bg-indigo-600 text-white rounded-xl font-bold text-xs uppercase tracking-widest shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all active:scale-95 flex items-center gap-2"
                  >
                    <ShieldAlert size={16} />
                    Back to Dashboard
                  </button>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[115] md:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Global Ctrl/Cmd+K quick launch — one instance mounted on every shell. */}
      <QuickLaunchDialog />
    </div>
  );
}
