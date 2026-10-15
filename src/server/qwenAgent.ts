import { Agent } from "undici";
import axios from "axios";
import fs from "fs";
import path from "path";

const OLLAMA_URL = "http://localhost:11434/api/generate";
const OLLAMA_MODEL = process.env.QWEN_MODEL || "qwen3:8b";
const JIRA_BASE = "https://qwen-test.atlassian.net";

export type CompactIssue = {
  id: string;
  key: string;
  summary: string;
  description: string;
  type: string;
  status: string;
  priority: string;
  assignee: string;
  reporter: string;
  labels: string[];
  components: string[];
  sprint: string;
  allSprints: string[];
  storyPoints: number | null;
  regression: string;
  resolution: string;
  projectInterface: string;
  ageDays: number | null;
  created?: string;
  updated?: string;
};

export type SimilarPair = {
  a: string;
  b: string;
  kind: "doublon" | "suspect";
  score: number;
  reasons: string[];
  summaryA: string;
  summaryB: string;
  createdA?: string;
  createdB?: string;
  match?: {
    summary: boolean;
    type: boolean;
    status: boolean;
    priority: boolean;
    storyPoints: boolean;
  };
};

export type CompactSprint = {
  name: string;
  state?: string;
  startDate?: string;
  endDate?: string;
};

export type AgentAction =
  | {
      type: "resolve_duplicate";
      keepKey: string;
      closeKey: string;
      reason?: string;
    }
  | {
      type: "assign_issue";
      issueKey: string;
      reason?: string;
    }
  /** legacy (plus proposé par l'agent) */
  | { type: "comment"; issueKey: string; body: string }
  | {
      type: "save_analysis";
      issueKey: string;
      issueId?: string;
      rootCause: string;
      actionPlan: string;
      actionStatus?: string;
    };

export type ExecutedAction = AgentAction & {
  ok: boolean;
  detail: string;
};

type JiraConfig = { email?: string; token?: string; url?: string };

function issueKeyNum(key: string): number {
  const m = String(key).match(/(\d+)\s*$/);
  return m ? Number(m[1]) : 0;
}

function createdTime(issue?: CompactIssue): number {
  if (!issue?.created) return Number.NaN;
  const t = new Date(issue.created).getTime();
  return Number.isNaN(t) ? Number.NaN : t;
}

function isUnassignedIssue(issue?: CompactIssue | null): boolean {
  if (!issue) return false;
  const a = String(issue.assignee || "").trim();
  if (!a) return true;
  return /^(non assigné|non assigne|unassigned|none|-)$/i.test(a);
}

/** Original = créé en premier (date plus ancienne). Doublon = créé ensuite → à terminer. */
export function pickOriginalAndDuplicate(
  keyA: string,
  keyB: string,
  issues: CompactIssue[] = [],
): { keepKey: string; closeKey: string } {
  const a = keyA.toUpperCase();
  const b = keyB.toUpperCase();
  const byKey = new Map(issues.map((i) => [i.key.toUpperCase(), i]));
  const ia = byKey.get(a);
  const ib = byKey.get(b);
  const ta = createdTime(ia);
  const tb = createdTime(ib);
  if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) {
    return ta < tb ? { keepKey: a, closeKey: b } : { keepKey: b, closeKey: a };
  }
  // Fallback: plus petit numéro = original (PT-18 avant PT-25)
  if (issueKeyNum(a) <= issueKeyNum(b)) return { keepKey: a, closeKey: b };
  return { keepKey: b, closeKey: a };
}

/** Ne garde que les 2 actions simples supportées (agent). */
export function normalizeAgentActions(
  raw: any[],
  issues: CompactIssue[] = [],
): AgentAction[] {
  const out: AgentAction[] = [];
  const seenPair = new Set<string>();
  const seenAssign = new Set<string>();
  const byKey = new Map(issues.map((i) => [i.key.toUpperCase(), i]));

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

      const oriented = pickOriginalAndDuplicate(keepKey, closeKey, issues);
      keepKey = oriented.keepKey;
      closeKey = oriented.closeKey;

      const closeIssue = byKey.get(closeKey);
      if (closeIssue && !isOpenIssue(closeIssue)) continue;

      const pairId = [keepKey, closeKey].sort().join("::");
      if (seenPair.has(pairId)) continue;
      seenPair.add(pairId);
      out.push({
        type: "resolve_duplicate",
        keepKey,
        closeKey,
        reason:
          typeof a.reason === "string" && a.reason.trim()
            ? a.reason
            : `Garder l'original ${keepKey} (créé en premier), terminer le doublon ${closeKey}.`,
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
      if (issue && !isUnassignedIssue(issue)) continue;
      if (seenAssign.has(issueKey)) continue;
      seenAssign.add(issueKey);
      out.push({
        type: "assign_issue",
        issueKey,
        reason:
          typeof a.reason === "string" && a.reason.trim()
            ? a.reason
            : `Ticket non assigné — assigner à l'utilisateur connecté.`,
      });
    }
  }

  return out.slice(0, 12);
}

const ollamaAgent = new Agent({
  headersTimeout: 900000,
  bodyTimeout: 900000,
});

export function stripThinking(text: string): string {
  let cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  cleaned = cleaned.replace(/<think>[\s\S]*$/gi, "");
  return cleaned.trim();
}

function readFieldText(val: any): string {
  if (val === undefined || val === null || val === "") return "";
  if (typeof val === "string" || typeof val === "number") return String(val);
  if (typeof val === "object") {
    if (typeof val.content === "string") return val.content;
    // ADF description (Atlassian Document Format) — extract plain text lightly
    if (Array.isArray(val.content)) {
      const parts: string[] = [];
      const walk = (nodes: any[]) => {
        for (const n of nodes || []) {
          if (n?.text) parts.push(n.text);
          if (Array.isArray(n?.content)) walk(n.content);
        }
      };
      walk(val.content);
      return parts.join(" ").trim();
    }
    return String(val.value || val.name || val.id || "").trim();
  }
  return "";
}

function readStoryPoints(fields: any): number | null {
  const candidates = [
    fields?.customfield_10016,
    fields?.customfield_10508,
    fields?.customfield_10008,
    fields?.customfield_10106,
  ];
  for (const c of candidates) {
    if (c === undefined || c === null || c === "") continue;
    const n = Number(c);
    if (!Number.isNaN(n)) return n;
  }
  return null;
}

function readRegression(fields: any): string {
  const direct =
    readFieldText(fields?.customfield_10109) ||
    readFieldText(fields?.customfield_15300);
  if (direct) return direct.toUpperCase();
  for (const key of Object.keys(fields || {})) {
    if (!key.startsWith("customfield_")) continue;
    const v = readFieldText(fields[key]).toUpperCase();
    if (v === "YES" || v === "NO") return v;
  }
  return "";
}

