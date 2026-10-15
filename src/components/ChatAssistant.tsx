import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  LoaderCircle,
  MessageCircle,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import { JiraIssue } from "../types/jira";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface ChatAssistantProps {
  allIssues: JiraIssue[];
}

const initialMessages: ChatMessage[] = [
  {
    role: "assistant",
    content:
      "Bonjour ! Je peux répondre à vos questions sur les tickets et les sprints du projet PT.",
  },
];

export default function ChatAssistant({ allIssues }: ChatAssistantProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const sendMessage = async () => {
    const question = input.trim();
    if (!question || isLoading) return;

    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: "user", content: question },
    ];
    setMessages(nextMessages);
    setInput("");
    setError("");
    setIsLoading(true);

    try {
      const projectContext = allIssues.slice(0, 250).map((issue) => ({
        key: issue.key,
        summary: issue.fields?.summary || "",
        type: issue.fields?.issuetype?.name || "Unknown",
        status: issue.fields?.status?.name || "Unknown",
        priority: issue.fields?.priority?.name || "None",
        assignee: issue.fields?.assignee?.displayName || "Unassigned",
        sprint:
          issue.fields?.sprint ||
          issue.fields?.customfield_10020 ||
          issue.fields?.customfield_10500 ||
          null,
      }));

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.slice(-10),
          projectKey: "PT",
          issues: projectContext,
        }),
      });

      const rawResponse = await response.text();
      let data: any = {};
      if (rawResponse.trim()) {
        try {
          data = JSON.parse(rawResponse);
        } catch {
          throw new Error("Réponse IA invalide.");
        }
      }

      if (!response.ok) {
        throw new Error(data?.error || "Erreur assistant IA");
      }

      if (!rawResponse.trim()) {
        throw new Error(
          "Le serveur IA a retourné une réponse vide. Redémarrez npm run dev.",
        );
      }

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: data.answer || "Aucune réponse reçue.",
        },
      ]);
    } catch (chatError: any) {
      setError(
        chatError?.message ||
          "Impossible de contacter l’assistant. Vérifiez le service IA.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="h-full min-h-0 rounded-3xl border border-slate-200 dark:border-slate-700/80 overflow-hidden flex flex-col bg-white dark:bg-slate-950 shadow-sm dark:shadow-none">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950 text-white shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center">
            <Bot size={20} className="text-indigo-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-black tracking-tight text-white">PT AI Assistant</h3>
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Ready
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Contexte Jira PT · {allIssues.length} tickets chargés
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 bg-slate-50 dark:bg-slate-950">
        {messages.map((message, index) => {
          const isUser = message.role === "user";
          return (
            <div
              key={`${message.role}-${index}`}
              className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
            >
              {!isUser && (
                <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Sparkles size={15} />
                </div>
              )}
              <div
                className={`max-w-[82%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap shadow-sm ${
                  isUser
                    ? "bg-indigo-600 text-white rounded-br-md"
                    : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-100 rounded-bl-md"
                }`}
              >
                {message.content}
              </div>
              {isUser && (
                <div className="w-8 h-8 rounded-xl bg-slate-700 text-white flex items-center justify-center shrink-0">
                  <User size={15} />
                </div>
              )}
            </div>
          );
        })}

        {isLoading && (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Bot size={15} />
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl rounded-bl-md px-4 py-3 text-sm text-slate-600 dark:text-slate-300 flex items-center gap-2 shadow-sm">
              <LoaderCircle size={15} className="animate-spin text-indigo-500" />
              Analyse en cours…
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        {error && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-100 dark:border-rose-900/50 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        <div className="flex items-end gap-3">
          <div className="flex-1 relative">
            <MessageCircle
              size={16}
              className="absolute left-4 top-3.5 text-slate-400 dark:text-slate-400"
            />
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              rows={1}
              maxLength={2000}
              placeholder="Posez une question sur le projet PT…"
              className="w-full min-h-11 max-h-32 resize-y pl-11 pr-4 py-3 text-sm text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 placeholder:text-slate-500 dark:placeholder:text-slate-400 caret-indigo-500"
            />
          </div>
          <button
            onClick={sendMessage}
            disabled={!input.trim() || isLoading}
            className="h-11 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm inline-flex items-center gap-2 shadow-lg shadow-indigo-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
