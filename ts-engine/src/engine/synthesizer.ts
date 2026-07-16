// ============================================================
// VeriFact Protocol — Global Verdict Synthesizer
// Stage 4: Aggregate atomic results into a unified response
// ============================================================

import type {
  AtomicClaim,
  AtomicBreakdown,
  GlobalVerdict,
  VerificationResponse,
} from "../types/index.js";

/**
 * Synthesizer aggregates all evaluated AtomicClaims into a GlobalVerdict
 * and produces the final VerificationResponse object (minus attestation).
 *
 * Global verdict logic:
 *   - All VERIFIED                       → VERIFIED
 *   - All REFUTED                        → REFUTED
 *   - All UNVERIFIABLE                   → UNVERIFIABLE
 *   - Mix of VERIFIED + REFUTED          → PARTIAL
 *   - Mix of VERIFIED + UNVERIFIABLE     → VERIFIED (with lower confidence)
 *   - Mix of REFUTED  + UNVERIFIABLE     → REFUTED  (with lower confidence)
 */
export class Synthesizer {
  synthesize(
    requestId: string,
    claims: AtomicClaim[],
    executionStartMs: number
  ): Omit<VerificationResponse, "attestation"> {
    const executionTimeMs = Date.now() - executionStartMs;

    // ── Global verdict logic ─────────────────────────────────────────────────
    const statuses = claims.map((c) => c.verdict);
    const globalVerdict = this.deriveGlobalVerdict(statuses);

    // ── Confidence score: confidence-weighted average ────────────────────────
    const totalConfidence = claims.reduce((acc, c) => acc + c.confidence, 0);
    const avgConfidence = claims.length > 0 ? totalConfidence / claims.length : 0;
    const globalConfidenceScore = parseFloat(avgConfidence.toFixed(2));

    // ── Map to output schema ─────────────────────────────────────────────────
    const atomicBreakdown: AtomicBreakdown[] = claims.map((claim) => ({
      atomic_claim: claim.text,
      status: this.verdictToStatus(claim.verdict),
      local_confidence: claim.confidence,
      evidence_gathered: claim.evidence,
    }));

    console.log(
      `[SYNTHESIZER] ✓ Global verdict: ${globalVerdict} | Confidence: ${globalConfidenceScore} | Time: ${executionTimeMs}ms`
    );

    return {
      request_id: requestId,
      verdict: globalVerdict,
      global_confidence_score: globalConfidenceScore,
      execution_time_ms: executionTimeMs,
      atomic_breakdown: atomicBreakdown,
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private deriveGlobalVerdict(statuses: AtomicClaim["verdict"][]): GlobalVerdict {
    const hasVerified = statuses.includes("VERIFIED");
    const hasRefuted = statuses.includes("REFUTED");
    const hasUnverifiable = statuses.includes("UNVERIFIABLE");

    if (hasVerified && hasRefuted) return "PARTIAL";
    if (hasRefuted && !hasVerified) return "REFUTED";
    if (hasVerified && !hasRefuted) return "VERIFIED";
    if (hasUnverifiable && !hasVerified && !hasRefuted) return "UNVERIFIABLE";
    return "UNVERIFIABLE";
  }

  /**
   * Maps the internal VerdictStatus to the output schema's status field.
   * The PRD uses TRUE/FALSE/UNVERIFIABLE in atomic_breakdown.status.
   */
  private verdictToStatus(verdict: AtomicClaim["verdict"]): AtomicBreakdown["status"] {
    switch (verdict) {
      case "VERIFIED": return "TRUE";
      case "REFUTED": return "FALSE";
      case "UNVERIFIABLE": return "UNVERIFIABLE";
    }
  }
}
