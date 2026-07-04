import { useEffect, useState, useCallback } from "react";
import {
  Search, Sparkles, FileText, FileDown, Trash2, Clock,
  ExternalLink, BookOpen, Lightbulb, Target, ListChecks,
  History, Loader2, AlertCircle, CheckCircle2, Globe,
  Database, Zap,
} from "lucide-react";
import {
  supabase,
  type ResearchSession,
  type AgentResponse,
} from "./lib/supabase";
import { runResearch, fetchSessions, deleteSession } from "./lib/research";
import { exportMarkdown, exportPDF } from "./lib/export";

type View = "research" | "history";

const statusConfig = {
  pending: { label: "Queued", color: "text-slate-500", bg: "bg-slate-100", icon: Clock },
  searching: { label: "Searching sources", color: "text-blue-600", bg: "bg-blue-50", icon: Search },
  analyzing: { label: "Analyzing & summarizing", color: "text-amber-600", bg: "bg-amber-50", icon: Sparkles },
  complete: { label: "Complete", color: "text-teal-600", bg: "bg-teal-50", icon: CheckCircle2 },
  error: { label: "Failed", color: "text-red-600", bg: "bg-red-50", icon: AlertCircle },
};

export default function App() {
  const [view, setView] = useState<View>("research");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AgentResponse | null>(null);
  const [currentSession, setCurrentSession] = useState<ResearchSession | null>(null);
  const [sessions, setSessions] = useState<ResearchSession[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const s = await fetchSessions();
      setSessions(s);
    } catch {
      // ignore
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Poll for session status updates while loading
  useEffect(() => {
    if (!loading || !currentSession) return;
    const interval = setInterval(async () => {
      const { data } = await supabase
        .from("research_sessions")
        .select("*")
        .eq("id", currentSession.id)
        .single();
      if (data) {
        setCurrentSession(data as ResearchSession);
        if ((data as ResearchSession).status === "complete" || (data as ResearchSession).status === "error") {
          clearInterval(interval);
        }
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [loading, currentSession]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setCurrentSession(null);

    try {
      const { sessionId, data } = await runResearch(query.trim());
      setResult(data);
      const { data: session } = await supabase
        .from("research_sessions")
        .select("*")
        .eq("id", sessionId)
        .single();
      if (session) setCurrentSession(session as ResearchSession);
      loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSession = (session: ResearchSession) => {
    setCurrentSession(session);
    setResult({
      query: session.query,
      sourcesUsed: [],
      sources: session.sources,
      summary: session.summary,
    });
    setView("research");
    setError(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      // ignore
    }
  };

  const activeSession = currentSession;
  const status = activeSession?.status || (loading ? "searching" : result ? "complete" : "pending");
  const statusInfo = statusConfig[status as keyof typeof statusConfig] || statusConfig.pending;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/80 backdrop-blur-lg">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-lg shadow-teal-500/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">Research Agent</h1>
              <p className="text-xs text-slate-500">Autonomous information gathering & analysis</p>
            </div>
          </div>
          <nav className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => setView("research")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                view === "research" ? "bg-white text-teal-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Search className="h-4 w-4" />
              Research
            </button>
            <button
              onClick={() => setView("history")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                view === "history" ? "bg-white text-teal-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <History className="h-4 w-4" />
              History
              {sessions.length > 0 && (
                <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-700">
                  {sessions.length}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {view === "research" ? (
          <ResearchView
            query={query}
            setQuery={setQuery}
            loading={loading}
            error={error}
            result={result}
            status={status}
            statusInfo={statusInfo}
            activeSession={activeSession}
            onSubmit={handleSubmit}
          />
        ) : (
          <HistoryView
            sessions={sessions}
            loading={loadingHistory}
            onLoad={handleLoadSession}
            onDelete={handleDelete}
          />
        )}
      </main>
    </div>
  );
}

// ─── Research View ──────────────────────────────────────────────

interface ResearchViewProps {
  query: string;
  setQuery: (q: string) => void;
  loading: boolean;
  error: string | null;
  result: AgentResponse | null;
  status: string;
  statusInfo: typeof statusConfig[keyof typeof statusConfig];
  activeSession: ResearchSession | null;
  onSubmit: (e: React.FormEvent) => void;
}

function ResearchView({
  query, setQuery, loading, error, result, status, statusInfo, activeSession, onSubmit,
}: ResearchViewProps) {
  return (
    <div className="space-y-6">
      {/* Hero / Query Input */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-gradient-to-br from-teal-600 via-cyan-600 to-teal-700 px-8 py-10 text-white">
          <div className="mb-4 flex items-center gap-2">
            <Zap className="h-5 w-5" />
            <span className="text-sm font-medium text-teal-100">Autonomous Research Agent</span>
          </div>
          <h2 className="mb-2 text-2xl font-bold tracking-tight">
            Ask anything. Get a structured, sourced summary.
          </h2>
          <p className="mb-6 text-sm text-teal-100">
            The agent autonomously selects the best sources, searches them in parallel,
            removes duplicates, and synthesizes key points, findings, and actionable insights.
          </p>
          <form onSubmit={onSubmit} className="flex gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. What are the latest advances in quantum computing?"
                disabled={loading}
                className="w-full rounded-xl border-0 bg-white py-3.5 pl-12 pr-4 text-sm text-slate-900 shadow-lg placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-300 disabled:opacity-60"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-teal-700 shadow-lg transition-all hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {loading ? "Researching..." : "Research"}
            </button>
          </form>
        </div>

        {/* Source badges */}
        <div className="flex items-center gap-4 px-8 py-4">
          <span className="text-xs font-medium text-slate-500">Autonomous sources:</span>
          <SourceBadge icon={Globe} label="DuckDuckGo" />
          <SourceBadge icon={BookOpen} label="Wikipedia" />
          <SourceBadge icon={Database} label="arXiv" />
        </div>
      </div>

      {/* Status Bar */}
      {(loading || activeSession) && (
        <StatusBar status={status} statusInfo={statusInfo} />
      )}

      {/* Error */}
      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4">
          <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-500" />
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {/* Results */}
      {result && activeSession && (
        <ResultsDisplay result={result} session={activeSession} />
      )}
    </div>
  );
}

function SourceBadge({ icon: Icon, label }: { icon: typeof Globe; label: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
      <Icon className="h-3.5 w-3.5" />
      {label}
    </div>
  );
}

function StatusBar({ status, statusInfo }: { status: string; statusInfo: typeof statusConfig[keyof typeof statusConfig] }) {
  const steps = [
    { key: "searching", label: "Gathering" },
    { key: "analyzing", label: "Analyzing" },
    { key: "complete", label: "Done" },
  ];
  const currentIdx = steps.findIndex((s) => s.key === status);
  const isError = status === "error";

  return (
    <div className={`flex items-center gap-4 rounded-xl border px-5 py-4 ${statusInfo.bg} ${statusInfo.color}`}>
      <div className="flex items-center gap-2">
        {status === "complete" ? (
          <CheckCircle2 className="h-5 w-5" />
        ) : isError ? (
          <AlertCircle className="h-5 w-5" />
        ) : (
          <Loader2 className="h-5 w-5 animate-spin" />
        )}
        <span className="text-sm font-semibold">{statusInfo.label}</span>
      </div>
      {!isError && status !== "complete" && status !== "pending" && (
        <div className="flex items-center gap-2">
          {steps.map((step, i) => (
            <div key={step.key} className="flex items-center gap-2">
              <div
                className={`h-2 w-2 rounded-full transition-colors ${
                  i <= currentIdx ? "bg-current" : "bg-slate-300"
                }`}
              />
              <span className={`text-xs ${i <= currentIdx ? "font-medium" : "text-slate-400"}`}>
                {step.label}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Results Display ─────────────────────────────────────────────

function ResultsDisplay({ result, session }: { result: AgentResponse; session: ResearchSession }) {
  const s = result.summary;
  const sourcesUsed = result.sourcesUsed.length > 0
    ? result.sourcesUsed
    : [...new Set(session.sources.map((src) => src.source))];

  return (
    <div className="space-y-5">
      {/* Export bar */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <CheckCircle2 className="h-4 w-4 text-teal-600" />
          <span>Research complete — {session.sources.length} sources analyzed</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => exportMarkdown(session)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5" />
            Markdown
          </button>
          <button
            onClick={() => exportPDF(session)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* Sources used */}
      {sourcesUsed.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Sources consulted:</span>
          {sourcesUsed.map((src) => (
            <span key={src} className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700">
              {src}
            </span>
          ))}
        </div>
      )}

      {/* Overview */}
      <Card icon={BookOpen} title="Overview" color="teal">
        <p className="text-sm leading-relaxed text-slate-700">{s.overview}</p>
      </Card>

      {/* Key Points */}
      <Card icon={ListChecks} title="Key Points" color="cyan">
        <ol className="space-y-2">
          {s.keyPoints.map((point, i) => (
            <li key={i} className="flex gap-3 text-sm text-slate-700">
              <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-cyan-100 text-xs font-semibold text-cyan-700">
                {i + 1}
              </span>
              <span className="leading-relaxed">{point}</span>
            </li>
          ))}
        </ol>
      </Card>

      {/* Findings */}
      <Card icon={Target} title="Important Findings" color="blue">
        <ol className="space-y-2">
          {s.findings.map((finding, i) => (
            <li key={i} className="flex gap-3 text-sm text-slate-700">
              <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                {i + 1}
              </span>
              <span className="leading-relaxed">{finding}</span>
            </li>
          ))}
        </ol>
      </Card>

      {/* Actionable Insights */}
      <Card icon={Lightbulb} title="Actionable Insights" color="amber">
        <div className="space-y-2">
          {s.insights.map((insight, i) => (
            <div key={i} className="flex gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-slate-700">
              <Lightbulb className="h-4 w-4 flex-shrink-0 text-amber-500" />
              <span className="leading-relaxed">{insight}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* References */}
      <Card icon={ExternalLink} title="References & Sources" color="slate">
        <div className="space-y-2">
          {s.references.map((ref, i) => (
            <a
              key={i}
              href={ref.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-start gap-3 rounded-lg border border-slate-100 px-4 py-3 transition-colors hover:border-teal-200 hover:bg-teal-50/50"
            >
              <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-semibold text-slate-600">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800 group-hover:text-teal-700">
                  {ref.title}
                </p>
                <p className="truncate text-xs text-slate-500">{ref.url}</p>
              </div>
              <span className="flex-shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                {ref.source}
              </span>
              <ExternalLink className="h-4 w-4 flex-shrink-0 text-slate-400 group-hover:text-teal-600" />
            </a>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Card({
  icon: Icon, title, color, children,
}: {
  icon: typeof BookOpen;
  title: string;
  color: "teal" | "cyan" | "blue" | "amber" | "slate";
  children: React.ReactNode;
}) {
  const colorMap = {
    teal: "border-teal-200 bg-teal-50/50",
    cyan: "border-cyan-200 bg-cyan-50/50",
    blue: "border-blue-200 bg-blue-50/50",
    amber: "border-amber-200 bg-amber-50/50",
    slate: "border-slate-200 bg-white",
  };
  const iconColor = {
    teal: "text-teal-600 bg-teal-100",
    cyan: "text-cyan-600 bg-cyan-100",
    blue: "text-blue-600 bg-blue-100",
    amber: "text-amber-600 bg-amber-100",
    slate: "text-slate-600 bg-slate-100",
  };

  return (
    <div className={`rounded-xl border ${colorMap[color]} p-5 shadow-sm`}>
      <div className="mb-4 flex items-center gap-2.5">
        <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${iconColor[color]}`}>
          <Icon className="h-4 w-4" />
        </div>
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">{title}</h3>
      </div>
      {children}
    </div>
  );
}

// ─── History View ────────────────────────────────────────────────

function HistoryView({
  sessions, loading, onLoad, onDelete,
}: {
  sessions: ResearchSession[];
  loading: boolean;
  onLoad: (s: ResearchSession) => void;
  onDelete: (id: string) => void;
}) {
  if (loading && sessions.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100">
          <History className="h-8 w-8 text-slate-400" />
        </div>
        <h3 className="mb-1 text-lg font-semibold text-slate-700">No research history yet</h3>
        <p className="text-sm text-slate-500">Your previous searches will be stored here for quick access.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <History className="h-5 w-5 text-slate-600" />
        <h2 className="text-lg font-bold text-slate-900">Research History</h2>
        <span className="text-sm text-slate-500">({sessions.length})</span>
      </div>
      <div className="space-y-3">
        {sessions.map((session) => {
          const info = statusConfig[session.status as keyof typeof statusConfig] || statusConfig.pending;
          const Icon = info.icon;
          return (
            <div
              key={session.id}
              className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition-all hover:border-teal-200 hover:shadow-md"
            >
              <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg ${info.bg}`}>
                <Icon className={`h-5 w-5 ${info.color}`} />
              </div>
              <button onClick={() => onLoad(session)} className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-medium text-slate-800 group-hover:text-teal-700">
                  {session.query}
                </p>
                <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                  <span className={info.color}>{info.label}</span>
                  <span>{session.sources.length} sources</span>
                  <span>{new Date(session.created_at).toLocaleDateString()}</span>
                </div>
              </button>
              <button
                onClick={() => onDelete(session.id)}
                className="flex-shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