export function compactIssue(issue: any): CompactIssue | null {
  if (!issue?.key) return null;
  const fields = issue.fields || {};
  const sprintField =
    fields.customfield_10020 || fields.customfield_10500 || fields.sprint;
  let sprint = "Aucun";
  if (Array.isArray(sprintField) && sprintField.length > 0) {
    const last = sprintField[sprintField.length - 1];
    sprint =
      typeof last === "string"
        ? last
        : last?.name || String(last);
  } else if (typeof sprintField === "string") {
    sprint = sprintField;
  }

  const descriptionRaw = readFieldText(fields.description);
  const sprintNames: string[] = [];
  if (Array.isArray(sprintField)) {
    for (const s of sprintField) {
      const name = typeof s === "string" ? s : s?.name || "";
      if (name && !sprintNames.includes(name)) sprintNames.push(name);
    }
  } else if (typeof sprintField === "string" && sprintField) {
    sprintNames.push(sprintField);
  }

  const createdMs = fields.created ? new Date(fields.created).getTime() : NaN;
  const ageDays = Number.isNaN(createdMs)
    ? null
    : Math.floor((Date.now() - createdMs) / (1000 * 60 * 60 * 24));

  const projectInterface =
    readFieldText(fields.customfield_10108) ||
    readFieldText(fields.customfield_10900) ||
    "";

  return {
    id: String(issue.id || issue.key),
    key: issue.key,
    summary: fields.summary || "Information non disponible",
    description: descriptionRaw.slice(0, 400),
    type: fields.issuetype?.name || "Information non disponible",
    status: fields.status?.name || "Information non disponible",
    priority: fields.priority?.name || "Information non disponible",
    assignee:
      fields.assignee?.displayName ||
      fields.assignee?.name ||
      fields.assignee?.emailAddress ||
      (fields.assignee?.accountId ? String(fields.assignee.accountId) : "") ||
      "Non assigné",
    reporter: fields.reporter?.displayName || "Inconnu",
    labels: Array.isArray(fields.labels) ? fields.labels : [],
    components: Array.isArray(fields.components)
      ? fields.components.map((c: any) => c?.name || String(c)).filter(Boolean)
      : [],
    sprint,
    allSprints: sprintNames,
    storyPoints: readStoryPoints(fields),
    regression: readRegression(fields),
    resolution: fields.resolution?.name || "Unresolved",
    projectInterface,
    ageDays,
    created: fields.created,
    updated: fields.updated,
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9àâäéèêëïîôùûüç_+-]+/i)
    .filter((w) => w.length > 2);
}

function normalizeTitle(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const t of setA) if (setB.has(t)) inter += 1;
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

function daysBetween(a?: string, b?: string): number | null {
  if (!a || !b) return null;
  const da = new Date(a).getTime();
  const db = new Date(b).getTime();
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.abs(da - db) / (1000 * 60 * 60 * 24);
}

/** Doublon = nom+type+statut+storyPoints+priorité TOUS identiques. Suspect = plusieurs indices. */
export function findSimilarPairs(
  issues: CompactIssue[],
  maxPairs = 20,
): SimilarPair[] {
  const pairs: SimilarPair[] = [];
  const n = Math.min(issues.length, 80);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const A = issues[i];
      const B = issues[j];
      const titleA = normalizeTitle(A.summary);
      const titleB = normalizeTitle(B.summary);
      const sameSummary = !!titleA && titleA === titleB;
      const sameType = A.type === B.type;
      const sameStatus = A.status === B.status;
      const samePriority = A.priority === B.priority;
      const sameStoryPoints =
        A.storyPoints === B.storyPoints ||
        (A.storyPoints == null && B.storyPoints == null);

      const match = {
        summary: sameSummary,
        type: sameType,
        status: sameStatus,
        priority: samePriority,
        storyPoints: sameStoryPoints,
      };

      // DOUBLON strict: les 5 champs ensemble
      if (
        sameSummary &&
        sameType &&
        sameStatus &&
        samePriority &&
        sameStoryPoints
      ) {
        pairs.push({
          a: A.key,
          b: B.key,
          kind: "doublon",
          score: 1,
          reasons: [
            "doublon_exact",
            "meme_nom",
            "meme_type",
            "meme_statut",
            "meme_priorite",
            `meme_story_points:${A.storyPoints ?? "vide"}`,
          ],
          summaryA: A.summary,
          summaryB: B.summary,
          createdA: A.created,
          createdB: B.created,
          match,
        });
        continue;
      }

      // Suspect: titre proche/identique + AU MOINS 2 autres champs parmi type/statut/prio/SP
      const titleSim = jaccard(tokenize(titleA), tokenize(titleB));
      const tokensA = tokenize(A.summary + " " + (A.description || ""));
      const tokensB = tokenize(B.summary + " " + (B.description || ""));
      const textSim = jaccard(tokensA, tokensB);
      const titleClose =
        sameSummary ||
        titleSim >= 0.6 ||
        textSim >= 0.5 ||
        (titleA.length > 8 &&
          titleB.length > 8 &&
          (titleA.includes(titleB) || titleB.includes(titleA)));

      if (!titleClose) continue;

      const extraMatches = [
        sameType && "meme_type",
        sameStatus && "meme_statut",
        samePriority && "meme_priorite",
        sameStoryPoints && A.storyPoints != null && "meme_story_points",
      ].filter(Boolean) as string[];

      const dayGap = daysBetween(A.created, B.created);
      if (dayGap !== null && dayGap <= 1) extraMatches.push("meme_jour_creation");

      // Exige plusieurs indices (pas un seul champ en commun)
      if (extraMatches.length < 2) continue;

      const reasons = [
        sameSummary ? "titre_identique" : "titre_proche",
        ...extraMatches,
      ];
      const score = Math.min(
        0.95,
        0.35 + extraMatches.length * 0.15 + (sameSummary ? 0.2 : titleSim * 0.2),
      );

      pairs.push({
        a: A.key,
        b: B.key,
        kind: "suspect",
        score: Number(score.toFixed(3)),
        reasons,
        summaryA: A.summary,
        summaryB: B.summary,
        createdA: A.created,
        createdB: B.created,
        match,
      });
    }
  }

  return pairs
    .sort((x, y) => {
      if (x.kind !== y.kind) return x.kind === "doublon" ? -1 : 1;
      return y.score - x.score;
    })
    .slice(0, maxPairs);
}

function wantsDetailedTicketAnalysis(query: string): boolean {
  return detectQueryIntent(query) === "detail";
}

export type QueryIntent = "detail" | "duplicates" | "risks" | "general";

