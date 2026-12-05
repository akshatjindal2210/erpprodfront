"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useSelector } from "react-redux";
import { ArrowLeft, Calendar, Clock, User, Tag, Flag, CheckCircle2, AlertCircle, Paperclip, MessageSquare, Activity, RefreshCw, Edit2, ChevronRight, Repeat, Shield, TrendingUp,
  Send, X, ChevronDown, CornerUpLeft, GitBranch, ThumbsUp, CheckCheck, AlertTriangle, Share2, Loader2, Lock, XCircle, ClipboardList, Search, Bell, Star,
} from "lucide-react";
import { toast }       from "react-toastify";
import { taskService } from "@/apps/task/lib/services/taskApi";
import { userService } from "@/apps/task/lib/services/userApi";
import TaskModal       from "@/apps/task/modules/tasks/TaskModal";
import RichTextDisplay from "@/apps/task/lib/ui/common/RichTextDisplay";

import { PRIORITY_CONFIG_DETAIL_PAGE, TASK_STATUS_CONFIG } from "@/apps/task/lib/ui/common/Constants";
import { MiniRow, Sk, fmtDt, Badge, TimelineItem, AssignmentChain, AutoTextarea, FilePill, ChatBubble, ForwardModal, ActionModal, SidebarTaskItem, ChatMembers, ActivityLogModal, TaskRatingBadge, } from "./SubPageExtra";
import { formatDateTime, formatDateTimeLocalLabel, toDateTimeLocalInput } from "@/apps/task/lib/helpers/utilHelper";

import { SIDEBAR_TABS, TASK_COLORS } from "@/apps/task/lib/ui/tasks_common_component/TaskConstant"
import { filterSidebarTasks, getTaskColor, SidebarCounts } from "@/apps/task/lib/ui/tasks_common_component/TaskHelper"
import { buildTaskDetailUrl, resolveTaskId } from "@/apps/task/lib/helpers/taskRouteHelper";
import { readReportFilterStateFromSession, buildReportTaskListApiParams, applyReportDisplayTaskFilter } from "@/apps/task/lib/helpers/reportTaskListParams";
import { applyTaskListQuickSearch } from "@/apps/task/lib/helpers/taskListQuickSearch";
import { usePersistedScroll } from "@/apps/task/lib/hooks/usePersistedScroll";
import { uploadAccept } from "@/lib/documents";


