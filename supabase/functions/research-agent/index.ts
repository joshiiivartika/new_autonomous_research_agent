import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface SourceResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  content?: string;
  relevanceScore?: number;
}

interface StructuredSummary {
  keyPoints: string[];
  findings: string[];
  references: { title: string; url: string; source: string }[];
  insights: string[];
  overview: string;
}

// Classify the query to autonomously select the best sources
function classifyQuery(query: string): string[] {
  const q = query.toLowerCase();
  const sources: string[] = ["duckduckgo"];

  // Scientific / academic queries
  if (/\b(research|study|studies|paper|papers|algorithm|theory|theorem|physics|chemistry|biology|medicine|neural|quantum|mathematical|arxiv)\b/.test(q)) {
    sources.push("arxiv");
  }

  // Encyclopedic / definitional queries
  if (/\b(what is|who is|history of|definition|explain|overview|meaning of|biography)\b/.test(q)) {
    sources.push("wikipedia");
  }

  // Always include wikipedia as a fallback knowledge source
  if (!sources.includes("wikipedia")) {
    sources.push("wikipedia");
  }

  return sources;
}

// Search DuckDuckGo HTML endpoint (no API key required)
async function searchDuckDuckGo(query: string): Promise<SourceResult[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const resp = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; ResearchAgent/1.0)",
      },
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const results: SourceResult[] = [];

    // Parse result blocks
    const resultRegex = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
    let match;
    while ((match = resultRegex.exec(html)) !== null && results.length < 8) {
      let rawUrl = match[1];
      // DuckDuckGo wraps URLs in a redirect
      const uddgMatch = rawUrl.match(/uddg=([^&]+)/);
      if (uddgMatch) {
        rawUrl = decodeURIComponent(uddgMatch[1]);
      }
      const title = match[2].replace(/<[^>]+>/g, "").trim();
      const snippet = match[3].replace(/<[^>]+>/g, "").trim();
      if (title && rawUrl && rawUrl.startsWith("http")) {
        results.push({ title, url: rawUrl, snippet, source: "DuckDuckGo" });
      }
    }
    return results;
  } catch {
    return [];
  }
}

// Search Wikipedia API
async function searchWikipedia(query: string): Promise<SourceResult[]> {
  try {
    // Search for relevant articles
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=4`;
    const searchResp = await fetch(searchUrl, {
      headers: { "User-Agent": "ResearchAgent/1.0 (research@example.com)" },
    });
    if (!searchResp.ok) return [];
    const searchData = await searchResp.json();
    const searchResults = searchData?.query?.search || [];

    const results: SourceResult[] = await Promise.all(
      searchResults.map(async (item: { title: string; snippet: string; pageid: number }) => {
        const title = item.title;
        const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
        const snippet = item.snippet.replace(/<[^>]+>/g, "").trim();

        // Fetch the full extract
        let content = "";
        try {
          const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=true&explaintext=true&titles=${encodeURIComponent(title)}&format=json`;
          const extractResp = await fetch(extractUrl, {
            headers: { "User-Agent": "ResearchAgent/1.0 (research@example.com)" },
          });
          if (extractResp.ok) {
            const extractData = await extractResp.json();
            const pages = extractData?.query?.pages || {};
            const page = Object.values(pages)[0] as { extract?: string };
            content = page?.extract || "";
          }
        } catch {
          // ignore
        }

        return {
          title,
          url,
          snippet,
          source: "Wikipedia",
          content: content.slice(0, 3000),
        };
      })
    );
    return results;
  } catch {
    return [];
  }
}

// Search arXiv API for scientific papers
async function searchArxiv(query: string): Promise<SourceResult[]> {
  try {
    const url = `http://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&max_results=4`;
    const resp = await fetch(url, {
      headers: { "User-Agent": "ResearchAgent/1.0" },
    });
    if (!resp.ok) return [];
    const xml = await resp.text();
    const results: SourceResult[] = [];

    // Simple XML parsing for arXiv Atom feed
    const entryRegex = /<entry>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<id>([\s\S]*?)<\/id>[\s\S]*?<summary>([\s\S]*?)<\/summary>[\s\S]*?<link[^>]*href="([^"]+)"[^>]*\/>/g;
    let match;
    while ((match = entryRegex.exec(xml)) !== null && results.length < 4) {
      const title = match[1].trim().replace(/\s+/g, " ");
      const arxivId = match[2].trim();
      const summary = match[3].trim().replace(/\s+/g, " ");
      const pdfUrl = match[4] || `https://arxiv.org/abs/${arxivId}`;
      results.push({
        title,
        url: pdfUrl,
        snippet: summary.slice(0, 300),
        source: "arXiv",
        content: summary.slice(0, 3000),
      });
    }
    return results;
  } catch {
    return [];
  }
}

// Deduplicate results by URL and title similarity
function deduplicate(results: SourceResult[]): SourceResult[] {
  const seen = new Set<string>();
  const deduped: SourceResult[] = [];
  for (const r of results) {
    const key = r.url.toLowerCase().replace(/\/$/, "");
    const titleKey = r.title.toLowerCase().trim().slice(0, 60);
    if (seen.has(key) || seen.has(titleKey)) continue;
    seen.add(key);
    seen.add(titleKey);
    deduped.push(r);
  }
  return deduped;
}

