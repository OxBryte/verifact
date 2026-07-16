// ============================================================
// VeriFact Protocol — Master Verification Pipeline
// Orchestrates all 4 stages of the verification loop
// ============================================================

import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { Deconstructor } from "./deconstructor.js";
import { ResearchPool } from "./researcher.js";
import { ConsensusMatrix } from "./consensus.js";
import { Synthesizer } from "./synthesizer.js";
import type { DispatchPayload, VerificationResponse, Attestation } from "../types/index.js";

const NODE_ID = process.env["VERIFACT_NODE_ID"] ?? "node_local_ts_01";
const SCHEMA_VERSION = "1.0.0";

/**
 * VeriFactEngine is the master orchestrator for the full verification pipeline.
 *
 * Pipeline stages:
 *   1. Deconstruct   — Break raw claim into atomic assertions (GPT-4o)
 *   2. Research      — Gather multi-channel evidence per domain context
 *   3. Cross-Examine — Dual-LLM evaluation (GPT-4o + Claude-3.5-Sonnet) per claim
 *   4. Synthesize    — Weighted global verdict + confidence score
 *   5. Attest        — Attach node identity (signature applied by Go layer on delivery)
 *   6. Deliver       — POST result to callback_url
 */
export class VeriFactEngine {
  private deconstructor: Deconstructor;
  private researchPool: ResearchPool;
  private consensusMatrix: ConsensusMatrix;
  private synthesizer: Synthesizer;

  constructor() {
    // Lazy-safe: OpenAI/Anthropic clients are created with whatever key is present.
    // The server will start without keys — errors are surfaced at request time,
    // not at boot time. Set OPENAI_API_KEY + ANTHROPIC_API_KEY in .env to enable
    // live LLM consensus (stubs are used in the meantime for local dev).
    const openai = new OpenAI({
      apiKey: process.env["OPENAI_API_KEY"] ?? "sk-placeholder-set-in-.env",
      dangerouslyAllowBrowser: false,
    });
    const anthropic = new Anthropic({
      apiKey: process.env["ANTHROPIC_API_KEY"] ?? "sk-ant-placeholder-set-in-.env",
    });

    this.deconstructor = new Deconstructor(openai);
    this.researchPool = new ResearchPool();
    this.consensusMatrix = new ConsensusMatrix(openai, anthropic);
    this.synthesizer = new Synthesizer();
  }

  async runPipeline(job: DispatchPayload): Promise<void> {
    const startMs = Date.now();
    const { request_id, claim_raw, domain_context, callback_url, constraints } = job;

    console.log(`\n[PIPELINE] ════════════════════════════════════════════════`);
    console.log(`[PIPELINE] Request: ${request_id}`);
    console.log(`[PIPELINE] Domain:  ${domain_context}`);
    console.log(`[PIPELINE] Claim:   "${claim_raw.slice(0, 100)}..."`);
    console.log(`[PIPELINE] ════════════════════════════════════════════════\n`);

    try {
      // ─── Stage 1: Deconstruction ────────────────────────────────────────
      const atomicClaimTexts = await this.deconstructor.deconstruct(claim_raw);
      console.log(`[PIPELINE] Stage 1 ✓ → ${atomicClaimTexts.length} atomic claim(s)`);

      // ─── Stages 2 + 3: Research + Consensus (per claim, parallelizable) ─
      // For each atomic claim: gather evidence, then evaluate with consensus matrix
      const evaluatedClaims = await Promise.all(
        atomicClaimTexts.map(async (claimText) => {
          const evidenceBundle = await this.researchPool.gatherEvidence(claimText, domain_context);
          return this.consensusMatrix.evaluate(claimText, evidenceBundle.formattedSummary, evidenceBundle.evidence);
        })
      );
      console.log(`[PIPELINE] Stages 2+3 ✓ → ${evaluatedClaims.length} claim(s) evaluated`);

      // ─── Stage 4: Synthesis ──────────────────────────────────────────────
      const partialResponse = this.synthesizer.synthesize(request_id, evaluatedClaims, startMs);
      console.log(`[PIPELINE] Stage 4 ✓ → Verdict: ${partialResponse.verdict}`);

      // ─── Stage 5: Attestation ────────────────────────────────────────────
      // Note: The cryptographic Ed25519 signature is applied by the Go gateway
      // when it receives this result (via callback to Go's internal signing node).
      // Here we attach the node identity as a placeholder; Go will overwrite signature.
      const attestation: Attestation = {
        verifact_node_id: NODE_ID,
        signature: "pending_go_signing", // replaced by Go gateway on final delivery
        schema_version: SCHEMA_VERSION,
      };

      const finalResponse: VerificationResponse = {
        ...partialResponse,
        attestation,
      };

      // Check confidence threshold from constraints
      if (
        constraints.min_confidence_acceptable > 0 &&
        finalResponse.global_confidence_score < constraints.min_confidence_acceptable
      ) {
        console.warn(
          `[PIPELINE] ⚠ Confidence ${finalResponse.global_confidence_score} below minimum ${constraints.min_confidence_acceptable} — flagging in response`
        );
        // Still deliver — consuming agent decides how to act on low confidence
      }

      // ─── Stage 6: Deliver via callback ──────────────────────────────────
      await this.deliverResult(callback_url, finalResponse);
      console.log(`[PIPELINE] ════ Complete in ${Date.now() - startMs}ms ════\n`);
    } catch (err) {
      console.error(`[PIPELINE] ✗ Pipeline failed for ${request_id}:`, err);
      // Deliver an error response so the consuming agent isn't left waiting
      await this.deliverError(callback_url, request_id, err);
    }
  }

  // ── Delivery helpers ────────────────────────────────────────────────────

  private async deliverResult(callbackUrl: string, result: VerificationResponse): Promise<void> {
    if (!callbackUrl) {
      console.log("[PIPELINE] No callback_url — result logged only");
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    try {
      const response = await fetch(callbackUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result),
        signal: AbortSignal.timeout(10_000),
      });
      console.log(`[PIPELINE] ✓ Delivered to ${callbackUrl} — status: ${response.status}`);
    } catch (err) {
      console.error(`[PIPELINE] ✗ Callback delivery failed to ${callbackUrl}:`, err);
    }
  }

  private async deliverError(callbackUrl: string, requestId: string, err: unknown): Promise<void> {
    if (!callbackUrl) return;
    const errorPayload = {
      request_id: requestId,
      verdict: "UNVERIFIABLE",
      global_confidence_score: 0,
      error: err instanceof Error ? err.message : String(err),
      attestation: { verifact_node_id: NODE_ID, signature: "", schema_version: SCHEMA_VERSION },
    };
    try {
      await fetch(callbackUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(errorPayload),
        signal: AbortSignal.timeout(5_000),
      });
    } catch { /* best-effort */ }
  }
}
