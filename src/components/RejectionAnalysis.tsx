import React, { useState, useMemo } from "react";
import { 
  ClipboardList, Search, Filter, RefreshCw, CheckCircle, Clock, 
  ExternalLink, BarChart3, Edit3, ArrowUpRight, HelpCircle, AlertTriangle, Play,
  Download
} from "lucide-react";
import * as XLSX from "xlsx";
import { JiraIssue } from "../types/jira";
import { TicketAnalysis } from "./TicketAnalysis";

interface RejectionAnalysisProps {
  piPlanningRejectedIssues: JiraIssue[];
  piPlanningRejectedIssuesQ3: JiraIssue[];
  issueFeedback: Record<string, any>;
  updateFeedbackForIssue: (issueId: string, updates: any) => void;
  isLoading: boolean;
}

export const RejectionAnalysis: React.FC<RejectionAnalysisProps> = ({
  piPlanningRejectedIssues = [],
  piPlanningRejectedIssuesQ3 = [],
  issueFeedback = {},
  updateFeedbackForIssue,
  isLoading = false,
}) => {
  // Local UI filters state
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProject, setSelectedProject] = useState<"All" | "TEF" | "HOPE" | "CIP">("All");
  const [selectedResolution, setSelectedResolution] = useState<string>("All");
  const [selectedStatus, setSelectedStatus] = useState<string>("All");
  const [selectedBugLabel, setSelectedBugLabel] = useState<string>("All");
  const [activeQuarter, setActiveQuarter] = useState<"Q2" | "Q3" | "Q4">("Q2");

  // Helper to extract BUG Labels from customfield_11300
  const getBugLabels = (issue: JiraIssue): string[] => {
    if (!issue || !issue.fields) return [];
    const val = issue.fields.customfield_11300;
    if (!val) return [];
    if (Array.isArray(val)) {
      return val.map((item: any) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') return item.value || item.name || '';
        return '';
      }).filter(Boolean);
    }
    if (typeof val === 'string') return [val];
    if (typeof val === 'object') {
      const name = val.value || val.name || '';
      return name ? [name] : [];
    }
    return [];
  };
  
  // Track currently active ticket for the Analysis Workspace Modal
  const [analyzingTicket, setAnalyzingTicket] = useState<{ id: string; key: string } | null>(null);

  // Helper to retrieve saved Jira Config URL for direct linking
  const getJiraConfigUrl = (): string => {
    try {
      const saved = localStorage.getItem("jira_config");
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed.url || "";
      }
    } catch (e) {
      // Ignore
    }
    return "";
  };
  
  const jiraBaseUrl = getJiraConfigUrl();

  // 1. Unify all rejection tickets into a single structured list
  const consolidatedTickets = useMemo(() => {
    const list: Array<{
      issue: JiraIssue;
      resolution: string;
      project: "TEF" | "HOPE" | "CIP" | string;
    }> = [];

    piPlanningRejectedIssues.forEach((issue) => {
      if (!issue || !issue.key) return;
      
      let project = "TEF";
      if (issue.key.startsWith("HOPE-")) project = "HOPE";
      else if (issue.key.startsWith("CIP-")) project = "CIP";
      else project = issue.key.split("-")[0] || "TEF";

      list.push({
        issue,
        resolution: issue.fields.resolution?.name || "Unresolved/Other",
        project,
      });
    });

    const seen = new Set<string>();
    return list.filter((item) => {
      if (seen.has(item.issue.id)) return false;
      seen.add(item.issue.id);
      return true;
    });
  }, [piPlanningRejectedIssues]);

  // Q3 rejection consolidated
  const consolidatedTicketsQ3 = useMemo(() => {
    const list: Array<{
      issue: JiraIssue;
      resolution: string;
      project: "TEF" | "HOPE" | "CIP" | string;
    }> = [];

    piPlanningRejectedIssuesQ3.forEach((issue) => {
      if (!issue || !issue.key) return;
      
      let project = "TEF";
      if (issue.key.startsWith("HOPE-")) project = "HOPE";
      else if (issue.key.startsWith("CIP-")) project = "CIP";
      else project = issue.key.split("-")[0] || "TEF";

      list.push({
        issue,
        resolution: issue.fields.resolution?.name || "Unresolved/Other",
        project,
      });
    });

    const seen = new Set<string>();
    return list.filter((item) => {
      if (seen.has(item.issue.id)) return false;
      seen.add(item.issue.id);
      return true;
    });
  }, [piPlanningRejectedIssuesQ3]);

  const activeConsolidated = activeQuarter === "Q2" ? consolidatedTickets : consolidatedTicketsQ3;

  // Extract all unique BUG Labels available from activeConsolidated
  const availableBugLabels = useMemo(() => {
    const labels = new Set<string>();
    activeConsolidated.forEach(({ issue }) => {
      getBugLabels(issue).forEach((lbl) => {
        if (lbl && lbl.trim()) {
          labels.add(lbl.trim());
        }
      });
    });
    return Array.from(labels).sort();
  }, [activeConsolidated]);

  // Try to find if ticket is already analyzed and what root cause/action plans it has
  const getTicketAnalysisData = (issueId: string) => {
    const feedback = issueFeedback[issueId] || {};
    
    // Check if there is active inputs or history log
    const hasHistory = feedback.history && feedback.history.length > 0;
    
    const rootCause = feedback.rootCause?.trim() 
      ? feedback.rootCause 
      : (hasHistory ? feedback.history[0].rootCause : "");
      
    const actionPlan = feedback.actionPlan?.trim() 
      ? feedback.actionPlan 
      : (hasHistory ? feedback.history[0].actionPlan : "");
      
    const rawStatus = feedback.actionStatus 
      ? feedback.actionStatus 
      : (hasHistory ? feedback.history[0].actionStatus : "not_yet");

    // Normalize for rejection analysis: only 'not_yet' and 'qual_proceed'
    let status = "not_yet";
    if (
      rawStatus === "qual_proceed" || 
      rawStatus === "Qual Proceed" || 
      rawStatus === "implemented" || 
      rawStatus === "accepted by Quality team" || 
      rawStatus === "ongoing" || 
      rawStatus === "rejected by Quality team"
    ) {
      status = "qual_proceed";
    }

    const username = feedback.rootCauseLastSavedBy || (hasHistory ? feedback.history[0].username : "");

    const isAnalysed = !!(rootCause || actionPlan || hasHistory);

    return { rootCause, actionPlan, status, isAnalysed, hasHistory, username };
  };

  const handleExportExcel = () => {
    // 1. Prepare data
    const data = filteredTickets.map(({ issue, resolution, project }) => {
      const { rootCause, actionPlan, status, username } = getTicketAnalysisData(issue.id);
      
      let analysisStatus = status === "qual_proceed" ? "Qual Proceed" : "not yet";
      const bugLabelsStr = getBugLabels(issue).join(", ");

      return {
        "Key": issue.key,
        "Project": project,
        "Resolution Category": resolution,
        "BUG Label": bugLabelsStr,
        "Ticket Summary": issue.fields.summary || "",
        "Jira Status": issue.fields.status?.name || "",
        "Assignee": issue.fields.assignee?.displayName || "Unassigned",
        "Priority": issue.fields.priority?.name || "",
        "Created Date": issue.fields.created ? new Date(issue.fields.created).toLocaleDateString() : "",
        "Updated Date": issue.fields.updated ? new Date(issue.fields.updated).toLocaleDateString() : "",
        "Root Cause Details": rootCause || "",
        "Action Plan & Prevention Details": actionPlan || "",
        "Diagnostic Status": analysisStatus,
        "Analyzed By": username || ""
      };
    });

    // 2. Create worksheet
    const worksheet = XLSX.utils.json_to_sheet(data);

    // 3. Set column widths
    const colWidths = [
      { wch: 12 }, // Key
      { wch: 10 }, // Project
      { wch: 22 }, // Resolution Category
      { wch: 22 }, // BUG Label
      { wch: 40 }, // Ticket Summary
      { wch: 15 }, // Jira Status
      { wch: 12 }, // Assignee
      { wch: 12 }, // Priority
      { wch: 15 }, // Created Date
      { wch: 15 }, // Updated Date
      { wch: 45 }, // Root Cause Details
      { wch: 45 }, // Action Plan & Prevention Details
      { wch: 20 }, // Diagnostic Status
      { wch: 15 }  // Analyzed By
    ];
    worksheet["!cols"] = colWidths;

    // 4. Create workbook
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Rejection Analysis");

    // 5. Write and download file
    XLSX.writeFile(workbook, `Rejection_Analysis_${activeQuarter}_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  // 2. Apply Filters
  const filteredTickets = useMemo(() => {
    return activeConsolidated.filter((item) => {
      const { issue, resolution, project } = item;
      const { rootCause, actionPlan, status, isAnalysed } = getTicketAnalysisData(issue.id);

      // Search match
      const lowerSearch = searchTerm.toLowerCase();
      const matchesSearch = !searchTerm.trim() || 
        issue.key.toLowerCase().includes(lowerSearch) ||
        issue.fields.summary.toLowerCase().includes(lowerSearch) ||
        rootCause.toLowerCase().includes(lowerSearch) ||
        actionPlan.toLowerCase().includes(lowerSearch);

      // Project match
      const matchesProject = selectedProject === "All" || project === selectedProject;

      // Resolution match
      const matchesResolution = selectedResolution === "All" || resolution === selectedResolution;

      // Status match
      let matchesStatus = true;
      if (selectedStatus !== "All") {
        if (selectedStatus === "analysed") {
          matchesStatus = isAnalysed;
        } else if (selectedStatus === "not_analysed") {
          matchesStatus = !isAnalysed;
        } else {
          const normSelStatus = (selectedStatus === "qual_proceed" || selectedStatus === "implemented" || selectedStatus === "ongoing") ? "qual_proceed" : "not_yet";
          matchesStatus = status === normSelStatus;
        }
      }

      // BUG Label match
      let matchesBugLabel = true;
      if (selectedBugLabel !== "All") {
        const labels = getBugLabels(issue);
        matchesBugLabel = labels.includes(selectedBugLabel);
      }

      return matchesSearch && matchesProject && matchesResolution && matchesStatus && matchesBugLabel;
    });
  }, [activeConsolidated, searchTerm, selectedProject, selectedResolution, selectedStatus, selectedBugLabel, issueFeedback]);

  // 3. Compute KPI aggregations
  const stats = useMemo(() => {
    let totalCount = activeConsolidated.length;
    let analysedCount = 0;
    let qualProceedCount = 0;
    let tefCount = 0;
    let hopeCount = 0;
    let cipCount = 0;

    activeConsolidated.forEach((item) => {
      const { isAnalysed, status } = getTicketAnalysisData(item.issue.id);
      if (isAnalysed) analysedCount++;
      if (status === "qual_proceed") qualProceedCount++;

      if (item.project === "TEF") tefCount++;
      else if (item.project === "HOPE") hopeCount++;
      else if (item.project === "CIP") cipCount++;
    });

    const percentAnalysed = totalCount > 0 ? Math.round((analysedCount / totalCount) * 100) : 0;
    const percentQualProceed = totalCount > 0 ? Math.round((qualProceedCount / totalCount) * 100) : 0;

    return {
      totalCount,
      analysedCount,
      qualProceedCount,
      percentAnalysed,
      percentQualProceed,
      tefCount,
      hopeCount,
      cipCount,
    };
  }, [activeConsolidated, issueFeedback]);

  // Visual status label helpers
  const getStatusBadge = (status: "not_yet" | "qual_proceed" | string) => {
    switch (status) {
      case "qual_proceed":
      case "Qual Proceed":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/30 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Qual Proceed
          </span>
        );
      case "not_yet":
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-905 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            not yet
          </span>
        );
    }
  };

  // Resolution visual styles
  const getResolutionBadge = (resolution: string) => {
    switch (resolution) {
      case "Rejected":
      case "Declined":
        return "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400";
      case "Incomplete":
        return "bg-orange-50 border-orange-200 text-orange-700 dark:bg-orange-950/20 dark:border-orange-900/30 dark:text-orange-400";
      case "False handling or configuration":
        return "bg-purple-50 border-purple-200 text-purple-700 dark:bg-purple-950/20 dark:border-purple-900/30 dark:text-purple-400";
      case "Obsolete":
      case "No interest":
        return "bg-zinc-100 border-zinc-200 text-zinc-700 dark:bg-zinc-805 dark:border-zinc-800 dark:text-zinc-400";
      case "Out of Scope":
        return "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400";
      default:
        return "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/20 dark:border-blue-900/30 dark:text-blue-400";
    }
  };

  // Display raw summary/content with support for clickable links parsing
  const renderTextContent = (text: string) => {
    if (!text) {
      return (
        <span className="text-slate-400 dark:text-slate-600 italic text-[11px] font-medium">
          Not typed yet. Click Analyze/Edit in rows to save logs.
        </span>
      );
    }
    
    // Pattern: matches keys like ABC-123
    const parts = text.split(/\b([A-Z][A-Z0-9]+-[0-9]+)\b/g);
    if (parts.length === 1) {
      return <span className="line-clamp-3 text-slate-700 dark:text-slate-350 leading-relaxed font-sans font-medium">{text}</span>;
    }
    
    const cleanBaseUrl = jiraBaseUrl ? jiraBaseUrl.replace(/\/$/, "") : "";

    return (
      <span className="line-clamp-3 text-slate-700 dark:text-slate-350 leading-relaxed font-sans font-medium">
        {parts.map((part, index) => {
          const isJiraKey = part.match(/^[A-Z][A-Z0-9]+-[0-9]+$/);
          if (isJiraKey) {
            const directLink = cleanBaseUrl ? `${cleanBaseUrl}/browse/${part}` : "#";
            return (
              <a
                key={index}
                href={directLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-[10px] font-mono font-black text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300 bg-blue-50/60 dark:bg-blue-950/30 px-1 py-0.2 rounded border border-blue-200/50 dark:border-blue-900/30"
              >
                {part}
                <ExternalLink size={7} />
              </a>
            );
          }
          return part;
        })}
      </span>
    );
  };

  const projectBreakdown = useMemo(() => {
    const map = new Map<string, { tef: number; hope: number; cip: number }>();
    activeConsolidated.forEach(({ resolution, project }) => {
      const row = map.get(resolution) || { tef: 0, hope: 0, cip: 0 };
      if (project === "TEF") row.tef++;
      else if (project === "HOPE") row.hope++;
      else if (project === "CIP") row.cip++;
      map.set(resolution, row);
    });
    return Array.from(map.entries()).sort((a, b) => {
      const totalA = a[1].tef + a[1].hope + a[1].cip;
      const totalB = b[1].tef + b[1].hope + b[1].cip;
      return totalB - totalA;
    });
  }, [activeConsolidated]);

  return (
    <div className="space-y-6">
      {/* Quarter subtabs selector */}
      <div className="flex border-b border-slate-150 dark:border-slate-800/80 gap-2 overflow-x-auto scrollbar-none mb-6">
        <button
          onClick={() => setActiveQuarter("Q2")}
          className={`px-6 py-4 text-xs font-black uppercase tracking-wider relative transition-all duration-300 rounded-t-xl outline-none focus:outline-none whitespace-nowrap border-b-2 cursor-pointer ${
            activeQuarter === "Q2"
              ? "text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400 font-extrabold"
              : "text-slate-405 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 border-transparent"
          }`}
        >
          Q2 Rejection metrics
        </button>
        <button
          onClick={() => setActiveQuarter("Q3")}
          className={`px-6 py-4 text-xs font-black uppercase tracking-wider relative transition-all duration-300 rounded-t-xl outline-none focus:outline-none whitespace-nowrap border-b-2 cursor-pointer ${
            activeQuarter === "Q3"
              ? "text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400 font-extrabold"
              : "text-slate-405 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 border-transparent"
          }`}
        >
          Q3 Rejection metrics
        </button>
        <button
          onClick={() => setActiveQuarter("Q4")}
          className={`px-6 py-4 text-xs font-black uppercase tracking-wider relative transition-all duration-300 rounded-t-xl outline-none focus:outline-none whitespace-nowrap border-b-2 cursor-pointer ${
            activeQuarter === "Q4"
              ? "text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400 font-extrabold"
              : "text-slate-405 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 border-transparent"
          }`}
        >
          Q4 Rejection metrics
        </button>
      </div>

      {activeQuarter === "Q4" ? (
        <div className="flex flex-col items-center justify-center py-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm text-center animate-in fade-in duration-300">
          <div className="w-16 h-16 bg-blue-50/50 dark:bg-slate-800 text-blue-500 dark:text-blue-400 rounded-2xl flex items-center justify-center mb-4 border border-blue-100/30 dark:border-slate-700">
            <ClipboardList size={28} />
          </div>
          <h4 className="text-base font-bold text-slate-850 dark:text-slate-200 mb-1 animate-pulse">
            Q4 Rejection metrics
          </h4>
          <p className="text-xs text-slate-400 dark:text-slate-500 max-w-xs mx-auto text-center font-medium">
            Keep Q4 metrics empty for the moment.
          </p>
        </div>
      ) : (
        <>
          {/* 1. TOP KPI DASHBOARD */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Total Rejections Card */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between relative overflow-hidden">
              <div className="relative z-10 space-y-2">
                <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                  Total {activeQuarter} Rejection Tickets
                </span>
                <div className="flex items-baseline gap-1.5">
                  <h3 className="text-4xl font-black text-slate-805 dark:text-slate-100 tracking-tight">
                    {isLoading ? <RefreshCw className="animate-spin text-indigo-500 inline h-8 w-8" /> : stats.totalCount}
                  </h3>
                  <span className="text-xs text-slate-400 font-bold">in scope</span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-medium">
                <span>By Project</span>
                <span className="font-bold flex gap-2">
                  <span className="text-blue-500">TEF: {stats.tefCount}</span>
                  <span className="text-purple-500">HOPE: {stats.hopeCount}</span>
                  <span className="text-amber-500">CIP: {stats.cipCount}</span>
                </span>
              </div>
            </div>

            {/* % Analysed Card */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between relative overflow-hidden">
              <div className="relative z-10 space-y-2">
                <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                  Analysis coverage
                </span>
                <div className="flex items-baseline gap-1.5">
                  <h3 className="text-4xl font-black text-indigo-600 dark:text-indigo-400 tracking-tight">
                    {stats.percentAnalysed}%
                  </h3>
                  <span className="text-xs text-indigo-400 font-bold">
                    {stats.analysedCount} of {stats.totalCount}
                  </span>
                </div>
                {/* Visual Micro Progress Bar */}
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-indigo-600 h-full rounded-full transition-all duration-500" 
                    style={{ width: `${stats.percentAnalysed}%` }}
                  />
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-550 flex items-center justify-between font-bold uppercase tracking-wider dark:text-slate-440">
                <span>Diagnosed and Root Cause recorded</span>
              </div>
            </div>

            {/* % Qual Proceed Card */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between relative overflow-hidden">
              <div className="relative z-10 space-y-2">
                <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                  Qual Proceed Rate
                </span>
                <div className="flex items-baseline gap-1.5">
                  <h3 className="text-4xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
                    {stats.percentQualProceed}%
                  </h3>
                  <span className="text-xs text-emerald-505 font-bold">
                    {stats.qualProceedCount} Qual Proceed
                  </span>
                </div>
                {/* Visual Micro Progress Bar */}
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-emerald-500 h-full rounded-full transition-all duration-500" 
                    style={{ width: `${stats.percentQualProceed}%` }}
                  />
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-555 flex items-center justify-between font-bold uppercase tracking-wider dark:text-slate-450">
                <span>Fixes marked as Qual Proceed</span>
              </div>
            </div>

            {/* Pending actions counter Card */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between relative overflow-hidden">
              <div className="relative z-10 space-y-2">
                <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                  Pending Coverage
                </span>
                <div className="flex items-baseline gap-1.5">
                  <h3 className="text-4xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                    {stats.totalCount - stats.qualProceedCount}
                  </h3>
                  <span className="text-xs text-amber-500 font-bold font-sans">
                    tickets pending
                  </span>
                </div>
                {/* Horizontal project distribution bar */}
                <div className="w-full flex h-2 rounded-full overflow-hidden">
                  <div className="bg-blue-500" style={{ width: `${stats.totalCount > 0 ? (stats.tefCount / stats.totalCount) * 100 : 33}%` }} title={`TEF: ${stats.tefCount}`} />
                  <div className="bg-purple-500" style={{ width: `${stats.totalCount > 0 ? (stats.hopeCount / stats.totalCount) * 105 : 33}%` }} title={`HOPE: ${stats.hopeCount}`} />
                  <div className="bg-amber-500" style={{ width: `${stats.totalCount > 0 ? (stats.cipCount / stats.totalCount) * 100 : 34}%` }} title={`CIP: ${stats.cipCount}`} />
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-[10px] text-slate-400 flex items-center justify-between font-bold uppercase tracking-widest">
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-blue-500" /> TEF</span>
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-purple-500" /> HOPE</span>
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> CIP</span>
              </div>
            </div>
          </div>

          {/* 1.5 METRICS BREAKDOWN BY PROJECT */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <div className="p-1.5 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded-lg">
                <BarChart3 size={16} />
              </div>
              <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-350 tracking-widest">
                {activeQuarter} Metrics by Project
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[500px]">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800">
                    <th className="text-left text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-450 pb-3 pr-4">
                      Resolution Category
                    </th>
                    <th className="text-right text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400 pb-3 px-4">
                      TEF
                    </th>
                    <th className="text-right text-[10px] font-black uppercase tracking-widest text-purple-600 dark:text-purple-400 pb-3 px-4">
                      HOPE
                    </th>
                    <th className="text-right text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 pb-3 px-4">
                      CIP
                    </th>
                    <th className="text-right text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-300 pb-3 pl-4">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {projectBreakdown.map(([resolution, counts]) => {
                    const total = counts.tef + counts.hope + counts.cip;
                    return (
                      <tr key={resolution} className="border-b border-slate-50 dark:border-slate-800/50 last:border-0 hover:bg-slate-50/50 dark:hover:bg-slate-950/20 transition-colors">
                        <td className="py-3 pr-4">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{resolution}</span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">{counts.tef}</span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="text-xs font-mono font-bold text-purple-600 dark:text-purple-400">{counts.hope}</span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">{counts.cip}</span>
                        </td>
                        <td className="py-3 pl-4 text-right">
                          <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">{total}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2. ADVANCED INTERACTIVE CONTROLS / FILTERS BAR */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-lg">
                  <Filter size={16} />
                </div>
                <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-350 tracking-widest">
                  Diagnostic workbench filters ({filteredTickets.length} matched)
                </h4>
              </div>
              
              <div className="flex items-center gap-4">
                <button
                  onClick={handleExportExcel}
                  disabled={filteredTickets.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-900/30 rounded-xl transition-all font-sans cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Export currently filtered list to spreadsheet"
                >
                  <Download size={12} />
                  Export to Excel
                </button>
                <button
                  onClick={() => {
                    setSearchTerm("");
                    setSelectedProject("All");
                    setSelectedResolution("All");
                    setSelectedStatus("All");
                    setSelectedBugLabel("All");
                  }}
                  className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 cursor-pointer text-right outline-none bg-transparent"
                >
                  Clear All Filters
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
              {/* Text Search Box */}
              <div className="lg:col-span-3 relative flex items-center">
                <Search size={14} className="absolute left-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by Key, Summary, Root Cause or Action Plan..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 pr-4 py-2 w-full text-xs font-medium bg-slate-50 border border-slate-255 dark:bg-slate-950/20 dark:border-slate-805 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 rounded-xl outline-none focus:ring-1 focus:ring-indigo-300 dark:focus:ring-indigo-900 transition-all font-sans"
                />
              </div>

              {/* Project SELECT Dropdown */}
              <div className="lg:col-span-2">
                <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1">
                  Project
                </label>
                <select
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value as any)}
                  className="w-full text-xs font-semibold py-2 px-3 border border-slate-255 dark:bg-slate-900 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl outline-none cursor-pointer focus:border-indigo-500 transition-all"
                >
                  <option value="All">All projects (TEF, HOPE, CIP)</option>
                  <option value="TEF">TEF</option>
                  <option value="HOPE">HOPE</option>
                  <option value="CIP">CIP</option>
                </select>
              </div>

              {/* Resolution SELECT Dropdown */}
              <div className="lg:col-span-2">
                <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1">
                  Resolution Category
                </label>
                <select
                  value={selectedResolution}
                  onChange={(e) => setSelectedResolution(e.target.value)}
                  className="w-full text-xs font-semibold py-2 px-3 border border-slate-255 dark:bg-slate-900 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl outline-none cursor-pointer focus:border-indigo-500 transition-all"
                >
                  <option value="All">All types</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Declined">Declined</option>
                  <option value="Incomplete">Incomplete</option>
                  <option value="False handling or configuration">False handling or configuration</option>
                  <option value="Obsolete">Obsolete</option>
                  <option value="No interest">No interest</option>
                  <option value="Unresolved/Other">Unresolved/Other</option>
                </select>
              </div>

              {/* Status SELECT Dropdown */}
              <div className="lg:col-span-2">
                <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1">
                  Analysis status
                </label>
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="w-full text-xs font-semibold py-2 px-3 border border-slate-255 dark:bg-slate-900 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl outline-none cursor-pointer focus:border-indigo-500 transition-all"
                >
                  <option value="All">All statuses</option>
                  <option value="analysed">Any analysed</option>
                  <option value="not_analysed">Not analysed yet</option>
                  <option value="not_yet">status: not yet</option>
                  <option value="qual_proceed">status: Qual Proceed</option>
                </select>
              </div>

              {/* BUG Label Dropdown */}
              <div className="lg:col-span-3">
                <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1">
                  BUG Label
                </label>
                <select
                  value={selectedBugLabel}
                  onChange={(e) => setSelectedBugLabel(e.target.value)}
                  className="w-full text-xs font-semibold py-2 px-3 border border-slate-255 dark:bg-slate-900 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl outline-none cursor-pointer focus:border-indigo-500 transition-all"
                >
                  <option value="All">All BUG Labels</option>
                  {availableBugLabels.map((lbl) => (
                    <option key={lbl} value={lbl}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 3. TICKET LOGS REGRESSION DATAGRID */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden min-h-[400px]">
            {filteredTickets.length === 0 ? (
              <div className="py-24 px-6 text-center space-y-3 flex flex-col items-center justify-center max-w-lg mx-auto">
                <div className="p-4 bg-slate-50 dark:bg-slate-950/40 rounded-full text-slate-400">
                  <ClipboardList size={32} />
                </div>
                <h3 className="text-base font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  No Rejection Tickets Found
                </h3>
                <p className="text-xs text-slate-400 dark:text-slate-500 font-medium leading-relaxed">
                  We couldn't match any {activeQuarter} rejection parameters in the active set with your search queries. Consider adjusting filters or clearing parameters to inspect raw items.
                </p>
                 <button
                  onClick={() => {
                    setSearchTerm("");
                    setSelectedProject("All");
                    setSelectedResolution("All");
                    setSelectedStatus("All");
                    setSelectedBugLabel("All");
                  }}
                  className="mt-2 text-xs font-black uppercase tracking-widest bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 hover:opacity-90 transition-all px-4 py-2.5 rounded-xl text-white dark:text-slate-900 shadow"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full table-fixed min-w-[1000px]">
                  <thead>
                    <tr className="bg-slate-50/50 dark:bg-slate-950/20 border-b border-slate-150 dark:border-slate-805">
                      <th className="w-[12%] px-6 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-455">
                        Key &amp; Project
                      </th>
                      <th className="w-[15%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-455">
                        Resolution
                      </th>
                      <th className="w-[18%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-455">
                        Ticket summary
                      </th>
                      <th className="w-[22%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-455">
                        Root Cause
                      </th>
                      <th className="w-[22%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-455">
                        Action Plan &amp; Prevention
                      </th>
                      <th className="w-[11%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-455">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-150 dark:divide-slate-805/40">
                    {filteredTickets.map(({ issue, resolution, project }) => {
                      const { rootCause, actionPlan, status, isAnalysed, username } = getTicketAnalysisData(issue.id);
                      const directLink = jiraBaseUrl ? `${jiraBaseUrl.replace(/\/$/, "")}/browse/${issue.key}` : "#";
                      const bugLabels = getBugLabels(issue);

                      return (
                        <tr 
                          key={issue.id} 
                          className="group hover:bg-slate-50/30 dark:hover:bg-slate-950/10 transition-colors"
                        >
                          {/* Ticket Key & Project Interface */}
                          <td className="px-6 py-4 align-top space-y-1">
                            <div className="flex items-center gap-1 flex-wrap">
                              <a
                                href={directLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-mono font-black text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300 flex items-center gap-0.5 hover:underline"
                                title="Open ticket in Jira"
                              >
                                {issue.key}
                                <ExternalLink size={8} />
                              </a>
                            </div>
                            {/* Project label */}
                            <div className="flex flex-col gap-1">
                              <div>
                                <span className={`text-[8.5px] font-black tracking-widest uppercase px-2 py-0.5 rounded-full border border-opacity-70 ${
                                  project === "HOPE" 
                                    ? "bg-purple-50 border-purple-250 text-purple-600 dark:bg-purple-950/20 dark:border-purple-900/30 dark:text-purple-400" 
                                    : project === "CIP"
                                      ? "bg-amber-50 border-amber-250 text-amber-600 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400"
                                      : "bg-blue-50 border-blue-250 text-blue-600 dark:bg-blue-950/20 dark:border-blue-900/30 dark:text-blue-400"
                                }`}>
                                  {project}
                                </span>
                              </div>
                              {bugLabels.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {bugLabels.map((lbl) => (
                                    <span 
                                      key={lbl} 
                                      className="text-[8px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40"
                                      title="BUG Label"
                                    >
                                      BUG: {lbl}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Resolution Badge type */}
                          <td className="px-4 py-4 align-top">
                            <span className={`inline-block text-[9.5px] font-bold border rounded-lg px-2 py-1 shadow-sm font-sans ${getResolutionBadge(resolution)}`}>
                              {resolution}
                            </span>
                          </td>

                          {/* Ticket Summary */}
                          <td className="px-4 py-4 align-top">
                            <p className="text-xs font-bold font-sans text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                              {issue.fields.summary}
                            </p>
                          </td>

                          {/* Root Cause (Already saved) */}
                          <td className="px-4 py-4 align-top text-xs">
                            <div className="max-h-[100px] overflow-y-auto scrollbar-thin space-y-1">
                              <div>{renderTextContent(rootCause)}</div>
                              {username && (
                                <div className="text-[9px] text-indigo-500 font-bold dark:text-indigo-400 font-mono uppercase tracking-wide mt-1">
                                  BY: {username}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Action Plan (Already saved) */}
                          <td className="px-4 py-4 align-top text-xs text-slate-600 dark:text-slate-400 font-medium">
                            <div className="max-h-[100px] overflow-y-auto scrollbar-thin">
                              {renderTextContent(actionPlan)}
                            </div>
                          </td>

                          {/* Diagnostic status and edit link */}
                          <td className="px-4 py-4 align-top space-y-2">
                            <div>
                              {getStatusBadge(status)}
                            </div>
                            {/* Open editor modal directly */}
                            <div>
                              <button
                                onClick={() => setAnalyzingTicket({ id: issue.id, key: issue.key })}
                                className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 flex items-center gap-1 transition-colors cursor-pointer bg-transparent border-0"
                              >
                                <Edit3 size={10} />
                                {isAnalysed ? "Edit Analysis" : "Analyze ticket"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* 4. MODAL DIALOG ANALYSIS ENTRY WORKSPACE */}
      {analyzingTicket && (
        <TicketAnalysis
          issueId={analyzingTicket.id}
          issueKey={analyzingTicket.key}
          feedback={
            issueFeedback[analyzingTicket.id] || {
              notes: [],
              isBlocked: false,
              history: [],
            }
          }
          updateFeedback={(updates) => updateFeedbackForIssue(analyzingTicket.id, updates)}
          isDarkTheme={false}
          isOpen={true}
          onClose={() => setAnalyzingTicket(null)}
          isRejectionAnalysis={true}
        />
      )}
    </div>
  );
};
