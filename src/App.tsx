import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  LayoutDashboard,
  Shield,
  RefreshCw,
  AlertOctagon,
  AlertTriangle,
  HelpCircle,
  Clock,
  Settings,
  ChevronRight,
  ChevronDown,
  Check,
  Download,
  BrainCircuit,
  LogOut,
  CheckCircle2,
  XCircle,
  ArrowDown,
  Menu,
  X as CloseIcon,
  Search,
  X,
  Sun,
  Moon,
  Layers,
  BarChart as BarChartIcon,
  LineChart as LineChartIcon,
  Filter,
  Calendar,
  Archive,
  Tag,
  ArrowRight,
  ClipboardList,
  Bell,
  BellOff,
  BellRing,
  MessageCircle,
  User,
  Send,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { GoogleGenAI } from "@google/genai";
import { JiraConfig, JiraIssue, CarryOverData, Sprint } from "./types/jira";
import {
  testConnection,
  searchIssues,
  getChangelog,
  updateIssue,
  moveIssueToSprint,
  moveIssueToBacklog,
  addIssueComment,
} from "./lib/jira";
import QwenAnalysis from "./components/QwenAnalysis";
import ChatBubble from "./components/ChatBubble";
import ChatAssistant from "./components/ChatAssistant";
import { SprintPlanning } from "./components/SprintPlanning";
import { TicketAnalysis, StickyIssueCard } from "./components/TicketAnalysis";
import { PiPlanningAnalysis } from "./components/PiPlanningAnalysis";
import { RejectionAnalysis } from "./components/RejectionAnalysis";
import { SprintsAnalysis } from "./components/SprintsAnalysis";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  ScatterChart,
  Scatter,
  ZAxis,
} from "recharts";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import axios from "axios";

// Utility for Tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Utility for ticket links
function getJiraLink(baseUrl: string, key: string) {
  const cleanUrl = baseUrl.replace(/\/$/, "");
  return `${cleanUrl}/browse/${key}`;
}

function getRelativeTime(dateStr: string) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  const diffInDays = Math.floor(diffInSeconds / 86400);

  if (diffInDays === 0) return "Today";
  if (diffInDays === 1) return "Yesterday";
  return `${diffInDays} days ago`;
}

const STATUS_COLORS: Record<string, string> = {
  "To Do": "#94A3B8",
  Backlog: "#64748B",
  "In Progress": "#3B82F6",
  Done: "#10B981",
  Resolved: "#34D399",
  Closed: "#059669",
  Rejected: "#EF4444",
  Reopened: "#F59E0B",
  "Waiting for Customer Validation": "#8B5CF6",
};

const getStatusColor = (status: string, index: number) => {
  return STATUS_COLORS[status] || `hsl(${(index * 137.5) % 360}, 70%, 50%)`;
};

interface IssueRowProps {
  issue: JiraIssue;
  feedback: {
    notes: any[];
    isBlocked: boolean;
    rootCause?: string;
    actionPlan?: string;
    rootCauseLastSaved?: string;
    actionPlanLastSaved?: string;
    timezone?: string;
    history?: any[];
    actionStatus?: string;
  };
  updateFeedback: (updates: any) => void;
  jiraUrl: string;
  q2Labels: string[];
  onMoveBacklog: (id: string, comment: string) => void;
  isDarkTheme?: boolean;
}

const IssueExplorerRow: React.FC<IssueRowProps> = ({
  issue,
  feedback,
  updateFeedback,
  jiraUrl,
  q2Labels,
  onMoveBacklog,
  isDarkTheme = true,
}) => {
  const [newNote, setNewNote] = useState("");
  const [isExpandingBacklog, setIsExpandingBacklog] = useState(false);
  const [backlogComment, setBacklogComment] = useState("");
  const [isAnalysisExpanded, setIsAnalysisExpanded] = useState(false);

  const addNote = () => {
    if (!newNote.trim()) return;

  let currentUsername = "ahleeemdabbous3";    
  try {
      const saved = localStorage.getItem("jira_config");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.email) {
          currentUsername = parsed.email.split("@")[0].toLowerCase();
        }
      }
    } catch (e) {}

    const note = {
      id: Math.random().toString(36).substr(2, 9),
      text: newNote.trim(),
      date: new Date().toLocaleString(),
      username: currentUsername,
    };
    updateFeedback({ notes: [...(feedback.notes || []), note] });
    setNewNote("");
  };

  const removeNote = (noteId: string) => {
    updateFeedback({
      notes: (feedback.notes || []).filter((n: any) => n.id !== noteId),
    });
  };

  const matchingLabels =
    issue.fields.labels?.filter((l) => q2Labels.includes(l)) || [];

  const daysIdleBadge = (() => {
    const now = new Date();
    const updatedDate = new Date(issue.fields.updated);
    const daysIdle = Math.floor(
      (now.getTime() - updatedDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    const statusChanges = (issue.changelog?.histories || [])
      .filter((h) => h.items.some((item) => item.field === "status"))
      .sort(
        (a, b) =>
          new Date(b.created).getTime() - new Date(a.created).getTime(),
      );
    const lastStatusChange =
      statusChanges.length > 0 ? new Date(statusChanges[0].created) : null;
    const daysSinceStatusChange = lastStatusChange
      ? Math.floor(
          (now.getTime() - lastStatusChange.getTime()) / (1000 * 60 * 60 * 24),
        )
      : daysIdle;
    const finalDaysIdle = Math.max(daysIdle, daysSinceStatusChange);
    if (issue.fields.status?.statusCategory?.name === "Done") return null;
    return finalDaysIdle;
  })();

  const estimate =
    issue.fields.customfield_10508 ||
    issue.fields.customfield_10016 ||
    issue.fields.customfield_10008 ||
    issue.fields.customfield_10106 ||
    "-";

  const hasAnalysis =
    feedback.rootCause ||
    (feedback.history && feedback.history.length > 0);

  return (
    <>
      <div
        className={cn(
          "rounded-2xl border bg-white p-4 shadow-sm transition-all hover:shadow-md dark:bg-slate-900",
          feedback.isBlocked
            ? "border-rose-300 dark:border-rose-800/60 ring-1 ring-rose-100 dark:ring-rose-900/40"
            : "border-slate-200 dark:border-slate-700",
        )}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={getJiraLink(jiraUrl, issue.key)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-sm font-black text-blue-600 hover:underline dark:text-blue-400"
              >
                {issue.key}
              </a>
              <span
                className={cn(
                  "rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-tight",
                  issue.fields.status?.statusCategory?.name === "Done"
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : issue.fields.status?.statusCategory?.name === "In Progress"
                      ? "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                      : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
                )}
              >
                {issue.fields.status?.name}
              </span>
              <span
                className={cn(
                  "rounded-lg px-2 py-0.5 text-[10px] font-bold",
                  issue.fields.priority?.name === "Blocker" ||
                    issue.fields.priority?.name === "Critical" ||
                    issue.fields.priority?.name === "Highest"
                    ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                    : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
                )}
              >
                {issue.fields.priority?.name || "—"}
              </span>
              {feedback.isBlocked && (
                <span className="rounded-lg bg-rose-600 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-white">
                  Blocked
                </span>
              )}
            </div>

            <p className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
              {issue.fields.summary}
            </p>

            {matchingLabels.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {matchingLabels.map((label, idx) => (
                  <span
                    key={`${issue.id}-label-${label}-${idx}`}
                    className="rounded border border-orange-200 bg-orange-50 px-1.5 py-0.5 text-[9px] font-black uppercase text-orange-700 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                  >
                    {label}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-medium text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <User size={12} className="text-slate-500" />
                {issue.fields.assignee?.displayName || "Unassigned"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock size={12} className="text-slate-500" />
                {getRelativeTime(issue.fields.updated)}
              </span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                SP {estimate}
              </span>
              {daysIdleBadge != null && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-black",
                    daysIdleBadge > 14
                      ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                      : daysIdleBadge > 7
                        ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                        : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
                  )}
                >
                  Idle {daysIdleBadge}d
                </span>
              )}
            </div>
          </div>

          <div className="w-full space-y-3 lg:w-[340px] lg:shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950">
                <input
                  type="checkbox"
                  checked={feedback.isBlocked}
                  onChange={(e) =>
                    updateFeedback({ isBlocked: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-rose-500 focus:ring-rose-400 dark:border-slate-600"
                />
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Blocked
                </span>
              </label>
              <button
                onClick={() => setIsAnalysisExpanded(!isAnalysisExpanded)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white shadow-sm transition",
                  hasAnalysis
                    ? "border-indigo-700 bg-indigo-600 hover:bg-indigo-500"
                    : "border-slate-700 bg-slate-700 hover:bg-slate-600 dark:bg-slate-700",
                )}
              >
                <ClipboardList size={11} />
                {hasAnalysis ? "Analyse ✨" : "Analyse"}
                {feedback.actionStatus === "implemented" && (
                  <span
                    className="h-2 w-2 rounded-full border border-white bg-emerald-400"
                    title="Action plan implemented"
                  />
                )}
                {feedback.actionStatus === "ongoing" && (
                  <span
                    className="h-2 w-2 animate-pulse rounded-full border border-white bg-amber-400"
                    title="Action plan ongoing"
                  />
                )}
                {feedback.actionStatus === "not_yet" && (
                  <span
                    className="h-2 w-2 rounded-full border border-white bg-slate-300"
                    title="Action plan not yet started"
                  />
                )}
              </button>
              {!isExpandingBacklog ? (
                <button
                  onClick={() => setIsExpandingBacklog(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-orange-700 transition hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-300"
                >
                  <Archive size={12} />
                  Backlog
                </button>
              ) : null}
            </div>

            {isExpandingBacklog && (
              <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50/50 p-3 dark:border-orange-800 dark:bg-orange-950/20">
                <textarea
                  placeholder="Reason for move..."
                  value={backlogComment}
                  onChange={(e) => setBacklogComment(e.target.value)}
                  className="min-h-[64px] w-full resize-none rounded-lg border border-slate-200 bg-white p-2 text-[11px] font-medium outline-none focus:border-orange-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  autoFocus
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      if (backlogComment.trim()) {
                        onMoveBacklog(issue.id, backlogComment.trim());
                        setIsExpandingBacklog(false);
                        setBacklogComment("");
                      } else {
                        alert("Please provide a reason for moving to backlog");
                      }
                    }}
                    className="flex-1 rounded-lg bg-orange-600 px-2 py-1.5 text-[10px] font-black uppercase tracking-wider text-white hover:bg-orange-500"
                  >
                    Confirm
                  </button>
                  <button
                    onClick={() => {
                      setIsExpandingBacklog(false);
                      setBacklogComment("");
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-black uppercase text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {feedback.notes?.slice(0, 2).map((note: any) => (
                <div
                  key={note.id}
                  className="group/note relative rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <p className="pr-4 text-[11px] leading-tight text-slate-800 dark:text-slate-200">
                    {note.text}
                  </p>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-[8px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      {note.date}
                      {note.username && ` · ${note.username}`}
                    </span>
                    <button
                      onClick={() => removeNote(note.id)}
                      className="text-slate-400 opacity-0 transition group-hover/note:opacity-100 hover:text-rose-500"
                    >
                      <X size={10} />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Add update..."
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addNote()}
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-900 outline-none placeholder:text-slate-500 focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400"
                />
                <button
                  onClick={addNote}
                  className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Send size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      {isAnalysisExpanded && (
        <TicketAnalysis
          issueId={issue.id}
          issueKey={issue.key}
          feedback={feedback}
          updateFeedback={updateFeedback}
          isDarkTheme={isDarkTheme}
          isOpen={isAnalysisExpanded}
          onClose={() => setIsAnalysisExpanded(false)}
        />
      )}
    </>
  );
};


const MultiSelectFilter = ({
  label,
  options,
  selected,
  onChange,
  align = "left",
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (vals: string[]) => void;
  align?: "left" | "right";
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleOption = (opt: string) => {
    if (selected.includes(opt)) {
      onChange(selected.filter((s) => s !== opt));
    } else {
      onChange([...selected, opt]);
    }
  };

  return (
    <div className="relative flex flex-col gap-1.5" ref={containerRef}>
      <span className="pl-0.5 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 outline-none transition dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100",
          selected.length > 0 &&
            "border-indigo-300 bg-indigo-50/40 ring-1 ring-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/30 dark:ring-indigo-900/40",
        )}
      >
        <span className="truncate">
          {selected.length === 0
            ? "All"
            : selected.length === 1
              ? selected[0]
              : `${selected.length} selected`}
        </span>
        <ChevronDown
          size={12}
          className={cn("shrink-0 transition-transform", isOpen && "rotate-180")}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 5 }}
            className={cn(
              "absolute z-[100] top-full mt-1 w-full min-w-[180px] rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900",
              align === "right" ? "right-0" : "left-0",
            )}
          >
            <div className="max-h-[200px] overflow-y-auto custom-scrollbar">
              <button
                onClick={() => {
                  onChange([]);
                  setIsOpen(false);
                }}
                className="w-full text-left px-2 py-1.5 text-[10px] font-bold text-blue-600 hover:bg-slate-50 rounded flex items-center justify-between"
              >
                Clear All
                {selected.length === 0 && <Check size={10} />}
              </button>
              <div className="h-px bg-slate-100 my-1" />
              {options.map((opt) => (
                <button
                  key={opt}
                  onClick={() => toggleOption(opt)}
                  className="w-full text-left px-2 py-1.5 text-[10px] text-slate-600 hover:bg-slate-50 rounded flex items-center justify-between gap-2 dark:text-slate-300"
                >
                  <span className="truncate">{opt}</span>
                  {selected.includes(opt) && (
                    <Check size={10} className="text-blue-500" />
                  )}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const PROJECTS = [
  {
    key: "PT",
    context: "projet_test",
    label: "PT",
  },
];
const PT_COMPONENTS = [
  "Robot Connector",
  "Simulations",
  "Core.API",
  "Core.CI",
  "Core.Comm",
  "Core.Comm.Calibration&Measurement",
  "Core.Comm.DataModel",
  "Core.Comm.ServiceOriented",
  "core.converters",
  "Core.Databex",
  "core.documentation",
  "Core.HAL",
  "Core.HAL.Logging&Tracing",
  "Core.HAL.TransportProtocols",
  "Core.Lifecycle",
  "Core.Manager.Configuration",
  "Core.Manager.Execution",
  "Core.Modules",
  "Core.Scheduler",
  "Core.SignalValues",
  "Core.Support",
  "Core.Testing",
  "Core.Utils",
  "Core.Wireshark",
];

// Sub-components
const Card = ({
  children,
  className,
  title,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  onClick?: () => void;
}) => (
  <div
    className={cn(
      "bg-white border border-slate-200 rounded-xl p-6 shadow-sm dark:bg-slate-900 dark:border-slate-700",
      className,
    )}
    onClick={onClick}
  >
    {title && (
      <h3 className="text-sm font-bold text-slate-700 uppercase tracking-wider mb-4 dark:text-slate-200">
        {title}
      </h3>
    )}
    {children}
  </div>
);

const StatCard = ({
  title,
  value,
  icon: Icon,
  trend,
  color,
  trendColor = "text-emerald-500",
  onClick,
  progress,
}: {
  title: string;
  value: string | number;
  icon: any;
  trend?: string;
  color: string;
  trendColor?: string;
  onClick?: () => void;
  progress?: number;
}) => (
  <Card
    className={cn(
      "flex flex-col gap-1 transition-all duration-200",
      onClick &&
        "cursor-pointer hover:border-blue-400 hover:shadow-md active:scale-[0.98]",
    )}
    onClick={onClick}
  >
    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 dark:text-slate-300">
      {title}
    </p>
    <div className="flex items-baseline gap-2">
      <h3 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{value}</h3>
      {trend && (
        <span className={cn("text-xs font-medium", trendColor)}>{trend}</span>
      )}
    </div>
    {typeof progress === "number" && (
      <div className="w-full h-1 bg-slate-100 mt-3 rounded-full overflow-hidden">
        <div
          className={cn("h-full", color)}
          style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
        ></div>
      </div>
    )}
  </Card>
);

const ComponentFilter = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) => (
  <select
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className="text-[10px] bg-white border border-slate-200 rounded px-2 py-1 outline-none text-slate-600 font-medium shrink-0 max-w-[120px] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300"
  >
    <option value="All">All Components</option>
    {PT_COMPONENTS.map((c) => (
      <option key={c} value={c}>
        {c}
      </option>
    ))}
  </select>
);

const CustomMetricTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    const issues = data.issues || [];
    return (
      <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200 min-w-[140px]">
        <p className="text-[10px] font-bold text-slate-500 uppercase mb-1 tracking-widest dark:text-slate-300">
          {label}
        </p>
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-slate-400 font-medium dark:text-slate-300">
            Total Tickets:
          </span>
          <span className="text-sm font-black text-white font-mono">
            {issues.length}
          </span>
        </div>
        <div className="mt-2 pt-2 border-t border-slate-800 text-[9px] text-blue-400 font-bold italic animate-pulse">
          Click bar to explore IDs
        </div>
      </div>
    );
  }
  return null;
};

export default function App() {
  console.log("🟢 APP.TSX RENDU")
  const [selectedProjectKey, setSelectedProjectKey] = useState("PT");

  const selectedProject = useMemo(
    () => PROJECTS.find((p) => p.key === selectedProjectKey) || PROJECTS[0],
    [selectedProjectKey],
  );

  const getSprints = (issue: JiraIssue): Sprint[] => {
    const fields = issue.fields;

    const extractFromValue = (val: any): Sprint[] => {
      if (!val) return [];
      if (Array.isArray(val)) return val.flatMap(extractFromValue);
      if (typeof val === "object" && val !== null) {
        if (val.id && val.name) return [{ id: Number(val.id), name: val.name }];
        return [];
      }
      if (typeof val === "string") {
        if (val.includes("id=")) {
          const idMatch = val.match(/id=([0-9]+)/);
          const nameMatch = val.match(/name=([^,\]]+)/);
          if (idMatch && nameMatch)
            return [{ id: parseInt(idMatch[1], 10), name: nameMatch[1] }];
        }
        // If it's just a number string
        if (!isNaN(Number(val)) && val.trim() !== "") {
          return [{ id: Number(val), name: `Sprint ${val}` }];
        }
        return [];
      }
      return [];
    };

    const rawSprints: Sprint[] = [];
    Object.keys(fields).forEach((key) => {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey === "sprint" ||
        lowerKey.includes("customfield_10020") ||
        lowerKey.includes("customfield_10500")
      ) {
        extractFromValue(fields[key]).forEach((s) => rawSprints.push(s));
      }
    });

    const unique: Sprint[] = [];
    const seen = new Set<number>();
    for (let i = rawSprints.length - 1; i >= 0; i--) {
      if (!seen.has(rawSprints[i].id)) {
        unique.unshift(rawSprints[i]);
        seen.add(rawSprints[i].id);
      }
    }
    return unique;
  };

  const getSprintNames = (issue: JiraIssue): string[] => {
    return getSprints(issue).map((s) => s.name);
  };

  const getExplorerIssueStoryPoints = (issue: JiraIssue): number => {
    if (!issue || !issue.fields) return 0;
    const val =
      issue.fields.customfield_10508 ||
      issue.fields.customfield_10016 ||
      issue.fields.customfield_10008 ||
      issue.fields.customfield_10106;
    if (val === undefined || val === null) return 0;
    const num = Number(val);
    return isNaN(num) ? 0 : num;
  };

  const [config, setConfig] = useState<JiraConfig | null>(() => {
    const saved = localStorage.getItem("jira_config");
    return saved ? JSON.parse(saved) : null;
  });
  const isAdmin = useMemo(() => {
    if (!config?.email) return false;
        return config.email.toLowerCase() === "ahleeemdabbous3@gmail.com";
                              }
, [config]);

  const hasFetchedGlobal = useRef<string | null>(null);

  const [view, setView] = useState<
    | "dashboard"
    | "carryover"
    | "backlog"
    | "estimation"
    | "old"
    | "settings"
    | "tef_metrics"
    | "sprint_explorer"
    | "sprint_planning"
    | "pi_planning"
    | "pi_planning_analysis"
    | "rejection_analysis"
    | "sprints_analysis"
    | "ai_assistant"
    | "qwen_analysis"
  >(() => {
    const saved = localStorage.getItem("jira_config");
    if (saved) {
      const parsed = JSON.parse(saved);
      const isAhlem = config?.email?.toLowerCase() === "ahleeemdabbous3@gmail.com";
      return isAhlem ? "dashboard" : "pi_planning";
    }
    return "dashboard";
  });

  const [stickyMetric, setStickyMetric] = useState<{
    month: string;
    issues: JiraIssue[];
    type: string;
  } | null>(null);

  // Ensure user role only sees permitted views
  useEffect(() => {
    const isAhlem = config?.email?.toLowerCase() === "ahleeemdabbous3@gmail.com";
    if (config) {
      if (!isAhlem) {
        if (
          view !== "pi_planning" &&
          view !== "pi_planning_analysis" &&
          view !== "rejection_analysis" &&
          view !== "qwen_analysis" &&
          view !== "ai_assistant"
        ) {
          setView("pi_planning");
        }
      }
    }
  }, [view, config]);

  // Scroll up smoothly to the ticket details section when a metric is selected
  useEffect(() => {
    if (stickyMetric) {
      const container = document.getElementById("main-scroll-container");
      if (container) {
        container.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  }, [stickyMetric]);

  // Close the explore tickets interface automatically when switching views
  useEffect(() => {
    setStickyMetric(null);
  }, [view]);
  const [isSidebarOpen, setSidebarOpen] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem("flowguard_theme");
      if (saved === "light") return false;
      if (saved === "dark") return true;
    } catch {
      /* ignore */
    }
    return true;
  });
  const [isLoading, setIsLoading] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [globalFetchCounter, setGlobalFetchCounter] = useState(0);
  /** Pause l'auto-sync pendant analyse RAG / chat Qwen */
  const aiBusyRef = useRef(false);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // Component Filters for PT Metrics
  const [noRegComp, setNoRegComp] = useState<string[]>([]);
  const [rejComp, setRejComp] = useState<string[]>([]);
  const [confRegComp, setConfRegComp] = useState<string[]>([]);
  const [potRegComp, setPotRegComp] = useState<string[]>([]);
  const [resCreatedComp, setResCreatedComp] = useState<string[]>([]);
  const [resPriorityComp, setResPriorityComp] = useState<string[]>([]);
  const [resIssueTypeComp, setResIssueTypeComp] = useState<string[]>([]);
  const resPriorityMetric = "count" as const;
  const resPriorityChartType = "pie" as const;

  const [tefStartDate, setTefStartDate] = useState<string>("");
  const [tefEndDate, setTefEndDate] = useState<string>("");
  const [q2MetricView, setQ2MetricView] = useState<
    "achieved" | "remaining" | null
  >(null);
  const [selectedQ2Label, setSelectedQ2Label] = useState<string | null>(null);
  const [q3MetricView, setQ3MetricView] = useState<
    "achieved" | "remaining" | null
  >(null);
  const [selectedQ3Label, setSelectedQ3Label] = useState<string | null>(null);
  const [tefGlobalMonth, setTefGlobalMonth] = useState("All");
  const [piPlanningTab, setPiPlanningTab] = useState<"q2" | "q3" | "compare" | "q4">("q3");

  const [showProposals, setShowProposals] = useState(false);
  const [selectedSprint, setSelectedSprint] = useState("All");
  const [selectedExplorerComp, setSelectedExplorerComp] = useState("All");
  const [selectedExplorerProjectField, setSelectedExplorerProjectField] =
    useState("All");

  const [selectedPiPlanningSprint, setSelectedPiPlanningSprint] =
    useState("All");
  const [selectedPiPlanningComp, setSelectedPiPlanningComp] = useState("All");
  const [selectedPiPlanningProjectField, setSelectedPiPlanningProjectField] =
    useState("All");

  const [sprintPlanningSprint, setSprintPlanningSprint] =
    useState<Sprint | null>(null);
  const [sprintPlanningComp, setSprintPlanningComp] = useState("All");
  const [sprintPlanningAssignees, setSprintPlanningAssignees] = useState<
    string[]
  >([]);

  const [analysisCompFilter, setAnalysisCompFilter] = useState("All");
  const [issueFeedback, setIssueFeedback] = useState<
    Record<
      string,
      {
        notes: { id: string; text: string; date: string }[];
        isBlocked: boolean;
        rootCause?: string;
        actionPlan?: string;
        rootCauseLastSaved?: string;
        actionPlanLastSaved?: string;
        timezone?: string;
        history?: any[];
        actionStatus?: string;
      }
    >
  >(() => {
    const saved = localStorage.getItem("issue_feedback");
    if (!saved) return {};
    const parsed = JSON.parse(saved);
    // Migration check for old data structure
    Object.keys(parsed).forEach((id) => {
      if (parsed[id].comment !== undefined && !parsed[id].notes) {
        parsed[id].notes = parsed[id].comment
          ? [
              {
                id: Math.random().toString(36).substr(2, 9),
                text: parsed[id].comment,
                date: parsed[id].date || new Date().toLocaleString(),
              },
            ]
          : [];
        delete parsed[id].comment;
        delete parsed[id].date;
      }
    });
    return parsed;
  });

  const [explorerColumnFilters, setExplorerColumnFilters] = useState<{
    key: string;
    summary: string;
    status: string[];
    priority: string[];
    assignee: string[];
    estimate: string[];
    isBlocked: string;
  }>({
    key: "",
    summary: "",
    status: [],
    priority: [],
    assignee: [],
    estimate: [],
    isBlocked: "All",
  });

  const [masterLinkIssueQ2, setMasterLinkIssueQ2] = useState<JiraIssue | null>(
    null,
  );
  const [linkedIssuesDataQ2, setLinkedIssuesDataQ2] = useState<JiraIssue[]>([]);
  const [masterLinkIssueQ3, setMasterLinkIssueQ3] = useState<JiraIssue | null>(
    null,
  );
  const [linkedIssuesDataQ3, setLinkedIssuesDataQ3] = useState<JiraIssue[]>([]);
  const [isLoadingPlannedTicketsQ3, setIsLoadingPlannedTicketsQ3] =
    useState<boolean>(false);
  const [plannedTicketsErrorQ3, setPlannedTicketsErrorQ3] = useState<
    string | null
  >(null);
  const [unplannedInfraIssues, setUnplannedInfraIssues] = useState<JiraIssue[]>(
    [],
  );
  const [unplannedInfraIssuesQ3, setUnplannedInfraIssuesQ3] = useState<JiraIssue[]>(
    [],
  );
  const [piPlanningCustomIssues, setPiPlanningCustomIssues] = useState<
    JiraIssue[]
  >([]);
  const [piPlanningRejectedIssues, setPiPlanningRejectedIssues] = useState<
    JiraIssue[]
  >([]);
  const [piPlanningResolvedAllIssues, setPiPlanningResolvedAllIssues] =
    useState<JiraIssue[]>([]);
  const [piPlanningMtfRegressionIssues, setPiPlanningMtfRegressionIssues] =
    useState<JiraIssue[]>([]);
  const [piPlanningItRegressionIssues, setPiPlanningItRegressionIssues] =
    useState<JiraIssue[]>([]);
  const [piPlanningHwIssues, setPiPlanningHwIssues] = useState<JiraIssue[]>([]);
  const [piPlanningRdIssues, setPiPlanningRdIssues] = useState<JiraIssue[]>([]);
  const [piPlanningAndiSdkIssues, setPiPlanningAndiSdkIssues] = useState<
    JiraIssue[]
  >([]);
  const [piPlanningDepTefIssues, setPiPlanningDepTefIssues] = useState<
    JiraIssue[]
  >([]);
  const [piPlanningDepHopeIssues, setPiPlanningDepHopeIssues] = useState<
    JiraIssue[]
  >([]);
  const [piPlanningDepCipIssues, setPiPlanningDepCipIssues] = useState<
    JiraIssue[]
  >([]);
  const [piPlanningTotalCreatedIssues, setPiPlanningTotalCreatedIssues] =
    useState<JiraIssue[]>([]);
  const [piPlanningNoRegressionIssues, setPiPlanningNoRegressionIssues] =
    useState<JiraIssue[]>([]);

  // Q3 custom PI planning states
  const [piPlanningCustomIssuesQ3, setPiPlanningCustomIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningRejectedIssuesQ3, setPiPlanningRejectedIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningResolvedAllIssuesQ3, setPiPlanningResolvedAllIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningMtfRegressionIssuesQ3, setPiPlanningMtfRegressionIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningItRegressionIssuesQ3, setPiPlanningItRegressionIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningHwIssuesQ3, setPiPlanningHwIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningRdIssuesQ3, setPiPlanningRdIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningAndiSdkIssuesQ3, setPiPlanningAndiSdkIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningTotalCreatedIssuesQ3, setPiPlanningTotalCreatedIssuesQ3] = useState<JiraIssue[]>([]);
  const [piPlanningNoRegressionIssuesQ3, setPiPlanningNoRegressionIssuesQ3] = useState<JiraIssue[]>([]);

  const [isLoadingPiCustom, setIsLoadingPiCustom] = useState<boolean>(false);
  const [isLoadingPiRejected, setIsLoadingPiRejected] =
    useState<boolean>(false);
  const [isLoadingPiResolvedAll, setIsLoadingPiResolvedAll] =
    useState<boolean>(false);
  const [isLoadingPiMtfRegression, setIsLoadingPiMtfRegression] =
    useState<boolean>(false);
  const [isLoadingPiItRegression, setIsLoadingPiItRegression] =
    useState<boolean>(false);
  const [isLoadingPiHw, setIsLoadingPiHw] = useState<boolean>(false);
  const [isLoadingPiRd, setIsLoadingPiRd] = useState<boolean>(false);
  const [isLoadingPiAndiSdk, setIsLoadingPiAndiSdk] = useState<boolean>(false);
  const [isLoadingPiNoRegression, setIsLoadingPiNoRegression] =
    useState<boolean>(false);
  const [isLoadingPiDep, setIsLoadingPiDep] = useState<boolean>(false);
  const [isLoadingPiTotalCreated, setIsLoadingPiTotalCreated] =
    useState<boolean>(false);

  // Q3 custom PI planning loading states
  const [isLoadingPiCustomQ3, setIsLoadingPiCustomQ3] = useState<boolean>(false);
  const [isLoadingPiRejectedQ3, setIsLoadingPiRejectedQ3] = useState<boolean>(false);
  const [isLoadingPiResolvedAllQ3, setIsLoadingPiResolvedAllQ3] = useState<boolean>(false);
  const [isLoadingPiMtfRegressionQ3, setIsLoadingPiMtfRegressionQ3] = useState<boolean>(false);
  const [isLoadingPiItRegressionQ3, setIsLoadingPiItRegressionQ3] = useState<boolean>(false);
  const [isLoadingPiHwQ3, setIsLoadingPiHwQ3] = useState<boolean>(false);
  const [isLoadingPiRdQ3, setIsLoadingPiRdQ3] = useState<boolean>(false);
  const [isLoadingPiAndiSdkQ3, setIsLoadingPiAndiSdkQ3] = useState<boolean>(false);
  const [isLoadingPiNoRegressionQ3, setIsLoadingPiNoRegressionQ3] = useState<boolean>(false);
  const [isLoadingPiTotalCreatedQ3, setIsLoadingPiTotalCreatedQ3] = useState<boolean>(false);
  const [isLoadingPiUnplannedQ3, setIsLoadingPiUnplannedQ3] = useState<boolean>(false);

  const isQ2Active = piPlanningTab === "q2";
  const piPlanningCustomIssuesActive = isQ2Active ? piPlanningCustomIssues : piPlanningCustomIssuesQ3;
  const piPlanningResolvedAllIssuesActive = isQ2Active ? piPlanningResolvedAllIssues : piPlanningResolvedAllIssuesQ3;
  const piPlanningItRegressionIssuesActive = isQ2Active ? piPlanningItRegressionIssues : piPlanningItRegressionIssuesQ3;
  const piPlanningMtfRegressionIssuesActive = isQ2Active ? piPlanningMtfRegressionIssues : piPlanningMtfRegressionIssuesQ3;
  const piPlanningHwIssuesActive = isQ2Active ? piPlanningHwIssues : piPlanningHwIssuesQ3;
  const piPlanningRdIssuesActive = isQ2Active ? piPlanningRdIssues : piPlanningRdIssuesQ3;
  const piPlanningAndiSdkIssuesActive = isQ2Active ? piPlanningAndiSdkIssues : piPlanningAndiSdkIssuesQ3;
  const piPlanningNoRegressionIssuesActive = isQ2Active ? piPlanningNoRegressionIssues : piPlanningNoRegressionIssuesQ3;
  const piPlanningRejectedIssuesActive = isQ2Active ? piPlanningRejectedIssues : piPlanningRejectedIssuesQ3;
  const piPlanningTotalCreatedIssuesActive = isQ2Active ? piPlanningTotalCreatedIssues : piPlanningTotalCreatedIssuesQ3;
  const unplannedInfraIssuesActive = isQ2Active ? unplannedInfraIssues : unplannedInfraIssuesQ3;

  const isLoadingPiCustomActive = isQ2Active ? isLoadingPiCustom : isLoadingPiCustomQ3;
  const isLoadingPiRejectedActive = isQ2Active ? isLoadingPiRejected : isLoadingPiRejectedQ3;
  const isLoadingPiResolvedAllActive = isQ2Active ? isLoadingPiResolvedAll : isLoadingPiResolvedAllQ3;
  const isLoadingPiMtfRegressionActive = isQ2Active ? isLoadingPiMtfRegression : isLoadingPiMtfRegressionQ3;
  const isLoadingPiItRegressionActive = isQ2Active ? isLoadingPiItRegression : isLoadingPiItRegressionQ3;
  const isLoadingPiHwActive = isQ2Active ? isLoadingPiHw : isLoadingPiHwQ3;
  const isLoadingPiRdActive = isQ2Active ? isLoadingPiRd : isLoadingPiRdQ3;
  const isLoadingPiAndiSdkActive = isQ2Active ? isLoadingPiAndiSdk : isLoadingPiAndiSdkQ3;
  const isLoadingPiNoRegressionActive = isQ2Active ? isLoadingPiNoRegression : isLoadingPiNoRegressionQ3;
  const isLoadingPiTotalCreatedActive = isQ2Active ? isLoadingPiTotalCreated : isLoadingPiTotalCreatedQ3;
  const isLoadingPiUnplannedActive = isQ2Active ? false : isLoadingPiUnplannedQ3;

  // Notification states and ref
  const [isFirstSyncDone, setIsFirstSyncDone] = useState<boolean>(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "default"
  );
  const isNotificationsSupported = typeof window !== "undefined" && "Notification" in window;
  const [isNotificationPromptDismissed, setIsNotificationPromptDismissed] = useState<boolean>(() => {
    return typeof window !== "undefined" && localStorage.getItem("jira_notifier_prompt_dismissed") === "true";
  });

  const prevSectionIssuesRef = useRef<{
    [sectionName: string]: {
      [issueKey: string]: {
        key: string;
        status: string;
        resolution: string;
        summary: string;
        updated: string;
      };
    };
  }>({});

  const requestNotificationPermission = async () => {
    if (!isNotificationsSupported) {
      alert("This browser does not support desktop notifications.");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === "granted") {
        new Notification("Notifications Activated!", {
          body: "You will now receive alerts for regression and status updates.",
        });
      }
    } catch (error) {
      console.error("Error requesting notification permission:", error);
    }
  };

  const handleDismissPrompt = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("jira_notifier_prompt_dismissed", "true");
    }
    setIsNotificationPromptDismissed(true);
  };

  const checkForUpdatesAndNotify = useCallback((
    sectionName: string,
    currentIssues: JiraIssue[],
  ) => {
    const prevMap = prevSectionIssuesRef.current[sectionName] || {};
    const newMap: {
      [key: string]: {
        key: string;
        status: string;
        resolution: string;
        summary: string;
        updated: string;
      };
    } = {};

    const addedKeys: string[] = [];
    const removedKeys: string[] = [];
    const updatedKeys: { key: string; change: string }[] = [];

    currentIssues.forEach((issue) => {
      if (!issue || !issue.key) return;
      const key = issue.key;
      const status = issue.fields?.status?.name || "Unknown";
      const resolution = issue.fields?.resolution?.name || "None";
      const summary = issue.fields?.summary || "";
      const updated = issue.fields?.updated || "";

      const newState = { key, status, resolution, summary, updated };
      newMap[key] = newState;

      if (!prevMap[key]) {
        addedKeys.push(key);
      } else {
        const prev = prevMap[key];
        const changes: string[] = [];
        if (prev.status !== status) {
          changes.push(`status to '${status}'`);
        }
        if (prev.resolution !== resolution) {
          changes.push(`resolution to '${resolution}'`);
        }
        if (prev.summary !== summary) {
          changes.push(`summary updated`);
        }
        if (changes.length > 0) {
          updatedKeys.push({ key, change: changes.join(", ") });
        }
      }
    });

    Object.keys(prevMap).forEach((key) => {
      if (!newMap[key]) {
        removedKeys.push(key);
      }
    });

    // Save the new state
    prevSectionIssuesRef.current[sectionName] = newMap;

    // Do not notify on the first sync (establishing baseline)
    if (!isFirstSyncDone) {
      return;
    }

    if (Notification.permission === "granted") {
      addedKeys.forEach((key) => {
        new Notification(`[${sectionName}] Ticket Added`, {
          body: `Ticket ${key} has been added to ${sectionName}`,
        });
      });

      removedKeys.forEach((key) => {
        new Notification(`[${sectionName}] Ticket Removed`, {
          body: `Ticket ${key} has been removed from ${sectionName}`,
        });
      });

      updatedKeys.forEach(({ key, change }) => {
        new Notification(`[${sectionName}] Ticket Updated`, {
          body: `Ticket ${key} updated: ${change}`,
        });
      });
    }
  }, [isFirstSyncDone]);

  // Effect to run comparison when lastRefreshed is updated
  useEffect(() => {
    if (!lastRefreshed || !config) return;

    // Run the check for each of our tracked sections
    checkForUpdatesAndNotify("Confirmed Regression Q2", piPlanningCustomIssues);
    checkForUpdatesAndNotify("IT ISD Regression Q2", piPlanningItRegressionIssues);
    checkForUpdatesAndNotify("MTF ISD Regression Q2", piPlanningMtfRegressionIssues);
    checkForUpdatesAndNotify("HW Issues Q2", piPlanningHwIssues);
    checkForUpdatesAndNotify("R&D Issues Q2", piPlanningRdIssues);
    checkForUpdatesAndNotify("AndiSDK Issues Q2", piPlanningAndiSdkIssues);
    checkForUpdatesAndNotify("No Regression Q2", piPlanningNoRegressionIssues);
    checkForUpdatesAndNotify("Resolved Q2", piPlanningResolvedAllIssues);
    checkForUpdatesAndNotify("Rejected Q2", piPlanningRejectedIssues);

    if (!isFirstSyncDone) {
      setIsFirstSyncDone(true);
    }
  }, [
    lastRefreshed,
    config,
    checkForUpdatesAndNotify,
    piPlanningCustomIssues,
    piPlanningItRegressionIssues,
    piPlanningMtfRegressionIssues,
    piPlanningHwIssues,
    piPlanningRdIssues,
    piPlanningAndiSdkIssues,
    piPlanningNoRegressionIssues,
    piPlanningResolvedAllIssues,
    piPlanningRejectedIssues,
  ]);

  // Reset baseline when project or credentials change
  useEffect(() => {
    setIsFirstSyncDone(false);
    prevSectionIssuesRef.current = {};
  }, [config, selectedProjectKey]);

  useEffect(() => {
    if (config) {
      const fetchGlobalMetrics = async () => {
        try {
          const isAhlem = config?.email?.toLowerCase() === "ahleeemdabbous3@gmail.com";
          const promises: Promise<any>[] = [];

          // Fetch the master tracking ticket for Q2
          if (!masterLinkIssueQ2) {
            promises.push(
              (async () => {
                try {
                  const issues = await searchIssues(config, "project=PT", [
                    "issuelinks",
                    "changelog",
                  ]);
                  console.log("ISSUES JIRA :", issues);
                  console.log(
                  "🔎 SPRINTS DES ISSUES APRÈS SEARCH :",
                  issues.map((i: any) => ({
                    key: i.key,
                    sprint: i.fields?.sprint,
                    custom10020: i.fields?.customfield_10020,
                    custom10500: i.fields?.customfield_10500,
                  }))
                );
                  setAllIssues(issues);
                  
                  if (issues && issues.length > 0) {
                    const master = issues[0];
                    setMasterLinkIssueQ2(master);

                    const links = master.fields.issuelinks || [];
                    const keys = links
                      .map((l) => l.inwardIssue?.key || l.outwardIssue?.key)
                      .filter(Boolean) as string[];

                    if (keys.length > 0) {
                      const linked = await searchIssues(
                        config,
                        `key in (${keys.join(",")})`,
                        ["changelog"],
                      );
                      setLinkedIssuesDataQ2(linked);
                    }
                  }
                } catch (err) {
                  console.error("Failed to fetch master tracking ticket SYST-9065:", err);
                }
              })(),
            );
          }

          // Fetch the master tracking ticket for Q3
          promises.push(
            (async () => {
              try {
                setIsLoadingPlannedTicketsQ3(true);
                setPlannedTicketsErrorQ3(null);

                const issues = await searchIssues(config, "key=PT-21", [
                  "issuelinks",
                  "changelog",
                ]);
                if (!issues || issues.length === 0) {
                  setMasterLinkIssueQ3(null);
                  setLinkedIssuesDataQ3([]);
                  setPlannedTicketsErrorQ3("SYST-9216 was not found in Jira.");
                  return;
                }

                const master = issues[0];
                setMasterLinkIssueQ3(master);

                const links = master.fields.issuelinks || [];
                const keys = Array.from(
                  new Set(
                    links
                      .flatMap((link) => [
                        link.inwardIssue?.key,
                        link.outwardIssue?.key,
                      ])
                      .filter((key): key is string => Boolean(key)),
                  ),
                );

                if (keys.length === 0) {
                  setLinkedIssuesDataQ3([]);
                  return;
                }

                const linked = await searchIssues(
                  config,
                  `key in (${keys.join(",")})`,
                  ["changelog"],
                );
                setLinkedIssuesDataQ3(linked);
              } catch (err) {
                console.error("Failed to fetch master tracking ticket SYST-9216:", err);
                setPlannedTicketsErrorQ3(
                  "Failed to load tickets linked to SYST-9216.",
                );
              } finally {
                setIsLoadingPlannedTicketsQ3(false);
              }
            })(),
          );

          // Fetch Unplanned Infra issues
          promises.push(
            (async () => {
              try {
                const unplanned = await searchIssues(
                  config,
                  'labels = "Unplanned_Q2_26_Infra"',
                );
                setUnplannedInfraIssues(unplanned);
              } catch (err) {
                console.error("Failed to fetch unplanned infra issues:", err);
              }
            })(),
          );

          // Fetch Unplanned Infra issues Q3
          promises.push(
            (async () => {
              try {
                setIsLoadingPiUnplannedQ3(true);
                const unplannedQ3 = await searchIssues(
                  config,
                  'labels = "Unplanned_Q3_26_Infra"',
                );
                setUnplannedInfraIssuesQ3(unplannedQ3);
              } catch (err) {
                console.error("Failed to fetch unplanned infra issues Q3:", err);
              } finally {
                setIsLoadingPiUnplannedQ3(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning Issues based on the user's requested filter
          promises.push(
            (async () => {
              try {
                setIsLoadingPiCustom(true);
                const customJql =
                  'project = PT AND resolution IN (Resolved, Done) AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const customIssues = await searchIssues(config, customJql);
                setPiPlanningCustomIssues(
                  customIssues.filter((issue) => {
                    const reg = issue.fields?.customfield_10109;
                    const direct =
                      typeof reg === "object" && reg !== null
                        ? String(reg.value || reg.name || reg.id || "")
                        : String(reg || "");
                    if (direct.trim().toUpperCase() === "YES") return true;
                    for (const [k, v] of Object.entries(issue.fields || {})) {
                      if (!k.startsWith("customfield_")) continue;
                      const val =
                        typeof v === "object" && v !== null
                          ? String((v as any).value || (v as any).name || "")
                          : String(v || "");
                      if (val.trim().toUpperCase() === "YES") return true;
                    }
                    return false;
                  }),
                );
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiCustom(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning Rejected Issues based on the user's requested filter
          promises.push(
            (async () => {
              try {
                setIsLoadingPiRejected(true);
                const customRejectedJql =
                  'project = PT AND resolution in (Incomplete, "False handling or configuration", Rejected, Obsolete, "No interest", Declined) AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const rejectedIssues = await searchIssues(
                  config,
                  customRejectedJql,
                );
                setPiPlanningRejectedIssues(rejectedIssues);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning rejected tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiRejected(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning Resolved All Issues based on the newly requested filter
          promises.push(
            (async () => {
              try {
                setIsLoadingPiResolvedAll(true);
                const customResolvedAllJql =
                  'project = PT AND resolution IN (Resolved, Done) AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const resolvedAllIssues = await searchIssues(
                  config,
                  customResolvedAllJql,
                );
                setPiPlanningResolvedAllIssues(resolvedAllIssues);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning resolved all tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiResolvedAll(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning Total Created Issues based on projet_test during Q2
          promises.push(
            (async () => {
              try {
                setIsLoadingPiTotalCreated(true);
                const customTotalCreatedJql =
                  'project = PT AND created >= "2026-01-01" AND created <= "2026-06-30"';
                const totalCreatedIssues = await searchIssues(
                  config,
                  customTotalCreatedJql,
                );
                setPiPlanningTotalCreatedIssues(totalCreatedIssues);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning total created tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiTotalCreated(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning MTF ISD Regression Issues based on the newly requested filter
          promises.push(
            (async () => {
              try {
                setIsLoadingPiMtfRegression(true);
                const customMtfJql =
                  'project = PT AND labels = "MTF_ISD_Regression" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const mtfIssues = await searchIssues(config, customMtfJql);
                setPiPlanningMtfRegressionIssues(mtfIssues);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning MTF ISD Regression tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiMtfRegression(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning IT ISD Regression Issues based on the newly requested filter
          promises.push(
            (async () => {
              try {
                setIsLoadingPiItRegression(true);
                const customItJql =
                  'project = PT AND labels = "IT_ISD_Regression" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const itIssues = await searchIssues(config, customItJql);
                setPiPlanningItRegressionIssues(itIssues);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning IT ISD Regression tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiItRegression(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning HW Issues based on the labels = "HW_Issue"
          promises.push(
            (async () => {
              try {
                setIsLoadingPiHw(true);
                const customHwJql =
                  'project = PT AND labels = "HW_Issue" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const hwIssues = await searchIssues(config, customHwJql);
                setPiPlanningHwIssues(hwIssues);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning HW tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiHw(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning RD Issues based on the labels = "R&D_Issue"
          promises.push(
            (async () => {
              try {
                setIsLoadingPiRd(true);
                const customRdJql =
                  'project = PT AND labels = "R&D_Issue" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const rdIssues = await searchIssues(config, customRdJql);
                setPiPlanningRdIssues(rdIssues);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning RD tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiRd(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning AndiSDK Issues based on the labels = "AndiSDK_Issue"
          promises.push(
            (async () => {
              try {
                setIsLoadingPiAndiSdk(true);
                const customAndiSdkJql =
                  'project = PT AND labels = "AndiSDK_Issue" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const andiSdkIssues = await searchIssues(
                  config,
                  customAndiSdkJql,
                );
                setPiPlanningAndiSdkIssues(andiSdkIssues);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning AndiSDK tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiAndiSdk(false);
              }
            })(),
          );

          // Fetch No Regression Q2 Issues
          promises.push(
            (async () => {
              try {
                setIsLoadingPiNoRegression(true);
                const noRegressionJql =
                  'project = PT AND updated >= "2026-01-01" AND updated <= "2026-06-30"';
                const allCandidates = await searchIssues(
                  config,
                  noRegressionJql,
                  ["changelog"],
                );
                const filtered = allCandidates.filter((i) => {
                  if (!i || !i.fields) return false;
                  const val = i.fields.customfield_10108 as any;
                  const contextVal =
                    typeof val === "object" && val !== null
                      ? val?.value || val?.name || val?.id
                      : val;
                  if (contextVal !== "projet_test") return false;

                  const histories = i.changelog?.histories || [];
                  return histories.some((h) => {
                    if (!h.created) return false;
                    const changeDate = new Date(h.created);
                    const targetDate = new Date("2026-04-01T00:00:00");
                    if (changeDate < targetDate) return false;
                    const q2EndDate = new Date("2026-06-25T23:59:59");
                    if (changeDate > q2EndDate) return false;

                    return h.items.some(
                      (item) =>
                        (item.field === "customfield_10109" ||
                          item.field?.toLowerCase() === "regression") &&
                        item.fromString?.trim().toUpperCase() === "YES" &&
                        item.toString?.trim().toUpperCase() === "NO",
                    );
                  });
                });
                setPiPlanningNoRegressionIssues(filtered);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning No Regression tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiNoRegression(false);
              }
            })(),
          );

          // Fetch Q3 Custom PI Planning Issues
          promises.push(
            (async () => {
              try {
                setIsLoadingPiCustomQ3(true);
                const customJqlQ3 =
                  'project = PT AND resolution IN (Resolved, Done) AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
                const customIssues = await searchIssues(config, customJqlQ3);
                setPiPlanningCustomIssuesQ3(
                  customIssues.filter((issue) => {
                    const reg = issue.fields?.customfield_10109;
                    const direct =
                      typeof reg === "object" && reg !== null
                        ? String(reg.value || reg.name || reg.id || "")
                        : String(reg || "");
                    if (direct.trim().toUpperCase() === "YES") return true;
                    for (const [k, v] of Object.entries(issue.fields || {})) {
                      if (!k.startsWith("customfield_")) continue;
                      const val =
                        typeof v === "object" && v !== null
                          ? String((v as any).value || (v as any).name || "")
                          : String(v || "");
                      if (val.trim().toUpperCase() === "YES") return true;
                    }
                    return false;
                  }),
                );
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning tickets:", err);
              } finally {
                setIsLoadingPiCustomQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiRejectedQ3(true);
                const customRejectedJqlQ3 =
                  'project = PT AND resolution IN (Incomplete, "False handling or configuration", Rejected, Obsolete, "No interest", Declined) AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
                const rejectedIssues = await searchIssues(config, customRejectedJqlQ3);
                setPiPlanningRejectedIssuesQ3(rejectedIssues);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning rejected tickets:", err);
              } finally {
                setIsLoadingPiRejectedQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiResolvedAllQ3(true);
                const customResolvedAllJqlQ3 =
                  'project = PT AND resolution IN (Resolved, Done) AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
                const resolvedAllIssues = await searchIssues(config, customResolvedAllJqlQ3);
                setPiPlanningResolvedAllIssuesQ3(resolvedAllIssues);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning resolved all tickets:", err);
              } finally {
                setIsLoadingPiResolvedAllQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiTotalCreatedQ3(true);
                const customTotalCreatedJqlQ3 =
                  'project = PT AND created >= "2026-07-01" AND created <= "2026-12-31"';
                const totalCreatedIssues = await searchIssues(config, customTotalCreatedJqlQ3);
                setPiPlanningTotalCreatedIssuesQ3(totalCreatedIssues);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning total created tickets:", err);
              } finally {
                setIsLoadingPiTotalCreatedQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiMtfRegressionQ3(true);
                const customMtfJqlQ3 =
                  'project = PT AND labels = "MTF_ISD_Regression_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
                const mtfIssues = await searchIssues(config, customMtfJqlQ3);
                setPiPlanningMtfRegressionIssuesQ3(mtfIssues);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning MTF ISD Regression tickets:", err);
              } finally {
                setIsLoadingPiMtfRegressionQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiItRegressionQ3(true);
                const customItJqlQ3 =
                  'project = PT AND labels = "IT_ISD_Regression_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
                const itIssues = await searchIssues(config, customItJqlQ3);
                setPiPlanningItRegressionIssuesQ3(itIssues);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning IT ISD Regression tickets:", err);
              } finally {
                setIsLoadingPiItRegressionQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiHwQ3(true);
                const customHwJqlQ3 =
                  'project = PT AND labels = "HW_Issue_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
                const hwIssues = await searchIssues(config, customHwJqlQ3);
                setPiPlanningHwIssuesQ3(hwIssues);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning HW tickets:", err);
              } finally {
                setIsLoadingPiHwQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiRdQ3(true);
                const customRdJqlQ3 =
                  'project = PT AND labels = "R&D_Issue_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
                const rdIssues = await searchIssues(config, customRdJqlQ3);
                setPiPlanningRdIssuesQ3(rdIssues);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning RD tickets:", err);
              } finally {
                setIsLoadingPiRdQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiAndiSdkQ3(true);
                const customAndiSdkJqlQ3 =
                  'project = PT AND labels = "AndiSDK_Issue_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
                const andiSdkIssues = await searchIssues(config, customAndiSdkJqlQ3);
                setPiPlanningAndiSdkIssuesQ3(andiSdkIssues);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning AndiSDK tickets:", err);
              } finally {
                setIsLoadingPiAndiSdkQ3(false);
              }
            })(),
          );

          promises.push(
            (async () => {
              try {
                setIsLoadingPiNoRegressionQ3(true);
                const noRegressionJqlQ3 =
                  'project = PT AND updated >= "2026-07-01" AND updated <= "2026-12-31"';
                const allCandidates = await searchIssues(config, noRegressionJqlQ3, ["changelog"]);
                const filtered = allCandidates.filter((i) => {
                  if (!i || !i.fields) return false;
                  const val = i.fields.customfield_10108 as any;
                  const contextVal =
                    typeof val === "object" && val !== null
                      ? val?.value || val?.name || val?.id
                      : val;
                  if (contextVal !== "projet_test") return false;

                  const histories = i.changelog?.histories || [];
                  return histories.some((h) => {
                    if (!h.created) return false;
                    const changeDate = new Date(h.created);
                    const startDate = new Date("2026-06-26T00:00:00");
                    const endDate = new Date("2026-09-26T23:59:59");
                    if (changeDate < startDate || changeDate > endDate) return false;

                    return h.items.some(
                      (item) =>
                        (item.field === "customfield_10109" ||
                          item.field?.toLowerCase() === "regression") &&
                        item.fromString?.trim().toUpperCase() === "YES" &&
                        item.toString?.trim().toUpperCase() === "NO",
                    );
                  });
                });
                setPiPlanningNoRegressionIssuesQ3(filtered);
              } catch (err) {
                console.error("Failed to fetch Q3 custom Pi Planning No Regression tickets:", err);
              } finally {
                setIsLoadingPiNoRegressionQ3(false);
              }
            })(),
          );

          // Fetch Custom Pi Planning Dependency Issues (Dep_PT_Q2)
          promises.push(
            (async () => {
              try {
                setIsLoadingPiDep(true);
                const depJql =
                  'project = PT AND labels in (Dep_PT_Q2)';
                const depIssues = await searchIssues(config, depJql);

                const tef = depIssues.filter(
                  (issue) =>
                    issue.key.startsWith("PT-") &&
                    (issue.fields.labels?.includes("Dep_PT_Q2") || issue.fields.labels?.includes("Dep_PT_Q2")),
                );
                const hope = depIssues.filter(
                  (issue) =>
                    issue.key.startsWith("PT-") &&
                    (issue.fields.labels?.includes("Dep_PT_Q2") ||
                      issue.fields.labels?.includes("Dep_PT_Q2")),
                );
                const cip = depIssues.filter(
                  (issue) =>
                    issue.key.startsWith("PT-") &&
                    (issue.fields.labels?.includes("Dep_PT_Q2") ||
                      issue.fields.labels?.includes("Dep_PT_Q2")),
                );

                setPiPlanningDepTefIssues(tef);
                setPiPlanningDepHopeIssues(hope);
                setPiPlanningDepCipIssues(cip);
              } catch (err) {
                console.error(
                  "Failed to fetch custom Pi Planning dependencies tickets:",
                  err,
                );
              } finally {
                setIsLoadingPiDep(false);
              }
            })(),
          );

          await Promise.all(promises);
        } catch (error) {
          console.error("Failed to fetch global metrics data:", error);
        }
      };
      fetchGlobalMetrics();
    }
  }, [config, globalFetchCounter]);

  useEffect(() => {
    const fetchLocalDatabase = async () => {
      try {
        const response = await fetch("/api/analysis");
        if (response.ok) {
          const serverData = await response.json();
          if (serverData && typeof serverData === "object" && Object.keys(serverData).length > 0) {
            setIssueFeedback((prev) => {
              const merged = { ...prev };
              Object.keys(serverData).forEach((key) => {
                merged[key] = {
                  ...(merged[key] || { notes: [], isBlocked: false }),
                  ...serverData[key]
                };
              });
              return merged;
            });
          }
        }
      } catch (err) {
        console.warn("Could not retrieve local analysis database from server, using localStorage:", err);
      }
    };
    fetchLocalDatabase();
  }, []);

  useEffect(() => {
    localStorage.setItem("issue_feedback", JSON.stringify(issueFeedback));

    // Async push of updates to the local Server JSON database
    const syncWithLocalServerDatabase = async () => {
      try {
        await fetch("/api/analysis", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(issueFeedback)
        });
      } catch (err) {
        console.warn("Could not sync analysis feedback with backend local database:", err);
      }
    };

    const handler = setTimeout(() => {
      syncWithLocalServerDatabase();
    }, 400);

    return () => clearTimeout(handler);
  }, [issueFeedback]);

  // Data State
  const [allIssues, setAllIssues] = useState<JiraIssue[]>([]);
 
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("flowguard_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("flowguard_theme", "light");
    }
  }, [isDarkMode]);

  // Persistent storage
  useEffect(() => {
    if (config) {
      localStorage.setItem("jira_config", JSON.stringify(config));
    }
  }, [config]);

  // Lit la valeur d'un champ Jira (texte, select, objet)
  const readJiraFieldValue = (val: any): string => {
    if (val === undefined || val === null || val === "") return "";
    if (typeof val === "string" || typeof val === "number") return String(val);
    if (typeof val === "object") {
      return String(val.value || val.name || val.id || "").trim();
    }
    return "";
  };

  // Project Interface PT = customfield_10108 (chez encadrant: 10900)
  const getProjectInterfaceValue = (issue: JiraIssue): string => {
    const direct =
      readJiraFieldValue(issue.fields?.customfield_10108) ||
      readJiraFieldValue((issue.fields as any)?.customfield_10900);
    if (direct) return direct;
    const fields = issue.fields || {};
    for (const key of Object.keys(fields)) {
      if (!key.startsWith("customfield_")) continue;
      const v = readJiraFieldValue(fields[key]);
      if (v.toLowerCase() === "projet_test") return v;
    }
    return "";
  };

  // Regression PT = customfield_10109 (chez encadrant: 15300)
  const getRegressionValue = (issue: JiraIssue): string => {
    const direct =
      readJiraFieldValue(issue.fields?.customfield_10109) ||
      readJiraFieldValue((issue.fields as any)?.customfield_15300);
    if (direct) return direct.toUpperCase();
    const fields = issue.fields || {};
    for (const key of Object.keys(fields)) {
      if (!key.startsWith("customfield_")) continue;
      const v = readJiraFieldValue(fields[key]).toUpperCase();
      if (v === "YES" || v === "NO") return v;
    }
    return "";
  };

  const matchesProjectContext = (issue: JiraIssue): boolean => {
    if (!issue?.fields) return false;
    const contextVal = getProjectInterfaceValue(issue);
    if (contextVal === selectedProject.context) return true;
    // Projet PT de démo: si le champ Project Interface n'est pas trouvé,
    // on prend quand même tous les tickets du projet pour remplir le dashboard.
    if (selectedProject.key === "PT" && !contextVal) return true;
    return false;
  };

  const isEstimated = (issue: JiraIssue) => {
    const f = issue.fields;
    // Common Story Points custom field IDs for Cloud and Data Center
    const storyPointFields = [
      "customfield_10016",
      "customfield_10008",
      "customfield_10004",
      "customfield_10002",
      "customfield_10005",
      "customfield_10106",
      "customfield_10010",
      "customfield_10006",
      "customfield_10101",
      "customfield_10009",
      "customfield_10011",
      "customfield_10206",
      "customfield_10003",
      "customfield_11000",
      "customfield_10508",
    ];

    for (const field of storyPointFields) {
      const val = f[field];
      if (val !== undefined && val !== null && val !== "") {
        // Ensure it's treated as estimated if it has any legitimate story point value
        return true;
      }
    }

    return false;
  };

  const onMoveIssue = async (
    issueId: string,
    targetSprintId: number | null,
    comment?: string,
  ) => {
    if (targetSprintId === null) {
      setShowProposals(true);
    }

    // Optimistic Update
    setAllIssues((prev) =>
      prev.map((issue) => {
        if (issue.id === issueId) {
          const updatedIssue = { ...issue };
          if (targetSprintId !== null) {
            // Find the sprint name from uniqueSprints
            const sprintObj = uniqueSprints.find(
              (s) => s.id === targetSprintId,
            ) || { name: `Sprint ${targetSprintId}`, id: targetSprintId };

            updatedIssue.fields.sprint = [sprintObj];
            Object.keys(updatedIssue.fields).forEach((k) => {
              const lk = k.toLowerCase();
              if (
                lk.includes("customfield_10020") ||
                lk.includes("customfield_10500")
              ) {
                updatedIssue.fields[k] = [sprintObj];
              }
            });
          } else {
            // Clear all sprint related fields
            updatedIssue.fields.sprint = [];
            Object.keys(updatedIssue.fields).forEach((k) => {
              const lk = k.toLowerCase();
              if (
                lk.includes("customfield_10020") ||
                lk.includes("customfield_10500") ||
                lk === "sprint"
              ) {
                updatedIssue.fields[k] = null;
              }
            });

            // Add locally tracked comment if any
            if (comment) {
              const note = {
                id: Math.random().toString(36).substr(2, 9),
                text: `Move to Backlog: ${comment}`,
                date: new Date().toLocaleString(),
              };
              setIssueFeedback((prev) => {
                const current = prev[issueId] || {
                  notes: [],
                  isBlocked: false,
                };
                return {
                  ...prev,
                  [issueId]: { ...current, notes: [...current.notes, note] },
                };
              });
            }
          }
          return updatedIssue;
        }
        return issue;
      }),
    );

    if (!config) return;

    try {
      if (targetSprintId === null) {
        if (comment) {
          console.log(`Adding move comment to issue ${issueId}`);
          await addIssueComment(config, issueId, comment);
        }
        console.log(`Moving issue ${issueId} to Backlog via Agile API`);
        await moveIssueToBacklog(config, [issueId]);
      } else {
        console.log(
          `Moving issue ${issueId} to Sprint ID ${targetSprintId} via Agile API`,
        );
        await moveIssueToSprint(config, targetSprintId, [issueId]);
      }
    } catch (error) {
      console.error("Failed to sync move to Jira:", error);
    }
  };

  const onAssignIssue = async (
    issueId: string,
    assignee: { displayName: string; accountId?: string; name?: string },
  ) => {
    // Optimistic Update
    setAllIssues((prev) =>
      prev.map((issue) => {
        if (issue.id === issueId) {
          return {
            ...issue,
            fields: {
              ...issue.fields,
              assignee: {
                ...issue.fields.assignee,
                displayName: assignee.displayName,
                accountId: assignee.accountId,
                name: assignee.name,
              },
            },
          };
        }
        return issue;
      }),
    );

    if (!config) return;

    try {
      console.log(`Assigning issue ${issueId} to ${assignee.displayName}`);
      await updateIssue(config, issueId, {
        fields: {
          assignee: assignee.accountId
            ? { accountId: assignee.accountId }
            : assignee.name
              ? { name: assignee.name }
              : { name: assignee.displayName },
        },
      });
    } catch (error) {
      console.error("Failed to sync assignment to Jira:", error);
    }
  };

  const fetchData = async (isSilent = false) => {
    if (!config) return;
    setGlobalFetchCounter((prev) => prev + 1);
    const isAhlem = config?.email?.toLowerCase() === "ahleeemdabbous3@gmail.com";
    // If not ahlem, their views are locked to pi_planning, which is fully loaded in parallel by fetchGlobalMetrics.
    // Exit early to completely avoid redundant fetching and load delays.
    console.log("🔍 AUTO SYNC DEBUG");
    console.log("📧 config.email =", config?.email);
    console.log("👤 isAhlem =", isAhlem);
    console.log("🔄 isSilent =", isSilent);
    console.log("📌 selectedProjectKey =", selectedProjectKey);
    console.log("📊 allIssues avant fetch =", allIssues.length);
    if (!isAhlem) {
      setAllIssues([]);
      return;
    }

    if (!isSilent) setIsLoading(true);
    try {
      // Fetch Main Issue Dataset for the selected project
      const jql = `project=${selectedProject.key}`;
      const issues = await searchIssues(config, jql, ["changelog", "sprint"]);
      if (!issues || !Array.isArray(issues)) {
        throw new Error(
          `Invalid response from Jira: No issues found. Ensure project ${selectedProject.key} exists.`,
        );
      }
      setAllIssues(issues);

      // Fetch the rest in parallel for super-fast performance
      const promises: Promise<any>[] = [];

          // Also fetch Custom Pi Planning tickets to keep them updated
          promises.push(
            (async () => {
              try {
                const customJql =
                  'project = PT AND resolution IN (Resolved, Done) AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
            const customIssues = await searchIssues(config, customJql);
            setPiPlanningCustomIssues(
                  customIssues.filter((issue) => {
                    const reg = issue.fields?.customfield_10109;
                    const direct =
                      typeof reg === "object" && reg !== null
                        ? String(reg.value || reg.name || reg.id || "")
                        : String(reg || "");
                    if (direct.trim().toUpperCase() === "YES") return true;
                    for (const [k, v] of Object.entries(issue.fields || {})) {
                      if (!k.startsWith("customfield_")) continue;
                      const val =
                        typeof v === "object" && v !== null
                          ? String((v as any).value || (v as any).name || "")
                          : String(v || "");
                      if (val.trim().toUpperCase() === "YES") return true;
                    }
                    return false;
                  }),
                );
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning tickets during fetchData:",
              err,
            );
          }
        })(),
      );

          // Also fetch Custom Pi Planning Rejected tickets to keep them updated
          promises.push(
            (async () => {
              try {
                const customRejectedJql =
                  'project = PT AND resolution in (Incomplete, "False handling or configuration", Rejected, Obsolete, "No interest", Declined) AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
            const rejectedIssues = await searchIssues(
              config,
              customRejectedJql,
            );
            setPiPlanningRejectedIssues(rejectedIssues);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning rejected tickets during fetchData:",
              err,
            );
          }
        })(),
      );

          // Also fetch Custom Pi Planning Resolved All tickets to keep them updated
          promises.push(
            (async () => {
              try {
                const customResolvedAllJql =
                  'project = PT AND resolution IN (Resolved, Done) AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
            const resolvedAllIssues = await searchIssues(
              config,
              customResolvedAllJql,
            );
            setPiPlanningResolvedAllIssues(resolvedAllIssues);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning resolved all tickets during fetchData:",
              err,
            );
          }
        })(),
      );

          // Also fetch Custom Pi Planning Total Created tickets to keep them updated
          promises.push(
            (async () => {
              try {
                const customTotalCreatedJql =
                  'project = PT AND created >= "2026-01-01" AND created <= "2026-06-30"';
            const totalCreatedIssues = await searchIssues(
              config,
              customTotalCreatedJql,
            );
            setPiPlanningTotalCreatedIssues(totalCreatedIssues);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning total created tickets during fetchData:",
              err,
            );
          }
        })(),
      );

          // Also fetch Custom Pi Planning MTF ISD Regression tickets to keep them updated
          promises.push(
            (async () => {
              try {
                const customMtfJql =
                  'project = PT AND labels = "MTF_ISD_Regression" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const mtfIssues = await searchIssues(config, customMtfJql);
                setPiPlanningMtfRegressionIssues(mtfIssues);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning MTF ISD Regression tickets during fetchData:",
              err,
            );
          }
        })(),
      );

          // Also fetch Custom Pi Planning IT ISD Regression tickets to keep them updated
          promises.push(
            (async () => {
              try {
                const customItJql =
                  'project = PT AND labels = "IT_ISD_Regression" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const itIssues = await searchIssues(config, customItJql);
                setPiPlanningItRegressionIssues(itIssues);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning IT ISD Regression tickets during fetchData:",
              err,
            );
          }
        })(),
      );

      // Fetch Custom Pi Planning HW Issues to keep them updated
          promises.push(
            (async () => {
              try {
                const customHwJql =
                  'project = PT AND labels = "HW_Issue" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const hwIssues = await searchIssues(config, customHwJql);
                setPiPlanningHwIssues(hwIssues);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning HW tickets during fetchData:",
              err,
            );
          }
        })(),
      );

      // Fetch Custom Pi Planning RD Issues to keep them updated
          promises.push(
            (async () => {
              try {
                const customRdJql =
                  'project = PT AND labels = "R&D_Issue" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
                const rdIssues = await searchIssues(config, customRdJql);
                setPiPlanningRdIssues(rdIssues);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning RD tickets during fetchData:",
              err,
            );
          }
        })(),
      );

      // Fetch Custom Pi Planning AndiSDK Issues to keep them updated
      promises.push(
        (async () => {
          try {
            const customAndiSdkJql =
              'project = PT AND labels = "AndiSDK_Issue" AND resolutiondate >= "2026-01-01" AND resolutiondate <= "2026-06-30"';
            const andiSdkIssues = await searchIssues(config, customAndiSdkJql);
            setPiPlanningAndiSdkIssues(andiSdkIssues);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning AndiSDK tickets during fetchData:",
              err,
            );
          }
        })(),
      );

      // Also fetch Custom Pi Planning No Regression tickets to keep them updated
      promises.push(
        (async () => {
          try {
            const noRegressionJql =
              'project = PT AND updated >= "2026-01-01" AND updated <= "2026-06-30"';
            const allCandidates = await searchIssues(config, noRegressionJql, [
              "changelog",
            ]);
            const filtered = allCandidates.filter((i) => {
              if (!i || !i.fields) return false;
              const val = i.fields.customfield_10108 as any;
              const contextVal =
                typeof val === "object" && val !== null
                  ? val?.value || val?.name || val?.id
                  : val;
              if (contextVal !== "projet_test") return false;

              const histories = i.changelog?.histories || [];
              return histories.some((h) => {
                if (!h.created) return false;
                const changeDate = new Date(h.created);
                const targetDate = new Date("2026-04-01T00:00:00");
                if (changeDate < targetDate) return false;
                const q2EndDate = new Date("2026-06-25T23:59:59");
                if (changeDate > q2EndDate) return false;

                return h.items.some(
                  (item) =>
                    (item.field === "customfield_10109" ||
                      item.field?.toLowerCase() === "regression") &&
                    item.fromString?.trim().toUpperCase() === "YES" &&
                    item.toString?.trim().toUpperCase() === "NO",
                );
              });
            });
            setPiPlanningNoRegressionIssues(filtered);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning No Regression tickets during fetchData:",
              err,
            );
          }
        })(),
      );

      // Fetch Q3 Custom PI Planning Issues during fetchData
      promises.push(
        (async () => {
          try {
            const customJqlQ3 =
              'project = PT AND resolution IN (Resolved, Done) AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
            const customIssues = await searchIssues(config, customJqlQ3);
            setPiPlanningCustomIssuesQ3(
                  customIssues.filter((issue) => {
                    const reg = issue.fields?.customfield_10109;
                    const direct =
                      typeof reg === "object" && reg !== null
                        ? String(reg.value || reg.name || reg.id || "")
                        : String(reg || "");
                    if (direct.trim().toUpperCase() === "YES") return true;
                    for (const [k, v] of Object.entries(issue.fields || {})) {
                      if (!k.startsWith("customfield_")) continue;
                      const val =
                        typeof v === "object" && v !== null
                          ? String((v as any).value || (v as any).name || "")
                          : String(v || "");
                      if (val.trim().toUpperCase() === "YES") return true;
                    }
                    return false;
                  }),
                );
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const customRejectedJqlQ3 =
              'project = PT AND resolution IN (Incomplete, "False handling or configuration", Rejected, Obsolete, "No interest", Declined) AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
            const rejectedIssues = await searchIssues(config, customRejectedJqlQ3);
            setPiPlanningRejectedIssuesQ3(rejectedIssues);
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning rejected tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const customResolvedAllJqlQ3 =
              'project = PT AND resolution IN (Resolved, Done) AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
            const resolvedAllIssues = await searchIssues(config, customResolvedAllJqlQ3);
            setPiPlanningResolvedAllIssuesQ3(resolvedAllIssues);
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning resolved all tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const customTotalCreatedJqlQ3 =
              'project = PT AND created >= "2026-07-01" AND created <= "2026-12-31"';
            const totalCreatedIssues = await searchIssues(config, customTotalCreatedJqlQ3);
            setPiPlanningTotalCreatedIssuesQ3(totalCreatedIssues);
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning total created tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const customMtfJqlQ3 =
              'project = PT AND labels = "MTF_ISD_Regression_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
            const mtfIssues = await searchIssues(config, customMtfJqlQ3);
            setPiPlanningMtfRegressionIssuesQ3(mtfIssues);
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning MTF ISD Regression tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const customItJqlQ3 =
              'project = PT AND labels = "IT_ISD_Regression_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
            const itIssues = await searchIssues(config, customItJqlQ3);
            setPiPlanningItRegressionIssuesQ3(itIssues);
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning IT ISD Regression tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const customHwJqlQ3 =
              'project = PT AND labels = "HW_Issue_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
            const hwIssues = await searchIssues(config, customHwJqlQ3);
            setPiPlanningHwIssuesQ3(hwIssues);
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning HW tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const customRdJqlQ3 =
              'project = PT AND labels = "R&D_Issue_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
            const rdIssues = await searchIssues(config, customRdJqlQ3);
            setPiPlanningRdIssuesQ3(rdIssues);
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning RD tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const customAndiSdkJqlQ3 =
              'project = PT AND labels = "AndiSDK_Issue_Q3" AND resolutiondate >= "2026-07-01" AND resolutiondate <= "2026-12-31"';
            const andiSdkIssues = await searchIssues(config, customAndiSdkJqlQ3);
            setPiPlanningAndiSdkIssuesQ3(andiSdkIssues);
          } catch (err) {
            console.error("Failed to fetch Q3 custom Pi Planning AndiSDK tickets during fetchData:", err);
          }
        })(),
      );

      promises.push(
        (async () => {
          try {
            const noRegressionJqlQ3 =
              'project = PT AND updated >= "2026-07-01" AND updated <= "2026-12-31"';
            const allCandidates = await searchIssues(config, noRegressionJqlQ3, ["changelog"]);
            const filtered = allCandidates.filter((i) => {
              if (!i || !i.fields) return false;
              const val = i.fields.customfield_10108 as any;
              const contextVal =
                typeof val === "object" && val !== null
                  ? val?.value || val?.name || val?.id
                  : val;
              if (contextVal !== "projet_test") return false;

              const histories = i.changelog?.histories || [];
              return histories.some((h) => {
                if (!h.created) return false;
                const changeDate = new Date(h.created);
                const startDate = new Date("2026-06-26T00:00:00");
                const endDate = new Date("2026-09-26T23:59:59");
                if (changeDate < startDate || changeDate > endDate) return false;

                return h.items.some(
                  (item) =>
                    (item.field === "customfield_10109" ||
                      item.field?.toLowerCase() === "regression") &&
                    item.fromString?.trim().toUpperCase() === "YES" &&
                    item.toString?.trim().toUpperCase() === "NO",
                );
              });
            });
            setPiPlanningNoRegressionIssuesQ3(filtered);
          } catch (err) {
            console.error(
              "Failed to fetch custom Q3 Pi Planning No Regression tickets during fetchData:",
              err,
            );
          }
        })(),
      );

      // Fetch Q3 Unplanned Infra issues during fetchData
      promises.push(
        (async () => {
          try {
            const unplannedQ3 = await searchIssues(
              config,
              'labels = "Unplanned_Q3_26_Infra"',
            );
            setUnplannedInfraIssuesQ3(unplannedQ3);
          } catch (err) {
            console.error("Failed to fetch unplanned infra issues Q3 during fetchData:", err);
          }
        })(),
      );

      // Also fetch Custom Pi Planning Dependencies tickets to keep them updated
      promises.push(
        (async () => {
          try {
            const depJql =
              'project = PT AND labels in (Dep_PT_Q2)';
            const depIssues = await searchIssues(config, depJql);
            const tef = depIssues.filter(
              (issue) =>
                issue.key.startsWith("PT-") &&
                (issue.fields.labels?.includes("Dep_PT_Q2") || issue.fields.labels?.includes("Dep_PT_Q2")),
            );
            const hope = depIssues.filter(
              (issue) =>
                issue.key.startsWith("PT-") &&
                (issue.fields.labels?.includes("Dep_PT_Q2") ||
                  issue.fields.labels?.includes("Dep_PT_Q2")),
            );
            const cip = depIssues.filter(
              (issue) =>
                issue.key.startsWith("PT-") &&
                (issue.fields.labels?.includes("Dep_PT_Q2") ||
                  issue.fields.labels?.includes("Dep_PT_Q2")),
            );

            setPiPlanningDepTefIssues(tef);
            setPiPlanningDepHopeIssues(hope);
            setPiPlanningDepCipIssues(cip);
          } catch (err) {
            console.error(
              "Failed to fetch custom Pi Planning dependency tickets during fetchData:",
              err,
            );
          }
        })(),
      );

      await Promise.all(promises);
      setLastRefreshed(new Date());
    } catch (error: any) {
      console.error("Fetch Data Error:", error);
      if (!isSilent) {
        alert(
          error.error ||
            error.message ||
            "Failed to fetch data from Jira. Check console for details.",
        );
      }
    } finally {
      if (!isSilent) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (config) {
      fetchData(false); // Initial load or project switch is NOT silent
      const interval = setInterval(() => {
        // Ne pas couper une analyse RAG / chat en cours, ni recharger pendant la page Qwen
        if (aiBusyRef.current) {
          console.log("⏸️ Auto-sync ignoré: analyse/chat Qwen en cours");
          return;
        }
        if (viewRef.current === "qwen_analysis" || viewRef.current === "ai_assistant") {
          console.log("⏸️ Auto-sync ignoré: page IA active");
          return;
        }
        fetchData(true);
      }, 2 * 60 * 1000); // 2 min refresh is silent
      return () => clearInterval(interval);
    }
  }, [config, selectedProjectKey]);

  // Derived Filters
  const filteredIssuesForAnalysis = useMemo(() => {
    const base = allIssues.filter((i) => matchesProjectContext(i));

    if (analysisCompFilter === "All") return base;
    return base.filter((issue) =>
      issue.fields.components?.some((c: any) => c.name === analysisCompFilter),
    );
  }, [allIssues, analysisCompFilter, selectedProject]);

  const carryOverData = useMemo(() => {
    const carryOvers: CarryOverData[] = [];
    for (const issue of filteredIssuesForAnalysis) {
      const names = getSprintNames(issue);
      // Only count as carry-over if it has been in more than one sprint
      if (names.length > 1) {
        carryOvers.push({
          issue,
          transfers: names.length - 1,
          history: names,
          initialSprint: names[0],
          currentSprint: names[names.length - 1],
          risk:
            names.length > 3 ? "red" : names.length > 2 ? "orange" : "green",
        });
      }
    }
    return carryOvers;
  }, [filteredIssuesForAnalysis]);

  const criticalBacklog = useMemo(
    () =>
      filteredIssuesForAnalysis.filter(
        (i) =>
          (i.fields.priority?.name === "Critical" ||
            i.fields.priority?.name === "Blocker") &&
          ["Backlog", "To Do", "Open"].includes(
            i.fields.status?.statusCategory?.name || "",
          ),
      ),
    [filteredIssuesForAnalysis],
  );

  const missingEstimation = useMemo(
    () =>
      filteredIssuesForAnalysis.filter((i) => {
        // Sprint PT = customfield_10020 (chez encadrant: 10500)
        const sprintField =
          i.fields.customfield_10020 ?? i.fields.customfield_10500;
        const hasSprint =
          sprintField &&
          (Array.isArray(sprintField) ? sprintField.length > 0 : true);
        return hasSprint && !isEstimated(i);
      }),
    [filteredIssuesForAnalysis],
  );

  const oldTickets = useMemo(
    () =>
      filteredIssuesForAnalysis.filter((i) => {
        const age =
          (Date.now() - new Date(i.fields.created).getTime()) /
          (1000 * 60 * 60 * 24);
        const isUnresolved = !i.fields.resolution;
        return age > 30 && isUnresolved;
      }),
    [filteredIssuesForAnalysis],
  );

  // PT Specific Metrics
  const isInTefRange = useCallback(
    (dateStr: string | null | undefined) => {
      if (!dateStr) return false;
      const date = new Date(dateStr);

      // Check if it's a valid date
      if (isNaN(date.getTime())) return false;

      if (tefGlobalMonth !== "All") {
        const m = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        if (m !== tefGlobalMonth) return false;
      }

      if (tefStartDate) {
        const start = new Date(tefStartDate);
        start.setHours(0, 0, 0, 0);
        if (date < start) return false;
      }

      if (tefEndDate) {
        const end = new Date(tefEndDate);
        end.setHours(23, 59, 59, 999);
        if (date > end) return false;
      }

      return true;
    },
    [tefStartDate, tefEndDate, tefGlobalMonth],
  );

  const linkedIssuesMetricsQ2 = useMemo(() => {
    if (!masterLinkIssueQ2) return null;

    const resolutionStats: Record<
      string,
      { value: number; issues: JiraIssue[] }
    > = {};
    linkedIssuesDataQ2.forEach((issue) => {
      const res = issue.fields?.resolution?.name || "Unresolved";
      if (!resolutionStats[res]) {
        resolutionStats[res] = { value: 0, issues: [] };
      }
      resolutionStats[res].value += 1;
      resolutionStats[res].issues.push(issue);
    });

    const pieData = Object.entries(resolutionStats)
      .map(([name, data]) => ({ name, value: data.value, issues: data.issues }))
      .sort((a, b) => b.value - a.value);

    return {
      total: linkedIssuesDataQ2.length,
      pieData,
      parentKey: "SYST-9065",
    };
  }, [masterLinkIssueQ2, linkedIssuesDataQ2]);

  const linkedIssuesMetricsQ3 = useMemo(() => {
    if (!masterLinkIssueQ3) return null;

    const resolutionStats: Record<
      string,
      { value: number; issues: JiraIssue[] }
    > = {};
    linkedIssuesDataQ3.forEach((issue) => {
      const res = issue.fields?.resolution?.name || "Unresolved";
      if (!resolutionStats[res]) {
        resolutionStats[res] = { value: 0, issues: [] };
      }
      resolutionStats[res].value += 1;
      resolutionStats[res].issues.push(issue);
    });

    const pieData = Object.entries(resolutionStats)
      .map(([name, data]) => ({ name, value: data.value, issues: data.issues }))
      .sort((a, b) => b.value - a.value);

    return {
      total: linkedIssuesDataQ3.length,
      pieData,
      parentKey: "SYST-9216",
    };
  }, [masterLinkIssueQ3, linkedIssuesDataQ3]);

  const linkedAfterDateIssuesQ2 = useMemo(() => {
    if (!masterLinkIssueQ2 || !linkedIssuesDataQ2) return [];
    const targetDate = new Date("2026-04-03T00:00:00");

    return linkedIssuesDataQ2.filter((issue) => {
      if (!issue || !issue.fields) return false;

      // 1. Created on or after April 3, 2026
      const createdDate = new Date(issue.fields.created);
      if (createdDate >= targetDate) return true;

      // 2. Search issue's own histories
      const histories = issue.changelog?.histories || [];
      const selfLinkedAfter = histories.some((h) => {
        if (!h.created) return false;
        const changeDate = new Date(h.created);
        if (changeDate < targetDate) return false;

        return (h.items || []).some((item) => {
          const fieldLower = (item.field || "").toLowerCase();
          const isLinkField =
            fieldLower === "link" ||
            fieldLower === "issuelink" ||
            fieldLower === "issuelinks";
          if (!isLinkField) return false;

          return (
            (item.toString &&
              item.toString.toUpperCase().includes("SYST-9065")) ||
            (item.to && String(item.to).toUpperCase().includes("SYST-9065")) ||
            (item.fromString &&
              item.fromString.toUpperCase().includes("SYST-9065")) ||
            (item.from && String(item.from).toUpperCase().includes("SYST-9065"))
          );
        });
      });

      if (selfLinkedAfter) return true;

      // 3. Search master issue's histories
      const masterHistories = masterLinkIssueQ2.changelog?.histories || [];
      const keyUpper = issue.key.toUpperCase();
      const masterLinkedAfter = masterHistories.some((h) => {
        if (!h.created) return false;
        const changeDate = new Date(h.created);
        if (changeDate < targetDate) return false;

        return (h.items || []).some((item) => {
          const fieldLower = (item.field || "").toLowerCase();
          const isLinkField =
            fieldLower === "link" ||
            fieldLower === "issuelink" ||
            fieldLower === "issuelinks";
          if (!isLinkField) return false;

          return (
            (item.toString && item.toString.toUpperCase().includes(keyUpper)) ||
            (item.to && String(item.to).toUpperCase().includes(keyUpper)) ||
            (item.fromString &&
              item.fromString.toUpperCase().includes(keyUpper)) ||
            (item.from && String(item.from).toUpperCase().includes(keyUpper))
          );
        });
      });

      return masterLinkedAfter;
    });
  }, [masterLinkIssueQ2, linkedIssuesDataQ2]);

  const plannedProjectStatsQ2 = useMemo(() => {
    const filterByProj = (issues: JiraIssue[], prefix: string) =>
      issues.filter(
        (i) =>
          i &&
          i.key &&
          i.key.toUpperCase().startsWith(prefix.toUpperCase() + "-"),
      );

    const getResolutionData = (issues: JiraIssue[]) => {
      const rawAggregation: { [key: string]: number } = {};
      const issuesMap: { [key: string]: JiraIssue[] } = {};

      issues.forEach((issue) => {
        if (!issue || !issue.fields) return;
        const res = issue?.fields?.resolution?.name || "Unresolved";
        rawAggregation[res] = (rawAggregation[res] || 0) + 1;
        if (!issuesMap[res]) issuesMap[res] = [];
        issuesMap[res].push(issue);
      });

      const colorPalette = [
        "#3b82f6",
        "#10b981",
        "#f59e0b",
        "#ef4444",
        "#8b5cf6",
        "#14b8a6",
        "#94a3b8",
      ];
      return Object.entries(rawAggregation)
        .map(([name, value], idx) => ({
          name,
          value: value as number,
          issues: issuesMap[name],
          fill:
            name === "Unresolved"
              ? "#94A3B8"
              : name === "Fixed" || name === "Resolved" || name === "Done"
                ? "#10B981"
                : colorPalette[idx % colorPalette.length],
        }))
        .sort((a, b) => b.value - a.value);
    };

    const getIssueTypeData = (issues: JiraIssue[]) => {
      const rawAggregation: { [key: string]: number } = {};
      const issuesMap: { [key: string]: JiraIssue[] } = {};
      const total = issues.length;
      const colorPalette = [
        "#10B981",
        "#8B5CF6",
        "#F59E0B",
        "#EC4899",
        "#06B6D4",
        "#EF4444",
        "#14B8A6",
        "#3B82F6",
      ];

      issues.forEach((issue) => {
        if (!issue || !issue.fields) return;
        const type = issue.fields.issuetype?.name || "Unspecified";
        rawAggregation[type] = (rawAggregation[type] || 0) + 1;
        if (!issuesMap[type]) issuesMap[type] = [];
        issuesMap[type].push(issue);
      });

      return Object.entries(rawAggregation)
        .map(([name, value], idx) => ({
          name,
          value: value as number,
          percentage:
            total > 0 ? Number((((value as number) / total) * 100).toFixed(1)) : 0,
          issues: issuesMap[name],
          fill: colorPalette[idx % colorPalette.length],
        }))
        .sort((a, b) => b.value - a.value);
    };

    const tefIssues = filterByProj(linkedIssuesDataQ2, "PT");
    const hopeIssues = filterByProj(linkedIssuesDataQ2, "PT");
    const cipIssues = filterByProj(linkedIssuesDataQ2, "PT");

    return {
      tef: {
        total: tefIssues.length,
        issues: tefIssues,
        pieData: getResolutionData(tefIssues),
        issueTypeData: getIssueTypeData(tefIssues),
      },
      hope: {
        total: hopeIssues.length,
        issues: hopeIssues,
        pieData: getResolutionData(hopeIssues),
        issueTypeData: getIssueTypeData(hopeIssues),
      },
      cip: {
        total: cipIssues.length,
        issues: cipIssues,
        pieData: getResolutionData(cipIssues),
        issueTypeData: getIssueTypeData(cipIssues),
      },
    };
  }, [linkedIssuesDataQ2]);

  const plannedProjectStatsQ3 = useMemo(() => {
    const filterByProj = (issues: JiraIssue[], prefix: string) =>
      issues.filter(
        (i) =>
          i &&
          i.key &&
          i.key.toUpperCase().startsWith(prefix.toUpperCase() + "-"),
      );

    const getResolutionData = (issues: JiraIssue[]) => {
      const rawAggregation: { [key: string]: number } = {};
      const issuesMap: { [key: string]: JiraIssue[] } = {};

      issues.forEach((issue) => {
        if (!issue || !issue.fields) return;
        const res = issue?.fields?.resolution?.name || "Unresolved";
        rawAggregation[res] = (rawAggregation[res] || 0) + 1;
        if (!issuesMap[res]) issuesMap[res] = [];
        issuesMap[res].push(issue);
      });

      const colorPalette = [
        "#3b82f6",
        "#10b981",
        "#f59e0b",
        "#ef4444",
        "#8b5cf6",
        "#14b8a6",
        "#94a3b8",
      ];
      return Object.entries(rawAggregation)
        .map(([name, value], idx) => ({
          name,
          value: value as number,
          issues: issuesMap[name],
          fill:
            name === "Unresolved"
              ? "#94A3B8"
              : name === "Fixed" || name === "Resolved" || name === "Done"
                ? "#10B981"
                : colorPalette[idx % colorPalette.length],
        }))
        .sort((a, b) => b.value - a.value);
    };

    const getIssueTypeData = (issues: JiraIssue[]) => {
      const rawAggregation: { [key: string]: number } = {};
      const issuesMap: { [key: string]: JiraIssue[] } = {};
      const total = issues.length;
      const colorPalette = [
        "#10B981",
        "#8B5CF6",
        "#F59E0B",
        "#EC4899",
        "#06B6D4",
        "#EF4444",
        "#14B8A6",
        "#3B82F6",
      ];

      issues.forEach((issue) => {
        if (!issue || !issue.fields) return;
        const type = issue.fields.issuetype?.name || "Unspecified";
        rawAggregation[type] = (rawAggregation[type] || 0) + 1;
        if (!issuesMap[type]) issuesMap[type] = [];
        issuesMap[type].push(issue);
      });

      return Object.entries(rawAggregation)
        .map(([name, value], idx) => ({
          name,
          value: value as number,
          percentage:
            total > 0 ? Number((((value as number) / total) * 100).toFixed(1)) : 0,
          issues: issuesMap[name],
          fill: colorPalette[idx % colorPalette.length],
        }))
        .sort((a, b) => b.value - a.value);
    };

    const tefIssues = filterByProj(linkedIssuesDataQ3, "PT");
    const hopeIssues = filterByProj(linkedIssuesDataQ3, "PT");
    const cipIssues = filterByProj(linkedIssuesDataQ3, "PT");

    return {
      tef: {
        total: tefIssues.length,
        issues: tefIssues,
        pieData: getResolutionData(tefIssues),
        issueTypeData: getIssueTypeData(tefIssues),
      },
      hope: {
        total: hopeIssues.length,
        issues: hopeIssues,
        pieData: getResolutionData(hopeIssues),
        issueTypeData: getIssueTypeData(hopeIssues),
      },
      cip: {
        total: cipIssues.length,
        issues: cipIssues,
        pieData: getResolutionData(cipIssues),
        issueTypeData: getIssueTypeData(cipIssues),
      },
    };
  }, [linkedIssuesDataQ3]);

  const tefFilteredIssues = useMemo(() => {
    return allIssues.filter((i) => {
      if (!matchesProjectContext(i)) return false;

      const resDate =
        i.fields.resolutiondate ||
        (i.fields.status?.statusCategory?.name === "Done"
          ? i.fields.updated
          : null);
      const dateToFilterBy = resDate || i.fields.updated;
      return isInTefRange(dateToFilterBy);
    });
  }, [allIssues, isInTefRange, selectedProject]);

  const unplannedIssues = useMemo(
    () =>
      tefFilteredIssues.filter((i) =>
        i.fields.labels?.includes("Unplanned_Q2_26_Infra"),
      ),
    [tefFilteredIssues],
  );

  const REJECTED_RESOLUTIONS = [
    "INCOMPLETE",
    "FALSE HANDLING OR CONFIGURATION",
    "REJECTED",
    "WON'T DO",
    "OBSOLETE",
    "NO INTEREST",
    "BECAME IRRELEVANT",
    "DECLINED",
  ];

  const rejectedIssues = useMemo(
    () =>
      tefFilteredIssues.filter((i) => {
        const resName = i.fields.resolution?.name?.trim().toUpperCase();
        return resName && REJECTED_RESOLUTIONS.includes(resName);
      }),
    [tefFilteredIssues],
  );

  const confirmedRegressions = useMemo(
    () =>
      tefFilteredIssues.filter((i) => {
        const isRegression = getRegressionValue(i) === "YES";
        const resName = i.fields.resolution?.name?.trim().toUpperCase();
        const isResolved = resName === "RESOLVED" || resName === "DONE";
        return isRegression && isResolved;
      }),
    [tefFilteredIssues],
  );

  const potentialRegressions = useMemo(
    () =>
      tefFilteredIssues.filter((i) => {
        const isRegression = getRegressionValue(i) === "YES";
        const resName = i.fields.resolution?.name?.trim().toUpperCase();
        const isRejected = resName && REJECTED_RESOLUTIONS.includes(resName);
        return (
          isRegression &&
          resName !== "RESOLVED" &&
          resName !== "DONE" &&
          !isRejected
        );
      }),
    [tefFilteredIssues],
  );

  const noRegressionIssues = useMemo(
    () =>
      tefFilteredIssues.filter((i) => {
        const histories = i.changelog?.histories || [];
        const hasTag = histories.some((h) =>
          h.items.some(
            (item) =>
              (item.field === "customfield_10109" ||
                item.field === "customfield_15300" ||
                item.field?.toLowerCase() === "regression") &&
              item.fromString?.trim().toUpperCase() === "YES" &&
              item.toString?.trim().toUpperCase() === "NO",
          ),
        );
        return hasTag;
      }),
    [tefFilteredIssues],
  );

  // Helper for monthly breakdown
  const getMonthlyBreakdown = useCallback(
    (
      issues: JiraIssue[],
      dateGetter: (i: JiraIssue) => string | null | undefined = (i) =>
        i?.fields?.resolutiondate || i?.fields?.updated,
    ) => {
      const months: {
        [monthKey: string]: { count: number; issues: JiraIssue[] };
      } = {};
      issues.filter(Boolean).forEach((i) => {
        const dateStr = dateGetter(i);
        // Fallback for unresolved in breakdown if the specific dateGetter returns null
        const finalDateStr = dateStr || i.fields?.updated;
        if (!finalDateStr || !isInTefRange(finalDateStr)) return;

        const date = new Date(finalDateStr);
        if (isNaN(date.getTime())) return;

        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        if (!months[monthKey]) {
          months[monthKey] = { count: 0, issues: [] };
        }
        months[monthKey].count += 1;
        months[monthKey].issues.push(i);
      });
      return Object.entries(months)
        .map(([month, data]) => ({
          month,
          count: data.count,
          issues: data.issues,
        }))
        .sort((a, b) => a.month.localeCompare(b.month));
    },
    [isInTefRange],
  );

  const noRegressionBreakdown = useMemo(() => {
    const filtered =
      noRegComp.length === 0
        ? noRegressionIssues
        : noRegressionIssues.filter((i) =>
            i.fields.components?.some((c: any) => noRegComp.includes(c.name)),
          );
    return getMonthlyBreakdown(filtered);
  }, [noRegressionIssues, noRegComp, getMonthlyBreakdown]);

  const rejectedBreakdown = useMemo(() => {
    const filtered =
      rejComp.length === 0
        ? rejectedIssues
        : rejectedIssues.filter((i) =>
            i.fields.components?.some((c: any) => rejComp.includes(c.name)),
          );
    return getMonthlyBreakdown(
      filtered,
      (i) => i.fields.resolutiondate || i.fields.updated,
    );
  }, [rejectedIssues, rejComp, getMonthlyBreakdown]);

  const confirmedBreakdown = useMemo(() => {
    const filtered =
      confRegComp.length === 0
        ? confirmedRegressions
        : confirmedRegressions.filter((i) =>
            i.fields.components?.some((c: any) => confRegComp.includes(c.name)),
          );
    return getMonthlyBreakdown(
      filtered,
      (i) => i.fields.resolutiondate || i.fields.updated,
    );
  }, [confirmedRegressions, confRegComp, getMonthlyBreakdown]);

  const potentialBreakdown = useMemo(() => {
    const filtered =
      potRegComp.length === 0
        ? potentialRegressions
        : potentialRegressions.filter((i) =>
            i.fields.components?.some((c: any) => potRegComp.includes(c.name)),
          );
    return getMonthlyBreakdown(filtered);
  }, [potentialRegressions, potRegComp, getMonthlyBreakdown]);

  const resolvedVsCreatedData = useMemo(() => {
    const baseIssues =
      resCreatedComp.length === 0
        ? tefFilteredIssues
        : tefFilteredIssues.filter((i) =>
            i.fields.components?.some((c: any) =>
              resCreatedComp.includes(c.name),
            ),
          );

    const stats: { [month: string]: { created: number; resolved: number } } =
      {};

    baseIssues.forEach((issue) => {
      // Tickets CREATED in range
      if (isInTefRange(issue.fields.created)) {
        const createdDate = new Date(issue.fields.created);
        const createdMonth = `${createdDate.getFullYear()}-${String(createdDate.getMonth() + 1).padStart(2, "0")}`;
        if (!stats[createdMonth])
          stats[createdMonth] = { created: 0, resolved: 0 };
        stats[createdMonth].created += 1;
      }

      // Tickets RESOLVED in range
      const resDate =
        issue.fields.resolutiondate ||
        (issue.fields.status?.statusCategory?.name === "Done"
          ? issue.fields.updated
          : null);
      if (resDate && isInTefRange(resDate)) {
        const resolvedDate = new Date(resDate);
        const resolvedMonth = `${resolvedDate.getFullYear()}-${String(resolvedDate.getMonth() + 1).padStart(2, "0")}`;
        if (!stats[resolvedMonth])
          stats[resolvedMonth] = { created: 0, resolved: 0 };
        stats[resolvedMonth].resolved += 1;
      }
    });

    return Object.entries(stats)
      .map(([month, counts]) => ({ month, ...counts }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }, [tefFilteredIssues, resCreatedComp, isInTefRange]);

  const mtfIsdRegressionsTrendData = useMemo(() => {
    const issues = tefFilteredIssues.filter((i) =>
      i.fields?.labels?.includes("MTF_ISD_Regression"),
    );
    const stats: { [month: string]: { [status: string]: number } } = {};
    const statuses = new Set<string>();

    issues.forEach((issue) => {
      const updatedDate = new Date(issue.fields.updated);
      const month = `${updatedDate.getFullYear()}-${String(updatedDate.getMonth() + 1).padStart(2, "0")}`;
      const status = issue.fields.status?.name || "Unknown";
      statuses.add(status);
      if (!stats[month]) stats[month] = {};
      stats[month][status] = (stats[month][status] || 0) + 1;
    });

    const categories = Array.from(statuses).sort();
    const chartData = Object.entries(stats)
      .map(([month, statusCounts]) => {
        const data: any = { month };
        categories.forEach((status) => {
          data[status] = statusCounts[status] || 0;
        });
        data.issues = issues.filter((issue) => {
          const d = new Date(issue.fields.updated);
          return (
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` ===
            month
          );
        });
        return data;
      })
      .sort((a, b) => a.month.localeCompare(b.month));

    return { chartData, categories };
  }, [tefFilteredIssues]);

  const itIsdRegressionsTrendData = useMemo(() => {
    const issues = tefFilteredIssues.filter((i) =>
      i.fields?.labels?.includes("IT_ISD_Regression"),
    );
    const stats: { [month: string]: { [status: string]: number } } = {};
    const statuses = new Set<string>();

    issues.forEach((issue) => {
      const updatedDate = new Date(issue.fields.updated);
      const month = `${updatedDate.getFullYear()}-${String(updatedDate.getMonth() + 1).padStart(2, "0")}`;
      const status = issue.fields.status?.name || "Unknown";
      statuses.add(status);
      if (!stats[month]) stats[month] = {};
      stats[month][status] = (stats[month][status] || 0) + 1;
    });

    const categories = Array.from(statuses).sort();
    const chartData = Object.entries(stats)
      .map(([month, statusCounts]) => {
        const data: any = { month };
        categories.forEach((status) => {
          data[status] = statusCounts[status] || 0;
        });
        data.issues = issues.filter((issue) => {
          const d = new Date(issue.fields.updated);
          return (
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` ===
            month
          );
        });
        return data;
      })
      .sort((a, b) => a.month.localeCompare(b.month));

    return { chartData, categories };
  }, [tefFilteredIssues]);

  const resolvedByPriorityData = useMemo(() => {
    const filtered = allIssues.filter((i) => {
      if (!i || !i.fields) return false;
      const isDone = i.fields.status?.statusCategory?.name === "Done";
      const matchesComp =
        resPriorityComp.length === 0 ||
        i.fields.components?.some((c: any) => resPriorityComp.includes(c.name));
      const resDate = i.fields.resolutiondate || i.fields.updated;
      return isDone && matchesComp && isInTefRange(resDate);
    });

    const monthlyStats: { [month: string]: any } = {};
    const priorities = [
      "Blocker",
      "Critical",
      "Major",
      "Minor",
      "Trivial",
      "High",
      "Mid",
      "Medium",
      "Low",
      "Unspecified",
    ];

    filtered.forEach((issue) => {
      const resDate = issue.fields.resolutiondate || issue.fields.updated;
      const resDateObj = new Date(resDate);
      const month = `${resDateObj.getFullYear()}-${String(resDateObj.getMonth() + 1).padStart(2, "0")}`;
      const p = issue.fields.priority?.name || "Unspecified";

      if (!monthlyStats[month]) {
        const base: any = { month };
        priorities.forEach((pKey) => {
          base[pKey] = 0;
          base[`${pKey}_totalDays`] = 0;
        });
        base.issuesByPriority = priorities.reduce(
          (acc, curr) => ({ ...acc, [curr]: [] }),
          {},
        );
        monthlyStats[month] = base;
      }

      const priorityKey = monthlyStats[month].hasOwnProperty(p)
        ? p
        : "Unspecified";
      const createDate = new Date(issue.fields.created);
      const days =
        (resDateObj.getTime() - createDate.getTime()) / (1000 * 3600 * 24);

      monthlyStats[month][priorityKey] += 1;
      monthlyStats[month][`${priorityKey}_totalDays`] += Math.max(0, days);
      monthlyStats[month].issuesByPriority[priorityKey].push(issue);
    });

    return Object.values(monthlyStats).sort((a: any, b: any) =>
      a.month.localeCompare(b.month),
    );
  }, [allIssues, resPriorityComp, resPriorityMetric, isInTefRange]);

  const resPriorityPieData = useMemo(() => {
    const filtered = allIssues.filter((i) => {
      if (!i || !i.fields) return false;
      const isDone = i.fields.status?.statusCategory?.name === "Done";
      const matchesComp =
        resPriorityComp.length === 0 ||
        i.fields.components?.some((c: any) => resPriorityComp.includes(c.name));
      const resDate = i.fields.resolutiondate || i.fields.updated;
      const inGlobalRange = isInTefRange(resDate);

      return isDone && matchesComp && inGlobalRange;
    });

    const aggregation: {
      [key: string]: {
        name: string;
        value: number;
        issues: JiraIssue[];
        fill: string;
      };
    } = {
      Blocker: { name: "Blocker", value: 0, issues: [], fill: "#EF4444" },
      Critical: { name: "Critical", value: 0, issues: [], fill: "#F87171" },
      Major: { name: "Major", value: 0, issues: [], fill: "#EA580C" },
      High: { name: "High", value: 0, issues: [], fill: "#F59E0B" },
      Medium: { name: "Medium", value: 0, issues: [], fill: "#3B82F6" },
      Mid: { name: "Mid", value: 0, issues: [], fill: "#60A5FA" },
      Minor: { name: "Minor", value: 0, issues: [], fill: "#94A3B8" },
      Low: { name: "Low", value: 0, issues: [], fill: "#CBD5E1" },
      Trivial: { name: "Trivial", value: 0, issues: [], fill: "#E2E8F0" },
      Unspecified: {
        name: "Unspecified",
        value: 0,
        issues: [],
        fill: "#64748B",
      },
    };

    filtered.forEach((issue) => {
      const p = issue.fields.priority?.name || "Unspecified";
      const key = aggregation.hasOwnProperty(p) ? p : "Unspecified";
      aggregation[key].issues.push(issue);

      const createDate = new Date(issue.fields.created);
      const resDate = issue.fields.resolutiondate || issue.fields.updated;
      const days =
        (new Date(resDate).getTime() - createDate.getTime()) /
        (1000 * 3600 * 24);

      aggregation[key].value += 1;
    });

    return Object.values(aggregation).filter((d) => d.value > 0);
  }, [allIssues, resPriorityComp, resPriorityMetric, isInTefRange]);

  const reproducibilityPieData = useMemo(() => {
    const stats: Record<
      string,
      { name: string; value: number; issues: JiraIssue[]; fill: string }
    > = {};
    const monthsSet = new Set<string>();
    const colors = [
      "#3B82F6",
      "#10B981",
      "#F59E0B",
      "#EF4444",
      "#8B5CF6",
      "#EC4899",
      "#6366F1",
      "#14B8A6",
    ];

    allIssues.forEach((issue) => {
      const dateStr = issue.fields.created;
      if (!dateStr || !isInTefRange(dateStr)) return;

      // Filter by specific project as requested
      const projectField = issue.fields.customfield_10108;
      const projectVal =
        typeof projectField === "object" && projectField !== null
          ? projectField.value || projectField.name || projectField.id
          : projectField;
      if (projectVal !== "projet_test") return;

      const dateObj = new Date(dateStr);
      const monthKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}`;
      monthsSet.add(monthKey);

      const reproField = issue.fields.customfield_13303;
      const reproVal =
        typeof reproField === "object" && reproField !== null
          ? reproField.value || reproField.name || reproField.id
          : reproField || "Unspecified";

      const key = String(reproVal || "Unspecified");
      if (!stats[key]) {
        stats[key] = {
          name: key,
          value: 0,
          issues: [],
          fill: colors[Object.keys(stats).length % colors.length],
        };
      }
      stats[key].value += 1;
      stats[key].issues.push(issue);
    });

    return {
      data: Object.values(stats).sort((a, b) => b.value - a.value),
      months: Array.from(monthsSet).sort(),
    };
  }, [allIssues, isInTefRange]);

  const resIssueTypePieData = useMemo(() => {
    const filtered = allIssues.filter((i) => {
      if (!i || !i.fields) return false;
      const isDone = i.fields.status?.statusCategory?.name === "Done";
      const matchesComp =
        resIssueTypeComp.length === 0 ||
        i.fields.components?.some((c: any) =>
          resIssueTypeComp.includes(c.name),
        );
      const resDate = i.fields.resolutiondate || i.fields.updated;
      const inGlobalRange = isInTefRange(resDate);

      return isDone && matchesComp && inGlobalRange;
    });

    const aggregation: {
      [key: string]: {
        name: string;
        value: number;
        issues: JiraIssue[];
        fill: string;
      };
    } = {
      Bug: { name: "Bug", value: 0, issues: [], fill: "#EF4444" },
      Story: { name: "Story", value: 0, issues: [], fill: "#10B981" },
      Task: { name: "Task", value: 0, issues: [], fill: "#3B82F6" },
      Support: { name: "Support", value: 0, issues: [], fill: "#F59E0B" },
      Epic: { name: "Epic", value: 0, issues: [], fill: "#8B5CF6" },
      "Sub-task": { name: "Sub-task", value: 0, issues: [], fill: "#14B8A6" },
      Unspecified: {
        name: "Unspecified",
        value: 0,
        issues: [],
        fill: "#94A3B8",
      },
    };

    filtered.forEach((issue) => {
      const type = issue.fields.issuetype?.name || "Unspecified";
      const key = aggregation.hasOwnProperty(type) ? type : "Unspecified";
      aggregation[key].value += 1;
      aggregation[key].issues.push(issue);
    });

    return Object.values(aggregation).filter((d) => d.value > 0);
  }, [allIssues, resIssueTypeComp, isInTefRange]);

  const unplannedByResolutionPieData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};

    unplannedIssues.forEach((issue) => {
      const res = issue.fields.resolution?.name || "Unresolved";
      rawAggregation[res] = (rawAggregation[res] || 0) + 1;
      if (!issuesMap[res]) issuesMap[res] = [];
      issuesMap[res].push(issue);
    });

    return Object.entries(rawAggregation)
      .map(([name, value]) => ({
        name,
        value: value as number,
        issues: issuesMap[name],
        fill:
          name === "Unresolved"
            ? "#94A3B8"
            : name === "Fixed" || name === "Resolved"
              ? "#10B981"
              : "#F59E0B",
      }))
      .sort((a, b) => b.value - a.value);
  }, [unplannedIssues]);

  const unplannedByIssueTypePieData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};

    unplannedIssues.forEach((issue) => {
      const type = issue.fields.issuetype?.name || "Unspecified";
      rawAggregation[type] = (rawAggregation[type] || 0) + 1;
      if (!issuesMap[type]) issuesMap[type] = [];
      issuesMap[type].push(issue);
    });

    const colors: { [key: string]: string } = {
      Bug: "#EF4444",
      Story: "#10B981",
      Task: "#3B82F6",
      Support: "#F59E0B",
      Epic: "#8B5CF6",
      "Sub-task": "#14B8A6",
    };

    return Object.entries(rawAggregation)
      .map(([name, value]) => ({
        name,
        value: value as number,
        issues: issuesMap[name],
        fill: (colors[name] || "#94A3B8") as string,
      }))
      .sort((a, b) => b.value - a.value);
  }, [unplannedIssues]);

  const globalUnplannedByResolutionData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};

    unplannedInfraIssuesActive.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const res = issue.fields.resolution?.name || "Unresolved";
      rawAggregation[res] = (rawAggregation[res] || 0) + 1;
      if (!issuesMap[res]) issuesMap[res] = [];
      issuesMap[res].push(issue);
    });

    return Object.entries(rawAggregation)
      .map(([name, value]) => ({
        name,
        value: value as number,
        issues: issuesMap[name],
        fill:
          name === "Unresolved"
            ? "#94A3B8"
            : name === "Fixed" || name === "Resolved"
              ? "#10B981"
              : "#F59E0B",
      }))
      .sort((a, b) => b.value - a.value);
  }, [unplannedInfraIssuesActive]);

  const globalUnplannedByIssueTypeData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};

    unplannedInfraIssuesActive.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const type = issue.fields.issuetype?.name || "Unspecified";
      rawAggregation[type] = (rawAggregation[type] || 0) + 1;
      if (!issuesMap[type]) issuesMap[type] = [];
      issuesMap[type].push(issue);
    });

    const colors: { [key: string]: string } = {
      Bug: "#EF4444",
      Story: "#10B981",
      Task: "#3B82F6",
      Support: "#F59E0B",
      Epic: "#8B5CF6",
      "Sub-task": "#14B8A6",
    };

    return Object.entries(rawAggregation)
      .map(([name, value]) => ({
        name,
        value: value as number,
        issues: issuesMap[name],
        fill: (colors[name] || "#94A3B8") as string,
      }))
      .sort((a, b) => b.value - a.value);
  }, [unplannedInfraIssuesActive]);

  const getStreamUnplannedData = (streamPrefix: string) => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};

    unplannedInfraIssuesActive.forEach((issue) => {
      if (!issue || !issue.fields || !issue.key) return;
      if (!issue.key.toUpperCase().startsWith(streamPrefix)) return;

      const res = issue.fields.resolution?.name || "Unresolved";
      rawAggregation[res] = (rawAggregation[res] || 0) + 1;
      if (!issuesMap[res]) issuesMap[res] = [];
      issuesMap[res].push(issue);
    });

    const colors: { [key: string]: string } = {
      Unresolved: "#94A3B8",
      Fixed: "#10B981",
      Resolved: "#3B82F6",
      Done: "#06B6D4",
      Closed: "#4B5563",
    };

    const extraColors = [
      "#F59E0B",
      "#8B5CF6",
      "#EC4899",
      "#14B8A6",
      "#E11D48",
      "#0284C7",
    ];

    return Object.entries(rawAggregation)
      .map(([name, value], idx) => ({
        name,
        value: value as number,
        issues: issuesMap[name],
        fill: colors[name] || extraColors[idx % extraColors.length],
      }))
      .sort((a, b) => b.value - a.value);
  };

  const unplannedTefResolutionData = useMemo(
    () => getStreamUnplannedData("PT-"),
    [unplannedInfraIssuesActive],
  );
  const unplannedHopeResolutionData = useMemo(
    () => getStreamUnplannedData("PT-"),
    [unplannedInfraIssuesActive],
  );
  const unplannedCipResolutionData = useMemo(
    () => getStreamUnplannedData("PT-"),
    [unplannedInfraIssuesActive],
  );

  const q2AchievementsData = useMemo(() => {
    const planned = linkedIssuesDataQ2 || [];
    const unplanned = unplannedInfraIssues || [];
    const allQ2Issues = [...planned, ...unplanned];

    // Priority count aggregation
    const priorityAggregation: Record<string, { name: string; value: number; issues: JiraIssue[]; fill: string }> = {
      Blocker: { name: "Blocker", value: 0, issues: [], fill: "#EF4444" },
      Critical: { name: "Critical", value: 0, issues: [], fill: "#F87171" },
      Major: { name: "Major", value: 0, issues: [], fill: "#EA580C" },
      High: { name: "High", value: 0, issues: [], fill: "#F59E0B" },
      Medium: { name: "Medium", value: 0, issues: [], fill: "#3B82F6" },
      Mid: { name: "Mid", value: 0, issues: [], fill: "#60A5FA" },
      Minor: { name: "Minor", value: 0, issues: [], fill: "#94A3B8" },
      Low: { name: "Low", value: 0, issues: [], fill: "#CBD5E1" },
      Trivial: { name: "Trivial", value: 0, issues: [], fill: "#E2E8F0" },
      Unspecified: { name: "Unspecified", value: 0, issues: [], fill: "#64748B" },
    };

    allQ2Issues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const p = issue.fields.priority?.name || "Unspecified";
      const key = priorityAggregation.hasOwnProperty(p) ? p : "Unspecified";
      priorityAggregation[key].value += 1;
      priorityAggregation[key].issues.push(issue);
    });

    const priorityData = Object.values(priorityAggregation)
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);

    // Resolution aggregation
    const resolutionAggregation: Record<string, { name: string; value: number; issues: JiraIssue[]; fill: string }> = {};
    const colors: Record<string, string> = {
      Unresolved: "#64748B",
      Fixed: "#10B981",
      Resolved: "#3B82F6",
      Done: "#06B6D4",
      Closed: "#4B5563",
    };
    const extraColors = [
      "#F59E0B",
      "#8B5CF6",
      "#EC4899",
      "#14B8A6",
      "#E11D48",
      "#0284C7",
    ];

    allQ2Issues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const r = issue.fields.resolution?.name || "Unresolved";
      if (!resolutionAggregation[r]) {
        resolutionAggregation[r] = { name: r, value: 0, issues: [], fill: "#94A3B8" };
      }
      resolutionAggregation[r].value += 1;
      resolutionAggregation[r].issues.push(issue);
    });

    const resolutionData = Object.values(resolutionAggregation)
      .map((item, idx) => {
        item.fill = colors[item.name] || extraColors[idx % extraColors.length];
        return item;
      })
      .sort((a, b) => b.value - a.value);

    return {
      plannedCount: planned.length,
      unplannedCount: unplanned.length,
      totalCount: allQ2Issues.length,
      priorityData,
      resolutionData,
    };
  }, [linkedIssuesDataQ2, unplannedInfraIssues]);

  const q3AchievementsData = useMemo(() => {
    const planned = linkedIssuesDataQ3 || [];
    const unplanned = unplannedInfraIssuesQ3 || [];
    const allQ3Issues = [...planned, ...unplanned];

    // Priority count aggregation
    const priorityAggregation: Record<string, { name: string; value: number; issues: JiraIssue[]; fill: string }> = {
      Blocker: { name: "Blocker", value: 0, issues: [], fill: "#EF4444" },
      Critical: { name: "Critical", value: 0, issues: [], fill: "#F87171" },
      Major: { name: "Major", value: 0, issues: [], fill: "#EA580C" },
      High: { name: "High", value: 0, issues: [], fill: "#F59E0B" },
      Medium: { name: "Medium", value: 0, issues: [], fill: "#3B82F6" },
      Mid: { name: "Mid", value: 0, issues: [], fill: "#60A5FA" },
      Minor: { name: "Minor", value: 0, issues: [], fill: "#94A3B8" },
      Low: { name: "Low", value: 0, issues: [], fill: "#CBD5E1" },
      Trivial: { name: "Trivial", value: 0, issues: [], fill: "#E2E8F0" },
      Unspecified: { name: "Unspecified", value: 0, issues: [], fill: "#64748B" },
    };

    allQ3Issues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const p = issue.fields.priority?.name || "Unspecified";
      const key = priorityAggregation.hasOwnProperty(p) ? p : "Unspecified";
      priorityAggregation[key].value += 1;
      priorityAggregation[key].issues.push(issue);
    });

    const priorityData = Object.values(priorityAggregation)
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);

    // Resolution aggregation
    const resolutionAggregation: Record<string, { name: string; value: number; issues: JiraIssue[]; fill: string }> = {};
    const colors: Record<string, string> = {
      Unresolved: "#64748B",
      Fixed: "#10B981",
      Resolved: "#3B82F6",
      Done: "#06B6D4",
      Closed: "#4B5563",
    };
    const extraColors = [
      "#F59E0B",
      "#8B5CF6",
      "#EC4899",
      "#14B8A6",
      "#E11D48",
      "#0284C7",
    ];

    allQ3Issues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const r = issue.fields.resolution?.name || "Unresolved";
      if (!resolutionAggregation[r]) {
        resolutionAggregation[r] = { name: r, value: 0, issues: [], fill: "#94A3B8" };
      }
      resolutionAggregation[r].value += 1;
      resolutionAggregation[r].issues.push(issue);
    });

    const resolutionData = Object.values(resolutionAggregation)
      .map((item, idx) => {
        item.fill = colors[item.name] || extraColors[idx % extraColors.length];
        return item;
      })
      .sort((a, b) => b.value - a.value);

    return {
      plannedCount: planned.length,
      unplannedCount: unplanned.length,
      totalCount: allQ3Issues.length,
      priorityData,
      resolutionData,
    };
  }, [linkedIssuesDataQ3, unplannedInfraIssuesQ3]);

  const creationTrendData = useMemo(() => {
    const monthsData: Record<
      string,
      {
        month: string;
        planned: number;
        unplanned: number;
        timestamp: number;
        plannedIssues: JiraIssue[];
        unplannedIssues: JiraIssue[];
      }
    > = {};

    const processIssues = (issues: JiraIssue[], type: "planned" | "unplanned") => {
      issues.forEach((issue) => {
        if (!issue || !issue.fields || !issue.fields.created) return;
        const createdDate = new Date(issue.fields.created);
        if (isNaN(createdDate.getTime())) return;

        const year = createdDate.getFullYear();
        const monthNum = createdDate.getMonth(); // 0-11
        const monthKey = `${year}-${String(monthNum + 1).padStart(2, "0")}`;

        const shortMonthNames = [
          "Jan",
          "Feb",
          "Mar",
          "Apr",
          "May",
          "Jun",
          "Jul",
          "Aug",
          "Sep",
          "Oct",
          "Nov",
          "Dec",
        ];
        const monthName = `${shortMonthNames[monthNum]} ${String(year).slice(-2)}`;

        if (!monthsData[monthKey]) {
          monthsData[monthKey] = {
            month: monthName,
            planned: 0,
            unplanned: 0,
            timestamp: new Date(year, monthNum, 1).getTime(),
            plannedIssues: [],
            unplannedIssues: [],
          };
        }

        monthsData[monthKey][type] += 1;
        if (type === "planned") {
          monthsData[monthKey].plannedIssues.push(issue);
        } else {
          monthsData[monthKey].unplannedIssues.push(issue);
        }
      });
    };

    processIssues(isQ2Active ? (linkedIssuesDataQ2 || []) : (linkedIssuesDataQ3 || []), "planned");
    processIssues(isQ2Active ? (unplannedInfraIssues || []) : (unplannedInfraIssuesQ3 || []), "unplanned");

    return Object.values(monthsData).sort((a, b) => a.timestamp - b.timestamp);
  }, [isQ2Active, linkedIssuesDataQ2, linkedIssuesDataQ3, unplannedInfraIssues, unplannedInfraIssuesQ3]);

  const q2Q3ComparisonData = useMemo(() => {
    const q2Planned = linkedIssuesDataQ2 || [];
    const q3Planned = linkedIssuesDataQ3 || [];
    const q2Unplanned = unplannedInfraIssues || [];
    const q3Unplanned = unplannedInfraIssuesQ3 || [];
    const allQ2Issues = [...q2Planned, ...q2Unplanned];
    const allQ3Issues = [...q3Planned, ...q3Unplanned];

    const percent = (value: number, total: number) =>
      total > 0 ? Number(((value / total) * 100).toFixed(1)) : 0;
    const deltaPercent = (q2Value: number, q3Value: number) => {
      if (q2Value === 0) return q3Value === 0 ? 0 : 100;
      return Number((((q3Value - q2Value) / q2Value) * 100).toFixed(1));
    };
    const uniqueIssues = (issues: JiraIssue[]) =>
      Array.from(
        new Map(
          issues
            .filter((issue): issue is JiraIssue => Boolean(issue && issue.key))
            .map((issue) => [issue.key, issue]),
        ).values(),
      );

    const makeMetric = (
      id: string,
      label: string,
      q2Issues: JiraIssue[],
      q3Issues: JiraIssue[],
      lowerIsBetter: boolean,
      description: string,
    ) => {
      const q2 = q2Issues.length;
      const q3 = q3Issues.length;
      const delta = q3 - q2;
      const isPositive = delta === 0 || (lowerIsBetter ? delta < 0 : delta > 0);
      return {
        id,
        label,
        description,
        q2,
        q3,
        delta,
        deltaPercent: deltaPercent(q2, q3),
        q2Issues,
        q3Issues,
        lowerIsBetter,
        isPositive,
        status:
          delta === 0
            ? "Stable"
            : lowerIsBetter
              ? delta < 0
                ? "Improved"
                : "Needs attention"
              : delta > 0
                ? "Increased"
                : "Declined",
      };
    };

    const plannedMetric = makeMetric(
      "planned",
      "Planned Tickets",
      q2Planned,
      q3Planned,
      false,
      "Baseline scope linked to the PI planning parent tickets.",
    );
    const createdMetric = makeMetric(
      "created",
      "Created Tickets",
      piPlanningTotalCreatedIssues,
      piPlanningTotalCreatedIssuesQ3,
      false,
      "Tickets created during each quarter window.",
    );
    const resolvedMetric = makeMetric(
      "resolved",
      "Resolved / Done",
      piPlanningResolvedAllIssues,
      piPlanningResolvedAllIssuesQ3,
      false,
      "Resolved and done tickets in the PI context.",
    );
    const regressionMetric = makeMetric(
      "regression",
      "Confirmed Regression",
      piPlanningCustomIssues,
      piPlanningCustomIssuesQ3,
      true,
      "Confirmed regression volume where lower Q3 is better.",
    );
    const itRegressionMetric = makeMetric(
      "itRegression",
      "IT ISD Regression",
      piPlanningItRegressionIssues,
      piPlanningItRegressionIssuesQ3,
      true,
      "IT ISD regression label comparison.",
    );
    const mtfRegressionMetric = makeMetric(
      "mtfRegression",
      "MTF ISD Regression",
      piPlanningMtfRegressionIssues,
      piPlanningMtfRegressionIssuesQ3,
      true,
      "MTF ISD regression label comparison.",
    );
    const hwIssueMetric = makeMetric(
      "hwIssue",
      "HW Issues",
      piPlanningHwIssues,
      piPlanningHwIssuesQ3,
      true,
      "Hardware issue label comparison.",
    );
    const rdIssueMetric = makeMetric(
      "rdIssue",
      "R&D Issues",
      piPlanningRdIssues,
      piPlanningRdIssuesQ3,
      true,
      "R&D issue label comparison.",
    );
    const andiSdkMetric = makeMetric(
      "andiSdk",
      "AndiSDK Issues",
      piPlanningAndiSdkIssues,
      piPlanningAndiSdkIssuesQ3,
      true,
      "AndiSDK issue label comparison.",
    );
    const noRegressionMetric = makeMetric(
      "noRegression",
      "No Regression",
      piPlanningNoRegressionIssues,
      piPlanningNoRegressionIssuesQ3,
      false,
      "False-positive regression closures and no-regression confirmations.",
    );
    const rejectedMetric = makeMetric(
      "rejected",
      "Rejected Tickets",
      piPlanningRejectedIssues,
      piPlanningRejectedIssuesQ3,
      true,
      "Rejected or declined tickets where lower Q3 is better.",
    );
    const unplannedMetric = makeMetric(
      "unplanned",
      "Unplanned Infra",
      q2Unplanned,
      q3Unplanned,
      true,
      "Unplanned infrastructure workload where lower Q3 share is better.",
    );

    const metricComparison = [
      plannedMetric,
      createdMetric,
      resolvedMetric,
      regressionMetric,
      itRegressionMetric,
      mtfRegressionMetric,
      hwIssueMetric,
      rdIssueMetric,
      andiSdkMetric,
      noRegressionMetric,
      rejectedMetric,
      unplannedMetric,
    ];

    const categoryPalette = [
      "#3B82F6",
      "#10B981",
      "#F59E0B",
      "#EF4444",
      "#8B5CF6",
      "#06B6D4",
      "#EC4899",
      "#14B8A6",
      "#64748B",
    ];

    const buildCategoryComparison = (
      q2Issues: JiraIssue[],
      q3Issues: JiraIssue[],
      getName: (issue: JiraIssue) => string,
    ) => {
      const grouped = new Map<
        string,
        {
          name: string;
          q2: number;
          q3: number;
          q2Issues: JiraIssue[];
          q3Issues: JiraIssue[];
          fill: string;
        }
      >();

      const addIssue = (issue: JiraIssue, quarter: "q2" | "q3") => {
        const rawName = getName(issue);
        const name = rawName && rawName.trim() ? rawName : "Unspecified";
        if (!grouped.has(name)) {
          grouped.set(name, {
            name,
            q2: 0,
            q3: 0,
            q2Issues: [],
            q3Issues: [],
            fill: categoryPalette[grouped.size % categoryPalette.length],
          });
        }
        const entry = grouped.get(name)!;
        entry[quarter] += 1;
        if (quarter === "q2") {
          entry.q2Issues.push(issue);
        } else {
          entry.q3Issues.push(issue);
        }
      };

      q2Issues.forEach((issue) => addIssue(issue, "q2"));
      q3Issues.forEach((issue) => addIssue(issue, "q3"));

      return Array.from(grouped.values())
        .map((entry) => ({
          ...entry,
          q2Percent: percent(entry.q2, q2Issues.length),
          q3Percent: percent(entry.q3, q3Issues.length),
          delta: entry.q3 - entry.q2,
          deltaPercent: deltaPercent(entry.q2, entry.q3),
          total: entry.q2 + entry.q3,
        }))
        .sort((a, b) => b.total - a.total);
    };

    const issueTypeComparison = buildCategoryComparison(
      q2Planned,
      q3Planned,
      (issue) => issue.fields?.issuetype?.name || "Unspecified",
    );
    const plannedResolutionComparison = buildCategoryComparison(
      q2Planned,
      q3Planned,
      (issue) => issue.fields?.resolution?.name || "Unresolved",
    );

    const projectMeta = [
      { key: "PT", fill: "#3B82F6", softClass: "from-blue-50 to-white border-blue-100 text-blue-700" },
    ];
    const getProjectIssues = (issues: JiraIssue[], projectKey: string) =>
      issues.filter((issue) =>
        issue?.key?.toUpperCase().startsWith(projectKey.toUpperCase() + "-"),
      );

    const projectComparison = projectMeta.map((project) => {
      const q2ProjectPlanned = getProjectIssues(q2Planned, project.key);
      const q3ProjectPlanned = getProjectIssues(q3Planned, project.key);
      const q2ProjectUnplanned = getProjectIssues(q2Unplanned, project.key);
      const q3ProjectUnplanned = getProjectIssues(q3Unplanned, project.key);
      const q2ProjectResolved = getProjectIssues(piPlanningResolvedAllIssues, project.key);
      const q3ProjectResolved = getProjectIssues(piPlanningResolvedAllIssuesQ3, project.key);
      const q2ProjectRejected = getProjectIssues(piPlanningRejectedIssues, project.key);
      const q3ProjectRejected = getProjectIssues(piPlanningRejectedIssuesQ3, project.key);
      const q2ProjectRegression = getProjectIssues(piPlanningCustomIssues, project.key);
      const q3ProjectRegression = getProjectIssues(piPlanningCustomIssuesQ3, project.key);
      const q2ProjectIssues = uniqueIssues([
        ...q2ProjectPlanned,
        ...q2ProjectUnplanned,
        ...q2ProjectResolved,
        ...q2ProjectRejected,
        ...q2ProjectRegression,
      ]);
      const q3ProjectIssues = uniqueIssues([
        ...q3ProjectPlanned,
        ...q3ProjectUnplanned,
        ...q3ProjectResolved,
        ...q3ProjectRejected,
        ...q3ProjectRegression,
      ]);

      return {
        project: project.key,
        fill: project.fill,
        softClass: project.softClass,
        q2Planned: q2ProjectPlanned.length,
        q3Planned: q3ProjectPlanned.length,
        q2Unplanned: q2ProjectUnplanned.length,
        q3Unplanned: q3ProjectUnplanned.length,
        q2Resolved: q2ProjectResolved.length,
        q3Resolved: q3ProjectResolved.length,
        q2Rejected: q2ProjectRejected.length,
        q3Rejected: q3ProjectRejected.length,
        q2Regression: q2ProjectRegression.length,
        q3Regression: q3ProjectRegression.length,
        q2Issues: q2ProjectIssues,
        q3Issues: q3ProjectIssues,
        q2Total: q2ProjectIssues.length,
        q3Total: q3ProjectIssues.length,
        totalDelta: q3ProjectIssues.length - q2ProjectIssues.length,
        totalDeltaPercent: deltaPercent(q2ProjectIssues.length, q3ProjectIssues.length),
      };
    });

    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const toMonthlyBuckets = (planned: JiraIssue[], unplanned: JiraIssue[]) => {
      const buckets: Record<
        string,
        {
          label: string;
          timestamp: number;
          planned: number;
          unplanned: number;
          plannedIssues: JiraIssue[];
          unplannedIssues: JiraIssue[];
          issues: JiraIssue[];
        }
      > = {};
      const addIssue = (issue: JiraIssue, type: "planned" | "unplanned") => {
        const created = issue.fields?.created;
        if (!created) return;
        const createdDate = new Date(created);
        if (isNaN(createdDate.getTime())) return;
        const monthKey = `${createdDate.getFullYear()}-${String(createdDate.getMonth() + 1).padStart(2, "0")}`;
        if (!buckets[monthKey]) {
          buckets[monthKey] = {
            label: `${monthNames[createdDate.getMonth()]} ${String(createdDate.getFullYear()).slice(-2)}`,
            timestamp: new Date(createdDate.getFullYear(), createdDate.getMonth(), 1).getTime(),
            planned: 0,
            unplanned: 0,
            plannedIssues: [],
            unplannedIssues: [],
            issues: [],
          };
        }
        buckets[monthKey][type] += 1;
        buckets[monthKey].issues.push(issue);
        if (type === "planned") {
          buckets[monthKey].plannedIssues.push(issue);
        } else {
          buckets[monthKey].unplannedIssues.push(issue);
        }
      };

      planned.forEach((issue) => addIssue(issue, "planned"));
      unplanned.forEach((issue) => addIssue(issue, "unplanned"));
      return Object.values(buckets).sort((a, b) => a.timestamp - b.timestamp);
    };

    const q2Buckets = toMonthlyBuckets(q2Planned, q2Unplanned);
    const q3Buckets = toMonthlyBuckets(q3Planned, q3Unplanned);
    const trendData = Array.from({ length: Math.max(q2Buckets.length, q3Buckets.length) }).map((_, index) => {
      const q2 = q2Buckets[index];
      const q3 = q3Buckets[index];
      const q2Total = (q2?.planned || 0) + (q2?.unplanned || 0);
      const q3Total = (q3?.planned || 0) + (q3?.unplanned || 0);
      return {
        period: `Month ${index + 1}`,
        q2Label: q2?.label || "No Q2 data",
        q3Label: q3?.label || "No Q3 data",
        q2Total,
        q3Total,
        q2Planned: q2?.planned || 0,
        q3Planned: q3?.planned || 0,
        q2Unplanned: q2?.unplanned || 0,
        q3Unplanned: q3?.unplanned || 0,
        delta: q3Total - q2Total,
        q2PlannedIssues: q2?.plannedIssues || [],
        q3PlannedIssues: q3?.plannedIssues || [],
        q2UnplannedIssues: q2?.unplannedIssues || [],
        q3UnplannedIssues: q3?.unplannedIssues || [],
        q2Issues: q2?.issues || [],
        q3Issues: q3?.issues || [],
      };
    });

    const q2ResolvedRate = percent(piPlanningResolvedAllIssues.length, piPlanningTotalCreatedIssues.length || allQ2Issues.length);
    const q3ResolvedRate = percent(piPlanningResolvedAllIssuesQ3.length, piPlanningTotalCreatedIssuesQ3.length || allQ3Issues.length);
    const q2RejectedRate = percent(piPlanningRejectedIssues.length, piPlanningTotalCreatedIssues.length || allQ2Issues.length);
    const q3RejectedRate = percent(piPlanningRejectedIssuesQ3.length, piPlanningTotalCreatedIssuesQ3.length || allQ3Issues.length);
    const q2UnplannedShare = percent(q2Unplanned.length, allQ2Issues.length);
    const q3UnplannedShare = percent(q3Unplanned.length, allQ3Issues.length);
    const strongestProjectShift = projectComparison.reduce((best, project) =>
      Math.abs(project.totalDelta) > Math.abs(best.totalDelta) ? project : best,
    projectComparison[0]);

    const insights = [
      {
        title: regressionMetric.isPositive ? "Regression pressure improved" : "Regression pressure increased",
        description: `Confirmed regressions moved from ${regressionMetric.q2} in Q2 to ${regressionMetric.q3} in Q3 (${regressionMetric.delta >= 0 ? "+" : ""}${regressionMetric.delta}, ${regressionMetric.deltaPercent}%).`,
        tone: regressionMetric.isPositive ? "emerald" : "rose",
        issues: regressionMetric.q3Issues,
        type: "Q3 Confirmed Regression",
      },
      {
        title: q3ResolvedRate >= q2ResolvedRate ? "Resolution rate improved" : "Resolution rate declined",
        description: `Resolved/created rate changed from ${q2ResolvedRate}% in Q2 to ${q3ResolvedRate}% in Q3 (${(q3ResolvedRate - q2ResolvedRate).toFixed(1)} pts).`,
        tone: q3ResolvedRate >= q2ResolvedRate ? "emerald" : "amber",
        issues: piPlanningResolvedAllIssuesQ3,
        type: "Q3 Resolved / Done Tickets",
      },
      {
        title: q3UnplannedShare <= q2UnplannedShare ? "Unplanned share is healthier" : "Unplanned share needs attention",
        description: `Unplanned work share changed from ${q2UnplannedShare}% in Q2 to ${q3UnplannedShare}% in Q3 across planned and unplanned scope.`,
        tone: q3UnplannedShare <= q2UnplannedShare ? "emerald" : "rose",
        issues: q3Unplanned,
        type: "Q3 Unplanned Infrastructure",
      },
      {
        title: `${strongestProjectShift.project} has the biggest portfolio shift`,
        description: `${strongestProjectShift.project} moved from ${strongestProjectShift.q2Total} tracked tickets in Q2 to ${strongestProjectShift.q3Total} in Q3 (${strongestProjectShift.totalDelta >= 0 ? "+" : ""}${strongestProjectShift.totalDelta}).`,
        tone: strongestProjectShift.totalDelta >= 0 ? "blue" : "slate",
        issues: strongestProjectShift.q3Issues,
        type: `${strongestProjectShift.project} Q3 Comparison Scope`,
      },
      {
        title: q3RejectedRate <= q2RejectedRate ? "Rejection rate improved" : "Rejection rate increased",
        description: `Rejected/created rate changed from ${q2RejectedRate}% in Q2 to ${q3RejectedRate}% in Q3 (${(q3RejectedRate - q2RejectedRate).toFixed(1)} pts).`,
        tone: q3RejectedRate <= q2RejectedRate ? "emerald" : "rose",
        issues: piPlanningRejectedIssuesQ3,
        type: "Q3 Rejected Tickets",
      },
    ];

    return {
      hasAnyData: allQ2Issues.length + allQ3Issues.length + metricComparison.reduce((sum, metric) => sum + metric.q2 + metric.q3, 0) > 0,
      q2Issues: allQ2Issues,
      q3Issues: allQ3Issues,
      q2Totals: {
        planned: q2Planned.length,
        unplanned: q2Unplanned.length,
        total: allQ2Issues.length,
        resolvedRate: q2ResolvedRate,
        rejectedRate: q2RejectedRate,
        unplannedShare: q2UnplannedShare,
      },
      q3Totals: {
        planned: q3Planned.length,
        unplanned: q3Unplanned.length,
        total: allQ3Issues.length,
        resolvedRate: q3ResolvedRate,
        rejectedRate: q3RejectedRate,
        unplannedShare: q3UnplannedShare,
      },
      headlineCards: [plannedMetric, resolvedMetric, regressionMetric, rejectedMetric, unplannedMetric, noRegressionMetric],
      metricComparison,
      issueTypeComparison,
      plannedResolutionComparison,
      projectComparison,
      trendData,
      insights,
    };
  }, [
    linkedIssuesDataQ2,
    linkedIssuesDataQ3,
    unplannedInfraIssues,
    unplannedInfraIssuesQ3,
    piPlanningTotalCreatedIssues,
    piPlanningTotalCreatedIssuesQ3,
    piPlanningResolvedAllIssues,
    piPlanningResolvedAllIssuesQ3,
    piPlanningCustomIssues,
    piPlanningCustomIssuesQ3,
    piPlanningItRegressionIssues,
    piPlanningItRegressionIssuesQ3,
    piPlanningMtfRegressionIssues,
    piPlanningMtfRegressionIssuesQ3,
    piPlanningHwIssues,
    piPlanningHwIssuesQ3,
    piPlanningRdIssues,
    piPlanningRdIssuesQ3,
    piPlanningAndiSdkIssues,
    piPlanningAndiSdkIssuesQ3,
    piPlanningNoRegressionIssues,
    piPlanningNoRegressionIssuesQ3,
    piPlanningRejectedIssues,
    piPlanningRejectedIssuesQ3,
  ]);

  const piNoRegressionStats = useMemo(() => {
    const isQ2 = piPlanningTab === "q2";
    const issues = isQ2 ? piPlanningNoRegressionIssues : piPlanningNoRegressionIssuesQ3;
    const total = issues.length;
    
    // 1. By Project
    let tefCount = 0;
    let hopeCount = 0;
    let ciCount = 0;
    let otherProjectCount = 0;

    issues.forEach((issue) => {
      if (!issue || !issue.key) return;
      const keyUpper = issue.key.toUpperCase();
      if (keyUpper.startsWith("PT-")) {
        tefCount++;
      } else {
        otherProjectCount++;
      }
    });

    const projectData = [];
    if (tefCount > 0) {
      projectData.push({
        name: "PT",
        value: tefCount,
        percentage: total > 0 ? parseFloat(((tefCount / total) * 100).toFixed(1)) : 0,
        fill: "#0EA5E9", // sky-500
      });
    }
    if (otherProjectCount > 0) {
      projectData.push({
        name: "Other",
        value: otherProjectCount,
        percentage: total > 0 ? parseFloat(((otherProjectCount / total) * 100).toFixed(1)) : 0,
        fill: "#94A3B8", // slate-400
      });
    }

    // 2. By Issue Type
    const typeCounts: Record<string, number> = {};
    issues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const type = issue.fields.issuetype?.name || "Unspecified";
      typeCounts[type] = (typeCounts[type] || 0) + 1;
    });

    // Elegant colors for issue types
    const typeCellColors = [
      "#10B981", // emerald-500
      "#8B5CF6", // violet-500
      "#F59E0B", // amber-500
      "#EC4899", // pink-500
      "#06B6D4", // cyan-500
      "#EF4444", // red-500
      "#14B8A6", // teal-500
      "#3B82F6", // blue-500
    ];

    const issueTypeData = Object.entries(typeCounts).map(([name, count], index) => {
      const percentage = total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0;
      return {
        name,
        value: count,
        percentage,
        fill: typeCellColors[index % typeCellColors.length],
      };
    }).sort((a, b) => b.value - a.value);

    // 3. By Resolution
    const resCounts: Record<string, number> = {};
    issues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const resName = issue.fields.resolution?.name || "Unresolved";
      resCounts[resName] = (resCounts[resName] || 0) + 1;
    });

    const resolutionCellColors = [
      "#4F46E5", // indigo-600
      "#10B981", // emerald-500
      "#F59E0B", // amber-500
      "#EF4444", // red-500
      "#8B5CF6", // violet-500
      "#06B6D4", // cyan-500
      "#EC4899", // pink-500
      "#64748B", // slate-500
    ];

    const resolutionData = Object.entries(resCounts).map(([name, count], index) => {
      const percentage = total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0;
      return {
        name,
        value: count,
        percentage,
        fill: resolutionCellColors[index % resolutionCellColors.length],
      };
    }).sort((a, b) => b.value - a.value);

    return {
      projectData,
      issueTypeData,
      resolutionData,
      total,
    };
  }, [piPlanningNoRegressionIssues, piPlanningNoRegressionIssuesQ3, piPlanningTab]);

  const uniqueSprints = useMemo(() => {
    const sprintMap = new Map<number, Sprint>();
    allIssues.forEach((issue) => {
      getSprints(issue).forEach((s) => {
        sprintMap.set(s.id, s);
      });
    });
    piPlanningTotalCreatedIssues.forEach((issue) => {
      getSprints(issue).forEach((s) => {
        sprintMap.set(s.id, s);
      });
    });
    return Array.from(sprintMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [allIssues, piPlanningTotalCreatedIssues]);

  const uniqueExplorerProjectFields = useMemo(() => {
    const values = new Set<string>();
    allIssues.forEach((issue) => {
      const val = issue?.fields?.customfield_10108;
      if (val) {
        const name =
          typeof val === "object" && val !== null
            ? val.value || val.name || val.id
            : val;
        if (name) {
          values.add(name.toString().trim());
        }
      }
    });
    return Array.from(values).sort();
  }, [allIssues]);

  const baseExplorerIssues = useMemo(() => {
    return allIssues.filter((issue) => {
      if (!issue || !issue.fields) return false;
      const issueSprints = getSprintNames(issue);
      const sprintMatch =
        selectedSprint === "All" ||
        issueSprints.some(
          (s) => s.toLowerCase() === selectedSprint.toLowerCase(),
        );
      const componentMatch =
        selectedExplorerComp === "All" ||
        issue.fields.components?.some(
          (c: any) => c.name === selectedExplorerComp,
        );
      let projectFieldMatch = true;
      if (selectedExplorerProjectField !== "All") {
        const val = issue.fields?.customfield_10108;
        const name =
          typeof val === "object" && val !== null
            ? val.value || val.name || val.id
            : val;
        projectFieldMatch =
          name?.toString().trim() === selectedExplorerProjectField;
      }
      return sprintMatch && componentMatch && projectFieldMatch;
    });
  }, [
    allIssues,
    selectedSprint,
    selectedExplorerComp,
    selectedExplorerProjectField,
  ]);

  const backlogCandidates = useMemo(() => {
    const candidates = allIssues.filter((issue) => {
      if (!issue || !issue.fields) return false;
      const issueSprints = getSprintNames(issue);
      const isBacklog = issueSprints.length === 0;
      const matchesComp =
        selectedExplorerComp === "All" ||
        issue.fields.components?.some(
          (c: any) => c.name === selectedExplorerComp,
        );
      const isUnresolved =
        !issue.fields.resolution ||
        issue.fields.resolution?.name === "Unresolved";
      let matchesProjectField = true;
      if (selectedExplorerProjectField !== "All") {
        const val = issue.fields?.customfield_10108;
        const name =
          typeof val === "object" && val !== null
            ? val.value || val.name || val.id
            : val;
        matchesProjectField =
          name?.toString().trim() === selectedExplorerProjectField;
      }
      return isBacklog && matchesComp && isUnresolved && matchesProjectField;
    });

    // Helper to get priority weight
    const getPriorityWeight = (name: string) => {
      switch (name?.toLowerCase()) {
        case "highest":
          return 5;
        case "high":
          return 4;
        case "medium":
          return 3;
        case "low":
          return 2;
        case "lowest":
          return 1;
        default:
          return 0;
      }
    };

    return candidates.sort((a, b) => {
      const pA = getPriorityWeight(a.fields.priority?.name || "");
      const pB = getPriorityWeight(b.fields.priority?.name || "");
      if (pA !== pB) return pB - pA;

      const tA = a.fields.issuetype?.name || "";
      const tB = b.fields.issuetype?.name || "";
      return tA.localeCompare(tB);
    });
  }, [allIssues, selectedExplorerComp]);

  const availableAssignees = useMemo(() => {
    const rawAssignees = allIssues
      .map((i) => i.fields.assignee)
      .filter((a): a is any => !!a);

    // Use accountId, then name, then displayName as uniqueness key
    const uniqueMap = new Map();
    rawAssignees.forEach((a) => {
      const id = a.accountId || a.name || a.displayName;
      if (id && !uniqueMap.has(id)) {
        uniqueMap.set(id, a);
      }
    });

    return Array.from(uniqueMap.values()).sort((a: any, b: any) =>
      (a.displayName || "").localeCompare(b.displayName || ""),
    );
  }, [allIssues]);

  const filteredExplorerIssues = useMemo(() => {
    const filtered = baseExplorerIssues.filter((issue) => {
      const { key, summary, status, priority, assignee, estimate, isBlocked } =
        explorerColumnFilters;

      const keyMatch =
        !key || issue.key.toLowerCase().includes(key.toLowerCase());
      const summaryMatch =
        !summary ||
        issue.fields.summary.toLowerCase().includes(summary.toLowerCase());
      const statusMatch =
        status.length === 0 || status.includes(issue.fields.status?.name || "");
      const priorityMatch =
        priority.length === 0 ||
        priority.includes(issue.fields.priority?.name || "");
      const assigneeName = issue.fields.assignee?.displayName || "Unassigned";
      const assigneeMatch =
        assignee.length === 0 || assignee.includes(assigneeName);

      const estValue = (
        issue.fields.customfield_10508 ||
        issue.fields.customfield_10016 ||
        issue.fields.customfield_10008 ||
        issue.fields.customfield_10106 ||
        "-"
      ).toString();
      const estimateMatch =
        estimate.length === 0 || estimate.includes(estValue);

      const feedback = issueFeedback[issue.id] || {
        notes: [],
        isBlocked: false,
      };
      const isBlockedMatch =
        isBlocked === "All" ||
        (isBlocked === "Blocked" ? feedback.isBlocked : !feedback.isBlocked);

      return (
        keyMatch &&
        summaryMatch &&
        statusMatch &&
        priorityMatch &&
        assigneeMatch &&
        estimateMatch &&
        isBlockedMatch
      );
    });

    // ORDER BY issuetype DESC, key ASC, updated DESC
    return filtered.sort((a, b) => {
      // 1. issuetype DESC
      const typeA = a.fields.issuetype?.name || "";
      const typeB = b.fields.issuetype?.name || "";
      const typeCompare = typeB.localeCompare(typeA);
      if (typeCompare !== 0) return typeCompare;

      // 2. key ASC
      const keyA = a.key;
      const keyB = b.key;
      // Numeric sort for keys like PT-1, PT-2, PT-10
      const keyCompare = keyA.localeCompare(keyB, undefined, {
        numeric: true,
        sensitivity: "base",
      });
      if (keyCompare !== 0) return keyCompare;

      // 3. updated DESC
      const dateA = new Date(a.fields.updated).getTime();
      const dateB = new Date(b.fields.updated).getTime();
      return dateB - dateA;
    });
  }, [baseExplorerIssues, explorerColumnFilters, issueFeedback]);

  const explorerAchievementData = useMemo(() => {
    const achievedStatuses = [
      "Waiting for Customer Validation",
      "Resolved",
      "Closed",
      "Rejected",
    ];
    const issues = baseExplorerIssues;

    // Ticket Count achievements
    const achievedCount = issues.filter((i) => {
      const s = i.fields.status?.name?.toLowerCase();
      return achievedStatuses.some((as) => as.toLowerCase() === s);
    }).length;
    const remainingCount = issues.length - achievedCount;
    const percentage =
      issues.length > 0 ? Math.round((achievedCount / issues.length) * 100) : 0;

    // Story Points achievements
    let totalSP = 0;
    let achievedSP = 0;

    issues.forEach((i) => {
      const sp = getExplorerIssueStoryPoints(i);
      totalSP += sp;
      const s = i.fields.status?.name?.toLowerCase();
      if (achievedStatuses.some((as) => as.toLowerCase() === s)) {
        achievedSP += sp;
      }
    });

    const remainingSP = totalSP - achievedSP;
    const percentageSP =
      totalSP > 0 ? Math.round((achievedSP / totalSP) * 100) : 0;

    return {
      data: [
        { name: "Achieved", value: achievedCount, fill: "#10B981" },
        { name: "Remaining", value: remainingCount, fill: "#F1F5F9" },
      ],
      percentage,
      total: issues.length,
      achieved: achievedCount,

      spData: [
        { name: "Achieved SP", value: achievedSP, fill: "#6366F1" },
        { name: "Remaining SP", value: remainingSP, fill: "#F1F5F9" },
      ],
      percentageSP,
      totalSP,
      achievedSP,
    };
  }, [baseExplorerIssues]);

  const piPlanningSprintIssues = useMemo(() => {
    const combined = [...allIssues, ...piPlanningTotalCreatedIssues];
    const seen = new Set<string>();
    const uniqueIssues = combined.filter((issue) => {
      if (!issue || !issue.key) return false;
      if (seen.has(issue.key)) return false;
      seen.add(issue.key);
      return true;
    });

    return uniqueIssues.filter((issue) => {
      if (!issue || !issue.fields) return false;
      const issueSprints = getSprintNames(issue);
      const sprintMatch =
        selectedPiPlanningSprint === "All" ||
        issueSprints.some(
          (s) => s.toLowerCase() === selectedPiPlanningSprint.toLowerCase(),
        );
      const componentMatch =
        selectedPiPlanningComp === "All" ||
        issue.fields.components?.some(
          (c: any) => c.name === selectedPiPlanningComp,
        );

      const val = issue.fields?.customfield_10108;
      const name =
        typeof val === "object" && val !== null
          ? val.value || val.name || val.id
          : val;
      const projectFieldMatch = name?.toString().trim() === "projet_test";

      return sprintMatch && componentMatch && projectFieldMatch;
    });
  }, [
    allIssues,
    piPlanningTotalCreatedIssues,
    selectedPiPlanningSprint,
    selectedPiPlanningComp,
  ]);

  const piPlanningSprintAchievedIssues = useMemo(() => {
    const achievedStatuses = [
      "Waiting for Customer Validation",
      "Resolved",
      "Closed",
      "Rejected",
    ];
    return piPlanningSprintIssues.filter((i) => {
      const s = i.fields.status?.name?.toLowerCase();
      return achievedStatuses.some((as) => as.toLowerCase() === s);
    });
  }, [piPlanningSprintIssues]);

  const piPlanningSprintAchievementData = useMemo(() => {
    const achievedCount = piPlanningSprintAchievedIssues.length;
    const remainingCount = piPlanningSprintIssues.length - achievedCount;
    const percentage =
      piPlanningSprintIssues.length > 0
        ? Math.round((achievedCount / piPlanningSprintIssues.length) * 100)
        : 0;

    return {
      data: [
        { name: "Achieved", value: achievedCount, fill: "#10B981" },
        { name: "Remaining", value: remainingCount, fill: "#F1F5F9" },
      ],
      percentage,
      total: piPlanningSprintIssues.length,
      achieved: achievedCount,
    };
  }, [piPlanningSprintIssues, piPlanningSprintAchievedIssues]);

  const stuckTickets = useMemo(() => {
    const THRESHOLD_DAYS = 7;
    const now = new Date();

    return baseExplorerIssues
      .filter((issue) => {
        // 1. Check updated date
        const updatedDate = new Date(issue.fields.updated);
        const daysSinceUpdate =
          (now.getTime() - updatedDate.getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceUpdate < THRESHOLD_DAYS) return false;

        // 2. Check comments
        const hasComments = (issue.fields.comment?.total || 0) > 0;
        if (hasComments) return false;

        // 3. Check status changes in histories
        const histories = issue.changelog?.histories || [];
        const hasStatusChangeRecently = histories.some((h) => {
          const historyDate = new Date(h.created);
          const daysSinceHistory =
            (now.getTime() - historyDate.getTime()) / (1000 * 60 * 60 * 24);
          const isStatusChange = h.items.some(
            (item) => item.field === "status",
          );
          return daysSinceHistory < THRESHOLD_DAYS && isStatusChange;
        });
        if (hasStatusChangeRecently) return false;

        // Don't flag 'Done' tickets as stuck
        if (issue.fields.status?.statusCategory?.name === "Done") return false;

        return true;
      })
      .map((issue) => {
        const updatedDate = new Date(issue.fields.updated);
        const daysIdle = Math.floor(
          (now.getTime() - updatedDate.getTime()) / (1000 * 60 * 60 * 24),
        );

        const statusChanges = (issue.changelog?.histories || [])
          .filter((h) => h.items.some((item) => item.field === "status"))
          .sort(
            (a, b) =>
              new Date(b.created).getTime() - new Date(a.created).getTime(),
          );

        const lastStatusChange =
          statusChanges.length > 0 ? new Date(statusChanges[0].created) : null;
        const daysSinceStatusChange = lastStatusChange
          ? Math.floor(
              (now.getTime() - lastStatusChange.getTime()) /
                (1000 * 60 * 60 * 24),
            )
          : daysIdle;

        return {
          issue,
          daysIdle: Math.max(daysIdle, daysSinceStatusChange),
          lastUpdate: issue.fields.updated,
        };
      })
      .sort((a, b) => b.daysIdle - a.daysIdle);
  }, [baseExplorerIssues]);

  const Q2_LABELS = [
    "Sim_Q2_S1",
    "Sim_Q2_S2",
    "Sim_Q2_S3",
    "Sim_Q2_S4",
    "Sim_Q2_S5",
    "RC_Q2_S1",
    "RC_Q2_S2",
    "RC_Q2_S3",
    "RC_Q2_S4",
    "RC_Q2_S5",
  ];

  const Q3_LABELS = [
    "Sim_Q3_S1",
    "Sim_Q3_S2",
    "Sim_Q3_S3",
    "Sim_Q3_S4",
    "Sim_Q3_S5",
    "RC_Q3_S1",
    "RC_Q3_S2",
    "RC_Q3_S3",
    "RC_Q3_S4",
    "RC_Q3_S5",
  ];

  const q2AchievementData = useMemo(() => {
    const achievedStatuses = [
      "Waiting for Customer Validation",
      "Resolved",
      "Closed",
      "Rejected",
    ];
    const q2Issues = allIssues.filter((i) => {
      if (!i || !i.fields) return false;
      const labels = i.fields.labels || [];
      return Q2_LABELS.some((l) => labels.includes(l));
    });

    if (q2Issues.length === 0) return null;

    const achievedIssues = q2Issues.filter((i) => {
      const s = i.fields.status?.name?.toLowerCase();
      return achievedStatuses.some((as) => as.toLowerCase() === s);
    });

    const remainingIssues = q2Issues.filter((i) => !achievedIssues.includes(i));
    const percentage = Math.round(
      (achievedIssues.length / q2Issues.length) * 100,
    );

    return {
      total: q2Issues.length,
      achieved: achievedIssues.length,
      remaining: remainingIssues.length,
      achievedIssues,
      remainingIssues,
      percentage,
      issues: q2Issues,
      chartData: [
        { name: "Achieved", value: achievedIssues.length, fill: "#10B981" },
        { name: "Remaining", value: remainingIssues.length, fill: "#64748B" },
      ],
    };
  }, [allIssues, Q2_LABELS]);

  const q3AchievementData = useMemo(() => {
    const achievedStatuses = [
      "Waiting for Customer Validation",
      "Resolved",
      "Closed",
      "Rejected",
    ];
    const q3Issues = allIssues.filter((i) => {
      if (!i || !i.fields) return false;
      const labels = i.fields.labels || [];
      return Q3_LABELS.some((l) => labels.includes(l));
    });

    if (q3Issues.length === 0) return null;

    const achievedIssues = q3Issues.filter((i) => {
      const s = i.fields.status?.name?.toLowerCase();
      return achievedStatuses.some((as) => as.toLowerCase() === s);
    });

    const remainingIssues = q3Issues.filter((i) => !achievedIssues.includes(i));
    const percentage = Math.round(
      (achievedIssues.length / q3Issues.length) * 100,
    );

    return {
      total: q3Issues.length,
      achieved: achievedIssues.length,
      remaining: remainingIssues.length,
      achievedIssues,
      remainingIssues,
      percentage,
      issues: q3Issues,
      chartData: [
        { name: "Achieved", value: achievedIssues.length, fill: "#10B981" },
        { name: "Remaining", value: remainingIssues.length, fill: "#64748B" },
      ],
    };
  }, [allIssues, Q3_LABELS]);

  const piPlanningProjectStats = useMemo(() => {
    const filterByProj = (issues: JiraIssue[], prefix: string) =>
      issues.filter(
        (i) =>
          i &&
          i.key &&
          i.key.toUpperCase().startsWith(prefix.toUpperCase() + "-"),
      );

    return {
      resolved: {
        tef: filterByProj(piPlanningResolvedAllIssuesActive, "PT"),
        hope: filterByProj(piPlanningResolvedAllIssuesActive, "PT"),
        cip: filterByProj(piPlanningResolvedAllIssuesActive, "PT"),
      },
      rejected: {
        tef: filterByProj(piPlanningRejectedIssuesActive, "PT"),
        hope: filterByProj(piPlanningRejectedIssuesActive, "PT"),
        cip: filterByProj(piPlanningRejectedIssuesActive, "PT"),
      },
      created: {
        tef: filterByProj(piPlanningTotalCreatedIssuesActive, "PT"),
        hope: filterByProj(piPlanningTotalCreatedIssuesActive, "PT"),
        cip: filterByProj(piPlanningTotalCreatedIssuesActive, "PT"),
      },
    };
  }, [
    piPlanningResolvedAllIssuesActive,
    piPlanningRejectedIssuesActive,
    piPlanningTotalCreatedIssuesActive,
  ]);

  const piPlanningRejectedCriticalBlockerIssues = useMemo(() => {
    return piPlanningRejectedIssuesActive.filter((i) => {
      const p = i.fields.priority?.name?.trim().toLowerCase();
      return p === "critical" || p === "blocker";
    });
  }, [piPlanningRejectedIssuesActive]);

  const piPlanningRejectedByIssueType = useMemo(() => {
    const counts: Record<string, JiraIssue[]> = {};
    piPlanningRejectedIssuesActive.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const type = issue.fields.issuetype?.name || "Unspecified";
      if (!counts[type]) counts[type] = [];
      counts[type].push(issue);
    });

    const colorsPalette = [
      "#F43F5E", // rose-500
      "#8B5CF6", // violet-500
      "#3B82F6", // blue-500
      "#10B981", // emerald-500
      "#F59E0B", // amber-500
      "#06B6D4", // cyan-500
      "#EC4899", // pink-500
      "#64748B", // slate-500
    ];

    return Object.entries(counts).map(([name, issues], index) => {
      const percentage = piPlanningRejectedIssuesActive.length > 0
        ? Math.round((issues.length / piPlanningRejectedIssuesActive.length) * 100)
        : 0;
      return {
        name,
        count: issues.length,
        percentage,
        issues,
        color: colorsPalette[index % colorsPalette.length],
      };
    }).sort((a, b) => b.count - a.count);
  }, [piPlanningRejectedIssuesActive]);

  const depTefResolutionData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};

    piPlanningDepTefIssues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const statusName = issue.fields.status?.name || "Unknown";
      rawAggregation[statusName] = (rawAggregation[statusName] || 0) + 1;
      if (!issuesMap[statusName]) issuesMap[statusName] = [];
      issuesMap[statusName].push(issue);
    });

    const colorPalette = [
      "#a855f7",
      "#10b981",
      "#3b82f6",
      "#f59e0b",
      "#ef4444",
      "#14b8a6",
      "#94a3b8",
    ];
    return Object.entries(rawAggregation)
      .map(([name, value], idx) => ({
        name,
        value: value as number,
        issues: issuesMap[name],
        fill: ["To Do", "Backlog", "Open", "Unknown"].includes(name)
          ? "#94A3B8"
          : name === "Fixed" ||
              name === "Resolved" ||
              name === "Done" ||
              name === "Closed"
            ? "#10B981"
            : colorPalette[idx % colorPalette.length],
      }))
      .sort((a, b) => b.value - a.value);
  }, [piPlanningDepTefIssues]);

  const depHopeResolutionData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};

    piPlanningDepHopeIssues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const statusName = issue.fields.status?.name || "Unknown";
      rawAggregation[statusName] = (rawAggregation[statusName] || 0) + 1;
      if (!issuesMap[statusName]) issuesMap[statusName] = [];
      issuesMap[statusName].push(issue);
    });

    const colorPalette = [
      "#ec4899",
      "#10b981",
      "#3b82f6",
      "#f59e0b",
      "#ef4444",
      "#14b8a6",
      "#94a3b8",
    ];
    return Object.entries(rawAggregation)
      .map(([name, value], idx) => ({
        name,
        value: value as number,
        issues: issuesMap[name],
        fill: ["To Do", "Backlog", "Open", "Unknown"].includes(name)
          ? "#94A3B8"
          : name === "Fixed" ||
              name === "Resolved" ||
              name === "Done" ||
              name === "Closed"
            ? "#10B981"
            : colorPalette[idx % colorPalette.length],
      }))
      .sort((a, b) => b.value - a.value);
  }, [piPlanningDepHopeIssues]);

  const depCipResolutionData = useMemo(() => {
    const rawAggregation: { [key: string]: number } = {};
    const issuesMap: { [key: string]: JiraIssue[] } = {};

    piPlanningDepCipIssues.forEach((issue) => {
      if (!issue || !issue.fields) return;
      const statusName = issue.fields.status?.name || "Unknown";
      rawAggregation[statusName] = (rawAggregation[statusName] || 0) + 1;
      if (!issuesMap[statusName]) issuesMap[statusName] = [];
      issuesMap[statusName].push(issue);
    });

    const colorPalette = [
      "#0891b2",
      "#10b981",
      "#ec4899",
      "#f59e0b",
      "#ef4444",
      "#3b82f6",
      "#94a3b8",
    ];
    return Object.entries(rawAggregation)
      .map(([name, value], idx) => ({
        name,
        value: value as number,
        issues: issuesMap[name],
        fill: ["To Do", "Backlog", "Open", "Unknown"].includes(name)
          ? "#94A3B8"
          : name === "Fixed" ||
              name === "Resolved" ||
              name === "Done" ||
              name === "Closed"
            ? "#10B981"
            : colorPalette[idx % colorPalette.length],
      }))
      .sort((a, b) => b.value - a.value);
  }, [piPlanningDepCipIssues]);

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.text(
      `Weekly Jira Health Report - Project ${selectedProject.label}`,
      10,
      10,
    );
    doc.text(`Generated: ${new Date().toLocaleString()}`, 10, 20);

    const tableData = allIssues.map((i) => [
      i.key,
      i.fields.summary.substring(0, 40),
      i.fields.priority.name,
      i.fields.status.name,
      i.fields.assignee?.displayName || "Unassigned",
    ]);

    autoTable(doc, {
      head: [["Key", "Summary", "Priority", "Status", "Assignee"]],
      body: tableData,
      startY: 30,
    });

    doc.save("Jira_Health_Report.pdf");
  };

  if (!config) {
    return <SetupView onFinish={setConfig} />;
  }

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-[#0F172A] z-[1000] flex flex-col items-center justify-center gap-8">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative"
        >
          <div className="w-24 h-24 border-4 border-white/5 border-t-blue-500 rounded-full animate-spin" />
          <div className="absolute inset-0 flex items-center justify-center">
            <Shield
              className="w-8 h-8 text-blue-500 animate-pulse"
              fill="currentColor"
              fillOpacity={0.2}
            />
          </div>
        </motion.div>
        <div className="flex flex-col items-center gap-3 text-center px-6">
          <motion.h2
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-2xl font-black text-white tracking-tight"
          >
            Collecting Data of {selectedProject.label}
          </motion.h2>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-slate-400 font-medium text-lg dark:text-slate-300"
          >
            Please wait...
          </motion.p>
          <div className="mt-4 flex gap-1">
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                animate={{ scale: [1, 1.5, 1], opacity: [0.3, 1, 0.3] }}
                transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
                className="w-2 h-2 bg-blue-500 rounded-full"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 font-sans overflow-hidden transition-colors duration-300">
      {/* Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: isSidebarOpen ? 256 : 80 }}
        className="app-sidebar bg-[#1E293B] flex flex-col z-50 overflow-hidden"
      >
        <div className="p-6 flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-blue-400 rounded-xl flex items-center justify-center shrink-0 shadow-lg shadow-blue-500/20 border border-blue-400/30">
            <Shield
              className="text-white w-6 h-6"
              fill="currentColor"
              fillOpacity={0.2}
            />
          </div>
          <AnimatePresence>
            {isSidebarOpen && (
              <motion.h1
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="font-bold text-lg text-white whitespace-nowrap tracking-tight"
              >
                INFRA <span className="text-blue-400">FlowGuard</span>
              </motion.h1>
            )}
          </AnimatePresence>
        </div>

        {isAdmin && (
          <div className="px-4 py-2 mb-2">
            <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] block mb-2 px-2 dark:text-slate-300">
              Project Selection
            </label>
            <div className="space-y-1">
              {PROJECTS.map((project) => (
                <button
                  key={project.key}
                  onClick={() => setSelectedProjectKey(project.key)}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-all",
                    selectedProjectKey === project.key
                      ? "bg-blue-600 text-white shadow-lg shadow-blue-500/20"
                      : "text-slate-400 hover:bg-slate-800 hover:text-slate-200 dark:text-slate-300",
                  )}
                >
                  <div
                    className={cn(
                      "w-2 h-2 rounded-full",
                      selectedProjectKey === project.key
                        ? "bg-white dark:bg-slate-900"
                        : "bg-slate-600",
                    )}
                  />
                  <span className="text-xs font-bold uppercase tracking-widest">
                    {isSidebarOpen
                      ? project.label
                      : project.key.substring(0, 1)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        <nav className="flex-1 px-4 py-2 space-y-1 overflow-y-auto">
          {isAdmin && (
            <SidebarItem
              active={view === "dashboard"}
              onClick={() => setView("dashboard")}
              icon={LayoutDashboard}
              label="Dashboard"
              expanded={isSidebarOpen}
            />
          )}

          {isAdmin && (
            <>
              <SidebarItem
                active={view === "carryover"}
                onClick={() => setView("carryover")}
                icon={RefreshCw}
                label="Carry-over Analysis"
                expanded={isSidebarOpen}
              />
              <SidebarItem
                active={view === "backlog"}
                onClick={() => setView("backlog")}
                icon={AlertOctagon}
                label="Critical Backlog"
                expanded={isSidebarOpen}
              />
            </>
          )}

          {isAdmin && (
            <SidebarItem
              active={view === "tef_metrics"}
              onClick={() => setView("tef_metrics")}
              icon={BarChartIcon}
              label={`${selectedProject.label} Metrics`}
              expanded={isSidebarOpen}
            />
          )}
          <SidebarItem
            active={view === "pi_planning"}
            onClick={() => setView("pi_planning")}
            icon={BrainCircuit}
            label="PI Planning Metrics"
            expanded={isSidebarOpen}
          />
          <SidebarItem
            active={view === "pi_planning_analysis"}
            onClick={() => setView("pi_planning_analysis")}
            icon={ClipboardList}
            label="Regression Analysis"
            expanded={isSidebarOpen}
          />
          <SidebarItem
            active={view === "rejection_analysis"}
            onClick={() => setView("rejection_analysis")}
            icon={ClipboardList}
            label="Rejection Analysis"
            expanded={isSidebarOpen}
          />
          {isAdmin && (
            <SidebarItem
              active={view === "sprints_analysis"}
              onClick={() => setView("sprints_analysis")}
              icon={Layers}
              label="Sprints Analysis"
              expanded={isSidebarOpen}
            />
          )}

          {isAdmin && (
            <>
              <SidebarItem
                active={view === "sprint_explorer"}
                onClick={() => setView("sprint_explorer")}
                icon={Layers}
                label="Sprint Explorer"
                expanded={isSidebarOpen}
              />
              <SidebarItem
                active={view === "sprint_planning"}
                onClick={() => setView("sprint_planning")}
                icon={Calendar}
                label="Sprint Planning"
                expanded={isSidebarOpen}
              />
            </>
          )}
          
          <div className="pt-1 mt-1 border-t border-slate-700/50">
            <SidebarItem
              active={view === "ai_assistant"}
              onClick={() => setView("ai_assistant")}
              icon={MessageCircle}
              label="AI Assistant"
              expanded={isSidebarOpen}
            />
            <SidebarItem
              active={view === "qwen_analysis"}
              onClick={() => setView("qwen_analysis")}
              icon={BrainCircuit}
              label="Qwen Analysis"
              expanded={isSidebarOpen}
            />
          </div>
        </nav>

        {isAdmin && (
          <div className="p-4 border-t border-slate-700">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-2 h-2 rounded-full bg-green-400"></div>
              <span className="text-[10px] text-slate-400 font-mono uppercase dark:text-slate-300">
                {selectedProject.key} CONNECTED
              </span>
            </div>
            <button
              onClick={() => setView("settings")}
              className="block text-xs text-slate-400 hover:text-white transition-colors dark:text-slate-300"
            >
              Settings & Connection
            </button>
          </div>
        )}
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-8 shrink-0 transition-colors">
          <div className="flex items-center gap-3">
            {view === "dashboard" && (
              <LayoutDashboard size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "carryover" && (
              <RefreshCw size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "backlog" && (
              <AlertOctagon size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "estimation" && (
              <HelpCircle size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "old" && <Clock size={20} className="text-blue-600 dark:text-blue-400" />}
            {view === "tef_metrics" && (
              <BarChartIcon size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "pi_planning" && (
              <BrainCircuit size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "pi_planning_analysis" && (
              <ClipboardList size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "rejection_analysis" && (
              <ClipboardList size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "sprints_analysis" && (
              <Layers size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "sprint_explorer" && (
              <Layers size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "sprint_planning" && (
              <Calendar size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "settings" && (
              <Settings size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "ai_assistant" && (
              <MessageCircle size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            {view === "qwen_analysis" && (
              <BrainCircuit size={20} className="text-blue-600 dark:text-blue-400" />
            )}
            <h2
              id="view-title"
              className="text-lg font-bold text-slate-800 dark:text-slate-100 capitalize tracking-tight"
            >
              {view === "tef_metrics"
                ? `${selectedProject.label} Metrics`
                : view === "pi_planning"
                  ? "PI Planning Metrics"
                  : view === "pi_planning_analysis"
                    ? "Regression Analysis"
                  : view === "rejection_analysis"
                    ? "Rejection Analysis"
                  : view === "sprints_analysis"
                    ? "Sprints Analysis"
                  : view === "sprint_explorer"
                    ? "Sprint Explorer"
                    : view === "backlog"
                      ? "Critical Backlog"
                      : view === "carryover"
                        ? "Carry-over Analysis"
                        : view === "dashboard"
                          ? "Dashboard"
                          : view === "sprint_planning"
                            ? "Sprint Planning"
                            : view === "settings"
                              ? "Connection Settings"
                              : view === "old"
                                ? "Old ticket"
                                : view === "qwen_analysis"
                                  ? "Qwen Analysis"
                                : view === "ai_assistant"
                                  ? "AI Assistant"
                                : view.replace("_", " ")}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsDarkMode((v) => !v)}
              title={isDarkMode ? "Passer en thème clair" : "Passer en thème sombre"}
              aria-label={isDarkMode ? "Activer le thème clair" : "Activer le thème sombre"}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all active:scale-95 cursor-pointer shrink-0 text-[11px] font-bold"
            >
              {isDarkMode ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} className="text-indigo-600" />}
              <span className="hidden sm:inline">{isDarkMode ? "Light" : "Dark"}</span>
            </button>
            {isNotificationsSupported && (
              <button
                onClick={requestNotificationPermission}
                title={
                  notificationPermission === "granted"
                    ? "Notifications are active"
                    : notificationPermission === "denied"
                    ? "Notifications are blocked. Please reset site permissions in your browser address bar to enable."
                    : "Enable desktop alerts for changes"
                }
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-medium transition-all cursor-pointer active:scale-95 shrink-0",
                  notificationPermission === "granted"
                    ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400"
                    : notificationPermission === "denied"
                    ? "bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 cursor-not-allowed opacity-75"
                    : "bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 animate-pulse"
                )}
              >
                {notificationPermission === "granted" ? (
                  <>
                    <BellRing size={13} />
                    <span className="hidden md:inline">Alerts Active</span>
                  </>
                ) : notificationPermission === "denied" ? (
                  <>
                    <BellOff size={13} />
                    <span className="hidden md:inline">Alerts Blocked</span>
                  </>
                ) : (
                  <>
                    <Bell size={13} />
                    <span>Enable Alerts</span>
                  </>
                )}
              </button>
            )}

            {lastRefreshed && (
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                <span className="relative flex h-2 w-2">
                  {view === "qwen_analysis" || view === "ai_assistant" ? (
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                  ) : (
                    <>
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </>
                  )}
                </span>
                <span>
                  {view === "qwen_analysis" || view === "ai_assistant"
                    ? "Auto-sync paused (IA)"
                    : "Auto-syncing (2m)"}
                </span>
                <span className="text-slate-300 dark:text-slate-700 font-bold">•</span>
                <span>Last sync: {lastRefreshed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            )}
            {config && (
              <button
                onClick={() => fetchData(false)}
                disabled={isLoading}
                title="Force refresh data now"
                className="flex items-center justify-center p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-850 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-all disabled:opacity-50 active:scale-95 cursor-pointer shrink-0"
              >
                <RefreshCw size={14} className={cn(isLoading && "animate-spin")} />
              </button>
            )}
          </div>
        </header>

        <div
          id="main-scroll-container"
          className="flex-1 overflow-y-auto p-6 flex flex-col gap-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors"
        >
          <AnimatePresence>
            {!isNotificationPromptDismissed && notificationPermission === "default" && (
              <motion.div
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0, overflow: "hidden", margin: 0, padding: 0 }}
                className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-900 dark:to-slate-950 border border-blue-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm shrink-0"
              >
                <div className="flex items-center gap-3.5">
                  <div className="p-2.5 bg-blue-500 text-white rounded-xl shrink-0">
                    <BellRing size={20} className="animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                      Enable Real-Time Alerts
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                      Get instant desktop notifications when tickets are added, removed, or updated in Regression Metrics and Resolved & Rejected status sections.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-end">
                  <button
                    onClick={requestNotificationPermission}
                    className="px-4 py-2 bg-slate-900 dark:bg-blue-600 dark:hover:bg-blue-700 hover:bg-slate-800 active:scale-95 text-white text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer whitespace-nowrap"
                  >
                    Enable Notifications
                  </button>
                  <button
                    onClick={handleDismissPrompt}
                    className="px-3.5 py-2 bg-white dark:bg-slate-900 dark:border-slate-800 dark:hover:bg-slate-800 border border-slate-200 hover:bg-slate-50 active:scale-95 text-slate-600 dark:text-slate-400 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap"
                  >
                    Dismiss
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <section className={cn("animate-in fade-in slide-in-from-bottom-4 duration-500", view === "ai_assistant" ? "flex-1 flex flex-col min-h-0" : "space-y-6")}>
            {stickyMetric && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="mb-8 p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl relative overflow-hidden"
              >
                <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
                <div className="flex justify-between items-center mb-6">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-400">
                      {stickyMetric.type.includes("No Regression") ? (
                        <ArrowDown size={24} />
                      ) : stickyMetric.type.includes("Rejected") ? (
                        <XCircle size={24} />
                      ) : stickyMetric.type.includes("Regression") ? (
                        <AlertOctagon size={24} />
                      ) : stickyMetric.type.includes("Unplanned") ? (
                        <AlertTriangle size={24} />
                      ) : (
                        <Layers size={24} />
                      )}
                    </div>
                    <div>
                      <h3 className="text-white font-black text-xl tracking-tight">
                        {stickyMetric.type} Analysis
                      </h3>
                      <p className="text-slate-400 text-xs font-mono uppercase tracking-widest dark:text-slate-300">
                        {stickyMetric.month} •{" "}
                        {stickyMetric.issues?.length || 0} Tickets
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setStickyMetric(null)}
                    className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-all dark:text-slate-300"
                  >
                    <CloseIcon size={20} />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 max-h-[400px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-700">
                  {stickyMetric.issues
                    ?.filter((i) => i && i.fields)
                    .map((issue) => (
                      <StickyIssueCard
                        key={issue.id}
                        issue={issue}
                        config={config}
                        feedback={
                          issueFeedback[issue.id] || {
                            notes: [],
                            isBlocked: false,
                          }
                        }
                        updateFeedback={(updates) =>
                          setIssueFeedback((prev) => ({
                            ...prev,
                            [issue.id]: {
                              ...(prev[issue.id] || {
                                notes: [],
                                isBlocked: false,
                              }),
                              ...updates,
                            },
                          }))
                        }
                        getJiraLink={getJiraLink}
                      />
                    ))}
                </div>
              </motion.div>
            )}
            {view === "dashboard" && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  <StatCard
                    title="Carry-over Rate"
                    value={`${Math.round((carryOverData.length / (filteredIssuesForAnalysis.length || 1)) * 100)}%`}
                    icon={RefreshCw}
                    color="bg-orange-400"
                    onClick={() => setView("carryover")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (carryOverData.length /
                          (filteredIssuesForAnalysis.length || 1)) *
                          100,
                      ),
                    )}
                  />
                  <StatCard
                    title="Blockers (Backlog)"
                    value={criticalBacklog.length}
                    icon={AlertOctagon}
                    color="bg-red-500"
                    trend="Critical"
                    trendColor="text-red-500"
                    onClick={() => setView("backlog")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (criticalBacklog.length /
                          (filteredIssuesForAnalysis.length || 1)) *
                          100,
                      ),
                    )}
                  />
                  <StatCard
                    title="Unestimated"
                    value={missingEstimation.length}
                    icon={HelpCircle}
                    color="bg-blue-500"
                    trend="In sprint, no SP"
                    trendColor="text-slate-400"
                    onClick={() => setView("estimation")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (missingEstimation.length /
                          (filteredIssuesForAnalysis.length || 1)) *
                          100,
                      ),
                    )}
                  />
                  <StatCard
                    title="90d+ Old Tickets"
                    value={
                      oldTickets.filter(
                        (i) =>
                          (Date.now() - new Date(i.fields.created).getTime()) /
                            (1000 * 3600 * 24) >
                          90,
                      ).length
                    }
                    icon={Clock}
                    color="bg-red-700"
                    trend="Open >90d"
                    trendColor="text-red-600 font-bold"
                    onClick={() => setView("old")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (oldTickets.filter(
                          (i) =>
                            (Date.now() -
                              new Date(i.fields.created).getTime()) /
                              (1000 * 3600 * 24) >
                            90,
                        ).length /
                          (filteredIssuesForAnalysis.length || 1)) *
                          100,
                      ),
                    )}
                  />
                  <Card className="bg-slate-100 border-dashed border-slate-300 p-4">
                    <p className="text-[10px] font-bold text-slate-500 uppercase mb-2 dark:text-slate-300">
                      Project Context
                    </p>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400 dark:text-slate-300">Key:</span>{" "}
                        <span className="font-mono font-bold">
                          {selectedProject.key}
                        </span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400 dark:text-slate-300">Context:</span>{" "}
                        <span className="font-mono text-[9px] font-bold truncate">
                          {selectedProject.context}
                        </span>
                      </div>
                    </div>
                  </Card>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  <StatCard
                    title={`No Regression tickets ${selectedProject.label}`}
                    value={noRegressionIssues.length}
                    icon={ArrowDown}
                    color="bg-emerald-500"
                    trend="Regression = No"
                    onClick={() => setView("tef_metrics")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (noRegressionIssues.length /
                          (tefFilteredIssues.length || 1)) *
                          100,
                      ),
                    )}
                  />
                  <StatCard
                    title={`Rejected tickets ${selectedProject.label}`}
                    value={rejectedIssues.length}
                    icon={XCircle}
                    color="bg-zinc-500"
                    onClick={() => setView("tef_metrics")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (rejectedIssues.length /
                          (tefFilteredIssues.length || 1)) *
                          100,
                      ),
                    )}
                  />
                  <StatCard
                    title={`Unplanned tickets ${selectedProject.label}`}
                    value={unplannedIssues.length}
                    icon={BrainCircuit}
                    color="bg-purple-500"
                    onClick={() => setView("tef_metrics")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (unplannedIssues.length /
                          (tefFilteredIssues.length || 1)) *
                          100,
                      ),
                    )}
                  />
                  <StatCard
                    title="Potential Regressions"
                    value={potentialRegressions.length}
                    icon={AlertTriangle}
                    color="bg-orange-500"
                    trend="Yes + still open"
                    onClick={() => setView("tef_metrics")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (potentialRegressions.length /
                          (Math.max(
                            1,
                            potentialRegressions.length +
                              confirmedRegressions.length,
                          ))) *
                          100,
                      ),
                    )}
                  />
                  <StatCard
                    title={`Confirmed Regression ${selectedProject.label}`}
                    value={confirmedRegressions.length}
                    icon={AlertOctagon}
                    color="bg-red-600"
                    trend="Yes + Done"
                    onClick={() => setView("tef_metrics")}
                    progress={Math.min(
                      100,
                      Math.round(
                        (confirmedRegressions.length /
                          (Math.max(
                            1,
                            potentialRegressions.length +
                              confirmedRegressions.length,
                          ))) *
                          100,
                      ),
                    )}
                  />
                </div>

                <div className="grid grid-cols-12 gap-6 min-h-0">
                  <Card
                    title="Active Carry-over Analysis"
                    className="col-span-8 flex flex-col min-h-0"
                  >
                    <div className="overflow-x-auto flex-1 h-[400px]">
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-slate-50 border-b dark:bg-slate-900">
                          <tr className="text-[10px] text-slate-500 uppercase tracking-wider font-bold dark:text-slate-300">
                            <th className="px-4 py-3">Ticket</th>
                            <th className="px-4 py-3">Summary</th>
                            <th className="px-4 py-3 text-center">Risk</th>
                            <th className="px-4 py-3">Sprint Path</th>
                            <th className="px-4 py-3 text-right">Transfers</th>
                          </tr>
                        </thead>
                        <tbody className="text-sm divide-y divide-slate-100 dark:divide-slate-800">
                          {carryOverData.slice(0, 10).map((co) => (
                            <tr
                              key={co.issue.id}
                              className="hover:bg-slate-50 transition-colors cursor-pointer"
                              onClick={() => setView("carryover")}
                            >
                              <td
                                className="px-4 py-3 font-mono text-sm text-blue-600 font-bold"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <a
                                  href={getJiraLink(config.url, co.issue.key)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:underline"
                                >
                                  {co.issue.key}
                                </a>
                              </td>
                              <td className="px-4 py-3 truncate max-w-[200px]">
                                {co.issue.fields.summary}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <span
                                  className={cn(
                                    "w-2.5 h-2.5 inline-block rounded-full",
                                    co.risk === "red"
                                      ? "bg-red-500 shadow-[0_0_5px_rgba(239,68,68,0.5)]"
                                      : co.risk === "orange"
                                        ? "bg-orange-400"
                                        : "bg-green-500",
                                  )}
                                ></span>
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-300">
                                {co.history.join(" → ")}
                              </td>
                              <td className="px-4 py-3 text-right font-bold">
                                {co.transfers}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>

                  <div className="col-span-4 flex flex-col gap-6">
                    <Card
                      title="Estimation Health"
                      className="flex-1 cursor-pointer hover:border-blue-400 transition-colors"
                      onClick={() => setView("estimation")}
                    >
                      <div className="flex items-center gap-6 mb-6">
                        <div className="relative w-24 h-24 rounded-full border-[10px] border-blue-500 flex items-center justify-center">
                          <div
                            className="absolute inset-0 border-[10px] border-slate-100 rounded-full opacity-100 dark:border-slate-800"
                            style={{
                              clipPath:
                                "polygon(0 0, 100% 0, 100% 100%, 0 100%)",
                            }}
                          ></div>
                          <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                            {Math.round(
                              ((allIssues.length - missingEstimation.length) /
                                (allIssues.length || 1)) *
                                100,
                            )}
                            %
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                            <span className="text-[11px] text-slate-600 font-medium dark:text-slate-300">
                              Estimated (
                              {allIssues.length - missingEstimation.length})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-slate-200"></div>
                            <span className="text-[11px] text-slate-600 font-medium dark:text-slate-300">
                              Missing ({missingEstimation.length})
                            </span>
                          </div>
                        </div>
                      </div>
                      <div>
                        <h4 className="text-[10px] font-bold text-slate-500 uppercase mb-3 tracking-widest dark:text-slate-300">
                          Velocity Risk Score
                        </h4>
                        <div className="flex justify-between items-end h-16 gap-1">
                          <div className="flex-1 bg-slate-100 h-6 rounded-t"></div>
                          <div className="flex-1 bg-slate-100 h-8 rounded-t"></div>
                          <div className="flex-1 bg-blue-300 h-4 rounded-t"></div>
                          <div className="flex-1 bg-blue-500 h-14 rounded-t"></div>
                          <div className="flex-1 bg-blue-700 h-16 rounded-t"></div>
                          <div className="flex-1 bg-blue-900 h-10 rounded-t"></div>
                          <div className="flex-1 bg-slate-100 h-5 rounded-t"></div>
                        </div>
                        <div className="flex justify-between mt-2 text-[10px] text-slate-400 font-mono dark:text-slate-300">
                          <span>RC18</span>
                          <span>RC20</span>
                          <span>RC21</span>
                        </div>
                      </div>
                    </Card>
                  </div>
                </div>
              </>
            )}

            {view === "carryover" && (
              <div className="space-y-6">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4 dark:bg-slate-900 dark:border-slate-700">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                    Global Component Filter
                  </span>
                  <ComponentFilter
                    value={analysisCompFilter}
                    onChange={setAnalysisCompFilter}
                  />
                </div>
                <Card title="Intelligent Carry-Over Tracking">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 uppercase text-[10px] font-bold tracking-widest dark:text-zinc-300">
                          <th className="pb-4 pt-2 px-2">Ticket</th>
                          <th className="pb-4 pt-2 px-2">Principal Summary</th>
                          <th className="pb-4 pt-2 px-2">Status</th>
                          <th className="pb-4 pt-2 px-2">Path Evolution</th>
                          <th className="pb-4 pt-2 px-2">Transfers</th>
                          <th className="pb-4 pt-2 px-2 text-right">Risk</th>
                        </tr>
                      </thead>
                      <tbody>
                        {carryOverData.map((co) => (
                          <tr
                            key={co.issue.id}
                            className="border-b border-zinc-100 dark:border-zinc-800 group hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
                          >
                            <td className="py-4 px-2 font-mono text-sm text-blue-500 font-bold">
                              <a
                                href={getJiraLink(config.url, co.issue.key)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:underline"
                              >
                                {co.issue.key}
                              </a>
                            </td>
                            <td className="py-4 px-2 text-sm max-w-[300px] truncate text-slate-800 dark:text-slate-100">
                              {co.issue.fields.summary}
                            </td>
                            <td className="py-4 px-2">
                              <span className="px-2 py-1 bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-100 rounded text-[10px] font-bold uppercase tracking-wider">
                                {co.issue.fields.status.name}
                              </span>
                            </td>
                            <td className="py-4 px-2">
                              <div className="flex items-center gap-1 overflow-hidden max-w-[200px]">
                                {co.history.map((s, idx) => (
                                  <React.Fragment key={idx}>
                                    <span className="text-[10px] text-zinc-500 whitespace-nowrap bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 dark:text-zinc-300">
                                      {s.split(" ").pop()}
                                    </span>
                                    {idx < co.history.length - 1 && (
                                      <ChevronRight
                                        size={12}
                                        className="text-zinc-600 dark:text-zinc-300"
                                      />
                                    )}
                                  </React.Fragment>
                                ))}
                              </div>
                            </td>
                            <td className="py-4 px-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                              {co.transfers}
                            </td>
                            <td className="py-4 px-2 text-right">
                              <div
                                className={cn(
                                  "w-3 h-3 rounded-full inline-block shadow-sm",
                                  co.risk === "red"
                                    ? "bg-rose-500 shadow-rose-500/50"
                                    : co.risk === "orange"
                                      ? "bg-amber-500 shadow-amber-500/50"
                                      : "bg-emerald-500 shadow-emerald-500/50",
                                )}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {view === "backlog" && (
              <div className="space-y-6">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4 dark:bg-slate-900 dark:border-slate-700">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                    Global Component Filter
                  </span>
                  <ComponentFilter
                    value={analysisCompFilter}
                    onChange={setAnalysisCompFilter}
                  />
                </div>
                <Card title="Critical & Blocker Backlog Monitor">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {criticalBacklog.map((issue) => {
                      const age = Math.floor(
                        (Date.now() -
                          new Date(issue.fields.created).getTime()) /
                          (1000 * 60 * 60 * 24),
                      );
                      return (
                        <div
                          key={issue.id}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-900 dark:border-slate-700"
                        >
                          <div className="flex justify-between items-start mb-3">
                            <a
                              href={getJiraLink(config.url, issue.key)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-mono font-bold text-red-500 hover:underline"
                            >
                              {issue.key}
                            </a>
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                                issue.fields.priority.name === "Blocker"
                                  ? "bg-red-500 text-white"
                                  : "bg-orange-500 text-white",
                              )}
                            >
                              {issue.fields.priority.name}
                            </span>
                          </div>
                          <p className="text-sm font-medium mb-4 line-clamp-2">
                            {issue.fields.summary}
                          </p>
                          <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-300">
                            <span>
                              {issue.fields.assignee?.displayName ||
                                "Unassigned"}
                            </span>
                            <span
                              className={cn(
                                "font-bold",
                                age > 30
                                  ? "text-red-500"
                                  : age > 15
                                    ? "text-orange-500"
                                    : "",
                              )}
                            >
                              {age} days in backlog
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </div>
            )}

            {view === "estimation" && (
              <div className="space-y-6">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4 dark:bg-slate-900 dark:border-slate-700">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                    Global Component Filter
                  </span>
                  <ComponentFilter
                    value={analysisCompFilter}
                    onChange={setAnalysisCompFilter}
                  />
                </div>
                <Card title="Missing Estimation Analysis">
                  <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-8">
                    <div className="p-4 bg-slate-50 border border-slate-100 rounded-xl dark:bg-slate-900 dark:border-slate-800">
                      <p className="text-[10px] text-slate-400 mb-1 uppercase font-bold tracking-wider dark:text-slate-300">
                        Missing Estimates
                      </p>
                      <p className="text-2xl font-bold">
                        {missingEstimation.length}
                      </p>
                    </div>
                    <div className="p-4 bg-slate-50 border border-slate-100 rounded-xl dark:bg-slate-900 dark:border-slate-800">
                      <p className="text-[10px] text-slate-400 mb-1 uppercase font-bold tracking-wider dark:text-slate-300">
                        Coverage Rate
                      </p>
                      <p className="text-2xl font-bold">
                        {Math.round(
                          ((allIssues.length - missingEstimation.length) /
                            (allIssues.length || 1)) *
                            100,
                        )}
                        %
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 text-[10px] uppercase font-bold tracking-widest dark:border-slate-700 dark:text-slate-300">
                          <th className="p-2">Key</th>
                          <th className="p-2">Summary</th>
                          <th className="p-2">Priority</th>
                          <th className="p-2">Assignee</th>
                          <th className="p-2">Sprint</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {missingEstimation.map((issue) => (
                          <tr
                            key={issue.id}
                            className="hover:bg-slate-50 transition-colors"
                          >
                            <td className="p-2 font-mono text-sm text-blue-600 font-bold">
                              <a
                                href={getJiraLink(config.url, issue.key)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:underline"
                              >
                                {issue.key}
                              </a>
                            </td>
                            <td className="p-2 text-sm text-slate-700 dark:text-slate-200">
                              {issue.fields.summary}
                            </td>
                            <td className="p-2">
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 bg-slate-100 text-slate-600 rounded dark:text-slate-300">
                                {issue.fields.priority.name}
                              </span>
                            </td>
                            <td className="p-2 text-sm text-slate-600 dark:text-slate-300">
                              {issue.fields.assignee?.displayName ||
                                "Unassigned"}
                            </td>
                            <td className="p-2 text-xs text-slate-400 italic dark:text-slate-300">
                              {issue.fields.sprint?.[0]?.name || "Backlog"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {view === "old" && (
              <div className="space-y-6">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4 dark:bg-slate-900 dark:border-slate-700">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                    Global Component Filter
                  </span>
                  <ComponentFilter
                    value={analysisCompFilter}
                    onChange={setAnalysisCompFilter}
                  />
                </div>
                <Card title="Stale Tickets Archive (>30 Days)">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 text-[10px] font-bold uppercase tracking-widest dark:border-slate-700 dark:text-slate-300">
                          <th className="p-2">Key</th>
                          <th className="p-2">Summary</th>
                          <th className="p-2">Priority</th>
                          <th className="p-2">Age (Days)</th>
                          <th className="p-2 text-right">Risk Level</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {oldTickets
                          .sort(
                            (a, b) =>
                              new Date(a.fields.created).getTime() -
                              new Date(b.fields.created).getTime(),
                          )
                          .map((issue) => {
                            const age = Math.floor(
                              (Date.now() -
                                new Date(issue.fields.created).getTime()) /
                                (1000 * 60 * 60 * 24),
                            );
                            const riskColor =
                              age > 90
                                ? "text-red-700 font-extrabold"
                                : age > 60
                                  ? "text-red-500"
                                  : "text-orange-500";
                            return (
                              <tr
                                key={issue.id}
                                className="hover:bg-slate-50 transition-colors"
                              >
                                <td className="p-2 font-mono text-sm text-blue-600 font-bold">
                                  <a
                                    href={getJiraLink(config.url, issue.key)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:underline"
                                  >
                                    {issue.key}
                                  </a>
                                </td>
                                <td className="p-2 text-sm text-slate-700 dark:text-slate-200">
                                  {issue.fields.summary}
                                </td>
                                <td className="p-2">
                                  <span className="text-[10px] font-bold uppercase px-2 py-1 rounded bg-slate-100/80 border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300">
                                    {issue.fields.priority.name}
                                  </span>
                                </td>
                                <td className="p-2 text-sm font-bold">{age}</td>
                                <td className="p-2 text-right">
                                  <span
                                    className={cn(
                                      "text-[10px] font-bold tracking-tight uppercase px-2 py-0.5 rounded",
                                      age > 90
                                        ? "bg-red-100 text-red-700"
                                        : age > 60
                                          ? "bg-orange-50 text-orange-600"
                                          : "bg-slate-100 text-slate-500 dark:text-slate-300",
                                    )}
                                  >
                                    {age > 90
                                      ? "CRITICAL STALE"
                                      : age > 60
                                        ? "HIGH RISK"
                                        : "STALE"}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {view === "tef_metrics" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-6 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm dark:bg-slate-900 dark:border-slate-700">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
                      <Calendar size={20} />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                        Global Month
                      </span>
                      <select
                        value={tefGlobalMonth}
                        onChange={(e) => setTefGlobalMonth(e.target.value)}
                        className="bg-transparent border-none text-[11px] font-bold uppercase p-0 outline-none focus:ring-0 cursor-pointer text-slate-700 dark:text-slate-200"
                      >
                        <option value="All">All Time</option>
                        {/* Using unique months from allIssues instead of derived resolvedByPriorityData to ensure all months are available */}
                        {Array.from(
                          new Set(
                            allIssues.map((i) => {
                              const resDate =
                                i.fields.resolutiondate ||
                                (i.fields.status?.statusCategory?.name ===
                                "Done"
                                  ? i.fields.updated
                                  : null);
                              const d = new Date(resDate || i.fields.updated);
                              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
                            }),
                          ),
                        )
                          .sort()
                          .reverse()
                          .map((month) => (
                            <option key={month} value={month}>
                              {month}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="h-10 w-px bg-slate-100 hidden sm:block"></div>

                  <div className="flex items-center gap-3">
                    <div className="flex flex-col">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1 dark:text-slate-300">
                        Start Date
                      </span>
                      <input
                        type="date"
                        value={tefStartDate}
                        onChange={(e) => setTefStartDate(e.target.value)}
                        className="bg-slate-50 border border-slate-200 text-[11px] font-bold p-1 rounded-lg outline-none focus:ring-1 focus:ring-blue-500 text-slate-700 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex flex-col">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1 dark:text-slate-300">
                        End Date
                      </span>
                      <input
                        type="date"
                        value={tefEndDate}
                        onChange={(e) => setTefEndDate(e.target.value)}
                        className="bg-slate-50 border border-slate-200 text-[11px] font-bold p-1 rounded-lg outline-none focus:ring-1 focus:ring-blue-500 text-slate-700 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
                      />
                    </div>
                  </div>

                  <div className="ml-auto flex items-center gap-4">
                    {(tefStartDate ||
                      tefEndDate ||
                      tefGlobalMonth !== "All") && (
                      <button
                        onClick={() => {
                          setTefStartDate("");
                          setTefEndDate("");
                          setTefGlobalMonth("All");
                        }}
                        className="text-[10px] font-black text-blue-600 hover:text-blue-700 uppercase tracking-widest py-2 px-3 rounded-lg hover:bg-blue-50 transition-all flex items-center gap-2"
                      >
                        <RefreshCw size={12} /> Reset Timeline
                      </button>
                    )}
                    <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest bg-slate-100 px-3 py-1.5 rounded-full border border-slate-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300">
                      {tefFilteredIssues.length} Matches in Timeline
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-7 gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm transition-all items-end dark:bg-slate-900 dark:border-slate-700">
                  <MultiSelectFilter
                    label="No Regression Filter"
                    options={PT_COMPONENTS}
                    selected={noRegComp}
                    onChange={setNoRegComp}
                  />
                  <MultiSelectFilter
                    label="Rejected Filter"
                    options={PT_COMPONENTS}
                    selected={rejComp}
                    onChange={setRejComp}
                  />
                  <MultiSelectFilter
                    label="Confirmed Filter"
                    options={PT_COMPONENTS}
                    selected={confRegComp}
                    onChange={setConfRegComp}
                  />
                  <MultiSelectFilter
                    label="Potential Filter"
                    options={PT_COMPONENTS}
                    selected={potRegComp}
                    onChange={setPotRegComp}
                  />
                  <MultiSelectFilter
                    label="Res vs Created Filter"
                    options={PT_COMPONENTS}
                    selected={resCreatedComp}
                    onChange={setResCreatedComp}
                  />
                  <MultiSelectFilter
                    label="Res by Priority Filter"
                    options={PT_COMPONENTS}
                    selected={resPriorityComp}
                    onChange={setResPriorityComp}
                  />
                  <MultiSelectFilter
                    label="Res by Issue Types Filter"
                    options={PT_COMPONENTS}
                    selected={resIssueTypeComp}
                    onChange={setResIssueTypeComp}
                  />
                </div>

                <Card
                  title={`${selectedProject.label} Strategic Metrics Performance`}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2 dark:text-slate-300">
                        <ArrowDown size={16} className="text-emerald-500" /> No
                        Regression Tickets (Monthly)
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={noRegressionBreakdown}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip
                            content={<CustomMetricTooltip config={config} />}
                          />
                          <Bar
                            dataKey="count"
                            fill="#10B981"
                            radius={[4, 4, 0, 0]}
                            className="cursor-pointer"
                            onClick={(data) => {
                              if (data && data.issues) {
                                setStickyMetric({
                                  ...data,
                                  type: "No Regression",
                                });
                              }
                            }}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2 dark:text-slate-300">
                        <XCircle size={16} className="text-zinc-500 dark:text-zinc-300" /> Rejected
                        Tickets (Monthly)
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={rejectedBreakdown}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip
                            content={<CustomMetricTooltip config={config} />}
                          />
                          <Bar
                            dataKey="count"
                            fill="#71717A"
                            radius={[4, 4, 0, 0]}
                            className="cursor-pointer"
                            onClick={(data: any) => {
                              if (data && data.issues) {
                                setStickyMetric({ ...data, type: "Rejected" });
                              }
                            }}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2 dark:text-slate-300">
                        <AlertOctagon size={16} className="text-red-500" />{" "}
                        Confirmed Regression (Monthly)
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <AreaChart
                          data={confirmedBreakdown}
                          onClick={(data: any) => {
                            const index = data?.activeTooltipIndex;
                            const payload = data?.activePayload?.[0]?.payload;

                            if (index !== undefined && index >= 0) {
                              const item = confirmedBreakdown[index];
                              if (item)
                                setStickyMetric({
                                  ...item,
                                  type: "Confirmed Regression",
                                });
                            } else if (payload && payload.issues) {
                              setStickyMetric({
                                ...payload,
                                type: "Confirmed Regression",
                              });
                            }
                          }}
                        >
                          <defs>
                            <linearGradient
                              id="colorReg"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="5%"
                                stopColor="#DC2626"
                                stopOpacity={0.8}
                              />
                              <stop
                                offset="95%"
                                stopColor="#DC2626"
                                stopOpacity={0}
                              />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <Tooltip
                            content={<CustomMetricTooltip config={config} />}
                          />
                          <Area
                            type="monotone"
                            dataKey="count"
                            stroke="#DC2626"
                            fillOpacity={1}
                            fill="url(#colorReg)"
                            className="cursor-pointer"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2 dark:text-slate-300">
                        <HelpCircle size={16} className="text-orange-500" />{" "}
                        Potential Regression (Monthly)
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <AreaChart
                          data={potentialBreakdown}
                          onClick={(data: any) => {
                            const index = data?.activeTooltipIndex;
                            const payload = data?.activePayload?.[0]?.payload;

                            if (index !== undefined && index >= 0) {
                              const item = potentialBreakdown[index];
                              if (item)
                                setStickyMetric({
                                  ...item,
                                  type: "Potential Regression",
                                });
                            } else if (payload && payload.issues) {
                              setStickyMetric({
                                ...payload,
                                type: "Potential Regression",
                              });
                            }
                          }}
                        >
                          <defs>
                            <linearGradient
                              id="colorPot"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="5%"
                                stopColor="#F59E0B"
                                stopOpacity={0.8}
                              />
                              <stop
                                offset="95%"
                                stopColor="#F59E0B"
                                stopOpacity={0}
                              />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <Tooltip
                            content={<CustomMetricTooltip config={config} />}
                          />
                          <Area
                            type="monotone"
                            dataKey="count"
                            stroke="#F59E0B"
                            fillOpacity={1}
                            fill="url(#colorPot)"
                            className="cursor-pointer"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="bg-slate-50/50 p-6 rounded-2xl border border-slate-100 shadow-inner dark:border-slate-800">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                        <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2 dark:text-slate-300">
                          <Shield size={16} className="text-blue-600" />{" "}
                          Reproducibility (All Tickets) Distribution
                        </h4>
                        <div className="text-[10px] font-bold text-slate-400 bg-white px-3 py-1 rounded-full border border-slate-100 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300">
                          {tefGlobalMonth === "All"
                            ? "Full Range"
                            : tefGlobalMonth}
                        </div>
                      </div>

                      <div className="h-[350px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={reproducibilityPieData.data}
                              cx="50%"
                              cy="45%"
                              innerRadius={70}
                              outerRadius={105}
                              paddingAngle={5}
                              dataKey="value"
                              nameKey="name"
                              label={({ percent }) =>
                                `${(percent * 100).toFixed(0)}%`
                              }
                              className="cursor-pointer outline-none"
                              onClick={(data: any) => {
                                if (data && data.issues) {
                                  setStickyMetric({
                                    month:
                                      tefGlobalMonth === "All"
                                        ? "Range"
                                        : tefGlobalMonth,
                                    issues: data.issues,
                                    type: `Reproducibility: ${data.name}`,
                                  });
                                }
                              }}
                            >
                              {reproducibilityPieData.data.map(
                                (entry, index) => (
                                  <Cell
                                    key={`cell-repro-${index}`}
                                    fill={entry.fill}
                                    strokeWidth={0}
                                    className="transition-all duration-300 hover:opacity-80"
                                  />
                                ),
                              )}
                            </Pie>
                            <Tooltip
                              content={(props: any) => {
                                if (
                                  props.active &&
                                  props.payload &&
                                  props.payload.length
                                ) {
                                  const data = props.payload[0].payload;
                                  return (
                                    <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200 min-w-[180px]">
                                      <div className="flex justify-between items-center mb-2 gap-4">
                                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-tight dark:text-slate-300">
                                          {data.name}
                                        </p>
                                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse shrink-0" />
                                      </div>
                                      <div className="flex items-center justify-between gap-4">
                                        <span className="text-sm font-black text-white">
                                          {data.value} Tickets
                                        </span>
                                        <span className="text-[10px] text-slate-400 font-medium dark:text-slate-300">
                                          (
                                          {(
                                            (data.value /
                                              reproducibilityPieData.data.reduce(
                                                (acc, curr) => acc + curr.value,
                                                0,
                                              )) *
                                            100
                                          ).toFixed(1)}
                                          %)
                                        </span>
                                      </div>
                                      <div className="mt-2 pt-2 border-t border-slate-800 text-[9px] text-blue-400 font-bold italic">
                                        Click slice to explore tickets
                                      </div>
                                    </div>
                                  );
                                }
                                return null;
                              }}
                            />
                            <Legend
                              wrapperStyle={{
                                fontSize: "10px",
                                paddingTop: "20px",
                              }}
                              verticalAlign="bottom"
                              iconType="circle"
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2 dark:text-slate-300">
                        <LineChartIcon size={16} className="text-blue-500" />{" "}
                        Resolved vs Created Tickets
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <LineChart data={resolvedVsCreatedData}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: "10px" }} />
                          <Line
                            type="monotone"
                            dataKey="created"
                            stroke="#3B82F6"
                            strokeWidth={2}
                            dot={{ r: 4 }}
                            activeDot={{ r: 6 }}
                            name="Created"
                          />
                          <Line
                            type="monotone"
                            dataKey="resolved"
                            stroke="#10B981"
                            strokeWidth={2}
                            dot={{ r: 4 }}
                            activeDot={{ r: 6 }}
                            name="Resolved"
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2 dark:text-slate-300">
                        <BarChartIcon size={16} className="text-blue-500" /> MTF
                        ISD Regressions by Month & Status
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={mtfIsdRegressionsTrendData.chartData}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip
                            content={<CustomMetricTooltip config={config} />}
                          />
                          <Legend wrapperStyle={{ fontSize: "10px" }} />
                          {mtfIsdRegressionsTrendData.categories.map(
                            (status, index) => (
                              <Bar
                                key={status}
                                dataKey={status}
                                stackId="a"
                                fill={getStatusColor(status, index)}
                                onClick={(data: any) => {
                                  if (data && data.issues) {
                                    const statusIssues = data.issues.filter(
                                      (i: JiraIssue) =>
                                        i.fields.status?.name === status,
                                    );
                                    setStickyMetric({
                                      month: data.month,
                                      issues: statusIssues,
                                      type: `MTF ISD Regression: ${status}`,
                                    });
                                  }
                                }}
                              />
                            ),
                          )}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-600 mb-4 flex items-center gap-2 dark:text-slate-300">
                        <BarChartIcon size={16} className="text-indigo-500" />{" "}
                        IT ISD Regressions by Month & Status
                      </h4>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={itIsdRegressionsTrendData.chartData}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis dataKey="month" fontSize={10} />
                          <YAxis fontSize={10} />
                          <Tooltip
                            content={<CustomMetricTooltip config={config} />}
                          />
                          <Legend wrapperStyle={{ fontSize: "10px" }} />
                          {itIsdRegressionsTrendData.categories.map(
                            (status, index) => (
                              <Bar
                                key={status}
                                dataKey={status}
                                stackId="a"
                                fill={getStatusColor(status, index)}
                                onClick={(data: any) => {
                                  if (data && data.issues) {
                                    const statusIssues = data.issues.filter(
                                      (i: JiraIssue) =>
                                        i.fields.status?.name === status,
                                    );
                                    setStickyMetric({
                                      month: data.month,
                                      issues: statusIssues,
                                      type: `IT ISD Regression: ${status}`,
                                    });
                                  }
                                }}
                              />
                            ),
                          )}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2 dark:text-slate-300">
                          <CheckCircle2
                            size={16}
                            className="text-emerald-500"
                          />{" "}
                          Resolved Tickets by Priority
                        </h4>
                      </div>
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={resPriorityPieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ name, percent }) =>
                              `${name} ${(percent * 100).toFixed(0)}%`
                            }
                            className="cursor-pointer"
                            onClick={(data: any) =>
                              setStickyMetric({
                                month:
                                  tefGlobalMonth === "All"
                                    ? "In Range"
                                    : tefGlobalMonth,
                                issues: data.issues,
                                type: `Resolved ${data.name}`,
                              })
                            }
                          >
                            {resPriorityPieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip
                            content={(props: any) => {
                              if (
                                props.active &&
                                props.payload &&
                                props.payload.length
                              ) {
                                const data = props.payload[0].payload;
                                return (
                                  <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200">
                                    <div className="flex justify-between items-center mb-2 gap-4">
                                      <p className="text-[10px] font-bold text-slate-500 uppercase dark:text-slate-300">
                                        {data.name}
                                      </p>
                                      <span className="text-[9px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/30">
                                        Ticket Count
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-4">
                                      <span className="text-xs font-bold">
                                        {data.value}
                                      </span>
                                      <span className="text-[10px] text-slate-400 dark:text-slate-300">
                                        ({data.issues.length} tickets)
                                      </span>
                                    </div>
                                    <div className="mt-2 pt-2 border-t border-slate-800 text-[9px] text-emerald-400 font-bold italic">
                                      Click slice to see IDs
                                    </div>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: "10px" }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2 dark:text-slate-300">
                          <CheckCircle2 size={16} className="text-blue-500" />{" "}
                          Resolved Tickets by Issue Types
                        </h4>
                      </div>
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={resIssueTypePieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ name, percent }) =>
                              `${name} ${(percent * 100).toFixed(0)}%`
                            }
                            className="cursor-pointer"
                            onClick={(data: any) =>
                              setStickyMetric({
                                month:
                                  tefGlobalMonth === "All"
                                    ? "In Range"
                                    : tefGlobalMonth,
                                issues: data.issues,
                                type: `Resolved ${data.name}`,
                              })
                            }
                          >
                            {resIssueTypePieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip
                            content={(props: any) => {
                              if (
                                props.active &&
                                props.payload &&
                                props.payload.length
                              ) {
                                const data = props.payload[0].payload;
                                return (
                                  <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200">
                                    <div className="flex justify-between items-center mb-2 gap-4">
                                      <p className="text-[10px] font-bold text-slate-500 uppercase dark:text-slate-300">
                                        {data.name}
                                      </p>
                                      <span className="text-[9px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/30">
                                        Ticket Count
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-4">
                                      <span className="text-xs font-bold">
                                        {data.value}
                                      </span>
                                      <span className="text-[10px] text-slate-400 dark:text-slate-300">
                                        ({data.issues.length} tickets)
                                      </span>
                                    </div>
                                    <div className="mt-2 pt-2 border-t border-slate-800 text-[9px] text-emerald-400 font-bold italic">
                                      Click slice to see IDs
                                    </div>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: "10px" }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2 dark:text-slate-300">
                          <AlertTriangle
                            size={16}
                            className="text-orange-500"
                          />{" "}
                          Unplanned tickets by Resolution
                        </h4>
                      </div>
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={unplannedByResolutionPieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ name, percent }) =>
                              `${name} ${(percent * 100).toFixed(0)}%`
                            }
                            className="cursor-pointer"
                            onClick={(data: any) =>
                              setStickyMetric({
                                month: "Unplanned",
                                issues: data.issues,
                                type: `Unplanned ${data.name}`,
                              })
                            }
                          >
                            {unplannedByResolutionPieData.map(
                              (entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.fill} />
                              ),
                            )}
                          </Pie>
                          <Tooltip
                            content={(props: any) => {
                              if (
                                props.active &&
                                props.payload &&
                                props.payload.length
                              ) {
                                const data = props.payload[0].payload;
                                return (
                                  <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200">
                                    <div className="flex justify-between items-center mb-2 gap-4">
                                      <p className="text-[10px] font-bold text-slate-500 uppercase dark:text-slate-300">
                                        {data.name}
                                      </p>
                                      <span className="text-[9px] bg-orange-500/20 text-orange-400 px-1.5 py-0.5 rounded border border-orange-500/30">
                                        Unplanned
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-4">
                                      <span className="text-xs font-bold">
                                        {data.value} Tickets
                                      </span>
                                    </div>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: "10px" }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="relative">
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex flex-col">
                          <h4 className="text-sm font-bold text-slate-600 flex items-center gap-2 dark:text-slate-300">
                            <BarChartIcon size={16} className="text-blue-500" />{" "}
                            Unplanned tickets by Issue Type
                          </h4>
                          <span className="text-[10px] text-slate-400 ml-6 uppercase font-black tracking-widest dark:text-slate-300">
                            Global Distribution
                          </span>
                        </div>

                        {/* Summary Card Integrated Here */}
                        <div className="bg-orange-50 border border-orange-100 px-3 py-1.5 rounded-lg flex items-center gap-3 shadow-sm group hover:shadow-md transition-all">
                          <div className="flex flex-col">
                            <span className="text-[8px] font-black text-orange-400 uppercase tracking-widest leading-none">
                              Unplanned
                            </span>
                            <h3 className="text-sm font-black text-orange-700 leading-none">
                              {unplannedIssues.length}
                            </h3>
                          </div>
                          <AlertTriangle
                            size={12}
                            className="text-orange-500"
                          />
                        </div>
                      </div>
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={unplannedByIssueTypePieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="name"
                            label={({ name, percent }) =>
                              `${name} ${(percent * 100).toFixed(0)}%`
                            }
                            className="cursor-pointer"
                            onClick={(data: any) =>
                              setStickyMetric({
                                month: "Unplanned",
                                issues: data.issues,
                                type: `Unplanned ${data.name}`,
                              })
                            }
                          >
                            {unplannedByIssueTypePieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip
                            content={(props: any) => {
                              if (
                                props.active &&
                                props.payload &&
                                props.payload.length
                              ) {
                                const data = props.payload[0].payload;
                                return (
                                  <div className="bg-slate-900 border border-slate-700 p-3 rounded-xl shadow-2xl text-slate-200">
                                    <div className="flex justify-between items-center mb-2 gap-4">
                                      <p className="text-[10px] font-bold text-slate-500 uppercase dark:text-slate-300">
                                        {data.name}
                                      </p>
                                      <span className="text-[9px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/30">
                                        Issue Type
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-4">
                                      <span className="text-xs font-bold">
                                        {data.value} Tickets
                                      </span>
                                    </div>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: "10px" }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    {q2AchievementData && (
                      <div className="md:col-span-2 p-6 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl -mr-16 -mt-16" />
                        <div className="relative flex flex-col md:flex-row items-center gap-10">
                          <div className="w-[180px] h-[180px] shrink-0 relative">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={q2AchievementData.chartData}
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={65}
                                  outerRadius={85}
                                  paddingAngle={0}
                                  dataKey="value"
                                  stroke="none"
                                  startAngle={100}
                                  endAngle={-260}
                                >
                                  {q2AchievementData.chartData.map(
                                    (entry, index) => (
                                      <Cell
                                        key={`cell-${index}`}
                                        fill={entry.fill}
                                      />
                                    ),
                                  )}
                                </Pie>
                              </PieChart>
                            </ResponsiveContainer>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className="text-3xl font-black text-white">
                                {q2AchievementData.percentage}%
                              </span>
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest dark:text-slate-300">
                                Achieved
                              </span>
                            </div>
                          </div>

                          <div className="flex-1 space-y-6">
                            <div>
                              <h3 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
                                <Shield
                                  className="text-blue-400 w-5 h-5"
                                  fill="currentColor"
                                  fillOpacity={0.2}
                                />
                                Q2 Milestone Achievement Tracker
                              </h3>
                              <p className="text-slate-400 text-xs mt-1 font-medium dark:text-slate-300">
                                Measuring delivery rate for tickets with sprint
                                milestone labels (Sim_Q2_S*, RC_Q2_S*)
                              </p>
                            </div>

                            <div className="grid grid-cols-3 gap-4">
                              <div
                                onClick={() => {
                                  setQ2MetricView(null);
                                  setSelectedQ2Label(null);
                                }}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer",
                                  q2MetricView === null &&
                                    selectedQ2Label === null
                                    ? "bg-white/10 border-white/20 shadow-lg"
                                    : "bg-white/5 border-white/10 hover:bg-white/10",
                                )}
                              >
                                <span className="text-[9px] font-bold text-slate-500 uppercase block mb-1 dark:text-slate-300">
                                  Total scoped
                                </span>
                                <span className="text-xl font-black text-white">
                                  {q2AchievementData.total}
                                </span>
                              </div>
                              <div
                                onClick={() => setQ2MetricView("achieved")}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer",
                                  q2MetricView === "achieved"
                                    ? "bg-emerald-500/20 border-emerald-500/40 shadow-lg"
                                    : "bg-emerald-500/10 border-emerald-500/20 hover:bg-emerald-500/20",
                                )}
                              >
                                <span
                                  className={cn(
                                    "text-[9px] font-bold uppercase block mb-1",
                                    q2MetricView === "achieved"
                                      ? "text-emerald-400"
                                      : "text-emerald-500",
                                  )}
                                >
                                  Achieved
                                </span>
                                <span className="text-xl font-black text-emerald-400">
                                  {q2AchievementData.achieved}
                                </span>
                              </div>
                              <div
                                onClick={() => setQ2MetricView("remaining")}
                                className={cn(
                                  "p-3 rounded-xl border transition-all cursor-pointer",
                                  q2MetricView === "remaining"
                                    ? "bg-blue-500/20 border-blue-500/40 shadow-lg"
                                    : "bg-slate-800 border-slate-700 hover:bg-slate-700",
                                )}
                              >
                                <span
                                  className={cn(
                                    "text-[9px] font-bold uppercase block mb-1",
                                    q2MetricView === "remaining"
                                      ? "text-blue-400"
                                      : "text-slate-500 dark:text-slate-300",
                                  )}
                                >
                                  In Progress
                                </span>
                                <span className="text-xl font-black text-slate-300">
                                  {q2AchievementData.remaining}
                                </span>
                              </div>
                            </div>

                            {(q2MetricView || selectedQ2Label) && (
                              <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="bg-white/5 rounded-xl border border-white/10 p-4 max-h-[300px] overflow-y-auto custom-scrollbar"
                              >
                                <div className="flex items-center justify-between mb-3">
                                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2 dark:text-slate-300">
                                    {selectedQ2Label && (
                                      <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-400 rounded border border-blue-500/30 text-[8px]">
                                        {selectedQ2Label}
                                      </span>
                                    )}
                                    {q2MetricView === "achieved"
                                      ? "Achieved Tickets"
                                      : q2MetricView === "remaining"
                                        ? "In Progress Tickets"
                                        : "Tickets"}
                                    (
                                    {
                                      (q2MetricView === "achieved"
                                        ? q2AchievementData.achievedIssues
                                        : q2MetricView === "remaining"
                                          ? q2AchievementData.remainingIssues
                                          : q2AchievementData.issues
                                      ).filter(
                                        (i) =>
                                          !selectedQ2Label ||
                                          i.fields.labels?.includes(
                                            selectedQ2Label,
                                          ),
                                      ).length
                                    }
                                    )
                                  </h4>
                                  <button
                                    onClick={() => {
                                      setQ2MetricView(null);
                                      setSelectedQ2Label(null);
                                    }}
                                    className="text-[10px] font-bold text-slate-500 hover:text-white uppercase transition-colors dark:text-slate-300"
                                  >
                                    Close
                                  </button>
                                </div>
                                <div className="space-y-2">
                                  {(q2MetricView === "achieved"
                                    ? q2AchievementData.achievedIssues
                                    : q2MetricView === "remaining"
                                      ? q2AchievementData.remainingIssues
                                      : q2AchievementData.issues
                                  )
                                    .filter(
                                      (i) =>
                                        !selectedQ2Label ||
                                        i.fields.labels?.includes(
                                          selectedQ2Label,
                                        ),
                                    )
                                    .map((issue) => (
                                      <a
                                        key={issue.key}
                                        href={getJiraLink(
                                          config?.url ||
                                            "https://qwen-test.atlassian.net",
                                          issue.key,
                                        )}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex items-center justify-between p-2 rounded bg-white/5 border border-white/5 hover:bg-white/10 transition-all group"
                                      >
                                        <div className="flex flex-col gap-0.5">
                                          <span className="text-[10px] font-black text-blue-400 group-hover:text-blue-300">
                                            {issue.key}
                                          </span>
                                          <span className="text-[11px] text-slate-300 line-clamp-1">
                                            {issue.fields.summary}
                                          </span>
                                        </div>
                                        <div className="flex flex-col items-end shrink-0">
                                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-slate-400 font-bold uppercase dark:text-slate-300">
                                            {issue.fields.status?.name}
                                          </span>
                                          <div className="flex gap-1 mt-1">
                                            {issue.fields.labels
                                              ?.filter((l) =>
                                                Q2_LABELS.includes(l),
                                              )
                                              .map((l) => (
                                                <span
                                                  key={l}
                                                  className="text-[8px] text-slate-500 dark:text-slate-300"
                                                >
                                                  {l}
                                                </span>
                                              ))}
                                          </div>
                                        </div>
                                      </a>
                                    ))}
                                </div>
                              </motion.div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </Card>
              </div>
            )}

            {view === "pi_planning" && (
              <div className="space-y-8 pb-12 animate-in fade-in duration-300">
                {/* Premium Sub-Views Tab Switcher */}
                <div className="flex border-b border-slate-200 dark:border-slate-800 gap-1 sm:gap-4 overflow-x-auto scrollbar-none">
                  <button
                    onClick={() => setPiPlanningTab("q2")}
                    className={cn(
                      "px-6 py-4 text-sm font-black uppercase tracking-wider relative transition-all duration-300 rounded-t-xl outline-none focus:outline-none whitespace-nowrap",
                      piPlanningTab === "q2"
                        ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-405 font-black"
                        : "text-slate-405 dark:text-slate-450 hover:text-slate-700 dark:hover:text-slate-200",
                    )}
                  >
                    Q2 Metrics
                  </button>
                  <button
                    onClick={() => setPiPlanningTab("q3")}
                    className={cn(
                      "px-6 py-4 text-sm font-black uppercase tracking-wider relative transition-all duration-300 rounded-t-xl outline-none focus:outline-none whitespace-nowrap",
                      piPlanningTab === "q3"
                        ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-405 font-black"
                        : "text-slate-405 dark:text-slate-450 hover:text-slate-700 dark:hover:text-slate-200",
                    )}
                  >
                    Q3 Metrics
                  </button>
                  <button
                    onClick={() => setPiPlanningTab("compare")}
                    className={cn(
                      "px-6 py-4 text-sm font-black uppercase tracking-wider relative transition-all duration-300 rounded-t-xl outline-none focus:outline-none whitespace-nowrap",
                      piPlanningTab === "compare"
                        ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-405 font-black"
                        : "text-slate-405 dark:text-slate-450 hover:text-slate-700 dark:hover:text-slate-200",
                    )}
                  >
                    Q2 vs Q3
                  </button>
                  <button
                    onClick={() => setPiPlanningTab("q4")}
                    className={cn(
                      "px-6 py-4 text-sm font-black uppercase tracking-wider relative transition-all duration-300 rounded-t-xl outline-none focus:outline-none whitespace-nowrap",
                      piPlanningTab === "q4"
                        ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-405 font-black"
                        : "text-slate-405 dark:text-slate-450 hover:text-slate-700 dark:hover:text-slate-200",
                    )}
                  >
                    Q4 Metrics
                  </button>
                </div>

                {(piPlanningTab === "q2" || piPlanningTab === "q3") && (() => {
                  const isQ2 = piPlanningTab === "q2";
                  const qLabel = isQ2 ? "Q2" : "Q3";
                  const currentAchievementsData = isQ2 ? q2AchievementsData : q3AchievementsData;

                  // Shadow state variables with current active quarter variables
                  const piPlanningCustomIssues = piPlanningCustomIssuesActive;
                  const piPlanningResolvedAllIssues = piPlanningResolvedAllIssuesActive;
                  const piPlanningItRegressionIssues = piPlanningItRegressionIssuesActive;
                  const piPlanningMtfRegressionIssues = piPlanningMtfRegressionIssuesActive;
                  const piPlanningHwIssues = piPlanningHwIssuesActive;
                  const piPlanningRdIssues = piPlanningRdIssuesActive;
                  const piPlanningAndiSdkIssues = piPlanningAndiSdkIssuesActive;
                  const piPlanningNoRegressionIssues = piPlanningNoRegressionIssuesActive;
                  const piPlanningRejectedIssues = piPlanningRejectedIssuesActive;
                  const piPlanningTotalCreatedIssues = piPlanningTotalCreatedIssuesActive;

                  const isLoadingPiCustom = isLoadingPiCustomActive;
                  const isLoadingPiResolvedAll = isLoadingPiResolvedAllActive;
                  const isLoadingPiItRegression = isLoadingPiItRegressionActive;
                  const isLoadingPiMtfRegression = isLoadingPiMtfRegressionActive;
                  const isLoadingPiHw = isLoadingPiHwActive;
                  const isLoadingPiRd = isLoadingPiRdActive;
                  const isLoadingPiAndiSdk = isLoadingPiAndiSdkActive;
                  const isLoadingPiNoRegression = isLoadingPiNoRegressionActive;
                  const isLoadingPiRejected = isLoadingPiRejectedActive;
                  const isLoadingPiTotalCreated = isLoadingPiTotalCreatedActive;

                  const linkedIssuesData = isQ2 ? linkedIssuesDataQ2 : linkedIssuesDataQ3;
                  const linkedIssuesMetrics = isQ2 ? linkedIssuesMetricsQ2 : linkedIssuesMetricsQ3;
                  const linkedAfterDateIssues = isQ2 ? linkedAfterDateIssuesQ2 : [];
                  const plannedProjectStats = isQ2 ? plannedProjectStatsQ2 : plannedProjectStatsQ3;
                  const plannedTicketsParentKey =
                    linkedIssuesMetrics?.parentKey || (isQ2 ? "SYST-9065" : "SYST-9216");
                  const isLoadingPlannedTickets = !isQ2 && isLoadingPlannedTicketsQ3;
                  const plannedTicketsError = !isQ2 ? plannedTicketsErrorQ3 : null;
                  const plannedTicketsTotal =
                    linkedIssuesMetrics?.total ?? linkedIssuesData.length;
                  const plannedTicketsResolutionData = linkedIssuesMetrics?.pieData ?? [];
                  const shouldShowPlannedTickets = isQ2
                    ? Boolean(linkedIssuesMetrics && linkedIssuesMetrics.total > 0)
                    : Boolean(
                        isLoadingPlannedTickets ||
                          plannedTicketsError ||
                          masterLinkIssueQ3 ||
                          linkedIssuesMetrics,
                      );

                  return (
                    <div className="space-y-12 animate-in fade-in duration-300">
                      {/* SECTION 1: REGRESSION METRICS */}
                      <div className="space-y-4">
                        <div className="border-b border-slate-150 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <h4 className="text-base sm:text-lg md:text-xl font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2.5">
                              <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-pulse" />
                              Regression Metrics
                            </h4>
                            <p className="text-xs md:text-sm text-slate-500 dark:text-slate-405 font-medium font-sans mt-1.5">
                              Confirmed, {isQ2 ? "IT ISD, MTF ISD Regression, HW_Issue, R&D_Issue, AndiSDK_Issue" : "IT_ISD_Regression_Q3, MTF_ISD_Regression_Q3, HW_Issue_Q3, R&D_Issue_Q3, AndiSDK_Issue_Q3"}, and No Regression {qLabel} issues status.
                            </p>
                        </div>
                        <span className="self-start sm:self-auto px-3.5 py-1.5 bg-orange-50 text-orange-600 rounded-full text-xs font-black uppercase tracking-wider border border-orange-100 italic">
                          Attention Required
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                        {/* Confirmed Regression Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-orange-600">
                            <AlertTriangle size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-2xl flex items-center justify-center mb-6 border border-orange-100">
                              <AlertTriangle
                                size={24}
                                className="text-orange-600 animate-bounce"
                              />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              Confirmed Regression {qLabel}
                            </p>
                            {isLoadingPiCustom || isLoadingPiResolvedAll ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-orange-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningCustomIssues.length}
                                </h3>
                                <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                  /{piPlanningResolvedAllIssues.length}
                                </span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                  tickets
                                </span>
                                <span className="text-orange-600 text-xs font-black ml-auto bg-orange-50 px-2 py-1 rounded-lg border border-orange-100">
                                  {piPlanningResolvedAllIssues.length > 0
                                    ? Math.round(
                                        (piPlanningCustomIssues.length /
                                          piPlanningResolvedAllIssues.length) *
                                          100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                            )}
                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "PI Planning",
                                  issues: piPlanningCustomIssues,
                                  type: "PI Planning Resolved (cf[15300] = Yes) (Custom JQL)",
                                })
                              }
                              className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                              disabled={
                                isLoadingPiCustom ||
                                piPlanningCustomIssues.length === 0
                              }
                            >
                              Explore Tickets
                            </button>
                          </div>
                        </div>

                        {/* IT ISD Regression Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-orange-600">
                            <AlertTriangle size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-2xl flex items-center justify-center mb-6 border border-orange-100">
                              <AlertTriangle
                                size={24}
                                className="text-orange-600 animate-bounce"
                              />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              IT ISD Regression {qLabel}
                            </p>
                            {isLoadingPiItRegression ||
                            isLoadingPiResolvedAll ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-orange-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningItRegressionIssues.length}
                                </h3>
                                <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                  /{piPlanningResolvedAllIssues.length}
                                </span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                  tickets
                                </span>
                                <span className="text-orange-600 text-xs font-black ml-auto bg-orange-50 px-2 py-1 rounded-lg border border-orange-100">
                                  {piPlanningResolvedAllIssues.length > 0
                                    ? Math.round(
                                        (piPlanningItRegressionIssues.length /
                                          piPlanningResolvedAllIssues.length) *
                                          100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                            )}
                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "PI Planning",
                                  issues: piPlanningItRegressionIssues,
                                  type: "PI Planning IT ISD Regression " + qLabel + " (Custom JQL)",
                                })
                              }
                              className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                              disabled={
                                isLoadingPiItRegression ||
                                piPlanningItRegressionIssues.length === 0
                              }
                            >
                              Explore Tickets
                            </button>
                          </div>
                        </div>

                        {/* MTF ISD Regression Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-orange-600">
                            <AlertTriangle size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-2xl flex items-center justify-center mb-6 border border-orange-100">
                              <AlertTriangle
                                size={24}
                                className="text-orange-600 animate-bounce"
                              />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              MTF ISD Regression {qLabel}
                            </p>
                            {isLoadingPiMtfRegression ||
                            isLoadingPiResolvedAll ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-orange-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningMtfRegressionIssues.length}
                                </h3>
                                <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                  /{piPlanningResolvedAllIssues.length}
                                </span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                  tickets
                                </span>
                                <span className="text-orange-600 text-xs font-black ml-auto bg-orange-50 px-2 py-1 rounded-lg border border-orange-100">
                                  {piPlanningResolvedAllIssues.length > 0
                                    ? Math.round(
                                        (piPlanningMtfRegressionIssues.length /
                                          piPlanningResolvedAllIssues.length) *
                                          100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                            )}
                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "PI Planning",
                                  issues: piPlanningMtfRegressionIssues,
                                  type: "PI Planning MTF ISD Regression " + qLabel + " (Custom JQL)",
                                })
                              }
                              className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                              disabled={
                                isLoadingPiMtfRegression ||
                                piPlanningMtfRegressionIssues.length === 0
                              }
                            >
                              Explore Tickets
                            </button>
                          </div>
                        </div>

                        {/* HW Issues Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-orange-600">
                            <AlertTriangle size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-2xl flex items-center justify-center mb-6 border border-orange-100">
                              <AlertTriangle
                                size={24}
                                className="text-orange-600 animate-bounce"
                              />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              HW Issues {qLabel}
                            </p>
                            {isLoadingPiHw || isLoadingPiResolvedAll ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-orange-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningHwIssues.length}
                                </h3>
                                <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                  /{piPlanningResolvedAllIssues.length}
                                </span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                  tickets
                                </span>
                                <span className="text-orange-600 text-xs font-black ml-auto bg-orange-50 px-2 py-1 rounded-lg border border-orange-100">
                                  {piPlanningResolvedAllIssues.length > 0
                                    ? Math.round(
                                        (piPlanningHwIssues.length /
                                          piPlanningResolvedAllIssues.length) *
                                          100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                            )}
                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "PI Planning",
                                  issues: piPlanningHwIssues,
                                  type: 'PI Planning HW Issues (labels = "' + (isQ2 ? "HW_Issue" : "HW_Issue_Q3") + '")',
                                })
                              }
                              className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                              disabled={
                                isLoadingPiHw || piPlanningHwIssues.length === 0
                              }
                            >
                              Explore Tickets
                            </button>
                          </div>
                        </div>

                        {/* R&D Issues Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-orange-600">
                            <AlertTriangle size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-2xl flex items-center justify-center mb-6 border border-orange-100">
                              <AlertTriangle
                                size={24}
                                className="text-orange-600 animate-bounce"
                              />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              R&D Issues {qLabel}
                            </p>
                            {isLoadingPiRd || isLoadingPiResolvedAll ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-orange-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningRdIssues.length}
                                </h3>
                                <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                  /{piPlanningResolvedAllIssues.length}
                                </span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                  tickets
                                </span>
                                <span className="text-orange-600 text-xs font-black ml-auto bg-orange-50 px-2 py-1 rounded-lg border border-orange-100">
                                  {piPlanningResolvedAllIssues.length > 0
                                    ? Math.round(
                                        (piPlanningRdIssues.length /
                                          piPlanningResolvedAllIssues.length) *
                                          100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                            )}
                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "PI Planning",
                                  issues: piPlanningRdIssues,
                                  type: 'PI Planning R&D Issues (labels = "' + (isQ2 ? "R&D_Issue" : "R&D_Issue_Q3") + '")',
                                })
                              }
                              className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                              disabled={
                                isLoadingPiRd || piPlanningRdIssues.length === 0
                              }
                            >
                              Explore Tickets
                            </button>
                          </div>
                        </div>

                        {/* AndiSDK Issues Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-orange-600">
                            <AlertTriangle size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-2xl flex items-center justify-center mb-6 border border-orange-100">
                              <AlertTriangle
                                size={24}
                                className="text-orange-600 animate-bounce"
                              />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              AndiSDK Issues {qLabel}
                            </p>
                            {isLoadingPiAndiSdk || isLoadingPiResolvedAll ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-orange-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningAndiSdkIssues.length}
                                </h3>
                                <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                  /{piPlanningResolvedAllIssues.length}
                                </span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                  tickets
                                </span>
                                <span className="text-orange-600 text-xs font-black ml-auto bg-orange-50 px-2 py-1 rounded-lg border border-orange-100">
                                  {piPlanningResolvedAllIssues.length > 0
                                    ? Math.round(
                                        (piPlanningAndiSdkIssues.length /
                                          piPlanningResolvedAllIssues.length) *
                                          100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                            )}
                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "PI Planning",
                                  issues: piPlanningAndiSdkIssues,
                                  type: 'PI Planning AndiSDK Issues (labels = "' + (isQ2 ? "AndiSDK_Issue" : "AndiSDK_Issue_Q3") + '")',
                                })
                              }
                              className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                              disabled={
                                isLoadingPiAndiSdk ||
                                piPlanningAndiSdkIssues.length === 0
                              }
                            >
                              Explore Tickets
                            </button>
                          </div>
                        </div>

                        {/* No Regression Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group col-span-1 md:col-span-2 lg:col-span-3 xl:col-span-4 dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-emerald-600">
                            <CheckCircle2 size={120} />
                          </div>
                          <div className="relative z-10 flex flex-col xl:flex-row gap-8 items-stretch justify-between h-full">
                            {/* Stats Left Pane */}
                            <div className="flex flex-col justify-between shrink-0 w-full xl:w-64">
                              <div>
                                <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mb-6 border border-emerald-100">
                                  <CheckCircle2
                                    size={24}
                                    className="text-emerald-600 animate-pulse"
                                  />
                                </div>
                                <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                                  No Regression {qLabel}
                                </p>
                                {isLoadingPiNoRegression ||
                                isLoadingPiResolvedAll ? (
                                  <div className="h-10 flex items-center justify-start">
                                    <RefreshCw
                                      className="animate-spin text-emerald-600 mr-2"
                                      size={20}
                                    />
                                    <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                      Loading...
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex items-baseline gap-1.5 flex-wrap">
                                    <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                      {piPlanningNoRegressionIssues.length}
                                    </h3>
                                    <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                      /{piPlanningResolvedAllIssues.length}
                                    </span>
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                      tickets
                                    </span>
                                    <span className="text-emerald-600 text-xs font-black ml-auto bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-100">
                                      {piPlanningResolvedAllIssues.length > 0
                                        ? Math.round(
                                            (piPlanningNoRegressionIssues.length /
                                              piPlanningResolvedAllIssues.length) *
                                              100,
                                          )
                                        : 0}
                                      %
                                    </span>
                                  </div>
                                )}
                              </div>
                              <button
                                onClick={() =>
                                  setStickyMetric({
                                    month: "PI Planning",
                                    issues: piPlanningNoRegressionIssues,
                                    type: "No Regression " + qLabel + " (cf[15300] Yes to No in history starting " + (isQ2 ? "2026-04-01" : "2026-06-26") + ")",
                                  })
                                }
                                className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                                disabled={
                                  isLoadingPiNoRegression ||
                                  piPlanningNoRegressionIssues.length === 0
                                }
                              >
                                Explore Tickets
                              </button>
                            </div>

                            {/* Pie Charts Right Pane */}
                            {!isLoadingPiNoRegression && !isLoadingPiResolvedAll && piPlanningNoRegressionIssues.length > 0 && (
                              <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-6 xl:border-l xl:border-slate-100 dark:xl:border-slate-800/60 xl:pl-8 pt-6 xl:pt-0">
                                {/* Chart 1: By Issue Type */}
                                <div className="space-y-3 flex flex-col justify-between">
                                  <div>
                                    <h5 className="text-[10px] font-black uppercase tracking-widest text-slate-450 mb-0.5">
                                      By Issue Type
                                    </h5>
                                    <p className="text-[9px] text-slate-400 font-sans font-medium dark:text-slate-300">
                                      Category breakdown with percentages
                                    </p>
                                  </div>

                                  <div className="h-[150px] flex items-center justify-center relative my-1">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <PieChart>
                                        <Pie
                                          data={piNoRegressionStats.issueTypeData}
                                          cx="50%"
                                          cy="50%"
                                          innerRadius={30}
                                          outerRadius={58}
                                          paddingAngle={1}
                                          dataKey="value"
                                          stroke="none"
                                        >
                                          {piNoRegressionStats.issueTypeData.map((entry, index) => (
                                            <Cell key={`cell-type-${index}`} fill={entry.fill} />
                                          ))}
                                        </Pie>
                                        <Tooltip
                                          content={(props: any) => {
                                            if (props.active && props.payload && props.payload.length) {
                                              const data = props.payload[0].payload;
                                              return (
                                                <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-xl text-slate-200 text-[10px] font-sans">
                                                  <span className="font-bold">{data.name}: </span>
                                                  <span className="font-mono">{data.value} ({data.percentage}%)</span>
                                                </div>
                                              );
                                            }
                                            return null;
                                          }}
                                        />
                                      </PieChart>
                                    </ResponsiveContainer>
                                  </div>

                                  {/* Percentage interactive legend */}
                                  <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 justify-center max-h-[60px] overflow-y-auto">
                                    {piNoRegressionStats.issueTypeData.map((entry, idx) => (
                                      <span
                                        key={`leg-type-${idx}`}
                                        className="inline-flex items-center gap-1 text-[8px] font-black text-slate-600 bg-slate-50 dark:bg-slate-900 px-1 py-0.2 rounded border border-slate-100 dark:border-slate-800 dark:text-slate-300"
                                      >
                                        <span className="w-1 h-1 rounded-full shrink-0" style={{ backgroundColor: entry.fill }} />
                                        <span>{entry.name}:</span>
                                        <span className="font-mono text-slate-500 dark:text-slate-300">{entry.percentage}%</span>
                                      </span>
                                    ))}
                                  </div>
                                </div>

                                {/* Chart 2: By Project */}
                                <div className="space-y-3 flex flex-col justify-between">
                                  <div>
                                    <h5 className="text-[10px] font-black uppercase tracking-widest text-slate-450 mb-0.5">
                                      By Project
                                    </h5>
                                    <p className="text-[9px] text-slate-400 font-sans font-medium dark:text-slate-300">
                                      Project PT only
                                    </p>
                                  </div>

                                  <div className="h-[150px] flex items-center justify-center relative my-1">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <PieChart>
                                        <Pie
                                          data={piNoRegressionStats.projectData}
                                          cx="50%"
                                          cy="50%"
                                          innerRadius={30}
                                          outerRadius={58}
                                          paddingAngle={1}
                                          dataKey="value"
                                          stroke="none"
                                        >
                                          {piNoRegressionStats.projectData.map((entry, index) => (
                                            <Cell key={`cell-proj-${index}`} fill={entry.fill} />
                                          ))}
                                        </Pie>
                                        <Tooltip
                                          content={(props: any) => {
                                            if (props.active && props.payload && props.payload.length) {
                                              const data = props.payload[0].payload;
                                              return (
                                                <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-xl text-slate-200 text-[10px] font-sans">
                                                  <span className="font-bold">{data.name}: </span>
                                                  <span className="font-mono">{data.value} ({data.percentage}%)</span>
                                                </div>
                                              );
                                            }
                                            return null;
                                          }}
                                        />
                                      </PieChart>
                                    </ResponsiveContainer>
                                  </div>

                                  {/* Custom Scannable Legends for Project */}
                                  <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 justify-center">
                                    {piNoRegressionStats.projectData.map((entry, idx) => (
                                      <span
                                        key={`leg-proj-${idx}`}
                                        className="inline-flex items-center gap-1 text-[8px] font-black text-slate-600 bg-slate-50 dark:bg-slate-900 px-1 py-0.2 rounded border border-slate-100 dark:border-slate-800 dark:text-slate-300"
                                      >
                                        <span className="w-1 h-1 rounded-full shrink-0" style={{ backgroundColor: entry.fill }} />
                                        <span>{entry.name}:</span>
                                        <span className="font-mono text-slate-500 dark:text-slate-300">{entry.percentage}%</span>
                                      </span>
                                    ))}
                                  </div>
                                </div>

                                {/* Chart 3: By Resolution */}
                                <div className="space-y-3 flex flex-col justify-between">
                                  <div>
                                    <h5 className="text-[10px] font-black uppercase tracking-widest text-slate-450 mb-0.5">
                                      By Resolution
                                    </h5>
                                    <p className="text-[9px] text-slate-400 font-sans font-medium dark:text-slate-300">
                                      Resolution status with percentages
                                    </p>
                                  </div>

                                  <div className="h-[150px] flex items-center justify-center relative my-1">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <PieChart>
                                        <Pie
                                          data={piNoRegressionStats.resolutionData}
                                          cx="50%"
                                          cy="50%"
                                          innerRadius={30}
                                          outerRadius={58}
                                          paddingAngle={1}
                                          dataKey="value"
                                          stroke="none"
                                        >
                                          {piNoRegressionStats.resolutionData.map((entry, index) => (
                                            <Cell key={`cell-res-${index}`} fill={entry.fill} />
                                          ))}
                                        </Pie>
                                        <Tooltip
                                          content={(props: any) => {
                                            if (props.active && props.payload && props.payload.length) {
                                              const data = props.payload[0].payload;
                                              return (
                                                <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-xl text-slate-200 text-[10px] font-sans">
                                                  <span className="font-bold">{data.name}: </span>
                                                  <span className="font-mono">{data.value} ({data.percentage}%)</span>
                                                </div>
                                              );
                                            }
                                            return null;
                                          }}
                                        />
                                      </PieChart>
                                    </ResponsiveContainer>
                                  </div>

                                  {/* Custom Scannable Legends for Resolution */}
                                  <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 justify-center max-h-[60px] overflow-y-auto">
                                    {piNoRegressionStats.resolutionData.map((entry, idx) => (
                                      <span
                                        key={`leg-res-${idx}`}
                                        className="inline-flex items-center gap-1 text-[8px] font-black text-slate-600 bg-slate-50 dark:bg-slate-900 px-1 py-0.2 rounded border border-slate-100 dark:border-slate-800 dark:text-slate-300"
                                      >
                                        <span className="w-1 h-1 rounded-full shrink-0" style={{ backgroundColor: entry.fill }} />
                                        <span>{entry.name}:</span>
                                        <span className="font-mono text-slate-500 dark:text-slate-300">{entry.percentage}%</span>
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* SECTION 2: RESOLVED & REJECTED STATUS */}
                    <div className="space-y-4">
                      <div className="border-b border-slate-150 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-base sm:text-lg md:text-xl font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                            Resolved & Rejected Status
                          </h4>
                          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-405 font-medium font-sans mt-1.5">
                            Overall summary of planning rejections and completed
                            tickets for {isQ2 ? "Q2" : "Q3"}.
                          </p>
                        </div>
                        <span className="self-start sm:self-auto px-3.5 py-1.5 bg-emerald-50 text-emerald-600 rounded-full text-xs font-black uppercase tracking-wider border border-emerald-100 italic">
                          Planning Cycle
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Resolved Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-emerald-600">
                            <CheckCircle2 size={120} />
                          </div>
                          <div className="relative z-10">
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              Resolved {isQ2 ? "Q2" : "Q3"}
                            </p>
                            {isLoadingPiResolvedAll ||
                            isLoadingPiTotalCreated ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-emerald-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningResolvedAllIssues.length}
                                </h3>
                                <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                  /{piPlanningTotalCreatedIssues.length}
                                </span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                  Tickets
                                </span>
                                <span className="text-emerald-600 text-xs font-black ml-auto bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-100">
                                  {piPlanningTotalCreatedIssues.length > 0
                                    ? Math.round(
                                        (piPlanningResolvedAllIssues.length /
                                          piPlanningTotalCreatedIssues.length) *
                                          100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                            )}

                            {/* Project Breakdown for Resolved */}
                            <div className="mt-5 pt-5 border-t border-slate-100 space-y-2 dark:border-slate-800">
                              <div className="flex items-center justify-between">
                                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                  Project Breakdown
                                </p>
                                <span className="text-[8px] font-black text-emerald-600/80 uppercase">
                                  Click to filter
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {/* PT */}
                                <button
                                  onClick={() =>
                                    setStickyMetric({
                                      month: "PI Planning",
                                      issues:
                                        piPlanningProjectStats.resolved.tef,
                                      type: "PI Planning Resolved (PT)",
                                    })
                                  }
                                  disabled={
                                    piPlanningProjectStats.resolved.tef
                                      .length === 0
                                  }
                                  className="flex items-center justify-between p-2 rounded-xl border border-slate-100/70 hover:border-emerald-200 hover:bg-emerald-50/20 active:scale-[0.99] transition-all text-left bg-slate-50/50 group/btn cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  <span className="text-[11px] font-bold text-slate-600 group-hover/btn:text-emerald-600 transition-colors dark:text-slate-300">
                                    PT
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                                      {
                                        piPlanningProjectStats.resolved.tef
                                          .length
                                      }
                                      <span className="text-slate-400 font-bold text-[10px] dark:text-slate-300">
                                        /
                                        {
                                          piPlanningProjectStats.created.tef
                                            .length
                                        }
                                      </span>
                                    </span>
                                    <span className="text-[10px] font-black px-1.5 py-0.5 bg-emerald-50 text-emerald-600 rounded-md border border-emerald-100 group-hover/btn:bg-emerald-100/50 transition-colors">
                                      {piPlanningProjectStats.created.tef
                                        .length > 0
                                        ? Math.round(
                                            (piPlanningProjectStats.resolved.tef
                                              .length /
                                              piPlanningProjectStats.created.tef
                                                .length) *
                                              100,
                                          )
                                        : 0}
                                      %
                                    </span>
                                  </div>
                                </button>
                              </div>
                            </div>

                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "PI Planning",
                                  issues: piPlanningResolvedAllIssues,
                                  type: "PI Planning Resolved (All) (Custom JQL)",
                                })
                              }
                              className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                              disabled={
                                isLoadingPiResolvedAll ||
                                piPlanningResolvedAllIssues.length === 0
                              }
                            >
                              Explore Tickets
                            </button>
                          </div>
                        </div>

                        {/* Rejected Q2 */}
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110">
                            <XCircle size={120} />
                          </div>
                          <div className="relative z-10">
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              Rejected {isQ2 ? "Q2" : "Q3"}
                            </p>
                            {isLoadingPiRejected || isLoadingPiTotalCreated ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-rose-605 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningRejectedIssues.length}
                                </h3>
                                <span className="text-slate-400 text-lg font-bold dark:text-slate-300">
                                  /{piPlanningTotalCreatedIssues.length}
                                </span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 dark:text-slate-300">
                                  Tickets
                                </span>
                                <span className="text-rose-600 text-xs font-black ml-auto bg-rose-50 px-2 py-1 rounded-lg border border-rose-100">
                                  {piPlanningTotalCreatedIssues.length > 0
                                    ? Math.round(
                                        (piPlanningRejectedIssues.length /
                                          piPlanningTotalCreatedIssues.length) *
                                          100,
                                      )
                                    : 0}
                                  %
                                </span>
                              </div>
                            )}

                            {/* Critical & Blocker Rejections metric */}
                            {!isLoadingPiRejected && (
                              <div className="mt-4 p-3 bg-red-50/50 rounded-2xl border border-red-100/60 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                                  <span className="text-[10px] font-black uppercase text-red-700 tracking-wider">
                                    Critical & Blocker Priority
                                  </span>
                                </div>
                                <button
                                  onClick={() =>
                                    setStickyMetric({
                                      month: "PI Planning",
                                      issues:
                                        piPlanningRejectedCriticalBlockerIssues,
                                      type: "PI Planning Rejected (Critical & Blocker)",
                                    })
                                  }
                                  disabled={
                                    piPlanningRejectedCriticalBlockerIssues.length ===
                                    0
                                  }
                                  className="px-2.5 py-1 bg-red-100 hover:bg-red-200 text-red-700 text-[10px] font-black rounded-lg transition-all border border-red-200/50 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  <span>
                                    {
                                      piPlanningRejectedCriticalBlockerIssues.length
                                    }
                                  </span>
                                  <span className="text-[8px] font-bold text-red-600/80">
                                    Tickets
                                  </span>
                                </button>
                              </div>
                            )}

                            {/* Project & Issue Type Breakdowns for Rejected */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
                              {/* Project Breakdown Column */}
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                    Project Breakdown
                                  </p>
                                  <span className="text-[8px] font-black text-rose-600/80 uppercase">
                                    Click to filter
                                  </span>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                  {/* PT */}
                                  <button
                                    onClick={() =>
                                      setStickyMetric({
                                        month: "PI Planning",
                                        issues:
                                          piPlanningProjectStats.rejected.tef,
                                        type: "PI Planning Rejected (PT)",
                                      })
                                    }
                                    disabled={
                                      piPlanningProjectStats.rejected.tef
                                        .length === 0
                                    }
                                    className="flex items-center justify-between p-2 rounded-xl border border-slate-100/70 hover:border-rose-200 hover:bg-rose-50/20 active:scale-[0.99] transition-all text-left bg-slate-50/50 group/btn cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    <span className="text-[11px] font-bold text-slate-600 group-hover/btn:text-rose-600 transition-colors dark:text-slate-300">
                                      PT
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                                        {
                                          piPlanningProjectStats.rejected.tef
                                            .length
                                        }
                                        <span className="text-slate-400 font-bold text-[10px] dark:text-slate-300">
                                          /
                                          {
                                            piPlanningProjectStats.created.tef
                                              .length
                                          }
                                        </span>
                                      </span>
                                      <span className="text-[10px] font-black px-1.5 py-0.5 bg-rose-50 text-rose-600 rounded-md border border-rose-100 group-hover/btn:bg-rose-100/50 transition-colors">
                                        {piPlanningProjectStats.created.tef
                                          .length > 0
                                          ? Math.round(
                                              (piPlanningProjectStats.rejected.tef
                                                .length /
                                                piPlanningProjectStats.created.tef
                                                  .length) *
                                                100,
                                            )
                                          : 0}
                                        %
                                      </span>
                                    </div>
                                  </button>

                                  {/* PT */}
                                  <button
                                    onClick={() =>
                                      setStickyMetric({
                                        month: "PI Planning",
                                        issues:
                                          piPlanningProjectStats.rejected.hope,
                                        type: "PI Planning Rejected (PT)",
                                      })
                                    }
                                    disabled={
                                      piPlanningProjectStats.rejected.hope
                                        .length === 0
                                    }
                                    className="flex items-center justify-between p-2 rounded-xl border border-slate-100/70 hover:border-rose-200 hover:bg-rose-50/20 active:scale-[0.99] transition-all text-left bg-slate-50/50 group/btn cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    <span className="text-[11px] font-bold text-slate-600 group-hover/btn:text-rose-600 transition-colors dark:text-slate-300">
                                      PT
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                                        {
                                          piPlanningProjectStats.rejected.hope
                                            .length
                                        }
                                        <span className="text-slate-400 font-bold text-[10px] dark:text-slate-300">
                                          /
                                          {
                                            piPlanningProjectStats.created.hope
                                              .length
                                          }
                                        </span>
                                      </span>
                                      <span className="text-[10px] font-black px-1.5 py-0.5 bg-rose-50 text-rose-600 rounded-md border border-rose-100 group-hover/btn:bg-rose-100/50 transition-colors">
                                        {piPlanningProjectStats.created.hope
                                          .length > 0
                                          ? Math.round(
                                              (piPlanningProjectStats.rejected
                                                .hope.length /
                                                piPlanningProjectStats.created
                                                  .hope.length) *
                                                100,
                                            )
                                          : 0}
                                        %
                                      </span>
                                    </div>
                                  </button>

                                  {/* PT */}
                                  <button
                                    onClick={() =>
                                      setStickyMetric({
                                        month: "PI Planning",
                                        issues:
                                          piPlanningProjectStats.rejected.cip,
                                        type: "PI Planning Rejected (PT)",
                                      })
                                    }
                                    disabled={
                                      piPlanningProjectStats.rejected.cip
                                        .length === 0
                                    }
                                    className="flex items-center justify-between p-2 rounded-xl border border-slate-100/70 hover:border-rose-200 hover:bg-rose-50/20 active:scale-[0.99] transition-all text-left bg-slate-50/50 group/btn cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    <span className="text-[11px] font-bold text-slate-600 group-hover/btn:text-rose-600 transition-colors dark:text-slate-300">
                                      PT
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                                        {
                                          piPlanningProjectStats.rejected.cip
                                            .length
                                        }
                                        <span className="text-slate-400 font-bold text-[10px] dark:text-slate-300">
                                          /
                                          {
                                            piPlanningProjectStats.created.cip
                                              .length
                                          }
                                        </span>
                                      </span>
                                      <span className="text-[10px] font-black px-1.5 py-0.5 bg-rose-50 text-rose-600 rounded-md border border-rose-100 group-hover/btn:bg-rose-100/50 transition-colors">
                                        {piPlanningProjectStats.created.cip
                                          .length > 0
                                          ? Math.round(
                                              (piPlanningProjectStats.rejected.cip
                                                .length /
                                                piPlanningProjectStats.created.cip
                                                  .length) *
                                                100,
                                            )
                                          : 0}
                                        %
                                      </span>
                                    </div>
                                  </button>
                                </div>
                              </div>

                              {/* Issue Type Breakdown Column */}
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                    Issue Type Breakdown
                                  </p>
                                  <span className="text-[8px] font-black text-rose-600/80 uppercase">
                                    Click to filter
                                  </span>
                                </div>
                                <div className="flex flex-col gap-1.5 max-h-[140px] overflow-y-auto pr-0.5 scrollbar-thin scrollbar-thumb-slate-205">
                                  {piPlanningRejectedByIssueType.length === 0 ? (
                                    <div className="text-[10px] text-slate-400 font-bold italic p-3 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
                                      No tickets classified
                                    </div>
                                  ) : (
                                    piPlanningRejectedByIssueType.map((entry) => (
                                      <button
                                        key={entry.name}
                                        onClick={() =>
                                          setStickyMetric({
                                            month: "PI Planning",
                                            issues: entry.issues,
                                            type: `PI Planning Rejected (${entry.name})`,
                                          })
                                        }
                                        className="flex items-center justify-between p-2 rounded-xl border border-slate-100/70 hover:border-rose-200 hover:bg-rose-50/20 active:scale-[0.99] transition-all text-left bg-slate-50/50 group/btn cursor-pointer"
                                      >
                                        <span className="text-[11px] font-bold text-slate-600 group-hover/btn:text-rose-600 transition-colors flex items-center gap-1.5 dark:text-slate-300">
                                          <span
                                            className="w-1.5 h-1.5 rounded-full"
                                            style={{ backgroundColor: entry.color }}
                                          />
                                          {entry.name}
                                        </span>
                                        <div className="flex items-center gap-2">
                                          <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                                            {entry.count}
                                            <span className="text-slate-400 font-bold text-[10px] dark:text-slate-300">
                                              /{piPlanningRejectedIssues.length}
                                            </span>
                                          </span>
                                          <span className="text-[10px] font-black px-1.5 py-0.5 bg-rose-50 text-rose-600 rounded-md border border-rose-100 group-hover/btn:bg-rose-100/50 transition-colors">
                                            {entry.percentage}%
                                          </span>
                                        </div>
                                      </button>
                                    ))
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "PI Planning",
                                  issues: piPlanningRejectedIssues,
                                  type: "PI Planning Rejected (Custom JQL)",
                                })
                              }
                              className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-850 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                              disabled={
                                isLoadingPiRejected ||
                                piPlanningRejectedIssues.length === 0
                              }
                            >
                              Explore Tickets
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* SECTION 3: CROSS-PROJECT DEPENDENCIES */}
                    <div className="space-y-4">
                      <div className="border-b border-slate-150 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-base sm:text-lg md:text-xl font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                            Dependencies
                          </h4>
                          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-405 font-medium font-sans mt-1.5">
                            Cross-project dependencies categorized by key
                            project PT.
                          </p>
                        </div>
                        <span className="self-start sm:self-auto px-3.5 py-1.5 bg-purple-50 text-purple-600 rounded-full text-xs font-black uppercase tracking-wider border border-purple-100 italic">
                          External Alignment
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {/* PT Dependency Q2 Tickets */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group flex flex-col justify-between dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-purple-600">
                            <Layers size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-purple-50 text-purple-600 rounded-2xl flex items-center justify-center mb-6 border border-purple-100">
                              <Layers size={24} />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              PT Dependency Q2
                            </p>
                            {isLoadingPiDep ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-purple-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-3">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningDepTefIssues.length}
                                </h3>
                                <span className="text-xs font-bold text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                  Tickets
                                </span>
                              </div>
                            )}

                            {/* Status Pie Chart */}
                            <div className="mt-5 pt-5 border-t border-slate-100 flex flex-col items-center dark:border-slate-800">
                              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-3 self-start dark:text-slate-300">
                                Status Distribution
                              </p>
                              {isLoadingPiDep ? (
                                <div className="h-[130px] flex items-center justify-center">
                                  <RefreshCw
                                    className="animate-spin text-purple-600"
                                    size={16}
                                  />
                                </div>
                              ) : piPlanningDepTefIssues.length === 0 ? (
                                <div className="h-[130px] flex items-center justify-center text-[10px] text-slate-400 font-bold dark:text-slate-300">
                                  No Tickets Found
                                </div>
                              ) : (
                                <div className="w-full h-[130px]">
                                  <ResponsiveContainer
                                    width="100%"
                                    height="100%"
                                  >
                                    <PieChart>
                                      <Pie
                                        data={depTefResolutionData}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={25}
                                        outerRadius={45}
                                        paddingAngle={3}
                                        dataKey="value"
                                        nameKey="name"
                                        onClick={(data: any) => {
                                          if (
                                            data &&
                                            data.issues &&
                                            data.issues.length > 0
                                          ) {
                                            setStickyMetric({
                                              month: "PI Planning",
                                              issues: data.issues,
                                              type:
                                                "PT Dependency Status: " +
                                                data.name,
                                            });
                                          }
                                        }}
                                        className="cursor-pointer outline-none"
                                      >
                                        {depTefResolutionData.map(
                                          (entry, index) => (
                                            <Cell
                                              key={"tef-dep-cell-" + index}
                                              fill={entry.fill}
                                            />
                                          ),
                                        )}
                                      </Pie>
                                      <Tooltip
                                        content={(props: any) => {
                                          if (
                                            props.active &&
                                            props.payload &&
                                            props.payload.length
                                          ) {
                                            const data =
                                              props.payload[0].payload;
                                            return (
                                              <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                                <p className="font-black uppercase tracking-widest text-slate-400 mb-0.5 dark:text-slate-300">
                                                  {data.name}
                                                </p>
                                                <p className="font-bold">
                                                  {data.value} Tickets (
                                                  {(
                                                    (data.value /
                                                      piPlanningDepTefIssues.length) *
                                                    100
                                                  ).toFixed(0)}
                                                  %)
                                                </p>
                                              </div>
                                            );
                                          }
                                          return null;
                                        }}
                                      />
                                    </PieChart>
                                  </ResponsiveContainer>
                                </div>
                              )}

                              {/* Legend / Click filters */}
                              {!isLoadingPiDep &&
                                depTefResolutionData.length > 0 && (
                                  <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-2 w-full text-[9px] font-black text-slate-500 dark:text-slate-300">
                                    {depTefResolutionData.map((entry, idx) => (
                                      <button
                                        key={"tef-dep-leg-" + idx}
                                        onClick={() =>
                                          setStickyMetric({
                                            month: "PI Planning",
                                            issues: entry.issues,
                                            type:
                                              "PT Dependency Status: " +
                                              entry.name,
                                          })
                                        }
                                        className="flex items-center gap-1 hover:text-purple-600 transition-colors cursor-pointer"
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{
                                            backgroundColor: entry.fill,
                                          }}
                                        />
                                        <span>
                                          {entry.name} ({entry.value})
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              setStickyMetric({
                                month: "PI Planning",
                                issues: piPlanningDepTefIssues,
                                type: "PT Dependency Q2 (Custom JQL)",
                              })
                            }
                            className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                            disabled={
                              isLoadingPiDep ||
                              piPlanningDepTefIssues.length === 0
                            }
                          >
                            Explore Tickets
                          </button>
                        </div>

                        {/* PT Dependency Q2 Tickets */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group flex flex-col justify-between dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-rose-600">
                            <Layers size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mb-6 border border-rose-100">
                              <Layers size={24} />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              PT Dependency Q2
                            </p>
                            {isLoadingPiDep ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-rose-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-3">
                                <h3 className="text-4xl font-black text-rose-800 tracking-tighter">
                                  {piPlanningDepHopeIssues.length}
                                </h3>
                                <span className="text-xs font-bold text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                  Tickets
                                </span>
                              </div>
                            )}

                            {/* Status Pie Chart */}
                            <div className="mt-5 pt-5 border-t border-slate-100 flex flex-col items-center dark:border-slate-800">
                              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-3 self-start dark:text-slate-300">
                                Status Distribution
                              </p>
                              {isLoadingPiDep ? (
                                <div className="h-[130px] flex items-center justify-center">
                                  <RefreshCw
                                    className="animate-spin text-rose-600"
                                    size={16}
                                  />
                                </div>
                              ) : piPlanningDepHopeIssues.length === 0 ? (
                                <div className="h-[130px] flex items-center justify-center text-[10px] text-slate-400 font-bold dark:text-slate-300">
                                  No Tickets Found
                                </div>
                              ) : (
                                <div className="w-full h-[130px]">
                                  <ResponsiveContainer
                                    width="100%"
                                    height="100%"
                                  >
                                    <PieChart>
                                      <Pie
                                        data={depHopeResolutionData}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={25}
                                        outerRadius={45}
                                        paddingAngle={3}
                                        dataKey="value"
                                        nameKey="name"
                                        onClick={(data: any) => {
                                          if (
                                            data &&
                                            data.issues &&
                                            data.issues.length > 0
                                          ) {
                                            setStickyMetric({
                                              month: "PI Planning",
                                              issues: data.issues,
                                              type:
                                                "PT Dependency Status: " +
                                                data.name,
                                            });
                                          }
                                        }}
                                        className="cursor-pointer outline-none"
                                      >
                                        {depHopeResolutionData.map(
                                          (entry, index) => (
                                            <Cell
                                              key={"hope-dep-cell-" + index}
                                              fill={entry.fill}
                                            />
                                          ),
                                        )}
                                      </Pie>
                                      <Tooltip
                                        content={(props: any) => {
                                          if (
                                            props.active &&
                                            props.payload &&
                                            props.payload.length
                                          ) {
                                            const data =
                                              props.payload[0].payload;
                                            return (
                                              <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                                <p className="font-black uppercase tracking-widest text-slate-400 mb-0.5 dark:text-slate-300">
                                                  {data.name}
                                                </p>
                                                <p className="font-bold">
                                                  {data.value} Tickets (
                                                  {(
                                                    (data.value /
                                                      piPlanningDepHopeIssues.length) *
                                                    100
                                                  ).toFixed(0)}
                                                  %)
                                                </p>
                                              </div>
                                            );
                                          }
                                          return null;
                                        }}
                                      />
                                    </PieChart>
                                  </ResponsiveContainer>
                                </div>
                              )}

                              {/* Legend / Click filters */}
                              {!isLoadingPiDep &&
                                depHopeResolutionData.length > 0 && (
                                  <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-2 w-full text-[9px] font-black text-slate-500 dark:text-slate-300">
                                    {depHopeResolutionData.map((entry, idx) => (
                                      <button
                                        key={"hope-dep-leg-" + idx}
                                        onClick={() =>
                                          setStickyMetric({
                                            month: "PI Planning",
                                            issues: entry.issues,
                                            type:
                                              "PT Dependency Status: " +
                                              entry.name,
                                          })
                                        }
                                        className="flex items-center gap-1 hover:text-rose-600 transition-colors cursor-pointer"
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{
                                            backgroundColor: entry.fill,
                                          }}
                                        />
                                        <span>
                                          {entry.name} ({entry.value})
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              setStickyMetric({
                                month: "PI Planning",
                                issues: piPlanningDepHopeIssues,
                                type: "PT Dependency Q2 (Custom JQL)",
                              })
                            }
                            className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                            disabled={
                              isLoadingPiDep ||
                              piPlanningDepHopeIssues.length === 0
                            }
                          >
                            Explore Tickets
                          </button>
                        </div>

                        {/* PT Dependency Q2 Tickets */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group flex flex-col justify-between dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110 text-cyan-600">
                            <Layers size={120} />
                          </div>
                          <div className="relative z-10">
                            <div className="w-12 h-12 bg-cyan-50 text-cyan-500 rounded-2xl flex items-center justify-center mb-6 border border-cyan-100">
                              <Layers size={24} />
                            </div>
                            <p className="text-sm font-black text-black uppercase tracking-wider mb-2">
                              PT Dependency Q2
                            </p>
                            {isLoadingPiDep ? (
                              <div className="h-10 flex items-center justify-start">
                                <RefreshCw
                                  className="animate-spin text-cyan-600 mr-2"
                                  size={20}
                                />
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-300">
                                  Loading...
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-baseline gap-3">
                                <h3 className="text-4xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                  {piPlanningDepCipIssues.length}
                                </h3>
                                <span className="text-xs font-bold text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                  Tickets
                                </span>
                              </div>
                            )}

                            {/* Status Pie Chart */}
                            <div className="mt-5 pt-5 border-t border-slate-100 flex flex-col items-center dark:border-slate-800">
                              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-3 self-start dark:text-slate-300">
                                Status Distribution
                              </p>
                              {isLoadingPiDep ? (
                                <div className="h-[130px] flex items-center justify-center">
                                  <RefreshCw
                                    className="animate-spin text-cyan-600"
                                    size={16}
                                  />
                                </div>
                              ) : piPlanningDepCipIssues.length === 0 ? (
                                <div className="h-[130px] flex items-center justify-center text-[10px] text-slate-400 font-bold dark:text-slate-300">
                                  No Tickets Found
                                </div>
                              ) : (
                                <div className="w-full h-[130px]">
                                  <ResponsiveContainer
                                    width="100%"
                                    height="100%"
                                  >
                                    <PieChart>
                                      <Pie
                                        data={depCipResolutionData}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={25}
                                        outerRadius={45}
                                        paddingAngle={3}
                                        dataKey="value"
                                        nameKey="name"
                                        onClick={(data: any) => {
                                          if (
                                            data &&
                                            data.issues &&
                                            data.issues.length > 0
                                          ) {
                                            setStickyMetric({
                                              month: "PI Planning",
                                              issues: data.issues,
                                              type:
                                                "PT Dependency Status: " +
                                                data.name,
                                            });
                                          }
                                        }}
                                        className="cursor-pointer outline-none"
                                      >
                                        {depCipResolutionData.map(
                                          (entry, index) => (
                                            <Cell
                                              key={"cip-dep-cell-" + index}
                                              fill={entry.fill}
                                            />
                                          ),
                                        )}
                                      </Pie>
                                      <Tooltip
                                        content={(props: any) => {
                                          if (
                                            props.active &&
                                            props.payload &&
                                            props.payload.length
                                          ) {
                                            const data =
                                              props.payload[0].payload;
                                            return (
                                              <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                                <p className="font-black uppercase tracking-widest text-slate-400 mb-0.5 dark:text-slate-300">
                                                  {data.name}
                                                </p>
                                                <p className="font-bold">
                                                  {data.value} Tickets (
                                                  {(
                                                    (data.value /
                                                      piPlanningDepCipIssues.length) *
                                                    100
                                                  ).toFixed(0)}
                                                  %)
                                                </p>
                                              </div>
                                            );
                                          }
                                          return null;
                                        }}
                                      />
                                    </PieChart>
                                  </ResponsiveContainer>
                                </div>
                              )}

                              {/* Legend / Click filters */}
                              {!isLoadingPiDep &&
                                depCipResolutionData.length > 0 && (
                                  <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-2 w-full text-[9px] font-black text-slate-500 dark:text-slate-300">
                                    {depCipResolutionData.map((entry, idx) => (
                                      <button
                                        key={"cip-dep-leg-" + idx}
                                        onClick={() =>
                                          setStickyMetric({
                                            month: "PI Planning",
                                            issues: entry.issues,
                                            type:
                                              "PT Dependency Status: " +
                                              entry.name,
                                          })
                                        }
                                        className="flex items-center gap-1 hover:text-cyan-600 transition-colors cursor-pointer"
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{
                                            backgroundColor: entry.fill,
                                          }}
                                        />
                                        <span>
                                          {entry.name} ({entry.value})
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              setStickyMetric({
                                month: "PI Planning",
                                issues: piPlanningDepCipIssues,
                                type: "PT Dependency Q2 (Custom JQL)",
                              })
                            }
                            className="mt-6 w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98]"
                            disabled={
                              isLoadingPiDep ||
                              piPlanningDepCipIssues.length === 0
                            }
                          >
                            Explore Tickets
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* SECTION 4: UNPLANNED TICKETS */}
                    <div className="space-y-4">
                      <div className="border-b border-slate-150 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-base sm:text-lg md:text-xl font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                            Unplanned Workload Tracking
                          </h4>
                          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-405 font-medium font-sans mt-1.5">
                            Detailed analysis of Q2 unplanned infrastructure
                            workload by resolution categories and issue types.
                          </p>
                        </div>
                        <span className="self-start sm:self-auto px-3.5 py-1.5 bg-blue-50 text-blue-600 rounded-full text-xs font-black uppercase tracking-wider border border-blue-100 italic">
                          Scope Inbound
                        </span>
                      </div>

                      <div className="grid grid-cols-1">
                        {/* Unplanned ticket Q2/Q3 counter */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden group flex flex-col md:flex-row items-center justify-between gap-6 dark:bg-slate-900 dark:border-slate-700">
                          <div className="absolute top-0 right-0 p-4 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110">
                            <BarChartIcon size={120} />
                          </div>
                          <div className="relative z-10 flex flex-col md:flex-row items-center gap-6 w-full">
                            <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center border border-blue-100 shrink-0">
                              <AlertTriangle size={24} />
                            </div>
                            <div className="flex-1 text-center md:text-left">
                              <p className="text-sm font-black text-black uppercase tracking-wider mb-1">
                                Unplanned ticket {isQ2Active ? "Q2" : "Q3"} Summary
                              </p>
                              <p className="text-xs text-slate-500 font-medium leading-relaxed dark:text-slate-300">
                                Tracking for{" "}
                                <span className="font-bold text-blue-600 font-mono">
                                  {isQ2Active ? "Unplanned_Q2_26_Infra" : "Unplanned_Q3_26_Infra"}
                                </span>{" "}
                                tagged items across all projects.
                              </p>
                            </div>
                            <div className="flex items-baseline gap-2 shrink-0 bg-blue-50 px-4 py-2 border border-blue-100 rounded-2xl">
                              <h3 className="text-3xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                {unplannedInfraIssuesActive.length}
                              </h3>
                              <span className="text-xs font-black text-slate-500 uppercase tracking-widest dark:text-slate-300">
                                Tickets
                              </span>
                            </div>
                            <button
                              onClick={() =>
                                setStickyMetric({
                                  month: "Global",
                                  issues: unplannedInfraIssuesActive,
                                  type: `Unplanned Infrastructure (${isQ2Active ? "Q2_26" : "Q3_26"})`,
                                })
                              }
                              className="w-full md:w-auto px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:shadow-lg active:scale-[0.98] shrink-0 cursor-pointer"
                            >
                              Explore All Tickets
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Unplanned Tickets by Stream and Resolution Pie Charts */}
                      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mt-6 relative z-10 animate-in fade-in duration-300">
                        {/* PT Unplanned Resolution Chart */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between min-w-0 dark:bg-slate-900 dark:border-slate-700">
                          <div>
                            <div className="flex items-center justify-between mb-4">
                              <span className="text-sm font-black text-black uppercase tracking-wider">
                                PT Unplanned Resolution
                              </span>
                              <span className="text-[10px] font-black px-2 py-0.5 bg-blue-50 text-blue-600 rounded-md border border-blue-100">
                                {unplannedTefResolutionData.reduce((acc, curr) => acc + curr.value, 0)} Tickets
                              </span>
                            </div>

                            <div className="w-full h-[155px]">
                              {unplannedTefResolutionData.length === 0 ? (
                                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 font-bold text-xs gap-1 dark:text-slate-300">
                                  <span>📁</span>
                                  <span>No Unplanned Tickets</span>
                                </div>
                              ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                  <PieChart>
                                    <Pie
                                      data={unplannedTefResolutionData}
                                      cx="50%"
                                      cy="50%"
                                      innerRadius={30}
                                      outerRadius={50}
                                      paddingAngle={3}
                                      dataKey="value"
                                      nameKey="name"
                                      onClick={(data: any) => {
                                        if (data && data.issues && data.issues.length) {
                                          setStickyMetric({
                                            month: "Global",
                                            issues: data.issues,
                                            type: "PT Unplanned: " + data.name,
                                          });
                                        }
                                      }}
                                      className="cursor-pointer outline-none"
                                    >
                                      {unplannedTefResolutionData.map((entry, index) => (
                                        <Cell
                                          key={"cell-tef-unplanned-" + index}
                                          fill={entry.fill}
                                        />
                                      ))}
                                    </Pie>
                                    <Tooltip
                                      content={(props: any) => {
                                        if (props.active && props.payload && props.payload.length) {
                                          const data = props.payload[0].payload;
                                          const total = unplannedTefResolutionData.reduce((acc, curr) => acc + curr.value, 0);
                                          return (
                                            <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                              <p className="font-black uppercase tracking-widest text-slate-500 mb-1 dark:text-slate-300">
                                                {data.name}
                                              </p>
                                              <div className="flex justify-between gap-4">
                                                <p className="font-bold">
                                                  {data.value} Tickets
                                                </p>
                                                <p className="text-blue-400 font-black">
                                                  {((data.value / total) * 100).toFixed(1)}%
                                                </p>
                                              </div>
                                            </div>
                                          );
                                        }
                                        return null;
                                      }}
                                    />
                                  </PieChart>
                                </ResponsiveContainer>
                              )}
                            </div>

                            {/* Custom compact legend under pie */}
                            {unplannedTefResolutionData.length > 0 && (
                              <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-3 text-[9px] font-black text-slate-500 dark:text-slate-300">
                                {unplannedTefResolutionData.map((entry, idx) => (
                                  <button
                                    key={"tef-unplanned-leg-" + idx}
                                    onClick={() =>
                                      setStickyMetric({
                                        month: "Global",
                                        issues: entry.issues,
                                        type: "PT Unplanned: " + entry.name,
                                      })
                                    }
                                    className="flex items-center gap-1 hover:text-blue-600 transition-colors cursor-pointer"
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: entry.fill }}
                                    />
                                    <span>
                                      {entry.name} ({entry.value})
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <button
                            onClick={() =>
                              setStickyMetric({
                                month: "Global",
                                issues: unplannedTefResolutionData.flatMap((d) => d.issues || []),
                                type: "PT Unplanned Tickets (Total)",
                              })
                            }
                            className="mt-4 w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-100 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all cursor-pointer dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200"
                            disabled={
                              unplannedTefResolutionData.reduce((acc, curr) => acc + curr.value, 0) === 0
                            }
                          >
                            Explore PT Unplanned
                          </button>
                        </div>

                        {/* PT Unplanned Resolution Chart */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between min-w-0 dark:bg-slate-900 dark:border-slate-700">
                          <div>
                            <div className="flex items-center justify-between mb-4">
                              <span className="text-sm font-black text-black uppercase tracking-wider">
                                PT Unplanned Resolution
                              </span>
                              <span className="text-[10px] font-black px-2 py-0.5 bg-rose-50 text-rose-600 rounded-md border border-rose-100">
                                {unplannedHopeResolutionData.reduce((acc, curr) => acc + curr.value, 0)} Tickets
                              </span>
                            </div>

                            <div className="w-full h-[155px]">
                              {unplannedHopeResolutionData.length === 0 ? (
                                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 font-bold text-xs gap-1 dark:text-slate-300">
                                  <span>📁</span>
                                  <span>No Unplanned Tickets</span>
                                </div>
                              ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                  <PieChart>
                                    <Pie
                                      data={unplannedHopeResolutionData}
                                      cx="50%"
                                      cy="50%"
                                      innerRadius={30}
                                      outerRadius={50}
                                      paddingAngle={3}
                                      dataKey="value"
                                      nameKey="name"
                                      onClick={(data: any) => {
                                        if (data && data.issues && data.issues.length) {
                                          setStickyMetric({
                                            month: "Global",
                                            issues: data.issues,
                                            type: "PT Unplanned: " + data.name,
                                          });
                                        }
                                      }}
                                      className="cursor-pointer outline-none"
                                    >
                                      {unplannedHopeResolutionData.map((entry, index) => (
                                        <Cell
                                          key={"cell-hope-unplanned-" + index}
                                          fill={entry.fill}
                                        />
                                      ))}
                                    </Pie>
                                    <Tooltip
                                      content={(props: any) => {
                                        if (props.active && props.payload && props.payload.length) {
                                          const data = props.payload[0].payload;
                                          const total = unplannedHopeResolutionData.reduce((acc, curr) => acc + curr.value, 0);
                                          return (
                                            <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                              <p className="font-black uppercase tracking-widest text-slate-500 mb-1 dark:text-slate-300">
                                                {data.name}
                                              </p>
                                              <div className="flex justify-between gap-4">
                                                <p className="font-bold">
                                                  {data.value} Tickets
                                                </p>
                                                <p className="text-rose-400 font-black">
                                                  {((data.value / total) * 100).toFixed(1)}%
                                                </p>
                                              </div>
                                            </div>
                                          );
                                        }
                                        return null;
                                      }}
                                    />
                                  </PieChart>
                                </ResponsiveContainer>
                              )}
                            </div>

                            {/* Custom compact legend under pie */}
                            {unplannedHopeResolutionData.length > 0 && (
                              <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-3 text-[9px] font-black text-slate-500 dark:text-slate-300">
                                {unplannedHopeResolutionData.map((entry, idx) => (
                                  <button
                                    key={"hope-unplanned-leg-" + idx}
                                    onClick={() =>
                                      setStickyMetric({
                                        month: "Global",
                                        issues: entry.issues,
                                        type: "PT Unplanned: " + entry.name,
                                      })
                                    }
                                    className="flex items-center gap-1 hover:text-rose-600 transition-colors cursor-pointer"
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: entry.fill }}
                                    />
                                    <span>
                                      {entry.name} ({entry.value})
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <button
                            onClick={() =>
                              setStickyMetric({
                                month: "Global",
                                issues: unplannedHopeResolutionData.flatMap((d) => d.issues || []),
                                type: "PT Unplanned Tickets (Total)",
                              })
                            }
                            className="mt-4 w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-100 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all cursor-pointer dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200"
                            disabled={
                              unplannedHopeResolutionData.reduce((acc, curr) => acc + curr.value, 0) === 0
                            }
                          >
                            Explore PT Unplanned
                          </button>
                        </div>

                        {/* PT Unplanned Resolution Chart */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between min-w-0 dark:bg-slate-900 dark:border-slate-700">
                          <div>
                            <div className="flex items-center justify-between mb-4">
                              <span className="text-sm font-black text-black uppercase tracking-wider">
                                PT Unplanned Resolution
                              </span>
                              <span className="text-[10px] font-black px-2 py-0.5 bg-cyan-50 text-cyan-600 rounded-md border border-cyan-100">
                                {unplannedCipResolutionData.reduce((acc, curr) => acc + curr.value, 0)} Tickets
                              </span>
                            </div>

                            <div className="w-full h-[155px]">
                              {unplannedCipResolutionData.length === 0 ? (
                                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 font-bold text-xs gap-1 dark:text-slate-300">
                                  <span>📁</span>
                                  <span>No Unplanned Tickets</span>
                                </div>
                              ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                  <PieChart>
                                    <Pie
                                      data={unplannedCipResolutionData}
                                      cx="50%"
                                      cy="50%"
                                      innerRadius={30}
                                      outerRadius={50}
                                      paddingAngle={3}
                                      dataKey="value"
                                      nameKey="name"
                                      onClick={(data: any) => {
                                        if (data && data.issues && data.issues.length) {
                                          setStickyMetric({
                                            month: "Global",
                                            issues: data.issues,
                                            type: "PT Unplanned: " + data.name,
                                          });
                                        }
                                      }}
                                      className="cursor-pointer outline-none"
                                    >
                                      {unplannedCipResolutionData.map((entry, index) => (
                                        <Cell
                                          key={"cell-cip-unplanned-" + index}
                                          fill={entry.fill}
                                        />
                                      ))}
                                    </Pie>
                                    <Tooltip
                                      content={(props: any) => {
                                        if (props.active && props.payload && props.payload.length) {
                                          const data = props.payload[0].payload;
                                          const total = unplannedCipResolutionData.reduce((acc, curr) => acc + curr.value, 0);
                                          return (
                                            <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                              <p className="font-black uppercase tracking-widest text-slate-500 mb-1 dark:text-slate-300">
                                                {data.name}
                                              </p>
                                              <div className="flex justify-between gap-4">
                                                <p className="font-bold">
                                                  {data.value} Tickets
                                                </p>
                                                <p className="text-cyan-400 font-black">
                                                  {((data.value / total) * 100).toFixed(1)}%
                                                </p>
                                              </div>
                                            </div>
                                          );
                                        }
                                        return null;
                                      }}
                                    />
                                  </PieChart>
                                </ResponsiveContainer>
                              )}
                            </div>

                            {/* Custom compact legend under pie */}
                            {unplannedCipResolutionData.length > 0 && (
                              <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-3 text-[9px] font-black text-slate-500 dark:text-slate-300">
                                {unplannedCipResolutionData.map((entry, idx) => (
                                  <button
                                    key={"cip-unplanned-leg-" + idx}
                                    onClick={() =>
                                      setStickyMetric({
                                        month: "Global",
                                        issues: entry.issues,
                                        type: "PT Unplanned: " + entry.name,
                                      })
                                    }
                                    className="flex items-center gap-1 hover:text-cyan-600 transition-colors cursor-pointer"
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: entry.fill }}
                                    />
                                    <span>
                                      {entry.name} ({entry.value})
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <button
                            onClick={() =>
                              setStickyMetric({
                                month: "Global",
                                issues: unplannedCipResolutionData.flatMap((d) => d.issues || []),
                                type: "PT Unplanned Tickets (Total)",
                              })
                            }
                            className="mt-4 w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-100 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all cursor-pointer dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200"
                            disabled={
                              unplannedCipResolutionData.reduce((acc, curr) => acc + curr.value, 0) === 0
                            }
                          >
                            Explore PT Unplanned
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                        {/* Unplanned tickets by Resolution Chart */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col items-center justify-between dark:bg-slate-900 dark:border-slate-700">
                          <p className="text-sm font-black text-black uppercase tracking-wider mb-4">
                            Unplanned tickets by Resolution
                          </p>
                          <div className="w-full h-[280px]">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={globalUnplannedByResolutionData}
                                  cx="50%"
                                  cy="45%"
                                  innerRadius={35}
                                  outerRadius={65}
                                  paddingAngle={5}
                                  dataKey="value"
                                  nameKey="name"
                                  label={({ percent }) =>
                                    (percent * 100).toFixed(0) + "%"
                                  }
                                  onClick={(data: any) =>
                                    setStickyMetric({
                                      month: "Global",
                                      issues: data.issues,
                                      type: "Unplanned Infra: " + data.name,
                                    })
                                  }
                                  className="cursor-pointer outline-none"
                                >
                                  {globalUnplannedByResolutionData.map(
                                    (entry, index) => (
                                      <Cell
                                        key={"cell-res-" + index}
                                        fill={entry.fill}
                                      />
                                    ),
                                  )}
                                </Pie>
                                <Tooltip
                                  content={(props: any) => {
                                    if (
                                      props.active &&
                                      props.payload &&
                                      props.payload.length
                                    ) {
                                      const data = props.payload[0].payload;
                                      return (
                                        <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                          <p className="font-black uppercase tracking-widest text-slate-500 mb-1 dark:text-slate-300">
                                            {data.name}
                                          </p>
                                          <div className="flex justify-between gap-4">
                                            <p className="font-bold">
                                              {data.value} Tickets
                                            </p>
                                            <p className="text-blue-400 font-black">
                                              {(
                                                (data.value /
                                                  unplannedInfraIssuesActive.length) *
                                                100
                                              ).toFixed(1)}
                                              %
                                            </p>
                                          </div>
                                        </div>
                                      );
                                    }
                                    return null;
                                  }}
                                />
                                <Legend
                                  verticalAlign="bottom"
                                  align="center"
                                  iconType="circle"
                                  iconSize={8}
                                  layout="horizontal"
                                  wrapperStyle={
                                    {
                                      paddingTop: "20px",
                                      fontSize: "8px",
                                      fontWeight: "900",
                                      textTransform: "uppercase",
                                      letterSpacing: "0.05em",
                                      width: "100%",
                                      lineHeight: "1.5",
                                    } as React.CSSProperties
                                  }
                                />
                              </PieChart>
                            </ResponsiveContainer>
                          </div>
                        </div>

                        {/* Unplanned Tickets by Issue Type Chart */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col items-center justify-between dark:bg-slate-900 dark:border-slate-700">
                          <p className="text-sm font-black text-black uppercase tracking-wider mb-4">
                            Unplanned Tickets by Issue
                          </p>
                          <div className="w-full h-[280px]">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={globalUnplannedByIssueTypeData}
                                  cx="50%"
                                  cy="45%"
                                  innerRadius={30}
                                  outerRadius={60}
                                  paddingAngle={5}
                                  dataKey="value"
                                  nameKey="name"
                                  label={({ percent }) =>
                                    (percent * 100).toFixed(0) + "%"
                                  }
                                  onClick={(data: any) =>
                                    setStickyMetric({
                                      month: "Global",
                                      issues: data.issues,
                                      type: "Unplanned Infra: " + data.name,
                                    })
                                  }
                                  className="cursor-pointer outline-none"
                                >
                                  {globalUnplannedByIssueTypeData.map(
                                    (entry, index) => (
                                      <Cell
                                        key={"cell-type-" + index}
                                        fill={entry.fill}
                                      />
                                    ),
                                  )}
                                </Pie>
                                <Tooltip
                                  content={(props: any) => {
                                    if (
                                      props.active &&
                                      props.payload &&
                                      props.payload.length
                                    ) {
                                      const data = props.payload[0].payload;
                                      return (
                                        <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                          <p className="font-black uppercase tracking-widest text-slate-500 mb-1 dark:text-slate-300">
                                            {data.name}
                                          </p>
                                          <div className="flex justify-between gap-4">
                                            <p className="font-bold">
                                              {data.value} Tickets
                                            </p>
                                            <p className="text-blue-400 font-black">
                                              {(
                                                (data.value /
                                                  unplannedInfraIssuesActive.length) *
                                                100
                                              ).toFixed(1)}
                                              %
                                            </p>
                                          </div>
                                        </div>
                                      );
                                    }
                                    return null;
                                  }}
                                />
                                <Legend
                                  verticalAlign="bottom"
                                  align="center"
                                  iconType="circle"
                                  iconSize={8}
                                  layout="horizontal"
                                  wrapperStyle={
                                    {
                                      paddingTop: "20px",
                                      fontSize: "8px",
                                      fontWeight: "900",
                                      textTransform: "uppercase",
                                      letterSpacing: "0.05em",
                                      width: "105%",
                                      lineHeight: "1.5",
                                    } as React.CSSProperties
                                  }
                                />
                              </PieChart>
                            </ResponsiveContainer>
                          </div>
                        </div>

                        

                      </div>
                    </div>

                    {/* SECTION 5: PLANNED TICKETS */}
                    {shouldShowPlannedTickets && (
                      <div className="space-y-4">
                        <div className="border-b border-slate-150 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <h4 className="text-base sm:text-lg md:text-xl font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2.5">
                              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                              Planned Tickets
                            </h4>
                            <p className="text-xs md:text-sm text-slate-500 dark:text-slate-405 font-medium font-sans mt-1.5">
                              Tracking baseline development plans for {qLabel} base
                              infrastructure and resolution status clusters.
                            </p>
                          </div>
                          <span className="self-start sm:self-auto px-3.5 py-1.5 bg-blue-50 text-blue-600 rounded-full text-xs font-black uppercase tracking-wider border border-blue-100 italic">
                            Baseline Scope
                          </span>
                        </div>

                        <div className="p-8 bg-blue-50/50 border border-blue-100 rounded-[3rem] shadow-sm relative overflow-hidden">
                          <div className="absolute top-0 right-0 p-12 opacity-5">
                            <Layers size={140} className="text-blue-600" />
                          </div>
                          <div className="flex flex-col lg:flex-row gap-10 items-start relative z-10">
                            <div className="flex-1 w-full space-y-8">
                              <div className={`grid grid-cols-1 ${isQ2 ? "sm:grid-cols-2 max-w-2xl" : "xl:grid-cols-3 max-w-none"} gap-6 w-full items-start`}>
                                <div
                                  onClick={() =>
                                    setStickyMetric({
                                      month: "All Linked",
                                      issues: linkedIssuesData,
                                      type: "Linked to " + plannedTicketsParentKey,
                                    })
                                  }
                                  className="bg-white p-8 rounded-3xl border border-blue-100 shadow-sm transition-all hover:shadow-xl hover:-translate-y-1 cursor-pointer group w-full dark:bg-slate-900"
                                >
                                  <p className="text-sm font-black text-black uppercase tracking-wider mb-3 group-hover:text-blue-600 transition-colors">
                                    Total Planned tickets {qLabel}
                                  </p>
                                  <div className="flex items-baseline gap-2">
                                    <p className="text-5xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                      {isLoadingPlannedTickets ? (
                                        <RefreshCw
                                          className="animate-spin text-blue-600"
                                          size={36}
                                        />
                                      ) : (
                                        plannedTicketsTotal
                                      )}
                                    </p>
                                    <span className="text-sm font-bold text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                      Tickets
                                    </span>
                                  </div>
                                </div>

                                {isQ2 && (
                                  <div
                                    onClick={() =>
                                      setStickyMetric({
                                        month: "Linked After 03/04/2026",
                                        issues: linkedAfterDateIssues,
                                        type:
                                          "Linked to " +
                                          plannedTicketsParentKey +
                                          " after 03/04/2026",
                                      })
                                    }
                                    className="bg-white p-8 rounded-3xl border border-blue-100 shadow-sm transition-all hover:shadow-xl hover:-translate-y-1 cursor-pointer group w-full dark:bg-slate-900"
                                  >
                                    <p className="text-sm font-black text-black uppercase tracking-wider mb-3 group-hover:text-blue-600 transition-colors">
                                      Linked after 03/04/2026
                                    </p>
                                    <div className="flex items-baseline gap-2">
                                      <p className="text-5xl font-black text-slate-800 tracking-tighter dark:text-slate-100">
                                        {linkedAfterDateIssues.length}
                                      </p>
                                      <span className="text-sm font-bold text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                        Tickets
                                      </span>
                                    </div>
                                  </div>
                                )}

                              {!isQ2 && (
                                <div className="bg-white rounded-3xl border border-blue-100 shadow-sm overflow-hidden xl:col-span-2 dark:bg-slate-900">
                                  <div className="px-6 py-5 border-b border-blue-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                      <p className="text-sm font-black text-black uppercase tracking-wider">
                                        Linked SYST-9216 Tickets
                                      </p>
                                      <p className="text-[11px] font-bold text-slate-400 mt-1 dark:text-slate-300">
                                        Issues fetched from Jira links on {plannedTicketsParentKey}.
                                      </p>
                                    </div>
                                    <span className="self-start sm:self-auto px-3 py-1 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-widest border border-blue-100">
                                      {plannedTicketsTotal} Tickets
                                    </span>
                                  </div>

                                  {isLoadingPlannedTickets ? (
                                    <div className="p-8 flex items-center justify-center gap-3 text-blue-600 font-black uppercase tracking-widest text-xs">
                                      <RefreshCw className="animate-spin" size={18} />
                                      Loading linked tickets...
                                    </div>
                                  ) : plannedTicketsError ? (
                                    <div className="m-6 p-4 bg-rose-50 border border-rose-100 rounded-2xl text-rose-600 flex items-center gap-3 text-xs font-black uppercase tracking-wider">
                                      <AlertTriangle size={18} />
                                      {plannedTicketsError}
                                    </div>
                                  ) : linkedIssuesData.length === 0 ? (
                                    <div className="p-8 text-center text-slate-400 text-xs font-black uppercase tracking-widest dark:text-slate-300">
                                      No linked tickets found for {plannedTicketsParentKey}.
                                    </div>
                                  ) : (
                                    <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto dark:divide-slate-800">
                                      {linkedIssuesData.map((issue) => {
                                        const statusName = issue.fields?.status?.name || "Unknown";
                                        const assigneeName =
                                          issue.fields?.assignee?.displayName || "Unassigned";
                                        const resolutionName =
                                          issue.fields?.resolution?.name || "Unresolved";
                                        const priorityName =
                                          issue.fields?.priority?.name || "No priority";
                                        const projectKey = issue.key?.split("-")[0] || "N/A";
                                        const labels = issue.fields?.labels || [];

                                        return (
                                          <div
                                            key={issue.id || issue.key}
                                            onClick={() =>
                                              setStickyMetric({
                                                month: `${qLabel} Planned`,
                                                issues: [issue],
                                                type: `Linked to ${plannedTicketsParentKey}`,
                                              })
                                            }
                                            className="p-5 hover:bg-blue-50/40 transition-colors cursor-pointer group"
                                          >
                                            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                                              <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap mb-2">
                                                  <a
                                                    href={config ? getJiraLink(config.url, issue.key) : "#"}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={(event) => event.stopPropagation()}
                                                    className="font-mono text-sm font-black text-blue-600 hover:text-blue-800 transition-colors"
                                                  >
                                                    {issue.key}
                                                  </a>
                                                  <span className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded-md text-[9px] font-black uppercase tracking-widest dark:text-slate-300">
                                                    {projectKey}
                                                  </span>
                                                  <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded-md text-[9px] font-black uppercase tracking-widest border border-emerald-100">
                                                    {resolutionName}
                                                  </span>
                                                </div>
                                                <p className="text-sm font-bold text-slate-800 group-hover:text-blue-900 line-clamp-2 dark:text-slate-100">
                                                  {issue.fields?.summary || "No summary"}
                                                </p>
                                              </div>
                                              <div className="flex flex-wrap lg:justify-end gap-2 text-[10px] font-black uppercase tracking-wider shrink-0">
                                                <span className="px-2.5 py-1 bg-blue-50 text-blue-600 rounded-lg border border-blue-100">
                                                  {statusName}
                                                </span>
                                                <span className="px-2.5 py-1 bg-slate-50 text-slate-600 rounded-lg border border-slate-100 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300">
                                                  {assigneeName}
                                                </span>
                                                <span className="px-2.5 py-1 bg-amber-50 text-amber-600 rounded-lg border border-amber-100">
                                                  {priorityName}
                                                </span>
                                              </div>
                                            </div>

                                            {labels.length > 0 && (
                                              <div className="mt-3 flex flex-wrap gap-1.5">
                                                {labels.slice(0, 4).map((label, idx) => (
                                                  <span
                                                    key={`${issue.key}-planned-label-${idx}`}
                                                    className="px-2 py-0.5 bg-slate-50 text-slate-400 rounded-md text-[9px] font-black uppercase tracking-widest border border-slate-100 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300"
                                                  >
                                                    {label}
                                                  </span>
                                                ))}
                                                {labels.length > 4 && (
                                                  <span className="px-2 py-0.5 text-slate-400 text-[9px] font-black uppercase tracking-widest dark:text-slate-300">
                                                    +{labels.length - 4} labels
                                                  </span>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                              </div>

                              {/* Project Breakdown for Planned Cards */}
                              <div className="pt-8 border-t border-blue-100/50 grid grid-cols-1 xl:grid-cols-3 gap-6 relative z-10 animate-in fade-in duration-300">
                                {/* PT Planned Chart */}
                                <div className="bg-white p-6 rounded-3xl border border-blue-100 shadow-sm flex flex-col justify-between dark:bg-slate-900">
                                  <div>
                                    <div className="flex items-center justify-between mb-4">
                                      <span className="text-sm font-black text-black uppercase tracking-wider">
                                        PT Planned Resolution
                                      </span>
                                      <span className="text-[10px] font-black px-2 py-0.5 bg-blue-50 text-blue-600 rounded-md border border-blue-100">
                                        {plannedProjectStats.tef.total} Tickets
                                      </span>
                                    </div>

                                    <div className="w-full h-[155px]">
                                      <ResponsiveContainer
                                        width="100%"
                                        height="100%"
                                      >
                                        <PieChart>
                                          <Pie
                                            data={
                                              plannedProjectStats.tef.pieData
                                            }
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={30}
                                            outerRadius={50}
                                            paddingAngle={3}
                                            dataKey="value"
                                            nameKey="name"
                                            onClick={(data: any) => {
                                              if (
                                                data &&
                                                data.issues &&
                                                data.issues.length > 0
                                              ) {
                                                setStickyMetric({
                                                  month: `${qLabel} Planned (PT)`,
                                                  issues: data.issues,
                                                  type:
                                                    "PT Planned Resolution: " +
                                                    data.name,
                                                });
                                              }
                                            }}
                                            className="cursor-pointer outline-none"
                                          >
                                            {plannedProjectStats.tef.pieData.map(
                                              (entry, index) => (
                                                <Cell
                                                  key={
                                                    "tef-planned-cell-" + index
                                                  }
                                                  fill={entry.fill}
                                                />
                                              ),
                                            )}
                                          </Pie>
                                          <Tooltip
                                            content={(props) => {
                                              if (
                                                props.active &&
                                                props.payload &&
                                                props.payload.length
                                              ) {
                                                const data =
                                                  props.payload[0].payload;
                                                return (
                                                  <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                                    <p className="font-black uppercase tracking-widest text-slate-400 mb-0.5 dark:text-slate-300">
                                                      {data.name}
                                                    </p>
                                                    <p className="font-bold">
                                                      {data.value} Tickets (
                                                      {(
                                                        (data.value /
                                                          plannedProjectStats
                                                            .tef.total) *
                                                        100
                                                      ).toFixed(0)}
                                                      %)
                                                    </p>
                                                  </div>
                                                );
                                              }
                                              return null;
                                            }}
                                          />
                                        </PieChart>
                                      </ResponsiveContainer>
                                    </div>

                                    {/* Custom compact legend under pie */}
                                    {plannedProjectStats.tef.total > 0 && (
                                      <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-3 text-[9px] font-black text-slate-500 dark:text-slate-300">
                                        {plannedProjectStats.tef.pieData.map(
                                          (entry, idx) => (
                                            <button
                                              key={"tef-planned-leg-" + idx}
                                              onClick={() =>
                                                setStickyMetric({
                                                  month: `${qLabel} Planned (PT)`,
                                                  issues: entry.issues,
                                                  type:
                                                    "PT Planned Resolution: " +
                                                    entry.name,
                                                })
                                              }
                                              className="flex items-center gap-1 hover:text-blue-600 transition-colors cursor-pointer"
                                            >
                                              <span
                                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                                style={{
                                                  backgroundColor: entry.fill,
                                                }}
                                              />
                                              <span>
                                                {entry.name} ({entry.value})
                                              </span>
                                            </button>
                                          ),
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  <button
                                    onClick={() =>
                                      setStickyMetric({
                                        month: `${qLabel} Planned (PT)`,
                                        issues: plannedProjectStats.tef.issues,
                                        type: "PT Planned Tickets (Total)",
                                      })
                                    }
                                    className="mt-4 w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-100 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all cursor-pointer dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200"
                                    disabled={
                                      plannedProjectStats.tef.total === 0
                                    }
                                  >
                                    Explore PT
                                  </button>
                                </div>

                                {/* PT Planned Chart */}
                                <div className="bg-white p-6 rounded-3xl border border-blue-100 shadow-sm flex flex-col justify-between dark:bg-slate-900">
                                  <div>
                                    <div className="flex items-center justify-between mb-4">
                                      <span className="text-sm font-black text-black uppercase tracking-wider">
                                        PT Planned Resolution
                                      </span>
                                      <span className="text-[10px] font-black px-2 py-0.5 bg-rose-50 text-rose-600 rounded-md border border-rose-100">
                                        {plannedProjectStats.hope.total} Tickets
                                      </span>
                                    </div>

                                    <div className="w-full h-[155px]">
                                      <ResponsiveContainer
                                        width="100%"
                                        height="100%"
                                      >
                                        <PieChart>
                                          <Pie
                                            data={
                                              plannedProjectStats.hope.pieData
                                            }
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={30}
                                            outerRadius={50}
                                            paddingAngle={3}
                                            dataKey="value"
                                            nameKey="name"
                                            onClick={(data: any) => {
                                              if (
                                                data &&
                                                data.issues &&
                                                data.issues.length > 0
                                              ) {
                                                setStickyMetric({
                                                  month: `${qLabel} Planned (PT)`,
                                                  issues: data.issues,
                                                  type:
                                                    "PT Planned Resolution: " +
                                                    data.name,
                                                });
                                              }
                                            }}
                                            className="cursor-pointer outline-none"
                                          >
                                            {plannedProjectStats.hope.pieData.map(
                                              (entry, index) => (
                                                <Cell
                                                  key={
                                                    "hope-planned-cell-" + index
                                                  }
                                                  fill={entry.fill}
                                                />
                                              ),
                                            )}
                                          </Pie>
                                          <Tooltip
                                            content={(props) => {
                                              if (
                                                props.active &&
                                                props.payload &&
                                                props.payload.length
                                              ) {
                                                const data =
                                                  props.payload[0].payload;
                                                return (
                                                  <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                                    <p className="font-black uppercase tracking-widest text-slate-400 mb-0.5 dark:text-slate-300">
                                                      {data.name}
                                                    </p>
                                                    <p className="font-bold">
                                                      {data.value} Tickets (
                                                      {(
                                                        (data.value /
                                                          plannedProjectStats
                                                            .hope.total) *
                                                        100
                                                      ).toFixed(0)}
                                                      %)
                                                    </p>
                                                  </div>
                                                );
                                              }
                                              return null;
                                            }}
                                          />
                                        </PieChart>
                                      </ResponsiveContainer>
                                    </div>

                                    {/* Custom compact legend under pie */}
                                    {plannedProjectStats.hope.total > 0 && (
                                      <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-3 text-[9px] font-black text-slate-500 dark:text-slate-300">
                                        {plannedProjectStats.hope.pieData.map(
                                          (entry, idx) => (
                                            <button
                                              key={"hope-planned-leg-" + idx}
                                              onClick={() =>
                                                setStickyMetric({
                                                  month: `${qLabel} Planned (PT)`,
                                                  issues: entry.issues,
                                                  type:
                                                    "PT Planned Resolution: " +
                                                    entry.name,
                                                })
                                              }
                                              className="flex items-center gap-1 hover:text-rose-600 transition-colors cursor-pointer"
                                            >
                                              <span
                                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                                style={{
                                                  backgroundColor: entry.fill,
                                                }}
                                              />
                                              <span>
                                                {entry.name} ({entry.value})
                                              </span>
                                            </button>
                                          ),
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  <button
                                    onClick={() =>
                                      setStickyMetric({
                                        month: `${qLabel} Planned (PT)`,
                                        issues: plannedProjectStats.hope.issues,
                                        type: "PT Planned Tickets (Total)",
                                      })
                                    }
                                    className="mt-4 w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-100 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all cursor-pointer dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200"
                                    disabled={
                                      plannedProjectStats.hope.total === 0
                                    }
                                  >
                                    Explore PT
                                  </button>
                                </div>

                                {/* PT Planned Chart */}
                                <div className="bg-white p-6 rounded-3xl border border-blue-100 shadow-sm flex flex-col justify-between dark:bg-slate-900">
                                  <div>
                                    <div className="flex items-center justify-between mb-4">
                                      <span className="text-sm font-black text-black uppercase tracking-wider">
                                        PT Planned Resolution
                                      </span>
                                      <span className="text-[10px] font-black px-2 py-0.5 bg-cyan-50 text-cyan-600 rounded-md border border-cyan-100">
                                        {plannedProjectStats.cip.total} Tickets
                                      </span>
                                    </div>

                                    <div className="w-full h-[155px]">
                                      <ResponsiveContainer
                                        width="100%"
                                        height="100%"
                                      >
                                        <PieChart>
                                          <Pie
                                            data={
                                              plannedProjectStats.cip.pieData
                                            }
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={30}
                                            outerRadius={50}
                                            paddingAngle={3}
                                            dataKey="value"
                                            nameKey="name"
                                            onClick={(data: any) => {
                                              if (
                                                data &&
                                                data.issues &&
                                                data.issues.length > 0
                                              ) {
                                                setStickyMetric({
                                                  month: `${qLabel} Planned (PT)`,
                                                  issues: data.issues,
                                                  type:
                                                    "PT Planned Resolution: " +
                                                    data.name,
                                                });
                                              }
                                            }}
                                            className="cursor-pointer outline-none"
                                          >
                                            {plannedProjectStats.cip.pieData.map(
                                              (entry, index) => (
                                                <Cell
                                                  key={
                                                    "cip-planned-cell-" + index
                                                  }
                                                  fill={entry.fill}
                                                />
                                              ),
                                            )}
                                          </Pie>
                                          <Tooltip
                                            content={(props) => {
                                              if (
                                                props.active &&
                                                props.payload &&
                                                props.payload.length
                                              ) {
                                                const data =
                                                  props.payload[0].payload;
                                                return (
                                                  <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                                    <p className="font-black uppercase tracking-widest text-slate-400 mb-0.5 dark:text-slate-300">
                                                      {data.name}
                                                    </p>
                                                    <p className="font-bold">
                                                      {data.value} Tickets (
                                                      {(
                                                        (data.value /
                                                          plannedProjectStats
                                                            .cip.total) *
                                                        100
                                                      ).toFixed(0)}
                                                      %)
                                                    </p>
                                                  </div>
                                                );
                                              }
                                              return null;
                                            }}
                                          />
                                        </PieChart>
                                      </ResponsiveContainer>
                                    </div>

                                    {/* Custom compact legend under pie */}
                                    {plannedProjectStats.cip.total > 0 && (
                                      <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-3 text-[9px] font-black text-slate-500 dark:text-slate-300">
                                        {plannedProjectStats.cip.pieData.map(
                                          (entry, idx) => (
                                            <button
                                              key={"cip-planned-leg-" + idx}
                                              onClick={() =>
                                                setStickyMetric({
                                                  month: `${qLabel} Planned (PT)`,
                                                  issues: entry.issues,
                                                  type:
                                                    "PT Planned Resolution: " +
                                                    entry.name,
                                                })
                                              }
                                              className="flex items-center gap-1 hover:text-cyan-600 transition-colors cursor-pointer"
                                            >
                                              <span
                                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                                style={{
                                                  backgroundColor: entry.fill,
                                                }}
                                              />
                                              <span>
                                                {entry.name} ({entry.value})
                                              </span>
                                            </button>
                                          ),
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  <button
                                    onClick={() =>
                                      setStickyMetric({
                                        month: `${qLabel} Planned (PT)`,
                                        issues: plannedProjectStats.cip.issues,
                                        type: "PT Planned Tickets (Total)",
                                      })
                                    }
                                    className="mt-4 w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-100 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all cursor-pointer dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200"
                                    disabled={
                                      plannedProjectStats.cip.total === 0
                                    }
                                  >
                                    Explore PT
                                  </button>
                                </div>
                              </div>

                              {isQ2 && (
                                <div className="pt-8 border-t border-blue-100/50 grid grid-cols-1 xl:grid-cols-3 gap-6 relative z-10 animate-in fade-in duration-300">
                                  {[
                                    {
                                      id: "tef",
                                      label: "PT",
                                      stats: plannedProjectStats.tef,
                                      badgeClass:
                                        "bg-blue-50 text-blue-600 border-blue-100",
                                      hoverClass: "hover:text-blue-600",
                                    },
                                  ].map((project) => (
                                    <div
                                      key={`${project.id}-planned-type-chart`}
                                      className="bg-white p-6 rounded-3xl border border-blue-100 shadow-sm flex flex-col justify-between dark:bg-slate-900"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between mb-4">
                                          <span className="text-sm font-black text-black uppercase tracking-wider">
                                            {project.label} Planned Issue Type
                                          </span>
                                          <span
                                            className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${project.badgeClass}`}
                                          >
                                            {project.stats.total} Tickets
                                          </span>
                                        </div>

                                        <div className="w-full h-[180px]">
                                          {project.stats.issueTypeData.length === 0 ? (
                                            <div className="h-full flex items-center justify-center text-[10px] text-slate-400 font-black uppercase tracking-widest bg-slate-50 border border-dashed border-slate-200 rounded-2xl dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
                                              No issue types
                                            </div>
                                          ) : (
                                            <ResponsiveContainer
                                              width="100%"
                                              height="100%"
                                            >
                                              <PieChart>
                                                <Pie
                                                  data={project.stats.issueTypeData}
                                                  cx="50%"
                                                  cy="50%"
                                                  innerRadius={34}
                                                  outerRadius={58}
                                                  paddingAngle={4}
                                                  dataKey="value"
                                                  nameKey="name"
                                                  label={({ percent }) =>
                                                    (percent * 100).toFixed(0) + "%"
                                                  }
                                                  onClick={(data: any) => {
                                                    if (
                                                      data &&
                                                      data.issues &&
                                                      data.issues.length > 0
                                                    ) {
                                                      setStickyMetric({
                                                        month: `${qLabel} Planned (${project.label})`,
                                                        issues: data.issues,
                                                        type:
                                                          `${project.label} Planned Issue Type: ` +
                                                          data.name,
                                                      });
                                                    }
                                                  }}
                                                  className="cursor-pointer outline-none"
                                                >
                                                  {project.stats.issueTypeData.map(
                                                    (entry, index) => (
                                                      <Cell
                                                        key={`${project.id}-planned-type-cell-${index}`}
                                                        fill={entry.fill}
                                                      />
                                                    ),
                                                  )}
                                                </Pie>
                                                <Tooltip
                                                  content={(props: any) => {
                                                    if (
                                                      props.active &&
                                                      props.payload &&
                                                      props.payload.length
                                                    ) {
                                                      const data =
                                                        props.payload[0].payload;
                                                      return (
                                                        <div className="bg-slate-900 border border-slate-700 p-2 rounded-lg shadow-2xl text-slate-200 text-[10px]">
                                                          <p className="font-black uppercase tracking-widest text-slate-400 mb-0.5 dark:text-slate-300">
                                                            {data.name}
                                                          </p>
                                                          <p className="font-bold">
                                                            {data.value} Tickets (
                                                            {data.percentage}%
                                                            )
                                                          </p>
                                                        </div>
                                                      );
                                                    }
                                                    return null;
                                                  }}
                                                />
                                              </PieChart>
                                            </ResponsiveContainer>
                                          )}
                                        </div>

                                        {project.stats.issueTypeData.length > 0 && (
                                          <div className="flex flex-wrap gap-x-2 gap-y-1 justify-center mt-3 text-[9px] font-black text-slate-500 dark:text-slate-300">
                                            {project.stats.issueTypeData.map(
                                              (entry, idx) => (
                                                <button
                                                  key={`${project.id}-planned-type-leg-${idx}`}
                                                  onClick={() =>
                                                    setStickyMetric({
                                                      month: `${qLabel} Planned (${project.label})`,
                                                      issues: entry.issues,
                                                      type:
                                                        `${project.label} Planned Issue Type: ` +
                                                        entry.name,
                                                    })
                                                  }
                                                  className={`flex items-center gap-1 transition-colors cursor-pointer ${project.hoverClass}`}
                                                >
                                                  <span
                                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                                    style={{
                                                      backgroundColor: entry.fill,
                                                    }}
                                                  />
                                                  <span>
                                                    {entry.name} ({entry.value} / {entry.percentage}%)
                                                  </span>
                                                </button>
                                              ),
                                            )}
                                          </div>
                                        )}
                                      </div>

                                      <button
                                        onClick={() =>
                                          setStickyMetric({
                                            month: `${qLabel} Planned (${project.label})`,
                                            issues: project.stats.issues,
                                            type: `${project.label} Planned Tickets by Issue Type`,
                                          })
                                        }
                                        className="mt-4 w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-100 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all cursor-pointer dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200"
                                        disabled={project.stats.total === 0}
                                      >
                                        Explore {project.label} Types
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="w-full lg:w-[450px] shrink-0 bg-white rounded-[2.5rem] border border-blue-100 shadow-2xl p-10 flex flex-col items-center dark:bg-slate-900">
                              <div className="w-full flex items-center justify-between mb-10 pb-6 border-b border-slate-50">
                                <p className="text-base font-black text-black uppercase tracking-wider">
                                  Resolution Breakdown
                                </p>
                                <div className="px-3 py-1 bg-blue-600 text-white rounded-lg text-[9px] font-black uppercase tracking-widest shadow-lg shadow-blue-200 animate-pulse">
                                  Live Cluster
                                </div>
                              </div>

                              <div className="w-full h-[380px]">
                                <ResponsiveContainer width="100%" height={380}>
                                  <PieChart>
                                    <Pie
                                      data={plannedTicketsResolutionData}
                                      cx="50%"
                                      cy="45%"
                                      innerRadius={65}
                                      outerRadius={95}
                                      paddingAngle={8}
                                      dataKey="value"
                                      nameKey="name"
                                      label={({ percent }) =>
                                        (percent * 100).toFixed(0) + "%"
                                      }
                                      className="cursor-pointer outline-none"
                                      onClick={(data: any) =>
                                        setStickyMetric({
                                          month: "Linked Analytics",
                                          issues: data.issues,
                                          type: "Linked: " + data.name,
                                        })
                                      }
                                    >
                                      {plannedTicketsResolutionData.map(
                                        (_entry, index) => (
                                          <Cell
                                            key={"cell-link-global-" + index}
                                            fill={
                                              [
                                                "#3B82F6",
                                                "#10B981",
                                                "#F59E0B",
                                                "#EF4444",
                                                "#8B5CF6",
                                                "#EC4899",
                                                "#6366F1",
                                              ][index % 7]
                                            }
                                            strokeWidth={0}
                                            className="transition-all duration-500 hover:opacity-80"
                                          />
                                        ),
                                      )}
                                    </Pie>
                                    <Tooltip
                                      content={(props: any) => {
                                        if (
                                          props.active &&
                                          props.payload &&
                                          props.payload.length
                                        ) {
                                          const data = props.payload[0].payload;
                                          return (
                                            <div className="bg-slate-900 border border-slate-700 p-4 rounded-2xl shadow-2xl text-slate-200 min-w-[200px]">
                                              <div className="flex justify-between items-center mb-3">
                                                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest dark:text-slate-300">
                                                  {data.name}
                                                </p>
                                                <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                                              </div>
                                              <div className="flex items-center justify-between gap-6">
                                                <span className="text-lg font-black">
                                                  {data.value} Tickets
                                                </span>
                                                <span className="text-xs text-slate-400 font-bold dark:text-slate-300">
                                                  (
                                                  {(
                                                    (data.value /
                                                      plannedTicketsTotal) *
                                                    100
                                                  ).toFixed(1)}
                                                  %)
                                                </span>
                                              </div>
                                              <div className="mt-3 pt-3 border-t border-slate-800 text-[10px] text-blue-400 font-black italic tracking-wide">
                                                Explore Cluster IDs
                                              </div>
                                            </div>
                                          );
                                        }
                                        return null;
                                      }}
                                    />
                                    <Legend
                                      verticalAlign="bottom"
                                      align="center"
                                      iconType="circle"
                                      wrapperStyle={{
                                        paddingTop: "40px",
                                        fontSize: "10px",
                                        fontWeight: "900",
                                        textTransform: "uppercase",
                                        letterSpacing: "0.08em",
                                      }}
                                    />
                                  </PieChart>
                                </ResponsiveContainer>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                       {/* SECTION 6: TOTAL ACHIEVEMENTS {qLabel} */}
                    <div className="space-y-6">
                      <div className="border-b border-slate-150 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-base sm:text-lg md:text-xl font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-indigo-650 animate-pulse" />
                            Total {qLabel} tickets
                          </h4>
                          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-medium font-sans mt-1.5">
                            Combined delivery and performance dashboard representing consolidated planned baseline scope and unplanned infrastructure tracks.
                          </p>
                        </div>
                        <span className="self-start sm:self-auto px-3.5 py-1.5 bg-indigo-50 text-indigo-650 rounded-full text-xs font-black uppercase tracking-wider border border-indigo-150 italic">
                          Consolidated {qLabel} Scope
                        </span>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* {qLabel} Ticket Split Summary */}
                        <div className="bg-gradient-to-br from-indigo-50/40 to-slate-50/20 p-6 rounded-3xl border border-indigo-100/80 shadow-sm flex flex-col justify-between relative overflow-hidden group">
                           <div className="absolute top-0 right-0 p-8 opacity-[0.03] -mr-4 -mt-4 transition-transform group-hover:scale-110">
                            <Layers size={140} />
                          </div>
                          <div className="relative z-10 space-y-5">
                            <div>
                              <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest pl-0.5">Summary Metrics</span>
                              <h3 className="text-sm font-black text-slate-900 mt-1 uppercase tracking-tight dark:text-slate-50">{qLabel} Ticket Volume Split</h3>
                            </div>

                            <div className="space-y-3.5">
                              <div 
                                onClick={() => setStickyMetric({
                                  month: `${qLabel} Overall`,
                                  issues: currentAchievementsData.plannedCount || currentAchievementsData.unplannedCount 
                                    ? [...(linkedIssuesData || []), ...(isQ2Active ? (unplannedInfraIssues || []) : (unplannedInfraIssuesQ3 || []))] 
                                    : [],
                                  type: `All ${qLabel} Tickets Combined`
                                })}
                                className="bg-white hover:bg-slate-50 p-4 rounded-2xl border border-indigo-50 cursor-pointer shadow-sm transition-all hover:scale-[1.01] dark:bg-slate-900"
                              >
                                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1 dark:text-slate-300">Total {qLabel} tickets</p>
                                <div className="flex items-baseline justify-between">
                                  <span className="text-3xl font-black text-slate-800 dark:text-slate-100">{currentAchievementsData.totalCount}</span>
                                  <span className="text-[10px] font-black text-indigo-600 font-mono bg-indigo-50 px-2.5 py-1 rounded-lg">100% Volume</span>
                                </div>
                              </div>

                              <div 
                                onClick={() => setStickyMetric({
                                  month: `${qLabel} Planned`,
                                  issues: linkedIssuesData || [],
                                  type: `${qLabel} Baseline Planned Tickets`
                                })}
                                className="bg-white hover:bg-slate-50 p-4 rounded-2xl border border-emerald-50 cursor-pointer shadow-sm transition-all hover:scale-[1.01] dark:bg-slate-900"
                              >
                                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1 dark:text-slate-300">Baseline Planned scope</p>
                                <div className="flex items-baseline justify-between">
                                  <span className="text-3xl font-black text-slate-800 dark:text-slate-100">{currentAchievementsData.plannedCount}</span>
                                  <span className="text-[10px] font-black text-emerald-600 font-mono bg-emerald-50 px-2.5 py-1 rounded-lg">
                                    {currentAchievementsData.totalCount > 0 ? ((currentAchievementsData.plannedCount / currentAchievementsData.totalCount) * 100).toFixed(0) : 0}% Split
                                  </span>
                                </div>
                              </div>

                              <div 
                                onClick={() => setStickyMetric({
                                  month: `${qLabel} Unplanned`,
                                  issues: isQ2Active ? (unplannedInfraIssues || []) : (unplannedInfraIssuesQ3 || []),
                                  type: `${qLabel} Unplanned Infrastructure Tickets`
                                })}
                                className="bg-white hover:bg-slate-50 p-4 rounded-2xl border border-rose-50 cursor-pointer shadow-sm transition-all hover:scale-[1.01] dark:bg-slate-900"
                              >
                                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1 dark:text-slate-300">Unplanned Infrastructure</p>
                                <div className="flex items-baseline justify-between">
                                  <span className="text-3xl font-black text-slate-800 dark:text-slate-100">{currentAchievementsData.unplannedCount}</span>
                                  <span className="text-[10px] font-black text-rose-600 font-mono bg-rose-50 px-2.5 py-1 rounded-lg">
                                    {currentAchievementsData.totalCount > 0 ? ((currentAchievementsData.unplannedCount / currentAchievementsData.totalCount) * 100).toFixed(0) : 0}% Split
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Tickets by Resolution Chart */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between min-w-0 dark:bg-slate-900 dark:border-slate-700">
                          <div>
                            <div className="flex items-center justify-between mb-4 animate-in fade-in">
                              <span className="text-sm font-black text-slate-900 uppercase tracking-wider dark:text-slate-50">
                                Tickets by Resolution
                              </span>
                              <span className="text-[10px] font-black px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg border border-indigo-100">
                                {currentAchievementsData.resolutionData.length} Stages
                              </span>
                            </div>

                            <div className="w-full h-[190px]">
                              {currentAchievementsData.resolutionData.length === 0 ? (
                                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 font-bold text-xs gap-1 dark:text-slate-300">
                                  <span>📁</span>
                                  <span>No Resolution Data</span>
                                </div>
                              ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                  <PieChart>
                                    <Pie
                                      data={currentAchievementsData.resolutionData}
                                      cx="50%"
                                      cy="50%"
                                      innerRadius={45}
                                      outerRadius={70}
                                      paddingAngle={4}
                                      dataKey="value"
                                      nameKey="name"
                                      onClick={(data: any) => {
                                        if (data && data.issues && data.issues.length) {
                                          setStickyMetric({
                                            month: `${qLabel} Overall`,
                                            issues: data.issues,
                                            type: "Resolution: " + data.name,
                                          });
                                        }
                                      }}
                                      className="cursor-pointer outline-none"
                                    >
                                      {currentAchievementsData.resolutionData.map((entry, index) => (
                                        <Cell
                                          key={"cell-achievements-res-" + index}
                                          fill={entry.fill}
                                        />
                                      ))}
                                    </Pie>
                                    <Tooltip
                                      content={(props: any) => {
                                        if (props.active && props.payload && props.payload.length) {
                                          const data = props.payload[0].payload;
                                          const total = currentAchievementsData.totalCount;
                                          return (
                                            <div className="bg-slate-900 border border-slate-700 p-2.5 rounded-xl shadow-2xl text-slate-200 text-[10px]">
                                              <p className="uppercase tracking-widest text-slate-400 mb-1 font-black dark:text-slate-300">
                                                {data.name}
                                              </p>
                                              <div className="flex justify-between gap-6">
                                                <p className="font-bold">
                                                  {data.value} Tickets
                                                </p>
                                                <p className="text-indigo-400 font-black font-mono">
                                                  {((data.value / total) * 100).toFixed(1)}%
                                                </p>
                                              </div>
                                            </div>
                                          );
                                        }
                                        return null;
                                      }}
                                    />
                                  </PieChart>
                                </ResponsiveContainer>
                              )}
                            </div>

                            {/* Interactive Resolution legends */}
                            {currentAchievementsData.resolutionData.length > 0 && (
                              <div className="flex flex-wrap gap-x-2.5 gap-y-1.5 justify-center mt-2 max-h-[70px] overflow-y-auto scrollbar-none text-[9px] font-black text-slate-500 dark:text-slate-300">
                                {currentAchievementsData.resolutionData.map((entry, idx) => (
                                  <button
                                    key={"achievements-res-leg-" + idx}
                                    onClick={() =>
                                      setStickyMetric({
                                        month: `${qLabel} Overall`,
                                        issues: entry.issues || [],
                                        type: "Resolution: " + entry.name,
                                      })
                                    }
                                    className="flex items-center gap-1.5 hover:text-indigo-600 transition-colors cursor-pointer"
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: entry.fill }}
                                    />
                                    <span>
                                      {entry.name} ({entry.value})
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Tickets by Priority Chart */}
                        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between min-w-0 dark:bg-slate-900 dark:border-slate-700">
                          <div>
                            <div className="flex items-center justify-between mb-4">
                              <span className="text-sm font-black text-slate-900 uppercase tracking-wider dark:text-slate-50">
                                Tickets by Priority
                              </span>
                              <span className="text-[10px] font-black px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg border border-indigo-100">
                                {currentAchievementsData.priorityData.length} Levels
                              </span>
                            </div>

                            <div className="w-full h-[190px]">
                              {currentAchievementsData.priorityData.length === 0 ? (
                                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 font-bold text-xs gap-1 dark:text-slate-300">
                                  <span>📁</span>
                                  <span>No Priority Data</span>
                                </div>
                              ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                  <BarChart
                                    data={currentAchievementsData.priorityData}
                                    margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                                    onClick={(data: any) => {
                                      if (data && data.activePayload && data.activePayload.length) {
                                        const issueGroup = data.activePayload[0].payload;
                                        setStickyMetric({
                                          month: `${qLabel} Overall`,
                                          issues: issueGroup.issues || [],
                                          type: "Priority: " + issueGroup.name,
                                        });
                                      }
                                    }}
                                  >
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                                    <XAxis 
                                      dataKey="name" 
                                      axisLine={false} 
                                      tickLine={false} 
                                      tick={{ fill: '#64748B', fontSize: '9px', fontWeight: 'bold' }} 
                                    />
                                    <YAxis 
                                      axisLine={false} 
                                      tickLine={false} 
                                      tick={{ fill: '#64748B', fontSize: '9px', fontWeight: 'bold' }} 
                                      allowDecimals={false}
                                    />
                                    <Tooltip
                                      cursor={{ fill: '#F8FAFC' }}
                                      content={(props: any) => {
                                        if (props.active && props.payload && props.payload.length) {
                                          const data = props.payload[0].payload;
                                          return (
                                            <div className="bg-slate-900 border border-slate-700 p-2 text-slate-200 rounded-lg shadow-xl text-[10px]">
                                              <p className="font-bold uppercase tracking-wider text-slate-400 mb-0.5 dark:text-slate-300">{data.name}</p>
                                              <p className="font-black text-indigo-400 font-mono">{data.value} Tickets</p>
                                            </div>
                                          );
                                        }
                                        return null;
                                      }}
                                    />
                                    <Bar 
                                      dataKey="value" 
                                      radius={[6, 6, 0, 0]}
                                      className="cursor-pointer"
                                    >
                                      {currentAchievementsData.priorityData.map((entry, index) => (
                                        <Cell 
                                          key={`cell-achievements-priority-${index}`} 
                                          fill={entry.fill}
                                          className="cursor-pointer hover:opacity-80 transition-opacity"
                                          onClick={() => {
                                            setStickyMetric({
                                              month: `${qLabel} Overall`,
                                              issues: entry.issues || [],
                                              type: "Priority: " + entry.name,
                                            });
                                          }}
                                        />
                                      ))}
                                    </Bar>
                                  </BarChart>
                                </ResponsiveContainer>
                              )}
                            </div>

                            {/* Interactive Priority legends */}
                            {currentAchievementsData.priorityData.length > 0 && (
                              <div className="flex flex-wrap gap-x-2.5 gap-y-1.5 justify-center mt-2 max-h-[70px] overflow-y-auto scrollbar-none text-[9px] font-black text-slate-500 dark:text-slate-300">
                                {currentAchievementsData.priorityData.map((entry, idx) => (
                                  <button
                                    key={"achievements-pri-leg-" + idx}
                                    onClick={() =>
                                      setStickyMetric({
                                        month: `${qLabel} Overall`,
                                        issues: entry.issues || [],
                                        type: "Priority: " + entry.name,
                                      })
                                    }
                                    className="flex items-center gap-1.5 hover:text-indigo-650 transition-colors cursor-pointer"
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: entry.fill }}
                                    />
                                    <span>
                                      {entry.name} ({entry.value})
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Ticket Creation Trend (Planned vs Unplanned) */}
                      <div className="bg-white p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between mt-6 dark:bg-slate-900">
                        <div>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                            <div>
                              <h5 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                                Planned vs Unplanned Ticket Evolution
                              </h5>
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 font-sans mt-1">
                                Monthly ticket creation trend comparing baseline planned scope and unplanned infrastructure tracks.
                              </p>
                            </div>
                            <div className="flex gap-4 text-[10px] uppercase tracking-widest font-black self-start sm:self-auto">
                              <span className="flex items-center gap-1.5 text-emerald-600">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                Planned
                              </span>
                              <span className="flex items-center gap-1.5 text-rose-600">
                                <span className="w-2 h-2 rounded-full bg-rose-500" />
                                Unplanned
                              </span>
                            </div>
                          </div>

                          <div className="w-full h-[280px]">
                            {creationTrendData.length === 0 ? (
                              <div className="w-full h-full flex flex-col items-center justify-center text-slate-405 dark:text-slate-500 font-bold text-xs gap-1.5">
                                <span>📈</span>
                                <span>No Creation Date Data Found</span>
                              </div>
                            ) : (
                              <ResponsiveContainer width="100%" height="100%">
                                <AreaChart
                                  data={creationTrendData}
                                  margin={{ top: 10, right: 15, left: -25, bottom: 0 }}
                                >
                                  <defs>
                                    <linearGradient id="colorPlanned" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.15}/>
                                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.0}/>
                                    </linearGradient>
                                    <linearGradient id="colorUnplanned" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.15}/>
                                      <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.0}/>
                                    </linearGradient>
                                  </defs>
                                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" className="dark:stroke-slate-800/60" />
                                  <XAxis 
                                    dataKey="month" 
                                    axisLine={false} 
                                    tickLine={false} 
                                    tick={{ fill: '#64748B', fontSize: '10px', fontWeight: 'bold' }} 
                                  />
                                  <YAxis 
                                    axisLine={false} 
                                    tickLine={false} 
                                    tick={{ fill: '#64748B', fontSize: '10px', fontWeight: 'bold' }} 
                                    allowDecimals={false}
                                  />
                                  <Tooltip
                                    content={(props: any) => {
                                      if (props.active && props.payload && props.payload.length) {
                                        const data = props.payload[0].payload;
                                        return (
                                          <div className="bg-slate-900 border border-slate-700 p-3 rounded-2xl shadow-2xl text-slate-200 text-xs font-sans">
                                            <p className="uppercase tracking-widest text-slate-400 mb-2 font-black text-[10px] dark:text-slate-300">
                                              {data.month}
                                            </p>
                                            <div className="space-y-1.5 min-w-[140px]">
                                              <div className="flex justify-between items-center gap-4">
                                                <span className="flex items-center gap-1.5 font-bold text-emerald-400">
                                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                  Planned:
                                                </span>
                                                <span className="font-mono font-black">{data.planned}</span>
                                              </div>
                                              <div className="flex justify-between items-center gap-4">
                                                <span className="flex items-center gap-1.5 font-bold text-rose-400">
                                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                  Unplanned:
                                                </span>
                                                <span className="font-mono font-black">{data.unplanned}</span>
                                              </div>
                                              <div className="pt-2 border-t border-slate-800 text-[9px] text-slate-500 italic font-black leading-relaxed dark:text-slate-300">
                                                Use interactive pills below to pin lists
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      }
                                      return null;
                                    }}
                                  />
                                  <Area 
                                    type="monotone" 
                                    dataKey="planned" 
                                    name="Planned Baseline" 
                                    stroke="#10B981" 
                                    fillOpacity={1} 
                                    fill="url(#colorPlanned)" 
                                    strokeWidth={2.5}
                                  />
                                  <Area 
                                    type="monotone" 
                                    dataKey="unplanned" 
                                    name="Unplanned Infrastructure" 
                                    stroke="#F43F5E" 
                                    fillOpacity={1} 
                                    fill="url(#colorUnplanned)" 
                                    strokeWidth={2.5}
                                  />
                                </AreaChart>
                              </ResponsiveContainer>
                            )}
                          </div>


                        </div>
                      </div>
                    </div>

                    {/* SECTION 7: ACHIEVEMENTS BY SPRINT */}
                    <div className="space-y-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                      <div className="border-b border-slate-150 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-base sm:text-lg md:text-xl font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                            Achievements by sprint
                          </h4>
                          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-medium font-sans mt-1.5">
                            Granular achievement metrics filtered by targeted sprint, key components, and project fields.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col lg:flex-row gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 rounded-3xl shadow-sm items-end font-sans">
                        <div className="flex flex-col gap-2 flex-1 w-full">
                          <label className="text-[10px] font-black text-slate-400 border border-transparent uppercase tracking-widest pl-1 dark:text-slate-300">
                            Target Sprint
                          </label>
                          <select
                            value={selectedPiPlanningSprint}
                            onChange={(e) => setSelectedPiPlanningSprint(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-105 transition-all text-sm font-medium text-slate-700 dark:text-slate-300"
                          >
                            <option value="All">All Sprints</option>
                            {uniqueSprints.map((s) => (
                              <option key={s.id} value={s.name}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-col gap-2 flex-1 w-full">
                          <label className="text-[10px] font-black text-slate-400 border border-transparent uppercase tracking-widest pl-1 dark:text-slate-300">
                            Component Focus
                          </label>
                          <select
                            value={selectedPiPlanningComp}
                            onChange={(e) => setSelectedPiPlanningComp(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-105 transition-all text-sm font-medium text-slate-700 dark:text-slate-300"
                          >
                            <option value="All">All Components</option>
                            {PT_COMPONENTS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* ACHIEVEMENT CARD */}
                        <div
                          onClick={() => {
                            setStickyMetric({
                              month: selectedPiPlanningSprint === "All" ? "All Sprints" : selectedPiPlanningSprint,
                              issues: piPlanningSprintAchievedIssues,
                              type: `Achievements (${selectedPiPlanningComp === "All" ? "All Components" : selectedPiPlanningComp}) - projet_test`,
                            });
                          }}
                          className="bg-white dark:bg-slate-950 h-[64px] min-w-[220px] px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0 shadow-sm relative overflow-hidden group hover:border-emerald-500 hover:shadow-md cursor-pointer transition-all w-full lg:w-auto hover:-translate-y-0.5 duration-200 active:scale-95"
                          title="Click to view achieved tickets"
                        >
                          <div className="flex items-center gap-4">
                            <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500 opacity-20" />
                            <div className="w-12 h-12 relative shrink-0">
                              <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                  <Pie
                                    data={piPlanningSprintAchievementData.data}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={16}
                                    outerRadius={24}
                                    paddingAngle={0}
                                    dataKey="value"
                                    stroke="none"
                                    startAngle={90}
                                    endAngle={-270}
                                  >
                                    {piPlanningSprintAchievementData.data.map(
                                      (entry, index) => (
                                        <Cell
                                          key={`cell-${index}`}
                                          fill={entry.fill}
                                        />
                                      ),
                                    )}
                                  </Pie>
                                </PieChart>
                              </ResponsiveContainer>
                              <div className="absolute inset-0 flex items-center justify-center">
                                <span className="text-[10px] font-black text-slate-700 dark:text-slate-300">
                                  {piPlanningSprintAchievementData.percentage}%
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-col justify-center">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1 dark:text-slate-300">
                                Achievements (Click to View)
                              </span>
                              <div className="flex items-baseline gap-1">
                                <span className="text-lg font-black text-emerald-600 leading-none">
                                  {piPlanningSprintAchievementData.achieved}
                                </span>
                                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-300">
                                  / {piPlanningSprintAchievementData.total}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {piPlanningTab === "compare" && (() => {
                const comparison = q2Q3ComparisonData;
                const totalDelta = comparison.q3Totals.total - comparison.q2Totals.total;
                const plannedDelta = comparison.q3Totals.planned - comparison.q2Totals.planned;
                const unplannedDelta = comparison.q3Totals.unplanned - comparison.q2Totals.unplanned;
                const resolvedRateDelta = comparison.q3Totals.resolvedRate - comparison.q2Totals.resolvedRate;
                const rejectedRateDelta = comparison.q3Totals.rejectedRate - comparison.q2Totals.rejectedRate;
                const unplannedShareDelta = comparison.q3Totals.unplannedShare - comparison.q2Totals.unplannedShare;
                const formatDelta = (value: number) => `${value >= 0 ? "+" : ""}${value}`;
                const formatPctDelta = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(1)} pts`;
                const openComparisonIssues = (
                  issues: JiraIssue[],
                  type: string,
                  month = "Q2 vs Q3 Comparison",
                ) => {
                  setStickyMetric({ month, issues, type });
                };
                const metricBarData = comparison.metricComparison.map((metric) => ({
                  name: metric.label,
                  q2: metric.q2,
                  q3: metric.q3,
                  delta: metric.delta,
                  q2Issues: metric.q2Issues,
                  q3Issues: metric.q3Issues,
                }));
                const projectBarData = comparison.projectComparison.map((project) => ({
                  project: project.project,
                  q2Planned: project.q2Planned,
                  q3Planned: project.q3Planned,
                  q2Unplanned: project.q2Unplanned,
                  q3Unplanned: project.q3Unplanned,
                  q2Resolved: project.q2Resolved,
                  q3Resolved: project.q3Resolved,
                  q2Issues: project.q2Issues,
                  q3Issues: project.q3Issues,
                }));
                const rateData = [
                  {
                    name: "Resolved Rate",
                    q2: comparison.q2Totals.resolvedRate,
                    q3: comparison.q3Totals.resolvedRate,
                    delta: resolvedRateDelta,
                    favorable: resolvedRateDelta >= 0,
                  },
                  {
                    name: "Rejected Rate",
                    q2: comparison.q2Totals.rejectedRate,
                    q3: comparison.q3Totals.rejectedRate,
                    delta: rejectedRateDelta,
                    favorable: rejectedRateDelta <= 0,
                  },
                  {
                    name: "Unplanned Share",
                    q2: comparison.q2Totals.unplannedShare,
                    q3: comparison.q3Totals.unplannedShare,
                    delta: unplannedShareDelta,
                    favorable: unplannedShareDelta <= 0,
                  },
                ];
                const topIssueTypes = comparison.issueTypeComparison.slice(0, 8);
                const topResolutions = comparison.plannedResolutionComparison.slice(0, 8);
                const deltaToneClass = (isPositive: boolean) =>
                  isPositive
                    ? "bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20"
                    : "bg-rose-50 text-rose-700 border-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20";
                const insightToneClass = (tone: string) => {
                  switch (tone) {
                    case "emerald":
                      return "bg-emerald-50 border-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-300";
                    case "rose":
                      return "bg-rose-50 border-rose-100 text-rose-700 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-300";
                    case "amber":
                      return "bg-amber-50 border-amber-100 text-amber-700 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-300";
                    case "blue":
                      return "bg-blue-50 border-blue-100 text-blue-700 dark:bg-blue-500/10 dark:border-blue-500/20 dark:text-blue-300";
                    default:
                      return "bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300";
                  }
                };

                if (!comparison.hasAnyData) {
                  return (
                    <div className="flex flex-col items-center justify-center py-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm animate-in fade-in duration-300">
                      <div className="w-16 h-16 bg-blue-50/50 dark:bg-slate-800 text-blue-500 dark:text-blue-400 rounded-2xl flex items-center justify-center mb-4 border border-blue-100/30 dark:border-slate-700">
                        <BarChartIcon size={28} />
                      </div>
                      <h4 className="text-base font-bold text-slate-850 dark:text-slate-200 mb-1">
                        No Q2/Q3 comparison data available
                      </h4>
                      <p className="text-xs text-slate-450 dark:text-slate-500 max-w-md text-center font-medium">
                        Load PI planning tickets for Q2 and Q3 to populate comparative metrics, trends, and portfolio breakdowns.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="space-y-8 animate-in fade-in duration-300">
                    <div className="relative overflow-hidden rounded-[2rem] border border-blue-100 dark:border-slate-800 bg-gradient-to-br from-blue-950 via-blue-900 to-slate-950 text-white shadow-xl shadow-blue-950/10">
                      <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_top_right,_#60a5fa,_transparent_35%),radial-gradient(circle_at_bottom_left,_#22d3ee,_transparent_30%)]" />
                      <div className="relative z-10 p-6 md:p-8 lg:p-10 space-y-8">
                        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-6">
                          <div className="max-w-3xl">
                            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-black uppercase tracking-[0.2em] text-blue-100 mb-4">
                              <LineChartIcon size={14} />
                              Q2 vs Q3 PI Planning Comparison
                            </div>
                            <h3 className="text-3xl md:text-5xl font-black tracking-tight leading-tight">
                              Quarter-over-quarter delivery and quality shift
                            </h3>
                            <p className="mt-4 text-sm md:text-base text-blue-100/90 font-medium leading-relaxed">
                              Compare planned scope, created and resolved volume, regression pressure, rejection quality gates, and PT portfolio movement with clickable issue drilldowns.
                            </p>
                          </div>
                          <div className="grid grid-cols-3 gap-3 min-w-full xl:min-w-[430px]">
                            <button
                              type="button"
                              onClick={() => openComparisonIssues(comparison.q2Issues, "Q2 Total Comparison Scope", "Q2")}
                              className="rounded-2xl bg-white/10 border border-white/15 p-4 text-left hover:bg-white/15 transition-all active:scale-[0.98]"
                            >
                              <span className="block text-[10px] uppercase tracking-widest font-black text-blue-200">Q2 Scope</span>
                              <span className="block text-3xl font-black mt-1">{comparison.q2Totals.total}</span>
                              <span className="block text-[10px] text-blue-100/80 mt-1">planned + unplanned</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openComparisonIssues(comparison.q3Issues, "Q3 Total Comparison Scope", "Q3")}
                              className="rounded-2xl bg-white/10 border border-white/15 p-4 text-left hover:bg-white/15 transition-all active:scale-[0.98]"
                            >
                              <span className="block text-[10px] uppercase tracking-widest font-black text-cyan-200">Q3 Scope</span>
                              <span className="block text-3xl font-black mt-1">{comparison.q3Totals.total}</span>
                              <span className="block text-[10px] text-blue-100/80 mt-1">planned + unplanned</span>
                            </button>
                            <div className="rounded-2xl bg-white text-slate-900 p-4 shadow-lg shadow-black/10 dark:bg-slate-900 dark:text-slate-50">
                              <span className="block text-[10px] uppercase tracking-widest font-black text-slate-400 dark:text-slate-300">Delta</span>
                              <span className={cn("flex items-center gap-1 text-3xl font-black mt-1", totalDelta >= 0 ? "text-blue-700" : "text-emerald-700")}>
                                {formatDelta(totalDelta)}
                                <ArrowDown size={20} className={cn("transition-transform", totalDelta >= 0 ? "rotate-180" : "")} />
                              </span>
                              <span className="block text-[10px] text-slate-500 mt-1 dark:text-slate-300">Q3 compared to Q2</span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {rateData.map((rate) => (
                            <div key={rate.name} className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-sm">
                              <div className="flex items-center justify-between gap-3 mb-3">
                                <span className="text-[10px] font-black uppercase tracking-widest text-blue-100">{rate.name}</span>
                                <span className={cn("px-2 py-1 rounded-full text-[10px] font-black border", rate.favorable ? "bg-emerald-400/15 text-emerald-100 border-emerald-300/20" : "bg-rose-400/15 text-rose-100 border-rose-300/20")}>
                                  {formatPctDelta(rate.delta)}
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <span className="text-[10px] text-blue-200 font-bold">Q2</span>
                                  <div className="text-2xl font-black">{rate.q2}%</div>
                                </div>
                                <div>
                                  <span className="text-[10px] text-cyan-200 font-bold">Q3</span>
                                  <div className="text-2xl font-black">{rate.q3}%</div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                      {comparison.headlineCards.map((metric) => {
                        const countByProject = (issues: JiraIssue[]) => {
                          let tef = 0, hope = 0, cip = 0;
                          (issues || []).forEach((i) => {
                            if (i.key.startsWith("PT-")) tef++;
                          });
                          return { tef, hope: 0, cip: 0 };
                        };
                        const q2Proj = countByProject(metric.q2Issues);
                        const q3Proj = countByProject(metric.q3Issues);
                        const q2Total = q2Proj.tef + q2Proj.hope + q2Proj.cip;
                        const q3Total = q3Proj.tef + q3Proj.hope + q3Proj.cip;
                        const pct = (v: number, t: number) => t > 0 ? ` (${((v / t) * 100).toFixed(0)}%)` : "";
                        return (
                        <div key={metric.id} className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm hover:shadow-md transition-all group">
                          <div className="flex items-start justify-between gap-4 mb-5">
                            <div>
                              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1 dark:text-slate-300">{metric.status}</p>
                              <h4 className="text-lg font-black text-slate-800 dark:text-slate-100">{metric.label}</h4>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{metric.description}</p>
                            </div>
                            <span className={cn("px-3 py-1.5 rounded-full text-[10px] font-black border whitespace-nowrap", deltaToneClass(metric.isPositive))}>
                              {formatDelta(metric.delta)} ({metric.deltaPercent}%)
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => openComparisonIssues(metric.q2Issues, `Q2 ${metric.label}`, "Q2")}
                              className="rounded-2xl bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 p-4 text-left hover:border-blue-400 transition-all active:scale-[0.98]"
                            >
                              <span className="text-[10px] uppercase tracking-widest font-black text-blue-500">Q2</span>
                              <span className="block text-3xl font-black text-blue-700 dark:text-blue-300 mt-1">{metric.q2}</span>
                              <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-bold">
                                <span className="text-blue-600">PT: {q2Proj.tef}{pct(q2Proj.tef, q2Total)}</span>
                              </div>
                              {metric.id === "regression" && q2Total > 0 && (
                                <span className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold text-blue-600/60 hover:text-blue-600 transition-colors cursor-pointer" onClick={(e) => { e.stopPropagation(); setPiPlanningTab("q2"); }}>
                                  → View Q2 Metrics
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openComparisonIssues(metric.q3Issues, `Q3 ${metric.label}`, "Q3")}
                              className="rounded-2xl bg-cyan-50 dark:bg-cyan-500/10 border border-cyan-100 dark:border-cyan-500/20 p-4 text-left hover:border-cyan-400 transition-all active:scale-[0.98]"
                            >
                              <span className="text-[10px] uppercase tracking-widest font-black text-cyan-500">Q3</span>
                              <span className="block text-3xl font-black text-cyan-700 dark:text-cyan-300 mt-1">{metric.q3}</span>
                              <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-bold">
                                <span className="text-blue-600">PT: {q3Proj.tef}{pct(q3Proj.tef, q3Total)}</span>
                              </div>
                              {(metric.id === "regression" || metric.id === "rejected") && q3Total > 0 && (
                                <span className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold text-cyan-600/60 hover:text-cyan-600 transition-colors cursor-pointer" onClick={(e) => { e.stopPropagation(); setPiPlanningTab("q3"); }}>
                                  → View Q3 Metrics
                                </span>
                              )}
                            </button>
                          </div>
                          <div className="mt-3 h-20 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={[
                                { name: 'PT', Q2: q2Proj.tef, Q3: q3Proj.tef },
                              ]} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0 0 0 / 0.06)" />
                                <XAxis dataKey="name" tick={{ fontSize: 9, fontWeight: 700 }} axisLine={false} tickLine={false} />
                                <YAxis hide />
                                <Tooltip
                                  contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid oklch(0 0 0 / 0.1)', boxShadow: '0 2px 8px oklch(0 0 0 / 0.08)' }}
                                  formatter={(value: number) => [value, 'Issues']}
                                />
                                <Legend iconType="circle" wrapperStyle={{ fontSize: 9, fontWeight: 700 }} />
                                <Bar dataKey="Q2" fill="#3b82f6" radius={[3, 3, 0, 0]} maxBarSize={16} />
                                <Bar dataKey="Q3" fill="#06b6d4" radius={[3, 3, 0, 0]} maxBarSize={16} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                      <div className="xl:col-span-7 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                          <div>
                            <h4 className="text-lg font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                              <LineChartIcon size={20} className="text-blue-500" />
                              Created workload trend
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">Month-by-month total, planned, and unplanned movement for Q2 and Q3.</p>
                          </div>
                          <div className="flex items-center gap-3 text-[10px] font-black uppercase tracking-widest">
                            <span className="flex items-center gap-1 text-blue-600"><span className="w-2 h-2 rounded-full bg-blue-500" />Q2</span>
                            <span className="flex items-center gap-1 text-cyan-600"><span className="w-2 h-2 rounded-full bg-cyan-500" />Q3</span>
                          </div>
                        </div>
                        <div className="h-[340px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart
                              data={comparison.trendData}
                              margin={{ top: 10, right: 20, left: -10, bottom: 10 }}
                              onClick={(data: any) => {
                                const payload = data?.activePayload?.[0]?.payload;
                                if (payload) {
                                  openComparisonIssues(
                                    [...(payload.q2Issues || []), ...(payload.q3Issues || [])],
                                    `${payload.period} Q2/Q3 Trend Tickets`,
                                    `${payload.q2Label} vs ${payload.q3Label}`,
                                  );
                                }
                              }}
                            >
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                              <XAxis dataKey="period" tick={{ fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} />
                              <YAxis allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} />
                              <Tooltip
                                content={(props: any) => {
                                  const payload = props?.payload || [];
                                  const row = payload[0]?.payload;
                                  if (!props?.active || !row) return null;
                                  return (
                                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-4 min-w-[220px]">
                                      <p className="text-xs font-black text-slate-800 dark:text-slate-100 mb-2">{row.q2Label} vs {row.q3Label}</p>
                                      <div className="space-y-1 text-xs font-bold">
                                        <div className="flex justify-between gap-6 text-blue-600"><span>Q2 total</span><span>{row.q2Total}</span></div>
                                        <div className="flex justify-between gap-6 text-cyan-600"><span>Q3 total</span><span>{row.q3Total}</span></div>
                                        <div className="flex justify-between gap-6 text-slate-500 dark:text-slate-300"><span>Delta</span><span>{formatDelta(row.delta)}</span></div>
                                      </div>
                                    </div>
                                  );
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: 11, fontWeight: 800 }} />
                              <Line type="monotone" dataKey="q2Total" name="Q2 Total" stroke="#2563EB" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 7 }} />
                              <Line type="monotone" dataKey="q3Total" name="Q3 Total" stroke="#06B6D4" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 7 }} />
                              <Line type="monotone" dataKey="q2Unplanned" name="Q2 Unplanned" stroke="#F59E0B" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                              <Line type="monotone" dataKey="q3Unplanned" name="Q3 Unplanned" stroke="#F97316" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      <div className="xl:col-span-5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
                        <div className="flex items-center justify-between gap-3 mb-6">
                          <div>
                            <h4 className="text-lg font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                              <BarChartIcon size={20} className="text-indigo-500" />
                              Scope mix summary
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">Planned vs unplanned quarter split.</p>
                          </div>
                        </div>
                        <div className="space-y-4">
                          <div className="grid grid-cols-2 gap-4">
                            <button type="button" onClick={() => openComparisonIssues(comparison.q2Issues, "Q2 Total Scope", "Q2")} className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-blue-50 dark:bg-blue-500/10 p-5 text-left hover:border-blue-400 transition-all">
                              <span className="text-[10px] font-black uppercase tracking-widest text-blue-500">Q2 Total</span>
                              <span className="block text-4xl font-black text-blue-700 dark:text-blue-300 mt-1">{comparison.q2Totals.total}</span>
                              <span className="text-xs font-bold text-blue-500/80">{comparison.q2Totals.planned} planned · {comparison.q2Totals.unplanned} unplanned</span>
                            </button>
                            <button type="button" onClick={() => openComparisonIssues(comparison.q3Issues, "Q3 Total Scope", "Q3")} className="rounded-2xl border border-cyan-100 dark:border-cyan-500/20 bg-cyan-50 dark:bg-cyan-500/10 p-5 text-left hover:border-cyan-400 transition-all">
                              <span className="text-[10px] font-black uppercase tracking-widest text-cyan-500">Q3 Total</span>
                              <span className="block text-4xl font-black text-cyan-700 dark:text-cyan-300 mt-1">{comparison.q3Totals.total}</span>
                              <span className="text-xs font-bold text-cyan-500/80">{comparison.q3Totals.planned} planned · {comparison.q3Totals.unplanned} unplanned</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-3 text-xs font-bold">
                            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-4">
                              <span className="block text-[10px] uppercase tracking-widest text-slate-400 font-black dark:text-slate-300">Planned delta</span>
                              <span className={cn("text-2xl font-black", plannedDelta >= 0 ? "text-blue-600" : "text-slate-500 dark:text-slate-300")}>{formatDelta(plannedDelta)}</span>
                            </div>
                            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-4">
                              <span className="block text-[10px] uppercase tracking-widest text-slate-400 font-black dark:text-slate-300">Unplanned delta</span>
                              <span className={cn("text-2xl font-black", unplannedDelta <= 0 ? "text-emerald-600" : "text-rose-600")}>{formatDelta(unplannedDelta)}</span>
                            </div>
                          </div>
                          <div className="h-[170px]">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={[{ name: "Q2", planned: comparison.q2Totals.planned, unplanned: comparison.q2Totals.unplanned }, { name: "Q3", planned: comparison.q3Totals.planned, unplanned: comparison.q3Totals.unplanned }]} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                <XAxis dataKey="name" tick={{ fontSize: 11, fontWeight: 800 }} axisLine={false} tickLine={false} />
                                <YAxis allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} />
                                <Tooltip />
                                <Legend wrapperStyle={{ fontSize: 11, fontWeight: 800 }} />
                                <Bar dataKey="planned" name="Planned" stackId="scope" fill="#3B82F6" radius={[8, 8, 0, 0]} />
                                <Bar dataKey="unplanned" name="Unplanned" stackId="scope" fill="#F97316" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                          <div>
                            <h4 className="text-lg font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                              <BarChartIcon size={20} className="text-blue-500" />
                              Main metric comparison
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">Grouped Q2/Q3 bars for all PI planning signals.</p>
                          </div>
                        </div>
                        <div className="h-[420px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={metricBarData} margin={{ top: 10, right: 12, left: -15, bottom: 80 }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                              <XAxis dataKey="name" interval={0} angle={-35} textAnchor="end" tick={{ fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} />
                              <YAxis allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} />
                              <Tooltip cursor={{ fill: "rgba(148, 163, 184, 0.12)" }} />
                              <Legend wrapperStyle={{ fontSize: 11, fontWeight: 800 }} />
                              <Bar dataKey="q2" name="Q2" fill="#2563EB" radius={[8, 8, 0, 0]} onClick={(data: any) => openComparisonIssues(data?.payload?.q2Issues || [], `Q2 ${data?.payload?.name || "Metric"}`, "Q2")} />
                              <Bar dataKey="q3" name="Q3" fill="#06B6D4" radius={[8, 8, 0, 0]} onClick={(data: any) => openComparisonIssues(data?.payload?.q3Issues || [], `Q3 ${data?.payload?.name || "Metric"}`, "Q3")} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                          <div>
                            <h4 className="text-lg font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                              <Layers size={20} className="text-cyan-500" />
                              PT portfolio stack
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">Stacked planned, unplanned, and resolved movement per project/team.</p>
                          </div>
                        </div>
                        <div className="h-[420px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={projectBarData} margin={{ top: 10, right: 12, left: -15, bottom: 10 }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                              <XAxis dataKey="project" tick={{ fontSize: 12, fontWeight: 900 }} axisLine={false} tickLine={false} />
                              <YAxis allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} />
                              <Tooltip cursor={{ fill: "rgba(148, 163, 184, 0.12)" }} />
                              <Legend wrapperStyle={{ fontSize: 11, fontWeight: 800 }} />
                              <Bar dataKey="q2Planned" name="Q2 Planned" stackId="q2" fill="#93C5FD" radius={[8, 8, 0, 0]} onClick={(data: any) => openComparisonIssues(data?.payload?.q2Issues || [], `${data?.payload?.project || "Project"} Q2 Tickets`, "Q2")} />
                              <Bar dataKey="q2Unplanned" name="Q2 Unplanned" stackId="q2" fill="#FDBA74" onClick={(data: any) => openComparisonIssues(data?.payload?.q2Issues || [], `${data?.payload?.project || "Project"} Q2 Tickets`, "Q2")} />
                              <Bar dataKey="q2Resolved" name="Q2 Resolved" stackId="q2" fill="#86EFAC" onClick={(data: any) => openComparisonIssues(data?.payload?.q2Issues || [], `${data?.payload?.project || "Project"} Q2 Tickets`, "Q2")} />
                              <Bar dataKey="q3Planned" name="Q3 Planned" stackId="q3" fill="#06B6D4" radius={[8, 8, 0, 0]} onClick={(data: any) => openComparisonIssues(data?.payload?.q3Issues || [], `${data?.payload?.project || "Project"} Q3 Tickets`, "Q3")} />
                              <Bar dataKey="q3Unplanned" name="Q3 Unplanned" stackId="q3" fill="#F97316" onClick={(data: any) => openComparisonIssues(data?.payload?.q3Issues || [], `${data?.payload?.project || "Project"} Q3 Tickets`, "Q3")} />
                              <Bar dataKey="q3Resolved" name="Q3 Resolved" stackId="q3" fill="#10B981" onClick={(data: any) => openComparisonIssues(data?.payload?.q3Issues || [], `${data?.payload?.project || "Project"} Q3 Tickets`, "Q3")} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
                        <div className="flex items-center justify-between gap-3 mb-6">
                          <div>
                            <h4 className="text-lg font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                              <Tag size={20} className="text-violet-500" />
                              Planned issue-type distribution
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">Top planned-ticket issue types with Q2/Q3 shares.</p>
                          </div>
                        </div>
                        {topIssueTypes.length === 0 ? (
                          <div className="h-[320px] flex items-center justify-center text-xs font-bold text-slate-400 dark:text-slate-300">No planned issue-type data available.</div>
                        ) : (
                          <div className="space-y-5">
                            <div className="h-[280px] w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={topIssueTypes} margin={{ top: 10, right: 12, left: -15, bottom: 55 }}>
                                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                  <XAxis dataKey="name" interval={0} angle={-25} textAnchor="end" tick={{ fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} />
                                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} />
                                  <Tooltip />
                                  <Legend wrapperStyle={{ fontSize: 11, fontWeight: 800 }} />
                                  <Bar dataKey="q2" name="Q2" fill="#7C3AED" radius={[8, 8, 0, 0]} onClick={(data: any) => openComparisonIssues(data?.payload?.q2Issues || [], `Q2 ${data?.payload?.name || "Issue Type"} Planned Tickets`, "Q2")} />
                                  <Bar dataKey="q3" name="Q3" fill="#06B6D4" radius={[8, 8, 0, 0]} onClick={(data: any) => openComparisonIssues(data?.payload?.q3Issues || [], `Q3 ${data?.payload?.name || "Issue Type"} Planned Tickets`, "Q3")} />
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                              {topIssueTypes.map((entry) => (
                                <button key={entry.name} type="button" onClick={() => openComparisonIssues(entry.q3Issues, `Q3 ${entry.name} Planned Tickets`, "Q3")} className="w-full grid grid-cols-[1fr_auto] gap-3 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 p-3 text-left hover:border-violet-300 transition-all">
                                  <span className="min-w-0">
                                    <span className="block text-xs font-black text-slate-700 dark:text-slate-200 truncate">{entry.name}</span>
                                    <span className="block text-[10px] font-bold text-slate-400 dark:text-slate-300">Q2 {entry.q2Percent}% · Q3 {entry.q3Percent}%</span>
                                  </span>
                                  <span className="text-xs font-black text-slate-600 dark:text-slate-300">{entry.q2} → {entry.q3}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
                        <div className="flex items-center justify-between gap-3 mb-6">
                          <div>
                            <h4 className="text-lg font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                              <CheckCircle2 size={20} className="text-emerald-500" />
                              Planned resolution distribution
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">Outcome mix for planned tickets across both quarters.</p>
                          </div>
                        </div>
                        {topResolutions.length === 0 ? (
                          <div className="h-[320px] flex items-center justify-center text-xs font-bold text-slate-400 dark:text-slate-300">No planned resolution data available.</div>
                        ) : (
                          <div className="space-y-5">
                            <div className="h-[280px] w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={topResolutions} margin={{ top: 10, right: 12, left: -15, bottom: 55 }}>
                                  <defs>
                                    <linearGradient id="q2ResolutionGradient" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
                                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                                    </linearGradient>
                                    <linearGradient id="q3ResolutionGradient" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                                    </linearGradient>
                                  </defs>
                                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                  <XAxis dataKey="name" interval={0} angle={-25} textAnchor="end" tick={{ fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} />
                                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} />
                                  <Tooltip />
                                  <Legend wrapperStyle={{ fontSize: 11, fontWeight: 800 }} />
                                  <Area type="monotone" dataKey="q2" name="Q2" stroke="#2563EB" fill="url(#q2ResolutionGradient)" strokeWidth={3} />
                                  <Area type="monotone" dataKey="q3" name="Q3" stroke="#10B981" fill="url(#q3ResolutionGradient)" strokeWidth={3} />
                                </AreaChart>
                              </ResponsiveContainer>
                            </div>
                            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                              {topResolutions.map((entry) => (
                                <button key={entry.name} type="button" onClick={() => openComparisonIssues(entry.q3Issues, `Q3 ${entry.name} Planned Tickets`, "Q3")} className="w-full grid grid-cols-[1fr_auto] gap-3 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 p-3 text-left hover:border-emerald-300 transition-all">
                                  <span className="min-w-0">
                                    <span className="block text-xs font-black text-slate-700 dark:text-slate-200 truncate">{entry.name}</span>
                                    <span className="block text-[10px] font-bold text-slate-400 dark:text-slate-300">Q2 {entry.q2Percent}% · Q3 {entry.q3Percent}%</span>
                                  </span>
                                  <span className="text-xs font-black text-slate-600 dark:text-slate-300">{entry.q2} → {entry.q3}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                      {comparison.projectComparison.map((project) => (
                        <div key={project.project} className={cn("rounded-3xl border bg-gradient-to-br p-6 shadow-sm", project.softClass)}>
                          <div className="flex items-start justify-between gap-4 mb-6">
                            <div>
                              <p className="text-[10px] font-black uppercase tracking-widest opacity-70">Project / team</p>
                              <h4 className="text-3xl font-black mt-1">{project.project}</h4>
                            </div>
                            <span className={cn("px-3 py-1.5 rounded-full text-[10px] font-black border bg-white/70", project.totalDelta >= 0 ? "border-blue-100 text-blue-700" : "border-emerald-100 text-emerald-700")}>
                              {formatDelta(project.totalDelta)} ({project.totalDeltaPercent}%)
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-3 mb-5">
                            <button type="button" onClick={() => openComparisonIssues(project.q2Issues, `${project.project} Q2 Comparison Scope`, "Q2")} className="rounded-2xl bg-white/70 border border-white/80 p-4 text-left hover:bg-white transition-all">
                              <span className="text-[10px] font-black uppercase tracking-widest opacity-60">Q2 Total</span>
                              <span className="block text-3xl font-black mt-1">{project.q2Total}</span>
                            </button>
                            <button type="button" onClick={() => openComparisonIssues(project.q3Issues, `${project.project} Q3 Comparison Scope`, "Q3")} className="rounded-2xl bg-white/70 border border-white/80 p-4 text-left hover:bg-white transition-all">
                              <span className="text-[10px] font-black uppercase tracking-widest opacity-60">Q3 Total</span>
                              <span className="block text-3xl font-black mt-1">{project.q3Total}</span>
                            </button>
                          </div>
                          <div className="space-y-3 text-xs font-bold">
                            <div className="grid grid-cols-[1fr_auto] gap-2"><span>Planned tickets</span><span>{project.q2Planned} → {project.q3Planned}</span></div>
                            <div className="grid grid-cols-[1fr_auto] gap-2"><span>Unplanned infra</span><span>{project.q2Unplanned} → {project.q3Unplanned}</span></div>
                            <div className="grid grid-cols-[1fr_auto] gap-2"><span>Resolved / done</span><span>{project.q2Resolved} → {project.q3Resolved}</span></div>
                            <div className="grid grid-cols-[1fr_auto] gap-2"><span>Rejected</span><span>{project.q2Rejected} → {project.q3Rejected}</span></div>
                            <div className="grid grid-cols-[1fr_auto] gap-2"><span>Confirmed regression</span><span>{project.q2Regression} → {project.q3Regression}</span></div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                        <div>
                          <h4 className="text-lg font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                            <BrainCircuit size={20} className="text-blue-500" />
                            Comparative insights
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">Auto-generated readouts explain where Q3 improved or declined against Q2.</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
                        {comparison.insights.map((insight) => (
                          <button
                            key={insight.title}
                            type="button"
                            onClick={() => openComparisonIssues(insight.issues, insight.type)}
                            className={cn("rounded-2xl border p-4 text-left hover:shadow-md transition-all active:scale-[0.98]", insightToneClass(insight.tone))}
                          >
                            <div className="flex items-center gap-2 mb-3">
                              {insight.tone === "emerald" ? <CheckCircle2 size={16} /> : insight.tone === "rose" ? <AlertTriangle size={16} /> : <ArrowRight size={16} />}
                              <span className="text-[10px] font-black uppercase tracking-widest">Insight</span>
                            </div>
                            <h5 className="text-sm font-black leading-snug mb-2">{insight.title}</h5>
                            <p className="text-xs font-medium leading-relaxed opacity-85">{insight.description}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

                {piPlanningTab === "q4" && (
                  <div className="flex flex-col items-center justify-center py-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm animate-in fade-in duration-300">
                    <div className="w-16 h-16 bg-blue-50/50 dark:bg-slate-800 text-blue-500 dark:text-blue-400 rounded-2xl flex items-center justify-center mb-4 border border-blue-100/30 dark:border-slate-700">
                      <Calendar size={28} />
                    </div>
                    <h4 className="text-base font-bold text-slate-850 dark:text-slate-200 mb-1">
                      Q4 Metrics
                    </h4>
                    <p className="text-xs text-slate-450 dark:text-slate-500 max-w-xs text-center font-medium">
                      Keep Q4 metrics empty for the moment.
                    </p>
                  </div>
                )}
              </div>
            )}

            {view === "pi_planning_analysis" && (
            <PiPlanningAnalysis
              piPlanningCustomIssues={piPlanningCustomIssuesActive}
              piPlanningItRegressionIssues={piPlanningItRegressionIssuesActive}
              piPlanningMtfRegressionIssues={piPlanningMtfRegressionIssuesActive}
              piPlanningHwIssues={piPlanningHwIssuesActive}
              piPlanningRdIssues={piPlanningRdIssuesActive}
              piPlanningAndiSdkIssues={piPlanningAndiSdkIssuesActive}
              issueFeedback={issueFeedback}
              updateFeedbackForIssue={(issueId, updates) =>
                setIssueFeedback((prev) => ({
                  ...prev,
                  [issueId]: {
                    ...(prev[issueId] || {
                      notes: [],
                      isBlocked: false,
                      history: [],
                    }),
                    ...updates,
                  },
                }))
              }
              isLoading={isLoading}
              isDarkTheme={isDarkMode}
            />
            )}

            {view === "rejection_analysis" && (
              <RejectionAnalysis
                piPlanningRejectedIssues={piPlanningRejectedIssuesActive}
                piPlanningRejectedIssuesQ3={piPlanningRejectedIssuesQ3}
                issueFeedback={issueFeedback}
                updateFeedbackForIssue={(issueId, updates) =>
                  setIssueFeedback((prev) => ({
                    ...prev,
                    [issueId]: {
                      ...(prev[issueId] || {
                        notes: [],
                        isBlocked: false,
                        history: [],
                      }),
                      ...updates,
                    },
                  }))
                }
                isLoading={isLoadingPiRejectedActive}
                isDarkTheme={isDarkMode}
              />
            )}

            {view === "sprints_analysis" && (
              <SprintsAnalysis
                allIssues={
                  allIssues.length > 0
                    ? allIssues
                    : piPlanningTotalCreatedIssuesActive
                }
                uniqueSprints={uniqueSprints}
                issueFeedback={issueFeedback}
                updateFeedbackForIssue={(issueId, updates) =>
                  setIssueFeedback((prev) => ({
                    ...prev,
                    [issueId]: {
                      ...(prev[issueId] || {
                        notes: [],
                        isBlocked: false,
                        history: [],
                      }),
                      ...updates,
                    },
                  }))
                }
                isLoading={isLoading || isLoadingPiTotalCreatedActive}
                q2PlannedIssues={isQ2Active ? (linkedIssuesDataQ2 || []) : (linkedIssuesDataQ3 || [])}
                q2UnplannedIssues={unplannedInfraIssuesActive}
                isDarkTheme={isDarkMode}
              />
            )}

            {view === "sprint_explorer" && (
              <div
                className={cn(
                  "grid grid-cols-1 gap-6 items-start transition-all duration-500",
                  showProposals ? "xl:grid-cols-[1fr_400px]" : "grid-cols-1",
                )}
              >
                <div className="space-y-6 min-w-0">
                  {/* Header + KPIs */}
                  <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 p-6 shadow-sm dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/30">
                    <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-indigo-400/10 blur-3xl" />
                    <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                      <div className="space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400">
                          Sprint workspace
                        </p>
                        <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                          Sprint Explorer
                        </h2>
                        <p className="max-w-xl text-sm font-medium text-slate-600 dark:text-slate-300">
                          Parcourez, filtrez et suivez les tickets du sprint — feedback, blocages et actions au même endroit.
                        </p>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {filteredExplorerIssues.length} ticket
                          {filteredExplorerIssues.length !== 1 ? "s" : ""} affiché
                          {filteredExplorerIssues.length !== 1 ? "s" : ""}
                          {selectedSprint !== "All" ? ` · ${selectedSprint}` : ""}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex min-w-[200px] items-center gap-4 rounded-2xl border border-emerald-200/80 bg-white/80 px-4 py-3 shadow-sm backdrop-blur dark:border-emerald-800/50 dark:bg-slate-950/60">
                          <div className="relative h-12 w-12 shrink-0">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={explorerAchievementData.data}
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={16}
                                  outerRadius={24}
                                  paddingAngle={0}
                                  dataKey="value"
                                  stroke="none"
                                  startAngle={90}
                                  endAngle={-270}
                                >
                                  {explorerAchievementData.data.map(
                                    (entry, index) => (
                                      <Cell
                                        key={`cell-${index}`}
                                        fill={entry.fill}
                                      />
                                    ),
                                  )}
                                </Pie>
                              </PieChart>
                            </ResponsiveContainer>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-[10px] font-black text-slate-800 dark:text-slate-100">
                                {explorerAchievementData.percentage}%
                              </span>
                            </div>
                          </div>
                          <div>
                            <span className="text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                              Tickets done
                            </span>
                            <div className="flex items-baseline gap-1">
                              <span className="text-xl font-black text-emerald-600">
                                {explorerAchievementData.achieved}
                              </span>
                              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                / {explorerAchievementData.total}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex min-w-[200px] items-center gap-4 rounded-2xl border border-indigo-200/80 bg-white/80 px-4 py-3 shadow-sm backdrop-blur dark:border-indigo-800/50 dark:bg-slate-950/60">
                          <div className="relative h-12 w-12 shrink-0">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={explorerAchievementData.spData}
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={16}
                                  outerRadius={24}
                                  paddingAngle={0}
                                  dataKey="value"
                                  stroke="none"
                                  startAngle={90}
                                  endAngle={-270}
                                >
                                  {explorerAchievementData.spData.map(
                                    (entry, index) => (
                                      <Cell
                                        key={`sp-${index}`}
                                        fill={entry.fill}
                                      />
                                    ),
                                  )}
                                </Pie>
                              </PieChart>
                            </ResponsiveContainer>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-[10px] font-black text-slate-800 dark:text-slate-100">
                                {explorerAchievementData.percentageSP}%
                              </span>
                            </div>
                          </div>
                          <div>
                            <span className="text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                              Story points
                            </span>
                            <div className="flex items-baseline gap-1">
                              <span className="text-xl font-black text-indigo-600">
                                {explorerAchievementData.achievedSP}
                              </span>
                              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                / {explorerAchievementData.totalSP} SP
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Scope filters */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <div className="mb-3 flex items-center gap-2">
                      <Filter size={14} className="text-indigo-500" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                        Scope
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div className="flex flex-col gap-1.5">
                        <label className="pl-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                          Target Sprint
                        </label>
                        <select
                          value={selectedSprint}
                          onChange={(e) => setSelectedSprint(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 outline-none transition focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="All">All Sprints</option>
                          {uniqueSprints.map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="pl-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                          Component Focus
                        </label>
                        <select
                          value={selectedExplorerComp}
                          onChange={(e) =>
                            setSelectedExplorerComp(e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 outline-none transition focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="All">All Components</option>
                          {PT_COMPONENTS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="pl-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                          Project Field
                        </label>
                        <select
                          value={selectedExplorerProjectField}
                          onChange={(e) =>
                            setSelectedExplorerProjectField(e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 outline-none transition focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="All">All Projects</option>
                          {uniqueExplorerProjectFields.map((val) => (
                            <option key={val} value={val}>
                              {val}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Column filters + ticket cards */}
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                      <div className="mb-3 flex items-center gap-2">
                        <Search size={14} className="text-slate-500" />
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                          Filters
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <div className="flex flex-col gap-1.5">
                          <span className="pl-0.5 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                            Key
                          </span>
                          <input
                            type="text"
                            placeholder="PT-…"
                            value={explorerColumnFilters.key}
                            onChange={(e) =>
                              setExplorerColumnFilters((prev) => ({
                                ...prev,
                                key: e.target.value,
                              }))
                            }
                            className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <span className="pl-0.5 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                            Summary
                          </span>
                          <input
                            type="text"
                            placeholder="Search summary…"
                            value={explorerColumnFilters.summary}
                            onChange={(e) =>
                              setExplorerColumnFilters((prev) => ({
                                ...prev,
                                summary: e.target.value,
                              }))
                            }
                            className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 outline-none placeholder:text-slate-400 focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <span className="pl-0.5 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                            Blocked
                          </span>
                          <select
                            value={explorerColumnFilters.isBlocked}
                            onChange={(e) =>
                              setExplorerColumnFilters((prev) => ({
                                ...prev,
                                isBlocked: e.target.value,
                              }))
                            }
                            className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          >
                            <option value="All">All</option>
                            <option value="Blocked">Blocked only</option>
                            <option value="Not Blocked">Not blocked</option>
                          </select>
                        </div>
                        <MultiSelectFilter
                          label="Status"
                          options={
                            Array.from(
                              new Set(
                                baseExplorerIssues
                                  .map((i) => i.fields.status?.name)
                                  .filter(Boolean),
                              ),
                            ).sort() as string[]
                          }
                          selected={explorerColumnFilters.status}
                          onChange={(vals) =>
                            setExplorerColumnFilters((prev) => ({
                              ...prev,
                              status: vals,
                            }))
                          }
                        />
                        <MultiSelectFilter
                          label="Priority"
                          options={
                            Array.from(
                              new Set(
                                baseExplorerIssues
                                  .map((i) => i.fields.priority?.name)
                                  .filter(Boolean),
                              ),
                            ).sort() as string[]
                          }
                          selected={explorerColumnFilters.priority}
                          onChange={(vals) =>
                            setExplorerColumnFilters((prev) => ({
                              ...prev,
                              priority: vals,
                            }))
                          }
                        />
                        <MultiSelectFilter
                          label="Assignee"
                          options={
                            Array.from(
                              new Set(
                                baseExplorerIssues.map(
                                  (i) =>
                                    i.fields.assignee?.displayName ||
                                    "Unassigned",
                                ),
                              ),
                            ).sort() as string[]
                          }
                          selected={explorerColumnFilters.assignee}
                          onChange={(vals) =>
                            setExplorerColumnFilters((prev) => ({
                              ...prev,
                              assignee: vals,
                            }))
                          }
                        />
                        <MultiSelectFilter
                          label="Estimate"
                          options={
                            Array.from(
                              new Set(
                                baseExplorerIssues.map((i) =>
                                  (
                                    i.fields.customfield_10508 ||
                                    i.fields.customfield_10016 ||
                                    i.fields.customfield_10008 ||
                                    i.fields.customfield_10106 ||
                                    "-"
                                  ).toString(),
                                ),
                              ),
                            ).sort() as string[]
                          }
                          selected={explorerColumnFilters.estimate}
                          onChange={(vals) =>
                            setExplorerColumnFilters((prev) => ({
                              ...prev,
                              estimate: vals,
                            }))
                          }
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      {filteredExplorerIssues.length > 0 ? (
                        filteredExplorerIssues.map((issue) => (
                          <IssueExplorerRow
                            key={issue.id}
                            issue={issue}
                            feedback={
                              issueFeedback[issue.id] || {
                                notes: [],
                                isBlocked: false,
                              }
                            }
                            updateFeedback={(updates) =>
                              setIssueFeedback((prev) => ({
                                ...prev,
                                [issue.id]: {
                                  ...(prev[issue.id] || {
                                    notes: [],
                                    isBlocked: false,
                                  }),
                                  ...updates,
                                },
                              }))
                            }
                            jiraUrl={config.url}
                            q2Labels={Q2_LABELS}
                            onMoveBacklog={(id, comment) =>
                              onMoveIssue(id, null, comment)
                            }
                            isDarkTheme={isDarkMode}
                          />
                        ))
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-600 dark:bg-slate-900">
                          <Search
                            size={28}
                            className="mx-auto mb-3 text-slate-300 dark:text-slate-600"
                          />
                          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                            Aucun ticket pour cette sélection
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Modifiez le sprint, le composant ou les filtres.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Proposals Side Panel */}
                <AnimatePresence>
                  {showProposals && (
                    <motion.div
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 20 }}
                      className="flex flex-col gap-4 sticky top-6 self-start w-full"
                    >
                      <div className="bg-white rounded-3xl border border-orange-200 shadow-xl overflow-hidden flex flex-col max-h-[calc(100vh-120px)] dark:bg-slate-900">
                        <div className="px-6 py-4 border-b border-orange-100 bg-orange-50/30 flex items-center justify-between shrink-0">
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-orange-100 text-orange-600 rounded-xl">
                              <Archive size={18} />
                            </div>
                            <div className="flex flex-col">
                              <h2 className="text-sm font-black text-slate-700 uppercase tracking-wider dark:text-slate-200">
                                Backlog Proposals
                              </h2>
                              <span className="text-[9px] font-bold text-orange-500 uppercase tracking-widest">
                                {selectedExplorerComp === "All"
                                  ? "Focus: All Components"
                                  : `Focus: ${selectedExplorerComp}`}
                              </span>
                            </div>
                          </div>
                          <button
                            onClick={() => setShowProposals(false)}
                            className="p-1.5 hover:bg-orange-100 rounded-lg text-orange-400 transition-colors"
                          >
                            <X size={16} />
                          </button>
                        </div>

                        <div className="p-4 bg-orange-50/20 border-b border-orange-50 shadow-inner">
                          <div className="flex items-center gap-2">
                            <Filter size={12} className="text-orange-400" />
                            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest dark:text-slate-300">
                              {selectedSprint === "All"
                                ? "Select target to pull tickets"
                                : `Pulling into ${selectedSprint}`}
                            </span>
                          </div>
                        </div>

                        <div className="overflow-y-auto flex-1 custom-scrollbar">
                          {backlogCandidates.length > 0 ? (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                              {backlogCandidates.map((issue) => {
                                return (
                                  <div
                                    key={issue.id}
                                    className="p-4 hover:bg-slate-50 transition-all group"
                                  >
                                    <div className="flex items-start justify-between gap-2 mb-1">
                                      <div className="flex items-center gap-2">
                                        <a
                                          href={getJiraLink(
                                            config?.url || "",
                                            issue.key,
                                          )}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[10px] font-mono font-bold text-orange-600 hover:underline"
                                        >
                                          {issue.key}
                                        </a>
                                        <div className="flex gap-1">
                                          <span
                                            className={cn(
                                              "text-[8px] font-black uppercase px-1.5 py-0.5 rounded",
                                              issue.fields.priority?.name ===
                                                "Highest"
                                                ? "bg-red-100 text-red-600"
                                                : issue.fields.priority
                                                      ?.name === "High"
                                                  ? "bg-orange-100 text-orange-600"
                                                  : "bg-slate-100 text-slate-500 dark:text-slate-300",
                                            )}
                                          >
                                            {issue.fields.priority?.name}
                                          </span>
                                          <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 uppercase dark:text-slate-300">
                                            {issue.fields.issuetype?.name}
                                          </span>
                                        </div>
                                      </div>
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-100/50">
                                        {issue.fields.status?.name}
                                      </span>
                                    </div>

                                    <p className="text-[11px] font-medium text-slate-700 leading-snug mb-3 line-clamp-2 dark:text-slate-200">
                                      {issue.fields.summary}
                                    </p>

                                    <div className="flex flex-col gap-2 mb-4">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">
                                          Assignee
                                        </span>
                                        <select
                                          className="text-[10px] bg-white border border-slate-200 rounded px-2 py-0.5 outline-none focus:border-blue-400 transition-all dark:bg-slate-900 dark:border-slate-700"
                                          value={
                                            issue.fields.assignee?.accountId ||
                                            issue.fields.assignee?.name ||
                                            issue.fields.assignee
                                              ?.displayName ||
                                            "unassigned"
                                          }
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            if (val === "unassigned") {
                                              updateIssue(config, issue.id, {
                                                fields: { assignee: null },
                                              });
                                              setAllIssues((prev) =>
                                                prev.map((i) =>
                                                  i.id === issue.id
                                                    ? {
                                                        ...i,
                                                        fields: {
                                                          ...i.fields,
                                                          assignee: null,
                                                        },
                                                      }
                                                    : i,
                                                ),
                                              );
                                            } else {
                                              const selected =
                                                availableAssignees.find(
                                                  (a) =>
                                                    (a.accountId ||
                                                      a.name ||
                                                      a.displayName) === val,
                                                );
                                              if (selected) {
                                                const updateData: any = {};
                                                if (selected.accountId)
                                                  updateData.accountId =
                                                    selected.accountId;
                                                else if (selected.name)
                                                  updateData.name =
                                                    selected.name;
                                                else
                                                  updateData.name =
                                                    selected.displayName;

                                                updateIssue(config, issue.id, {
                                                  fields: {
                                                    assignee: updateData,
                                                  },
                                                });
                                                setAllIssues((prev) =>
                                                  prev.map((i) =>
                                                    i.id === issue.id
                                                      ? {
                                                          ...i,
                                                          fields: {
                                                            ...i.fields,
                                                            assignee: selected,
                                                          },
                                                        }
                                                      : i,
                                                  ),
                                                );
                                              }
                                            }
                                          }}
                                        >
                                          <option value="unassigned">
                                            Unassigned
                                          </option>
                                          {availableAssignees.map((a) => {
                                            const id =
                                              a.accountId ||
                                              a.name ||
                                              a.displayName;
                                            return (
                                              <option
                                                key={`${issue.id}-assignee-${id}`}
                                                value={id}
                                              >
                                                {a.displayName}
                                              </option>
                                            );
                                          })}
                                        </select>
                                      </div>
                                      <div className="flex items-center gap-2 px-2 py-1 bg-slate-50 rounded-lg border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                                        {issue.fields.assignee?.avatarUrls?.[
                                          "16x16"
                                        ] ? (
                                          <img
                                            src={
                                              issue.fields.assignee.avatarUrls[
                                                "16x16"
                                              ]
                                            }
                                            alt=""
                                            className="w-4 h-4 rounded-full"
                                          />
                                        ) : (
                                          <div className="w-4 h-4 rounded-full bg-slate-200" />
                                        )}
                                        <span className="text-[10px] font-bold text-slate-600 truncate dark:text-slate-300">
                                          {issue.fields.assignee?.displayName ||
                                            "Unassigned"}
                                        </span>
                                      </div>
                                    </div>

                                    <button
                                      disabled={selectedSprint === "All"}
                                      onClick={() => {
                                        const targetSprintId =
                                          uniqueSprints.find(
                                            (s) => s.name === selectedSprint,
                                          )?.id;
                                        if (targetSprintId) {
                                          onMoveIssue(issue.id, targetSprintId);
                                        }
                                      }}
                                      className={cn(
                                        "w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                                        selectedSprint === "All"
                                          ? "bg-slate-50 text-slate-300 border border-slate-100 cursor-not-allowed dark:bg-slate-900 dark:border-slate-800"
                                          : "bg-blue-600 text-white hover:bg-blue-700 shadow-md shadow-blue-100",
                                      )}
                                    >
                                      {selectedSprint === "All"
                                        ? "Select Sprint First"
                                        : "Pull into Target"}
                                      {selectedSprint !== "All" && (
                                        <ArrowRight size={12} />
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="px-6 py-12 text-center">
                              <Archive
                                size={24}
                                className="mx-auto text-slate-200 mb-2"
                              />
                              <p className="text-xs font-medium text-slate-400 dark:text-slate-300">
                                No more candidates in backlog
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {view === "sprint_planning" && (
              <SprintPlanning
                allIssues={allIssues}
                uniqueSprints={uniqueSprints}
                components={PT_COMPONENTS}
                issueFeedback={issueFeedback}
                setIssueFeedback={setIssueFeedback}
                onMoveIssue={onMoveIssue}
                onAssignIssue={onAssignIssue}
                jiraUrl={config?.url || ""}
                selectedSprint={sprintPlanningSprint}
                setSelectedSprint={setSprintPlanningSprint}
                selectedComp={sprintPlanningComp}
                setSelectedComp={setSprintPlanningComp}
                selectedAssignees={sprintPlanningAssignees}
                setSelectedAssignees={setSprintPlanningAssignees}
              />
            )}
            {view === "ai_assistant" && (
              <div className="flex-1 min-h-[520px] overflow-hidden">
                <ChatAssistant
                  allIssues={
                    allIssues.length > 0
                      ? allIssues
                      : [
                          ...piPlanningCustomIssuesActive,
                          ...piPlanningItRegressionIssuesActive,
                          ...piPlanningMtfRegressionIssuesActive,
                          ...piPlanningRejectedIssuesActive,
                          ...piPlanningTotalCreatedIssuesActive,
                        ]
                  }
                />
              </div>
            )}
            {view === "qwen_analysis" && (
              <QwenAnalysis
                allIssues={
                  allIssues.length > 0
                    ? allIssues
                    : [
                        ...piPlanningCustomIssuesActive,
                        ...piPlanningItRegressionIssuesActive,
                        ...piPlanningMtfRegressionIssuesActive,
                        ...piPlanningRejectedIssuesActive,
                        ...piPlanningTotalCreatedIssuesActive,
                      ]
                }
                uniqueSprints={uniqueSprints}
                jiraConfig={config}
                onBusyChange={(busy) => {
                  aiBusyRef.current = busy;
                }}
                onAnalysisApplied={(updates) => {
                  setIssueFeedback((prev) => {
                    const next = { ...prev };
                    Object.keys(updates).forEach((id) => {
                      next[id] = {
                        ...(next[id] || { notes: [], isBlocked: false, history: [] }),
                        ...updates[id],
                      };
                    });
                    return next;
                  });
                }}
              />
            )}

            {view === "settings" && (
              <div className="max-w-2xl mx-auto py-12">
                <Card title="Connection Settings">
                  <div className="space-y-4">
                    <div>
                      <label className="text-sm font-medium mb-1 block">
                        Jira Base URL
                      </label>
                      <input
                        type="text"
                        value={config.url}
                        onChange={(e) =>
                          setConfig({ ...config, url: e.target.value })
                        }
                        className="w-full p-2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-1 block">
                        Email Address
                      </label>
                      <input
                        type="email"
                        value={config.email}
                        onChange={(e) =>
                          setConfig({ ...config, email: e.target.value })
                        }
                        className="w-full p-2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-1 block">
                        API Access Token
                      </label>
                      <input
                        type="password"
                        value={config.token}
                        onChange={(e) =>
                          setConfig({ ...config, token: e.target.value })
                        }
                        className="w-full p-2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="pt-4 flex gap-3">
                      <button
                        onClick={fetchData}
                        className="flex-1 py-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 transition-colors"
                      >
                        Reconnect & Refresh
                      </button>
                      <button
                        onClick={() => {
                          localStorage.removeItem("jira_config");
                          setConfig(null);
                        }}
                        className="flex-1 py-2 border border-red-500 text-red-500 rounded-lg font-bold hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors"
                      >
                        Clear Credentials
                      </button>
                    </div>
                  </div>
                </Card>
              </div>
            )}
          </section>
        </div>
      </main>
      {config && (
        <ChatBubble
          allIssues={
            allIssues.length > 0
              ? allIssues
              : [
                  ...piPlanningCustomIssuesActive,
                  ...piPlanningItRegressionIssuesActive,
                  ...piPlanningMtfRegressionIssuesActive,
                  ...piPlanningRejectedIssuesActive,
                  ...piPlanningTotalCreatedIssuesActive,
                ]
          }
        />
      )}
    </div>
  );
}

function SidebarItem({
  active,
  onClick,
  icon: Icon,
  label,
  expanded,
}: {
  active: boolean;
  onClick: () => void;
  icon: any;
  label: string;
  expanded: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 group relative",
        active
          ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20"
          : "text-slate-400 hover:text-white hover:bg-slate-800 dark:text-slate-300",
      )}
    >
      <Icon
        size={18}
        className={cn(active ? "text-white" : "group-hover:text-white")}
      />
      <AnimatePresence>
        {expanded && (
          <motion.span
            initial={{ opacity: 0, x: -5 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -5 }}
            className="text-sm font-medium whitespace-nowrap"
          >
            {label}
          </motion.span>
        )}
      </AnimatePresence>
      {!expanded && (
        <div className="absolute left-[calc(100%+10px)] top-1/2 -translate-y-1/2 px-2 py-1 bg-slate-900 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-[100] border border-slate-700">
          {label}
        </div>
      )}
    </button>
  );
}

function SetupView({ onFinish }: { onFinish: (c: JiraConfig) => void }) {
  const [url] = useState("https://qwen-test.atlassian.net");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<
    "idle" | "testing" | "success" | "error"
  >("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleConnect = async () => {
    setStatus("testing");
    setErrorMessage(null);
    try {
      await testConnection({ url, email, token });
      setStatus("success");

      // Admin user check
        const adminUsers = ["ahleeemdabbous3"];
        const role: "admin" | "user" = adminUsers.includes(
        email.split("@")[0].toLowerCase(),
      )
        ? "admin"
        : "user";

      setTimeout(() => onFinish({ url, email, token, role }), 1000);
    } catch (e: any) {
      console.error(e);
      setStatus("error");
      setErrorMessage(
        e.error ||
          e.details ||
          "Connection check failed. Please verify credentials.",
      );
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-10 shadow-2xl overflow-hidden relative"
      >
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-600" />

        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-xl shadow-blue-600/20">
            <Shield className="text-white" size={32} />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">
            Connect to INFRA FlowGuard
          </h2>
          <p className="text-zinc-500 text-sm dark:text-zinc-300"></p>
        </div>

        <div className="space-y-6">
          <div className="space-y-2">
            <div className="flex justify-between items-center px-1">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest dark:text-zinc-300">
                Username
              </label>
            </div>
            <input
              className="w-full h-14 bg-zinc-800 border border-zinc-700 rounded-2xl px-5 text-white outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 transition-all placeholder:text-zinc-600"
              placeholder="Username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest px-1 dark:text-zinc-300">
              Password
            </label>
            <input
              type="password"
              className="w-full h-14 bg-zinc-800 border border-zinc-700 rounded-2xl px-5 text-white outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 transition-all placeholder:text-zinc-600"
              placeholder="Enter password..."
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>

          {errorMessage && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 bg-red-900/20 border border-red-500/50 rounded-xl text-xs text-red-400"
            >
              {errorMessage}
            </motion.div>
          )}

          <button
            disabled={status === "testing" || !token || !email}
            onClick={handleConnect}
            className={cn(
              "w-full h-14 rounded-2xl font-bold flex items-center justify-center gap-3 transition-all transform active:scale-95 shadow-lg",
              status === "testing"
                ? "bg-zinc-800 text-zinc-500 dark:text-zinc-300"
                : status === "error"
                  ? "bg-red-600 text-white shadow-red-600/20"
                  : status === "success"
                    ? "bg-emerald-600 text-white shadow-emerald-600/20"
                    : "bg-blue-600 text-white hover:bg-blue-700 shadow-blue-600/30",
            )}
          >
            {status === "testing" && (
              <RefreshCw className="animate-spin" size={20} />
            )}
            {status === "success" && <CheckCircle2 size={22} />}
            {status === "error" && <XCircle size={22} />}

            <span>
              {status === "testing"
                ? "Testing Link..."
                : status === "success"
                  ? "Authenticated!"
                  : status === "error"
                    ? "Connection Failed"
                    : "Connect"}
            </span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
