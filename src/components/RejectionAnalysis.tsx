import React, { useState, useMemo } from "react";
import {
  ClipboardList,
  Search,
  Filter,
  RefreshCw,
  ExternalLink,
  Edit3,
  Download,
} from "lucide-react";
import * as XLSX from "xlsx";
import { JiraIssue } from "../types/jira";
import { TicketAnalysis } from "./TicketAnalysis";

interface RejectionAnalysisProps {
  piPlanningRejectedIssues: JiraIssue[];
  piPlanningRejectedIssuesQ3?: JiraIssue[];
  issueFeedback: Record<string, any>;
  updateFeedbackForIssue: (issueId: string, updates: any) => void;
  isLoading: boolean;
  isDarkTheme?: boolean;
}

export const RejectionAnalysis: React.FC<RejectionAnalysisProps> = ({
  piPlanningRejectedIssues = [],
  issueFeedback = {},
  updateFeedbackForIssue,
  isLoading = false,
  isDarkTheme = true,
}) => {
  // ============================================================
  // LOCAL UI STATE
  // ============================================================

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedResolution, setSelectedResolution] =
    useState<string>("All");
  const [selectedStatus, setSelectedStatus] = useState<string>("All");
  const [selectedBugLabel, setSelectedBugLabel] =
    useState<string>("All");

  const [analyzingTicket, setAnalyzingTicket] = useState<{
    id: string;
    key: string;
  } | null>(null);

  // ============================================================
  // JIRA URL
  // ============================================================

  const getJiraConfigUrl = (): string => {
    try {
      const saved = localStorage.getItem("jira_config");

      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed.url || "";
      }
    } catch {
      // Ignore invalid localStorage data
    }

    return "";
  };

  const jiraBaseUrl = getJiraConfigUrl();

  // ============================================================
  // BUG LABELS
  // ============================================================

  const getBugLabels = (issue: JiraIssue): string[] => {
    if (!issue?.fields) return [];

    const val = issue.fields.customfield_11300;

    if (!val) return [];

    if (Array.isArray(val)) {
      return val
        .map((item: any) => {
          if (typeof item === "string") return item;

          if (item && typeof item === "object") {
            return item.value || item.name || "";
          }

          return "";
        })
        .filter(Boolean);
    }

    if (typeof val === "string") {
      return [val];
    }

    if (typeof val === "object") {
      const name = val.value || val.name || "";
      return name ? [name] : [];
    }

    return [];
  };

  // ============================================================
  // TICKET ANALYSIS DATA
  // ============================================================

  const getTicketAnalysisData = (issueId: string) => {
    const feedback = issueFeedback[issueId] || {};

    const hasHistory =
      feedback.history && feedback.history.length > 0;

    const rootCause = feedback.rootCause?.trim()
      ? feedback.rootCause
      : hasHistory
      ? feedback.history[0].rootCause
      : "";

    const actionPlan = feedback.actionPlan?.trim()
      ? feedback.actionPlan
      : hasHistory
      ? feedback.history[0].actionPlan
      : "";

    const rawStatus = feedback.actionStatus
      ? feedback.actionStatus
      : hasHistory
      ? feedback.history[0].actionStatus
      : "not_yet";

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

    const username =
      feedback.rootCauseLastSavedBy ||
      (hasHistory ? feedback.history[0].username : "");

    const isAnalysed = !!(
      rootCause ||
      actionPlan ||
      hasHistory
    );

    return {
      rootCause,
      actionPlan,
      status,
      isAnalysed,
      hasHistory,
      username,
    };
  };

  // ============================================================
  // PT REJECTION TICKETS
  // ============================================================

  const consolidatedTickets = useMemo(() => {
    const seen = new Set<string>();

    return piPlanningRejectedIssues
      .filter((issue) => {
        if (!issue?.key) return false;

        // IMPORTANT :
        // Notre projet est PT uniquement.
        return issue.key.startsWith("PT-");
      })
      .filter((issue) => {
        if (seen.has(issue.id)) return false;

        seen.add(issue.id);
        return true;
      })
      .map((issue) => ({
        issue,
        resolution:
          issue.fields.resolution?.name || "Unresolved/Other",
      }));
  }, [piPlanningRejectedIssues]);

  // ============================================================
  // AVAILABLE BUG LABELS
  // ============================================================

  const availableBugLabels = useMemo(() => {
    const labels = new Set<string>();

    consolidatedTickets.forEach(({ issue }) => {
      getBugLabels(issue).forEach((label) => {
        if (label?.trim()) {
          labels.add(label.trim());
        }
      });
    });

    return Array.from(labels).sort();
  }, [consolidatedTickets]);

  // ============================================================
  // FILTERED TICKETS
  // ============================================================

  const filteredTickets = useMemo(() => {
    return consolidatedTickets.filter(({ issue, resolution }) => {
      const {
        rootCause,
        actionPlan,
        status,
        isAnalysed,
      } = getTicketAnalysisData(issue.id);

      const lowerSearch = searchTerm.toLowerCase();

      const matchesSearch =
        !searchTerm.trim() ||
        issue.key.toLowerCase().includes(lowerSearch) ||
        (issue.fields.summary || "")
          .toLowerCase()
          .includes(lowerSearch) ||
        rootCause.toLowerCase().includes(lowerSearch) ||
        actionPlan.toLowerCase().includes(lowerSearch);

      const matchesResolution =
        selectedResolution === "All" ||
        resolution === selectedResolution;

      let matchesStatus = true;

      if (selectedStatus !== "All") {
        if (selectedStatus === "analysed") {
          matchesStatus = isAnalysed;
        } else if (selectedStatus === "not_analysed") {
          matchesStatus = !isAnalysed;
        } else {
          matchesStatus =
            selectedStatus === "qual_proceed"
              ? status === "qual_proceed"
              : status === "not_yet";
        }
      }

      let matchesBugLabel = true;

      if (selectedBugLabel !== "All") {
        const labels = getBugLabels(issue);
        matchesBugLabel =
          labels.includes(selectedBugLabel);
      }

      return (
        matchesSearch &&
        matchesResolution &&
        matchesStatus &&
        matchesBugLabel
      );
    });
  }, [
    consolidatedTickets,
    searchTerm,
    selectedResolution,
    selectedStatus,
    selectedBugLabel,
    issueFeedback,
  ]);

  // ============================================================
  // KPI
  // ============================================================

  const stats = useMemo(() => {
    const totalCount = consolidatedTickets.length;

    let analysedCount = 0;
    let qualProceedCount = 0;

    consolidatedTickets.forEach(({ issue }) => {
      const { isAnalysed, status } =
        getTicketAnalysisData(issue.id);

      if (isAnalysed) analysedCount++;

      if (status === "qual_proceed") {
        qualProceedCount++;
      }
    });

    const percentAnalysed =
      totalCount > 0
        ? Math.round((analysedCount / totalCount) * 100)
        : 0;

    const percentQualProceed =
      totalCount > 0
        ? Math.round(
            (qualProceedCount / totalCount) * 100
          )
        : 0;

    return {
      totalCount,
      analysedCount,
      qualProceedCount,
      percentAnalysed,
      percentQualProceed,
    };
  }, [consolidatedTickets, issueFeedback]);

  // ============================================================
  // EXPORT EXCEL
  // ============================================================

  const handleExportExcel = () => {
    const data = filteredTickets.map(({ issue, resolution }) => {
      const {
        rootCause,
        actionPlan,
        status,
        username,
      } = getTicketAnalysisData(issue.id);

      return {
        Key: issue.key,
        Project: "PT",
        "Resolution Category": resolution,
        "BUG Label": getBugLabels(issue).join(", "),
        "Ticket Summary": issue.fields.summary || "",
        "Jira Status": issue.fields.status?.name || "",
        Assignee:
          issue.fields.assignee?.displayName ||
          "Unassigned",
        Priority: issue.fields.priority?.name || "",
        "Created Date": issue.fields.created
          ? new Date(
              issue.fields.created
            ).toLocaleDateString()
          : "",
        "Updated Date": issue.fields.updated
          ? new Date(
              issue.fields.updated
            ).toLocaleDateString()
          : "",
        "Root Cause Details": rootCause || "",
        "Action Plan & Prevention Details":
          actionPlan || "",
        "Diagnostic Status":
          status === "qual_proceed"
            ? "Qual Proceed"
            : "not yet",
        "Analyzed By": username || "",
      };
    });

    const worksheet =
      XLSX.utils.json_to_sheet(data);

    worksheet["!cols"] = [
      { wch: 12 },
      { wch: 10 },
      { wch: 22 },
      { wch: 22 },
      { wch: 40 },
      { wch: 15 },
      { wch: 20 },
      { wch: 12 },
      { wch: 15 },
      { wch: 15 },
      { wch: 45 },
      { wch: 45 },
      { wch: 20 },
      { wch: 15 },
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "PT Rejection Analysis"
    );

    XLSX.writeFile(
      workbook,
      `PT_Rejection_Analysis_${
        new Date().toISOString().split("T")[0]
      }.xlsx`
    );
  };

  // ============================================================
  // STATUS BADGE
  // ============================================================

  const getStatusBadge = (status: string) => {
    if (status === "qual_proceed") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/30 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Qual Proceed
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
        not yet
      </span>
    );
  };

  // ============================================================
  // RESOLUTION BADGE
  // ============================================================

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
        return "bg-zinc-100 border-zinc-200 text-zinc-700 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400";

      case "Out of Scope":
        return "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400";

      default:
        return "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/20 dark:border-blue-900/30 dark:text-blue-400";
    }
  };

  // ============================================================
  // TEXT CONTENT
  // ============================================================

  const renderTextContent = (text: string) => {
    if (!text) {
      return (
        <span className="text-slate-400 dark:text-slate-600 italic text-[11px] font-medium">
          Not typed yet. Click Analyze/Edit to save logs.
        </span>
      );
    }

    const parts = text.split(
      /\b([A-Z][A-Z0-9]+-[0-9]+)\b/g
    );

    if (parts.length === 1) {
      return (
        <span className="line-clamp-3 text-slate-700 dark:text-slate-350 leading-relaxed font-medium">
          {text}
        </span>
      );
    }

    const cleanBaseUrl = jiraBaseUrl
      ? jiraBaseUrl.replace(/\/$/, "")
      : "";

    return (
      <span className="line-clamp-3 text-slate-700 dark:text-slate-350 leading-relaxed font-medium">
        {parts.map((part, index) => {
          const isJiraKey =
            /^[A-Z][A-Z0-9]+-[0-9]+$/.test(part);

          if (isJiraKey) {
            const directLink = cleanBaseUrl
              ? `${cleanBaseUrl}/browse/${part}`
              : "#";

            return (
              <a
                key={index}
                href={directLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-[10px] font-mono font-black text-blue-500 hover:text-blue-600 dark:text-blue-400 bg-blue-50/60 dark:bg-blue-950/30 px-1 rounded border border-blue-200/50"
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

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div className="space-y-6">

      {/* ======================================================
          KPI DASHBOARD
      ====================================================== */}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* Total */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[10px] uppercase tracking-widest font-black text-slate-400 dark:text-slate-300">
            Total PT Rejection Tickets
          </span>

          <div className="flex items-baseline gap-1.5 mt-2">
            <h3 className="text-4xl font-black text-slate-800 dark:text-slate-100">
              {isLoading ? (
                <RefreshCw className="animate-spin text-indigo-500 h-8 w-8" />
              ) : (
                stats.totalCount
              )}
            </h3>

            <span className="text-xs text-slate-400 font-bold dark:text-slate-300">
              tickets
            </span>
          </div>
        </div>

        {/* Analysis coverage */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[10px] uppercase tracking-widest font-black text-slate-400 dark:text-slate-300">
            Analysis Coverage
          </span>

          <div className="flex items-baseline gap-1.5 mt-2">
            <h3 className="text-4xl font-black text-indigo-600 dark:text-indigo-400">
              {stats.percentAnalysed}%
            </h3>

            <span className="text-xs text-indigo-400 font-bold">
              {stats.analysedCount} / {stats.totalCount}
            </span>
          </div>

          <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden mt-3">
            <div
              className="bg-indigo-600 h-full rounded-full transition-all duration-500"
              style={{
                width: `${stats.percentAnalysed}%`,
              }}
            />
          </div>
        </div>

        {/* Qual Proceed */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[10px] uppercase tracking-widest font-black text-slate-400 dark:text-slate-300">
            Qual Proceed Rate
          </span>

          <div className="flex items-baseline gap-1.5 mt-2">
            <h3 className="text-4xl font-black text-emerald-600 dark:text-emerald-400">
              {stats.percentQualProceed}%
            </h3>

            <span className="text-xs text-emerald-500 font-bold">
              {stats.qualProceedCount} tickets
            </span>
          </div>

          <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden mt-3">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{
                width: `${stats.percentQualProceed}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* ======================================================
          FILTERS
      ====================================================== */}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">

          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-lg">
              <Filter size={16} />
            </div>

            <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-350 tracking-widest">
              PT Rejection Tickets ({filteredTickets.length})
            </h4>
          </div>

          <div className="flex items-center gap-4">

            <button
              onClick={handleExportExcel}
              disabled={filteredTickets.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download size={12} />
              Export to Excel
            </button>

            <button
              onClick={() => {
                setSearchTerm("");
                setSelectedResolution("All");
                setSelectedStatus("All");
                setSelectedBugLabel("All");
              }}
              className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Clear Filters
            </button>

          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

          {/* Search */}
          <div className="relative flex items-center">
            <Search
              size={14}
              className="absolute left-3 text-slate-400 dark:text-slate-300"
            />

            <input
              type="text"
              placeholder="Search by Key, Summary, Root Cause..."
              value={searchTerm}
              onChange={(e) =>
                setSearchTerm(e.target.value)
              }
              className="pl-9 pr-4 py-2 w-full text-xs font-medium bg-slate-50 border border-slate-200 dark:bg-slate-950/20 dark:border-slate-800 rounded-xl outline-none"
            />
          </div>

          {/* Resolution */}
          <div>
            <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1 dark:text-slate-300">
              Resolution Category
            </label>

            <select
              value={selectedResolution}
              onChange={(e) =>
                setSelectedResolution(e.target.value)
              }
              className="w-full text-xs font-semibold py-2 px-3 border border-slate-200 dark:bg-slate-900 dark:border-slate-800 rounded-xl outline-none"
            >
              <option value="All">All types</option>
              <option value="Rejected">Rejected</option>
              <option value="Declined">Declined</option>
              <option value="Incomplete">Incomplete</option>
              <option value="False handling or configuration">
                False handling or configuration
              </option>
              <option value="Obsolete">Obsolete</option>
              <option value="No interest">No interest</option>
              <option value="Out of Scope">
                Out of Scope
              </option>
              <option value="Unresolved/Other">
                Unresolved/Other
              </option>
            </select>
          </div>

          {/* Analysis status */}
          <div>
            <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1 dark:text-slate-300">
              Analysis Status
            </label>

            <select
              value={selectedStatus}
              onChange={(e) =>
                setSelectedStatus(e.target.value)
              }
              className="w-full text-xs font-semibold py-2 px-3 border border-slate-200 dark:bg-slate-900 dark:border-slate-800 rounded-xl outline-none"
            >
              <option value="All">All statuses</option>
              <option value="analysed">
                Any analysed
              </option>
              <option value="not_analysed">
                Not analysed yet
              </option>
              <option value="not_yet">
                Status: not yet
              </option>
              <option value="qual_proceed">
                Status: Qual Proceed
              </option>
            </select>
          </div>

          {/* BUG Label */}
          <div>
            <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1 dark:text-slate-300">
              BUG Label
            </label>

            <select
              value={selectedBugLabel}
              onChange={(e) =>
                setSelectedBugLabel(e.target.value)
              }
              className="w-full text-xs font-semibold py-2 px-3 border border-slate-200 dark:bg-slate-900 dark:border-slate-800 rounded-xl outline-none"
            >
              <option value="All">
                All BUG Labels
              </option>

              {availableBugLabels.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
            </select>
          </div>

        </div>
      </div>

      {/* ======================================================
          TICKETS TABLE
      ====================================================== */}

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden min-h-[400px]">

        {filteredTickets.length === 0 ? (
          <div className="py-24 px-6 text-center flex flex-col items-center">

            <div className="p-4 bg-slate-50 dark:bg-slate-950/40 rounded-full text-slate-400 dark:text-slate-300">
              <ClipboardList size={32} />
            </div>

            <h3 className="text-base font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mt-4">
              No PT Rejection Tickets Found
            </h3>

            <p className="text-xs text-slate-400 dark:text-slate-500 font-medium mt-2">
              No rejection tickets match the current filters.
            </p>

            <button
              onClick={() => {
                setSearchTerm("");
                setSelectedResolution("All");
                setSelectedStatus("All");
                setSelectedBugLabel("All");
              }}
              className="mt-4 text-xs font-black uppercase tracking-widest bg-slate-900 dark:bg-slate-100 px-4 py-2.5 rounded-xl text-white dark:text-slate-900"
            >
              Reset Filters
            </button>

          </div>
        ) : (
          <div className="overflow-x-auto">

            <table className="w-full table-fixed min-w-[1000px]">

              <thead>
                <tr className="bg-slate-50/50 dark:bg-slate-950/20 border-b border-slate-200 dark:border-slate-700">

                  <th className="w-[12%] px-6 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Key
                  </th>

                  <th className="w-[15%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Resolution
                  </th>

                  <th className="w-[18%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Ticket Summary
                  </th>

                  <th className="w-[22%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Root Cause
                  </th>

                  <th className="w-[22%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Action Plan & Prevention
                  </th>

                  <th className="w-[11%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Status
                  </th>

                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">

                {filteredTickets.map(
                  ({ issue, resolution }) => {

                    const {
                      rootCause,
                      actionPlan,
                      status,
                      isAnalysed,
                      username,
                    } = getTicketAnalysisData(issue.id);

                    const directLink = jiraBaseUrl
                      ? `${jiraBaseUrl.replace(
                          /\/$/,
                          ""
                        )}/browse/${issue.key}`
                      : "#";

                    const bugLabels =
                      getBugLabels(issue);

                    return (
                      <tr
                        key={issue.id}
                        className="group hover:bg-slate-50/30 dark:hover:bg-slate-950/10 transition-colors"
                      >

                        {/* KEY */}
                        <td className="px-6 py-4 align-top">

                          <a
                            href={directLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-mono font-black text-blue-500 hover:underline flex items-center gap-1"
                          >
                            {issue.key}
                            <ExternalLink size={8} />
                          </a>

                          <div className="mt-2">

                            <span className="text-[8.5px] font-black tracking-widest uppercase px-2 py-0.5 rounded-full border bg-blue-50 border-blue-200 text-blue-600 dark:bg-blue-950/20 dark:border-blue-900/30 dark:text-blue-400">
                              PT
                            </span>

                          </div>

                          {bugLabels.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2">

                              {bugLabels.map((label) => (
                                <span
                                  key={label}
                                  className="text-[8px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200"
                                >
                                  BUG: {label}
                                </span>
                              ))}

                            </div>
                          )}

                        </td>

                        {/* RESOLUTION */}
                        <td className="px-4 py-4 align-top">

                          <span
                            className={`inline-block text-[9.5px] font-bold border rounded-lg px-2 py-1 shadow-sm ${getResolutionBadge(
                              resolution
                            )}`}
                          >
                            {resolution}
                          </span>

                        </td>

                        {/* SUMMARY */}
                        <td className="px-4 py-4 align-top">

                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug group-hover:text-indigo-600 transition-colors">
                            {issue.fields.summary}
                          </p>

                        </td>

                        {/* ROOT CAUSE */}
                        <td className="px-4 py-4 align-top text-xs">

                          <div className="max-h-[100px] overflow-y-auto">

                            {renderTextContent(rootCause)}

                            {username && (
                              <div className="text-[9px] text-indigo-500 font-bold mt-1">
                                BY: {username}
                              </div>
                            )}

                          </div>

                        </td>

                        {/* ACTION PLAN */}
                        <td className="px-4 py-4 align-top text-xs">

                          <div className="max-h-[100px] overflow-y-auto">
                            {renderTextContent(actionPlan)}
                          </div>

                        </td>

                        {/* STATUS */}
                        <td className="px-4 py-4 align-top space-y-2">

                          {getStatusBadge(status)}

                          <button
                            onClick={() =>
                              setAnalyzingTicket({
                                id: issue.id,
                                key: issue.key,
                              })
                            }
                            className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 flex items-center gap-1 transition-colors cursor-pointer bg-transparent border-0"
                          >
                            <Edit3 size={10} />

                            {isAnalysed
                              ? "Edit Analysis"
                              : "Analyze ticket"}
                          </button>

                        </td>

                      </tr>
                    );
                  }
                )}

              </tbody>

            </table>

          </div>
        )}

      </div>

      {/* ======================================================
          TICKET ANALYSIS MODAL
      ====================================================== */}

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
          updateFeedback={(updates) =>
            updateFeedbackForIssue(
              analyzingTicket.id,
              updates
            )
          }
          isDarkTheme={isDarkTheme}
          isOpen={true}
          onClose={() =>
            setAnalyzingTicket(null)
          }
          isRejectionAnalysis={true}
        />
      )}

    </div>
  );
};