export function detectQueryIntent(query: string): QueryIntent {
  const q = query.toLowerCase();
  if (
    /doublon|duplicate|suspect|similaire|copie|m[eê]me nom|nom\s*\+|sp\+priori/i.test(
      q,
    )
  ) {
    return "duplicates";
  }
  if (
    /risque|recommandation|blocker|critique|critical|regression yes/i.test(q) &&
    !/analys(e|er)? tous les tickets en d[eé]tail/i.test(q)
  ) {
    return "risks";
  }
  if (
    /analys|d[eé]tail|chaque ticket|tous les tickets|fiche|explique.*ticket/i.test(
      q,
    )
  ) {
    return "detail";
  }
  return "general";
}

/** Rapport uniquement sur les doublons (réponse dédiée) */
export function buildDuplicatesOnlyReport(
  pairs: SimilarPair[],
  issues: CompactIssue[],
): string {
  const byKey = new Map(issues.map((i) => [i.key.toUpperCase(), i]));
  const doublons = pairs.filter((p) => p.kind === "doublon");
  const suspects = pairs.filter((p) => p.kind === "suspect");

  const lines: string[] = [];
  lines.push(`# Réponse — Tickets doublons`);
  lines.push(``);
  lines.push(
    `Règle: un **doublon** = **même nom + type + statut + story points + priorité** (tous ensemble).`,
  );
  lines.push(``);

  if (doublons.length === 0) {
    lines.push(`## Résultat`);
    lines.push(`**Non** — aucun ticket doublon strict détecté.`);
  } else {
    lines.push(`## Résultat`);
    lines.push(`**Oui** — ${doublons.length} paire(s) doublon détectée(s).`);
    lines.push(``);
    lines.push(`## Doublons`);
    for (const p of doublons) {
      const A = byKey.get(p.a.toUpperCase());
      const B = byKey.get(p.b.toUpperCase());
      lines.push(`### ${p.a} ↔ ${p.b}`);
      lines.push(`- Nom: « ${p.summaryA} »`);
      if (A && B) {
        lines.push(
          `- Type: ${A.type} | Statut: ${A.status} | Priorité: ${A.priority} | SP: ${A.storyPoints ?? "—"}`,
        );
        lines.push(
          `- Les deux tickets partagent bien ces 5 champs → **DOUBLON**.`,
        );
        lines.push(`- ${p.a}: sprint=${A.sprint}, regression=${A.regression || "—"}, résolution=${A.resolution}`);
        lines.push(`- ${p.b}: sprint=${B.sprint}, regression=${B.regression || "—"}, résolution=${B.resolution}`);
      }
      lines.push(``);
    }
  }

  lines.push(`## Suspects (pas doublons stricts)`);
  if (suspects.length === 0) {
    lines.push(`Aucun suspect.`);
  } else {
    for (const p of suspects) {
      lines.push(
        `- ${p.a} ↔ ${p.b} — ${(p.reasons || []).join(", ")} (titres proches mais pas les 5 champs identiques)`,
      );
    }
  }

  return lines.join("\n");
}

export function buildDeterministicDetailReport(
  issues: CompactIssue[],
  pairs: SimilarPair[],
  stats: ReturnType<typeof projectStats>,
  opts?: { includeDuplicatesSection?: boolean },
): string {
  const includeDup = opts?.includeDuplicatesSection !== false;
  const open = (i: CompactIssue) =>
    !/done|resolved|closed|terminé/i.test(i.status);
  const done = (i: CompactIssue) => !open(i);

  const signalLines = [
    `- Terminé + Regression YES: ${issues.filter((i) => done(i) && i.regression === "YES").length}`,
    `- Ouvert + Regression YES: ${issues.filter((i) => open(i) && i.regression === "YES").length}`,
    `- À faire Critical/Blocker/Highest: ${issues.filter((i) => open(i) && /à faire|to do|backlog|open/i.test(i.status) && /critical|blocker|highest/i.test(i.priority)).length}`,
    `- Non assignés ouverts: ${issues.filter((i) => open(i) && i.assignee === "Non assigné").length}`,
    `- Sans story points (ouverts): ${issues.filter((i) => open(i) && i.storyPoints == null).length}`,
    `- Carry-over (>1 sprint): ${issues.filter((i) => (i.allSprints || []).length > 1).length}`,
    `- Ouverts > 30 jours: ${issues.filter((i) => open(i) && i.ageDays != null && i.ageDays > 30).length}`,
  ].join("\n");

  const fiches = issues.map(formatTicketFiche).join("\n\n");
  let report = `# 1. Résumé du projet
- Total tickets: ${stats.total} (fiches listées: ${issues.length})
- Non assignés: ${stats.unassigned} | Bugs ouverts: ${stats.openBugs} | Sans sprint: ${stats.noSprint}
- Statuts: ${JSON.stringify(stats.byStatus)}
- Types: ${JSON.stringify(stats.byType)}
- Priorités: ${JSON.stringify(stats.byPriority)}

# 2. Signaux transverses (compteurs)
${signalLines}

# 3. Fiches tickets (détail par ticket)
${fiches || "_Aucun ticket dans le contexte._"}
`;
  if (includeDup) {
    report += `
# 4. Doublons et suspects (aperçu)
${formatSimilarPairsSection(pairs)}
`;
  }
  return report;
}

export function retrieveRelevant(
  issues: CompactIssue[],
  query: string,
  k = 12,
): CompactIssue[] {
  const qTokens = tokenize(query);
  const qSet = new Set(qTokens);
  const queryUpper = query.toUpperCase();
  const detailed = wantsDetailedTicketAnalysis(query);
  const limit = detailed ? Math.max(k, 28) : k;

  const scored = issues.map((issue) => {
    const blob = [
      issue.key,
      issue.summary,
      issue.description,
      issue.type,
      issue.status,
      issue.priority,
      issue.assignee,
      issue.sprint,
      issue.regression,
      issue.resolution,
      ...(issue.labels || []),
      ...(issue.components || []),
    ].join(" ");
    const tokens = tokenize(blob);
    let score = 0;
    for (const t of tokens) {
      if (qSet.has(t)) score += 1;
    }
    if (queryUpper.includes(issue.key.toUpperCase())) score += 25;
    const status = issue.status.toLowerCase();
    if (/to do|à faire|open|in progress|en cours|review/.test(status)) score += 1;
    if (/highest|blocker|critical|high/.test(issue.priority.toLowerCase())) score += 2;
    if (issue.assignee === "Non assigné") score += 1;
    if (detailed) score += 0.5;
    return { issue, score };
  });

  const matched = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  if (matched.length > 0) return matched.slice(0, limit).map((s) => s.issue);

  // Analyse globale: prioriser ouverts + risques, puis un échantillon du reste
  const open = issues.filter(
    (i) => !/done|resolved|closed|terminé/.test(i.status.toLowerCase()),
  );
  const pool = detailed
    ? [...open, ...issues.filter((i) => !open.includes(i))]
    : open;
  return pool.slice(0, limit);
}

