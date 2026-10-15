import { useEffect, useMemo, useRef, useState } from "react";
import {
  BrainCircuit,
  Play,
  RefreshCw,
  ShieldAlert,
  Bug,
  UserX,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Send,
  Bot,
  User,
  LoaderCircle,
} from "lucide-react";
import { JiraConfig, JiraIssue, Sprint } from "../types/jira";

interface QwenAnalysisProps {
  allIssues: JiraIssue[];
  uniqueSprints: Sprint[];
  jiraConfig?: JiraConfig | null;
  onAnalysisApplied?: (updates: Record<string, any>) => void;
  /** Prévenir le parent pour pause auto-sync Jira pendant analyse/chat */
  onBusyChange?: (busy: boolean) => void;
}

type AgentAction = {
  type: string;
  issueKey?: string;
  keepKey?: string;
  closeKey?: string;
  reason?: string;
  body?: string;
  rootCause?: string;
  actionPlan?: string;
  actionStatus?: string;
};

/** Uniquement doublon + assign (ignore comment / save_analysis legacy). */
function keyNum(key: string): number {
  const m = String(key).match(/(\d+)\s*$/);
  return m ? Number(m[1]) : 0;
}

function createdMsFromIssue(issue?: JiraIssue): number {
  const raw = issue?.fields?.created;
  if (!raw) return Number.NaN;
  const t = new Date(raw).getTime();
  return Number.isNaN(t) ? Number.NaN : t;
}

function isJiraAssigned(issue?: JiraIssue): boolean {
  const a = issue?.fields?.assignee as any;
  if (!a) return false;
  return Boolean(a.accountId || a.displayName || a.name || a.emailAddress);
}

function filterAllowedActions(
  raw: any[],
  issues: JiraIssue[] = [],
): AgentAction[] {
  const byKey = new Map(issues.map((i) => [i.key.toUpperCase(), i]));
  const out: AgentAction[] = [];
  const seenPair = new Set<string>();
  const seenAssign = new Set<string>();
  for (const a of raw || []) {
    if (!a || typeof a !== "object") continue;
    const type = String(a.type || "")
      .toLowerCase()
      .trim();

    if (
      type === "resolve_duplicate" ||
      type === "close_duplicate" ||
      type === "terminer_doublon" ||
      type === "doublon"
    ) {
      let keepKey = String(a.keepKey || a.keep || a.a || "").toUpperCase();
      let closeKey = String(
        a.closeKey || a.close || a.b || a.duplicateKey || "",
      ).toUpperCase();
      if (!keepKey || !closeKey || keepKey === closeKey) continue;
      const ia = byKey.get(keepKey);
      const ib = byKey.get(closeKey);
      const ta = createdMsFromIssue(ia);
      const tb = createdMsFromIssue(ib);
      if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) {
        if (ta > tb) {
          const tmp = keepKey;
          keepKey = closeKey;
          closeKey = tmp;
        }
      } else if (keyNum(keepKey) > keyNum(closeKey)) {
        const tmp = keepKey;
        keepKey = closeKey;
        closeKey = tmp;
      }
      const pairId = [keepKey, closeKey].sort().join("::");
      if (seenPair.has(pairId)) continue;
      seenPair.add(pairId);
      out.push({
        type: "resolve_duplicate",
        keepKey,
        closeKey,
        reason:
          typeof a.reason === "string"
            ? a.reason
            : `Garder l'original ${keepKey}, terminer le doublon ${closeKey}.`,
      });
      continue;
    }

    if (
      type === "assign_issue" ||
      type === "assign" ||
      type === "unassigned" ||
      type === "assigner"
    ) {
      const issueKey = String(a.issueKey || a.key || "").toUpperCase();
      if (!issueKey) continue;
      const issue = byKey.get(issueKey);
      if (issue && isJiraAssigned(issue)) continue;
      if (seenAssign.has(issueKey)) continue;
      seenAssign.add(issueKey);
      out.push({
        type: "assign_issue",
        issueKey,
        reason:
          typeof a.reason === "string"
            ? a.reason
            : "Ticket non assigné — assigner à l'utilisateur connecté.",
      });
    }
  }
  return out.slice(0, 12);
}

