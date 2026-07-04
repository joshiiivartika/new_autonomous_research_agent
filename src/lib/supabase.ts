import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface ResearchSource {
  title: string;
  url: string;
  snippet: string;
  source: string;
  relevanceScore?: number;
}

export interface StructuredSummary {
  keyPoints: string[];
  findings: string[];
  references: { title: string; url: string; source: string }[];
  insights: string[];
  overview: string;
}

export interface ResearchSession {
  id: string;
  query: string;
  status: "pending" | "searching" | "analyzing" | "complete" | "error";
  sources: ResearchSource[];
  summary: StructuredSummary;
  raw_results: unknown[];
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface AgentResponse {
  query: string;
  sourcesUsed: string[];
  sources: ResearchSource[];
  summary: StructuredSummary;
  error?: string;
}
