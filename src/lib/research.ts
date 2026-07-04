import { supabase, type AgentResponse, type ResearchSession } from "./supabase";

const functionUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/research-agent`;

export async function runResearch(query: string): Promise<{ sessionId: string; data: AgentResponse }> {
  // Create a session record first
  const { data: session, error: sessionError } = await supabase
    .from("research_sessions")
    .insert({ query, status: "pending" })
    .select()
    .single();

  if (sessionError || !session) {
    throw new Error("Failed to create research session.");
  }

  const sessionId = session.id;

  // Call the edge function
  const resp = await fetch(functionUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify({ query, sessionId }),
  });

  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    throw new Error(errBody.error || `Research failed (${resp.status})`);
  }

  const data: AgentResponse = await resp.json();

  return { sessionId, data };
}

export async function fetchSessions(): Promise<ResearchSession[]> {
  const { data, error } = await supabase
    .from("research_sessions")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as ResearchSession[];
}

export async function deleteSession(id: string): Promise<void> {
  const { error } = await supabase.from("research_sessions").delete().eq("id", id);
  if (error) throw error;
}
