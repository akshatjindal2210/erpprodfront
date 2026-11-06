"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSelector } from "react-redux";
import { Loader2, Radio } from "lucide-react";
import dayjs from "dayjs";

import { attendanceLogService } from "@/apps/hrms/lib/services/hrms";
import { hrmsEmpCodeCell, hrmsNameCell, hrmsTimeCell } from "@/apps/hrms/lib/columns/hrmsListCells";
import { ROUTES } from "@/apps/hrms/lib/utils/routes";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import { ListPageToolbarBlock } from "@/ui/common/list/listPageToolbarBlock";
import { AppListFooter, ListPageShell, ListPageTableArea, appListFooterFromClientFilter } from "@/ui/common/list/listPageUi";
import { fetchAllListPages } from "@/ui/common/list/clientListSearch";
import DataTable from "@/ui/primitives/DataTable";

/** Auto-refresh interval (ms). Unused while poll below is commented — re-enable both together. */
const POLL_MS = 5000;
const PAGE_SIZE = 1000;

const STATUS_OPTIONS = [
  { label: "All Status", value: "" },
  { label: "In", value: "in" },
  { label: "Out", value: "out" },
];

function isSuperAdmin(user, role) {
  return String(user?.type || role || "").toLowerCase().trim() === "super_admin";
}

function punchLabel(row) {
  return `${row?.status ?? ""} ${row?.event_name ?? ""}`;
}

function isFailedPunch(row) {
  return /fail|mismatch/i.test(punchLabel(row));
}

function isOutStatus(row) {
  return /\bout\b/i.test(punchLabel(row));
}

function isInStatus(row) {
  const s = punchLabel(row);
  return /\bin\b/i.test(s) && !/\bout\b/i.test(s);
}

/** Explicit In/Out when device sends it; else alternate (OK / Face Auth…). */
function punchKind(row, currentState) {
  if (isOutStatus(row)) return "out";
  if (isInStatus(row)) return "in";
  return currentState === "in" ? "out" : "in";
}

function punchTime(row) {
  return row?.event_datetime_display || row?.event_timestamp || "—";
}