function describeAction(action: AgentAction): { title: string; detail: string } {
  if (action.type === "resolve_duplicate") {
    return {
      title: `Terminer le doublon · ${action.closeKey}`,
      detail:
        action.reason ||
        `Garder ${action.keepKey}, terminer ${action.closeKey} dans Jira.`,
    };
  }
  if (action.type === "assign_issue") {
    return {
      title: `Assigner · ${action.issueKey}`,
      detail: action.reason || "Assigner ce ticket à l'utilisateur Jira connecté.",
    };
  }
  return {
    title: action.type,
    detail: action.reason || action.body || action.actionPlan || "",
  };
}

function sanitizeAnalysisForDisplay(text: string): string {
  if (!text) return "";
  return text
    .split("\n")
    .filter((line) => {
      if (/commentaire jira/i.test(line)) return false;
      if (/save_analysis/i.test(line)) return false;
      if (/rappeler l['’]urgence/i.test(line)) return false;
      if (/signaler la r[eé]gression/i.test(line)) return false;
      if (/_\s*Total:\s*\d+\s*proposition/i.test(line)) return false;
      if (/actions automatiques proposées/i.test(line)) return false;
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function compactIssues(issues: JiraIssue[]) {
  return issues.map((issue) => ({
    id: issue.id,
    key: issue.key,
    fields: {
      summary: issue.fields?.summary,
      description: (issue.fields as any)?.description,
      issuetype: issue.fields?.issuetype,
      status: issue.fields?.status,
      priority: issue.fields?.priority,
      assignee: issue.fields?.assignee,
      reporter: (issue.fields as any)?.reporter,
      labels: issue.fields?.labels,
      components: (issue.fields as any)?.components,
      resolution: issue.fields?.resolution,
      created: issue.fields?.created,
      updated: (issue.fields as any)?.updated,
      customfield_10020: (issue.fields as any)?.customfield_10020,
      customfield_10500: (issue.fields as any)?.customfield_10500,
      customfield_10016: (issue.fields as any)?.customfield_10016,
      customfield_10508: (issue.fields as any)?.customfield_10508,
      customfield_10109: (issue.fields as any)?.customfield_10109,
      customfield_15300: (issue.fields as any)?.customfield_15300,
      customfield_10108: (issue.fields as any)?.customfield_10108,
      assigneeAccountId: (issue.fields as any)?.assignee?.accountId,
    },
  }));
}

function ReportBlock({ text }: { text: string }) {
  const blocks = sanitizeAnalysisForDisplay(text).split("\n");
  return (
    <div className="space-y-2 text-sm leading-7 text-slate-800 dark:text-slate-200">
      {blocks.map((line, idx) => {
        if (line.startsWith("# ")) {
          return (
            <h3
              key={idx}
              className="pt-3 text-lg font-black tracking-tight text-slate-900 dark:text-white"
            >
              {line.replace(/^#\s+/, "")}
            </h3>
          );
        }
        if (line.startsWith("## ") || line.startsWith("# ")) {
          return (
            <h4
              key={idx}
              className="pt-2 text-base font-bold text-indigo-700 dark:text-indigo-300"
            >
              {line.replace(/^#+\s+/, "")}
            </h4>
          );
        }
        if (line.startsWith("- ")) {
          return (
            <p key={idx} className="pl-3 text-slate-800 dark:text-slate-200">
              • {line.slice(2)}
            </p>
          );
        }
        if (line.startsWith("|")) {
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-xl bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              {line}
            </pre>
          );
        }
        if (!line.trim()) return <div key={idx} className="h-1" />;
        return (
          <p key={idx} className="text-slate-800 dark:text-slate-200">
            {line}
          </p>
        );
      })}
    </div>
  );
}

export default function QwenAnalysis({
  allIssues,
  uniqueSprints,
  jiraConfig,
  onAnalysisApplied,
  onBusyChange,
}: QwenAnalysisProps) {
  const [analysis, setAnalysis] = useState("");
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [actions, setActions] = useState<AgentAction[]>([]);
  const [executed, setExecuted] = useState<Array<{ ok: boolean; detail: string }>>([]);
  const [ragTickets, setRagTickets] = useState<
    Array<{
      key: string;
      summary: string;
      status: string;
      priority: string;
      type?: string;
      assignee?: string;
      sprint?: string;
      storyPoints?: number | null;
      regression?: string;
      resolution?: string;
    }>
  >([]);
  const [similarPairs, setSimilarPairs] = useState<
    Array<{
      a: string;
      b: string;
      kind?: "doublon" | "suspect";
      score: number;
      reasons: string[];
      summaryA: string;
      summaryB: string;
    }>
  >([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatMessages, setChatMessages] = useState<
    Array<{
      role: "user" | "assistant";
      content: string;
      ragTickets?: Array<{ key: string; summary?: string }>;
      similarPairs?: Array<{
        a: string;
        b: string;
        kind?: string;
        reasons: string[];
        score: number;
      }>;
      executed?: Array<{ ok: boolean; detail: string }>;
    }>
  >([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const hydratedRef = useRef(false);
  const RAG_STORAGE_KEY = "qwen_rag_session_v4";

  // Restaurer historique + analyses sauvegardées
  useEffect(() => {
    try {
      localStorage.removeItem("qwen_rag_session_v2");
      localStorage.removeItem("qwen_rag_session_v3");
      const raw = localStorage.getItem(RAG_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved.chatMessages) && saved.chatMessages.length > 0) {
          setChatMessages(saved.chatMessages);
        } else {
          setChatMessages([
            {
              role: "assistant",
              content:
                "Chat RAG Qwen. Demande « analyse tous les tickets en détail » ou « y a-t-il des doublons ? ». Les conversations sont enregistrées localement.",
            },
          ]);
        }
        if (typeof saved.analysis === "string") {
          setAnalysis(sanitizeAnalysisForDisplay(saved.analysis));
        }
        if (Array.isArray(saved.ragTickets)) setRagTickets(saved.ragTickets);
        if (Array.isArray(saved.similarPairs)) setSimilarPairs(saved.similarPairs);
        if (Array.isArray(saved.actions)) {
          setActions(filterAllowedActions(saved.actions, allIssues));
        }
      } else {
        setChatMessages([
          {
            role: "assistant",
            content:
              "Chat RAG Qwen. Demande « analyse tous les tickets en détail » ou « y a-t-il des doublons ? ». Les conversations sont enregistrées localement.",
          },
        ]);
      }
    } catch {
      setChatMessages([
        {
          role: "assistant",
          content:
            "Chat RAG Qwen. Pose une question sur les tickets — l'historique sera sauvegardé.",
        },
      ]);
    }
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    setActions((prev) => filterAllowedActions(prev, allIssues));
  }, [allIssues]);

  // Persister demandes + réponses + rapport
  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(
        RAG_STORAGE_KEY,
        JSON.stringify({
          chatMessages,
          analysis,
          ragTickets,
          similarPairs,
          actions,
          savedAt: new Date().toISOString(),
        }),
      );
    } catch {
      // ignore quota
    }
  }, [chatMessages, analysis, ragTickets, similarPairs, actions]);

  useEffect(() => {
    onBusyChange?.(loading || chatLoading || applying);
  }, [loading, chatLoading, applying, onBusyChange]);

  useEffect(() => {
    return () => onBusyChange?.(false);
  }, [onBusyChange]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatLoading]);

  const kpis = useMemo(() => {
    const unassigned = allIssues.filter((i) => !i.fields?.assignee).length;
    const openBugs = allIssues.filter((i) => {
      const type = i.fields?.issuetype?.name || "";
      const status = i.fields?.status?.name || "";
      return /bug/i.test(type) && !/done|resolved|closed|terminé/i.test(status);
    }).length;
    const blockedish = allIssues.filter((i) =>
      /block|highest|critical/i.test(i.fields?.priority?.name || ""),
    ).length;
    return {
      tickets: allIssues.length,
      sprints: uniqueSprints.length,
      unassigned,
      openBugs,
      blockedish,
    };
  }, [allIssues, uniqueSprints]);

  async function runAnalysis() {
    setLoading(true);
    setError("");
    setExecuted([]);
    try {
      const response = await fetch("/api/qwen/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issues: compactIssues(allIssues),
          sprints: uniqueSprints,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.details || data.error || "Analyse impossible");
      }
      setAnalysis(sanitizeAnalysisForDisplay(data.analysis || ""));
      setActions(filterAllowedActions(data.actions || [], allIssues));
      setRagTickets(data.ragTickets || []);
      setSimilarPairs(data.similarPairs || []);
    } catch (err: any) {
      setError(err.message || "Erreur pendant l'analyse Qwen");
      setAnalysis("");
      setSimilarPairs([]);
    } finally {
      setLoading(false);
    }
  }

  async function sendRagChat() {
    const question = chatInput.trim();
    if (!question || chatLoading) return;

    const nextMessages = [
      ...chatMessages,
      { role: "user" as const, content: question },
    ];
    setChatMessages(nextMessages);
    setChatInput("");
    setChatError("");
    setChatLoading(true);

    try {
      const response = await fetch("/api/qwen/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: question,
          history: nextMessages.map(({ role, content }) => ({ role, content })),
          issues: compactIssues(allIssues).slice(0, 120),
          sprints: uniqueSprints,
          jiraConfig,
          currentView: "qwen_analysis",
          autoApply: false,
        }),
      });
      const raw = await response.text();
      let data: any = {};
      if (raw.trim()) {
        try {
          data = JSON.parse(raw);
        } catch {
          throw new Error(
            response.status === 404
              ? "Route /api/qwen/chat introuvable. Arrête le serveur et relance npm run dev dans le dossier repo."
              : "Le serveur a renvoyé une réponse vide. Relance npm run dev et vérifie qu'Ollama tourne.",
          );
        }
      } else {
        throw new Error(
          response.status === 404
            ? "Route /api/qwen/chat introuvable. Relance npm run dev dans repo."
            : "Réponse vide du serveur. Ollama doit tourner (ollama serve) avec qwen3:8b.",
        );
      }
      if (!response.ok) {
        throw new Error(data.details || data.error || "Le chat RAG n'a pas répondu");
      }
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.answer || "Aucune réponse reçue.",
          ragTickets: data.ragTickets,
          similarPairs: data.similarPairs,
          executed: data.executed,
        },
      ]);
      if (Array.isArray(data.ragTickets)) {
        setRagTickets(data.ragTickets);
      }
      if (Array.isArray(data.similarPairs)) {
        setSimilarPairs(data.similarPairs);
      }
      if (Array.isArray(data.actions) && data.actions.length) {
        setActions(filterAllowedActions(data.actions, allIssues));
      }
    } catch (err: any) {
      setChatError(err.message || "Impossible de joindre le chat RAG. Vérifie Ollama (qwen3:8b).");
    } finally {
      setChatLoading(false);
    }
  }

  async function applyActions(selected?: AgentAction[]) {
    const toApply = selected?.length ? selected : actions;
    if (!toApply.length) return;
    setApplying(true);
    setError("");
    try {
      const response = await fetch("/api/qwen/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actions: toApply,
          issues: compactIssues(allIssues),
          jiraConfig,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Application impossible");
      const done = data.executed || [];
      setExecuted((prev) => [...done, ...prev].slice(0, 20));

      const appliedKeys = new Set(
        done
          .filter((item: any) => item.ok)
          .map((item: any) => {
            if (item.type === "resolve_duplicate") {
              return `resolve_duplicate:${item.keepKey}:${item.closeKey}`;
            }
            if (item.type === "assign_issue") {
              return `assign_issue:${item.issueKey}`;
            }
            return `${item.type}:${item.issueKey || ""}`;
          }),
      );
      setActions((prev) =>
        prev.filter((a) => {
          const key =
            a.type === "resolve_duplicate"
              ? `resolve_duplicate:${a.keepKey}:${a.closeKey}`
              : a.type === "assign_issue"
                ? `assign_issue:${a.issueKey}`
                : `${a.type}:${a.issueKey || ""}`;
          return !appliedKeys.has(key);
        }),
      );

      const updates: Record<string, any> = {};
      for (const item of done) {
        if (item.ok && item.type === "save_analysis" && item.issueId) {
          updates[item.issueId] = {
            rootCause: item.rootCause,
            actionPlan: item.actionPlan,
            actionStatus: item.actionStatus || "ongoing",
          };
        }
      }
      if (Object.keys(updates).length) onAnalysisApplied?.(updates);
    } catch (err: any) {
      setError(err.message || "Impossible d'appliquer les actions");
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-indigo-200 bg-gradient-to-br from-white via-indigo-50 to-slate-50 p-8 text-slate-900 shadow-sm dark:border-indigo-500/20 dark:from-slate-950 dark:via-indigo-950 dark:to-slate-900 dark:text-white dark:shadow-xl">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-indigo-400/15 blur-3xl dark:bg-indigo-500/20" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-200">
              <Sparkles size={12} />
              RAG + Qwen 3
            </div>
            <h2 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              Qwen Analysis
            </h2>
            <p className="text-sm leading-6 text-slate-700 dark:text-slate-300">
              L'agent Qwen rédige l'analyse projet et répond aussi au chat (détail, doublons,
              risques). Les tickets Jira servent de contexte RAG.
            </p>
          </div>
          <button
            onClick={runAnalysis}
            disabled={loading || allIssues.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <RefreshCw size={16} className="animate-spin" /> : <Play size={16} />}
            {loading ? "Analyse RAG en cours..." : "Lancer l'analyse agent"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
        <KpiCard icon={BrainCircuit} label="Tickets indexés" value={kpis.tickets} tone="indigo" />
        <KpiCard icon={Layers} label="Sprints" value={kpis.sprints} tone="sky" />
        <KpiCard icon={Bug} label="Bugs ouverts" value={kpis.openBugs} tone="rose" />
        <KpiCard icon={UserX} label="Non assignés" value={kpis.unassigned} tone="amber" />
        <KpiCard icon={ShieldAlert} label="Priorité haute" value={kpis.blockedish} tone="emerald" />
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {allIssues.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          Aucun ticket chargé. Connecte Jira puis relance une synchro avant d'analyser.
        </div>
      )}

      <div className="rounded-3xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between px-6 py-4 border-b border-indigo-500/20 bg-gradient-to-r from-indigo-600 to-violet-600 text-white">
          <div>
            <p className="text-sm font-black">Chat RAG</p>
            <p className="text-[11px] text-indigo-100">
              Questions libres · récupération des tickets pertinents · raisonnement Qwen
            </p>
          </div>
          <span className="text-[10px] font-black uppercase tracking-widest bg-white/15 px-2 py-1 rounded-full">
            {allIssues.length} tickets indexés
          </span>
        </div>

        <div className="h-[420px] overflow-y-auto px-5 py-4 space-y-4 bg-slate-50 dark:bg-slate-950">
          {chatMessages.length === 0 && (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6">
              <div className="mb-3 rounded-2xl bg-indigo-50 p-3 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
                <Bot size={22} />
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Pose une question sur le projet
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-md">
                Exemple : analyse détaillée, doublons, bugs blockers, ou risques.
              </p>
            </div>
          )}
          {chatMessages.map((message, index) => {
            const isUser = message.role === "user";
            return (
              <div key={index} className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
                {!isUser && (
                  <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Bot size={15} />
                  </div>
                )}
                <div
                  className={`max-w-[82%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? "bg-indigo-600 text-white rounded-br-md"
                      : "bg-white border border-slate-200 text-slate-800 rounded-bl-md dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                  }`}
                >
                  {message.content}
                  {message.ragTickets && message.ragTickets.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {message.ragTickets.slice(0, 8).map((ticket) => (
                        <span
                          key={ticket.key}
                          className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
                        >
                          {ticket.key}
                        </span>
                      ))}
                    </div>
                  )}
                  {message.similarPairs && message.similarPairs.length > 0 && (
                    <div className="mt-2 space-y-1 border-t border-amber-100 pt-2 dark:border-amber-900/40">
                      <p className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                        Doublons / suspects
                      </p>
                      {message.similarPairs.slice(0, 5).map((pair, i) => (
                        <p key={`${pair.a}-${pair.b}-${i}`} className="text-[10px] text-amber-800 dark:text-amber-300">
                          [{pair.kind || "suspect"}] {pair.a} ↔ {pair.b} · {(pair.reasons || []).slice(0, 3).join(", ")}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                {isUser && (
                  <div className="w-8 h-8 rounded-xl bg-slate-700 text-white flex items-center justify-center shrink-0">
                    <User size={15} />
                  </div>
                )}
              </div>
            );
          })}
          {chatLoading && (
            <div className="flex items-center gap-3 text-sm font-semibold text-indigo-700 dark:text-indigo-200">
              <LoaderCircle size={18} className="animate-spin text-indigo-500 dark:text-indigo-300" />
              RAG : recherche des tickets puis raisonnement...
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        <div className="p-4 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {chatError && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-rose-50 border border-rose-100 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:border-rose-900/40 dark:text-rose-300">
              {chatError}
            </div>
          )}
          <div className="flex flex-wrap gap-2 mb-3">
            {[
              "Analyse tous les tickets en détail",
              "Y a-t-il des tickets doublons (nom+type+statut+SP+priorité) ?",
              "Quels bugs bloquent le projet ?",
              "Analyse de risques détaillée et recommandations",
            ].map((hint) => (
              <button
                key={hint}
                onClick={() => setChatInput(hint)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:text-indigo-300"
              >
                {hint}
              </button>
            ))}
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              sendRagChat();
            }}
            className="flex items-end gap-3"
          >
            <textarea
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendRagChat();
                }
              }}
              rows={2}
              placeholder="Pose une question RAG sur les tickets Jira..."
              className="flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:ring-indigo-900/40 caret-indigo-500"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim() || allIssues.length === 0}
              className="h-11 px-4 rounded-2xl bg-indigo-600 text-white font-bold text-sm inline-flex items-center gap-2 hover:bg-indigo-500 disabled:opacity-40"
            >
              <Send size={16} />
              Envoyer
            </button>
          </form>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[10px] text-slate-600 dark:text-slate-400">
              Historique enregistré localement (ne se perd pas au refresh).
            </p>
            <button
              type="button"
              onClick={() => {
                if (!confirm("Effacer l'historique RAG et le dernier rapport ?")) return;
                localStorage.removeItem(RAG_STORAGE_KEY);
                setChatMessages([
                  {
                    role: "assistant",
                    content: "Historique effacé. Tu peux recommencer une analyse.",
                  },
                ]);
                setAnalysis("");
                setRagTickets([]);
                setSimilarPairs([]);
                setActions([]);
              }}
              className="text-[10px] font-bold uppercase tracking-wider text-rose-600 hover:text-rose-500 dark:text-rose-400"
            >
              Effacer historique
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black uppercase tracking-widest text-slate-800 dark:text-slate-200">
                Rapport agent
              </h3>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                Synthèse projet générée par Qwen
              </p>
            </div>
            {loading && (
              <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                <LoaderCircle size={12} className="animate-spin" />
                Raisonnement...
              </span>
            )}
          </div>
          {analysis ? (
            <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <ReportBlock text={analysis} />
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-950/40">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Lance une analyse pour générer un diagnostic basé sur les tickets réellement présents.
              </p>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-black uppercase tracking-widest text-slate-800 dark:text-slate-200">
              Contexte RAG
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {ragTickets.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">Les tickets à risque apparaîtront ici.</p>
              ) : (
                ragTickets.map((ticket) => (
                  <div
                    key={ticket.key}
                    className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-indigo-600 dark:text-indigo-400">{ticket.key}</span>
                      <span className="text-[10px] uppercase text-slate-700 dark:text-slate-300">{ticket.priority}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-800 dark:text-slate-200">
                      {ticket.summary}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-400">
                      {[
                        ticket.type,
                        ticket.status,
                        ticket.priority && `Prio:${ticket.priority}`,
                        `SP:${ticket.storyPoints ?? "—"}`,
                        ticket.sprint,
                        ticket.assignee,
                        ticket.regression && `Reg:${ticket.regression}`,
                        ticket.resolution,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-amber-200 bg-amber-50/60 p-5 shadow-sm dark:border-amber-900/40 dark:bg-amber-950/20">
            <h3 className="mb-3 text-sm font-black uppercase tracking-widest text-amber-800 dark:text-amber-400">
              Doublons / suspects
            </h3>
            <p className="mb-3 text-[11px] text-slate-700 dark:text-slate-400">
              Doublon = même nom + type + statut + story points + priorité (tous ensemble).
            </p>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {similarPairs.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Aucun doublon / suspect détecté pour l’instant.
                </p>
              ) : (
                similarPairs.map((pair) => (
                  <div
                    key={`${pair.a}-${pair.b}`}
                    className="rounded-2xl border border-amber-200 bg-white px-3 py-2 dark:border-amber-900/30 dark:bg-slate-950"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-amber-800 dark:text-amber-300">
                        {pair.a} ↔ {pair.b}
                      </span>
                      <span
                        className={`text-[10px] font-black uppercase ${
                          pair.kind === "doublon"
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {pair.kind === "doublon" ? "DOUBLON" : "SUSPECT"}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-[11px] text-slate-800 dark:text-slate-300">
                      {pair.summaryA}
                    </p>
                    <p className="line-clamp-1 text-[11px] text-slate-700 dark:text-slate-400">{pair.summaryB}</p>
                    <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-400/90">
                      {(pair.reasons || []).join(" · ")}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-widest text-slate-800 dark:text-slate-200">
                Actions projet
              </h3>
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">{actions.length}</span>
            </div>
            {actions.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Après l&apos;analyse, l&apos;agent proposera : terminer un doublon, ou assigner un ticket.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-[11px] leading-5 text-slate-700 dark:text-slate-400">
                  Actions simples proposées par l&apos;agent. Chaque bouton applique{" "}
                  <strong className="text-slate-900 dark:text-slate-200">une seule correction dans Jira</strong>.
                </p>
                {actions.map((action, idx) => {
                  const info = describeAction(action);
                  const isDup = action.type === "resolve_duplicate";
                  return (
                    <div
                      key={`${action.type}-${idx}`}
                      className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3 dark:border-indigo-900/40 dark:bg-indigo-950/20"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                            {isDup ? <AlertTriangle size={12} /> : <UserX size={12} />}
                            {info.title}
                          </div>
                          <p className="mt-2 line-clamp-4 text-xs text-slate-800 dark:text-slate-300">
                            {info.detail}
                          </p>
                        </div>
                        <button
                          onClick={() => applyActions([action])}
                          disabled={applying}
                          className="shrink-0 rounded-xl bg-emerald-600 px-3 py-2 text-[11px] font-black uppercase tracking-wider text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          Appliquer
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {executed.length > 0 && (
              <div className="mt-4 space-y-1">
                {executed.map((item, idx) => (
                  <p
                    key={idx}
                    className={`flex items-center gap-2 text-xs ${item.ok ? "text-emerald-600" : "text-rose-500"}`}
                  >
                    {item.ok ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                    {item.detail}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: any;
  label: string;
  value: number;
  tone: "indigo" | "sky" | "rose" | "amber" | "emerald";
}) {
  const tones = {
    indigo: "text-indigo-500 bg-indigo-50 dark:bg-indigo-950/40",
    sky: "text-sky-500 bg-sky-50 dark:bg-sky-950/40",
    rose: "text-rose-500 bg-rose-50 dark:bg-rose-950/40",
    amber: "text-amber-500 bg-amber-50 dark:bg-amber-950/40",
    emerald: "text-emerald-500 bg-emerald-50 dark:bg-emerald-950/40",
  };
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className={`mb-3 inline-flex rounded-2xl p-2 ${tones[tone]}`}>
        <Icon size={16} />
      </div>
      <p className="text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-300">{label}</p>
      <p className="mt-1 text-3xl font-black text-slate-900 dark:text-slate-100">{value}</p>
    </div>
  );
}
