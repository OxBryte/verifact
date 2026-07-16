// ============================================================
// VeriFact Protocol — Shared Type Definitions
// Mirrors the PRD JSON schema specification (v1.0.0)
// ============================================================

// ---------------------------------------------------------------------------
// Inbound from Go Gateway (IPC Dispatch Payload)
// ---------------------------------------------------------------------------

export interface DispatchPayload {
  request_id: string;
  claim_raw: string;
  domain_context: DomainContext;
  constraints: Constraints;
  callback_url: string;
}

export type DomainContext =
  | "defi_financial"
  | "on_chain_state"
  | "news_media"
  | "general";

export interface Constraints {
  max_latency_ms: number;
  min_confidence_acceptable: number;
  force_fresh_fetch: boolean;
}

// ---------------------------------------------------------------------------
// Verification Pipeline — Internal Types
// ---------------------------------------------------------------------------

export type VerdictStatus = "VERIFIED" | "REFUTED" | "UNVERIFIABLE";
export type GlobalVerdict = "VERIFIED" | "REFUTED" | "PARTIAL" | "UNVERIFIABLE";
export type EvidenceType =
  | "deterministic_api"
  | "on_chain_state"
  | "web_scrape"
  | "authority_api";

/** A single decomposed, independently verifiable assertion */
export interface AtomicClaim {
  text: string;
  verdict: VerdictStatus;
  confidence: number; // 0.0 – 1.0
  reasoning?: string;
  evidence: Evidence[];
}

/** A single piece of gathered supporting evidence */
export interface Evidence {
  source_name: string;
  source_type: EvidenceType;
  url?: string;
  block_height?: number;
  extracted_data: Record<string, unknown>;
  verified_timestamp: string; // ISO 8601
}

/** LLM evaluation result for a single atomic claim */
export interface LLMEvaluation {
  model: string;
  verdict: VerdictStatus;
  confidence: number;
  reasoning: string;
}

/** Weighted source tier for the confidence scoring formula */
export type SourceTier = "deterministic" | "authority" | "web";

export const SOURCE_WEIGHTS: Record<SourceTier, number> = {
  deterministic: 1.0, // Cryptographic oracles / on-chain RPC / deterministic APIs
  authority: 0.8,     // High-authority documentation / known API contexts
  web: 0.4,           // Open public web indexes / general scraping
};

// ---------------------------------------------------------------------------
// Outbound — Final Verification Response
// ---------------------------------------------------------------------------

export interface AtomicBreakdown {
  atomic_claim: string;
  status: "TRUE" | "FALSE" | "UNVERIFIABLE";
  local_confidence: number;
  evidence_gathered: Evidence[];
}

export interface Attestation {
  verifact_node_id: string;
  signature: string;
  schema_version: string;
}

export interface VerificationResponse {
  request_id: string;
  verdict: GlobalVerdict;
  global_confidence_score: number;
  execution_time_ms: number;
  atomic_breakdown: AtomicBreakdown[];
  attestation: Attestation;
}
