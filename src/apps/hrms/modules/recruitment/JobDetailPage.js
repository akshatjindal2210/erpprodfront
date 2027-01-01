"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, AlertCircle, AlertTriangle, ArrowLeft, Briefcase, Building2, Calendar, CheckCheck, CheckCircle2, ChevronDown,
  ChevronRight, ClipboardList, CornerUpLeft, Edit2, Flag, GraduationCap, IndianRupee, Layers, ListChecks, Lock, LockOpen, MapPin,
  BarChart3, Clock, Inbox, Mail, MessageSquare, Phone, Zap, Paperclip, RefreshCw, Search, Send, Trash2, TrendingUp, User, Users, X, XCircle,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "react-toastify";

import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { uploadUrl } from "@/lib/documents";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import RichTextDisplay from "@/apps/task/lib/ui/common/RichTextDisplay";
import { PRIORITY_CONFIG_DETAIL_PAGE } from "@/apps/task/lib/ui/common/Constants";
import {
  AutoTextarea, Badge, ChatBubble, FilePill, MiniRow, SidebarTaskItem, Sk, TimelineItem, fmtDt,
} from "@/apps/task/modules/tasks/SubPageExtra";
import { hrmsPill } from "@/apps/hrms/lib/columns/recruitmentColumns";
import { recruitmentService } from "@/apps/hrms/lib/services/hrms";
import { FILE_ACCEPT, GENDER, SOURCE, STAGE, careersUrl, rupeesLabel } from "@/apps/hrms/lib/recruitmentUtils";
import { ApplicationActions, ApplicationInterviews, ApplicationModals, DocLink, FeedbackForm, useApplication } from "./ApplicationDrawer";

const MAX_CHAT_FILES = 5;
const THIN_SCROLL = { scrollbarWidth: "thin", scrollbarColor: "#e2e8f0 transparent" };