export function projectStats(issues: CompactIssue[], sprints: CompactSprint[]) {
  const byStatus: Record<string, number> = {};
  const byType: Record<string, number> = {};
  const byPriority: Record<string, number> = {};
  let unassigned = 0;
  let noSprint = 0;
  let openBugs = 0;

  for (const issue of issues) {
    byStatus[issue.status] = (byStatus[issue.status] || 0) + 1;
    byType[issue.type] = (byType[issue.type] || 0) + 1;
    byPriority[issue.priority] = (byPriority[issue.priority] || 0) + 1;
    if (issue.assignee === "Non assigné") unassigned += 1;
    if (!issue.sprint || issue.sprint === "Aucun") noSprint += 1;
    const open = !/done|resolved|closed|terminé/.test(issue.status.toLowerCase());
    if (open && /bug/i.test(issue.type)) openBugs += 1;
  }

  const riskIssues = issues
    .filter((i) => !/done|resolved|closed|terminé/.test(i.status.toLowerCase()))
    .sort((a, b) => {
      const rank = (p: string) =>
        /highest|blocker|critical/.test(p.toLowerCase())
          ? 0
          : /high/.test(p.toLowerCase())
            ? 1
            : 2;
      return rank(a.priority) - rank(b.priority);
    })
    .slice(0, 40);

  const similarPairs = findSimilarPairs(issues, 20);

  return {
    total: issues.length,
    byStatus,
    byType,
    byPriority,
    unassigned,
    noSprint,
    openBugs,
    sprintCount: sprints.length,
    riskIssues,
    similarPairs,
  };
}

export async function callOllama(prompt: string, numPredict = 900): Promise<string> {
  // i5 portable: timeout long, mais prompts doivent rester courts
  const timeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS || 1_200_000); // 20 min
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt,
        stream: false,
        think: false,
        keep_alive: "30m",
        options: {
          temperature: 0.15,
          num_predict: numPredict,
          num_ctx: 4096,
        },
      }),
      dispatcher: ollamaAgent as any,
      signal: controller.signal,
    } as any);

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Ollama HTTP ${response.status}: ${text.slice(0, 240)}`);
    }

    const data = await response.json();
    return stripThinking(data.response || "");
  } catch (error: any) {
    if (error?.name === "AbortError") {
      throw new Error(
        "Ollama a dépassé le délai de réponse. Sur un i5 portable, utilise un modèle plus léger (ex. qwen2.5:3b) ou relance une question plus courte.",
      );
    }
    const details = error?.message || String(error);
    if (/fetch failed|ECONNREFUSED|ENOTFOUND/i.test(details)) {
      throw new Error(
        "Ollama n'est pas joignable sur http://localhost:11434. Démarre Ollama puis exécute: ollama pull qwen3:8b",
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/** Fiche ticket complète — sans coûts TND */
export function formatTicketFiche(issue: CompactIssue): string {
  const created = issue.created
    ? new Date(issue.created).toLocaleString("fr-FR")
    : "—";
  const updated = issue.updated
    ? new Date(issue.updated).toLocaleString("fr-FR")
    : "—";
  const open = !/done|resolved|closed|terminé/i.test(issue.status);
  const observations: string[] = [];
  if (issue.regression === "YES" && !open) {
    observations.push("Terminé avec Regression=YES (régression confirmée potentielle)");
  }
  if (
    open &&
    /critical|blocker|highest/i.test(issue.priority) &&
    /à faire|to do|backlog|open/i.test(issue.status)
  ) {
    observations.push("Priorité critique encore À faire");
  }
  if (issue.regression === "YES" && open) {
    observations.push("Regression=YES encore ouvert (potential)");
  }
  if (issue.assignee === "Non assigné" && open) {
    observations.push("Non assigné");
  }
  if (issue.storyPoints == null && open) {
    observations.push("Sans story points");
  }
  if ((issue.allSprints || []).length > 1) {
    observations.push(`Carry-over: ${issue.allSprints.join(" → ")}`);
  }
  if (issue.ageDays != null && issue.ageDays > 30 && open) {
    observations.push(`Ancien ticket ouvert (${issue.ageDays} j)`);
  }

  return `**${issue.key}** — ${issue.summary}
- Type: ${issue.type} | Statut: ${issue.status} | Priorité: ${issue.priority}
- Story points: ${issue.storyPoints ?? "—"} | Sprint actuel: ${issue.sprint}
- Historique sprints: ${(issue.allSprints || []).join(", ") || "—"}
- Assignee: ${issue.assignee} | Reporter: ${issue.reporter}
- Regression: ${issue.regression || "—"} | Résolution: ${issue.resolution}
- Project Interface: ${issue.projectInterface || "—"}
- Âge: ${issue.ageDays != null ? `${issue.ageDays} jours` : "—"}
- Créé: ${created} | Mis à jour: ${updated}
- Labels: ${(issue.labels || []).join(", ") || "—"} | Composants: ${(issue.components || []).join(", ") || "—"}
- Description: ${(issue.description || "—").slice(0, 300)}
- Observation: ${observations.length ? observations.join(" ; ") : "RAS"}`;
}

/** Rapport risques détaillés (plus poussé que l'agent) */
export function buildRisksDetailReport(issues: CompactIssue[]): string {
  const open = (i: CompactIssue) =>
    !/done|resolved|closed|terminé/i.test(i.status);
  const done = (i: CompactIssue) => !open(i);
  const prioHigh = (i: CompactIssue) =>
    /critical|blocker|highest|high/i.test(i.priority);

  const groups: { title: string; items: CompactIssue[]; why: string }[] = [
    {
      title: "Terminé + Regression = YES",
      why: "Régression confirmée / close — vérifier l'impact et le suivi.",
      items: issues.filter((i) => done(i) && i.regression === "YES"),
    },
    {
      title: "À faire + priorité Critical / Blocker / Highest",
      why: "Travail critique non démarré — risque immédiat pour le sprint.",
      items: issues.filter(
        (i) =>
          open(i) &&
          /à faire|to do|backlog|open/i.test(i.status) &&
          /critical|blocker|highest/i.test(i.priority),
      ),
    },
    {
      title: "Ouvert + Regression = YES (Potential)",
      why: "Régression encore ouverte — à traiter avant clôture du sprint.",
      items: issues.filter((i) => open(i) && i.regression === "YES"),
    },
    {
      title: "Bugs ouverts prioritaires",
      why: "Bugs actifs avec priorité haute.",
      items: issues.filter(
        (i) => open(i) && /bug/i.test(i.type) && prioHigh(i),
      ),
    },
    {
      title: "Non assignés ouverts",
      why: "Personne responsable — risque de stagnation.",
      items: issues.filter((i) => open(i) && i.assignee === "Non assigné"),
    },
    {
      title: "Sans story points (ouverts)",
      why: "Estimation manquante — planification fragile.",
      items: issues.filter((i) => open(i) && i.storyPoints == null),
    },
    {
      title: "Carry-over (plusieurs sprints)",
      why: "Ticket reporté entre sprints.",
      items: issues.filter((i) => (i.allSprints || []).length > 1),
    },
    {
      title: "Tickets ouverts > 30 jours",
      why: "Vieillissement — dette / oubli possible.",
      items: issues.filter(
        (i) => open(i) && i.ageDays != null && i.ageDays > 30,
      ),
    },
  ];

  const lines: string[] = [
    `# Analyse de risques détaillée`,
    ``,
    `Rapport plus détaillé que l'analyse agent (règles métier + recommandations concrètes).`,
    ``,
  ];

  let riskIndex = 0;
  for (const g of groups) {
    lines.push(`## ${g.title}`);
    lines.push(`_Pourquoi:_ ${g.why}`);
    if (g.items.length === 0) {
      lines.push(`Aucun ticket dans cette catégorie.`);
    } else {
      for (const i of g.items) {
        riskIndex += 1;
        lines.push(
          `${riskIndex}. **${i.key}** — ${i.summary} | ${i.type} | ${i.status} | ${i.priority} | SP:${i.storyPoints ?? "—"} | Reg:${i.regression || "—"} | Sprint:${i.sprint}`,
        );
      }
      lines.push(
        `**Recommandation:** traiter ${g.items
          .slice(0, 3)
          .map((i) => i.key)
          .join(", ")}${g.items.length > 3 ? "…" : ""} en priorité dans ce groupe.`,
      );
    }
    lines.push(``);
  }

  lines.push(`## Synthèse des actions`);
  lines.push(
    `1. Clôturer ou documenter les tickets **Terminé + Regression YES**.`,
  );
  lines.push(
    `2. Démarrer immédiatement les **Critical/Blocker À faire**.`,
  );
  lines.push(
    `3. Assigner les tickets non assignés et estimer ceux sans story points.`,
  );
  lines.push(
    `4. Surveiller les **Regression YES ouverts** avant fin de sprint.`,
  );

  return lines.join("\n");
}

