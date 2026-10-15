import React, { useState, useMemo } from "react";
import {
  ClipboardList,
  Search,
  Filter,
  RefreshCw,
  ExternalLink,
  BarChart3,
  Edit3,
  Download,
} from "lucide-react";
import * as XLSX from "xlsx";
import { JiraIssue } from "../types/jira";
import { TicketAnalysis } from "./TicketAnalysis";

interface PiPlanningAnalysisProps {
  // ============================================================
  // PT REGRESSION DATA ONLY
  // ============================================================

  piPlanningCustomIssues: JiraIssue[];
  piPlanningPotentialIssues?: JiraIssue[];
  piPlanningNoRegressionIssues?: JiraIssue[];
  piPlanningItRegressionIssues: JiraIssue[];
  piPlanningMtfRegressionIssues: JiraIssue[];
  piPlanningHwIssues: JiraIssue[];
  piPlanningRdIssues: JiraIssue[];
  piPlanningAndiSdkIssues: JiraIssue[];

  // ============================================================
  // ANALYSIS FEEDBACK
  // ============================================================

  issueFeedback: Record<string, any>;
  updateFeedbackForIssue: (issueId: string, updates: any) => void;
  isLoading: boolean;
  isDarkTheme?: boolean;
}

export const PiPlanningAnalysis: React.FC<PiPlanningAnalysisProps> = ({
  piPlanningCustomIssues = [],
  piPlanningPotentialIssues = [],
  piPlanningNoRegressionIssues = [],
  piPlanningItRegressionIssues = [],
  piPlanningMtfRegressionIssues = [],
  piPlanningHwIssues = [],
  piPlanningRdIssues = [],
  piPlanningAndiSdkIssues = [],

  issueFeedback = {},
  updateFeedbackForIssue,
  isLoading = false,
  isDarkTheme = true,
}) => {
  // ============================================================
  // LOCAL UI STATE
  // ============================================================

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedType, setSelectedType] = useState<string>("All");
  const [selectedStatus, setSelectedStatus] =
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
      // Ignore localStorage errors
    }

    return "";
  };

  const jiraBaseUrl = getJiraConfigUrl();

  // ============================================================
  // CONSOLIDATED PT TICKETS
  // ============================================================

  const consolidatedTickets = useMemo(() => {
    const list: Array<{
      issue: JiraIssue;
      regressionType: string;
    }> = [];

    const addSet = (
      issues: JiraIssue[],
      type: string
    ) => {
      issues.forEach((issue) => {
        if (!issue || !issue.key) return;

        list.push({
          issue,
          regressionType: type,
        });
      });
    };

    addSet(
      piPlanningCustomIssues,
      "Confirmed Regression"
    );

    addSet(
      piPlanningPotentialIssues,
      "Potential Regression"
    );

    addSet(
      piPlanningNoRegressionIssues,
      "No Regression"
    );

    addSet(
      piPlanningItRegressionIssues,
      "IT ISD Regression"
    );

    addSet(
      piPlanningMtfRegressionIssues,
      "MTF ISD Regression"
    );

    addSet(
      piPlanningHwIssues,
      "HW Issues"
    );

    addSet(
      piPlanningRdIssues,
      "R&D Issues"
    );

    addSet(
      piPlanningAndiSdkIssues,
      "AndiSDK Issues"
    );

    // ==========================================================
    // REMOVE DUPLICATES
    // ==========================================================

    const seen = new Set<string>();

    return list.filter((item) => {
      if (seen.has(item.issue.id)) {
        return false;
      }

      seen.add(item.issue.id);
      return true;
    });
  }, [
    piPlanningCustomIssues,
    piPlanningPotentialIssues,
    piPlanningNoRegressionIssues,
    piPlanningItRegressionIssues,
    piPlanningMtfRegressionIssues,
    piPlanningHwIssues,
    piPlanningRdIssues,
    piPlanningAndiSdkIssues,
  ]);

  // ============================================================
  // TICKET ANALYSIS DATA
  // ============================================================

  const getTicketAnalysisData = (
    issueId: string
  ) => {
    const feedback = issueFeedback[issueId] || {};

    const hasHistory =
      feedback.history &&
      feedback.history.length > 0;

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

    const status = feedback.actionStatus
      ? feedback.actionStatus
      : hasHistory
      ? feedback.history[0].actionStatus
      : "not_yet";

    const username =
      feedback.rootCauseLastSavedBy ||
      (hasHistory
        ? feedback.history[0].username
        : "");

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
  // FILTERED TICKETS
  // ============================================================

  const filteredTickets = useMemo(() => {
    return consolidatedTickets.filter(
      ({ issue, regressionType }) => {
        const {
          rootCause,
          actionPlan,
          status,
          isAnalysed,
        } = getTicketAnalysisData(issue.id);

        const lowerSearch =
          searchTerm.toLowerCase();

        const summary =
          issue.fields?.summary?.toLowerCase() || "";

        // ------------------------------------------------------
        // SEARCH
        // ------------------------------------------------------

        const matchesSearch =
          !searchTerm.trim() ||
          issue.key
            .toLowerCase()
            .includes(lowerSearch) ||
          summary.includes(lowerSearch) ||
          rootCause
            .toLowerCase()
            .includes(lowerSearch) ||
          actionPlan
            .toLowerCase()
            .includes(lowerSearch);

        // ------------------------------------------------------
        // REGRESSION TYPE
        // ------------------------------------------------------

        const matchesType =
          selectedType === "All" ||
          regressionType === selectedType;

        // ------------------------------------------------------
        // ANALYSIS STATUS
        // ------------------------------------------------------

        let matchesStatus = true;

        if (selectedStatus !== "All") {
          if (selectedStatus === "analysed") {
            matchesStatus = isAnalysed;
          } else if (
            selectedStatus === "not_analysed"
          ) {
            matchesStatus = !isAnalysed;
          } else {
            matchesStatus =
              status === selectedStatus;
          }
        }

        return (
          matchesSearch &&
          matchesType &&
          matchesStatus
        );
      }
    );
  }, [
    consolidatedTickets,
    searchTerm,
    selectedType,
    selectedStatus,
    issueFeedback,
  ]);

  // ============================================================
  // KPI STATISTICS
  // ============================================================

  const stats = useMemo(() => {
    const totalCount =
      consolidatedTickets.length;

    let analysedCount = 0;
    let implementedCount = 0;
    let ongoingCount = 0;

    consolidatedTickets.forEach((item) => {
      const {
        isAnalysed,
        status,
      } = getTicketAnalysisData(item.issue.id);

      if (isAnalysed) {
        analysedCount++;
      }

      if (status === "implemented") {
        implementedCount++;
      }

      if (status === "ongoing") {
        ongoingCount++;
      }
    });

    const percentAnalysed =
      totalCount > 0
        ? Math.round(
            (analysedCount / totalCount) * 100
          )
        : 0;

    const percentImplemented =
      totalCount > 0
        ? Math.round(
            (implementedCount / totalCount) * 100
          )
        : 0;

    return {
      totalCount,
      analysedCount,
      implementedCount,
      ongoingCount,
      percentAnalysed,
      percentImplemented,
    };
  }, [
    consolidatedTickets,
    issueFeedback,
  ]);

  // ============================================================
  // STATUS BADGE
  // ============================================================

  const getStatusBadge = (
    status:
      | "not_yet"
      | "ongoing"
      | "implemented"
      | string
  ) => {
    switch (status) {
      case "implemented":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Implemented
          </span>
        );

      case "ongoing":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/30">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            Ongoing
          </span>
        );

      case "not_yet":
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            Not started
          </span>
        );
    }
  };

  // ============================================================
  // REGRESSION BADGE
  // ============================================================

  const getRegressionTypeBadge = (
    type: string
  ) => {
    switch (type) {
      case "Confirmed Regression":
        return "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400";

      case "Potential Regression":
        return "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400";

      case "No Regression":
        return "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-400";

      case "IT ISD Regression":
        return "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400";

      case "MTF ISD Regression":
        return "bg-orange-50 border-orange-200 text-orange-700 dark:bg-orange-950/20 dark:border-orange-900/30 dark:text-orange-400";

      case "HW Issues":
        return "bg-purple-50 border-purple-200 text-purple-700 dark:bg-purple-950/20 dark:border-purple-900/30 dark:text-purple-400";

      case "R&D Issues":
        return "bg-cyan-50 border-cyan-200 text-cyan-700 dark:bg-cyan-950/20 dark:border-cyan-900/30 dark:text-cyan-400";

      case "AndiSDK Issues":
        return "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/20 dark:border-blue-900/30 dark:text-blue-400";

      default:
        return "bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-950/20 dark:border-slate-900/30 dark:text-slate-400";
    }
  };

  // ============================================================
  // RENDER TEXT CONTENT
  // ============================================================

  const renderTextContent = (
    text: string
  ) => {
    if (!text) {
      return (
        <span className="text-slate-400 dark:text-slate-600 italic text-[11px] font-medium">
          Not typed yet. Click Analyze/Edit in rows
          to save logs.
        </span>
      );
    }

    const parts = text.split(
      /\b([A-Z][A-Z0-9]+-[0-9]+)\b/g
    );

    if (parts.length === 1) {
      return (
        <span className="line-clamp-3 text-slate-700 dark:text-slate-350 leading-relaxed font-sans font-medium">
          {text}
        </span>
      );
    }

    const cleanBaseUrl = jiraBaseUrl
      ? jiraBaseUrl.replace(/\/$/, "")
      : "";

    return (
      <span className="line-clamp-3 text-slate-700 dark:text-slate-350 leading-relaxed font-sans font-medium">
        {parts.map((part, index) => {
          const isJiraKey = part.match(
            /^[A-Z][A-Z0-9]+-[0-9]+$/
          );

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

  // ============================================================
  // REGRESSION BREAKDOWN
  // ============================================================

  const regressionBreakdown = useMemo(() => {
    const map = new Map<string, number>();

    consolidatedTickets.forEach(
      ({ regressionType }) => {
        map.set(
          regressionType,
          (map.get(regressionType) || 0) + 1
        );
      }
    );

    return Array.from(map.entries()).sort(
      (a, b) => b[1] - a[1]
    );
  }, [consolidatedTickets]);

  // ============================================================
  // EXPORT EXCEL
  // ============================================================

  const handleExportExcel = () => {
    const data = filteredTickets.map(
      ({ issue, regressionType }) => {
        const {
          rootCause,
          actionPlan,
          status,
          username,
        } = getTicketAnalysisData(issue.id);

        let analysisStatus = "Not started";

        if (status === "implemented") {
          analysisStatus = "Implemented & Fixed";
        } else if (status === "ongoing") {
          analysisStatus = "Ongoing";
        }

        return {
          Key: issue.key,
          Project: "PT",
          "Regression Category":
            regressionType,
          "Ticket Summary":
            issue.fields.summary || "",
          "Jira Status":
            issue.fields.status?.name || "",
          Assignee:
            issue.fields.assignee?.displayName ||
            "Unassigned",
          Priority:
            issue.fields.priority?.name || "",
          "Created Date":
            issue.fields.created
              ? new Date(
                  issue.fields.created
                ).toLocaleDateString()
              : "",
          "Updated Date":
            issue.fields.updated
              ? new Date(
                  issue.fields.updated
                ).toLocaleDateString()
              : "",
          "Root Cause Details":
            rootCause || "",
          "Action Plan & Prevention Details":
            actionPlan || "",
          "Diagnostic Status":
            analysisStatus,
          "Analyzed By":
            username || "",
        };
      }
    );

    const worksheet =
      XLSX.utils.json_to_sheet(data);

    worksheet["!cols"] = [
      { wch: 12 },
      { wch: 10 },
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

    const workbook =
      XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "PT Regression Analysis"
    );

    XLSX.writeFile(
      workbook,
      `PT_Regression_Analysis_${new Date()
        .toISOString()
        .split("T")[0]}.xlsx`
    );
  };

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div className="space-y-6">

      {/* ========================================================
          HEADER
      ======================================================== */}

      <div className="flex items-center gap-3">
        <div className="p-2 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded-xl">
          <ClipboardList size={20} />
        </div>

        <div>
          <h2 className="text-lg font-black text-slate-800 dark:text-slate-100">
            PT Regression Metrics
          </h2>

          <p className="text-xs text-slate-400 dark:text-slate-500">
            Regression analysis and diagnostic tracking
          </p>
        </div>
      </div>

      {/* ========================================================
          KPI DASHBOARD
      ======================================================== */}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">

        {/* TOTAL */}

        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">

          <div className="space-y-2">

            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400 dark:text-slate-300">
              Total Regression Tickets
            </span>

            <div className="flex items-baseline gap-1.5">

              <h3 className="text-4xl font-black text-slate-800 dark:text-slate-100 tracking-tight">

                {isLoading ? (
                  <RefreshCw className="animate-spin text-indigo-500 inline h-8 w-8" />
                ) : (
                  stats.totalCount
                )}

              </h3>

              <span className="text-xs text-slate-400 font-bold dark:text-slate-300">
                in PT
              </span>

            </div>

          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 font-medium">
            Project <span className="font-bold text-blue-500">PT</span>
          </div>

        </div>

        {/* ANALYSIS COVERAGE */}

        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">

          <div className="space-y-2">

            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400 dark:text-slate-300">
              Analysis Coverage
            </span>

            <div className="flex items-baseline gap-1.5">

              <h3 className="text-4xl font-black text-indigo-600 dark:text-indigo-400 tracking-tight">
                {stats.percentAnalysed}%
              </h3>

              <span className="text-xs text-indigo-400 font-bold">
                {stats.analysedCount} of{" "}
                {stats.totalCount}
              </span>

            </div>

            <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">

              <div
                className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                style={{
                  width: `${stats.percentAnalysed}%`,
                }}
              />

            </div>

          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
            Diagnosed and Root Cause recorded
          </div>

        </div>

        {/* IMPLEMENTATION RATE */}

        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">

          <div className="space-y-2">

            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400 dark:text-slate-300">
              Implementation Rate
            </span>

            <div className="flex items-baseline gap-1.5">

              <h3 className="text-4xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
                {stats.percentImplemented}%
              </h3>

              <span className="text-xs text-emerald-500 font-bold">
                {stats.implementedCount} implemented
              </span>

            </div>

            <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">

              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                style={{
                  width: `${stats.percentImplemented}%`,
                }}
              />

            </div>

          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
            Fixes deployed with action plan verification
          </div>

        </div>

        {/* ONGOING */}

        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">

          <div className="space-y-2">

            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400 dark:text-slate-300">
              Ongoing Mitigation
            </span>

            <div className="flex items-baseline gap-1.5">

              <h3 className="text-4xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                {stats.ongoingCount}
              </h3>

              <span className="text-xs text-amber-500 font-bold">
                active tickets
              </span>

            </div>

          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-[10px] text-slate-400 font-bold uppercase tracking-widest dark:text-slate-300">
            PT active mitigation
          </div>

        </div>

      </div>

      {/* ========================================================
          REGRESSION BREAKDOWN
      ======================================================== */}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">

        <div className="flex items-center gap-2 mb-4">

          <div className="p-1.5 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded-lg">
            <BarChart3 size={16} />
          </div>

          <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-350 tracking-widest">
            PT Regression Breakdown
          </h4>

        </div>

        <div className="overflow-x-auto">

          <table className="w-full min-w-[500px]">

            <thead>

              <tr className="border-b border-slate-100 dark:border-slate-800">

                <th className="text-left text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-450 pb-3 pr-4">
                  Regression Category
                </th>

                <th className="text-right text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400 pb-3 px-4">
                  PT
                </th>

                <th className="text-right text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-300 pb-3 pl-4">
                  Total
                </th>

              </tr>

            </thead>

            <tbody>

              {regressionBreakdown.map(
                ([category, count]) => (
                  <tr
                    key={category}
                    className="border-b border-slate-50 dark:border-slate-800/50 last:border-0 hover:bg-slate-50/50 dark:hover:bg-slate-950/20 transition-colors"
                  >

                    <td className="py-3 pr-4">

                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        {category}
                      </span>

                    </td>

                    <td className="py-3 px-4 text-right">

                      <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
                        {count}
                      </span>

                    </td>

                    <td className="py-3 pl-4 text-right">

                      <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                        {count}
                      </span>

                    </td>

                  </tr>
                )
              )}

            </tbody>

          </table>

        </div>

      </div>

      {/* ========================================================
          FILTERS
      ======================================================== */}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">

          <div className="flex items-center gap-2">

            <div className="p-1.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-lg">
              <Filter size={16} />
            </div>

            <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-350 tracking-widest">
              Diagnostic Workbench Filters (
              {filteredTickets.length} matched)
            </h4>

          </div>

          <div className="flex items-center gap-4">

            <button
              onClick={handleExportExcel}
              disabled={
                filteredTickets.length === 0
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-900/30 rounded-xl transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download size={12} />
              Export to Excel
            </button>

            <button
              onClick={() => {
                setSearchTerm("");
                setSelectedType("All");
                setSelectedStatus("All");
              }}
              className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Clear All Filters
            </button>

          </div>

        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-4">

          {/* SEARCH */}

          <div className="lg:col-span-3 relative flex items-center">

            <Search
              size={14}
              className="absolute left-3 text-slate-400 dark:text-slate-300"
            />

            <input
              type="text"
              placeholder="Search by Key, Summary, Root Cause or Action Plan..."
              value={searchTerm}
              onChange={(e) =>
                setSearchTerm(e.target.value)
              }
              className="pl-9 pr-4 py-2 w-full text-xs font-medium bg-slate-50 border border-slate-200 dark:bg-slate-950/20 dark:border-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 rounded-xl outline-none focus:ring-1 focus:ring-indigo-300 dark:focus:ring-indigo-900 transition-all"
            />

          </div>

          {/* REGRESSION TYPE */}

          <div className="lg:col-span-2">

            <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1 dark:text-slate-300">
              Regression Category
            </label>

            <select
              value={selectedType}
              onChange={(e) =>
                setSelectedType(e.target.value)
              }
              className="w-full text-xs font-semibold py-2 px-3 border border-slate-200 dark:bg-slate-900 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl outline-none cursor-pointer focus:border-indigo-500 transition-all"
            >

              <option value="All">
                All regression types
              </option>

              <option value="Confirmed Regression">
                Confirmed Regression
              </option>

              <option value="Potential Regression">
                Potential Regression
              </option>

              <option value="No Regression">
                No Regression
              </option>

              <option value="IT ISD Regression">
                IT ISD Regression
              </option>

              <option value="MTF ISD Regression">
                MTF ISD Regression
              </option>

              <option value="HW Issues">
                HW Issues
              </option>

              <option value="R&D Issues">
                R&D Issues
              </option>

              <option value="AndiSDK Issues">
                AndiSDK Issues
              </option>

            </select>

          </div>

          {/* STATUS */}

          <div className="lg:col-span-2">

            <label className="block text-[9px] font-black uppercase text-slate-400 tracking-wider mb-1 dark:text-slate-300">
              Analysis Status
            </label>

            <select
              value={selectedStatus}
              onChange={(e) =>
                setSelectedStatus(e.target.value)
              }
              className="w-full text-xs font-semibold py-2 px-3 border border-slate-200 dark:bg-slate-900 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl outline-none cursor-pointer focus:border-indigo-500 transition-all"
            >

              <option value="All">
                All statuses
              </option>

              <option value="analysed">
                Any analysed
              </option>

              <option value="not_analysed">
                Not analysed yet
              </option>

              <option value="not_yet">
                Status: Not started
              </option>

              <option value="ongoing">
                Status: Ongoing
              </option>

              <option value="implemented">
                Status: Implemented &amp; Fixed
              </option>

            </select>

          </div>

        </div>

      </div>

      {/* ========================================================
          TICKET DATA GRID
      ======================================================== */}

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden min-h-[400px]">

        {filteredTickets.length === 0 ? (

          <div className="py-24 px-6 text-center space-y-3 flex flex-col items-center justify-center max-w-lg mx-auto">

            <div className="p-4 bg-slate-50 dark:bg-slate-950/40 rounded-full text-slate-400 dark:text-slate-300">
              <ClipboardList size={32} />
            </div>

            <h3 className="text-base font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
              No Regression Tickets Found
            </h3>

            <p className="text-xs text-slate-400 dark:text-slate-500 font-medium leading-relaxed">
              We couldn't match any PT regression
              tickets with your current filters.
            </p>

            <button
              onClick={() => {
                setSearchTerm("");
                setSelectedType("All");
                setSelectedStatus("All");
              }}
              className="mt-2 text-xs font-black uppercase tracking-widest bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 transition-all px-4 py-2.5 rounded-xl text-white dark:text-slate-900 shadow"
            >
              Reset Filters
            </button>

          </div>

        ) : (

          <div className="overflow-x-auto">

            <table className="w-full table-fixed min-w-[1000px]">

              <thead>

                <tr className="bg-slate-50/50 dark:bg-slate-950/20 border-b border-slate-200 dark:border-slate-800">

                  <th className="w-[12%] px-6 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Key &amp; Project
                  </th>

                  <th className="w-[15%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Regression Category
                  </th>

                  <th className="w-[18%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Ticket Summary
                  </th>

                  <th className="w-[22%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Root Cause
                  </th>

                  <th className="w-[22%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Action Plan &amp; Prevention
                  </th>

                  <th className="w-[11%] px-4 py-4 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-300">
                    Status
                  </th>

                </tr>

              </thead>

              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/40">

                {filteredTickets.map(
                  ({
                    issue,
                    regressionType,
                  }) => {

                    const {
                      rootCause,
                      actionPlan,
                      status,
                      isAnalysed,
                      username,
                    } = getTicketAnalysisData(
                      issue.id
                    );

                    const directLink = jiraBaseUrl
                      ? `${jiraBaseUrl.replace(
                          /\/$/,
                          ""
                        )}/browse/${issue.key}`
                      : "#";

                    return (
                      <tr
                        key={issue.id}
                        className="group hover:bg-slate-50/30 dark:hover:bg-slate-950/10 transition-colors"
                      >

                        {/* KEY & PROJECT */}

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

                          <div>

                            <span className="text-[8.5px] font-black tracking-widest uppercase px-2 py-0.5 rounded-full border bg-blue-50 border-blue-200 text-blue-600 dark:bg-blue-950/20 dark:border-blue-900/30 dark:text-blue-400">
                              PT
                            </span>

                          </div>

                        </td>

                        {/* REGRESSION CATEGORY */}

                        <td className="px-4 py-4 align-top">

                          <span
                            className={`inline-block text-[9.5px] font-bold border rounded-lg px-2 py-1 shadow-sm ${getRegressionTypeBadge(
                              regressionType
                            )}`}
                          >
                            {regressionType}
                          </span>

                        </td>

                        {/* SUMMARY */}

                        <td className="px-4 py-4 align-top">

                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                            {issue.fields.summary}
                          </p>

                        </td>

                        {/* ROOT CAUSE */}

                        <td className="px-4 py-4 align-top text-xs">

                          <div className="max-h-[100px] overflow-y-auto scrollbar-thin space-y-1">

                            <div>
                              {renderTextContent(
                                rootCause
                              )}
                            </div>

                            {username && (
                              <div className="text-[9px] text-indigo-500 font-bold dark:text-indigo-400 font-mono uppercase tracking-wide mt-1">
                                BY: {username}
                              </div>
                            )}

                          </div>

                        </td>

                        {/* ACTION PLAN */}

                        <td className="px-4 py-4 align-top text-xs text-slate-600 dark:text-slate-400 font-medium">

                          <div className="max-h-[100px] overflow-y-auto scrollbar-thin">
                            {renderTextContent(
                              actionPlan
                            )}
                          </div>

                        </td>

                        {/* STATUS */}

                        <td className="px-4 py-4 align-top space-y-2">

                          <div>
                            {getStatusBadge(status)}
                          </div>

                          <div>

                            <button
                              onClick={() =>
                                setAnalyzingTicket({
                                  id: issue.id,
                                  key: issue.key,
                                })
                              }
                              className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 flex items-center gap-1 transition-colors cursor-pointer bg-transparent border-0"
                            >

                              <Edit3 size={10} />

                              {isAnalysed
                                ? "Edit Analysis"
                                : "Analyze ticket"}

                            </button>

                          </div>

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

      {/* ========================================================
          TICKET ANALYSIS MODAL
      ======================================================== */}

      {analyzingTicket && (
        <TicketAnalysis
          issueId={analyzingTicket.id}
          issueKey={analyzingTicket.key}
          feedback={
            issueFeedback[
              analyzingTicket.id
            ] || {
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
        />
      )}

    </div>
  );
};