const STATUS_STYLE = {
  pending: { color: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-400", bar: "#fbbf24" },
  published: { color: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-400", bar: "#34d399" },
  rejected: { color: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-400", bar: "#fb7185" },
  closed: { color: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-400", bar: "#cbd5e1" },
};

const SIDEBAR_TABS = [
  { key: "all", label: "All", icon: Layers },
  { key: "pending", label: "Pending", icon: AlertTriangle },
  { key: "published", label: "Published", icon: CheckCircle2 },
  { key: "closed", label: "Closed", icon: Lock },
];

/** Overdue first, then status. */
function jobColor(job) {
  const style = STATUS_STYLE[job.status] || STATUS_STYLE.closed;
  if (job.duestate === "overdue") return { bar: "#fb7185", tag: "Overdue", tagCls: "bg-rose-50 text-rose-700 border-rose-200" };
  return { bar: style.bar, tag: job.statusdisplay, tagCls: style.color };
}

function ActionBtn({ onClick, cls, icon: Icon, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ borderRadius: 12 }}
      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-all shadow-sm ${cls}`}
    >
      <Icon size={12} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function Collapse({ icon: Icon, iconCls, title, count, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex-shrink-0 bg-white border border-slate-200 shadow-sm overflow-hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 transition-colors">
        <div className="flex items-center gap-2">
          <Icon size={13} className={iconCls} />
          <span className="text-sm font-semibold text-slate-700">{title}</span>
          {count > 0 ? <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full font-semibold">{count}</span> : null}
        </div>
        <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? <div className="border-t border-slate-100">{children}</div> : null}
    </div>
  );
}

function JobSidebar({ jobs, activeDocno, onOpen }) {
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("all");
  const listed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter(
      (j) => (tab === "all" || j.status === tab) && (!q || `${j.docno} ${j.slug || ""} ${j.title} ${j.department}`.toLowerCase().includes(q))
    );
  }, [jobs, search, tab]);

  return (
    <div className="flex flex-col h-full overflow-hidden bg-white">
      <div className="px-1.5 pt-1.5 pb-1.5 flex-shrink-0 space-y-1.5 border-b border-slate-200">
        <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-none px-1.5 py-1">
          <Search size={11} className="text-slate-400 flex-shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="flex-1 bg-transparent text-[11px] text-slate-700 placeholder-slate-400 outline-none min-w-0"
          />
          {search ? (
            <button type="button" onClick={() => setSearch("")} className="text-slate-400 hover:text-slate-600"><X size={10} /></button>
          ) : null}
        </div>
        <div className="flex gap-0.5">
          {SIDEBAR_TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              title={label}
              className={`flex-1 min-w-0 flex items-center justify-center gap-0.5 px-0.5 py-1 rounded-lg text-[8px] font-bold uppercase tracking-wide transition-all border ${
                tab === key ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon size={9} className="opacity-80 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-1 py-1 space-y-0.5" style={THIN_SCROLL}>
        {listed.length === 0 ? (
          <div className="py-8 text-center">
            <ClipboardList size={18} className="mx-auto text-slate-300 mb-1" />
            <p className="text-[10px] text-slate-400">No jobs</p>
          </div>
        ) : (
          listed.map((j) => (
            <SidebarTaskItem
              key={j.docno}
              task={{ title: `${j.slug || `#${j.docno}`} ${j.title}`, priority: j.priority === "urgent" ? "high" : j.priority, due_date: j.targetdt }}
              isActive={j.docno === activeDocno}
              colorData={jobColor(j)}
              onClick={() => onOpen(j.docno)}
            />
          ))
        )}
      </div>

      <div className="flex-shrink-0 px-2 py-1.5 border-t border-slate-200 bg-white">
        <p className="text-[10px] text-slate-400 tabular-nums">
          {listed.length} job{listed.length !== 1 ? "s" : ""}
        </p>
      </div>
    </div>
  );
}

/** Active = still being worked on (Selected / Rejected are done). Default filter. Task-style sidebar tabs. */
const ACTIVE_STAGES = ["applied", "shortlisted", "interview"];
/** Chip colours: idle = soft fill; on = solid. */
const STAGE_FILTERS = [
  { key: "active", label: "Active", icon: Zap, match: (s) => ACTIVE_STAGES.includes(s), idle: "bg-sky-50 text-sky-700 border-sky-200", on: "bg-sky-600 text-white border-sky-600" },
  { key: "applied", label: "Applied", icon: Inbox, idle: "bg-slate-50 text-slate-600 border-slate-200", on: "bg-slate-600 text-white border-slate-600" },
  { key: "shortlisted", label: "Shortlist", icon: ListChecks, idle: "bg-indigo-50 text-indigo-700 border-indigo-200", on: "bg-indigo-600 text-white border-indigo-600" },
  { key: "interview", label: "Interview", icon: Users, idle: "bg-violet-50 text-violet-700 border-violet-200", on: "bg-violet-600 text-white border-violet-600" },
  { key: "selected", label: "Selected", icon: CheckCircle2, idle: "bg-emerald-50 text-emerald-700 border-emerald-200", on: "bg-emerald-600 text-white border-emerald-600" },
  { key: "rejected", label: "Rejected", icon: XCircle, idle: "bg-rose-50 text-rose-700 border-rose-200", on: "bg-rose-600 text-white border-rose-600" },
  { key: "all", label: "All", icon: Layers, match: () => true, statsOnly: true, idle: "bg-amber-50 text-amber-700 border-amber-200", on: "bg-amber-600 text-white border-amber-600" },
];
const stageMatch = (key, stage) => {
  const f = STAGE_FILTERS.find((x) => x.key === key);
  return f?.match ? f.match(stage) : stage === key;
};
/** Left bar colour per stage (same idea as task sidebar). */
const STAGE_BAR = { applied: "#94a3b8", shortlisted: "#818cf8", interview: "#a78bfa", selected: "#34d399", rejected: "#fb7185" };
const shortDate = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "");

/** One application row — same look as SidebarTaskItem. */
function AppSidebarItem({ app, isActive, onClick }) {
  const st = STAGE[app.stage];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left rounded-none transition-all border ${
        isActive ? "bg-indigo-50 border-indigo-300" : "bg-white border-transparent hover:bg-slate-50 hover:border-slate-200"
      }`}
    >
      <div className="flex items-stretch gap-0">
        <div className="w-[2px] rounded-none flex-shrink-0 self-stretch" style={{ backgroundColor: isActive ? "#4f46e5" : STAGE_BAR[app.stage] || "#cbd5e1" }} />
        <div className="flex-1 min-w-0 px-1.5 py-1">
          <p className={`text-[10px] font-semibold leading-snug line-clamp-2 ${isActive ? "text-indigo-800" : "text-slate-700"}`}>
            {app.appno || `#${app.docno}`} {app.name}
          </p>
          <div className="flex items-center gap-1 mt-0.5 min-w-0">
            <span className={`text-[8px] font-bold px-1 py-px rounded-none border leading-none truncate max-w-[52%] ${st?.color || ""}`}>{st?.label || app.stage}</span>
            <span className="text-[9px] font-medium text-slate-500 truncate">{app.mobile}</span>
            <span className="text-[9px] ml-auto tabular-nums flex-shrink-0 text-slate-400">{shortDate(app.datec)}</span>
          </div>
        </div>
      </div>
    </button>
  );
}

/** Received / filled + one tile per stage (click = filter). Opened by the sidebar's stats button. */
function AppStats({ applications, stage, onStage, positions, filled }) {
  const count = (key) => applications.filter((a) => stageMatch(key, a.stage)).length;
  const order = ["all", "active", "applied", "shortlisted", "interview", "selected", "rejected"];
  return (
    <div className="border border-slate-200 bg-white">
      <div className="flex items-center justify-between px-1.5 py-1 border-b border-slate-100 text-[9px] text-slate-500">
        <span><b className="text-slate-800 text-[11px]">{applications.length}</b> received</span>
        <span><b className="text-emerald-700 text-[11px]">{filled}</b>/{positions} filled</span>
      </div>
      <div className="grid grid-cols-4 gap-0.5 p-0.5 bg-slate-50">
        {order.map((key) => {
          const f = STAGE_FILTERS.find((x) => x.key === key);
          const on = stage === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onStage(key)}
              title={f.label}
              className={`px-1 py-1.5 text-center border transition-all ${on ? f.on : `${f.idle} hover:brightness-95`}`}
            >
              <div className="text-[12px] font-black leading-none tabular-nums">{count(key)}</div>
              <div className={`text-[7px] font-bold uppercase tracking-wide truncate mt-0.5 ${on ? "text-white/90" : "opacity-80"}`}>{f.label}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** This job's applications (left sidebar). `stage` filter is held by the page so it can pick the first one. */
function AppSidebar({ applications, stage, onStage, activeDocno, onOpen, positions, filled }) {
  const [search, setSearch] = useState("");
  const [showStats, setShowStats] = useState(false);
  const listed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter(
      (a) => stageMatch(stage, a.stage) && (!q || `${a.docno} ${a.appno || ""} ${a.name} ${a.mobile}`.toLowerCase().includes(q))
    );
  }, [applications, search, stage]);
  const stageLabel = STAGE_FILTERS.find((f) => f.key === stage)?.label || stage;

  return (
    <div className="flex flex-col h-full overflow-hidden bg-white">
      <div className="px-1.5 pt-1.5 pb-1.5 flex-shrink-0 space-y-1.5 border-b border-slate-200">
        <div className="flex items-center gap-1">
          <div className="flex-1 flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-none px-1.5 py-1 min-w-0">
            <Search size={11} className="text-slate-400 flex-shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="flex-1 bg-transparent text-[11px] text-slate-700 placeholder-slate-400 outline-none min-w-0"
            />
            {search ? (
              <button type="button" onClick={() => setSearch("")} className="text-slate-400 hover:text-slate-600"><X size={10} /></button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setShowStats((v) => !v)}
            title={showStats ? "Hide stats" : "Show stats"}
            className={`shrink-0 p-1 border rounded-none transition-all ${
              showStats ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-500 border-slate-300 hover:bg-slate-50"
            }`}
          >
            <BarChart3 size={12} />
          </button>
        </div>
        {showStats ? <AppStats applications={applications} stage={stage} onStage={onStage} positions={positions} filled={filled} /> : null}
        <div className="grid grid-cols-3 gap-0.5">
          {STAGE_FILTERS.filter((f) => !f.statsOnly).map(({ key, label, icon: Icon, idle, on }) => (
            <button
              key={key}
              type="button"
              onClick={() => onStage(key)}
              title={label}
              className={`min-w-0 flex items-center justify-center gap-0.5 px-0.5 py-1 rounded-lg text-[8px] font-bold uppercase tracking-wide transition-all border ${
                stage === key ? on : `${idle} hover:brightness-95`
              }`}
            >
              <Icon size={9} className="opacity-80 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-1 py-1 space-y-0.5" style={THIN_SCROLL}>
        {listed.length === 0 ? (
          <div className="py-8 text-center">
            <ClipboardList size={18} className="mx-auto text-slate-300 mb-1" />
            <p className="text-[10px] text-slate-400">No applications</p>
          </div>
        ) : (
          listed.map((a) => <AppSidebarItem key={a.docno} app={a} isActive={a.docno === activeDocno} onClick={() => onOpen(a.docno)} />)
        )}
      </div>

      <div className="flex-shrink-0 px-2 py-1.5 border-t border-slate-200 bg-white">
        <p className="text-[10px] text-slate-400 tabular-nums">
          {listed.length} {stageLabel.toLowerCase()} · {applications.length} total
        </p>
      </div>
    </div>
  );
}

/** Breadcrumb job name with a dropdown (search + task-style rows) to switch the opening. */
function JobSwitcher({ jobs, current, onPick }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (!boxRef.current?.contains(e.target)) setOpen(false);
    };
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const q = search.trim().toLowerCase();
  const listed = jobs.filter((j) => !q || `${j.docno} ${j.slug || ""} ${j.title} ${j.department}`.toLowerCase().includes(q));

  return (
    <div ref={boxRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Switch job opening"
        className={`flex items-center gap-1 min-w-0 px-1.5 py-1 rounded-lg transition-all ${open ? "bg-slate-100" : "hover:bg-slate-50"}`}
      >
        <span className="text-slate-600 font-semibold truncate">{current.title}</span>
        <span className="font-mono text-[10px] text-slate-400 shrink-0">{current.slug || `#${current.docno}`}</span>
        <ChevronDown size={12} className={`text-slate-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div className="absolute left-0 top-full mt-1 w-72 bg-white border border-slate-300 rounded-none shadow-xl z-50 flex flex-col max-h-80">
          <div className="p-1.5 border-b border-slate-200 flex-shrink-0">
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-none px-1.5 py-1">
              <Search size={11} className="text-slate-400 flex-shrink-0" />
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search jobs..."
                className="flex-1 bg-transparent text-[11px] text-slate-700 placeholder-slate-400 outline-none min-w-0"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-1 py-1 space-y-0.5" style={THIN_SCROLL}>
            {listed.length === 0 ? <p className="text-[10px] text-slate-400 text-center py-4">No jobs</p> : null}
            {listed.map((j) => (
              <SidebarTaskItem
                key={j.docno}
                task={{ title: `${j.slug || `#${j.docno}`} ${j.title}`, priority: j.priority === "urgent" ? "high" : j.priority, due_date: j.targetdt }}
                isActive={j.docno === current.docno}
                colorData={jobColor(j)}
                onClick={() => {
                  setOpen(false);
                  if (j.docno !== current.docno) onPick(j.docno);
                }}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One history line (stage change, interview, feedback…) shown between chat messages.
 * Done by a user → chat-style bubble (own on the right). No user (careers page / system) → centered line.
 */
function EventLine({ log, isOwn }) {
  if (!log.userc) {
    return (
      <div className="flex justify-center my-2.5">
        <div className="max-w-[90%] flex items-start gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 shadow-sm">
          <Activity size={11} className="text-indigo-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] text-slate-700 leading-snug break-words">{log.message}</p>
            <p className="text-[9px] text-slate-400 mt-0.5">
              <span className="font-semibold text-indigo-500">{String(log.message || "").includes(`(${SOURCE.website})`) ? SOURCE.website : SOURCE.public}</span> · {formatDateTime(log.datec)}
            </p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={`flex gap-2 mb-4 ${isOwn ? "flex-row-reverse" : "flex-row"}`}>
      <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-[10px] font-bold mt-0.5 shadow-sm ${isOwn ? "bg-indigo-500 text-white" : "bg-slate-200 text-slate-600"}`}>
        {log.userc[0].toUpperCase()}
      </div>
      <div className={`flex flex-col gap-1 max-w-[78%] ${isOwn ? "items-end" : "items-start"}`}>
        <div className={`flex items-center gap-1.5 flex-wrap ${isOwn ? "flex-row-reverse" : ""}`}>
          <span className="text-[10px] font-semibold text-slate-500">{log.userc}</span>
          <span className="text-[10px] text-slate-400">{formatDateTime(log.datec)}</span>
        </div>
        <div
          className={`flex items-start gap-1.5 px-3 py-2 rounded-2xl text-xs leading-relaxed break-words border border-dashed ${
            isOwn ? "bg-indigo-50 border-indigo-300 text-indigo-800 rounded-tr-sm" : "bg-white border-slate-300 text-slate-700 rounded-tl-sm shadow-sm"
          }`}
        >
          <Activity size={11} className="mt-0.5 shrink-0 opacity-70" />
          <span>{log.message}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Discussion box (messages, reply, files). `onSend({ message, replyto }, files)` / `onDelete(chatId)` save and update `chat`.
 * `events` (history lines) are merged with the messages by time.
 */
const NO_EVENTS = [];
function ChatPanel({ chat, events = NO_EVENTS, onSend, onDelete, emptyHint, myName, footer }) {
  // Own history lines go on the right: name from the caller, else from my own messages.
  const me = myName || chat.find((m) => m.is_own)?.sender_name || "";
  const [msg, setMsg] = useState("");
  const [files, setFiles] = useState([]);
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);
  const fileRef = useRef(null);
  const endRef = useRef(null);
  const items = useMemo(
    () =>
      [
        ...chat.map((m) => ({ at: new Date(m.created_at).getTime(), msg: m })),
        ...events.map((h) => ({ at: new Date(h.datec).getTime(), log: h })),
      ].sort((a, b) => a.at - b.at),
    [chat, events]
  );

  const hasFooter = Boolean(footer);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [items.length, hasFooter]);

  function pickFiles(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    setFiles((list) => {
      const next = [...list, ...picked];
      if (next.length > MAX_CHAT_FILES) toast.warning(`Up to ${MAX_CHAT_FILES} files per message.`);
      return next.slice(0, MAX_CHAT_FILES);
    });
  }

  async function send() {
    if (sending || (!msg.trim() && !files.length)) return;
    setSending(true);
    try {
      await onSend({ message: msg.trim(), replyto: replyTo?.chat_id }, files);
      setMsg("");
      setFiles([]);
      setReplyTo(null);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  }

  async function remove(chatId) {
    try {
      await onDelete(chatId);
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <div className="flex flex-col flex-1 overflow-hidden min-h-0">
      <div className="flex-1 overflow-y-auto min-h-0 px-3 py-4 md:px-4" style={{ background: "linear-gradient(180deg,#f8fafc 0%,#f1f5f9 100%)", ...THIN_SCROLL }}>
        {items.length === 0 && !footer ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center mb-3"><MessageSquare size={22} className="text-slate-300" /></div>
            <p className="text-sm font-medium text-slate-400">No messages yet</p>
            <p className="text-xs text-slate-400 mt-1">{emptyHint}</p>
          </div>
        ) : (
          items.map((it) =>
            it.log ? (
              <EventLine key={`log-${it.log.docno}`} log={it.log} isOwn={Boolean(me) && it.log.userc === me} />
            ) : (
              <ChatBubble key={it.msg.chat_id} msg={it.msg} onReply={setReplyTo} onDelete={remove} isTaskDone={false} isSuperAdmin={it.msg.can_delete && !it.msg.is_own} />
            )
          )
        )}
        {footer}
        <div ref={endRef} />
      </div>
      {replyTo ? (
        <div className="flex-shrink-0 px-3 py-2 border-t border-indigo-100 bg-indigo-50 flex items-center gap-2">
          <CornerUpLeft size={12} className="text-indigo-500 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <span className="text-[10px] font-semibold text-indigo-600">{replyTo.sender_name}</span>
            <p className="text-xs text-indigo-700 truncate italic">{replyTo.message}</p>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} className="text-indigo-400 hover:text-indigo-600"><X size={13} /></button>
        </div>
      ) : null}
      {files.length ? (
        <div className="flex-shrink-0 px-3 py-2 border-t border-slate-100 bg-white flex gap-2 overflow-x-auto">
          {files.map((f, i) => (
            <FilePill key={`${f.name}-${i}`} file={{ file_name: f.name, mime_type: f.type, type: f.type }} isNew onRemove={() => setFiles((list) => list.filter((_, j) => j !== i))} />
          ))}
        </div>
      ) : null}
      <div className="flex-shrink-0 px-3 py-3 border-t border-slate-100 bg-white">
        <div className="flex items-end gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2 focus-within:border-indigo-300 focus-within:ring-2 focus-within:ring-indigo-100 transition-all">
          <AutoTextarea
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={replyTo ? "Write a reply..." : "Type a message... (Enter to send)"}
            disabled={sending}
          />
          <div className="flex items-center gap-1 flex-shrink-0 pb-0.5">
            <input ref={fileRef} type="file" multiple className="hidden" accept={FILE_ACCEPT} onChange={pickFiles} />
            <button type="button" onClick={() => fileRef.current?.click()} title="Attach file" className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors">
              <Paperclip size={15} />
            </button>
            <button
              type="button"
              onClick={send}
              disabled={sending || (!msg.trim() && !files.length)}
              className="w-8 h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center transition-colors shadow-sm disabled:opacity-40"
            >
              {sending ? <RefreshCw size={13} className="animate-spin" /> : <Send size={13} />}
            </button>
          </div>
        </div>
        <p className="text-[10px] text-slate-400 mt-1 ml-1">Shift+Enter for a new line. Hover a message to reply or delete.</p>
      </div>
    </div>
  );
}


/**
 * One application's record: team messages + its history (received, accepted, interviews, feedback…) in one timeline.
 * `reloadKey` changes after an action on the candidate, so new history lines show up.
 */
function AppChat({ jobDocno, app, reloadKey, onLoaded, appState, users }) {
  const [thread, setThread] = useState(null);
  const onLoadedRef = useRef(onLoaded);
  useEffect(() => {
    onLoadedRef.current = onLoaded;
  });

  useEffect(() => {
    let live = true;
    recruitmentService
      .getAppThread(jobDocno, app.docno)
      .then((res) => live && setThread(res.data))
      .catch((e) => toast.error(e.message))
      .finally(() => live && onLoadedRef.current?.());
    return () => {
      live = false;
    };
  }, [jobDocno, app.docno, reloadKey]);

  async function send(body, files) {
    const res = await recruitmentService.addChat({ jobdocno: jobDocno, appdocno: app.docno, ...body }, files);
    setThread((t) => ({ ...t, chat: res.data }));
  }

  async function remove(chatId) {
    const res = await recruitmentService.deleteChat(chatId);
    setThread((t) => ({ ...t, chat: res.data }));
  }

  // Interviewer (no manage rights): their pending feedback is filled here in the chat. HR / admin use the side panel.
  const detail = appState?.detail?.application?.docno === app.docno ? appState.detail : null;
  const myName = detail ? (users || []).find((u) => u.username === detail.me)?.name : "";
  const myPending = detail && !detail.rights.manage && detail.application.stage === "interview"
    ? detail.interviews.filter((iv) => !iv.result && iv.interviewer === detail.me)
    : [];
  const footer = myPending.length ? (
    <div className="space-y-3 mt-2">
      {myPending.map((iv) => (
        <div key={iv.docno} className="ml-auto max-w-[92%] rounded-2xl border border-amber-200 bg-amber-50/70 p-3 shadow-sm">
          <div className="flex items-center gap-1.5 flex-wrap">
            <ClipboardList size={12} className="text-amber-600" />
            <span className="text-[11px] font-bold text-amber-900">Your feedback · Round {iv.round}</span>
            <span className="text-[10px] text-amber-700">· {formatDateTime(iv.intdt)} · <span className="capitalize">{iv.mode}</span></span>
          </div>
          <FeedbackForm
            interview={iv}
            onSave={(body) => appState.run(() => recruitmentService.submitFeedback(body), "Feedback saved.")}
          />
        </div>
      ))}
    </div>
  ) : null;

  if (!thread) return <div className="p-4 space-y-3"><Sk className="h-16 rounded-2xl" /><Sk className="h-16 rounded-2xl" /></div>;
  return (
    <ChatPanel
      chat={thread.chat}
      events={thread.history}
      onSend={send}
      onDelete={remove}
      myName={myName}
      footer={footer}
      emptyHint={`Calls, documents, salary talk, decisions about ${app.name} — keep the record here`}
    />
  );
}

/** Like MiniRow, but long values wrap instead of being cut with "…". */
function InfoRow({ label, value, icon, color = "text-slate-600" }) {
  if (!value) return null;
  return (
    <div className="flex flex-col min-w-0">
      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tight leading-none mb-1">{label}</span>
      <div className={`flex items-start gap-1.5 min-w-0 ${color}`}>
        <span className="opacity-70 shrink-0 mt-px">{icon}</span>
        <span className="text-[11px] font-medium break-words min-w-0">{value}</span>
      </div>
    </div>
  );
}

/** Candidate details + Accept / Reject / Select + interviews (schedule, feedback) — task-style cards, no drawer. History is in the chat. */
function CandidatePanel({ appDocno, state, users }) {
  const detail = state.detail?.application?.docno === appDocno ? state.detail : null;
  const app = detail?.application;

  if (!app) {
    return (
      <div className="space-y-2">
        <Sk className="h-48 rounded-none" />
        <Sk className="h-24 rounded-none" />
      </div>
    );
  }

  const st = STAGE[app.stage] || {};
  // Resume is shown at the top of the candidate card, so only the other uploaded files are listed here.
  const files = app.answers.filter((x) => x.type === "file" && x.file).map((x) => x.file);
  const textAnswers = app.answers.filter((x) => x.type !== "file");
  const actionsShown = Boolean(detail.next?.hint) || ["accept", "select", "reject"].some((k) => detail.next?.[k]);

  return (
    <>
      {/* Candidate card (same look as the job details card) */}
      <div className="flex-shrink-0 bg-white border border-slate-300 rounded-none shadow-sm overflow-hidden">
        <div className="px-3 py-2 flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${st.color || ""}`}>{st.label || app.stage}</span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-white text-slate-600 border-slate-200">
            {SOURCE[app.source] || app.source}
          </span>
          {detail.interviews.length ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-violet-50 text-violet-700 border-violet-200">
              {detail.interviews.length} round{detail.interviews.length > 1 ? "s" : ""}
            </span>
          ) : null}
          <span className="ml-auto text-[10px] text-slate-400 font-mono">{app.appno || `#${app.docno}`}</span>
        </div>
        <div className="px-3 py-3 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-bold text-slate-900 leading-snug">{app.name}</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">Applied {formatDateTime(app.datec)} · {app.slug || `Job #${app.jobdocno}`} {app.jobtitle}</p>
            </div>
            {app.resumefile ? (
              <div className="shrink min-w-0 max-w-[45%]" title="Resume the candidate applied with">
                <DocLink file={app.resumefile} />
              </div>
            ) : null}
          </div>
          {app.stage === "rejected" && app.rejreason ? (
            <p className="mt-2 text-[11px] px-2 py-1.5 border border-rose-200 bg-rose-50 text-rose-700">Reject reason: {app.rejreason}</p>
          ) : null}
        </div>
        {actionsShown ? (
          <div className="px-3 py-2 border-b border-slate-100 bg-white">
            <ApplicationActions state={state} compact />
          </div>
        ) : null}
        <div className="px-3 py-3 bg-slate-50/80">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
            <InfoRow label="Mobile" value={app.mobile} icon={<Phone size={12} />} />
            <InfoRow label="Email" value={app.email} icon={<Mail size={12} />} />
            <InfoRow label="Age" value={app.dob ? `${app.age} yrs (${fmtDt(app.dob)})` : ""} icon={<Calendar size={12} />} />
            <InfoRow label="Gender" value={GENDER[app.gender] || app.gender} icon={<User size={12} />} />
            <InfoRow label="City" value={app.city} icon={<MapPin size={12} />} />
            <InfoRow label="Qualification" value={app.qualification} icon={<GraduationCap size={12} />} />
            <InfoRow label="Experience" value={app.expdisplay} icon={<TrendingUp size={12} />} />
            <InfoRow label="Company" value={app.company} icon={<Building2 size={12} />} />
            <InfoRow label="Notice" value={app.notice != null ? `${app.notice} days` : ""} icon={<Clock size={12} />} />
            <InfoRow label="Current CTC (monthly)" value={rupeesLabel(app.cursal)} icon={<IndianRupee size={12} />} />
            <InfoRow label="Expected CTC (monthly)" value={rupeesLabel(app.expsal)} icon={<IndianRupee size={12} />} color="text-indigo-600" />
            <InfoRow label="Filled By" value={app.userc || SOURCE[app.source] || "Careers page"} icon={<CheckCheck size={12} />} />
          </div>
          {app.skills ? (
            <div className="flex flex-wrap gap-1 mt-2.5">
              {app.skills.split(",").map((s) => s.trim()).filter(Boolean).map((s) => (
                <span key={s} className="px-1.5 py-0.5 border border-slate-200 bg-white text-[10px] text-slate-600">{s}</span>
              ))}
            </div>
          ) : null}
          {app.address ? <p className="mt-2 text-[11px] text-slate-600"><span className="font-bold text-slate-400 uppercase text-[9px]">Address</span> {app.address}</p> : null}
          {app.letter ? <p className="mt-2 text-[11px] text-slate-600 whitespace-pre-line"><span className="font-bold text-slate-400 uppercase text-[9px]">Cover letter</span> {app.letter}</p> : null}
          <div className="pt-2 mt-2 border-t border-slate-200 flex flex-wrap gap-x-4 gap-y-1">
            <span className="text-[10px] text-slate-400">Applied {formatDateTime(app.datec)}</span>
            {app.datee ? <span className="text-[10px] text-slate-400">Updated {formatDateTime(app.datee)}</span> : null}
          </div>
        </div>
      </div>

      <Collapse icon={Paperclip} iconCls="text-amber-500" title="Documents & Answers" count={files.length + textAnswers.length} defaultOpen>
        <div className="p-3 space-y-2">
          {files.length ? (
            <div className="flex flex-wrap gap-2">
              {files.map((f) => <DocLink key={f.uuid || f.path} file={f} />)}
            </div>
          ) : !app.resumefile ? (
            <span className="text-xs text-slate-400">Resume not uploaded</span>
          ) : !textAnswers.length ? (
            <span className="text-xs text-slate-400">No other documents</span>
          ) : null}
          {textAnswers.map((x) => (
            <p key={x.key} className="text-[11px] text-slate-700 break-words">
              <span className="font-bold text-slate-400 uppercase text-[9px] mr-1.5">{x.label}</span>{x.value || "—"}
            </p>
          ))}
        </div>
      </Collapse>

      <Collapse icon={Users} iconCls="text-violet-500" title="Interviews" count={detail.interviews.length} defaultOpen>
        <div className="p-3 space-y-2">
          <ApplicationInterviews state={state} users={users} feedbackInChat />
        </div>
      </Collapse>

      <ApplicationModals state={state} />
    </>
  );
}

/** Actions open the same drawers / modals as the jobs list (`actions` from Page.js). */
export default function JobDetailPage({ docno, users, reloadKey, onBack, onOpenJob, actions }) {
  const [detail, setDetail] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [mobileTab, setMobileTab] = useState("detail");
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // Picked application + tab live in the URL (?job=…&app=…&view=job) so a browser refresh opens the same screen.
  const [view, setView] = useState(() => (searchParams.get("view") === "job" ? "job" : "candidate"));
  const [stage, setStage] = useState("active");
  const [selApp, setSelApp] = useState(() => Number(searchParams.get("app")) || null);
  const [chatKey, setChatKey] = useState(0);
  const [chatRefreshing, setChatRefreshing] = useState(false);
  const backRef = useRef(onBack);
  useEffect(() => {
    backRef.current = onBack;
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, list] = await Promise.all([recruitmentService.getJob(docno), recruitmentService.listJobs({ filters: {} })]);
      setDetail(res.data);
      setJobs(list.data);
    } catch (e) {
      toast.error(e.message);
      backRef.current();
    } finally {
      setLoading(false);
    }
  }, [docno]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const chat = detail?.chat || [];

  async function sendJobChat(body, files) {
    const res = await recruitmentService.addChat({ jobdocno: docno, ...body }, files);
    setDetail((d) => ({ ...d, chat: res.data }));
  }

  async function deleteJobChat(chatId) {
    const res = await recruitmentService.deleteChat(chatId);
    setDetail((d) => ({ ...d, chat: res.data }));
  }

  const job = detail?.job;
  const r = job?.rights || {};
  const statusStyle = STATUS_STYLE[job?.status] || STATUS_STYLE.closed;
  const priorityCfg =
    job?.priority === "urgent"
      ? { color: "text-white", bg: "bg-rose-600 border-rose-600" }
      : PRIORITY_CONFIG_DETAIL_PAGE[job?.priority] || PRIORITY_CONFIG_DETAIL_PAGE.low;
  const isOverdue = job?.duestate === "overdue";

  const topActionButtons = job
    ? [
        r.approve && { key: "approve", onClick: () => actions.approve(job), icon: CheckCircle2, label: "Approve", cls: "bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100" },
        r.close && { key: "close", onClick: () => actions.close(job), icon: Lock, label: "Close", cls: "bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100" },
        r.reopen && { key: "reopen", onClick: () => actions.reopen(job), icon: LockOpen, label: "Reopen", cls: "bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100" },
        r.delete && { key: "delete", onClick: () => actions.remove(job), icon: Trash2, label: "Delete", cls: "bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100" },
      ].filter(Boolean)
    : [];

  // Applications of this job (needs Job Applications view). The picked one stays even if the filter hides it.
  const appsAllowed = Boolean(detail?.appsallowed);
  const apps = appsAllowed ? detail.applications : [];
  const activeApp = apps.find((a) => a.docno === selApp) || apps.find((a) => stageMatch(stage, a.stage)) || null;
  const showCandidate = Boolean(activeApp) && view === "candidate";
  const curAppNo = showCandidate ? activeApp.docno : null;

  // One application state for the candidate panel and its chat (feedback can be given in either).
  const appState = useApplication(curAppNo, {
    onChanged: () => {
      if (curAppNo) setSelApp(curAppNo); // stay on this candidate even if the new stage leaves the filter
      setChatKey((k) => k + 1); // new history lines in the chat
      load();
    },
  });
  const resetAppForms = () => {
    appState.setEditingFeedback(null);
    appState.setRejecting(null);
  };

  const syncUrl = (appNo, viewKey) => {
    const p = new URLSearchParams(searchParams.toString());
    if (appNo) p.set("app", String(appNo));
    else p.delete("app");
    if (viewKey === "job") p.set("view", "job");
    else p.delete("view");
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };
  const pickApp = (id) => {
    setMobileSidebar(false);
    if (id !== curAppNo) resetAppForms();
    setSelApp(id);
    setView("candidate");
    setMobileTab("detail");
    syncUrl(id, "candidate");
  };
  const pickStage = (key) => {
    setStage(key);
    resetAppForms();
    setSelApp(null);
    syncUrl(null, view);
  };
  const pickView = (id) => {
    setView(id);
    syncUrl(selApp, id);
  };
  const sidebar = appsAllowed ? (
    <AppSidebar
      applications={apps}
      stage={stage}
      onStage={pickStage}
      activeDocno={activeApp?.docno}
      onOpen={pickApp}
      positions={job?.positions ?? 0}
      filled={job?.filled ?? 0}
    />
  ) : (
    <JobSidebar jobs={jobs} activeDocno={docno} onOpen={(id) => { setMobileSidebar(false); onOpenJob(id); }} />
  );
  const sideTitle = appsAllowed ? `Applications · ${apps.length}` : "Jobs";
  const jobOptions = jobs.some((j) => j.docno === docno) || !job ? jobs : [job, ...jobs];


  const jobDetailInner = job ? (
    <>
      {/* Job details */}
      <div className="flex-shrink-0 bg-white border border-slate-300 rounded-none shadow-sm overflow-hidden">
        <div className="px-3 py-2 flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50">
          <Badge config={{ label: job.statusdisplay, color: statusStyle.color, dot: statusStyle.dot }} />
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${priorityCfg.bg} ${priorityCfg.color}`}>
            <Flag size={9} /> {job.prioritydisplay}
          </span>
          {isOverdue ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-rose-50 text-rose-600 border-rose-200">
              <AlertCircle size={9} /> Overdue
            </span>
          ) : null}
          <span className="ml-auto text-[10px] text-slate-400 font-mono">{job.slug || `#${job.docno}`}</span>
        </div>
        <div className="px-3 py-3 border-b border-slate-100">
          <h2 className="text-[15px] font-bold text-slate-900 leading-snug">{job.title}</h2>
          {job.description ? <RichTextDisplay value={job.description} className="mt-2" /> : <p className="mt-2 text-xs text-slate-400 italic">No job description</p>}
        </div>
        <div className="px-3 py-3 bg-slate-50/80">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
            <MiniRow label="Department" value={job.department} icon={<Building2 size={12} />} />
            <MiniRow label="Location" value={job.location} icon={<MapPin size={12} />} />
            <MiniRow label="Employment" value={`${job.jobtypedisplay} · ${job.openingdisplay}`} icon={<Briefcase size={12} />} />
            <MiniRow label="Positions" value={`${job.filled} filled / ${job.positions}`} icon={<Users size={12} />} color="text-indigo-600" />
            <MiniRow label="Experience" value={job.experiencedisplay} icon={<TrendingUp size={12} />} />
            <MiniRow label="Qualification" value={job.qualification} icon={<GraduationCap size={12} />} />
            <MiniRow label="Salary" value={job.salarydisplay} icon={<IndianRupee size={12} />} />
            <MiniRow label="Target Date" value={`${fmtDt(job.targetdt)} · ${job.duedisplay}`} icon={<Calendar size={12} />} color={isOverdue ? "text-rose-600 font-bold" : ""} />
            <MiniRow label="Created By" value={job.userc} icon={<User size={12} />} />
            <MiniRow label={job.approved ? "Approved By" : "Rejected By"} value={job.usera} icon={<CheckCheck size={12} />} color={job.approved ? "text-emerald-700" : "text-rose-600"} />
          </div>
          {job.skills ? (
            <div className="flex flex-wrap gap-1 mt-2.5">
              {job.skills.split(",").map((s) => s.trim()).filter(Boolean).map((s) => (
                <span key={s} className="px-1.5 py-0.5 border border-slate-200 bg-white text-[10px] text-slate-600">{s}</span>
              ))}
            </div>
          ) : null}
          {job.reason ? <p className="mt-2 text-[11px] text-slate-600"><span className="font-bold text-slate-400 uppercase text-[9px]">Remarks</span> {job.reason}</p> : null}
          <div className="pt-2 mt-2 border-t border-slate-200 flex flex-wrap gap-x-4 gap-y-1">
            {job.datec ? <span className="text-[10px] text-slate-400">Created {formatDateTime(job.datec)}</span> : null}
            {job.datee ? <span className="text-[10px] text-slate-400">Updated {formatDateTime(job.datee)}</span> : null}
            {job.datea ? <span className={`text-[10px] font-semibold ${job.approved ? "text-emerald-600" : "text-rose-600"}`}>{job.approved ? "Approved" : "Rejected"} {formatDateTime(job.datea)}</span> : null}
          </div>
        </div>
      </div>

      {/* Quick stats */}
      <div className="flex-shrink-0 bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
          <TrendingUp size={13} className="text-emerald-500" />
          <span className="text-sm font-semibold text-slate-700">Quick Stats</span>
        </div>
        <div className="p-3 grid grid-cols-4 gap-2">
          {[
            { label: "Messages", value: chat.length, color: "text-indigo-600", bg: "bg-indigo-50" },
            { label: "Applications", value: job.applied, color: "text-blue-600", bg: "bg-blue-50" },
            { label: "Filled", value: `${job.filled}/${job.positions}`, color: "text-violet-600", bg: "bg-violet-50" },
            { label: "Attachments", value: detail.files.length, color: "text-amber-600", bg: "bg-amber-50" },
          ].map(({ label, value, color, bg }) => (
            <div key={label} className={`${bg} rounded-xl p-2 text-center`}>
              <div className={`text-lg font-bold ${color}`}>{value}</div>
              <div className="text-[9px] text-slate-400 mt-0.5 leading-tight">{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Attachments · questions · activity */}
      <Collapse icon={Paperclip} iconCls="text-amber-500" title="Attachments" count={detail.files.length} defaultOpen={detail.files.length > 0}>
        {detail.files.length ? (
          <div className="p-3 flex flex-wrap gap-2">
            {detail.files.map((f) => (
              <FilePreviewLink key={f.uuid} href={uploadUrl(f.path)} fileName={f.name} className="flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50 max-w-full">
                <Paperclip size={11} /> <span className="truncate max-w-[180px]">{f.name}</span>
              </FilePreviewLink>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400 text-center py-3">No attachments</p>
        )}
      </Collapse>

      <Collapse icon={ListChecks} iconCls="text-violet-500" title="Apply Form Questions" count={job.form.length}>
        {job.form.length ? (
          <div className="px-4 py-3 space-y-1 text-[11px] text-slate-700">
            {job.form.map((q, i) => (
              <p key={q.key}>
                <span className="font-bold text-slate-400">{i + 1}.</span> {q.label}
                {q.required ? <span className="text-rose-500"> *</span> : null}
              </p>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400 text-center py-3">No extra questions</p>
        )}
      </Collapse>

      <Collapse icon={Activity} iconCls="text-blue-500" title="Activity Log" count={detail.history.length} defaultOpen>
        <div className="overflow-y-auto px-4 pt-3 pb-4" style={{ maxHeight: 260, ...THIN_SCROLL }}>
          {detail.history.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-3">No activity yet</p>
          ) : (
            detail.history
              .slice()
              .reverse()
              .map((h, i, arr) => <TimelineItem key={h.docno} action={h.message} performedBy={h.userc} time={h.datec} isLast={i === arr.length - 1} />)
          )}
        </div>
      </Collapse>
    </>
  ) : null;

  const viewTabs = activeApp ? (
    <div className="flex-shrink-0 bg-white border border-slate-300 max-lg:border-x-0 rounded-none shadow-sm overflow-hidden">
      <div className="flex items-end px-3 pt-2 pb-0 gap-1 min-w-0 border-b border-slate-200">
        {[
          { id: "candidate", label: "Candidate", icon: User, badge: `#${activeApp.docno}` },
          { id: "job", label: "Job Details", icon: Briefcase, badge: null },
        ].map(({ id, label, icon: Icon, badge }) => (
          <button
            key={id}
            type="button"
            onClick={() => pickView(id)}
            className={`flex items-center justify-center gap-1 px-2.5 py-2 rounded-t-xl text-xs font-semibold transition-all border-b-2 -mb-px min-w-0 shrink-0 whitespace-nowrap ${
              view === id ? "border-indigo-600 text-indigo-600 bg-indigo-50/50" : "border-transparent text-slate-400 hover:text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Icon size={12} className="shrink-0" /> <span className="truncate">{label}</span>
            {badge ? (
              <span className={`shrink-0 text-[10px] px-1.5 rounded-full ${view === id ? "bg-indigo-100 text-indigo-600" : "bg-slate-200 text-slate-500"}`}>{badge}</span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  ) : null;

  return (
    <div className="flex flex-1 h-full min-h-0 overflow-hidden bg-slate-100">
      {mobileSidebar ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setMobileSidebar(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-60 bg-white flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-2 py-2 border-b border-slate-200 flex-shrink-0">
              <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">{sideTitle}</span>
              <button type="button" onClick={() => setMobileSidebar(false)} className="p-1 rounded-none text-slate-400 hover:bg-slate-100"><X size={14} /></button>
            </div>
            {sidebar}
          </div>
        </div>
      ) : null}

      <div className={`flex-shrink-0 flex-col bg-white border-r border-slate-300 transition-all duration-300 hidden md:flex ${sidebarCollapsed ? "w-9" : "w-60"}`}>
        <div className="h-12 flex items-center justify-between px-3 border-b border-slate-200 flex-shrink-0 bg-white">
          {!sidebarCollapsed ? <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">{sideTitle}</span> : null}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors ml-auto"
            title={sidebarCollapsed ? "Expand list" : "Collapse list"}
          >
            {sidebarCollapsed ? <ChevronRight size={14} /> : <ArrowLeft size={14} />}
          </button>
        </div>
        {!sidebarCollapsed ? sidebar : null}
      </div>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Top bar: job picker switches the opening (and its applications) */}
        <div className="h-12 flex-shrink-0 bg-white border-b border-slate-200 px-3 md:px-5 flex items-center gap-2 z-20 shadow-sm">
          <button type="button" onClick={onBack} title="Back to jobs" className="p-1.5 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 text-slate-500 transition-all flex-shrink-0">
            <ArrowLeft size={15} />
          </button>
          <button type="button" onClick={() => setMobileSidebar((v) => !v)} className="md:hidden p-1.5 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 text-slate-500 transition-all flex-shrink-0">
            <ClipboardList size={15} />
          </button>
          <div className="flex items-center gap-1 text-xs text-slate-400 min-w-0 flex-1">
            <button type="button" onClick={onBack} className="hidden sm:inline flex-shrink-0 hover:text-slate-600">Jobs</button>
            <ChevronRight size={10} className="hidden sm:inline flex-shrink-0" />
            {!job ? <Sk className="h-4 w-32" /> : <JobSwitcher jobs={jobOptions} current={job} onPick={onOpenJob} />}
          </div>
          {job ? (
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {topActionButtons.map((btn) => (
                <ActionBtn key={btn.key} onClick={btn.onClick} icon={btn.icon} label={btn.label} cls={btn.cls} />
              ))}
              <div className="w-px h-5 bg-slate-200 mx-0.5" />
              <button
                type="button"
                onClick={load}
                disabled={loading}
                title="Refresh"
                style={{ borderRadius: 12 }}
                className="p-1.5 bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-500 transition-all"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              </button>
              {r.edit ? (
                <button
                  type="button"
                  onClick={() => actions.edit(job)}
                  style={{ borderRadius: 12 }}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-all shadow-sm bg-slate-800 text-white hover:bg-slate-900"
                >
                  <Edit2 size={12} />
                  <span className="hidden sm:inline">Edit</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Status banners */}
        <div className="flex-shrink-0">
          {job?.status === "pending" ? (
            <div className="flex items-center gap-3 px-4 py-3 bg-amber-50 border-b border-amber-100">
              <div className="p-1 bg-amber-100 rounded-full animate-pulse"><AlertTriangle size={14} className="text-amber-600" /></div>
              <div className="flex-1">
                <p className="text-[13px] font-bold text-amber-900 leading-none mb-1">Approval Pending</p>
                <p className="text-[11px] text-amber-700 font-medium leading-tight">Approve publishes the job on the careers page. It can be edited only until it is approved.</p>
              </div>
            </div>
          ) : null}
          {job?.status === "rejected" ? (
            <div className="flex items-center gap-3 px-4 py-3 bg-rose-50 border-b border-rose-100">
              <div className="p-1 bg-rose-100 rounded-full"><XCircle size={14} className="text-rose-600" /></div>
              <div className="flex-1">
                <p className="text-[13px] font-bold text-rose-900 leading-none mb-1">Rejected{job.usera ? ` by ${job.usera}` : ""}</p>
                <p className="text-[11px] text-rose-700 font-medium leading-tight">{job.remark || "Edit the job and save to send it for approval again."}</p>
              </div>
            </div>
          ) : null}
          {job?.status === "closed" ? (
            <div className="flex items-center gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200">
              <div className="p-1 rounded-full bg-slate-200"><Lock size={14} className="text-slate-600" /></div>
              <div>
                <p className="text-[13px] font-bold leading-none mb-1 text-slate-900">Job Closed</p>
                <p className="text-[11px] font-medium text-slate-600">Not on the careers page and takes no new applications. Reopen to put it back (same link).</p>
              </div>
            </div>
          ) : null}
          {job?.status === "published" && job.slug && careersUrl(job.slug, job.careersbase) ? (
            <div className="flex items-center gap-3 px-4 py-2 bg-sky-50 border-b border-sky-100">
              <CheckCircle2 size={14} className="text-sky-600 shrink-0" />
              <a href={careersUrl(job.slug, job.careersbase)} target="_blank" rel="noreferrer" className="text-[11px] font-semibold text-sky-800 hover:underline truncate">
                {job.slug}{careersUrl(job.slug, job.careersbase) ? ` · ${careersUrl(job.slug, job.careersbase)}` : ""}
              </a>
            </div>
          ) : null}
        </div>

        {/* Mobile: one panel at a time */}
        {detail ? (
          <div className="lg:hidden flex-shrink-0 flex bg-white border-b border-slate-200">
            {[
              { id: "detail", label: showCandidate ? "Candidate" : "Job Details", icon: ClipboardList },
              { id: "chat", label: "Chat", icon: MessageSquare },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMobileTab(id)}
                className={`flex-1 flex items-center justify-center gap-1 py-2 text-xs font-semibold border-b-2 transition-all ${
                  mobileTab === id ? "border-indigo-600 text-indigo-600 bg-indigo-50/50" : "border-transparent text-slate-400 hover:bg-slate-50"
                }`}
              >
                <Icon size={12} /> {label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="flex-1 min-h-0 overflow-hidden px-0 py-2 md:p-3 flex flex-col lg:flex-row gap-0 lg:gap-2">
          {!detail ? (
            <>
              <div className="lg:w-[52%] space-y-2"><Sk className="h-48 rounded-none" /><Sk className="h-32 rounded-none" /></div>
              <div className="flex-1"><Sk className="h-full rounded-none" /></div>
            </>
          ) : (
            <>
              {/* Middle: candidate (default when the job has applications) or job details */}
              <div className={`${mobileTab === "detail" ? "flex" : "hidden"} lg:flex flex-col min-h-0 flex-1 lg:flex-none lg:w-[52%] lg:min-w-[360px]`}>
                {viewTabs}
                <div className={`flex-1 flex flex-col gap-2 overflow-y-auto min-h-0 pb-1 max-lg:px-3 ${viewTabs ? "pt-2" : ""}`} style={THIN_SCROLL}>
                  {showCandidate ? (
                    <CandidatePanel key={activeApp.docno} appDocno={activeApp.docno} state={appState} users={users} />
                  ) : (
                    jobDetailInner
                  )}
                </div>
              </div>

              {/* Right: chat of the picked candidate, or the job's chat */}
              <div className={`${mobileTab === "chat" ? "flex" : "hidden"} lg:flex flex-1 flex-col bg-white border border-slate-300 max-lg:border-x-0 rounded-none shadow-sm overflow-hidden min-h-0`}>
                <div className="flex-shrink-0 px-3 py-2 border-b border-slate-200 bg-white flex items-center gap-2.5 min-w-0">
                  {showCandidate ? (
                    <span className={`w-8 h-8 shrink-0 rounded-full border text-xs font-black flex items-center justify-center ${STAGE[activeApp.stage]?.color || "bg-slate-50 text-slate-600 border-slate-200"}`}>
                      {String(activeApp.name || "?").charAt(0).toUpperCase()}
                    </span>
                  ) : (
                    <span className="w-8 h-8 shrink-0 rounded-full border border-indigo-100 bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <MessageSquare size={14} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold text-slate-800 truncate" title={showCandidate ? activeApp.name : job.title}>
                      {showCandidate ? activeApp.name : "Job Chat"}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {showCandidate
                        ? `${activeApp.appno || `#${activeApp.docno}`} · ${STAGE[activeApp.stage]?.label || activeApp.stage} · ${activeApp.mobile}`
                        : `Team discussion on ${job.slug || `#${job.docno}`} ${job.title}`}
                    </p>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full border border-indigo-100 bg-indigo-50 text-[10px] font-semibold text-indigo-600 whitespace-nowrap">
                    {showCandidate ? <Activity size={10} /> : <MessageSquare size={10} />}
                    {showCandidate ? "Chat & History" : `${chat.length} message${chat.length === 1 ? "" : "s"}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (showCandidate) {
                        setChatRefreshing(true);
                        appState.reloadAll(); // candidate + its chat + job, so a feedback given meanwhile shows up
                      } else {
                        load();
                      }
                    }}
                    disabled={showCandidate ? chatRefreshing : loading}
                    title="Refresh chat"
                    style={{ borderRadius: 12 }}
                    className="shrink-0 p-1.5 bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-500 transition-all disabled:opacity-60"
                  >
                    <RefreshCw size={12} className={(showCandidate ? chatRefreshing : loading) ? "animate-spin" : ""} />
                  </button>
                </div>
                {showCandidate ? (
                  <AppChat
                    key={activeApp.docno}
                    jobDocno={docno}
                    app={activeApp}
                    reloadKey={chatKey}
                    onLoaded={() => setChatRefreshing(false)}
                    appState={appState}
                    users={users}
                  />
                ) : (
                  <ChatPanel chat={chat} onSend={sendJobChat} onDelete={deleteJobChat} emptyHint="Requirement notes, JD changes — start the conversation below" />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
