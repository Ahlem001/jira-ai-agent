import React, { useState, useEffect } from "react";
import { Save, ClipboardList, CheckCircle, Clock, Calendar, Globe, Trash2, Edit2, Play, AlertCircle, ChevronDown, ChevronUp, ExternalLink, X } from "lucide-react";
import { JiraIssue } from "../types/jira";

export interface HistoryEntry {
  id: string;
  rootCause: string;
  actionPlan: string;
  actionStatus: string;
  date: string;
  timezone: string;
  username?: string;
}

interface TicketAnalysisProps {
  issueId: string;
  issueKey: string;
  feedback: {
    notes?: any[];
    isBlocked?: boolean;
    rootCause?: string;
    actionPlan?: string;
    actionStatus?: string;
    rootCauseLastSaved?: string;
    actionPlanLastSaved?: string;
    rootCauseLastSavedBy?: string;
    timezone?: string;
    history?: HistoryEntry[];
  };
  updateFeedback: (updates: any) => void;
  isDarkTheme?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
  isRejectionAnalysis?: boolean;
}

// Utility to retrieve saved JIRA Configuration Base URL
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

// Utility to retrieve saved JIRA Email as Username
const getJiraConfigUsername = (): string => {
  try {
    const saved = localStorage.getItem("jira_config");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.email) {
        return parsed.email.split("@")[0].toLowerCase();
      }
    }
  } catch (e) {
    // Ignore
  }
  return "ahleeemdabbous3";
};

// Return parsed React element chunks replacing Key-numbers with anchor elements
export const renderTextWithTicketLinks = (text: string, baseUrl: string) => {
  if (!text) return <span className="text-slate-400 dark:text-slate-600 italic text-xs">No analysis content.</span>;

  // Pattern: matches keys like ABC-123, MYPROJ-82476, etc. Ensure we split around them
  const parts = text.split(/\b([A-Z][A-Z0-9]+-[0-9]+)\b/g);

  if (parts.length === 1) {
    return <span className="whitespace-pre-wrap">{text}</span>;
  }

  const cleanBaseUrl = baseUrl ? baseUrl.replace(/\/$/, "") : "";

  return (
    <span className="whitespace-pre-wrap">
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
              className="inline-flex items-center gap-0.5 font-mono text-[11px] font-black text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded border border-blue-200/50 dark:border-blue-900/40 transition-all mx-0.5"
              onClick={(e) => {
                if (!cleanBaseUrl) {
                  e.preventDefault();
                  alert(`Please configure your Jira integration URL to browse directly to ticket ${part}`);
                }
              }}
              title={`Click to view ticket ${part}`}
            >
              {part}
              <ExternalLink size={8} className="opacity-70" />
            </a>
          );
        }
        return part;
      })}
    </span>
  );
};

