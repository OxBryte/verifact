package models

import "time"

// ---------------------------------------------------------------------------
// Inbound: POST /api/v1/verify
// ---------------------------------------------------------------------------

// VerificationRequest is the full payload submitted by a consuming agent.
type VerificationRequest struct {
	RequestID     string      `json:"request_id"`
	ClientAgentID string      `json:"client_agent_id"`
	ClaimRaw      string      `json:"claim_raw"`
	DomainContext string      `json:"domain_context"`
	Constraints   Constraints `json:"constraints"`
	Payment       Payment     `json:"payment"`
	CallbackURL   string      `json:"callback_url"`
}

// Constraints defines execution-level parameters for the verification run.
type Constraints struct {
	MaxLatencyMs            int     `json:"max_latency_ms"`
	MinConfidenceAcceptable float64 `json:"min_confidence_acceptable"`
	ForceFreshFetch         bool    `json:"force_fresh_fetch"`
}

// Payment holds the micro-transaction escrow details.
type Payment struct {
	Currency     string `json:"currency"`
	Amount       string `json:"amount"`
	EscrowTxHash string `json:"escrow_tx_hash"`
}

// ---------------------------------------------------------------------------
// Outbound: Webhook / Synchronous Response
// ---------------------------------------------------------------------------

// VerificationResponse is the full signed verdict delivered to the consuming agent.
type VerificationResponse struct {
	RequestID             string            `json:"request_id"`
	Verdict               string            `json:"verdict"` // VERIFIED | REFUTED | PARTIAL | UNVERIFIABLE
	GlobalConfidenceScore float64           `json:"global_confidence_score"`
	ExecutionTimeMs       int64             `json:"execution_time_ms"`
	AtomicBreakdown       []AtomicBreakdown `json:"atomic_breakdown"`
	Attestation           Attestation       `json:"attestation"`
}

// AtomicBreakdown holds the result for a single decomposed claim.
type AtomicBreakdown struct {
	AtomicClaim      string     `json:"atomic_claim"`
	Status           string     `json:"status"` // TRUE | FALSE | UNVERIFIABLE
	LocalConfidence  float64    `json:"local_confidence"`
	EvidenceGathered []Evidence `json:"evidence_gathered"`
}

// Evidence is a single piece of gathered data supporting a verdict.
type Evidence struct {
	SourceName        string                 `json:"source_name"`
	SourceType        string                 `json:"source_type"` // deterministic_api | on_chain_state | web_scrape
	URL               string                 `json:"url,omitempty"`
	BlockHeight       *int64                 `json:"block_height,omitempty"`
	ExtractedData     map[string]interface{} `json:"extracted_data"`
	VerifiedTimestamp time.Time              `json:"verified_timestamp"`
}

// Attestation carries the cryptographic identity of the responding VeriFact node.
type Attestation struct {
	VerifactNodeID string `json:"verifact_node_id"`
	Signature      string `json:"signature"`
	SchemaVersion  string `json:"schema_version"`
}

// ---------------------------------------------------------------------------
// Internal: IPC Dispatch Payload (Go → TypeScript)
// ---------------------------------------------------------------------------

// DispatchPayload is the internal message sent from Go → TypeScript engine.
type DispatchPayload struct {
	RequestID     string      `json:"request_id"`
	ClaimRaw      string      `json:"claim_raw"`
	DomainContext string      `json:"domain_context"`
	Constraints   Constraints `json:"constraints"`
	CallbackURL   string      `json:"callback_url"`
}

// AcceptedResponse is the 202 body returned immediately to the calling agent.
type AcceptedResponse struct {
	Status      string `json:"status"`
	RequestID   string `json:"request_id"`
	EstimatedMs string `json:"estimated_ms"`
}