// Score relevance of a source to the query
function scoreRelevance(result: SourceResult, query: string): number {
  const queryTerms = query.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
  const text = `${result.title} ${result.snippet} ${result.content || ""}`.toLowerCase();
  let score = 0;
  for (const term of queryTerms) {
    const matches = (text.match(new RegExp(term, "g")) || []).length;
    score += matches;
  }
  // Boost Wikipedia for definitional content
  if (result.source === "Wikipedia") score += 2;
  // Boost arXiv for research content
  if (result.source === "arXiv") score += 1;
  return score;
}

// Extract key sentences from text
function extractKeySentences(text: string, maxSentences: number): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 30 && s.length < 400);

  // Score sentences by length and position (earlier = more important)
  const scored = sentences.map((s, i) => ({
    sentence: s,
    score: (sentences.length - i) * 0.5 + Math.min(s.length / 100, 3),
  }));

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .map((s) => s.sentence);
}

// Generate a structured summary from the collected sources
function generateSummary(query: string, sources: SourceResult[]): StructuredSummary {
  // Combine all content
  const allContent = sources
    .map((s) => `${s.title}. ${s.content || s.snippet}`)
    .join(" ");

  // Extract key points (most important sentences across sources)
  const keyPoints = extractKeySentences(allContent, 6);

  // Findings: source-specific insights
  const findings: string[] = [];
  for (const s of sources.slice(0, 5)) {
    const sentences = extractKeySentences(s.content || s.snippet, 1);
    if (sentences.length > 0) {
      findings.push(`${sentences[0]} [${s.source}]`);
    }
  }

  // References
  const references = sources.map((s) => ({
    title: s.title,
    url: s.url,
    source: s.source,
  }));

  // Actionable insights: derive from content patterns
  const insights: string[] = [];
  const contentLower = allContent.toLowerCase();

  if (/\b(research|study|studies|experiment)\b/.test(contentLower)) {
    insights.push("Review the cited research studies for empirical evidence supporting the findings above.");
  }
  if (/\b(tool|library|framework|api|sdk)\b/.test(contentLower)) {
    insights.push("Evaluate the mentioned tools/frameworks for applicability to your specific use case.");
  }
  if (/\b(risk|challenge|limitation|problem|issue)\b/.test(contentLower)) {
    insights.push("Consider the identified risks and limitations before applying these findings.");
  }
  if (/\b(trend|future|emerging|growth|prediction)\b/.test(contentLower)) {
    insights.push("Monitor the identified trends for future developments in this area.");
  }
  if (insights.length === 0) {
    insights.push("Cross-reference multiple sources to validate the key points before drawing conclusions.");
    insights.push("Investigate the primary references for deeper, more detailed information.");
  }

  // Overview: first few key sentences combined
  const overview = keyPoints.slice(0, 2).join(" ");

  return { keyPoints, findings, references, insights, overview };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { query, sessionId } = await req.json();

    if (!query || typeof query !== "string" || query.trim().length < 3) {
      return new Response(
        JSON.stringify({ error: "A valid query (min 3 characters) is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Initialize Supabase client to update session status
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Update session status to searching
    if (sessionId) {
      await supabase
        .from("research_sessions")
        .update({ status: "searching", updated_at: new Date().toISOString() })
        .eq("id", sessionId);
    }

    // Step 1: Autonomously select sources based on query classification
    const selectedSources = classifyQuery(query);

    // Step 2: Parallel information gathering from multiple sources
    const searchPromises: Promise<SourceResult[]>[] = [];
    for (const src of selectedSources) {
      if (src === "duckduckgo") searchPromises.push(searchDuckDuckGo(query));
      if (src === "wikipedia") searchPromises.push(searchWikipedia(query));
      if (src === "arxiv") searchPromises.push(searchArxiv(query));
    }
    const searchResults = await Promise.all(searchPromises);

    // Step 3: Combine and remove duplicates
    let allResults: SourceResult[] = searchResults.flat();
    allResults = deduplicate(allResults);

    if (allResults.length === 0) {
      if (sessionId) {
        await supabase
          .from("research_sessions")
          .update({ status: "error", error: "No results found for this query.", updated_at: new Date().toISOString() })
          .eq("id", sessionId);
      }
      return new Response(
        JSON.stringify({ error: "No results found. Try a different query." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update status to analyzing
    if (sessionId) {
      await supabase
        .from("research_sessions")
        .update({ status: "analyzing", updated_at: new Date().toISOString() })
        .eq("id", sessionId);
    }

    // Step 4: Score relevance and rank
    allResults = allResults
      .map((r) => ({ ...r, relevanceScore: scoreRelevance(r, query) }))
      .sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0))
      .slice(0, 10);

    // Step 5: Generate structured summary
    const summary = generateSummary(query, allResults);

    // Prepare sources for storage (without full content to save space)
    const sourcesForStorage = allResults.map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.snippet,
      source: r.source,
      relevanceScore: r.relevanceScore,
    }));

    // Update session with results
    if (sessionId) {
      await supabase
        .from("research_sessions")
        .update({
          status: "complete",
          sources: sourcesForStorage,
          summary: summary as unknown as Record<string, unknown>,
          raw_results: allResults as unknown as Record<string, unknown>,
          updated_at: new Date().toISOString(),
        })
        .eq("id", sessionId);
    }

    return new Response(
      JSON.stringify({
        query,
        sourcesUsed: selectedSources,
        sources: sourcesForStorage,
        summary,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
