// ============================================================
// VeriFact Protocol — Research Pool
// Stage 2: Domain-aware multi-channel evidence gathering
// OKX Onchain OS / X Layer edition
// ============================================================

import type { DomainContext, Evidence } from "../types/index.js";
import { fetchOnChainState, OKX_XLAYER_CHAIN_ID } from "../tools/onchain.js";
import { searchWeb } from "../tools/websearch.js";
import { fetchPrice } from "../tools/financialApi.js";

export interface EvidenceBundle {
  evidence: Evidence[];
  formattedSummary: string;
}

/**
 * ResearchPool routes each atomic claim through the appropriate tool channels
 * based on domain context. All channels within a domain run in parallel.
 *
 * Domain → Tool routing matrix:
 *   defi_financial  → [OKX DeFi API, OKX Market price, web search]
 *   on_chain_state  → [OKX Wallet API, X Layer block explorer]
 *   news_media      → [web search ×2]
 *   general         → [web search]
 *
 * OKX X Layer (EVM L2, chainId=196) is the primary on-chain source.
 * Zero gas fees — ideal for high-frequency verification scenarios.
 */
export class ResearchPool {
  async gatherEvidence(claim: string, domainContext: DomainContext): Promise<EvidenceBundle> {
    console.log(`[RESEARCH] Gathering evidence for domain="${domainContext}"`);

    let evidenceItems: Evidence[] = [];

    switch (domainContext) {
      case "defi_financial": {
        // Run all three channels in parallel for maximum speed
        // OKX DeFi API (pool/product state) + OKX Market price + web corroboration
        const [onchainResult, priceResult, searchResult] = await Promise.allSettled([
          fetchOnChainState({
            protocol: this.inferProtocol(claim),
            queryType: "pool_price",
            params: { claim_text: claim, chain_id: OKX_XLAYER_CHAIN_ID },
          }),
          fetchPrice({ asset: this.inferAsset(claim) }),
          searchWeb(claim),
        ]);

        if (onchainResult.status === "fulfilled") evidenceItems.push(onchainResult.value.evidence);
        if (priceResult.status === "fulfilled") evidenceItems.push(priceResult.value.evidence);
        if (searchResult.status === "fulfilled") evidenceItems.push(searchResult.value.evidence);
        break;
      }

      case "on_chain_state": {
        // OKX Wallet API + OKLink (X Layer block explorer)
        const [onchainResult, blockResult] = await Promise.allSettled([
          fetchOnChainState({ protocol: this.inferProtocol(claim), queryType: "token_state", params: { chain_id: OKX_XLAYER_CHAIN_ID } }),
          fetchOnChainState({ protocol: "oklink_xlayer", queryType: "block_height", params: { chain_id: OKX_XLAYER_CHAIN_ID } }),
        ]);
        if (onchainResult.status === "fulfilled") evidenceItems.push(onchainResult.value.evidence);
        if (blockResult.status === "fulfilled") evidenceItems.push(blockResult.value.evidence);
        break;
      }

      case "news_media": {
        // Two parallel web search passes with slight phrasing variation
        const [pass1, pass2] = await Promise.allSettled([
          searchWeb(claim),
          searchWeb(`fact check: ${claim}`),
        ]);
        if (pass1.status === "fulfilled") evidenceItems.push(pass1.value.evidence);
        if (pass2.status === "fulfilled") evidenceItems.push(pass2.value.evidence);
        break;
      }

      default: {
        // General: single web search pass
        const result = await searchWeb(claim);
        evidenceItems.push(result.evidence);
        break;
      }
    }

    const summary = this.buildSummary(evidenceItems);
    console.log(`[RESEARCH] ✓ Gathered ${evidenceItems.length} evidence item(s)`);
    return { evidence: evidenceItems, formattedSummary: summary };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  private inferProtocol(claim: string): string {
    const lower = claim.toLowerCase();
    // OKX ecosystem protocols on X Layer
    if (lower.includes("okx dex") || lower.includes("okx swap")) return "okx_dex";
    if (lower.includes("okx defi") || lower.includes("okx earn")) return "okx_defi";
    if (lower.includes("uniswap")) return "uniswap_xlayer";
    if (lower.includes("oklink") || lower.includes("x layer") || lower.includes("xlayer")) return "oklink_xlayer";
    // OKX DEX is the default DeFi protocol on X Layer
    return "okx_dex";
  }

  private inferAsset(claim: string): string {
    // OKX ecosystem assets — OKB is the native OKX token
    const assets = ["OKB", "ETH", "BTC", "USDC", "USDT", "SOL", "BNB"];
    for (const asset of assets) {
      if (claim.toUpperCase().includes(asset)) return asset;
    }
    return "OKB"; // default — OKB is native token of OKX ecosystem
  }

  private buildSummary(evidence: Evidence[]): string {
    if (evidence.length === 0) return "No evidence gathered.";
    return evidence
      .map((e, i) => {
        const dataStr = JSON.stringify(e.extracted_data);
        return `[Evidence ${i + 1}] Source: ${e.source_name} (${e.source_type})\n  Data: ${dataStr}\n  Timestamp: ${e.verified_timestamp}`;
      })
      .join("\n\n");
  }
}
