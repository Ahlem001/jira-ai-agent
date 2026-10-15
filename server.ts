import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import axios from "axios";
import fs from "fs";
import open from "open";
import {
  callOllama,
  compactIssue,
  projectStats,
  retrieveRelevant,
  findSimilarPairs,
  detectQueryIntent,
  buildAnalyzePrompt,
  buildChatPrompt,
  buildDeterministicDetailReport,
  buildDuplicatesOnlyReport,
  buildAgentExecutiveReport,
  buildAgentSuggestedActions,
  ensureAgentEnBref,
  buildRisksDetailReport,
  parseActions,
  executeActions,
  stripThinking,
  normalizeAgentActions,
  ensureAgentActionsSection,
  stripLegacyActionProse,
  CompactIssue,
  CompactSprint,
} from "./src/server/qwenAgent";

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3001;

  app.use(express.json({ limit: "25mb" }));

  // Local file-based Database Setup
  const dbDir = path.join(process.cwd(), "data");
  const dbPath = path.join(dbDir, "analysis_db.json");

  // Ensure DB file and folder exist on startup
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify({}, null, 2), "utf-8");
  }

  // GET Endpoint to fetch all logged Root Causes & Action Plans
  app.get("/api/analysis", (req, res) => {
    try {
      if (fs.existsSync(dbPath)) {
        const fileContent = fs.readFileSync(dbPath, "utf-8");
        res.json(JSON.parse(fileContent));
      } else {
        res.json({});
      }
    } catch (error: any) {
      console.error("Database read error:", error);
      res.status(500).json({ error: "Failed to read local database", details: error.message });
    }
  });

  // POST Endpoint to update/append logs
  app.post("/api/analysis", (req, res) => {
    try {
      const updates = req.body;
      let database: any = {};
      
      if (fs.existsSync(dbPath)) {
        const fileContent = fs.readFileSync(dbPath, "utf-8");
        database = JSON.parse(fileContent);
      }

      // Merge current backend data with incoming updates
      const updatedDatabase = {
        ...database,
        ...updates
      };

      const nextContent = JSON.stringify(updatedDatabase, null, 2);
      const currentContent = fs.existsSync(dbPath)
        ? fs.readFileSync(dbPath, "utf-8")
        : "";

      if (currentContent !== nextContent) {
        fs.writeFileSync(dbPath, nextContent, "utf-8");
      }

      res.json({ success: true, count: Object.keys(updatedDatabase).length });
    } catch (error: any) {
      console.error("Database write error:", error);
      res.status(500).json({ error: "Failed to save to local database", details: error.message });
    }
  });

  // Jira Proxy Endpoint
  app.post("/api/jira/proxy", async (req, res) => {
    const { email, token, method, path: jiraPath, params, data } = req.body;
    
    // Always use the fixed Jira URL
    const baseUrl = "https://qwen-test.atlassian.net";

    if (!token) {
      return res.status(400).json({ error: "Missing Jira Token" });
    }
    
    // Determine auth header
    let authHeader = "";
    if (email) {
      // Standard Basic Auth (username:password or username:PAT)
      authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
    } else {
      // Fallback to Bearer if no username is provided (assume PAT)
      authHeader = `Bearer ${token}`;
    }

    try { 
        const response = await axios({
            method: method || "GET",
            url: `${baseUrl}${jiraPath}`,
            headers: {
              Authorization: authHeader,
              Accept: "application/json",
              "Content-Type": "application/json",
              "User-Agent": "Mozilla/5.0"
            },
            params,
            ...(method !== "GET" && { data }),
            timeout: 30000,
            proxy: false
          });
      res.json(response.data);
    } catch (error: any) {
      console.error("Jira Proxy Error:", {
        message: error.message,
        status: error.response?.status,
        url: `${baseUrl}${jiraPath}`,
        data: error.response?.data
      });

      const status = error.response?.status || 500;
      const errorData = error.response?.data;
      
      // If the error is an HTML page (common on Data Center 401s), send a clean JSON error
      if (typeof errorData === 'string' && (errorData.includes('<!doctype html>') || errorData.includes('<html>'))) {
        return res.status(status).json({ 
          error: "Jira Connection Error", 
          details: `The Jira server returned an error (Status ${status}). This often happens with Data Center when auth fails or a firewall blocks the request.` 
        });
      }
      
      res.status(status).json(errorData || { error: error.message || "Failed to connect to Jira" });
    }
  });

  // ===============================
