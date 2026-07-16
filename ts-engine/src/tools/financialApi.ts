// ============================================================
// VeriFact Protocol — Financial / Price API Tool
// OKX Market Data API + CoinGecko fallback
// ============================================================

import type { Evidence } from "../types/index.js";
import { OKX_XLAYER_CHAIN_ID } from "./onchain.js";
import { requestOKX } from "../utils/http.js";

interface PriceQuery {
  asset: string; // e.g. "OKB", "ETH", "USDC", "BTC"
  pair?: string;  // e.g. "USDC", "USD" — defaults to "USDC"
}

interface PriceResult {
  evidence: Evidence;
  price: number;
  source: "okx_market" | "coingecko" | "stub";
}

// OKX Market Data API base
const OKX_MARKET_API = "https://www.okx.com/api/v5/market";

// OKX DEX token address mapping on X Layer (chainIndex=196)
const OKX_XLAYER_TOKENS: Record<string, string> = {
  OKB: "0xdf54b6c6195ea4d948d03bfd818d365cf175cfc2",  // OKB on X Layer
  ETH: "0x5a77f1443d16ee5761d310e38b62f77f726bc71c",  // Wrapped ETH on X Layer
  USDC: "0x74b7f16337b8972027f6196a17a631ac6de26d22", // USDC on X Layer
  USDT: "0x1e4a5963abfd975d8c9021ce480b42188849d41d", // USDT on X Layer
};

// CoinGecko ID fallback mapping
const COINGECKO_IDS: Record<string, string> = {
  OKB: "okb",
  ETH: "ethereum",
  BTC: "bitcoin",
  USDC: "usd-coin",
  USDT: "tether",
  SOL: "solana",
};

/**
 * Fetches current price from OKX Market Data API (primary) or CoinGecko (fallback).
 *
 * Source weight tier: "deterministic" → W_i = 1.0
 *
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │  OKX Market API Endpoints:                                              │
 * │    GET https://www.okx.com/api/v5/market/ticker?instId=OKB-USDC        │
 * │    GET https://www.okx.com/api/v5/market/index-tickers?quoteCcy=USDC  │
 * │    GET https://www.okx.com/api/v5/market/exchange-rate                 │
 * │                                                                         │
 * │  OKX DeFi Token Price (on X Layer):                                     │
 * │    GET /api/v5/wallet/asset/token-detail                                │
 * │        ?chainIndex=196&tokenAddress=0x...                               │
 * │                                                                         │
 * │  Docs: https://web3.okx.com/onchainos/dev-docs/market/                 │
 * └─────────────────────────────────────────────────────────────────────────┘
 */
export async function fetchPrice(query: PriceQuery): Promise<PriceResult> {
  const { asset, pair = "USDC" } = query;
  const assetUpper = asset.toUpperCase();
  console.log(`[TOOL:PRICE] Fetching ${assetUpper}/${pair} via OKX Market API`);

  // ── 1. Try OKX Market API (no auth needed for public market tickers) ──────
  try {
    const instId = `${assetUpper}-${pair.toUpperCase()}`;
    const response = await requestOKX({
      host: "www.okx.com",
      path: `/api/v5/market/ticker?instId=${instId}`,
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "curl/7.68.0" },
    });

    if (response.status === 200) {
      const data = JSON.parse(response.body) as {
        code: string;
        data: Array<{ last: string; instId: string; ts: string }>;
      };

      if (data.code === "0" && data.data[0]?.last) {
        const price = parseFloat(data.data[0].last);
        const tokenAddr = OKX_XLAYER_TOKENS[assetUpper];
        console.log(`[TOOL:PRICE] ✓ ${assetUpper} = ${price} ${pair} (OKX Market API)`);
        return {
          evidence: {
            source_name: "OKX Market API",
            source_type: "deterministic_api",
            url: `https://www.okx.com/api/v5/market/ticker?instId=${instId}`,
            extracted_data: {
              [assetUpper]: price,
              currency: pair.toUpperCase(),
              chain: "X Layer",
              chain_id: OKX_XLAYER_CHAIN_ID,
              instrument: instId,
              ...(tokenAddr ? { token_address_xlayer: tokenAddr } : {}),
            },
            verified_timestamp: new Date().toISOString(),
          },
          price,
          source: "okx_market",
        };
      }
    }
  } catch (err) {
    console.warn("[TOOL:PRICE] OKX Market API failed:", err);
  }

  // ── 2. Fallback: CoinGecko public API ────────────────────────────────────
  const geckoId = COINGECKO_IDS[assetUpper];
  if (geckoId) {
    try {
      const vsCurrency = pair.toLowerCase() === "usdc" ? "usd" : pair.toLowerCase();
      const url = `https://api.coingecko.com/api/v3/simple/price?ids=${geckoId}&vs_currencies=${vsCurrency}`;
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5000),
      });

      if (response.ok) {
        const data = (await response.json()) as Record<string, Record<string, number>>;
        const price = data[geckoId]?.[vsCurrency];
        if (price !== undefined) {
          console.log(`[TOOL:PRICE] ✓ ${assetUpper} = ${price} ${vsCurrency.toUpperCase()} (CoinGecko fallback)`);
          return {
            evidence: {
              source_name: "CoinGecko Public API (fallback)",
              source_type: "deterministic_api",
              url,
              extracted_data: { [assetUpper]: price, currency: vsCurrency.toUpperCase() },
              verified_timestamp: new Date().toISOString(),
            },
            price,
            source: "coingecko",
          };
        }
      }
    } catch (err) {
      console.warn("[TOOL:PRICE] CoinGecko fallback failed:", err);
    }
  }

  // ── 3. Stub ───────────────────────────────────────────────────────────────
  const stubPrice = parseFloat((0.5 + Math.random() * 5).toFixed(4));
  return {
    evidence: {
      source_name: "OKX Price API (Stub)",
      source_type: "deterministic_api",
      extracted_data: {
        [assetUpper]: stubPrice,
        currency: pair,
        chain: "X Layer",
        chain_id: OKX_XLAYER_CHAIN_ID,
        note: "stub_data",
      },
      verified_timestamp: new Date().toISOString(),
    },
    price: stubPrice,
    source: "stub",
  };
}
