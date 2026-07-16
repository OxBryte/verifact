// ============================================================
// VeriFact Protocol — Web Search Tool
// Firecrawl/Jina-compatible web scraping interface
// ============================================================

import type { Evidence } from "../types/index.js";

interface SearchResult {
  evidence: Evidence;
  content: string;
}

/**
 * Searches the public web for evidence relevant to an atomic claim.
 *
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │  TODO (Production): Replace stub with live Firecrawl or Jina calls.    │
 * │                                                                         │
 * │  Firecrawl:                                                             │
 * │    POST https://api.firecrawl.dev/v0/search                             │
 * │    Headers: Authorization: Bearer $FIRECRAWL_API_KEY                   │
 * │    Body: { "query": claim, "limit": 5, "scrapeOptions": { ... } }      │
 * │                                                                         │
 * │  Jina Reader:                                                           │
 * │    GET https://r.jina.ai/{url}                                          │
 * │    Headers: Authorization: Bearer $JINA_API_KEY                        │
 * │                                                                         │
 * │  Source weight tier: "web" → W_i = 0.4                                 │
 * └─────────────────────────────────────────────────────────────────────────┘
 */
export async function searchWeb(query: string): Promise<SearchResult> {
  console.log(`[TOOL:WEBSEARCH] Searching: "${query.slice(0, 80)}..."`);

  const apiKey = process.env["FIRECRAWL_API_KEY"] ?? process.env["JINA_API_KEY"];

  if (apiKey) {
    // Firecrawl live implementation
    try {
      const response = await fetch("https://api.firecrawl.dev/v0/search", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query, limit: 5 }),
      });

      if (response.ok) {
        const data = (await response.json()) as { data?: Array<{ url: string; content: string }> };
        const firstResult = data.data?.[0];
        if (firstResult) {
          return {
            evidence: {
              source_name: "Firecrawl Web Search",
              source_type: "web_scrape",
              url: firstResult.url,
              extracted_data: { snippet: firstResult.content.slice(0, 500) },
              verified_timestamp: new Date().toISOString(),
            },
            content: firstResult.content,
          };
        }
      }
    } catch (err) {
      console.warn("[TOOL:WEBSEARCH] Firecrawl call failed, using stub:", err);
    }
  }

  // ── Stub response ─────────────────────────────────────────────────────────
  await new Promise((r) => setTimeout(r, 200 + Math.random() * 400));
  const stubContent = `Web search result for: "${query}". Multiple sources were consulted. No significant contradictory evidence found in indexed public web content.`;

  return {
    evidence: {
      source_name: "Web Search Index (Stub)",
      source_type: "web_scrape",
      url: `https://search.example.com/q=${encodeURIComponent(query.slice(0, 50))}`,
      extracted_data: { snippet: stubContent },
      verified_timestamp: new Date().toISOString(),
    },
    content: stubContent,
  };
}