export const TicketAnalysis: React.FC<TicketAnalysisProps> = ({
  issueId,
  issueKey,
  feedback,
  updateFeedback,
  isDarkTheme = true,
  isOpen = false,
  onClose,
  isRejectionAnalysis = false,
}) => {
  const AUTHORIZED_EDITORS = ["ahleeemdabbous3", "zguermazi", "nkeskes", "snsir"];
  const currentUsername = getJiraConfigUsername();
  const isAuthorizedToEdit = AUTHORIZED_EDITORS.includes(currentUsername);

  const [rootCause, setRootCause] = useState(feedback.rootCause || "");
  const [actionPlan, setActionPlan] = useState(feedback.actionPlan || "");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(true);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const jiraBaseUrl = getJiraConfigUrl();

  // Synchronize local states if feedback prop changes from outside
  useEffect(() => {
    setRootCause(feedback.rootCause || "");
    setActionPlan(feedback.actionPlan || "");
    setEditingEntryId(null);
    setIsSaved(true);
  }, [feedback.rootCause, feedback.actionPlan, issueId]);

  // Track if there are unsaved changes
  useEffect(() => {
    if (editingEntryId) {
      const entry = feedback.history?.find((h) => h.id === editingEntryId);
      if (entry) {
        const isCurrentRootCauseMatched = (entry.rootCause || "") === rootCause;
        const isCurrentActionPlanMatched = (entry.actionPlan || "") === actionPlan;
        setIsSaved(isCurrentRootCauseMatched && isCurrentActionPlanMatched);
        return;
      }
    }
    const isCurrentRootCauseMatched = (feedback.rootCause || "") === rootCause;
    const isCurrentActionPlanMatched = (feedback.actionPlan || "") === actionPlan;
    setIsSaved(isCurrentRootCauseMatched && isCurrentActionPlanMatched);
  }, [rootCause, actionPlan, feedback.rootCause, feedback.actionPlan, editingEntryId, feedback.history]);

  // Trap scroll/cleanup when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  const getLocalTimeDetails = () => {
    const now = new Date();
    const dateStr = now.toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
    const tzStr = new Intl.DateTimeFormat(undefined, {
      timeZoneName: "short"
    }).formatToParts(now).find(p => p.type === "timeZoneName")?.value || "";

    return { dateStr, tzStr };
  };

  const handleSave = () => {
    if (!rootCause.trim() && !actionPlan.trim()) {
      return;
    }

    const { dateStr, tzStr } = getLocalTimeDetails();
    const cleanRootCause = rootCause.trim();
    const cleanActionPlan = actionPlan.trim();
    const currentUsername = getJiraConfigUsername();

    const currentHistory = feedback.history || [];

    if (editingEntryId) {
      // Edit the existing log directly without creating a new duplicate
      const updatedHistory = currentHistory.map((item) => {
        if (item.id === editingEntryId) {
          return {
            ...item,
            rootCause: cleanRootCause,
            actionPlan: cleanActionPlan,
            date: dateStr,
            timezone: tzStr,
            username: currentUsername,
          };
        }
        return item;
      });

      updateFeedback({
        rootCause: "",
        actionPlan: "",
        actionStatus: updatedHistory.find((h) => h.id === editingEntryId)?.actionStatus || "not_yet",
        rootCauseLastSaved: dateStr,
        actionPlanLastSaved: dateStr,
        rootCauseLastSavedBy: currentUsername,
        timezone: tzStr,
        history: updatedHistory,
      });

      setRootCause("");
      setActionPlan("");
      setEditingEntryId(null);
      setIsSaved(true);
    } else {
      // Create a new history entry (default action plan status on new entry is "not_yet")
      const newHistoryEntry: HistoryEntry = {
        id: Math.random().toString(36).substring(2, 11),
        rootCause: cleanRootCause,
        actionPlan: cleanActionPlan,
        actionStatus: "not_yet",
        date: dateStr,
        timezone: tzStr,
        username: currentUsername,
      };

      const updatedHistory = [newHistoryEntry, ...currentHistory].slice(0, 30);

      // Update parent state: empty input fields of rootCause/actionPlan, set active status
      updateFeedback({
        rootCause: "",
        actionPlan: "",
        actionStatus: updatedHistory[0]?.actionStatus || "not_yet",
        rootCauseLastSaved: dateStr,
        actionPlanLastSaved: dateStr,
        rootCauseLastSavedBy: currentUsername,
        timezone: tzStr,
        history: updatedHistory,
      });

      // Clear local edit inputs
      setRootCause("");
      setActionPlan("");
      setIsSaved(true);
    }
  };

  const deleteHistoryEntry = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const currentHistory = feedback.history || [];
    const updatedHistory = currentHistory.filter((item) => item.id !== id);
    const updates: any = {
      history: updatedHistory,
    };
    if (updatedHistory.length > 0) {
      updates.actionStatus = updatedHistory[0].actionStatus || "not_yet";
    } else {
      updates.actionStatus = "not_yet";
    }
    if (editingEntryId === id) {
      setEditingEntryId(null);
      setRootCause("");
      setActionPlan("");
    }
    updateFeedback(updates);
  };

  const restoreHistoryEntry = (entry: HistoryEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    setRootCause(entry.rootCause);
    setActionPlan(entry.actionPlan);
    setEditingEntryId(entry.id);
    setIsSaved(true);
  };

  const handleUpdateHistoryStatus = (entryId: string, newStatus: string) => {
    const currentHistory = feedback.history || [];
    const updatedHistory = currentHistory.map((item) => {
      if (item.id === entryId) {
        return { ...item, actionStatus: newStatus };
      }
      return item;
    });

    const updates: any = {
      history: updatedHistory,
    };

    // If this is the most recently saved entry, synchronize its status with the current state status too
    if (currentHistory.length > 0 && currentHistory[0].id === entryId) {
      updates.actionStatus = newStatus;
    }

    updateFeedback(updates);
  };

  const hasContent = rootCause.trim() || actionPlan.trim();
  const historyCount = feedback.history?.length || 0;

  // Get status color mappings
  const getStatusBadgeStyles = (status: string) => {
    switch (status) {
      case "implemented":
      case "accepted":
      case "accepted by Quality team":
      case "qual_proceed":
      case "Qual Proceed":
        return "bg-emerald-50 text-emerald-700 border-emerald-250 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/40";
      case "ongoing":
      case "rejected":
      case "rejected by Quality team":
        return "bg-rose-50 text-rose-700 border-rose-250 dark:bg-rose-950/45 dark:text-rose-400 dark:border-rose-900/40";
      case "not_yet":
      case "not yet":
      default:
        return "bg-slate-50 text-slate-600 border-slate-205 dark:bg-slate-900/40 dark:text-slate-400 dark:border-slate-800/40";
    }
  };

  const getStatusLabel = (status: string) => {
    if (isRejectionAnalysis) {
      switch (status) {
        case "qual_proceed":
        case "Qual Proceed":
        case "implemented":
        case "accepted":
        case "accepted by Quality team":
        case "ongoing":
        case "rejected":
        case "rejected by Quality team":
          return "Qual Proceed";
        case "not_yet":
        case "not yet":
        default:
          return "not yet";
      }
    } else {
      switch (status) {
        case "implemented":
          return "Implemented & Fixed";
        case "ongoing":
          return "Ongoing";
        case "not_yet":
        default:
          return "Not yet";
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6 overflow-hidden">
      {/* Blurred Backdrop Overlay */}
      <div 
        className="fixed inset-0 bg-slate-900/70 backdrop-blur-md transition-opacity duration-300" 
        onClick={onClose}
      />

      {/* Spacious Modal Content Panel */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-5xl w-full max-h-[85vh] overflow-y-auto relative z-10 flex flex-col animate-in fade-in zoom-in-95 duration-200 scrollbar-thin">
        {/* Modal Top Header Bar */}
        <div className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-205/60 dark:border-slate-805 px-6 py-4 flex items-center justify-between z-25">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950 rounded-xl">
              <ClipboardList className="text-indigo-600 dark:text-indigo-400" size={20} />
            </div>
            <div>
              <h2 className="text-base md:text-lg font-black text-slate-805 dark:text-slate-50 uppercase tracking-tight">
                Root Causes & Action Plans Workspace
              </h2>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs font-mono font-black text-blue-600 dark:text-blue-400">
                  {issueKey}
                </span>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">
                  • Interactive diagnostic workbench
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-all cursor-pointer border border-transparent dark:text-slate-300"
            title="Close workspace"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body: Spacious Interactive Grid */}
        <div className="p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 md:gap-8 overflow-y-auto">
          {/* Left Column: Spacious Entry Form (7/12 width) */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-slate-50/40 dark:bg-slate-950/20 p-5 rounded-2xl border border-slate-100 dark:border-slate-850/40 space-y-5">
              <h3 className="text-[11px] font-black uppercase text-indigo-600 dark:text-indigo-400 tracking-widest flex items-center gap-1">
                <Edit2 size={11} /> Write Diagnostic Parameters
              </h3>



              {/* Root Cause Inputs */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider flex justify-between items-center">
                  <span>Root Cause description</span>
                  {feedback.rootCauseLastSaved && (
                    <span className="font-mono text-[9px] text-slate-400 dark:text-slate-650 flex items-center gap-1 normal-case font-bold">
                      <Clock size={9} /> Saved: {feedback.rootCauseLastSaved} {feedback.rootCauseLastSavedBy && `by ${feedback.rootCauseLastSavedBy}`}
                    </span>
                  )}
                </label>
                <textarea
                  placeholder={isAuthorizedToEdit ? "Analyze and explain exactly why this ticket happened... (Mention other cross-ticket IDs like PRJ-123 for live clickable links!)" : "No diagnostic analyses logged."}
                  value={rootCause}
                  onChange={(e) => setRootCause(e.target.value)}
                  readOnly={!isAuthorizedToEdit}
                  className={`w-full text-xs font-medium bg-white hover:bg-slate-50/40 border border-slate-200/90 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-150 dark:bg-slate-900/60 dark:hover:bg-slate-900 dark:border-slate-800 dark:focus:border-indigo-500 rounded-xl p-3.5 outline-none transition-all placeholder-slate-400 dark:placeholder-slate-600 text-slate-850 dark:text-slate-200 min-h-[120px] max-h-[220px] font-sans leading-relaxed shadow-sm ${!isAuthorizedToEdit ? "opacity-60 cursor-not-allowed bg-slate-50/20" : ""}`}
                />
              </div>

              {/* Action Plan Inputs */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider flex justify-between items-center">
                  <span>Action Plan &amp; Prevention Measures</span>
                  {feedback.actionPlanLastSaved && (
                    <span className="font-mono text-[9px] text-slate-400 dark:text-slate-650 flex items-center gap-1 normal-case font-bold">
                      <Clock size={9} /> Saved: {feedback.actionPlanLastSaved} {feedback.rootCauseLastSavedBy && `by ${feedback.rootCauseLastSavedBy}`}
                    </span>
                  )}
                </label>
                <textarea
                  placeholder={isAuthorizedToEdit ? "Detail immediate mitigation steps and robust prevention actions to ensure this issue doesn't reoccur..." : "No preventive action plans logged."}
                  value={actionPlan}
                  onChange={(e) => setActionPlan(e.target.value)}
                  readOnly={!isAuthorizedToEdit}
                  className={`w-full text-xs font-medium bg-white hover:bg-slate-50/40 border border-slate-200/90 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-150 dark:bg-slate-900/60 dark:hover:bg-slate-900 dark:border-slate-800 dark:focus:border-indigo-500 rounded-xl p-3.5 outline-none transition-all placeholder-slate-400 dark:placeholder-slate-600 text-slate-850 dark:text-slate-200 min-h-[120px] max-h-[220px] font-sans leading-relaxed shadow-sm ${!isAuthorizedToEdit ? "opacity-60 cursor-not-allowed bg-slate-50/20" : ""}`}
                />
              </div>

              {/* Save Bar & Unsaved Notification */}
              <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-200/40 dark:border-slate-800/60">
                {!isSaved ? (
                  <span className="text-[10px] text-orange-600 dark:text-orange-400 font-black flex items-center gap-1.5 uppercase tracking-wider">
                    <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                    {editingEntryId ? "Editing existing log..." : "Unsaved entry drafting..."}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5 font-bold uppercase tracking-wider">
                    {hasContent ? (
                      <>
                        <CheckCircle size={11} className="text-emerald-500" />
                        <span>Changes recorded ({editingEntryId ? "Saved to selected entry" : "New log auto-saved"})</span>
                      </>
                    ) : (
                      <span className="italic flex items-center gap-1 normal-case font-medium">
                        <AlertCircle size={10} className="text-slate-400 dark:text-slate-300" />
                        Fill items and hit save to append a record log.
                      </span>
                    )}
                  </span>
                )}

                {isAuthorizedToEdit && (
                  <div className="flex items-center gap-2">
                    {editingEntryId && (
                      <button
                        type="button"
                        onClick={() => {
                          setRootCause("");
                          setActionPlan("");
                          setEditingEntryId(null);
                          setIsSaved(true);
                        }}
                        className="px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer shadow-sm"
                      >
                        Cancel Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={isSaved}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all shadow-md cursor-pointer ${
                        isSaved
                          ? "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed dark:bg-slate-900/40 dark:border-slate-805 dark:text-slate-600"
                          : "bg-indigo-600 hover:bg-indigo-700 border-indigo-700 text-white hover:scale-[1.01]"
                      }`}
                    >
                      <Save size={12} />
                      {editingEntryId ? "Update existing log" : "Save as new log"}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Parsed Live References Card */}
            {showLivePreview && (rootCause.trim() || actionPlan.trim()) && (
              <div className="p-5 bg-blue-50/10 dark:bg-blue-950/10 rounded-2xl border border-blue-100/40 dark:border-blue-900/30 text-xs space-y-3 shadow-inner">
                <div className="flex items-center justify-between border-b border-blue-100/30 dark:border-blue-900/20 pb-2">
                  <span className="text-[9px] font-black text-blue-500 dark:text-blue-400 uppercase tracking-widest flex items-center gap-1">
                    <Play size={10} /> Live Clickable ticket parsing
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLivePreview(false)}
                    className="text-[9px] text-slate-400 hover:text-slate-500 dark:text-slate-550 dark:hover:text-slate-400 uppercase font-black tracking-wider cursor-pointer bg-transparent border-0"
                  >
                    Hide preview
                  </button>
                </div>
                {rootCause.trim() && (
                  <div className="space-y-1">
                    <div className="text-[9px] text-slate-400 dark:text-slate-500 uppercase font-black tracking-wider">Draft Root Cause:</div>
                    <div className="pl-2 border-l-2 border-slate-100 dark:border-slate-800 text-[12px] font-sans text-slate-700 dark:text-slate-200 leading-relaxed">
                      {renderTextWithTicketLinks(rootCause, jiraBaseUrl)}
                    </div>
                  </div>
                )}
                {actionPlan.trim() && (
                  <div className="space-y-1 pt-2">
                    <div className="text-[9px] text-slate-400 dark:text-slate-500 uppercase font-black tracking-wider">Draft Action Plan:</div>
                    <div className="pl-2 border-l-2 border-slate-100 dark:border-slate-800 text-[12px] font-sans text-slate-700 dark:text-slate-200 leading-relaxed">
                      {renderTextWithTicketLinks(actionPlan, jiraBaseUrl)}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Historical Logs & Interactive Statuses (5/12 width) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-slate-50/40 dark:bg-slate-950/20 p-5 rounded-2xl border border-slate-100 dark:border-slate-850/40 h-full flex flex-col justify-start">
              <div className="flex items-center justify-between border-b border-slate-200/50 dark:border-slate-800 pb-2.5 mb-3">
                <h3 className="text-[11px] font-black uppercase text-slate-550 dark:text-slate-400 tracking-widest flex items-center gap-1.5">
                  <Globe size={13} className="text-slate-400 dark:text-slate-300" /> System Historical logs ({historyCount})
                </h3>
                {historyCount > 0 && (
                  <span className="text-[8px] font-bold font-mono px-2 py-0.5 rounded bg-blue-50/60 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-100/40">
                    Auto-saved offline
                  </span>
                )}
              </div>

              {historyCount === 0 ? (
                <div className="py-12 px-4 text-center flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 space-y-2">
                  <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-900 flex items-center justify-center">
                    <AlertCircle size={18} />
                  </div>
                  <p className="text-xs font-bold uppercase tracking-wider">No Logged Records Yet</p>
                  <p className="text-[11px] font-medium leading-relaxed max-w-xs text-slate-450 dark:text-slate-500">
                    Draft parameters on the left and save to write diagnostic states and action status options.
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5 max-h-[500px] overflow-y-auto pr-1 scrollbar-thin">
                  {feedback.history?.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-3.5 border border-slate-200/70 dark:border-slate-805 bg-white dark:bg-slate-900 rounded-xl space-y-2.5 relative group shadow-sm hover:border-indigo-200 dark:hover:border-indigo-900 transition-all duration-200"
                    >
                      {/* Header bar within history entry panel */}
                      <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-805/30 pb-1.5 flex-wrap gap-1.5">
                        <span className="text-[9px] font-mono font-bold text-indigo-500 dark:text-indigo-400 uppercase flex items-center gap-1">
                          <Calendar size={8} /> {entry.date} ({entry.timezone}){entry.username && ` • By ${entry.username}`}
                        </span>

                        {/* Dropdown in Historical logs ONLY for updating status */}
                        <div className="flex items-center gap-1">
                          <span className="text-[8px] text-slate-400 uppercase font-black dark:text-slate-300">Status:</span>
                          <select
                            value={entry.actionStatus || "not_yet"}
                            onChange={(e) => {
                              handleUpdateHistoryStatus(entry.id, e.target.value);
                            }}
                            disabled={!isAuthorizedToEdit}
                            className={`text-[8.5px] font-sans font-black px-2 py-0.5 rounded-md border outline-none transition-all ${
                              !isAuthorizedToEdit ? "cursor-not-allowed opacity-80" : "cursor-pointer hover:brightness-95 dark:hover:brightness-110"
                            } ${getStatusBadgeStyles(entry.actionStatus || "not_yet")}`}
                            title={isAuthorizedToEdit ? "Update status for this specific action plan" : "Status editing is restricted"}
                          >
                            {isRejectionAnalysis ? (
                              <>
                                <option value="not_yet" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-bold">not yet</option>
                                <option value="qual_proceed" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-bold font-sans">Qual Proceed</option>
                              </>
                            ) : (
                              <>
                                <option value="not_yet" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-bold">Not yet</option>
                                <option value="ongoing" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-bold">Ongoing</option>
                                <option value="implemented" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-bold font-sans">Implemented</option>
                              </>
                            )}
                          </select>
                        </div>
                      </div>

                      {/* Root Cause detail */}
                      {entry.rootCause && (
                        <div className="space-y-0.5">
                          <div className="text-[9px] font-black uppercase text-slate-400 tracking-wider dark:text-slate-300">Root Cause:</div>
                          <div className="text-[11.5px] text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                            {renderTextWithTicketLinks(entry.rootCause, jiraBaseUrl)}
                          </div>
                        </div>
                      )}

                      {/* Action Plan detail */}
                      {entry.actionPlan && (
                        <div className="space-y-0.5">
                          <div className="text-[9px] font-black uppercase text-slate-400 tracking-wider dark:text-slate-300">Action Plan:</div>
                          <div className="text-[11.5px] text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                            {renderTextWithTicketLinks(entry.actionPlan, jiraBaseUrl)}
                          </div>
                        </div>
                      )}

                      {/* Restore and trash action options */}
                      {isAuthorizedToEdit && (
                        <div className="flex justify-end gap-2 pt-1 opacity-60 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={(e) => restoreHistoryEntry(entry, e)}
                            className="text-[9px] font-bold uppercase text-indigo-600 hover:text-indigo-700 hover:underline flex items-center gap-0.5 bg-transparent border-0 cursor-pointer"
                            title="Restore parameters as current active inputs for editing"
                          >
                            <Edit2 size={8} /> Restore Draft
                          </button>
                          <button
                            type="button"
                            onClick={(e) => deleteHistoryEntry(entry.id, e)}
                            className="text-slate-400 hover:text-red-500 transition-colors bg-transparent border-0 cursor-pointer dark:text-slate-300"
                            title="Delete this historical entry permanently"
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface StickyIssueCardProps {
  issue: JiraIssue;
  config: any;
  feedback: any;
  updateFeedback: (updates: any) => void;
  getJiraLink: (url: string, key: string) => string;
}

export const StickyIssueCard: React.FC<StickyIssueCardProps> = ({
  issue,
  config,
  feedback,
  updateFeedback,
  getJiraLink,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  // Status visual badge helpers
  const getStatusBadge = (status: "not_yet" | "ongoing" | "implemented" | undefined) => {
    switch (status) {
      case "implemented":
        return <span className="text-[8px] font-sans font-black bg-emerald-950/40 text-emerald-400 border border-emerald-9900/50 px-2 py-0.5 rounded shadow-sm uppercase tracking-wide">Implemented</span>;
      case "ongoing":
        return <span className="text-[8px] font-sans font-black bg-amber-955/40 text-amber-400 border border-amber-900/50 px-2 py-0.5 rounded shadow-sm uppercase tracking-wide">Ongoing</span>;
      case "not_yet":
        return <span className="text-[8px] font-sans font-black bg-slate-850/40 text-slate-400 border border-slate-800/50 px-2 py-0.5 rounded shadow-sm uppercase tracking-wide dark:text-slate-300">Not Started</span>;
      default:
        return null;
    }
  };

  return (
    <div
      className="bg-slate-800/50 border border-slate-700/50 p-4 rounded-xl hover:border-blue-500/50 transition-all group/card flex flex-col justify-between"
    >
      <div>
        <div className="flex justify-between items-start mb-2">
          <a
            href={config ? getJiraLink(config.url, issue.key) : "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-mono font-black text-blue-400 hover:underline"
          >
            {issue.key}
          </a>
          <div className="flex items-center gap-1.5">
            {getStatusBadge(feedback.actionStatus)}
            {((feedback.history && feedback.history.length > 0) || feedback.rootCause) && !feedback.actionStatus && (
              <span className="text-[8px] font-mono uppercase bg-indigo-950/55 dark:bg-indigo-950/80 text-indigo-400 border border-indigo-900/50 px-1.5 py-0.5 rounded cursor-help" title={`Saved analysis history detected.`}>
                Analysed
              </span>
            )}
            <span className="text-[9px] bg-slate-900 text-slate-500 px-1.5 py-0.5 rounded border border-slate-700 dark:text-slate-300">
              {issue.fields.priority?.name || "N/A"}
            </span>
          </div>
        </div>
        <p className="text-slate-200 text-xs font-medium leading-relaxed mb-3">
          {issue.fields.summary}
        </p>
      </div>

      <div className="mt-2 pt-2 border-t border-slate-700/30 flex flex-col gap-1.5">
        <button
          onClick={() => setIsExpanded(true)}
          className="w-full flex items-center justify-between text-left text-[9px] font-black uppercase tracking-widest text-slate-400 hover:text-white transition-colors bg-transparent border-0 cursor-pointer py-1 dark:text-slate-300"
        >
          <span className="flex items-center gap-1">
            <ClipboardList size={10} className="text-indigo-400" />
            Root causes &amp; Action plans
          </span>
          <ChevronDown size={10} />
        </button>

        {isExpanded && (
          <TicketAnalysis
            issueId={issue.id}
            issueKey={issue.key}
            feedback={feedback}
            updateFeedback={updateFeedback}
            isDarkTheme={true}
            isOpen={isExpanded}
            onClose={() => setIsExpanded(false)}
          />
        )}
      </div>
    </div>
  );
};
