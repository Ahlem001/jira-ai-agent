import { useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { JiraIssue } from "../types/jira";
import ChatAssistant from "./ChatAssistant";

export default function ChatBubble({ allIssues }: { allIssues: JiraIssue[] }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {open && (
        <div className="fixed bottom-24 right-6 z-[9998] flex h-[min(620px,calc(100vh-8rem))] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:bg-slate-900 dark:border-slate-700">
          <div className="absolute right-3 top-3 z-10">
            <button
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
              title="Fermer"
            >
              <X size={16} />
            </button>
          </div>
          <ChatAssistant allIssues={allIssues} />
        </div>
      )}

      <button
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-6 right-6 z-[9999] flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-lg shadow-blue-500/40 transition hover:scale-105"
        title="AI Assistant"
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>
    </>
  );
}
