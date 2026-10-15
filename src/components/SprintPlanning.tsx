import React, { useState, useMemo } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { JiraIssue, Sprint } from '../types/jira';
import { 
  Users, 
  Clock, 
  MessageSquare, 
  ChevronRight, 
  Search, 
  Filter,
  GripVertical,
  ExternalLink,
  X,
  Plus,
  Trash2,
  Calendar,
  ChevronDown,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface SprintPlanningProps {
  allIssues: JiraIssue[];
  uniqueSprints: Sprint[];
  components: string[];
  issueFeedback: Record<string, { notes: any[], isBlocked: boolean }>;
  setIssueFeedback: React.Dispatch<React.SetStateAction<Record<string, { notes: any[], isBlocked: boolean }>>>;
  onMoveIssue: (issueId: string, targetSprint: number | null, comment?: string) => void;
  onAssignIssue: (issueId: string, assignee: { displayName: string, accountId?: string, name?: string, avatarUrls?: Record<string, string> }) => void;
  jiraUrl: string;
  selectedSprint: Sprint | null;
  setSelectedSprint: (s: Sprint | null) => void;
  selectedComp: string;
  setSelectedComp: (c: string) => void;
  selectedAssignees: string[];
  setSelectedAssignees: (a: string[]) => void;
}

const MultiSelectFilter = ({ 
  label, 
  options, 
  selected, 
  onChange,
  align = 'left'
}: { 
  label: string; 
  options: string[]; 
  selected: string[]; 
  onChange: (vals: string[]) => void;
  align?: 'left' | 'right'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleOption = (opt: string) => {
    if (selected.includes(opt)) {
      onChange(selected.filter(s => s !== opt));
    } else {
      onChange([...selected, opt]);
    }
  };

  return (
    <div className="flex flex-col gap-1 relative" ref={containerRef}>
      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1 dark:text-slate-300">{label}</label>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-sm font-bold text-slate-700 outline-none flex items-center justify-between gap-2 min-w-[140px] hover:border-slate-300 transition-all dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200",
          selected.length > 0 && "border-blue-400 ring-2 ring-blue-50 bg-blue-50/20"
        )}
      >
        <span className="truncate max-w-[120px]">
          {selected.length === 0 ? "All" : 
           selected.length === 1 ? selected[0] : 
           `${selected.length} Selected`}
        </span>
        <ChevronDown size={14} className={cn("transition-transform text-slate-400 dark:text-slate-300", isOpen && "rotate-180")} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className={cn(
              "absolute top-full mt-2 w-56 bg-white rounded-xl shadow-2xl border border-slate-200 z-[1200] overflow-hidden dark:bg-slate-900 dark:border-slate-700",
              align === 'right' ? 'right-0' : 'left-0'
            )}
          >
            <div className="p-2 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 dark:border-slate-800">
               <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-2 dark:text-slate-300">Options</span>
               <button 
                onClick={() => onChange([])}
                className="text-[10px] font-bold text-blue-600 hover:text-blue-700 px-2 py-0.5 rounded-lg hover:bg-white transition-colors"
               >
                 Reset
               </button>
            </div>
            <div className="max-h-[300px] overflow-y-auto custom-scrollbar p-1">
              {options.map((opt) => (
                <button
                  key={opt}
                  onClick={() => toggleOption(opt)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg hover:bg-slate-50 transition-all text-left group"
                >
                  <span className={cn(
                    "text-xs font-medium transition-colors",
                    selected.includes(opt) ? "text-blue-600 font-bold" : "text-slate-600 group-hover:text-slate-900"
                  )}>
                    {opt}
                  </span>
                  {selected.includes(opt) && (
                    <Check size={14} className="text-blue-600" />
                  )}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const FeedbackModal = ({ 
  issue, 
  feedback, 
  onClose, 
  onUpdate 
}: { 
  issue: JiraIssue; 
  feedback?: { notes: any[], isBlocked: boolean };
  onClose: () => void;
  onUpdate: (feedback: { notes: any[], isBlocked: boolean }) => void;
}) => {
  const [newNote, setNewNote] = useState('');

  const addNote = () => {
    if (!newNote.trim()) return;

    let currentUsername = "ahleeemdabbous3";
    try {
      const saved = localStorage.getItem("jira_config");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.email) {
          currentUsername = parsed.email.split("@")[0].toLowerCase();
        }
      }
    } catch (e) {
      // Ignore
    }

    const note = {
      id: Math.random().toString(36).substr(2, 9),
      text: newNote.trim(),
      date: new Date().toLocaleString(),
      username: currentUsername
    };
    onUpdate({
      notes: [...(feedback?.notes || []), note],
      isBlocked: feedback?.isBlocked || false
    });
    setNewNote('');
  };

  const removeNote = (id: string) => {
    onUpdate({
      notes: (feedback?.notes || []).filter(n => n.id !== id),
      isBlocked: feedback?.isBlocked || false
    });
  };

  const toggleBlocked = () => {
    onUpdate({
      notes: feedback?.notes || [],
      isBlocked: !feedback?.isBlocked
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden flex flex-col max-h-[80vh] dark:bg-slate-900 dark:border-slate-700"
      >
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded italic">
                {issue.key}
              </span>
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Feedback</h3>
            </div>
            <p className="text-xs text-slate-500 font-medium line-clamp-1 dark:text-slate-300">{issue.fields.summary}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white rounded-xl transition-colors text-slate-400 hover:text-slate-600 dark:text-slate-300">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto custom-scrollbar flex-1">
          <div className="mb-6">
            <label className="flex items-center gap-2 cursor-pointer group">
              <div 
                className={cn(
                  "w-10 h-5 rounded-full transition-colors relative",
                  feedback?.isBlocked ? "bg-red-500" : "bg-slate-200"
                )}
                onClick={toggleBlocked}
              >
                <div className={cn(
                  "absolute top-1 w-3 h-3 bg-white rounded-full transition-all dark:bg-slate-900",
                  feedback?.isBlocked ? "left-6" : "left-1"
                )} />
              </div>
              <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Blocked</span>
            </label>
          </div>

          <div className="space-y-4 mb-6">
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">Previous Notes</h4>
            {feedback?.notes && feedback.notes.length > 0 ? (
              <div className="space-y-3">
                {feedback.notes.map((note) => (
                  <div key={note.id} className="bg-slate-50 border border-slate-100 rounded-xl p-3 relative group dark:bg-slate-900 dark:border-slate-800">
                    <p className="text-xs text-slate-700 leading-relaxed pr-6 dark:text-slate-200">{note.text}</p>
                    <div className="mt-2 flex items-center justify-between text-[10px] font-bold text-slate-400 dark:text-slate-300">
                      <span>{note.date}{note.username && ` • By ${note.username}`}</span>
                      <button 
                        onClick={() => removeNote(note.id)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-red-500 dark:text-slate-300"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-6 border-2 border-dashed border-slate-100 rounded-2xl dark:border-slate-800">
                <p className="text-xs text-slate-400 font-medium dark:text-slate-300">No feedback notes yet</p>
              </div>
            )}
          </div>
        </div>

        <div className="p-6 border-t border-slate-100 bg-slate-50/50 dark:border-slate-800">
          <div className="flex gap-2">
            <textarea 
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Add a new note..."
              className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-100 transition-all resize-none h-20 dark:bg-slate-900 dark:border-slate-700"
            />
            <button 
              onClick={addNote}
              disabled={!newNote.trim()}
              className="px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl shadow-lg shadow-blue-200 transition-all flex items-center justify-center shrink-0"
            >
              <Plus size={20} />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

const TicketCard = ({ 
  issue, 
  feedback, 
  jiraUrl,
  isBacklog = false,
  isSelected = false,
  onClick,
  onOpenFeedback,
  onContextMenu
}: { 
  issue: JiraIssue; 
  feedback?: { notes: any[], isBlocked: boolean };
  jiraUrl: string;
  isBacklog?: boolean;
  isSelected?: boolean;
  onClick?: () => void;
  onOpenFeedback: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent, issue: JiraIssue) => void;
}) => {
  const priorityColor = (priority: string) => {
    switch (priority) {
      case 'Blocker':
      case 'Critical': return 'text-red-600 bg-red-50 border-red-100';
      case 'Major':
      case 'High': return 'text-orange-600 bg-orange-50 border-orange-100';
      case 'Medium':
      case 'Mid': return 'text-blue-600 bg-blue-50 border-blue-100';
      default: return 'text-slate-600 bg-slate-50 border-slate-100';
    }
  };

  const getStatusColor = (status: string) => {
    const s = status.toLowerCase();
    if (s.includes('done') || s.includes('resolved') || s.includes('closed') || s.includes('terminé'))
      return 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
    if (s.includes('progress') || s.includes('testing') || s.includes('development') || s.includes('cours') || s.includes('revue'))
      return 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
    return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600';
  };

  const estimate = issue.fields.customfield_10508 || issue.fields.customfield_10016 || issue.fields.customfield_10008 || issue.fields.customfield_10106 || '-';

  const formattedJiraUrl = jiraUrl.endsWith('/') ? jiraUrl.slice(0, -1) : jiraUrl;

  return (
    <div 
      onClick={onClick}
      onContextMenu={(e) => onContextMenu(e, issue)}
      className={cn(
        "bg-white border text-left p-3 shadow-sm hover:shadow-md transition-all group relative cursor-pointer dark:bg-slate-900",
        isSelected ? "ring-2 ring-blue-500 border-blue-500 bg-blue-50/10" : "border-slate-200 rounded-lg dark:border-slate-700",
        !isSelected && "rounded-lg",
        feedback?.isBlocked && "border-l-4 border-l-red-500"
      )}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <a 
            href={`${formattedJiraUrl}/browse/${issue.key}`} 
            target="_blank" 
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[10px] font-mono font-bold text-blue-600 hover:underline flex items-center gap-1 group/link"
          >
            {issue.key}
            <ExternalLink size={8} className="opacity-0 group-hover/link:opacity-100 transition-opacity" />
          </a>
          <span className={cn(
            "text-[8px] font-black uppercase px-1.5 py-0.5 rounded border",
            priorityColor(issue.fields.priority?.name || '')
          )}>
            {issue.fields.priority?.name}
          </span>
        </div>
        <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
           <GripVertical size={14} className="text-slate-300 cursor-grab active:cursor-grabbing" />
        </div>
      </div>

      <div className="mb-3">
        <p className="text-xs font-medium text-slate-700 leading-snug line-clamp-2 hover:text-blue-600 transition-colors dark:text-slate-200">
          {issue.fields.summary}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
         <span className={cn(
            "text-[8px] font-bold px-1.5 py-0.5 rounded-full border shrink-0",
            getStatusColor(issue.fields.status?.name || '')
         )}>
            {issue.fields.status?.name}
         </span>
         
         <button 
           onClick={(e) => {
             e.stopPropagation();
             onOpenFeedback(e);
           }}
           className="ml-auto p-1 hover:bg-slate-100 rounded-md transition-colors"
         >
           <MessageSquare size={12} className="text-slate-400 dark:text-slate-300" />
         </button>
      </div>

      <div className="flex items-center justify-between mt-auto pt-2 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300" title="Assignee">
            {issue.fields.assignee?.avatarUrls?.['16x16'] ? (
              <img src={issue.fields.assignee.avatarUrls['16x16']} alt="" className="w-3 h-3 rounded-full" />
            ) : (
              <Users size={12} className="text-slate-500 dark:text-slate-400" />
            )}
            <span className="text-[10px] font-medium truncate max-w-[80px] text-slate-700 dark:text-slate-200">
              {issue.fields.assignee?.displayName || 'Unassigned'}
            </span>
          </div>
          {!isBacklog && (
            <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300" title="Estimation">
              <Clock size={12} className="text-slate-500 dark:text-slate-400" />
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200">{estimate}</span>
            </div>
          )}
        </div>
        
        {!isBacklog && feedback && feedback.notes.length > 0 && (
          <div className="flex items-center gap-1 text-blue-500" title="Feedback">
            <MessageSquare size={12} />
            <span className="text-[10px] font-bold">{feedback.notes.length}</span>
          </div>
        )}

        <div className="text-[9px] font-bold text-slate-600 dark:text-slate-300">
          {issue.fields.issuetype?.name}
        </div>
      </div>
    </div>
  );
};

export const SprintPlanning: React.FC<SprintPlanningProps> = ({
  allIssues,
  uniqueSprints,
  components,
  issueFeedback,
  setIssueFeedback,
  onMoveIssue,
  onAssignIssue,
  jiraUrl,
  selectedSprint,
  setSelectedSprint,
  selectedComp,
  setSelectedComp,
  selectedAssignees,
  setSelectedAssignees
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [feedbackIssueId, setFeedbackIssueId] = useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, issueId: string } | null>(null);

  // Close context menu on any click
  React.useEffect(() => {
    const handleGlobalClick = () => setContextMenu(null);
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, []);

  // Helper to extract sprints from an issue (Consistent with App.tsx) - Moved up to be available for memos
  const getIssueSprints = (issue: JiraIssue): Sprint[] => {
    const fields = issue.fields;
    
    const extractFromValue = (val: any): Sprint[] => {
      if (!val) return [];
      if (Array.isArray(val)) return val.flatMap(extractFromValue);
      if (typeof val === 'object' && val !== null) {
        if (val.id && val.name) return [{ id: Number(val.id), name: val.name }];
        return [];
      }
      if (typeof val === 'string') {
        if (val.includes('id=')) {
          const idMatch = val.match(/id=([0-9]+)/);
          const nameMatch = val.match(/name=([^,\]]+)/);
          if (idMatch && nameMatch) return [{ id: parseInt(idMatch[1], 10), name: nameMatch[1] }];
        }
        return [];
      }
      return [];
    };

    const rawSprints: Sprint[] = [];
    Object.keys(fields).forEach(key => {
      const lowerKey = key.toLowerCase();
      if (lowerKey === 'sprint' || lowerKey.includes('customfield_10020') || lowerKey.includes('customfield_10500')) {
        extractFromValue(fields[key]).forEach(s => rawSprints.push(s));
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

  const uniqueAssignees = useMemo(() => {
    const assignees = new Set<string>();
    allIssues.forEach(issue => {
      const name = issue.fields.assignee?.displayName;
      if (name) assignees.add(name);
    });
    return Array.from(assignees).sort();
  }, [allIssues]);

  const sprintAssignees = useMemo(() => {
    // Only extract assignees from the current sprint scope issues
    const sprintIssuesSubset = allIssues.filter(issue => {
      const issueSprints = getIssueSprints(issue);
      return selectedSprint && issueSprints.some(n => n.id === selectedSprint.id);
    });

    const assigneesMap = new Map<string, { displayName: string, accountId?: string, name?: string, avatarUrls?: Record<string, string> }>();
    sprintIssuesSubset.forEach(issue => {
      const assignee = issue.fields.assignee;
      if (assignee && assignee.displayName) {
        assigneesMap.set(assignee.displayName, assignee);
      }
    });
    return Array.from(assigneesMap.values()).sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [allIssues, selectedSprint]);

  // Sprints are often ordered chronologically in the list we got, so picking the last one as default.

  const sprintIssues = useMemo(() => {
    return allIssues.filter(issue => {
      // Unresolved: Resolution is null OR Resolution name is 'Unresolved'
      const isUnresolved = !issue.fields.resolution || issue.fields.resolution?.name === 'Unresolved';
      if (!isUnresolved) return false;

      // Sprint Match
      const issueSprints = getIssueSprints(issue);
      const sprintMatch = !selectedSprint || issueSprints.some(n => n.id === selectedSprint.id);
      
      if (!sprintMatch) return false;

      // Component Match
      const componentMatch = selectedComp === 'All' || issue.fields.components?.some((c: any) => c.name === selectedComp);
      if (!componentMatch) return false;

      // Assignee Match
      const assigneeName = issue.fields.assignee?.displayName || 'Unassigned';
      const assigneeMatch = selectedAssignees.length === 0 || selectedAssignees.includes(assigneeName);
      
      return assigneeMatch;
    });
  }, [allIssues, selectedSprint, selectedComp, selectedAssignees]);

  const backlogIssues = useMemo(() => {
    return allIssues.filter(issue => {
      // Must be unresolved
      const isUnresolved = !issue.fields.resolution || issue.fields.resolution?.name === 'Unresolved';
      if (!isUnresolved) return false;

      const issueSprints = getIssueSprints(issue);
      // Not in target sprint
      const inTargetSprint = selectedSprint && issueSprints.some(n => n.id === selectedSprint.id);
      
      if (inTargetSprint) return false;

      // Component Match
      const componentMatch = selectedComp === 'All' || issue.fields.components?.some((c: any) => c.name === selectedComp);
      if (!componentMatch) return false;

      // For "backlog", we show unresolved tickets not in the target sprint
      const status = issue.fields.status?.name || '';
      const isBacklogStatus = ['Backlog', 'To Do', 'Open', 'In Progress', 'Testing', 'In Development'].includes(status);
      
      return isBacklogStatus;
    }).sort((a, b) => {
        // Priority first
        const priorities: Record<string, number> = { 'Blocker': 0, 'Critical': 1, 'Major': 2, 'High': 2, 'Medium': 3, 'Mid': 3, 'Minor': 4, 'Low': 5, 'Trivial': 6 };
        const pA = priorities[a.fields.priority?.name || 'Medium'] ?? 3;
        const pB = priorities[b.fields.priority?.name || 'Medium'] ?? 3;
        if (pA !== pB) return pA - pB;

        // Then Issue Type
        const typeA = a.fields.issuetype?.name || '';
        const typeB = b.fields.issuetype?.name || '';
        return typeA.localeCompare(typeB);
    });
  }, [allIssues, selectedSprint, selectedComp]);

  const onDragEnd = (result: DropResult) => {
    const { source, destination, draggableId } = result;

    if (!destination) return;
    if (source.droppableId === destination.droppableId) return;

    if (source.droppableId === 'backlog' && destination.droppableId === 'sprint') {
      // Move to Sprint
      onMoveIssue(draggableId, selectedSprint?.id || null);
    } else if (source.droppableId === 'sprint' && destination.droppableId === 'backlog') {
      // Move to Backlog
      onMoveIssue(draggableId, null);
    }
  };

  const filteredBacklog = backlogIssues.filter(i => 
    i.key.toLowerCase().includes(searchQuery.toLowerCase()) || 
    i.fields.summary.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full gap-6">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm dark:bg-slate-900 dark:border-slate-700">
        <div>
          <h1 className="text-2xl font-black text-slate-800 tracking-tight dark:text-slate-100">Sprint Planning</h1>
          <p className="text-sm text-slate-500 font-medium dark:text-slate-300">Coordinate your next sprint by dragging tickets from the backlog.</p>
        </div>
        
        <div className="flex items-center gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1 dark:text-slate-300">Target Sprint</label>
            <select 
              value={selectedSprint?.id || ""}
              onChange={(e) => {
                const s = uniqueSprints.find(sp => sp.id === Number(e.target.value));
                setSelectedSprint(s || null);
              }}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-100 transition-all dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
            >
              <option value="">Select Sprint...</option>
              {uniqueSprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1 dark:text-slate-300">Component Focus</label>
            <select 
              value={selectedComp}
              onChange={(e) => setSelectedComp(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-100 transition-all dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
            >
              <option value="All">All Components</option>
              {components.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
      </header>

      <DragDropContext onDragEnd={onDragEnd}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1 min-h-0">
          {/* Left Side: Sprint Scope */}
          <div className="flex flex-col bg-slate-100/80 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 min-h-[500px]">
             <div className="flex flex-col mb-4 px-2 gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-blue-500" />
                    <h2 className="text-sm font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">Sprint Scope</h2>
                    <span className="text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 px-2 py-0.5 rounded-full">{sprintIssues.length}</span>
                  </div>
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                    {!selectedSprint ? 'Select a sprint to plan' : selectedSprint.name}
                  </div>
                </div>

                {selectedSprint && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest dark:text-slate-300">Sprint Team</span>
                        {selectedAssignees.length > 0 && (
                          <button 
                            onClick={() => setSelectedAssignees([])}
                            className="text-[9px] font-black text-blue-600 hover:text-blue-700 uppercase tracking-tighter"
                          >
                            Clear Filters
                          </button>
                        )}
                      </div>
                      {selectedTicketId && (
                        <button 
                          onClick={() => setSelectedTicketId(null)}
                          className="text-[9px] font-black text-red-500 hover:text-red-600 uppercase tracking-tighter"
                        >
                          Cancel Assignment
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                       {sprintAssignees.map(assignee => (
                         <button
                           key={assignee.displayName}
                           onClick={() => {
                             if (selectedTicketId) {
                               onAssignIssue(selectedTicketId, assignee);
                               setSelectedTicketId(null);
                             } else {
                               // Toggle filter
                               if (selectedAssignees.includes(assignee.displayName)) {
                                 setSelectedAssignees(selectedAssignees.filter(a => a !== assignee.displayName));
                               } else {
                                 setSelectedAssignees([...selectedAssignees, assignee.displayName]);
                               }
                             }
                           }}
                           className={cn(
                             "flex items-center gap-2 px-2 py-1 rounded-full border transition-all truncate max-w-[150px]",
                             selectedAssignees.includes(assignee.displayName) 
                               ? "bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-500/20" 
                               : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600",
                             selectedTicketId && "ring-2 ring-blue-400 animate-pulse border-blue-400"
                           )}
                           title={selectedTicketId ? `Assign to ${assignee.displayName}` : `Filter by ${assignee.displayName}`}
                         >
                           {assignee.avatarUrls?.['16x16'] ? (
                             <img src={assignee.avatarUrls['16x16']} alt="" className="w-4 h-4 rounded-full" />
                           ) : (
                             <Users size={12} />
                           )}
                           <span className="text-[10px] font-bold truncate">{assignee.displayName}</span>
                         </button>
                       ))}
                       {sprintAssignees.length === 0 && (
                         <span className="text-[10px] italic text-slate-400 dark:text-slate-300">No assignees in this sprint focus</span>
                       )}
                    </div>
                  </div>
                )}
             </div>

             <Droppable droppableId="sprint">
                {(provided, snapshot) => (
                  <div 
                    {...provided.droppableProps}
                    ref={provided.innerRef}
                    className={cn(
                      "flex-1 overflow-y-auto pr-2 custom-scrollbar space-y-3 rounded-xl transition-colors",
                      snapshot.isDraggingOver ? "bg-blue-50/50 ring-2 ring-blue-200 ring-inset" : ""
                    )}
                  >
                    {sprintIssues.map((issue, index) => {
                      return (
                        // @ts-ignore
                        <Draggable key={issue.id} draggableId={issue.id} index={index}>
                          {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            {...provided.dragHandleProps}
                            style={{ ...provided.draggableProps.style }}
                            className={cn(snapshot.isDragging && "z-50")}
                          >
                            <TicketCard 
                              issue={issue} 
                              feedback={issueFeedback[issue.id]}
                              jiraUrl={jiraUrl}
                              isSelected={selectedTicketId === issue.id}
                              onClick={() => setSelectedTicketId(selectedTicketId === issue.id ? null : issue.id)}
                              onOpenFeedback={(e) => {
                                setFeedbackIssueId(issue.id);
                              }}
                              onContextMenu={(e, issue) => {
                                e.preventDefault();
                                setContextMenu({ x: e.clientX, y: e.clientY, issueId: issue.id });
                              }}
                            />
                          </div>
                        )}
                        </Draggable>
                      );
                    })}
                    {provided.placeholder}
                    {sprintIssues.length === 0 && !snapshot.isDraggingOver && (
                      <div className="h-full flex flex-col items-center justify-center text-slate-400 gap-2 opacity-60 dark:text-slate-300">
                        <Filter size={32} strokeWidth={1.5} />
                        <p className="text-xs font-medium text-center">Drag items here to add to sprint</p>
                      </div>
                    )}
                  </div>
                )}
             </Droppable>
          </div>

          {/* Right Side: Backlog */}
          <div className="flex flex-col bg-white rounded-2xl border border-slate-200 p-4 shadow-sm min-h-[500px] dark:bg-slate-900 dark:border-slate-700">
             <div className="flex items-center justify-between mb-4 px-2">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-slate-400" />
                  <h2 className="text-sm font-black text-slate-700 uppercase tracking-wider dark:text-slate-200">Backlog</h2>
                  <span className="text-[10px] font-bold bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200 px-2 py-0.5 rounded-full">{backlogIssues.length}</span>
                </div>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-300" size={12} />
                  <input 
                    type="text" 
                    placeholder="Search backlog..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-[10px] font-bold bg-slate-50 border border-slate-100 rounded-lg outline-none focus:border-blue-400 transition-all w-[180px] dark:bg-slate-900 dark:border-slate-800"
                  />
                </div>
             </div>

             <Droppable droppableId="backlog">
                {(provided, snapshot) => (
                  <div 
                    {...provided.droppableProps}
                    ref={provided.innerRef}
                    className={cn(
                      "flex-1 overflow-y-auto pr-2 custom-scrollbar space-y-3 rounded-xl transition-colors",
                      snapshot.isDraggingOver ? "bg-slate-50 ring-2 ring-slate-100 ring-inset dark:bg-slate-900" : ""
                    )}
                  >
                    {filteredBacklog.map((issue, index) => {
                      return (
                        // @ts-ignore
                        <Draggable key={issue.id} draggableId={issue.id} index={index}>
                          {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            {...provided.dragHandleProps}
                            style={{ ...provided.draggableProps.style }}
                            className={cn(snapshot.isDragging && "z-50")}
                          >
                            <TicketCard 
                              issue={issue} 
                              jiraUrl={jiraUrl}
                              isBacklog
                              isSelected={selectedTicketId === issue.id}
                              onClick={() => setSelectedTicketId(selectedTicketId === issue.id ? null : issue.id)}
                              onOpenFeedback={(e) => {
                                setFeedbackIssueId(issue.id);
                              }}
                              onContextMenu={(e, issue) => {
                                e.preventDefault();
                                setContextMenu({ x: e.clientX, y: e.clientY, issueId: issue.id });
                              }}
                            />
                          </div>
                        )}
                        </Draggable>
                      );
                    })}
                    {provided.placeholder}
                    {filteredBacklog.length === 0 && !snapshot.isDraggingOver && (
                      <div className="h-full flex flex-col items-center justify-center text-slate-400 gap-2 opacity-60 dark:text-slate-300">
                        <Search size={32} strokeWidth={1.5} />
                        <p className="text-xs font-medium text-center">No backlog items found</p>
                      </div>
                    )}
                  </div>
                )}
             </Droppable>
          </div>
        </div>
      </DragDropContext>

      <AnimatePresence>
        {feedbackIssueId && allIssues.find(i => i.id === feedbackIssueId) && (
          <FeedbackModal 
            issue={allIssues.find(i => i.id === feedbackIssueId)!}
            feedback={issueFeedback[feedbackIssueId]}
            onClose={() => setFeedbackIssueId(null)}
            onUpdate={(feedback) => {
              setIssueFeedback(prev => ({
                ...prev,
                [feedbackIssueId]: feedback
              }));
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {contextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            style={{ 
              position: 'fixed', 
              top: Math.min(contextMenu.y, window.innerHeight - 300), 
              left: Math.min(contextMenu.x, window.innerWidth - 200),
              zIndex: 2000 
            }}
            className="bg-white rounded-xl shadow-[0_10px_40px_rgba(0,0,0,0.2)] border border-slate-200 overflow-hidden py-2 min-w-[200px] dark:bg-slate-900 dark:border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2 border-b border-slate-50 mb-1">
              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none dark:text-slate-300">Move to Sprint</p>
            </div>
            
            <div className="max-h-[250px] overflow-y-auto custom-scrollbar">
              <button
                onClick={() => {
                  onMoveIssue(contextMenu.issueId, null);
                  setContextMenu(null);
                }}
                className="w-full text-left px-4 py-2 hover:bg-slate-50 transition-colors flex items-center gap-3 group"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                <span className="text-xs font-bold text-slate-600 group-hover:text-blue-600 dark:text-slate-300">Backlog (Unplanned)</span>
              </button>
              
              <div className="h-px bg-slate-50 my-1 mx-2 dark:bg-slate-900" />
              
              {uniqueSprints.map(sprint => (
                <button
                  key={sprint.id}
                  onClick={() => {
                    onMoveIssue(contextMenu.issueId, sprint.id);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-blue-50 transition-colors flex items-center justify-between group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500 opacity-40" />
                    <span className="text-xs font-medium text-slate-700 group-hover:text-blue-700 dark:text-slate-200">{sprint.name}</span>
                  </div>
                  {getIssueSprints(allIssues.find(i => i.id === contextMenu.issueId)!).some(s => s.id === sprint.id) && (
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Currently in this sprint" />
                  )}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