// QWEN AI ANALYSIS AGENT
// ===============================

  console.log("QWEN ROUTE LOADED");

  const toCompactIssues = (issues: any[] = []): CompactIssue[] =>
    issues.map(compactIssue).filter(Boolean) as CompactIssue[];

  const toCompactSprints = (sprints: any[] = []): CompactSprint[] =>
    sprints.map((s: any) => ({
      name: s.name,
      state: s.state,
      startDate: s.startDate,
      endDate: s.endDate,
    }));

  app.post("/api/qwen/analyze", async (req, res) => {
    console.log("QWEN ANALYSE DEMANDEE");
    try {
      const issues = toCompactIssues(req.body.issues || []);
      const sprints = toCompactSprints(req.body.sprints || []);
      const stats = projectStats(issues, sprints);
      const pairs = stats.similarPairs || [];
      const fallbackReport = buildAgentExecutiveReport(issues, pairs, stats);
      const suggested = buildAgentSuggestedActions(issues, pairs);
      const factsBlock = stripLegacyActionProse(fallbackReport);
      const prompt = buildAnalyzePrompt(stats, sprints, factsBlock);

      console.log(
        "Analyse agent (Qwen), tickets:",
        issues.length,
        "similaires:",
        pairs.length,
      );

      let cleanResult = "";
      let actions: any[] = [];
      try {
        const ollamaResponse = stripThinking(await callOllama(prompt, 1200));
        const parsed = parseActions(ollamaResponse);
        cleanResult = ensureAgentEnBref((parsed.answer || "").trim(), stats);
        actions =
          parsed.actions?.length > 0
            ? parsed.actions.slice(0, 12)
            : suggested.actions;

        if ((parsed.answer || "").trim().length < 120) {
          cleanResult = ensureAgentEnBref(
            `${fallbackReport}\n\n## Note agent\nRéponse modèle trop courte — faits ci-dessus. Relance l'analyse.`,
            stats,
          );
          if (!parsed.actions?.length) actions = suggested.actions;
        }
      } catch (ollamaErr: any) {
        console.warn("Ollama lent/timeout — fallback faits:", ollamaErr?.message);
        cleanResult = ensureAgentEnBref(
          `${fallbackReport}\n\n## Note agent\nOllama n'a pas répondu à temps — synthèse de secours. Relance pour l'analyse IA complète.`,
          stats,
        );
        actions = suggested.actions;
      }

      actions = normalizeAgentActions(
        [...actions, ...suggested.actions],
        issues,
      );

      cleanResult = ensureAgentActionsSection(cleanResult, actions);

      res.json({
        analysis: cleanResult,
        stats,
        actions,
        ragTickets: (stats.riskIssues || []).slice(0, 12),
        similarPairs: pairs,
      });
    } catch (error: any) {
      console.error("Erreur analyse Qwen:", error);
      res.status(500).json({
        error: "Erreur lors de l'analyse",
        details: error.message,
      });
    }
  });

  app.post("/api/qwen/chat", async (req, res) => {
    try {
      const {
        message,
        history = [],
        issues = [],
        sprints = [],
        jiraConfig,
        currentView,
        autoApply = true,
      } = req.body;

      if (!message || typeof message !== "string") {
        return res.status(400).json({ error: "Message requis" });
      }

      const compactIssues = toCompactIssues(issues);
      const compactSprints = toCompactSprints(sprints);
      const stats = projectStats(compactIssues, compactSprints);
      const similarPairs = findSimilarPairs(compactIssues, 20);
      const intent = detectQueryIntent(message);

      const retrieved = retrieveRelevant(
        compactIssues,
        message,
        intent === "detail" ? 40 : intent === "risks" ? 20 : 12,
      );
      const similarKeys = new Set(
        similarPairs.flatMap((p) => [p.a.toUpperCase(), p.b.toUpperCase()]),
      );
      const byKey = new Map(compactIssues.map((i) => [i.key.toUpperCase(), i]));
      let contextTickets = [...retrieved];
      for (const key of similarKeys) {
        const issue = byKey.get(key);
        if (issue && !contextTickets.some((e) => e.key.toUpperCase() === key)) {
          contextTickets.push(issue);
        }
      }

      let factsBlock = "";
      if (intent === "detail") {
        contextTickets = compactIssues.slice(0, 40);
        factsBlock = buildDeterministicDetailReport(
          contextTickets,
          similarPairs,
          stats,
          { includeDuplicatesSection: false },
        );
      } else if (intent === "duplicates") {
        const dupKeys = new Set(
          similarPairs.flatMap((p) => [p.a.toUpperCase(), p.b.toUpperCase()]),
        );
        contextTickets = compactIssues.filter((i) =>
          dupKeys.has(i.key.toUpperCase()),
        );
        if (contextTickets.length === 0) contextTickets = retrieved.slice(0, 12);
        factsBlock = buildDuplicatesOnlyReport(similarPairs, compactIssues);
      } else if (intent === "risks") {
        contextTickets = compactIssues.filter((i) => {
          const open = !/done|resolved|closed|terminé/i.test(i.status);
          return (
            i.regression === "YES" ||
            (open && /critical|blocker|highest|high/i.test(i.priority)) ||
            (open && i.assignee === "Non assigné") ||
            (open && i.storyPoints == null) ||
            (i.allSprints || []).length > 1
          );
        });
        if (contextTickets.length === 0) contextTickets = retrieved.slice(0, 16);
        factsBlock = buildRisksDetailReport(compactIssues);
      } else {
        contextTickets = contextTickets.slice(0, 12);
      }

      const prompt = buildChatPrompt({
        message,
        history,
        stats,
        retrieved: contextTickets,
        similarPairs,
        currentView,
        intent,
        factsBlock,
      });

      let answer = "";
      let actions: any[] = [];
      let executed: any[] = [];

      try {
        const raw = await callOllama(
          prompt,
          intent === "detail" ? 1200 : intent === "risks" ? 1000 : 900,
        );
        const parsed = parseActions(raw);
        actions = normalizeAgentActions(parsed.actions, compactIssues);
        answer = (parsed.answer || "").trim();

        // Si le modèle renvoie trop peu, garde les faits + un rappel agent
        if (answer.length < 80 && factsBlock) {
          answer = `${factsBlock}\n\n## Analyse agent\n_(réponse modèle trop courte — faits Jira ci-dessus)_`;
        }

        // Jamais d'auto-apply pour doublon / assign (confirmation UI uniquement)
        if (autoApply && actions.length > 0) {
          executed = [];
        }
      } catch (ollamaErr: any) {
        console.warn(
          "Chat Ollama timeout — fallback faits + note agent:",
          ollamaErr?.message,
        );
        answer =
          (factsBlock ||
            `Je n'ai pas pu joindre Ollama à temps.\nAstuce: ollama pull qwen2.5:3b puis QWEN_MODEL=qwen2.5:3b`) +
          (factsBlock
            ? `\n\n## Note agent\nOllama n'a pas répondu à temps — les faits Jira ci-dessus restent valides. Relance la question pour l'analyse IA.`
            : "");
      }

      res.json({
        answer,
        actions,
        executed,
        ragTickets: contextTickets,
        similarPairs: intent === "detail" ? [] : similarPairs,
        intent,
      });
    } catch (error: any) {
      console.error("Erreur chat Qwen:", error);
      res.status(500).json({
        error: "Le copilote Qwen n'a pas pu répondre",
        details: error.message,
      });
    }
  });

  app.post("/api/qwen/actions", async (req, res) => {
    try {
      const { actions = [], issues = [], jiraConfig } = req.body;
      const compactIssues = toCompactIssues(issues);
      const executed = await executeActions({
        actions,
        issues: compactIssues,
        jiraConfig,
        dbPath,
      });
      res.json({ executed });
    } catch (error: any) {
      console.error("Erreur actions Qwen:", error);
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/chat", async (req, res) => {
    try {
      const rawMessages = Array.isArray(req.body?.messages)
        ? req.body.messages
        : [];
      const messages = rawMessages
        .filter(
          (message: any) =>
            (message?.role === "user" || message?.role === "assistant") &&
            typeof message?.content === "string",
        )
        .slice(-10)
        .map((message: any) => ({
          role: message.role,
          content: message.content.slice(0, 2000),
        }));

      if (
        messages.length === 0 ||
        messages[messages.length - 1]?.role !== "user"
      ) {
        return res.status(400).json({ error: "Une question est requise." });
      }

      const issues = Array.isArray(req.body?.issues)
        ? req.body.issues.slice(0, 250)
        : [];
      const projectKey = String(req.body?.projectKey || "PT").slice(0, 20);

      const conversation = messages
        .map(
          (message: any) =>
            `${message.role === "user" ? "Utilisateur" : "Assistant"}: ${message.content}`,
        )
        .join("\n\n");

      const prompt = `/no_think

Tu es l'assistant Jira du projet ${projectKey}.
Réponds en français, clairement et brièvement.
Utilise les données Jira fournies quand la question concerne les tickets.
N'invente jamais de ticket, statut, responsable ou sprint.
Si l'information n'est pas dans les données, dis-le explicitement.

Données Jira du projet ${projectKey}:
${JSON.stringify(issues)}

Conversation:
${conversation}

Réponse:`;

      const raw = await callOllama(prompt, 700);
      const answer = stripThinking(raw);

      if (!answer) {
        return res
          .status(502)
          .json({ error: "Le service IA n'a retourné aucune réponse." });
      }

      res.json({ answer });
    } catch (error: any) {
      console.error("Chat assistant error:", error);
      const isAbort = error?.name === "AbortError";
      res.status(isAbort ? 504 : 503).json({
        error: isAbort
          ? "Le service IA a dépassé le délai de réponse."
          : "Aucun service IA n'est disponible. Démarrez Ollama avec le modèle qwen3:8b.",
      });
    }
  });

  app.get("/api/health", async (_req, res) => {
    let ollama = "down";
    try {
      const ping = await fetch("http://localhost:11434/api/tags");
      ollama = ping.ok ? "up" : `http_${ping.status}`;
    } catch {
      ollama = "down";
    }
    res.json({ ok: true, ollama, model: process.env.QWEN_MODEL || "qwen3:8b" });
  });

  app.use("/api", (req, res) => {
    if (res.headersSent) return;
    res.status(404).json({
      error: `Route API introuvable: ${req.method} ${req.originalUrl}`,
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        watch: {
          ignored: ["**/data/**"],
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Server running on ${url}`);
  console.log("API ready: POST /api/chat , POST /api/qwen/chat");
  open(url);
});
}

startServer();