function buildLivePeople(punches) {
  const sorted = [...(punches || [])].sort((a, b) =>
    String(a?.event_timestamp || "").localeCompare(String(b?.event_timestamp || ""))
  );
  const map = new Map();

  for (const p of sorted) {
    const code = String(p?.employee_code || "").trim().toUpperCase();
    if (!code || isFailedPunch(p)) continue;

    let row = map.get(code);
    if (!row) {
      row = {
        key: code,
        employee_code: p.employee_code,
        name: p.name || "",
        inTime: null,
        outTime: null,
        state: null,
      };
      map.set(code, row);
    }

    const kind = punchKind(p, row.state);
    const time = punchTime(p);
    row.name = p.name || row.name;

    if (kind === "in") {
      if (row.state === "out" || !row.inTime) row.inTime = time;
      if (row.state === "out") row.outTime = null;
      row.state = "in";
    } else {
      row.outTime = time;
      row.state = "out";
    }
  }

  return [...map.values()].sort((a, b) => {
    if (a.state !== b.state) return a.state === "in" ? -1 : 1;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
}

function liveStatusCell(_, row) {
  const inside = row?.state === "in";
  return (
    <span
      className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-widest border ${
        inside
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : "bg-emerald-50 text-emerald-700 border-emerald-200"
      }`}
    >
      {inside ? "In" : "Out"}
    </span>
  );
}

const HEADERS = [
  ["Emp Code", "employee_code", hrmsEmpCodeCell, { fixed: true, width: "100px", copyValue: (r) => r?.employee_code || "" }],
  ["Name", "name", hrmsNameCell, { width: "180px", copyValue: (r) => r?.name || "" }],
  ["In Time", "inTime", (v) => hrmsTimeCell(v), { width: "150px", copyValue: (r) => r?.inTime || "" }],
  ["Out Time", "outTime", (v) => hrmsTimeCell(v), { width: "150px", copyValue: (r) => r?.outTime || "" }],
  ["Status", "state", liveStatusCell, { width: "90px", copyValue: (r) => (r?.state === "in" ? "In" : "Out") }],
];

export default function AttendanceLivePage() {
  const router = useRouter();
  const authUser = useSelector((s) => s.auth?.user);
  const authRole = useSelector((s) => s.auth?.role);
  const allowed = useMemo(() => isSuperAdmin(authUser, authRole), [authUser, authRole]);

  const today = dayjs().format("YYYY-MM-DD");
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const [punches, setPunches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [selected, setSelected] = useState(null);

  const people = useMemo(() => buildLivePeople(punches), [punches]);

  const filtered = useMemo(() => {
    const q = String(search || "").trim().toLowerCase();
    return people.filter((row) => {
      if (status && row.state !== status) return false;
      if (!q) return true;
      return (
        String(row.employee_code || "").toLowerCase().includes(q) ||
        String(row.name || "").toLowerCase().includes(q)
      );
    });
  }, [people, search, status]);

  const insideCount = people.filter((p) => p.state === "in").length;
  const outCount = people.length - insideCount;
  const selectedRecord = useMemo(
    () => filtered.find((r) => r.key === selected) || null,
    [filtered, selected]
  );

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const filters = {
        from_date: fromDate,
        to_date: toDate,
        fromDate,
        toDate,
      };
      const { data } = await fetchAllListPages(async (page, limit) => {
        const res = await attendanceLogService.list({
          page,
          limit,
          sortBy: "event_timestamp",
          order: "ASC",
          filters,
        });
        const chunk = Array.isArray(res?.data) ? res.data : [];
        const reported = Number(res?.total);
        return { data: chunk, total: Number.isFinite(reported) ? reported : chunk.length };
      }, PAGE_SIZE);
      setPunches(data);
      setUpdatedAt(new Date());
    } catch (err) {
      setError(err?.message || "Failed to load live punches.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    if (!allowed) {
      router.replace(ROUTES.HRMS_DASHBOARD);
      return undefined;
    }
    load();
    // Future auto-refresh — uncomment both lines (uses POLL_MS above)
    // const id = setInterval(() => load({ silent: true }), POLL_MS);
    // return () => clearInterval(id);
    return undefined;
  }, [allowed, load, router]);

  const handleApply = useCallback(
    (data = {}) => {
      setFromDate(data.fromDate || today);
      setToDate(data.toDate || today);
      if (data.status !== undefined) setStatus(String(data.status || ""));
    },
    [today]
  );

  const handleReset = useCallback(() => {
    setFromDate(today);
    setToDate(today);
    setStatus("");
    setSearch("");
  }, [today]);

  const extraFilters = useMemo(
    () => [
      {
        label: "Status",
        key: "status",
        value: status,
        variant: "quick",
        options: STATUS_OPTIONS,
        preserveOrder: true,
      },
    ],
    [status]
  );

  const footerFilter = appListFooterFromClientFilter({
    tempSearch: search || status,
    sourceRows: people,
    filteredRows: filtered,
  });

  if (!allowed) {
    return (
      <ListPageShell>
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        </div>
      </ListPageShell>
    );
  }

  return (
    <ListPageShell>
      <ListPageToolbarBlock
        loading={loading}
        onRefresh={() => load()}
        actions={
          <div className="flex items-center gap-2 min-w-0">
            <Radio size={16} className="text-rose-500 shrink-0" />
            <div className="min-w-0 hidden sm:block">
              <h1 className="text-sm font-bold text-slate-800 leading-tight">Live Attendance</h1>
              <p className="text-[10px] text-slate-500 font-medium truncate">
                In {insideCount} · Out {outCount}
                {updatedAt ? ` · updated ${dayjs(updatedAt).format("HH:mm:ss")}` : ""}
              </p>
            </div>
          </div>
        }
      />

      <ListPageFilterStrip>
        <DateRangeFilter
          fromDate={fromDate}
          toDate={toDate}
          onApply={handleApply}
          onReset={handleReset}
          showSearchButton={false}
          applyExtrasOnChange
          extraFilters={extraFilters}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Code, name…"
          searchLabel="Quick Search"
          searchVariant="quick"
          applyOnSearchEnter={false}
        />
      </ListPageFilterStrip>

      <ListPageTableArea>
        {error ? (
          <div className="p-6 text-center text-[11px] font-bold uppercase tracking-wider text-rose-600">{error}</div>
        ) : (
          <DataTable
            headers={HEADERS}
            data={filtered}
            loading={loading && people.length === 0}
            viewMode="table"
            showSelection
            allowCopy
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(row) => row.key}
            emptyIcon={Radio}
            getRowClassName={(row) =>
              row.state === "in"
                ? "[&_td]:!bg-rose-50/70 [&_td:first-child]:!shadow-[inset_3px_0_0_0_#f43f5e]"
                : "[&_td]:!bg-emerald-50/50 [&_td:first-child]:!shadow-[inset_3px_0_0_0_#10b981]"
            }
            cardConfig={{
              titleKey: "employee_code",
              badgeIndices: [4],
              detailKeys: ["name", "inTime", "outTime"],
              footerKey: "name",
            }}
          />
        )}
      </ListPageTableArea>

      <AppListFooter
        shown={filtered.length}
        total={filtered.length}
        noun="People"
        {...footerFilter}
        extra="Red = still inside · Green = Out · Super Admin"
        selected={selected}
        selectedRecord={selectedRecord}
        selectionLabel={(r) => `${r?.employee_code || "—"} · ${r?.name || "—"}`}
        onClearSelection={() => setSelected(null)}
      />
    </ListPageShell>
  );
}