function ActionBtn({ onClick, cls, icon: Icon, label, pulse }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ borderRadius: 12 }}
      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-all shadow-sm ${pulse ? "animate-pulse" : ""} ${cls}`}
    >
      <Icon size={12} /><span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function resolveDefaultRightTab(task) {
  if (task?.task_type !== "assigned") return "chat";
  return task?.has_valid_target === true ? "chat" : "detail";
}

const TASK_DT_INPUT = "flex-1 min-w-0 w-full max-w-full max-sm:min-w-full sm:min-w-[11.5rem] box-border rounded-lg border pl-3 pr-10 py-1.5 text-[11px] leading-normal text-slate-700 bg-white outline-none [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-90";

export default function TaskDetailPage() {
  const params = useParams();
  const routeId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const router  = useRouter();
  const searchParams = useSearchParams();
  const report = searchParams.get("report") === "true";
  const initialTaskId = useMemo(() => resolveTaskId(routeId), [routeId]);
  const allTasksCacheKey = `taskDetailAllTasks_${report ? "report" : "normal"}`;
  const [id, setId] = useState(initialTaskId);

  const currentUserId = useSelector((s) => s.auth?.user?.id ?? s.auth?.id ?? null);
  const currentUser   = useSelector((s) => s.auth.user);
  const userRole      = useSelector((s) => s.auth?.role);
  const isSuperAdmin  = userRole === "super_admin";
  const isStaffFullAccess = userRole === "super_admin" || userRole === "admin";

  const [task,        setTask]        = useState(null);
  const [loading,     setLoading]     = useState(true);
  const [editOpen,    setEditOpen]    = useState(false);
  const [rightTab,    setRightTab]    = useState("chat");
  const [showActivity,setShowActivity]= useState(false);
  const [showChain,   setShowChain]   = useState(true);
  const [leftPanelWidth, setLeftPanelWidth] = useState(42);
  const [isResizingPanels, setIsResizingPanels] = useState(false);
  const [users,       setUsers]       = useState([]);
  const [activityModalOpen, setActivityModalOpen] = useState(false);

  const [allTasks,          setAllTasks]          = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = sessionStorage.getItem(`taskDetailAllTasks_${report ? "report" : "normal"}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [sidebarTab,        setSidebarTab]         = useState(() => {
    if (typeof window === "undefined") return "action_required";
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("report") === "true") return "all";
    return sessionStorage.getItem("sidebarTab") || "action_required";
  });
  const [sidebarSearch,     setSidebarSearch]      = useState(() => {
    if (typeof window === "undefined") return "";
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("report") === "true") return sessionStorage.getItem("report_filter_search") || "";
    return sessionStorage.getItem("sidebarSearch") || "";
  });

  const [sidebarCollapsed,  setSidebarCollapsed]   = useState(() =>
    typeof window !== "undefined" ? sessionStorage.getItem("sidebarCollapsed") === "true" : false
  );
  const [mobileSidebar, setMobileSidebar] = useState(false);

  const setSidebarTabPersist       = (v) => { setSidebarTab(v);       sessionStorage.setItem("sidebarTab", v); };
  const setSidebarSearchPersist    = useCallback((v) => {
    setSidebarSearch(v);
    if (typeof window === "undefined") return;
    if (report) sessionStorage.setItem("report_filter_search", v);
    else sessionStorage.setItem("sidebarSearch", v);
  }, [report]);
  const setSidebarCollapsedPersist = (v) => { setSidebarCollapsed(v); sessionStorage.setItem("sidebarCollapsed", String(v)); };

  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading,  setChatLoading]  = useState(false);
  const [chatMsg,      setChatMsg]      = useState("");
  const [chatFiles,    setChatFiles]    = useState([]);
  const [chatSending,  setChatSending]  = useState(false);
  const [replyTo,      setReplyTo]      = useState(null);
  const chatEndRef  = useRef(null);
  const chatFileRef = useRef(null);
  const hasLoadedOnceRef = useRef(false);
  const prevTaskIdRef = useRef(null);

  const [selfNote,       setSelfNote]       = useState("");
  const [selfAtts,       setSelfAtts]       = useState([]);
  const [selfNewFiles,   setSelfNewFiles]   = useState([]);
  const [selfRemove,     setSelfRemove]     = useState([]);
  const [selfSaving,     setSelfSaving]     = useState(false);
  const [selfDirty,      setSelfDirty]      = useState(false);
  const [selfNoteExists, setSelfNoteExists] = useState(false);
  const [selfReminder,   setSelfReminder]   = useState("");
  const [savedReminder,  setSavedReminder]  = useState("");
  const [reminderDirty,  setReminderDirty]  = useState(false);
  const [reminderSaving, setReminderSaving] = useState(false);
  const reminderDirtyRef = useRef(false);
  const [targetDateInput, setTargetDateInput] = useState("");
  const [targetDateSaving, setTargetDateSaving] = useState(false);
  const [autoSaving,     setAutoSaving]     = useState(false);
  const [autoSaveEnabled] = useState(true);
  const selfFileRef = useRef(null);

  const [forwardOpen,   setForwardOpen]   = useState(false);
  const [completeOpen,  setCompleteOpen]  = useState(false);
  const [approveOpen,   setApproveOpen]   = useState(false);
  const [rejectOpen,    setRejectOpen]    = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const mainSplitRef = useRef(null);
  const sidebarListRef = useRef(null);
  const detailScrollRef = useRef(null);

  const fetchTask = useCallback(async () => {
    if (!id) return;
    try {
      const res  = await taskService.getById(id);
      const data = res.data?.data;
      if (!data) { toast.error("Task not found"); setTimeout(() => router.push("/task/dashboard/tasks"), 1000); return; }
      setTask(data);
    } catch { router.push("/task/dashboard/tasks"); }
    finally  {
      setLoading(false);
      hasLoadedOnceRef.current = true;
    }
  }, [id, router]);

  const fetchChat = useCallback(async () => {
    if (!id) return;
    setChatLoading(true);
    try { const res = await taskService.getChat(id); setChatMessages(res.data?.data ?? []); } catch {}
    finally { setChatLoading(false); }
  }, [id]);

  const fetchSelfNote = useCallback(async () => {
    if (!id) return;
    try {
      const res  = await taskService.getSelfNote(id);
      const data = res.data?.data;
      if (data) {
        setSelfNote(data.note ?? "");
        const reminder = toDateTimeLocalInput(data.reminder_at);
        if (!reminderDirtyRef.current) {
          setSelfReminder(reminder);
          setSavedReminder(reminder);
          setReminderDirty(false);
        }
        let atts = data.attachments;
        if (typeof atts === "string") { try { atts = JSON.parse(atts); } catch { atts = []; } }
        setSelfAtts(Array.isArray(atts) ? atts : []);
        setSelfNoteExists(true);
      } else {
        setSelfNote(""); setSelfAtts([]); setSelfNoteExists(false);
        if (!reminderDirtyRef.current) {
          setSelfReminder(""); setSavedReminder(""); setReminderDirty(false);
        }
      }
      setSelfDirty(false); setSelfNewFiles([]); setSelfRemove([]);
    } catch (err) { console.log("fetchSelfNote error:", err); }
  }, [id]);

  const fetchAllTasks = useCallback(async () => {
    try {
      let params;
      let reportFilterState = null;
      if (report) {
        reportFilterState = readReportFilterStateFromSession();
        params = buildReportTaskListApiParams(reportFilterState, currentUser, {
          page: 1,
          limit: 500,
        });
      } else {
        params = {
          limit: 200,
          sortBy: "task_id",
          order: "desc",
          report: false,
        };
      }

      const res = await taskService.getAll(params);
      const raw = res.data?.data?.tasks ?? res.data?.data?.items ?? res.data?.data ?? res.data ?? [];
      let next = Array.isArray(raw) ? raw : [];
      if (report && reportFilterState) {
        next = applyReportDisplayTaskFilter(next, reportFilterState);
        next = applyTaskListQuickSearch(next, reportFilterState.search);
      }
      setAllTasks(next);
      if (typeof window !== "undefined") {
        sessionStorage.setItem(allTasksCacheKey, JSON.stringify(next));
      }
    } catch {
      // Keep existing cached list to avoid blank sidebar flicker.
    }
  }, [report, allTasksCacheKey, currentUser]);

  useEffect(() => {
    if (routeId == null) return;
    if (initialTaskId) return;
    toast.error("Invalid task link");
    router.push("/task/dashboard/tasks");
  }, [initialTaskId, routeId, router]);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await userService.getViews();
      const raw = res.data?.data ?? res.data ?? [];
      setUsers(Array.isArray(raw) ? raw : []);
    } catch {}
  }, []);

  useEffect(() => {
    fetchTask(); fetchChat(); fetchSelfNote();
  }, [fetchTask, fetchChat, fetchSelfNote]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    fetchAllTasks();
  }, [fetchAllTasks]);

  useEffect(() => {
    const taskChanged = prevTaskIdRef.current !== id;
    prevTaskIdRef.current = id;
    if (taskChanged) return;
    if (rightTab === "chat")
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
  }, [chatMessages, rightTab, id]);

  useEffect(() => {
    setId(initialTaskId);
  }, [initialTaskId]);

  const isTaskDone      = task?.status === "completed";
  const isAssignedTask  = task?.task_type === "assigned";
  const isAssigner      = task && Number(task.assigned_by_id)        === Number(currentUserId);
  const isL1            = task && Number(task.first_assigned_to_id) === Number(currentUserId);
  const canSetTargetDate = isAssignedTask && !isTaskDone && task?.can_set_target_date === true;
  const canAdminOverrideTarget = isAssignedTask && !isTaskDone && task?.can_admin_override_target_date === true;
  const hasValidTarget   = task?.has_valid_target === true;
  const isChatLockedByTarget = isAssignedTask && !hasValidTarget && !isAssigner && !isTaskDone;
  /** Assigned To must set target before chat unlocks - highlight Target Date card. */
  const needsTargetFirst = canSetTargetDate && !hasValidTarget && !canAdminOverrideTarget;
  const isCurrentHolder = task && Number(task.current_holder_id)    === Number(currentUserId);
  const isTaskFinalDone = task?.status === "completed";
  /** Completed tasks are read-only for everyone except Super Admin / Admin */
  const isReadOnlyDone  = isTaskDone && !isStaffFullAccess;

  const isAssignmentActive = (a) => a && (a.is_active === 1 || a.is_active === true);
  const currentAssignment = task?.assignment_chain?.find(
    (a) => Number(a.assigned_to_id) === Number(currentUserId)
      && Number(a.assignment_id) === Number(task.current_assignment_id)
  );
  const isUserActive = isAssignmentActive(currentAssignment)
    || (isCurrentHolder && (task?.assignment_chain ?? []).some(
      (a) => Number(a.assigned_to_id) === Number(currentUserId) && isAssignmentActive(a)
    ));
  const canSubUserAction = !isL1 && isCurrentHolder && isUserActive
    && ["in_progress", "pending", "forwarded"].includes(task?.status ?? "");
  const canL1AlwaysAction = isL1 && task?.status !== "creator_pending" && !isTaskFinalDone;

  const canAdminComplete = isSuperAdmin && !isTaskFinalDone && task?.status !== "creator_pending";

  const canForward        = !isTaskFinalDone && task?.task_type !== "self" && (canL1AlwaysAction || canSubUserAction || isSuperAdmin);
  const canComplete       = canL1AlwaysAction || canSubUserAction || canAdminComplete;
  const canL1Approve      = (isL1 || isSuperAdmin) && task?.status === "pending_approval";
  const canL1Reject       = (isL1 || isSuperAdmin) && task?.status === "pending_approval";
  const canAssignerApprove = (isAssigner || isSuperAdmin) && task?.status === "creator_pending";
  const canAssignerReject  = (isAssigner || isSuperAdmin) && task?.status === "creator_pending";

  const sidebarTasks = filterSidebarTasks(allTasks, sidebarTab, sidebarSearch);

  usePersistedScroll(
    sidebarListRef,
    `taskDetailSidebarScroll_${report ? "report" : "normal"}`,
    true
  );

  // When task changes, ensure selected task card is visible in sidebar.
  useEffect(() => {
    const listEl = sidebarListRef.current;
    if (!listEl || !id) return;
    const activeEl = listEl.querySelector(`[data-task-id="${id}"]`);
    if (activeEl) {
      const activeTop = activeEl.offsetTop;
      const activeBottom = activeTop + activeEl.offsetHeight;
      const viewTop = listEl.scrollTop;
      const viewBottom = viewTop + listEl.clientHeight;

      if (activeTop < viewTop) {
        listEl.scrollTop = activeTop;
      } else if (activeBottom > viewBottom) {
        listEl.scrollTop = activeBottom - listEl.clientHeight;
      }
    }
  }, [id, sidebarTasks.length]);

  // Reset right detail panel scroll to top when opening another task.
  useEffect(() => {
    if (!detailScrollRef.current) return;
    detailScrollRef.current.scrollTop = 0;
  }, [id]);

  const defaultTabKey = task && String(task.task_id) === String(id)
    ? `${task.has_valid_target === true}|${task.current_target?.target_at ?? ""}`
    : null;

  useEffect(() => {
    if (!task || defaultTabKey === null) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const apply = () => setRightTab(mq.matches ? resolveDefaultRightTab(task) : "chat");
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, defaultTabKey]);

  const handleSaveSelf = useCallback(async ({ includeReminder = false } = {}) => {
    setSelfSaving(true);
    try {
      const fd = new FormData();
      fd.append("note", selfNote);
      fd.append("reminder_at", includeReminder ? (selfReminder || "") : (savedReminder || ""));
      selfNewFiles.forEach((f) => fd.append("files", f.file));
      /* Per-file attachment remark: Invoice Receiving only */
      if (selfRemove.length > 0) fd.append("remove_files", JSON.stringify(selfRemove));
      await taskService.upsertSelfNote(id, fd);
      await fetchSelfNote();
    } catch { toast.error("Failed to save note"); }
    finally  { setSelfSaving(false); }
  }, [id, selfNote, selfReminder, savedReminder, selfNewFiles, selfRemove, fetchSelfNote]);

  const handleSaveReminder = useCallback(async () => {
    setReminderSaving(true);
    try {
      const fd = new FormData();
      fd.append("note", selfNote);
      fd.append("reminder_at", selfReminder || "");
      selfNewFiles.forEach((f) => fd.append("files", f.file));
      /* Per-file attachment remark: Invoice Receiving only */
      if (selfRemove.length > 0) fd.append("remove_files", JSON.stringify(selfRemove));
      await taskService.upsertSelfNote(id, fd);
      setSavedReminder(selfReminder);
      setReminderDirty(false);
      reminderDirtyRef.current = false;
      toast.success(selfReminder ? "Personal reminder saved" : "Personal reminder cleared");
      await fetchSelfNote();
    } catch {
      toast.error("Failed to save reminder");
    } finally {
      setReminderSaving(false);
    }
  }, [id, selfNote, selfReminder, selfNewFiles, selfRemove, fetchSelfNote]);

  useEffect(() => {
    if (!selfDirty || selfNewFiles.length > 0 || selfRemove.length > 0) return;
    const timer = setTimeout(async () => {
      setAutoSaving(true); await handleSaveSelf(); setAutoSaving(false);
    }, 2000);
    return () => clearTimeout(timer);
  }, [selfNote, selfDirty, handleSaveSelf, selfNewFiles, selfRemove]);

  useEffect(() => {
    reminderDirtyRef.current = reminderDirty;
  }, [reminderDirty]);

  const handleChatSend = async () => {
    if (isReadOnlyDone || isChatLockedByTarget || (!chatMsg.trim() && chatFiles.length === 0)) return;
    setChatSending(true);
    try {
      const fd = new FormData();
      if (chatMsg.trim()) fd.append("message", chatMsg.trim());
      if (replyTo)        fd.append("reply_to_id", replyTo.chat_id);
      chatFiles.forEach((f) => fd.append("files", f.file));
      /* Per-file attachment remark: Invoice Receiving only */
      await taskService.sendChatMessage(id, fd);
      setChatMsg(""); setChatFiles([]); setReplyTo(null);
      await fetchChat();
      await fetchTask();
    } catch { toast.error("Failed to send message"); }
    finally  { setChatSending(false); }
  };

  const handleChatKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleChatSend(); }
  };

  const ALLOWED_FILE_TYPES = ["image/jpeg","image/png","image/jpg","image/gif","image/webp","application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document"];

  const pickFiles = (files, onValid) => {
    const MAX_MB = 10;
    const valid   = files.filter((f) => ALLOWED_FILE_TYPES.includes(f.type) && f.size <= MAX_MB * 1024 * 1024);
    const invalid = files.filter((f) => !ALLOWED_FILE_TYPES.includes(f.type));
    const tooBig  = files.filter((f) => ALLOWED_FILE_TYPES.includes(f.type) && f.size > MAX_MB * 1024 * 1024);
    if (invalid.length > 0) toast.error(`${invalid.length} file(s) rejected - only images & documents allowed`);
    if (tooBig.length  > 0) toast.error(`${tooBig.length} file(s) rejected - max size is ${MAX_MB}MB`);
    if (valid.length   > 0) onValid(valid.map((f) => ({
      file: f,
      name: f.name,
      preview: URL.createObjectURL(f),
      remark: "",
    })));
  };

  const handleChatFilePick = (e) => {
    if (isReadOnlyDone) return;
    pickFiles(Array.from(e.target.files), (mapped) => setChatFiles((p) => [...p, ...mapped]));
    e.target.value = "";
  };

  const removeChatFile = (i) => setChatFiles((p) => {
    const n = [...p]; if (n[i].preview) URL.revokeObjectURL(n[i].preview); n.splice(i, 1); return n;
  });

  const handleDeleteChatMsg = async (chatId) => {
    if (isReadOnlyDone || !confirm("Delete this message?")) return;
    try { await taskService.deleteChatMessage(id, chatId); toast.success("Message deleted"); await fetchChat(); }
    catch { toast.error("Failed to delete"); }
  };

  const handleSelfFilePick = (e) => {
    pickFiles(Array.from(e.target.files), (mapped) => { setSelfNewFiles((p) => [...p, ...mapped]); setSelfDirty(true); });
    e.target.value = "";
  };

  const markSelfRemove = (filePath) => {
    setSelfRemove((p) => [...p, filePath]);
    setSelfAtts((p) => p.filter((a) => a.file_path !== filePath));
    setSelfDirty(true);
  };

  const removeSelfNew = (i) => {
    setSelfNewFiles((p) => { const n = [...p]; if (n[i].preview) URL.revokeObjectURL(n[i].preview); n.splice(i, 1); return n; });
    setSelfDirty(true);
  };

  const withAction = (fn) => async (payload) => {
    setActionLoading(true);
    try { await fn(payload); fetchTask(); fetchAllTasks(); }
    catch (err) { toast.error(err.response?.data?.message || "Failed"); }
    finally { setActionLoading(false); }
  };

  const handleForward  = withAction(async ({ forward_to, note }) => {
    await taskService.forwardTask(id, { forward_to, note });
    toast.success("Task forwarded"); setForwardOpen(false);
  });
  const handleComplete = withAction(async ({ note }) => {
    const res = await taskService.requestCompletion(id, { completion_note: note });
    const msg = res?.data?.message || (isSuperAdmin ? "Task completed" : "Completion requested");
    toast.success(msg);
    setCompleteOpen(false);
  });
  const handleApprove  = withAction(async ({ note, rating }) => {
    if (task?.status === "pending_approval" && canL1Approve) {
      const sub = task.assignment_chain?.find((a) => a.role === "sub_user" && a.is_active && a.completion_requested_at && !a.completion_approved_at);
      if (!sub) throw new Error("No pending sub-user assignment found");
      await taskService.approveSubUser(id, sub.assignment_id, { approval_note: note });
      toast.success("Sub-user approved!");
    } else if (task?.status === "creator_pending" && canAssignerApprove) {
      await taskService.creatorDecision(id, { decision: "approved", approval_note: note, rating });
      toast.success("Task finally approved & completed!");
    }
    setApproveOpen(false);
  });
  const handleReject   = withAction(async ({ note }) => {
    if (task?.status === "pending_approval" && canL1Reject) {
      const sub = task.assignment_chain?.find((a) => a.role === "sub_user" && a.is_active && a.completion_requested_at && !a.completion_approved_at);
      if (!sub) throw new Error("No pending sub-user assignment found");
      await taskService.rejectSubUser(id, sub.assignment_id, { rejection_note: note });
      toast.success("Sub-user request rejected");
    } else if (task?.status === "creator_pending" && canAssignerReject) {
      await taskService.creatorDecision(id, { decision: "rejected", rejection_note: note });
      toast.success("Rejected - task back to In Progress");
    }
    setRejectOpen(false);
  });

  const handleRefreshAll = useCallback(() => {
    fetchTask();
    fetchChat();
    fetchSelfNote();
    fetchAllTasks();
  }, [fetchTask, fetchChat, fetchSelfNote, fetchAllTasks]);

  const handleSetTargetDate = async () => {
    if (!targetDateInput) { toast.error("Please select target date & time"); return; }
    setTargetDateSaving(true);
    try {
      await taskService.setTargetDate(id, { target_at: targetDateInput });
      toast.success("Target date set");
      setTargetDateInput("");
      await fetchTask();
      await fetchAllTasks();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to set target date");
    } finally {
      setTargetDateSaving(false);
    }
  };

  const statusCfg   = TASK_STATUS_CONFIG[task?.status]            ?? {};
  const priorityCfg = PRIORITY_CONFIG_DETAIL_PAGE[task?.priority] ?? {};
  const isRecurring = task?.is_recurring === 1 || task?.is_recurring === true;
  const isOverdue   = task?.due_date && !["completed"].includes(task?.status) && new Date(task.due_date) < new Date();
  const assignChain = task?.assignment_chain ?? [];
  const topActionButtons = [
    canForward && {
      key: "forward",
      onClick: () => setForwardOpen(true),
      icon: Share2,
      label: isL1 ? "L1 Forward" : "Forward",
      cls: "bg-violet-50 border border-violet-200 text-violet-700 hover:bg-violet-100",
      pulse: false,
    },
    canComplete && {
      key: "complete",
      onClick: () => setCompleteOpen(true),
      icon: CheckCircle2,
      label: isSuperAdmin && !isL1 && !canSubUserAction
        ? "Admin Complete"
        : isL1
          ? "L1 Complete"
          : "Complete",
      cls: "bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100",
      pulse: false,
    },
    canL1Approve && {
      key: "l1-approve",
      onClick: () => setApproveOpen(true),
      icon: ThumbsUp,
      label: "L1 Approve",
      cls: "bg-indigo-600 text-white hover:bg-indigo-700",
      pulse: true,
    },
    canL1Reject && {
      key: "l1-reject",
      onClick: () => setRejectOpen(true),
      icon: XCircle,
      label: "L1 Reject",
      cls: "bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100",
      pulse: false,
    },
    canAssignerApprove && {
      key: "assigner-approve",
      onClick: () => setApproveOpen(true),
      icon: ThumbsUp,
      label: "Final Approve",
      cls: "bg-emerald-600 text-white hover:bg-emerald-700",
      pulse: true,
    },
    canAssignerReject && {
      key: "assigner-reject",
      onClick: () => setRejectOpen(true),
      icon: XCircle,
      label: "Final Reject",
      cls: "bg-rose-600 text-white hover:bg-rose-700",
      pulse: false,
    },
  ].filter(Boolean);

  const getCurrentDateTime = () => {
    const n = new Date(); const p = (x) => String(x).padStart(2,"0");
    return `${n.getFullYear()}-${p(n.getMonth()+1)}-${p(n.getDate())}T${p(n.getHours())}:${p(n.getMinutes())}`;
  };

  useEffect(() => {
    if (!isResizingPanels) return;
    const onMouseMove = (e) => {
      if (!mainSplitRef.current) return;
      const rect = mainSplitRef.current.getBoundingClientRect();
      if (!rect.width) return;
      const next = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPanelWidth(Math.max(30, Math.min(65, next)));
    };
    const onMouseUp = () => setIsResizingPanels(false);

    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isResizingPanels]);

  // â”€â”€ Sidebar Content JSX â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const sidebarContentJSX = (
    <div className="flex flex-col h-full overflow-hidden bg-white">
      <div className="px-1.5 pt-1.5 pb-1.5 flex-shrink-0 space-y-1.5 border-b border-slate-200">
        <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-none px-1.5 py-1">
          <Search size={11} className="text-slate-400 flex-shrink-0" />
          <input
            value={sidebarSearch}
            onChange={(e) => setSidebarSearchPersist(e.target.value)}
            placeholder="Search..."
            className="flex-1 bg-transparent text-[11px] text-slate-700 placeholder-slate-400 outline-none min-w-0"
          />
          {sidebarSearch && (
            <button type="button" onClick={() => setSidebarSearchPersist("")} className="text-slate-400 hover:text-slate-600">
              <X size={10} />
            </button>
          )}
        </div>
        <div className="flex gap-0.5">
          {SIDEBAR_TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setSidebarTabPersist(key)}
              className={`flex-1 min-w-0 flex items-center justify-center gap-0.5 px-0.5 py-1 rounded-lg text-[8px] font-bold uppercase tracking-wide transition-all border ${
                sidebarTab === key
                  ? "bg-slate-800 text-white border-slate-800"
                  : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
              }`}
              title={label}
            >
              <Icon size={9} className="opacity-80 shrink-0" />
              <span className="truncate">{label === "Action Required" ? "Action" : label}</span>
            </button>
          ))}
        </div>
      </div>

      <div
        ref={sidebarListRef}
        className="flex-1 overflow-y-auto px-1 py-1 space-y-0.5"
        style={{ scrollbarWidth: "thin", scrollbarColor: "#e2e8f0 transparent" }}
      >
        {sidebarTasks.length === 0 ? (
          <div className="py-8 text-center">
            <ClipboardList size={18} className="mx-auto text-slate-300 mb-1" />
            <p className="text-[10px] text-slate-400">No tasks</p>
          </div>
        ) : (
          sidebarTasks.map((t) => (
            <div key={t.task_id} data-task-id={String(t.task_id)}>
              <SidebarTaskItem
                task={t}
                isActive={String(t.task_id) === String(id)}
                colorData={getTaskColor(t)}
                onClick={() => {
                  const newId = Number(t.task_id);
                  setId(newId);
                  router.push(buildTaskDetailUrl(newId, { report }), { scroll: false });
                  setMobileSidebar(false);
                }}
              />
            </div>
          ))
        )}
      </div>

      {/* Bottom details - count + legend (original) */}
      <div className="flex-shrink-0 px-2 py-1.5 border-t border-slate-200 bg-white space-y-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <p className="text-[10px] text-slate-400 tabular-nums">
            {sidebarTasks.length} task{sidebarTasks.length !== 1 ? "s" : ""}
          </p>
          <SidebarCounts tasks={sidebarTasks} />
        </div>
        <div className="flex flex-wrap gap-x-2 gap-y-1">
          {[
            { key: "approval",     label: "Approval"     },
            { key: "overdue",      label: "Overdue"      },
            { key: "due_today",    label: "Due Today"    },
            { key: "reminder",     label: "Reminder"     },
            { key: "upcoming_due", label: "Upcoming Due" },
            { key: "new_today",    label: "New"          },
            { key: "completed",    label: "Done"         },
          ].map(({ key, label }) => (
            <div key={key} className="flex items-center gap-1">
              <span
                className="w-1.5 h-1.5 rounded-none flex-shrink-0"
                style={{ backgroundColor: TASK_COLORS[key]?.bar }}
              />
              <span className="text-[9px] text-slate-400">{label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const taskDetailInner = !task ? null : (
    <>
                {isAssignedTask && (
                  <div
                    className={`order-1 flex-shrink-0 rounded-none border overflow-hidden shadow-sm ${
                      needsTargetFirst ? "border-amber-300" : "border-sky-200"
                    }`}
                  >
                    <div
                      className={`flex items-center gap-1.5 px-2.5 py-1 border-b ${
                        needsTargetFirst ? "bg-amber-100 border-amber-200" : "bg-sky-50 border-sky-100"
                      }`}
                    >
                      {needsTargetFirst ? (
                        <Lock size={11} className="text-amber-700 shrink-0" />
                      ) : (
                        <Calendar size={11} className="text-sky-600 shrink-0" />
                      )}
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wide ${
                          needsTargetFirst ? "text-amber-800" : "text-sky-700"
                        }`}
                      >
                        Target Date
                      </span>
                      <span
                        className={`text-[10px] truncate ${
                          needsTargetFirst ? "text-amber-700" : "text-sky-600"
                        }`}
                      >
                        {needsTargetFirst ? "Required to unlock chat" : "Planned completion date"}
                      </span>
                    </div>
                    <div className={`flex flex-wrap items-center gap-2 px-2.5 py-1.5 ${needsTargetFirst ? "bg-amber-50/60" : "bg-white"}`}>
                      {!needsTargetFirst && task?.current_target?.target_at && (
                        <span className="text-[11px] font-semibold text-sky-800 tabular-nums">
                          {formatDateTime(task.current_target.target_at)}
                        </span>
                      )}
                      {canSetTargetDate ? (
                        <>
                          <input
                            type="datetime-local"
                            value={targetDateInput}
                            min={getCurrentDateTime()}
                            onChange={(e) => setTargetDateInput(e.target.value)}
                            title="Select target completion date and time"
                            className={`${TASK_DT_INPUT} focus:border-sky-400 ${
                              needsTargetFirst ? "border-amber-300" : "border-sky-200"
                            }`}
                          />
                          <button
                            type="button"
                            onClick={handleSetTargetDate}
                            disabled={targetDateSaving || !targetDateInput}
                            className={`shrink-0 px-2.5 py-1 text-[11px] font-semibold rounded-lg text-white disabled:opacity-40 ${
                              needsTargetFirst ? "bg-amber-600 hover:bg-amber-700" : "bg-sky-600 hover:bg-sky-700"
                            }`}
                          >
                            {targetDateSaving ? "…" : canAdminOverrideTarget ? "Override" : "Save Target"}
                          </button>
                        </>
                      ) : hasValidTarget && isL1 ? (
                        <span className="text-[10px] text-slate-400 ml-auto">Locked until the current target expires</span>
                      ) : null}
                    </div>
                    {(task?.target_dates?.length ?? 0) > 1 && (
                      <details className="px-2.5 pb-1.5 text-[10px] text-slate-400 bg-white border-t border-slate-100">
                        <summary className="cursor-pointer hover:text-slate-600 pt-1">Previous targets ({task.target_dates.length})</summary>
                        <div className="mt-1 space-y-0.5 max-h-20 overflow-y-auto">
                          {task.target_dates.map((td, idx) => (
                            <div key={`${td.target_at}-${idx}`} className="flex justify-between gap-2">
                              <span>{formatDateTime(td.target_at)}</span>
                              <span>{td.is_current ? "Current" : "Past"}</span>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                )}

                {/* 2. Task details */}
                <div className="order-2 flex-shrink-0 bg-white border border-slate-300 rounded-none shadow-sm overflow-hidden">
                  <div className="px-3 py-2 flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50">
                    <Badge config={statusCfg} />
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${priorityCfg.bg} ${priorityCfg.color}`}>
                      <Flag size={9} /> {priorityCfg.label}
                    </span>
                    {isRecurring && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-indigo-50 text-indigo-600 border-indigo-200">
                        <Repeat size={9} /> {task.recurrence_type}
                      </span>
                    )}
                    {isOverdue && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-rose-50 text-rose-600 border-rose-200">
                        <AlertCircle size={9} /> Overdue
                      </span>
                    )}
                    {isAssignedTask && task.rating != null && (
                      <TaskRatingBadge rating={task.rating} />
                    )}
                    <span className="ml-auto text-[10px] text-slate-400 font-mono">#{task.task_id}</span>
                  </div>
                  <div className="px-3 py-3 border-b border-slate-100">
                    <h2 className="text-[15px] font-bold text-slate-900 leading-snug">{task.title}</h2>
                    {task.description ? (
                      <RichTextDisplay value={task.description} className="mt-2" />
                    ) : (
                      <p className="mt-2 text-xs text-slate-400 italic">No description</p>
                    )}
                  </div>
                  <div className="px-3 py-3 bg-slate-50/80">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                      <MiniRow label="Created By" value={task.created_by_name ? `${task.created_by_name}${task.creator_label ? ` (${task.creator_label})` : ""}` : null} icon={<User size={12}/>} />
                      <MiniRow label="Due Date" value={fmtDt(task.due_date)} icon={<Calendar size={12}/>} color={isOverdue ? "text-rose-600 font-bold" : ""} />
                      <MiniRow label="Assigned By" value={task.assigned_by_name} icon={<User size={12}/>} />
                      <MiniRow label="Category" value={task.category_name} icon={<Tag size={12}/>} />
                      <MiniRow label="Assigned To" value={task.current_holder_name || task.first_assigned_to_name} icon={<Shield size={12} />} color="text-indigo-600" />
                      {hasValidTarget && task?.current_target?.target_at ? (
                        <MiniRow label="Target" value={fmtDt(task.current_target.target_at)} icon={<Calendar size={12}/>} color="text-sky-700 font-semibold" />
                      ) : (
                        <MiniRow label="Reminder" value={fmtDt(task.reminder_date ?? task.self_reminder_date)} icon={<Clock size={12}/>} />
                      )}
                      {isAssignedTask && task.rating != null && (
                        <MiniRow label="Rating" value={`${task.rating}/10`} icon={<Star size={12} className="fill-indigo-400 text-indigo-400" />} color="text-indigo-700 font-semibold" />
                      )}
                    </div>
                    <div className="pt-2 mt-2 border-t border-slate-200 flex flex-wrap gap-x-4 gap-y-1">
                      {task.created_at && <span className="text-[10px] text-slate-400">Created {formatDateTime(task.created_at)}</span>}
                      {task.updated_at && <span className="text-[10px] text-slate-400">Updated {formatDateTime(task.updated_at)}</span>}
                      {task.completed_at && <span className="text-[10px] text-emerald-600 font-semibold">Completed {formatDateTime(task.completed_at)}</span>}
                    </div>
                  </div>
                </div>

                {/* 3. Personal Reminder - compact violet bar */}
                <div className="order-3 flex-shrink-0 rounded-none border border-violet-200 overflow-hidden bg-white shadow-sm">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 bg-violet-50 border-b border-violet-100">
                    <Bell size={11} className="text-violet-600 shrink-0" />
                    <span className="text-[10px] font-bold uppercase tracking-wide text-violet-700">
                      Personal Reminder
                    </span>
                    <span className="text-[10px] text-violet-600 truncate">
                      Optional private alert. Does not unlock chat.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5">
                    <input
                      type="datetime-local"
                      value={selfReminder}
                      min={getCurrentDateTime()}
                      onChange={(e) => { setSelfReminder(e.target.value); setReminderDirty(true); }}
                      title="Select a personal reminder date and time"
                      className={`${TASK_DT_INPUT} border-violet-200 focus:border-violet-400`}
                    />
                    {selfReminder ? (
                      <button
                        type="button"
                        onClick={() => { setSelfReminder(""); setReminderDirty(true); }}
                        className="text-[10px] text-rose-500 font-semibold shrink-0 hover:underline"
                      >
                        Clear
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleSaveReminder}
                      disabled={reminderSaving || !reminderDirty}
                      className="shrink-0 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-40"
                    >
                      {reminderSaving ? "…" : "Save Reminder"}
                    </button>
                  </div>
                </div>

                <div className="order-4 flex-shrink-0 bg-white border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
                    <TrendingUp size={13} className="text-emerald-500" />
                    <span className="text-sm font-semibold text-slate-700">Quick Stats</span>
                  </div>
                  <div className="p-3 grid grid-cols-4 gap-2">
                    {[
                      { label: "Messages",    value: chatMessages.length,        color: "text-indigo-600", bg: "bg-indigo-50"  },
                      { label: "Activities",  value: task.task_log?.length ?? 0, color: "text-blue-600",   bg: "bg-blue-50"    },
                      { label: "Chain",       value: assignChain.length,         color: "text-violet-600", bg: "bg-violet-50"  },
                      { label: "Attachments", value: selfAtts.length,            color: "text-amber-600",  bg: "bg-amber-50"   },
                    ].map(({ label, value, color, bg }) => (
                      <div key={label} className={`${bg} rounded-xl p-2 text-center`}>
                        <div className={`text-lg font-bold ${color}`}>{value}</div>
                        <div className="text-[9px] text-slate-400 mt-0.5 leading-tight">{label}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="order-5 flex-shrink-0 bg-white border border-slate-200 shadow-sm overflow-hidden">
                  <button type="button" onClick={() => setShowChain(v => !v)} className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 transition-colors">
                    <div className="flex items-center gap-2">
                      <GitBranch size={13} className="text-violet-500" />
                      <span className="text-sm font-semibold text-slate-700">Assignment Chain</span>
                      {assignChain.length > 0 && (
                        <span className="text-[10px] bg-violet-100 text-violet-600 px-1.5 py-0.5 rounded-full font-semibold">{assignChain.length}</span>
                      )}
                    </div>
                    <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${showChain ? "rotate-180" : ""}`} />
                  </button>
                  {showChain && <div className="border-t border-slate-100 px-4 py-3"><AssignmentChain chain={assignChain} /></div>}
                </div>

                <div className="order-6 flex-shrink-0 bg-white border border-slate-200 shadow-sm overflow-hidden">
                  <div
                    className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer"
                    onClick={() => setShowActivity(v => !v)}
                  >
                    <div className="flex items-center gap-2">
                      <Activity size={13} className="text-blue-500" />
                      <span className="text-sm font-semibold text-slate-700">Activity Log</span>
                      {(task.task_log?.length ?? 0) > 0 && (
                        <span className="text-[10px] bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded-full font-semibold">{task.task_log.length}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {(task.task_log?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setActivityModalOpen(true); }}
                          className="flex items-center gap-1 text-[10px] font-semibold text-blue-600 hover:text-blue-700 px-2 py-1 rounded-lg hover:bg-blue-50 transition-colors"
                        >
                          <Activity size={10} /> View All
                        </button>
                      )}
                      <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${showActivity ? "rotate-180" : ""}`} />
                    </div>
                  </div>
                  {showActivity && (
                    <div className="border-t border-slate-100">
                      <div
                        className="overflow-y-auto px-4 pt-3 pb-4"
                        style={{ maxHeight: 260, scrollbarWidth: "thin", scrollbarColor: "#e2e8f0 transparent" }}
                      >
                        {(task.task_log?.length ?? 0) === 0
                          ? <p className="text-xs text-slate-400 text-center py-3">No activity yet</p>
                          : task.task_log.map((log, i) => (
                              <TimelineItem
                                key={log.activity_id}
                                action={log.action}
                                action_detail={log.action_detail}
                                performedBy={log.performed_by}
                                time={log.action_time}
                                isLast={i === task.task_log.length - 1}
                              />
                            ))}
                      </div>
                    </div>
                  )}
                </div>
    </>
  );

  return (
    <div className="flex overflow-hidden bg-slate-100" style={{ height: "100%" }}>

      {mobileSidebar && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setMobileSidebar(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-60 bg-white flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-2 py-2 border-b border-slate-200 flex-shrink-0">
              <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">{report ? "Report list" : "All Tasks"}</span>
              <button onClick={() => setMobileSidebar(false)} className="p-1 rounded-none text-slate-400 hover:bg-slate-100"><X size={14} /></button>
            </div>
            {sidebarContentJSX}
          </div>
        </div>
      )}

      <div className={`flex-shrink-0 flex-col bg-white border-r border-slate-300 transition-all duration-300 hidden md:flex ${sidebarCollapsed ? "w-9" : "w-60"}`}>
        <div className="h-12 flex items-center justify-between px-3 border-b border-slate-200 flex-shrink-0 bg-white">
          {!sidebarCollapsed && (
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">{report ? "Report" : "Tasks"}</span>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsedPersist(!sidebarCollapsed)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors ml-auto"
            title={sidebarCollapsed ? "Expand list" : "Collapse list"}
          >
            {sidebarCollapsed ? <ChevronRight size={14} /> : <ArrowLeft size={14} />}
          </button>
        </div>
        {!sidebarCollapsed && sidebarContentJSX}
      </div>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Top bar - same h-12 as sidebar Tasks header */}
        <div className="h-12 flex-shrink-0 bg-white border-b border-slate-200 px-3 md:px-5 flex items-center gap-2 z-20 shadow-sm">
          <button onClick={() => router.back()}
            className="p-1.5 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 text-slate-500 transition-all flex-shrink-0">
            <ArrowLeft size={15} />
          </button>
          <button onClick={() => setMobileSidebar(v => !v)}
            className="md:hidden p-1.5 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 text-slate-500 transition-all flex-shrink-0">
            <ClipboardList size={15} />
          </button>
          <div className="flex items-center gap-1 text-xs text-slate-400 min-w-0 flex-1">
            <span className="hidden sm:inline flex-shrink-0">{report ? "Reports" : "Tasks"}</span>
            <ChevronRight size={10} className="hidden sm:inline flex-shrink-0" />
            {loading ? <Sk className="h-4 w-32" /> : <span className="text-slate-600 font-semibold truncate">{task?.title}</span>}
          </div>
          {task && (
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {topActionButtons.map((btn) => (
                <ActionBtn
                  key={btn.key}
                  onClick={btn.onClick}
                  icon={btn.icon}
                  label={btn.label}
                  cls={btn.cls}
                  pulse={btn.pulse}
                />
              ))}
              <div className="w-px h-5 bg-slate-200 mx-0.5" />
              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={loading}
                style={{ borderRadius: 12 }}
                className="p-1.5 bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-500 transition-all"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              </button>
              {((task.task_type === "self" && task.created_by_id === currentUserId) || (task.task_type !== "self" && task.assigned_by_id === currentUserId) || isSuperAdmin) && (
                <button
                  type="button"
                  onClick={() => { if (!(isTaskDone && !isSuperAdmin)) setEditOpen(true); }}
                  disabled={isTaskDone && !isSuperAdmin}
                  style={{ borderRadius: 12 }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-all shadow-sm ${
                    isTaskDone && !isSuperAdmin ? "bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed opacity-60" : "bg-slate-800 text-white hover:bg-slate-900"
                  }`}
                >
                  <Edit2 size={12} /><span className="hidden sm:inline">Edit</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Status banners */}
        <div className="flex-shrink-0">
          {isTaskDone && (
            <div className={`flex items-center gap-3 px-4 py-3 border-b ${isStaffFullAccess ? "bg-amber-50 border-amber-100" : "bg-emerald-50 border-emerald-100"}`}>
              <div className={`p-1 rounded-full ${isStaffFullAccess ? "bg-amber-100" : "bg-emerald-100"}`}>
                <CheckCheck size={14} className={isStaffFullAccess ? "text-amber-600" : "text-emerald-600"} />
              </div>
              <div>
                <p className={`text-[13px] font-bold leading-none mb-1 ${isStaffFullAccess ? "text-amber-900" : "text-emerald-900"}`}>Task Successfully Completed</p>
                <p className={`text-[11px] font-medium ${isStaffFullAccess ? "text-amber-700" : "text-emerald-700"}`}>
                  {isStaffFullAccess
                    ? "Staff can still edit, update details, and send messages on this completed task."
                    : "This record is now read-only. Editing, assignments, and messaging are permanently disabled."}
                </p>
              </div>
            </div>
          )}
          {(task?.status === "pending_approval" || task?.status === "creator_pending") && (
            <div className="flex items-center gap-3 px-4 py-3 bg-amber-50 border-b border-amber-100">
              <div className="p-1 bg-amber-100 rounded-full animate-pulse"><AlertTriangle size={14} className="text-amber-600" /></div>
              <div className="flex-1">
                <p className="text-[13px] font-bold text-amber-900 leading-none mb-1">
                  {task?.status === "creator_pending" ? "Final Approval Required" : "L1 Review Pending"}
                </p>
                <p className="text-[11px] text-amber-700 font-medium leading-tight">
                  {task?.status === "creator_pending"
                    ? "Level-1 has submitted this task for your final closure. Review the work and approve or reject."
                    : "A sub-user has requested task completion. Please verify the submission and take necessary action."}
                </p>
              </div>
            </div>
          )}
        </div>

        <div ref={detailScrollRef} className="flex-1 min-h-0 overflow-hidden px-0 py-2 md:p-3 flex flex-col lg:grid lg:grid-cols-12 gap-0 md:gap-2">
          {loading ? (
            <>
              <div className="col-span-12 lg:col-span-5 space-y-3"><Sk className="h-48 rounded-2xl" /><Sk className="h-32 rounded-2xl" /></div>
              <div className="col-span-12 lg:col-span-7"><Sk className="h-full rounded-2xl" /></div>
            </>
          ) : !task ? (
            <div className="col-span-12 flex items-center justify-center">
              <div className="bg-white rounded-2xl p-12 text-center text-slate-400 shadow-sm">
                <AlertCircle size={32} className="mx-auto mb-2 opacity-30" /><p className="text-sm">Task not found</p>
              </div>
            </div>
          ) : (
            <div ref={mainSplitRef} className="flex-1 min-h-0 flex flex-col lg:flex-row gap-0 lg:gap-2 lg:col-span-12">
              {/* CENTER PANEL - same vertical flow, sharp ERP styling */}
              <div
                className="hidden lg:flex flex-col gap-2 overflow-y-auto min-h-0 pb-1 w-full lg:flex-none lg:min-w-[320px] lg:max-w-[65%]"
                style={{
                  flexBasis: `${leftPanelWidth}%`,
                  scrollbarWidth: "thin",
                  scrollbarColor: "#e2e8f0 transparent",
                }}
              >
                {taskDetailInner}
              </div>
              <div
                onMouseDown={() => setIsResizingPanels(true)}
                className="hidden lg:flex w-2 items-center justify-center cursor-col-resize select-none"
                title="Drag to resize panels"
              >
                <div className={`w-0.5 h-14 rounded-none transition-colors ${isResizingPanels ? "bg-indigo-500" : "bg-slate-300 hover:bg-slate-400"}`} />
              </div>

              {/* RIGHT PANEL */}
              <div className="flex-1 flex flex-col bg-white border border-slate-300 max-lg:border-x-0 rounded-none shadow-sm overflow-hidden min-h-0">
                <div className="flex-shrink-0 border-b border-slate-200 overflow-hidden">
                  <div className="flex items-end px-3 pt-2 pb-0 gap-1 min-w-0 overflow-hidden">
                    <div className="flex gap-0 flex-1 min-w-0 overflow-hidden">
                      {[
                        { id: "detail", label: "Task Detail", icon: ClipboardList, badge: null, mobOnly: true },
                        { id: "chat", label: "Chat", icon: MessageSquare, badge: chatMessages.length > 0 ? chatMessages.length : null },
                        { id: "self", label: "My Note", icon: Lock, badge: null },
                      ].map(({ id: tid, label, icon: Icon, badge, mobOnly }) => (
                        <button key={tid} type="button" onClick={() => setRightTab(tid)}
                          className={`flex items-center justify-center gap-0.5 sm:gap-1 px-1 sm:px-2.5 py-2 rounded-t-xl text-[10px] sm:text-xs font-semibold transition-all border-b-2 -mb-px min-w-0 flex-1 sm:flex-none sm:shrink-0 whitespace-nowrap overflow-hidden ${mobOnly ? "lg:hidden" : ""} ${
                            rightTab === tid ? "border-indigo-600 text-indigo-600 bg-indigo-50/50" : "border-transparent text-slate-400 hover:text-slate-600 hover:bg-slate-50"
                          }`}>
                          <Icon size={12} className="shrink-0" /> <span className="truncate">{label}</span>
                          {badge !== null && <span className={`shrink-0 text-[10px] px-1 sm:px-1.5 rounded-full ${rightTab === tid ? "bg-indigo-100 text-indigo-600" : "bg-slate-200 text-slate-500"}`}>{badge}</span>}
                        </button>
                      ))}
                    </div>
                    <div className={`shrink-0 pb-0.5 ${rightTab !== "chat" ? "lg:hidden" : ""}`}>
                      <ChatMembers taskDetail={task} activeTab={rightTab} />
                    </div>
                  </div>
                </div>

                {rightTab === "detail" && (
                  <div className="lg:hidden flex-1 overflow-y-auto min-h-0 flex flex-col gap-1.5 px-3 py-3 pb-1" style={{ scrollbarWidth: "thin", scrollbarColor: "#e2e8f0 transparent" }}>
                    {taskDetailInner}
                  </div>
                )}

                {rightTab === "chat" && (
                  <div className="flex flex-col flex-1 overflow-hidden min-h-0">
                    <div className="flex-1 overflow-y-auto min-h-0 px-3 py-4 md:px-4"
                      style={{ background: "linear-gradient(180deg,#f8fafc 0%,#f1f5f9 100%)", scrollbarWidth: "thin", scrollbarColor: "#e2e8f0 transparent" }}>
                      {chatLoading ? (
                        <div className="flex items-center justify-center h-full"><Loader2 size={20} className="animate-spin text-slate-300" /></div>
                      ) : chatMessages.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-center">
                          <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center mb-3"><MessageSquare size={22} className="text-slate-300" /></div>
                          <p className="text-sm font-medium text-slate-400">No messages yet</p>
                          <p className="text-xs text-slate-400 mt-1">
                            {isTaskDone
                              ? "This task is completed"
                              : isChatLockedByTarget
                                ? "Waiting for target date. Only Assigned By can message."
                                : "Start the conversation below"}
                          </p>
                        </div>
                      ) : chatMessages.map((msg) => (
                        <ChatBubble key={msg.chat_id} msg={msg} onReply={setReplyTo} onDelete={handleDeleteChatMsg} isTaskDone={isReadOnlyDone} isSuperAdmin={isStaffFullAccess} />
                      ))}
                      <div ref={chatEndRef} />
                    </div>
                    {replyTo && !isReadOnlyDone && !isChatLockedByTarget && (
                      <div className="flex-shrink-0 px-3 py-2 border-t border-indigo-100 bg-indigo-50 flex items-center gap-2">
                        <CornerUpLeft size={12} className="text-indigo-500 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <span className="text-[10px] font-semibold text-indigo-600">{replyTo.sender_name}</span>
                          <p className="text-xs text-indigo-700 truncate italic">{replyTo.message}</p>
                        </div>
                        <button onClick={() => setReplyTo(null)} className="text-indigo-400 hover:text-indigo-600"><X size={13} /></button>
                      </div>
                    )}
                    {chatFiles.length > 0 && !isReadOnlyDone && !isChatLockedByTarget && (
                      <div className="flex-shrink-0 px-3 py-2 border-t border-slate-100 bg-white flex gap-2 overflow-x-auto">
                        {chatFiles.map((f, i) => (
                          <div key={i} className="flex flex-col gap-1 min-w-[140px]">
                            <FilePill
                              file={{ file_name: f.name, preview: f.preview, mime_type: f.file?.type || "", type: f.file?.type || "" }}
                              isNew
                              onRemove={() => removeChatFile(i)}
                            />
                            {/* Per-file attachment remark: Invoice Receiving only */}
                          </div>
                        ))}
                      </div>
                    )}
                    {isReadOnlyDone ? (
                      <div className="flex-shrink-0 px-3 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-center gap-2">
                        <Lock size={13} className="text-slate-400" />
                        <p className="text-xs text-slate-400 font-medium">Chat is locked. This task is completed.</p>
                      </div>
                    ) : isChatLockedByTarget ? (
                      <div className="flex-shrink-0 px-3 py-3 border-t border-sky-100 bg-sky-50 flex items-center justify-center gap-2 text-center">
                        <Lock size={13} className="text-sky-500 flex-shrink-0" />
                        <p className="text-xs text-sky-700 font-medium">Chat is locked until Assigned To sets a Target Date. Only Assigned By can message until then.</p>
                      </div>
                    ) : (
                      <div className="flex-shrink-0 px-3 py-3 border-t border-slate-100 bg-white">
                        <div className="flex items-end gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2 focus-within:border-indigo-300 focus-within:ring-2 focus-within:ring-indigo-100 transition-all">
                          <AutoTextarea value={chatMsg} onChange={(e) => setChatMsg(e.target.value)} onKeyDown={handleChatKey}
                            placeholder={replyTo ? "Write a reply..." : "Type a message... (Enter to send)"}
                            disabled={isReadOnlyDone} />
                          <div className="flex items-center gap-1 flex-shrink-0 pb-0.5">
                            <input ref={chatFileRef} type="file" multiple className="hidden"
                              accept={uploadAccept("task_form")} onChange={handleChatFilePick} />
                            <button
                              type="button"
                              onClick={() => chatFileRef.current?.click()}
                              title="Attach file"
                              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                            >
                              <Paperclip size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={handleChatSend}
                              disabled={chatSending || (!chatMsg.trim() && chatFiles.length === 0)}
                              className="w-8 h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center transition-colors shadow-sm disabled:opacity-40"
                            >
                              {chatSending ? <RefreshCw size={13} className="animate-spin" /> : <Send size={13} />}
                            </button>
                          </div>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1 ml-1">Shift+Enter for a new line. Hover a message to reply or delete.</p>
                      </div>
                    )}
                  </div>
                )}

                {rightTab === "self" && (
                  <div className="flex flex-col flex-1 overflow-hidden min-h-0">
                    <div className="flex-1 overflow-y-auto min-h-0 px-3 py-4 md:p-4 space-y-4"
                      style={{ scrollbarWidth: "thin", scrollbarColor: "#e2e8f0 transparent" }}>
                      <div className="flex items-center gap-2.5 p-3 bg-amber-50 border border-amber-100 rounded-xl">
                        <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center flex-shrink-0">
                          <Lock size={14} className="text-amber-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-amber-800">Private note only you can see this</p>
                          <p className="text-[10px] text-amber-600 mt-0.5">Saved per task for your account only.</p>
                        </div>
                        {autoSaving
                          ? <span className="text-[10px] bg-blue-100 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full font-semibold flex-shrink-0 flex items-center gap-1"><RefreshCw size={8} className="animate-spin" /> Saving...</span>
                          : selfDirty
                            ? <span className="text-[10px] bg-amber-200 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">Unsaved</span>
                            : selfNoteExists
                              ? <span className="text-[10px] bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">Saved</span>
                              : null}
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">Your Note</label>
                          {autoSaveEnabled && <span className="text-[10px] text-slate-400 flex items-center gap-1"><RefreshCw size={8} /> Auto-save on</span>}
                        </div>
                        <textarea value={selfNote} onChange={(e) => { setSelfNote(e.target.value); setSelfDirty(true); }}
                          placeholder="Write your private notes for this task..."
                          className="w-full border rounded-xl px-4 py-3 text-sm text-slate-700 placeholder-slate-400 outline-none transition-all resize-none leading-relaxed bg-amber-50/40 border-amber-200/70 focus:border-amber-300 focus:ring-2 focus:ring-amber-100"
                          style={{ minHeight: 380 }} />
                      </div>
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Paperclip size={12} className="text-slate-400" />
                            <span className="text-xs font-semibold text-slate-600">Attachments ({selfAtts.length + selfNewFiles.length})</span>
                          </div>
                          <>
                            <input ref={selfFileRef} type="file" multiple className="hidden" accept={uploadAccept("task_self_note")} onChange={handleSelfFilePick} />
                            <button onClick={() => selfFileRef.current?.click()}
                              className="flex items-center gap-1 text-[10px] font-semibold text-indigo-600 hover:text-indigo-700 px-2 py-1 rounded-lg hover:bg-indigo-50 transition-colors">
                              <Paperclip size={10} /> Add Files
                            </button>
                          </>
                        </div>
                        {selfAtts.length === 0 && selfNewFiles.length === 0 ? (
                          <div onClick={() => selfFileRef.current?.click()} className="px-4 py-8 text-center cursor-pointer hover:bg-slate-50">
                            <Paperclip size={20} className="mx-auto text-slate-300 mb-2" />
                            <p className="text-xs text-slate-400">Click to attach files</p>
                            <p className="text-[10px] text-slate-300 mt-0.5">Images (JPG, PNG, WEBP) Â· Documents (PDF, DOC, DOCX)</p>
                          </div>
                        ) : (
                          <div className="p-3">
                            {selfAtts.length > 0 && (
                              <div className="mb-3">
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2">Saved Files</p>
                                <div className="flex flex-wrap gap-2">{selfAtts.map((a, i) => <FilePill key={i} file={a} onRemove={() => markSelfRemove(a.file_path)} />)}</div>
                              </div>
                            )}
                            {selfNewFiles.length > 0 && (
                              <div>
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2">Pending Upload</p>
                                <div className="flex flex-wrap gap-2">
                                  {selfNewFiles.map((f, i) => (
                                    <div key={i} className="flex flex-col gap-1 min-w-[140px]">
                                      <FilePill
                                        file={{ file_name: f.name, preview: f.preview, mime_type: f.file?.type || "", type: f.file?.type || "" }}
                                        isNew
                                        onRemove={() => removeSelfNew(i)}
                                      />
                                      {/* Per-file attachment remark: Invoice Receiving only */}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex-shrink-0 px-3 py-3 md:px-4 border-t border-slate-100 bg-white flex items-center justify-between">
                      <p className="text-[10px] text-slate-400">
                        {selfNoteExists ? "Updates saved on server" : "Will create new private note"}
                        {selfNewFiles.length > 0 && ` Â· ${selfNewFiles.length} file(s) pending`}
                        {selfRemove.length > 0   && ` Â· ${selfRemove.length} file(s) to remove`}
                      </p>
                      <button onClick={() => handleSaveSelf()}
                        disabled={selfSaving || (!selfNote.trim() && selfNewFiles.length === 0 && selfRemove.length === 0)}
                        className="flex items-center gap-2 px-4 py-2 bg-amber-500 text-white text-xs font-semibold rounded-xl hover:bg-amber-600 transition-all disabled:opacity-50 shadow-sm">
                        {selfSaving ? <RefreshCw size={12} className="animate-spin" /> : <CheckCircle2 size={12} />} Save Note
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <ForwardModal open={forwardOpen}  onClose={() => setForwardOpen(false)}  onSubmit={handleForward}  loading={actionLoading} users={users} />
      <ActionModal  open={completeOpen} onClose={() => setCompleteOpen(false)} onSubmit={handleComplete} loading={actionLoading} type="complete" />
      <ActionModal  open={approveOpen}  onClose={() => setApproveOpen(false)}  onSubmit={handleApprove}  loading={actionLoading} type="approve" requireRating={task?.status === "creator_pending" && task?.task_type === "assigned"} />
      <ActionModal  open={rejectOpen}   onClose={() => setRejectOpen(false)}   onSubmit={handleReject}   loading={actionLoading} type="reject"  />
      {editOpen && task && !isReadOnlyDone && (
        <TaskModal open={editOpen} onClose={() => setEditOpen(false)} editTask={task}
          onSuccess={() => { setEditOpen(false); fetchTask(); fetchAllTasks(); }}
          taskType={task.task_type === "self" ? "self" : "assigned"} currentUser={currentUser} />
      )}
      <ActivityLogModal open={activityModalOpen} onClose={() => setActivityModalOpen(false)} taskId={task?.task_id} taskTitle={task?.title} taskStatus={task?.status} logs={task?.task_log ?? null} />
    </div>
  );
}

