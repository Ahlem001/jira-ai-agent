import React, { useState, useMemo, useEffect } from "react";
import { 
  Layers, Search, Filter, RefreshCw, CheckCircle2, Clock, 
  ExternalLink, BarChart3, Edit3, ArrowUpRight, HelpCircle, AlertTriangle, Play,
  Folder, User, ChevronRight, PieChart, Info, Download, Tag
} from "lucide-react";
import { JiraIssue, Sprint } from "../types/jira";
import { TicketAnalysis } from "./TicketAnalysis";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart as RechartsPieChart,
  Pie,
  Cell
} from "recharts";

interface SprintsAnalysisProps {
  allIssues: JiraIssue[];
  uniqueSprints: Sprint[];
  issueFeedback: Record<string, any>;
  updateFeedbackForIssue: (issueId: string, updates: any) => void;
  isLoading: boolean;
  q2PlannedIssues?: JiraIssue[];
  q2UnplannedIssues?: JiraIssue[];
}

export const SprintsAnalysis: React.FC<SprintsAnalysisProps> = ({
  allIssues: rawAllIssues = [],
  uniqueSprints = [],
  issueFeedback = {},
  updateFeedbackForIssue,
  isLoading = false,
  q2PlannedIssues = [],
  q2UnplannedIssues = [],
}) => {
  const allIssues = useMemo(() => {
    const uniqueMap = new Map<string, JiraIssue>();
    rawAllIssues.forEach((issue) => {
      if (issue && issue.key) {
        uniqueMap.set(issue.key, issue);
      }
    });
    q2PlannedIssues.forEach((issue) => {
      if (issue && issue.key) {
        uniqueMap.set(issue.key, issue);
      }
    });
    q2UnplannedIssues.forEach((issue) => {
      if (issue && issue.key) {
        uniqueMap.set(issue.key, issue);
      }
    });
    return Array.from(uniqueMap.values());
  }, [rawAllIssues, q2PlannedIssues, q2UnplannedIssues]);

  // Local UI filters state
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSprintId, setSelectedSprintId] = useState<number | "All">("All");
  const [activeProjectTab, setActiveProjectTab] = useState<"All" | "TEF" | "HOPE" | "CIP">("All");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [chartMetric, setChartMetric] = useState<"SP" | "Count">("SP");
  const [projectTrendsTab, setProjectTrendsTab] = useState<"All" | "TEF" | "HOPE" | "CIP">("All");
  const [showOnlyQ2, setShowOnlyQ2] = useState(false);
  const [sprintProjectFilter, setSprintProjectFilter] = useState<"All" | "TEF" | "HOPE" | "CIP">("All");

  const q2AllIssues = useMemo(() => [...q2PlannedIssues, ...q2UnplannedIssues], [q2PlannedIssues, q2UnplannedIssues]);
  const q2AllIssuesKeys = useMemo(() => new Set(q2AllIssues.map(issue => issue.key)), [q2AllIssues]);

  const q2Stats = useMemo(() => {
    const totalQ2Count = q2AllIssues.length;
    if (totalQ2Count === 0) return null;

    let completedQ2Count = 0;
    let inProgressQ2Count = 0;
    let toDoQ2Count = 0;

    q2AllIssues.forEach(issue => {
      const name = issue.fields.status?.name?.toLowerCase() || "";
      const cat = issue.fields.status?.statusCategory?.name?.toLowerCase() || "";
      const isDone = name === "resolved" || name === "closed" || name === "done" || cat === "done" || cat === "complete";
      const isInProgress = cat === "in progress" || name === "in progress";

      if (isDone) {
        completedQ2Count++;
      } else if (isInProgress) {
        inProgressQ2Count++;
      } else {
        toDoQ2Count++;
      }
    });

    const rate = totalQ2Count > 0 ? Math.round((completedQ2Count / totalQ2Count) * 100) : 0;

    return {
      totalQ2Count,
      completedQ2Count,
      inProgressQ2Count,
      toDoQ2Count,
      completionRate: rate,
      plannedCount: q2PlannedIssues.length,
      unplannedCount: q2UnplannedIssues.length,
    };
  }, [q2AllIssues, q2PlannedIssues, q2UnplannedIssues]);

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

  // Helper to get sprints consistent with App.tsx
  const getSprintsForIssue = (issue: JiraIssue): Sprint[] => {
    const fields = issue.fields;
    if (!fields) return [];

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

  // Helper to retrieve story points for a ticket
  const getStoryPoints = (issue: JiraIssue): number => {
    if (!issue || !issue.fields) return 0;
    const val =
      issue.fields.customfield_10508 ||
      issue.fields.customfield_10016 ||
      issue.fields.customfield_25088 ||
      issue.fields.storyPoints ||
      0;
    return typeof val === "number" ? val : parseFloat(val) || 0;
  };

  // Helper to determine the project tag (TEF, HOPE, CIP)
  const getProjectName = (issue: JiraIssue): "TEF" | "HOPE" | "CIP" | string => {
    if (!issue || !issue.key) return "TEF";
    if (issue.key.startsWith("HOPE-")) return "HOPE";
    if (issue.key.startsWith("CIP-")) return "CIP";
    if (issue.key.startsWith("TEF-")) return "TEF";
    return issue.key.split("-")[0] || "TEF";
  };

  // Helper to retrieve the last sprint added to an issue based on history, falling back to maximum ID
  const getLastSprintForIssue = (issue: JiraIssue, issueSprints: Sprint[]): Sprint | null => {
    if (issueSprints.length === 0) return null;
    if (issueSprints.length === 1) return issueSprints[0];

    let lastHistorySprintId: number | null = null;
    let fallbackLastHistorySprintName: string | null = null;

    if (issue.changelog?.histories) {
      // Sort histories by created date descending (newest first)
      const sortedHistories = [...issue.changelog.histories].sort((a, b) => {
        const da = new Date(a.created || 0).getTime();
        const db = new Date(b.created || 0).getTime();
        return db - da;
      });

      for (const history of sortedHistories) {
        if (!history.items) continue;
        const sprintItemRaw = history.items.find((item) => {
          const lowerField = (item.field || "").toLowerCase();
          return (
            lowerField === "sprint" ||
            lowerField === "customfield_10020" ||
            lowerField === "customfield_10500"
          );
        });

        if (sprintItemRaw) {
          const sprintItem = sprintItemRaw as any;
          if (sprintItem.to && !isNaN(Number(sprintItem.to))) {
            lastHistorySprintId = Number(sprintItem.to);
            break;
          }
          if (sprintItem.toString) {
            fallbackLastHistorySprintName = sprintItem.toString;
            break;
          }
        }
      }
    }

    if (lastHistorySprintId !== null) {
      const match = issueSprints.find((s) => s.id === lastHistorySprintId);
      if (match) return match;
    }

    if (fallbackLastHistorySprintName) {
      const lowerName = fallbackLastHistorySprintName.toLowerCase();
      let bestMatch: Sprint | null = null;
      let lastIndex = -1;
      issueSprints.forEach((s) => {
        const idx = lowerName.lastIndexOf(s.name.toLowerCase());
        if (idx !== -1 && idx > lastIndex) {
          lastIndex = idx;
          bestMatch = s;
        }
      });
      if (bestMatch) return bestMatch;
    }

    // Default Fallback: return the sprint with the MAXIMUM ID (the latest created sprint of this issue)
    const sortedById = [...issueSprints].sort((a, b) => b.id - a.id);
    return sortedById[0];
  };

  // 1. Classify tickets by sprint and by project (TEF, HOPE, CIP)
  const sprintClassificationDataset = useMemo(() => {
    const defaultSprintsMap = new Map<number, { sprint: Sprint; key: string, issues: JiraIssue[] }>();
    const noSprintIssues: JiraIssue[] = [];

    // Initialize all known uniqueSprints
    uniqueSprints.forEach((s) => {
      defaultSprintsMap.set(s.id, {
        sprint: s,
        key: s.name,
        issues: [],
      });
    });

    // Bucket each issue into its last sprint
    allIssues.forEach((issue) => {
      const issueSprints = getSprintsForIssue(issue);
      const lastSprint = getLastSprintForIssue(issue, issueSprints);
      if (!lastSprint) {
        noSprintIssues.push(issue);
      } else {
        if (!defaultSprintsMap.has(lastSprint.id)) {
          // Keep dynamic track if sprint is missing from index
          defaultSprintsMap.set(lastSprint.id, {
            sprint: lastSprint,
            key: lastSprint.name,
            issues: [],
          });
        }
        defaultSprintsMap.get(lastSprint.id)!.issues.push(issue);
      }
    });

    // Transform map to list of sprint groupings with stats
    const list = Array.from(defaultSprintsMap.values()).map((group) => {
      const issues = group.issues;
      
      const tefIssues = issues.filter((i) => getProjectName(i) === "TEF");
      const hopeIssues = issues.filter((i) => getProjectName(i) === "HOPE");
      const cipIssues = issues.filter((i) => getProjectName(i) === "CIP");
      const othersIssues = issues.filter((i) => {
        const p = getProjectName(i);
        return p !== "TEF" && p !== "HOPE" && p !== "CIP";
      });

      const tefPoints = tefIssues.reduce((acc, i) => acc + getStoryPoints(i), 0);
      const hopePoints = hopeIssues.reduce((acc, i) => acc + getStoryPoints(i), 0);
      const cipPoints = cipIssues.reduce((acc, i) => acc + getStoryPoints(i), 0);
      const othersPoints = othersIssues.reduce((acc, i) => acc + getStoryPoints(i), 0);

      // Status aggregation inside sprint
      const completedCount = issues.filter((i) => {
        const name = i.fields.status?.name?.toLowerCase() || "";
        const cat = i.fields.status?.statusCategory?.name?.toLowerCase() || "";
        return name === "resolved" || name === "closed" || name === "done" || cat === "done" || cat === "complete";
      }).length;

      return {
        sprint: group.sprint,
        totalIssues: issues.length,
        completedIssues: completedCount,
        openIssues: issues.length - completedCount,
        tefCount: tefIssues.length,
        hopeCount: hopeIssues.length,
        cipCount: cipIssues.length,
        othersCount: othersIssues.length,
        tefPoints,
        hopePoints,
        cipPoints,
        othersPoints,
        totalPoints: tefPoints + hopePoints + cipPoints + othersPoints,
        issues,
      };
    });

    // Filter out sprints that do not have any sprint assignment or modification of field 'sprint' from 2 April 2026 in history
    const targetDate = new Date("2026-04-02");
    const activeFromApril2 = list.filter((group) => {
      // Always show unassigned backlog/no sprint
      if (group.sprint.id === 0) return true;

      // Check if any of the issues assigned to this sprint has:
      // a sprint change history event on or after 2 April 2026 referencing this sprint
      return group.issues.some((issue) => {
        // Changelog history check for sprint events
        if (issue.changelog?.histories) {
          return issue.changelog.histories.some((h) => {
            if (!h.created) return false;
            const histDate = new Date(h.created);
            if (isNaN(histDate.getTime()) || histDate < targetDate) return false;

            return h.items?.some((item) => {
              const isSprintField =
                item.field?.toLowerCase() === "sprint" ||
                item.field === "customfield_10020" ||
                item.field === "customfield_10500";
              if (!isSprintField) return false;

              const sprintIdStr = String(group.sprint.id);
              const lowerName = group.sprint.name.toLowerCase();
              const fromStr = (item.fromString || "").toLowerCase();
              const toStr = (item.toString || "").toLowerCase();

              return (
                fromStr.includes(sprintIdStr) ||
                toStr.includes(sprintIdStr) ||
                fromStr.includes(lowerName) ||
                toStr.includes(lowerName)
              );
            });
          });
        }

        return false;
      });
    });

    // Also sorting Sprints so they show chronologically
    activeFromApril2.sort((a, b) => a.sprint.name.localeCompare(b.sprint.name));

    // Append unassigned backlog bucket if it contains elements
    if (noSprintIssues.length > 0) {
      const tefIssues = noSprintIssues.filter((i) => getProjectName(i) === "TEF");
      const hopeIssues = noSprintIssues.filter((i) => getProjectName(i) === "HOPE");
      const cipIssues = noSprintIssues.filter((i) => getProjectName(i) === "CIP");
      const othersIssues = noSprintIssues.filter((i) => {
        const p = getProjectName(i);
        return p !== "TEF" && p !== "HOPE" && p !== "CIP";
      });

      const completedCount = noSprintIssues.filter((i) => {
        const name = i.fields.status?.name?.toLowerCase() || "";
        const cat = i.fields.status?.statusCategory?.name?.toLowerCase() || "";
        return name === "resolved" || name === "closed" || name === "done" || cat === "done" || cat === "complete";
      }).length;

      activeFromApril2.push({
        sprint: { id: 0, name: "Unassigned Backlog / No Sprint" },
        totalIssues: noSprintIssues.length,
        completedIssues: completedCount,
        openIssues: noSprintIssues.length - completedCount,
        tefCount: tefIssues.length,
        hopeCount: hopeIssues.length,
        cipCount: cipIssues.length,
        othersCount: othersIssues.length,
        tefPoints: tefIssues.reduce((acc, i) => acc + getStoryPoints(i), 0),
        hopePoints: hopeIssues.reduce((acc, i) => acc + getStoryPoints(i), 0),
        cipPoints: cipIssues.reduce((acc, i) => acc + getStoryPoints(i), 0),
        othersPoints: othersIssues.reduce((acc, i) => acc + getStoryPoints(i), 0),
        totalPoints: noSprintIssues.reduce((acc, i) => acc + getStoryPoints(i), 0),
        issues: noSprintIssues,
      });
    }

    return activeFromApril2;
  }, [allIssues, uniqueSprints]);

  const filteredSprints = useMemo(() => {
    if (sprintProjectFilter === "All") return sprintClassificationDataset;
    return sprintClassificationDataset.filter(s => {
      if (sprintProjectFilter === "TEF") return s.tefCount > 0;
      if (sprintProjectFilter === "HOPE") return s.hopeCount > 0;
      if (sprintProjectFilter === "CIP") return s.cipCount > 0;
      return false;
    });
  }, [sprintClassificationDataset, sprintProjectFilter]);

  useEffect(() => {
    if (selectedSprintId !== "All" && filteredSprints.length > 0) {
      const exists = filteredSprints.some(g => g.sprint.id === selectedSprintId);
      if (!exists) {
        setSelectedSprintId(filteredSprints[0].sprint.id);
      }
    }
  }, [sprintProjectFilter, filteredSprints, selectedSprintId]);

  // 2. Statistics and KPIs across all Sprints
  const stats = useMemo(() => {
    let totalSprintIssues = 0;
    let totalSprintPoints = 0;
    let totalTefCount = 0;
    let totalHopeCount = 0;
    let totalCipCount = 0;

    sprintClassificationDataset.forEach((group) => {
      // Don't count "no-sprint backlog" in the active sprint aggregation statistics
      if (group.sprint.id !== 0) {
        totalSprintIssues += group.totalIssues;
        totalSprintPoints += group.totalPoints;
        totalTefCount += group.tefCount;
        totalHopeCount += group.hopeCount;
        totalCipCount += group.cipCount;
      }
    });

    return {
      activeSprintsCount: sprintClassificationDataset.filter(s => s.sprint.id !== 0).length,
      totalSprintIssues,
      totalSprintPoints,
      totalTefCount,
      totalHopeCount,
      totalCipCount,
      backlogCount: sprintClassificationDataset.find(s => s.sprint.id === 0)?.totalIssues || 0,
    };
  }, [sprintClassificationDataset]);

  // Recharts Chart Dataset mapping
  const chartData = useMemo(() => {
    return sprintClassificationDataset
      .filter((g) => {
        if (g.sprint.id === 0) return false; // exclude backlog
        if (projectTrendsTab === "TEF") return g.tefCount > 0;
        if (projectTrendsTab === "HOPE") return g.hopeCount > 0;
        if (projectTrendsTab === "CIP") return g.cipCount > 0;
        return true;
      })
      .map((g) => {
        // Calculate project-specific completion % if project selected
        let completedCount = g.completedIssues;
        let totalCount = g.totalIssues;

        if (projectTrendsTab === "TEF") {
          const tefIssues = g.issues.filter((i) => getProjectName(i) === "TEF");
          totalCount = tefIssues.length;
          completedCount = tefIssues.filter((i) => {
            const name = i.fields.status?.name?.toLowerCase() || "";
            const cat = i.fields.status?.statusCategory?.name?.toLowerCase() || "";
            return name === "resolved" || name === "closed" || name === "done" || cat === "done" || cat === "complete";
          }).length;
        } else if (projectTrendsTab === "HOPE") {
          const hopeIssues = g.issues.filter((i) => getProjectName(i) === "HOPE");
          totalCount = hopeIssues.length;
          completedCount = hopeIssues.filter((i) => {
            const name = i.fields.status?.name?.toLowerCase() || "";
            const cat = i.fields.status?.statusCategory?.name?.toLowerCase() || "";
            return name === "resolved" || name === "closed" || name === "done" || cat === "done" || cat === "complete";
          }).length;
        } else if (projectTrendsTab === "CIP") {
          const cipIssues = g.issues.filter((i) => getProjectName(i) === "CIP");
          totalCount = cipIssues.length;
          completedCount = cipIssues.filter((i) => {
            const name = i.fields.status?.name?.toLowerCase() || "";
            const cat = i.fields.status?.statusCategory?.name?.toLowerCase() || "";
            return name === "resolved" || name === "closed" || name === "done" || cat === "done" || cat === "complete";
          }).length;
        }

        const percentDone = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

        return {
          name: g.sprint.name.replace("System Test ", "").replace("IPBasis", "IPB"),
          TEF: chartMetric === "SP" ? Math.round(g.tefPoints) : g.tefCount,
          HOPE: chartMetric === "SP" ? Math.round(g.hopePoints) : g.hopeCount,
          CIP: chartMetric === "SP" ? Math.round(g.cipPoints) : g.cipCount,
          Others: chartMetric === "SP" ? Math.round(g.othersPoints) : g.othersCount,
          Value: chartMetric === "SP"
            ? projectTrendsTab === "TEF" ? Math.round(g.tefPoints)
              : projectTrendsTab === "HOPE" ? Math.round(g.hopePoints)
              : projectTrendsTab === "CIP" ? Math.round(g.cipPoints)
              : Math.round(g.totalPoints)
            : projectTrendsTab === "TEF" ? g.tefCount
              : projectTrendsTab === "HOPE" ? g.hopeCount
              : projectTrendsTab === "CIP" ? g.cipCount
              : g.totalIssues,
          "Total SP": Math.round(g.totalPoints),
          "Total Items": g.totalIssues,
          "Completion %": percentDone,
        };
      });
  }, [sprintClassificationDataset, chartMetric, projectTrendsTab]);

  // Sprint Selection
  const activeSprintGroup = useMemo(() => {
    if (selectedSprintId === "All") {
      // Return first sprint if available
      return filteredSprints[0] || sprintClassificationDataset[0] || null;
    }
    return filteredSprints.find((g) => g.sprint.id === selectedSprintId) || sprintClassificationDataset.find((g) => g.sprint.id === selectedSprintId) || null;
  }, [selectedSprintId, filteredSprints, sprintClassificationDataset]);

  // Active Sprint Health and Capacity Advisor
  const activeSprintHealth = useMemo(() => {
    if (!activeSprintGroup) return null;

    const issues = activeSprintGroup.issues;
    const totalCount = issues.length;

    // Unestimated tickets
    const unestimatedIssues = issues.filter(i => getStoryPoints(i) === 0);
    const unestimatedCount = unestimatedIssues.length;

    // Assignee capacity check
    const assigneePointMap: Record<string, { points: number; count: number; name: string }> = {};
    issues.forEach(issue => {
      const assigneeName = issue.fields.assignee?.displayName || "Unassigned";
      if (assigneeName === "Unassigned") return; // skip unassigned
      const pts = getStoryPoints(issue);
      if (!assigneePointMap[assigneeName]) {
        assigneePointMap[assigneeName] = { points: 0, count: 0, name: assigneeName };
      }
      assigneePointMap[assigneeName].points += pts;
      assigneePointMap[assigneeName].count += 1;
    });

    const overloadedAssignees = Object.values(assigneePointMap).filter(
      a => a.points > 15 || a.count > 5
    );

    // High severity issues (Blocker / Critical/ Blocker / High / Highest)
    const highSeverityIssues = issues.filter(i => {
      const p = i.fields.priority?.name?.toLowerCase() || "";
      return p === "blocker" || p === "critical" || p === "highest" || p === "high";
    });

    return {
      unestimatedCount,
      unestimatedIssues,
      overloadedAssignees,
      highSeverityIssues,
    };
  }, [activeSprintGroup]);

  // Filtering issues inside the active selected sprint
  const filteredIssues = useMemo(() => {
    if (!activeSprintGroup) return [];

    return activeSprintGroup.issues.filter((issue) => {
      const proj = getProjectName(issue);

      // Search match
      const lowerSearch = searchTerm.toLowerCase();
      const matchesSearch = !searchTerm.trim() ||
        issue.key.toLowerCase().includes(lowerSearch) ||
        issue.fields.summary.toLowerCase().includes(lowerSearch) ||
        (issue.fields.assignee?.displayName || "").toLowerCase().includes(lowerSearch);

      // Tab Project Match
      const matchesTab = activeProjectTab === "All" || proj === activeProjectTab;

      // Status category match
      const isDone = () => {
        const name = issue.fields.status?.name?.toLowerCase() || "";
        const cat = issue.fields.status?.statusCategory?.name?.toLowerCase() || "";
        return name === "resolved" || name === "closed" || name === "done" || cat === "done" || cat === "complete";
      };
      let matchesStatus = true;
      if (statusFilter !== "All") {
        if (statusFilter === "Done") {
          matchesStatus = isDone();
        } else if (statusFilter === "Open") {
          matchesStatus = !isDone();
        }
      }

      // Q2 Scope Filter Match
      const matchesScope = !showOnlyQ2 || q2AllIssuesKeys.has(issue.key);

      return matchesSearch && matchesTab && matchesStatus && matchesScope;
    });
  }, [activeSprintGroup, searchTerm, activeProjectTab, statusFilter, showOnlyQ2, q2AllIssuesKeys]);

  // Helper for Export to CSV metadata
  const handleExportCSV = () => {
    const listToExport = filteredIssues;
    if (listToExport.length === 0) return;

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Sprint,Project,Key,Summary,Status,Assignee,Story Points,Priority\n";

    listToExport.forEach((issue) => {
      const sprintName = activeSprintGroup?.sprint.name || "";
      const proj = getProjectName(issue);
      const key = issue.key;
      const summary = `"${issue.fields.summary.replace(/"/g, '""')}"`;
      const status = issue.fields.status?.name || "Open";
      const assignee = `"${(issue.fields.assignee?.displayName || "Unassigned").replace(/"/g, '""')}"`;
      const pts = getStoryPoints(issue);
      const priority = issue.fields.priority?.name || "";

      csvContent += `${sprintName},${proj},${key},${summary},${status},${assignee},${pts},${priority}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Sprint_Analysis_${activeSprintGroup?.sprint.name.replace(/\s+/g, "_")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* 1. TOP STATS CARDS BAR */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div className="space-y-2">
            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
              Active Sprints Tracked
            </span>
            <div className="flex items-baseline gap-1.5">
              <h3 className="text-4xl font-black text-slate-805 dark:text-slate-100 tracking-tight">
                {isLoading ? <RefreshCw className="animate-spin text-blue-500 inline h-8 w-8" /> : stats.activeSprintsCount}
              </h3>
              <span className="text-xs text-slate-400 font-bold">sprints</span>
            </div>
          </div>
          <p className="mt-4 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-2">
            Active PI Sprints parsed on client dataset
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div className="space-y-2">
            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
              Total Sprint Tickets
            </span>
            <div className="flex items-baseline gap-1.5">
              <h3 className="text-4xl font-black text-indigo-600 dark:text-indigo-400 tracking-tight">
                {stats.totalSprintIssues}
              </h3>
              <span className="text-xs text-slate-400 font-bold">items</span>
            </div>
          </div>
          <div className="mt-4 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-405 font-bold">
            <span className="text-blue-500">TEF: {stats.totalTefCount}</span>
            <span className="text-purple-500">HOPE: {stats.totalHopeCount}</span>
            <span className="text-amber-500">CIP: {stats.totalCipCount}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div className="space-y-2">
            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
              AGGREGATED STORY POINTS
            </span>
            <div className="flex items-baseline gap-1.5">
              <h3 className="text-4xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
                {stats.totalSprintPoints}
              </h3>
              <span className="text-xs text-slate-400 font-bold">SP</span>
            </div>
            {/* Simple sparkbar of project breakdown */}
            <div className="w-full flex h-1.5 rounded-full overflow-hidden">
              <div className="bg-blue-500" style={{ width: `${stats.totalSprintIssues > 0 ? (stats.totalTefCount / stats.totalSprintIssues) * 100 : 33}%` }} />
              <div className="bg-purple-500" style={{ width: `${stats.totalSprintIssues > 0 ? (stats.totalHopeCount / stats.totalSprintIssues) * 100 : 33}%` }} />
              <div className="bg-amber-500" style={{ width: `${stats.totalSprintIssues > 0 ? (stats.totalCipCount / stats.totalSprintIssues) * 100 : 34}%` }} />
            </div>
          </div>
          <p className="mt-4 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-2">
            Accumulated estimation weight
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div className="space-y-2">
            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
              Unscheduled Backlog
            </span>
            <div className="flex items-baseline gap-1.5">
              <h3 className="text-4xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                {stats.backlogCount}
              </h3>
              <span className="text-xs text-slate-400 font-bold">tickets</span>
            </div>
          </div>
          <p className="mt-4 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-2">
            Issues not assigned to any Sprint
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-indigo-150 dark:border-indigo-950/25 shadow-sm flex flex-col justify-between hover:border-indigo-400 dark:hover:border-indigo-800 transition-all duration-350 select-none group">
          <div className="space-y-2">
            <span className="text-[10px] uppercase tracking-widest font-black text-slate-405 dark:text-slate-400 flex items-center justify-between">
              Total Q2 Tickets (PI Scope)
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-pulse" />
            </span>
            <div className="flex items-baseline gap-1.5">
              <h3 className="text-4xl font-black text-indigo-650 dark:text-indigo-400 tracking-tight">
                {isLoading ? (
                  <RefreshCw className="animate-spin text-indigo-500 inline h-8 w-8" />
                ) : (
                  q2Stats?.totalQ2Count || 0
                )}
              </h3>
              <span className="text-xs text-slate-400 font-bold">issues</span>
            </div>
            {/* Visual Micro Progress Bar */}
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
              <div 
                className="bg-indigo-605 dark:bg-indigo-500 h-full rounded-full transition-all duration-500" 
                style={{ width: `${q2Stats?.completionRate || 0}%` }}
              />
            </div>
          </div>
          <p className="mt-4 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-2 font-bold flex flex-col gap-1">
            <span className="flex justify-between">
              <span className="text-emerald-600">Plan: {q2Stats?.plannedCount || 0}</span>
              <span className="text-rose-500">Unplan: {q2Stats?.unplannedCount || 0}</span>
            </span>
            <span className="text-[10px] text-slate-400 font-medium flex justify-between">
               Completed progress rate: <b className="text-indigo-600 dark:text-indigo-400">{q2Stats?.completionRate || 0}%</b>
            </span>
          </p>
        </div>
      </div>

      {/* 2. ADVANCED SPRINT CAPACITY & HEALTH DIAGNOSTICS STATION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Panel: Composed Velocity & Allocation Trend Chart */}
        <div className="lg:col-span-12 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-6">
          <div className="flex flex-col gap-4 mb-6 pb-4 border-b border-slate-100 dark:border-slate-850">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-lg">
                  <BarChart3 size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase text-slate-800 dark:text-slate-200 tracking-wider">
                    Sprint Velocity & Progress Trends
                  </h3>
                  <p className="text-xs text-slate-400 font-medium font-sans">
                    Analyzing project allocation loads alongside actual sprint closure percentages
                  </p>
                </div>
              </div>

              {/* Toggle Metric Controls */}
              <div className="flex bg-slate-50 dark:bg-slate-950/40 p-1 border border-slate-150 dark:border-slate-800 rounded-xl shrink-0 self-start sm:self-center">
                <button
                  onClick={() => setChartMetric("SP")}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    chartMetric === "SP"
                      ? "bg-white dark:bg-slate-850 text-indigo-600 dark:text-indigo-400 shadow-sm"
                      : "text-slate-450 hover:text-slate-700 dark:hover:text-slate-350"
                  }`}
                >
                  Story Points (SP)
                </button>
                <button
                  onClick={() => setChartMetric("Count")}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    chartMetric === "Count"
                      ? "bg-white dark:bg-slate-850 text-indigo-600 dark:text-indigo-400 shadow-sm"
                      : "text-slate-450 hover:text-slate-700 dark:hover:text-slate-350"
                  }`}
                >
                  Tickets Count
                </button>
              </div>
            </div>

            {/* Split by Project Selector Tabs */}
            <div className="flex flex-wrap items-center gap-1 bg-slate-50 dark:bg-slate-950/30 p-1 rounded-xl w-fit border border-slate-150 dark:border-slate-850">
              <span className="text-[9px] uppercase font-black tracking-widest text-slate-400 px-2">
                PROJECT TRENDS:
              </span>
              {(["All", "TEF", "HOPE", "CIP"] as const).map((proj) => (
                <button
                  key={proj}
                  onClick={() => setProjectTrendsTab(proj)}
                  className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    projectTrendsTab === proj
                      ? proj === "TEF"
                        ? "bg-blue-500 text-white shadow-sm"
                        : proj === "HOPE"
                        ? "bg-purple-600 text-white shadow-sm"
                        : proj === "CIP"
                        ? "bg-amber-500 text-white shadow-sm"
                        : "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-205"
                  }`}
                >
                  {proj === "All" ? "ALL COMBINED" : `${proj} Sprints`}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 sm:h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 10, right: -10, left: -20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" className="dark:stroke-slate-800" />
                <XAxis 
                  dataKey="name" 
                  tick={{ fill: '#94A3B8', fontSize: 10, fontWeight: 'bold' }} 
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis 
                  yAxisId="left"
                  tick={{ fill: '#94A3B8', fontSize: 10, fontWeight: 'bold' }} 
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis 
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  tick={{ fill: '#10B981', fontSize: 10, fontWeight: 'bold' }} 
                  axisLine={false}
                  tickLine={false}
                  unit="%"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1E293B',
                    border: 'none',
                    borderRadius: '12px',
                    color: '#fff',
                    fontSize: '11px',
                    fontWeight: 'bold',
                  }}
                />
                <Legend verticalAlign="top" height={36} iconType="circle" wrapperStyle={{ fontSize: '11px', fontWeight: 'bold' }} />
                {projectTrendsTab === "All" && (
                  <>
                    <Bar yAxisId="left" dataKey="TEF" stackId="proj" fill="#3B82F6" name={`${chartMetric === "SP" ? "TEF SP" : "TEF Tickets"}`} radius={[0, 0, 0, 0]} />
                    <Bar yAxisId="left" dataKey="HOPE" stackId="proj" fill="#A855F7" name={`${chartMetric === "SP" ? "HOPE SP" : "HOPE Tickets"}`} radius={[0, 0, 0, 0]} />
                    <Bar yAxisId="left" dataKey="CIP" stackId="proj" fill="#F59E0B" name={`${chartMetric === "SP" ? "CIP SP" : "CIP Tickets"}`} radius={[0, 0, 0, 0]} />
                    <Bar yAxisId="left" dataKey="Others" stackId="proj" fill="#64748B" name={`${chartMetric === "SP" ? "Others SP" : "Others Tickets"}`} radius={[4, 4, 0, 0]} />
                  </>
                )}
                {projectTrendsTab === "TEF" && (
                  <Bar yAxisId="left" dataKey="Value" fill="#3B82F6" name={`TEF Focus Load (${chartMetric === "SP" ? "SP" : "Tickets"})`} radius={[4, 4, 0, 0]} />
                )}
                {projectTrendsTab === "HOPE" && (
                  <Bar yAxisId="left" dataKey="Value" fill="#A855F7" name={`HOPE Focus Load (${chartMetric === "SP" ? "SP" : "Tickets"})`} radius={[4, 4, 0, 0]} />
                )}
                {projectTrendsTab === "CIP" && (
                  <Bar yAxisId="left" dataKey="Value" fill="#F59E0B" name={`CIP Focus Load (${chartMetric === "SP" ? "SP" : "Tickets"})`} radius={[4, 4, 0, 0]} />
                )}
                <Line yAxisId="right" type="monotone" dataKey="Completion %" stroke="#10B981" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} name={`${projectTrendsTab === "All" ? "Overall" : projectTrendsTab} Progress Done`} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right Panel: Active Selected Sprint Health Advisor & Warnings (Hidden for the moment) */}
        {false && (
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <div className="p-1.5 bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 rounded-lg">
                  <CheckCircle2 size={16} />
                </div>
                <div>
                  <h4 className="text-xs font-black uppercase text-slate-850 dark:text-slate-200 tracking-wider leading-none">
                    Focus Sprint Status
                  </h4>
                  <span className="text-[10px] text-slate-400 font-bold">
                    {activeSprintGroup?.sprint.name || "Default active view"}
                  </span>
                </div>
              </div>

              {/* Health Meter Profile */}
              {activeSprintGroup && activeSprintHealth ? (
                <div className="space-y-4">
                  {/* 1. Velocity Ring Details */}
                  <div className="bg-slate-50 dark:bg-slate-950/20 rounded-2xl p-4 border border-slate-150 dark:border-slate-800/80">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                        Sprint Progress Closed
                      </span>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-450">
                        {activeSprintGroup.completedIssues} / {activeSprintGroup.totalIssues} tickets
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden flex">
                      <div 
                        className="bg-emerald-500 rounded-full h-full transition-all duration-500" 
                        style={{ width: `${activeSprintGroup.totalIssues > 0 ? (activeSprintGroup.completedIssues / activeSprintGroup.totalIssues) * 105 : 0}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between mt-2 text-[10px] text-slate-400 font-bold">
                      <span>0%</span>
                      <span>{Math.round(activeSprintGroup.totalPoints)} total SP estimated</span>
                      <span>100%</span>
                    </div>
                  </div>

                  {/* 2. Warning Indicators Stack */}
                  <div className="space-y-3">
                    <h5 className="text-[9.5px] font-black uppercase tracking-widest text-slate-405">
                      Health Risks & Warnings
                    </h5>

                    {/* Unestimated warns */}
                    {activeSprintHealth.unestimatedCount > 0 ? (
                      <div className="flex gap-2.5 items-start p-3 bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 rounded-xl">
                        <AlertTriangle size={15} className="text-amber-505 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-[11px] font-black text-slate-800 dark:text-slate-200">
                            {activeSprintHealth.unestimatedCount} Unestimated Tickets
                          </p>
                          <p className="text-[10px] text-slate-400 leading-normal font-medium">
                            These issues contain 0 Story Points, introducing scope risk in planning.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-2.5 items-start p-3 bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                        <CheckCircle2 size={15} className="text-emerald-500 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-[11px] font-black text-slate-808 dark:text-slate-205">
                            Consistent Estimations
                          </p>
                          <p className="text-[10px] text-slate-400 leading-normal font-medium">
                            All tickets in this sprint have estimated Story Point allocations correctly tracked.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Assignee warnings */}
                    {activeSprintHealth.overloadedAssignees.length > 0 ? (
                      <div className="flex gap-2.5 items-start p-3 bg-purple-500/5 dark:bg-purple-500/10 border border-purple-500/20 rounded-xl">
                        <User size={15} className="text-purple-505 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-[11px] font-black text-slate-800 dark:text-slate-200">
                            Resource Load Alerts ({activeSprintHealth.overloadedAssignees.length})
                          </p>
                          <div className="text-[10px] text-slate-405 leading-normal space-y-1 mt-1 font-medium">
                            {activeSprintHealth.overloadedAssignees.map((dev, idx) => (
                              <p key={idx}>
                                • <b className="text-slate-650 dark:text-slate-300">{dev.name}</b> is assigned <b className="text-purple-600 dark:text-purple-450">{dev.points} SP</b> ({dev.count} tickets).
                              </p>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-2.5 items-start p-3 bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                        <User size={15} className="text-emerald-500 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-[11px] font-black text-slate-805 dark:text-slate-205">
                            Capacity Balanced
                          </p>
                          <p className="text-[10px] text-slate-400 leading-normal font-medium">
                            No resource exceeds safety load criteria (&lt;=15 SP, &lt;=5 tickets).
                          </p>
                        </div>
                      </div>
                    )}

                    {/* High urgency count */}
                    {activeSprintHealth.highSeverityIssues.length > 0 && (
                      <div className="flex gap-2.5 items-start p-3 bg-rose-500/5 dark:bg-rose-500/10 border border-rose-505/20 rounded-xl">
                        <AlertTriangle size={15} className="text-rose-500 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-[11px] font-black text-slate-800 dark:text-slate-200">
                            {activeSprintHealth.highSeverityIssues.length} Critical Path Focus
                          </p>
                          <p className="text-[10px] text-slate-400 leading-normal font-medium">
                            High severity/blocker tasks demand sprint priority tracking and escalation avoidance.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-slate-400 text-xs">
                  Select an active sprint below to load health diagnostics.
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-850 text-[10px] font-medium text-slate-400 flex items-center gap-1">
              <Info size={11} className="text-slate-350" />
              <span>Updates dynamically when switching sprint focuses.</span>
            </div>
          </div>
        )}
      </div>

      {/* 3. DOUBLE PANEL WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Side Menu: List Sprints with project distribution bars */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase text-slate-550 dark:text-slate-400 tracking-wider">
              Planning Sprints
            </h4>
            <span className="text-[10px] font-black bg-slate-100 dark:bg-slate-800 text-slate-500 px-2 py-0.5 rounded-full">
              {filteredSprints.length} options
            </span>
          </div>

          {/* SPRINT PROJECT FILTER (TEF, CIP, HOPE) */}
          <div className="bg-slate-50 dark:bg-slate-950/20 p-1 border border-slate-200/50 dark:border-slate-805 rounded-xl flex">
            {(["All", "TEF", "HOPE", "CIP"] as const).map((proj) => {
              const isActive = sprintProjectFilter === proj;
              return (
                <button
                  key={proj}
                  onClick={() => setSprintProjectFilter(proj)}
                  className={`flex-1 text-center py-2 text-[10px] font-black uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                    isActive
                      ? proj === "TEF"
                        ? "bg-blue-500 text-white shadow-sm font-extrabold"
                        : proj === "HOPE"
                        ? "bg-purple-500 text-white shadow-sm font-extrabold"
                        : proj === "CIP"
                        ? "bg-amber-500 text-white shadow-sm font-extrabold"
                        : "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm font-extrabold"
                      : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"
                  }`}
                >
                  {proj}
                </button>
              );
            })}
          </div>

          <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
            {filteredSprints.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                No active sprints contain {sprintProjectFilter} tickets.
              </div>
            ) : (
              filteredSprints.map((g) => {
                const isActive = (selectedSprintId === "All" && g.sprint.id === filteredSprints[0]?.sprint.id) || selectedSprintId === g.sprint.id;
                
                // Calculate completion percentage
                const percentDone = g.totalIssues > 0 ? Math.round((g.completedIssues / g.totalIssues) * 105 / 1.05) : 0; // standard rounded percentage

                return (
                  <button
                    key={g.sprint.id}
                    onClick={() => setSelectedSprintId(g.sprint.id)}
                    className={`w-full text-left p-4 rounded-2xl border transition-all flex flex-col gap-2 relative ${
                      isActive
                        ? "bg-slate-50 dark:bg-slate-950/40 border-blue-500 shadow-sm"
                        : "bg-white dark:bg-slate-900 hover:bg-slate-50/50 dark:hover:bg-slate-950/20 border-slate-150 dark:border-slate-800/80"
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 w-full">
                      <div className="space-y-0.5">
                        <p className={`text-xs font-black tracking-tight ${isActive ? "text-blue-600 dark:text-blue-400" : "text-slate-800 dark:text-slate-200"}`}>
                          {g.sprint.name}
                        </p>
                        <p className="text-[10px] text-slate-400 font-bold flex gap-2">
                          <span>{g.totalIssues} Tickets</span>
                          <span>•</span>
                          <span>{Math.round(g.totalPoints)} SP</span>
                        </p>
                      </div>
                      {/* Completion ring or percent */}
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded font-mono ${
                        percentDone === 100 
                          ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/20 dark:text-emerald-400" 
                          : "bg-indigo-50 text-indigo-650 dark:bg-indigo-950/20 dark:text-indigo-400"
                      }`}>
                        {percentDone}% Done
                      </span>
                    </div>

                    {/* Horizontal visual project split status bar */}
                    <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full flex overflow-hidden">
                      {g.tefCount > 0 && <div className="bg-blue-500 h-full" style={{ width: `${(g.tefCount / g.totalIssues) * 100}%` }} title={`TEF: ${g.tefCount}`} />}
                      {g.hopeCount > 0 && <div className="bg-purple-500 h-full" style={{ width: `${(g.hopeCount / g.totalIssues) * 100}%` }} title={`HOPE: ${g.hopeCount}`} />}
                      {g.cipCount > 0 && <div className="bg-amber-500 h-full" style={{ width: `${(g.cipCount / g.totalIssues) * 100}%` }} title={`CIP: ${g.cipCount}`} />}
                      {g.othersCount > 0 && <div className="bg-slate-400 h-full" style={{ width: `${(g.othersCount / g.totalIssues) * 100}%` }} title={`Others: ${g.othersCount}`} />}
                    </div>

                    {/* Micro subtext with counts */}
                    <div className="flex items-center gap-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                      {g.tefCount > 0 && <span className="flex items-center gap-0.5"><span className="w-1 h-1 rounded bg-blue-500" /> TEF {g.tefCount}</span>}
                      {g.hopeCount > 0 && <span className="flex items-center gap-0.5"><span className="w-1 h-1 rounded bg-purple-500" /> HOPE {g.hopeCount}</span>}
                      {g.cipCount > 0 && <span className="flex items-center gap-0.5"><span className="w-1 h-1 rounded bg-amber-500" /> CIP {g.cipCount}</span>}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Side: Specific Sprint ticket lists and analysis */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6 space-y-6">
          
          {/* Active Sprint Name Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-6 gap-4">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                ACTIVE FOCUS WORKSPACE
              </span>
              <h2 className="text-lg font-black text-slate-800 dark:text-slate-100 tracking-tight">
                {activeSprintGroup?.sprint.name || "Select a sprint"}
              </h2>
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleExportCSV}
                disabled={filteredIssues.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 dark:bg-slate-800 dark:border-slate-705 dark:text-slate-300 dark:hover:bg-slate-700/80 rounded-xl transition-all disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          {/* PROJECT SUBLIST TABS CONTROLLER (TEF, HOPE, CIP) */}
          <div className="bg-slate-50 dark:bg-slate-950/20 p-1 rounded-2xl flex border border-slate-200/50 dark:border-slate-800/60 overflow-x-auto scrollbar-none">
            <button
              onClick={() => setActiveProjectTab("All")}
              className={`flex-1 text-center py-2.5 text-[11px] font-black uppercase tracking-wider rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeProjectTab === "All"
                  ? "bg-white dark:bg-slate-900 shadow text-blue-600 dark:text-blue-400"
                  : "text-slate-450 hover:text-slate-700 dark:hover:text-slate-300"
              }`}
            >
              All Projects ({activeSprintGroup ? activeSprintGroup.totalIssues : 0})
            </button>
            <button
              onClick={() => setActiveProjectTab("TEF")}
              className={`flex-1 text-center py-2.5 text-[11px] font-black uppercase tracking-wider rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeProjectTab === "TEF"
                  ? "bg-blue-500 text-white shadow"
                  : "text-slate-450 hover:text-slate-700 dark:hover:text-slate-300"
              }`}
            >
              TEF Project ({activeSprintGroup ? activeSprintGroup.tefCount : 0})
            </button>
            <button
              onClick={() => setActiveProjectTab("HOPE")}
              className={`flex-1 text-center py-2.5 text-[11px] font-black uppercase tracking-wider rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeProjectTab === "HOPE"
                  ? "bg-purple-500 text-white shadow"
                  : "text-slate-450 hover:text-slate-700 dark:hover:text-slate-300"
              }`}
            >
              HOPE Project ({activeSprintGroup ? activeSprintGroup.hopeCount : 0})
            </button>
            <button
              onClick={() => setActiveProjectTab("CIP")}
              className={`flex-1 text-center py-2.5 text-[11px] font-black uppercase tracking-wider rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                activeProjectTab === "CIP"
                  ? "bg-amber-500 text-white shadow"
                  : "text-slate-450 hover:text-slate-700 dark:hover:text-slate-300"
              }`}
            >
              CIP Project ({activeSprintGroup ? activeSprintGroup.cipCount : 0})
            </button>
          </div>

          {/* ADVANCED CRITERIA BAR IN THE SPRINT ROW */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="relative flex items-center">
              <Search size={14} className="absolute left-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search ticket key, summary, assignee..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 pr-4 py-2 w-full text-xs font-semibold bg-slate-50 border border-slate-200 dark:bg-slate-950/20 dark:border-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-550 rounded-xl outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase text-slate-405 whitespace-nowrap">
                Category status:
              </span>
              <div className="flex gap-1 w-full bg-slate-50 dark:bg-slate-950/20 p-1 border border-slate-200 dark:border-slate-800 rounded-xl font-sans">
                <button
                  onClick={() => setStatusFilter("All")}
                  className={`flex-1 text-center py-1 rounded text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                    statusFilter === "All"
                      ? "bg-white dark:bg-slate-850 text-blue-600 dark:text-blue-400 shadow-sm"
                      : "text-slate-450"
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setStatusFilter("Done")}
                  className={`flex-1 text-center py-1 rounded text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                    statusFilter === "Done"
                      ? "bg-emerald-500 text-white shadow-sm"
                      : "text-slate-450"
                  }`}
                >
                  Done
                </button>
                <button
                  onClick={() => setStatusFilter("Open")}
                  className={`flex-1 text-center py-1 rounded text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                    statusFilter === "Open"
                      ? "bg-indigo-550 text-white shadow-sm"
                      : "text-slate-450"
                  }`}
                >
                  Open
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase text-slate-405 whitespace-nowrap">
                Scope Filter:
              </span>
              <div className="flex gap-1 w-full bg-slate-50 dark:bg-slate-950/20 p-1 border border-slate-200 dark:border-slate-800 rounded-xl font-sans">
                <button
                  onClick={() => setShowOnlyQ2(false)}
                  className={`flex-1 text-center py-1 rounded text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                    !showOnlyQ2
                      ? "bg-white dark:bg-slate-850 text-blue-600 dark:text-blue-400 shadow-sm"
                      : "text-slate-450"
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setShowOnlyQ2(true)}
                  className={`flex-1 text-center py-1 rounded text-[10px] font-black uppercase tracking-wider cursor-pointer flex items-center justify-center gap-1.5 ${
                    showOnlyQ2
                      ? "bg-indigo-650 text-white shadow-sm"
                      : "text-slate-455 hover:text-slate-700 dark:hover:text-slate-300"
                  }`}
                >
                  Q2 Scope
                  {q2Stats && (
                    <span className={`px-1 h-3.5 min-w-[14px] flex items-center justify-center rounded-sm text-[8px] font-extrabold ${showOnlyQ2 ? "bg-white text-indigo-700" : "bg-indigo-100 text-indigo-650"}`}>
                      {q2Stats.totalQ2Count}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* DATAGRID ROW RENDERING */}
          <div className="border border-slate-150 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            {filteredIssues.length === 0 ? (
              <div className="py-16 text-center text-slate-400 space-y-2 flex flex-col items-center">
                <Layers size={24} className="text-slate-350" />
                <p className="text-xs font-black uppercase tracking-wider text-slate-705 dark:text-slate-350">
                  No tickets match search parameters
                </p>
                <p className="text-[11px] font-medium max-w-sm mx-auto text-slate-400 dark:text-slate-500">
                  There are no {activeProjectTab !== "All" ? `${activeProjectTab} project` : ""} issues falling inside the current filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full table-fixed min-w-[750px]">
                  <thead>
                    <tr className="bg-slate-50/50 dark:bg-slate-950/20 border-b border-slate-150 dark:border-slate-800">
                      <th className="w-[18%] px-4 py-3 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500">
                        KEY
                      </th>
                      <th className="w-[38%] px-2 py-3 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500">
                        SUMMARY
                      </th>
                      <th className="w-[12%] px-2 py-3 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500">
                        PRIORITY
                      </th>
                      <th className="w-[18%] px-2 py-3 text-left text-[9.5px] font-black uppercase tracking-widest text-slate-500">
                        ASSIGNEE &amp; SP
                      </th>
                      <th className="w-[14%] px-4 py-3 text-right text-[9.5px] font-black uppercase tracking-widest text-slate-500">
                        ACTION
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-805/40">
                    {filteredIssues.map((issue) => {
                      const proj = getProjectName(issue);
                      const pts = getStoryPoints(issue);
                      const directLink = jiraBaseUrl ? `${jiraBaseUrl.replace(/\/$/, "")}/browse/${issue.key}` : "#";
                      
                      const isDone = () => {
                        const name = issue.fields.status?.name?.toLowerCase() || "";
                        const cat = issue.fields.status?.statusCategory?.name?.toLowerCase() || "";
                        return name === "resolved" || name === "closed" || name === "done" || cat === "done" || cat === "complete";
                      };

                      const done = isDone();

                      // Determine if analyzed before
                      const feedback = issueFeedback[issue.id] || {};
                      const rootCause = feedback.rootCause?.trim() || "";
                      const actionPlan = feedback.actionPlan?.trim() || "";
                      const hasAnalysis = !!(rootCause || actionPlan || (feedback.history && feedback.history.length > 0));
                      const analysisUsername = feedback.rootCauseLastSavedBy || (feedback.history && feedback.history.length > 0 ? feedback.history[0].username : "");

                      return (
                        <tr key={issue.id} className="group hover:bg-slate-50/20 dark:hover:bg-slate-955/10 transition-colors">
                          <td className="px-4 py-3.5 align-top space-y-1">
                            <a
                              href={directLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-mono font-black text-blue-500 hover:text-blue-600 dark:text-blue-450 flex items-center gap-0.5 hover:underline"
                            >
                              {issue.key}
                              <ExternalLink size={8} />
                            </a>
                            <div>
                              <span className={`text-[8.5px] font-black tracking-widest uppercase px-1.5 py-0.2 border border-opacity-70 rounded-full ${
                                proj === "HOPE"
                                  ? "bg-purple-50 border-purple-250 text-purple-600 dark:bg-purple-950/20 dark:border-purple-900/35 dark:text-purple-400"
                                  : proj === "CIP"
                                    ? "bg-amber-50 border-amber-250 text-amber-600 dark:bg-amber-950/20 dark:border-amber-900/35 dark:text-amber-400"
                                    : "bg-blue-50 border-blue-250 text-blue-600 dark:bg-blue-950/20 dark:border-blue-900/35 dark:text-blue-400"
                              }`}>
                                {proj}
                              </span>
                            </div>
                          </td>

                          <td className="px-2 py-3.5 align-top">
                            <p className="text-xs font-bold leading-normal text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                              {issue.fields.summary}
                            </p>
                            {/* Analysis tag if recorded */}
                            {hasAnalysis && (
                              <div className="mt-1 flex flex-col gap-0.5">
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950 border border-indigo-100 dark:border-indigo-900 text-[8.5px] font-bold text-indigo-700 dark:text-indigo-300 w-fit">
                                  <Info size={8} /> Analyzed
                                </span>
                                {analysisUsername && (
                                  <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider font-mono pl-0.5">
                                    By: {analysisUsername}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-2 py-3.5 align-top">
                            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                              {issue.fields.priority?.name || "Medium"}
                            </span>
                          </td>

                          <td className="px-2 py-3.5 align-top space-y-1 text-xs">
                            <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-350">
                              <User size={10} className="text-slate-400" />
                              <span className="font-semibold line-clamp-1">
                                {issue.fields.assignee?.displayName || "Unassigned"}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-bold">
                              {pts > 0 ? (
                                <span className="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400 px-1.5 py-0.2 rounded">
                                  {pts} SP
                                </span>
                              ) : (
                                <span className="text-slate-350 italic">No SP</span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top text-right space-y-2">
                            <div>
                              <span className={`inline-block text-[9.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                done 
                                  ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/20 dark:text-emerald-400" 
                                  : "bg-amber-50 text-amber-605 dark:bg-amber-955/20 dark:text-amber-400"
                              }`}>
                                {issue.fields.status?.name || "Open"}
                              </span>
                            </div>

                            <button
                              onClick={() => setAnalyzingTicket({ id: issue.id, key: issue.key })}
                              className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 inline-flex items-center gap-0.5 hover:underline cursor-pointer bg-transparent border-none"
                            >
                              <Edit3 size={10} />
                              Analyze
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. TICKET ANALYSIS WORKSPACE MODAL */}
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
        />
      )}
    </div>
  );
};
