// ============================================================
// VeriFact Protocol — Claim Deconstructor
// Stage 1: Decompose raw text into atomic, verifiable assertions
// ============================================================

import OpenAI from "openai";
import { z } from "zod";

// Zod schema for the expected GPT response shape
const DeconstructionResponseSchema = z.object({
  claims: z.array(z.string()).min(1),
});

/**
 * Deconstructor breaks a complex, compound claim into a flat list of
 * independently verifiable atomic assertions using GPT-4o structured output.
 *
 * Example:
 *   Input:  "The spot price of liquid staked SUI on Cetus has decoupled by
 *            more than 4.5% compared to the native SUI pool as of 10 minutes ago."
 *
 *   Output: [
 *     "Liquid staked SUI on Cetus has decoupled by more than 4.5% from native SUI pool",
 *     "The event state occurred within the last 10 minutes"
 *   ]
 */
export class Deconstructor {
  private openai: OpenAI;

  constructor(openai: OpenAI) {
    this.openai = openai;
  }

  async deconstruct(rawClaim: string): Promise<string[]> {
    console.log(`[DECONSTRUCTOR] Deconstructing claim (${rawClaim.length} chars)`);

    const hasRealKey = process.env["OPENAI_API_KEY"] && 
      !process.env["OPENAI_API_KEY"].includes("placeholder") && 
      process.env["OPENAI_API_KEY"].length > 25;

    if (!hasRealKey) {
      console.warn("[DECONSTRUCTOR] OpenAI API key is missing or a placeholder. Using local fallback.");
      return [rawClaim];
    }

    const response = await this.openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        {
          role: "system",
          content: `You are a precision claim-decomposition engine for a fact-verification system.

Your task: Break the user's input text into the smallest possible set of ATOMIC, independently verifiable facts.

Rules:
1. Each atomic claim must be independently verifiable — it should not depend on other claims in the list.
2. Preserve all numerical values, percentages, time windows, and named entities exactly as stated.
3. Do NOT add claims that weren't stated. Do NOT paraphrase in ways that lose precision.
4. If the input is already atomic, return it as a single-element array.
5. Return ONLY a JSON object with a single key "claims" containing an array of strings.

Output format: { "claims": ["claim one", "claim two", ...] }`,
        },
        {
          role: "user",
          content: rawClaim,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0.1, // Low temperature for deterministic decomposition
    });

    const content = response.choices[0]?.message.content ?? "{}";

    try {
      const parsed = JSON.parse(content);
      const validated = DeconstructionResponseSchema.parse(parsed);
      console.log(`[DECONSTRUCTOR] ✓ Extracted ${validated.claims.length} atomic claim(s)`);
      return validated.claims;
    } catch (err) {
      console.error("[DECONSTRUCTOR] Failed to parse GPT response — falling back to original claim:", err);
      // Fallback: treat the whole raw claim as one atomic unit
      return [rawClaim];
    }
  }
}