function isOpenIssue(issue: CompactIssue): boolean {
  return !/done|resolved|closed|terminé/i.test(issue.status);
}

function attentionHint(issue: CompactIssue): string {
  const bits: string[] = [];
  if (/blocker/i.test(issue.priority)) bits.push("bloque le reste du travail");
  if (/critical/i.test(issue.priority)) bits.push("impact critique");
  if (/highest/i.test(issue.priority)) bits.push("urgence max");
  if (/high/i.test(issue.priority) && !/highest/i.test(issue.priority)) {
    bits.push("priorité haute sprint");
  }
  if (issue.regression === "YES") bits.push("régression (bug revenu)");
  if (issue.assignee === "Non assigné") bits.push("sans assignee");
  if (
    /à faire|to do|backlog|open/i.test(issue.status) &&
    /critical|blocker|highest/i.test(issue.priority)
  ) {
    bits.push("pas encore démarré");
  }
  if (issue.ageDays != null && issue.ageDays > 30) {
    bits.push(`ouvert depuis ${issue.ageDays}j`);
  }
  if (issue.storyPoints == null) bits.push("SP manquant");
  return bits.length ? bits.join(" · ") : "à surveiller ce sprint";
}

function formatAttentionLine(issue: CompactIssue): string {
  return `- **${issue.key}**: ${issue.status} / ${issue.priority} / Reg=${issue.regression || "—"} / SP=${issue.storyPoints ?? "—"}
  → ${attentionHint(issue)}`;
}

/**
 * Fallback actions (si l'agent n'en renvoie pas).
 * Seulement 2 types simples: terminer doublon + assigner non assigné.
 */
export function buildAgentSuggestedActions(
  issues: CompactIssue[],
  pairs: SimilarPair[],
): { text: string; actions: AgentAction[] } {
  const open = issues.filter(isOpenIssue);
  const unassigned = open.filter((i) => isUnassignedIssue(i)).slice(0, 6);
  const doublons = [
    ...pairs.filter((p) => p.kind === "doublon"),
    ...pairs.filter((p) => p.kind === "suspect"),
  ];

  const actions: AgentAction[] = [];
  const lines: string[] = [
    `## Actions proposées (simples)`,
    ``,
    `Deux actions seulement — proposées par l'agent, appliquées une par une:`,
    `1) **Terminer le doublon** (garder l'original plus ancien, fermer le plus récent)`,
    `2) **Assigner** un ticket réellement non assigné`,
    ``,
  ];

  let n = 0;
  const seenPair = new Set<string>();
  for (const p of doublons) {
    const { keepKey, closeKey } = pickOriginalAndDuplicate(p.a, p.b, issues);
    const pairId = [keepKey, closeKey].sort().join("::");
    if (seenPair.has(pairId)) continue;
    seenPair.add(pairId);
    n += 1;
    lines.push(
      `${n}. Doublon **${closeKey}** de l'original **${keepKey}** → terminer ${closeKey} uniquement.`,
    );
    actions.push({
      type: "resolve_duplicate",
      keepKey,
      closeKey,
      reason: `Original ${keepKey} (créé en premier) — terminer le doublon ${closeKey}.`,
    });
    if (actions.length >= 8) break;
  }

  for (const i of unassigned) {
    n += 1;
    lines.push(`${n}. **${i.key}** non assigné → assigner à moi.`);
    actions.push({
      type: "assign_issue",
      issueKey: i.key,
      reason: `Statut « ${i.status} », priorité ${i.priority}.`,
    });
  }

  if (n === 0) {
    lines.push(`Aucune action doublon / non-assigné pour le moment.`);
  } else {
    lines.push(``);
    lines.push(`_Total: ${actions.length} action(s) prêtes dans le panneau._`);
  }

  return { text: lines.join("\n"), actions: normalizeAgentActions(actions, issues) };
}

/** Markdown Actions aligné sur le panneau (doublon + assign uniquement). */
export function formatActionsMarkdown(actions: AgentAction[]): string {
  const lines: string[] = [
    `## Actions proposées`,
    ``,
    `Uniquement 2 types — clique **Appliquer** dans le panneau à droite:`,
    ``,
  ];
  if (!actions.length) {
    lines.push(`Aucune action doublon / non-assigné pour le moment.`);
    return lines.join("\n");
  }
  let n = 0;
  for (const a of actions) {
    n += 1;
    if (a.type === "resolve_duplicate") {
      lines.push(
        `${n}. **Terminer le doublon** — garder **${a.keepKey}**, terminer **${a.closeKey}**.` +
          (a.reason ? ` (${a.reason})` : ""),
      );
    } else if (a.type === "assign_issue") {
      lines.push(
        `${n}. **Assigner** **${a.issueKey}** à l'utilisateur Jira connecté.` +
          (a.reason ? ` (${a.reason})` : ""),
      );
    }
  }
  lines.push(``);
  lines.push(`_Total: ${actions.length} action(s) prêtes dans le panneau._`);
  return lines.join("\n");
}

/** Enlève l'ancien texte « Commentaire Jira / Plan d'action » du rapport. */
export function stripLegacyActionProse(report: string): string {
  let text = report || "";
  text = text.replace(
    /(?:^|\n)#{0,6}\s*\**Actions[^\n]*\**\s*\n[\s\S]*$/i,
    "\n",
  );
  text = text.replace(
    /(?:^|\n)\**Actions automatiques proposées\**[\s\S]*$/i,
    "\n",
  );
  text = text
    .split("\n")
    .filter((line) => {
      if (/commentaire jira/i.test(line)) return false;
      if (/save_analysis/i.test(line)) return false;
      if (/rappeler l['’]urgence/i.test(line)) return false;
      if (/signaler la r[eé]gression/i.test(line)) return false;
      if (/_\s*Total:\s*\d+\s*proposition/i.test(line)) return false;
      if (
        /13 action\(s\) prêtes/i.test(line) ||
        /\d+ action\(s\) prêtes dans le panneau/i.test(line)
      ) {
        return false;
      }
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text;
}

/** Remplace toute section Actions (ancienne ou inventée par le modèle). */
export function ensureAgentActionsSection(
  report: string,
  actions: AgentAction[],
): string {
  const cleaned = stripLegacyActionProse(report);
  return `${cleaned}\n\n${formatActionsMarkdown(actions)}`.trim();
}

/** Bloc stats fixe pour « En bref » (analyse agent) */
export function formatAgentEnBref(
  stats: ReturnType<typeof projectStats>,
): string {
  return `## En bref
- Total: ${stats.total} | Non assignés: ${stats.unassigned} | Bugs ouverts: ${stats.openBugs} | Sans sprint: ${stats.noSprint}
- Statuts: ${JSON.stringify(stats.byStatus)}
- Types: ${JSON.stringify(stats.byType)}`;
}

/** Injecte / remplace la section En bref avec les stats exactes */
export function ensureAgentEnBref(
  report: string,
  stats: ReturnType<typeof projectStats>,
): string {
  const enBref = formatAgentEnBref(stats);
  const text = (report || "").trim();
  if (!text) {
    return `# Analyse agent — synthèse projet\n\n${enBref}`;
  }

  if (/^##\s*En bref\b/im.test(text)) {
    return text.replace(
      /##\s*En bref\b[\s\S]*?(?=\n##\s|\n#\s|$)/i,
      `${enBref}\n\n`,
    );
  }

  if (/^#\s*Analyse agent/im.test(text)) {
    return text.replace(
      /^(#\s*Analyse agent[^\n]*\n+)/i,
      `$1\n${enBref}\n\n`,
    );
  }

  return `# Analyse agent — synthèse projet\n\n${enBref}\n\n${text}`;
}
export function buildAgentExecutiveReport(
  issues: CompactIssue[],
  pairs: SimilarPair[],
  stats: ReturnType<typeof projectStats>,
): string {
  const attention = issues
    .filter(isOpenIssue)
    .filter(
      (i) =>
        /critical|blocker|highest|high/i.test(i.priority) ||
        i.regression === "YES" ||
        i.assignee === "Non assigné",
    )
    .sort((a, b) => {
      const score = (i: CompactIssue) => {
        let s = 0;
        if (/blocker/i.test(i.priority)) s += 50;
        if (/critical/i.test(i.priority)) s += 45;
        if (/highest/i.test(i.priority)) s += 40;
        if (/high/i.test(i.priority)) s += 20;
        if (i.regression === "YES") s += 15;
        if (i.assignee === "Non assigné") s += 10;
        if (i.ageDays) s += Math.min(i.ageDays / 10, 8);
        return s;
      };
      return score(b) - score(a);
    })
    .slice(0, 8);

  const { text: actionsText } = buildAgentSuggestedActions(issues, pairs);

  return `# Analyse agent — synthèse projet
${formatAgentEnBref(stats)}

## Points d'attention
${
  attention.length
    ? attention.map((i) => formatAttentionLine(i)).join("\n")
    : "- Aucun point critique évident"
}

## Doublons (aperçu)
${formatSimilarPairsSection(pairs)}

${actionsText}

_Fiches complètes → chat « Analyse tous les tickets en détail ». Risques poussés → « Analyse de risques détaillée et recommandations »._
`;
}

export function formatSimilarPairsSection(pairs: SimilarPair[]): string {
  const doublons = pairs.filter((p) => p.kind === "doublon");
  const suspects = pairs.filter((p) => p.kind === "suspect");
  const lines: string[] = [];
  lines.push(
    doublons.length > 0
      ? `- **Doublons détectés: OUI (${doublons.length})** — même nom + type + statut + story points + priorité`
      : "- **Doublons détectés: NON** — aucun ticket avec nom+type+statut+SP+priorité tous identiques",
  );
  for (const p of doublons) {
    lines.push(`  - DOUBLON ${p.a} ↔ ${p.b} — « ${p.summaryA} »`);
  }
  if (suspects.length === 0) {
    lines.push("- Suspects: aucun");
  } else {
    lines.push(`- Suspects (${suspects.length}):`);
    for (const p of suspects.slice(0, 12)) {
      lines.push(
        `  - SUSPECT ${p.a} ↔ ${p.b} — ${(p.reasons || []).join(", ")}`,
      );
    }
  }
  return lines.join("\n");
}

function slimIssueForLlm(issue: CompactIssue) {
  return {
    key: issue.key,
    summary: issue.summary.slice(0, 120),
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    storyPoints: issue.storyPoints,
    sprint: issue.sprint,
    regression: issue.regression,
    resolution: issue.resolution,
    assignee: issue.assignee,
    ageDays: issue.ageDays,
  };
}

export function parseActions(text: string): { answer: string; actions: AgentAction[] } {
  const marker = "ACTIONS_JSON:";
  const idx = text.lastIndexOf(marker);
  let answer = text.trim();
  let actions: AgentAction[] = [];

  if (idx !== -1) {
    answer = text.slice(0, idx).trim();
    const raw = text.slice(idx + marker.length).trim();
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        if (Array.isArray(parsed)) {
          actions = normalizeAgentActions(parsed, issues);
        }
      } catch {
        actions = [];
      }
    }
  }

  return { answer, actions };
}

async function jiraRequest(
  config: JiraConfig,
  jiraPath: string,
  method = "GET",
  data?: any,
) {
  if (!config?.token) throw new Error("Jira token manquant");
  const base = (config.url || JIRA_BASE).replace(/\/$/, "");
  const authHeader = config.email
    ? `Basic ${Buffer.from(`${config.email}:${config.token}`).toString("base64")}`
    : `Bearer ${config.token}`;

  const response = await axios({
    method,
    url: `${base}${jiraPath}`,
    headers: {
      Authorization: authHeader,
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0",
    },
    ...(method !== "GET" && data !== undefined ? { data } : {}),
    timeout: 30000,
    proxy: false,
  });
  return response.data;
}

function loadAnalysisDb(dbPath: string): Record<string, any> {
  if (!fs.existsSync(dbPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(dbPath, "utf-8"));
  } catch {
    return {};
  }
}

function saveAnalysisDb(dbPath: string, database: Record<string, any>) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(dbPath, JSON.stringify(database, null, 2), "utf-8");
}

async function transitionToDone(
  jiraConfig: JiraConfig,
  issueKey: string,
): Promise<string> {
  const data = await jiraRequest(
    jiraConfig,
    `/rest/api/2/issue/${issueKey}/transitions`,
  );
  const transitions: any[] = data?.transitions || [];
  const pick =
    transitions.find((t) =>
      /done|closed|résolu|resolu|terminé|termine|resolve|complete|annul/i.test(
        `${t.name || ""} ${t.to?.name || ""}`,
      ),
    ) ||
    transitions.find((t) =>
      /done|complete/i.test(t.to?.statusCategory?.key || ""),
    ) ||
    transitions.find((t) =>
      /done|complete/i.test(t.to?.statusCategory?.name || ""),
    );

  if (!pick?.id) {
    throw new Error(
      `Aucune transition « Done/Closed » trouvée pour ${issueKey}`,
    );
  }

  await jiraRequest(
    jiraConfig,
    `/rest/api/2/issue/${issueKey}/transitions`,
    "POST",
    { transition: { id: pick.id } },
  );
  return pick.name || pick.to?.name || String(pick.id);
}

export async function executeActions(opts: {
  actions: AgentAction[];
  issues: CompactIssue[];
  jiraConfig?: JiraConfig;
  dbPath: string;
}): Promise<ExecutedAction[]> {
  const { actions, issues, jiraConfig, dbPath } = opts;
  const byKey = new Map(issues.map((i) => [i.key.toUpperCase(), i]));
  const results: ExecutedAction[] = [];
  const fromAgent = normalizeAgentActions(actions as any[], issues);
  const toRun: AgentAction[] =
    fromAgent.length > 0
      ? fromAgent
      : (actions || []).filter(
          (a) =>
            a?.type === "resolve_duplicate" ||
            a?.type === "assign_issue" ||
            a?.type === "comment" ||
            a?.type === "save_analysis",
        );

  for (const action of toRun) {
    try {
      if (action.type === "resolve_duplicate") {
        if (!jiraConfig?.token) {
          results.push({
            ...action,
            ok: false,
            detail: "Connexion Jira requise pour terminer le doublon",
          });
          continue;
        }
        const keep = byKey.get(action.keepKey.toUpperCase());
        const close = byKey.get(action.closeKey.toUpperCase());
        if (!keep || !close) {
          results.push({
            ...action,
            ok: false,
            detail: "Ticket doublon introuvable dans le contexte",
          });
          continue;
        }

        try {
          await jiraRequest(jiraConfig, `/rest/api/2/issueLink`, "POST", {
            type: { name: "Duplicate" },
            inwardIssue: { key: close.key },
            outwardIssue: { key: keep.key },
          });
        } catch (linkErr: any) {
          // Lien déjà existant ou nom de type différent — on continue la fermeture
          console.warn(
            "Lien Duplicate:",
            linkErr?.response?.data || linkErr?.message,
          );
        }

        await jiraRequest(
          jiraConfig,
          `/rest/api/2/issue/${close.key}/comment`,
          "POST",
          {
            body: `[FlowGuard] Doublon de ${keep.key}. Ticket terminé automatiquement (garder ${keep.key}).`,
          },
        );

        const transitionName = await transitionToDone(jiraConfig, close.key);
        results.push({
          ...action,
          ok: true,
          detail: `${close.key} terminé (${transitionName}) — doublon de ${keep.key}`,
        });
        continue;
      }

      if (action.type === "assign_issue") {
        if (!jiraConfig?.token) {
          results.push({
            ...action,
            ok: false,
            detail: "Connexion Jira requise pour assigner",
          });
          continue;
        }
        const issue = byKey.get(action.issueKey.toUpperCase());
        if (!issue) {
          results.push({
            ...action,
            ok: false,
            detail: "Ticket introuvable pour assignation",
          });
          continue;
        }
        if (!isUnassignedIssue(issue)) {
          results.push({
            ...action,
            ok: false,
            detail: `${issue.key} est déjà assigné à ${issue.assignee}`,
          });
          continue;
        }
        const me = await jiraRequest(jiraConfig, `/rest/api/2/myself`);
        const accountId = me?.accountId;
        if (!accountId) {
          results.push({
            ...action,
            ok: false,
            detail: "Impossible de lire le compte Jira connecté",
          });
          continue;
        }
        await jiraRequest(jiraConfig, `/rest/api/2/issue/${issue.key}`, "PUT", {
          fields: { assignee: { accountId } },
        });
        results.push({
          ...action,
          ok: true,
          detail: `${issue.key} assigné à ${me.displayName || me.emailAddress || "moi"}`,
        });
        continue;
      }

      if (action.type === "comment") {
        const issue = byKey.get(String(action.issueKey || "").toUpperCase());
        if (!issue) {
          results.push({ ...action, ok: false, detail: "Ticket introuvable dans le contexte RAG" });
          continue;
        }
        if (!jiraConfig?.token) {
          results.push({ ...action, ok: false, detail: "Connexion Jira requise pour commenter" });
          continue;
        }
        await jiraRequest(jiraConfig, `/rest/api/2/issue/${issue.key}/comment`, "POST", {
          body: action.body,
        });
        results.push({ ...action, ok: true, detail: `Commentaire ajouté sur ${issue.key}` });
        continue;
      }

      if (action.type === "save_analysis") {
        const issue =
          byKey.get(String(action.issueKey || "").toUpperCase()) ||
          issues.find((i) => i.id === action.issueId);
        if (!issue) {
          results.push({ ...action, ok: false, detail: "Ticket introuvable pour l'analyse" });
          continue;
        }
        const database = loadAnalysisDb(dbPath);
        const issueId = issue.id;
        const prev = database[issueId] || { notes: [], isBlocked: false, history: [] };
        const username = jiraConfig?.email?.split("@")[0] || "qwen-agent";
        const stamp = new Date().toISOString();
        database[issueId] = {
          ...prev,
          rootCause: action.rootCause,
          actionPlan: action.actionPlan,
          actionStatus: action.actionStatus || "ongoing",
          rootCauseLastSaved: stamp,
          actionPlanLastSaved: stamp,
          rootCauseLastSavedBy: username,
          history: [
            ...(prev.history || []),
            {
              rootCause: action.rootCause,
              actionPlan: action.actionPlan,
              actionStatus: action.actionStatus || "ongoing",
              username,
              date: stamp,
            },
          ],
        };
        saveAnalysisDb(dbPath, database);
        results.push({
          ...action,
          issueId,
          ok: true,
          detail: `Analyse enregistrée pour ${issue.key}`,
        });
        continue;
      }

      results.push({ ...(action as any), ok: false, detail: "Action non supportée" });
    } catch (error: any) {
      results.push({
        ...action,
        ok: false,
        detail:
          error?.response?.data?.errorMessages?.[0] ||
          error?.response?.data?.message ||
          error.message ||
          "Échec de l'action",
      });
    }
  }

  return results;
}

export function buildAnalyzePrompt(
  stats: ReturnType<typeof projectStats>,
  sprints: CompactSprint[],
  factsBlock?: string,
): string {
  const detailTickets = (stats.riskIssues.length > 0
    ? stats.riskIssues
    : []
  )
    .slice(0, 16)
    .map(slimIssueForLlm);

  const pairs = (stats.similarPairs || []).slice(0, 10).map((p) => ({
    kind: p.kind,
    a: p.a,
    b: p.b,
    reasons: p.reasons,
    summaryA: p.summaryA,
  }));

  const facts =
    factsBlock?.trim() ||
    `TICKETS RISQUE: ${JSON.stringify(detailTickets)}\nDOUBLONS: ${JSON.stringify(pairs)}`;

  return `/no_think
Tu es l'agent FlowGuard (Qwen). Rédige TOUTE l'analyse projet en français.
Tu analyses les faits Jira ci-dessous — tu n'es pas un script, tu es l'agent.

Structure OBLIGATOIRE:
# Analyse agent — synthèse projet
## En bref
(COPIE EXACTEMENT ces 3 lignes, sans les reformuler:)
- Total: ${stats.total} | Non assignés: ${stats.unassigned} | Bugs ouverts: ${stats.openBugs} | Sans sprint: ${stats.noSprint}
- Statuts: ${JSON.stringify(stats.byStatus)}
- Types: ${JSON.stringify(stats.byType)}
## Points d'attention
(pour chaque ticket: ligne Jira statut/priorité/Reg/SP + courte explication → ...)
## Doublons
## Risques & recommandations
## Actions proposées
(NE PAS inventer de commentaires Jira. Uniquement: terminer doublon / assigner non-assigné.
Cette section sera réécrite côté serveur — tu peux la laisser courte.)

Règles:
- Langage Jira OK + petite explication.
- N'invente aucun ticket.
- Ne mentionne JAMAIS de coûts TND / prévu / réel.
- Sois concret (clés PT-xx).
- INTERDIT dans le rapport: « Commentaire Jira », « Plan d'action », save_analysis.

STATS: total=${stats.total}, unassigned=${stats.unassigned}, openBugs=${stats.openBugs}, noSprint=${stats.noSprint}
SPRINTS: ${JSON.stringify(sprints.slice(0, 8).map((s) => s.name))}

FAITS JIRA:
${facts.slice(0, 12000)}

Propose aussi des actions JSON (max 8). UNIQUEMENT ces 2 types:
1) resolve_duplicate — terminer le ticket doublon (closeKey), garder keepKey
2) assign_issue — assigner un ticket non assigné à l'utilisateur connecté

Exemples:
[{"type":"resolve_duplicate","keepKey":"PT-10","closeKey":"PT-24","reason":"Même résumé/type/statut/SP/priorité"},{"type":"assign_issue","issueKey":"PT-12","reason":"Non assigné"}]

Interdit: comment, save_analysis, ou tout autre type.

Termine EXACTEMENT par:
ACTIONS_JSON:
[]
`;
}

export function buildChatPrompt(opts: {
  message: string;
  history: Array<{ role: string; content: string }>;
  stats: ReturnType<typeof projectStats>;
  retrieved: CompactIssue[];
  similarPairs?: SimilarPair[];
  currentView?: string;
  intent?: QueryIntent;
  factsBlock?: string;
}): string {
  const historyText = opts.history
    .slice(-4)
    .map((m) => `${m.role === "user" ? "USER" : "ASSISTANT"}: ${m.content.slice(0, 400)}`)
    .join("\n");

  const intent = opts.intent || "general";
  const slimLimit = intent === "detail" ? 20 : intent === "risks" ? 16 : 12;
  const slim = opts.retrieved.slice(0, slimLimit).map(slimIssueForLlm);
  const pairs = (opts.similarPairs || opts.stats.similarPairs || [])
    .slice(0, 10)
    .map((p) => ({
      kind: p.kind,
      a: p.a,
      b: p.b,
      reasons: p.reasons,
      summaryA: p.summaryA,
      summaryB: p.summaryB,
    }));

  const roleByIntent =
    intent === "detail"
      ? `Tu es l'agent FlowGuard. Rédige UNE analyse détaillée de TOUS les tickets fournis.
Structure:
# 1. Résumé projet
# 2. Signaux transverses
# 3. Fiches / lecture ticket par ticket (clés Jira + champs utiles + observation courte)
# 4. Synthèse IA (risques & recommandations)
Langage Jira OK. N'invente aucun ticket ni champ. N'invente PAS de coûts.`
      : intent === "duplicates"
        ? `Tu es l'agent FlowGuard. Réponds sur les DOUBLONS uniquement.
Règle: doublon = même nom + type + statut + story points + priorité.
Dis Oui/Non, liste les paires, explique en langage Jira, donne 2-3 recommandations.`
        : intent === "risks"
          ? `Tu es l'agent FlowGuard. Fais une analyse de RISQUES détaillée + recommandations concrètes.
Couvre: Terminé+Regression YES, À faire Critical/Blocker, Regression ouverte, bugs prioritaires, non assignés, SP manquants, carry-over, tickets anciens.
Langage Jira + courte explication.`
          : `Tu es FlowGuard Copilot (RAG Jira). Réponds concrètement à la question avec les clés Jira.`;

  const facts =
    opts.factsBlock?.trim() ||
    `TICKETS: ${JSON.stringify(slim)}\nPAIRES: ${JSON.stringify(pairs)}`;

  return `/no_think
${roleByIntent}
Vue: ${opts.currentView || "inconnue"}
STATS: total=${opts.stats.total}, unassigned=${opts.stats.unassigned}, openBugs=${opts.stats.openBugs}, noSprint=${opts.stats.noSprint}

FAITS JIRA (source de vérité — base-toi dessus):
${facts.slice(0, 14000)}

HISTORIQUE:
${historyText}

QUESTION: ${opts.message}

Réponds en français. Tu es l'agent: analyse, explique, recommande. Ne dis pas que tu es un script.
Ne mentionne jamais de coûts TND / prévu / réel.

Si pertinent, propose des actions JSON (max 6). UNIQUEMENT:
- {"type":"resolve_duplicate","keepKey":"PT-x","closeKey":"PT-y","reason":"..."}
- {"type":"assign_issue","issueKey":"PT-x","reason":"..."}

Termine par:
ACTIONS_JSON:
[]
`;
}
