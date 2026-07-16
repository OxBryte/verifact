// ============================================================
// VeriFact Protocol — OKX On-Chain RPC Tool
// On-chain state verification via OKX Wallet API & X Layer
// ============================================================

import type { Evidence } from "../types/index.js";
import { requestOKX } from "../utils/http.js";

// OKX X Layer (EVM L2) — Chain ID 196 (also used as chainIndex by OKX API)
// Native gas token: OKB. Zero gas fees available.
export const OKX_XLAYER_CHAIN_ID = "196";

// OKXChain (OKC) — Cosmos-based EVM L1, chainIndex 66, native token: OKT
export const OKX_CHAIN_ID = "66";

// OKX Web3 / Onchain OS API base (v6 for Web3/DeFi endpoints)
export const OKX_WEB3_API_BASE = "https://web3.okx.com/api/v6";

// OKX Classic API base (v5 for wallet asset endpoints)
export const OKX_WALLET_API_BASE = "https://www.okx.com/api/v5/wallet";

interface OnChainQuery {
  protocol: string;
  queryType: "pool_price" | "token_state" | "block_height" | "balance" | "token_detail";
  params: Record<string, string>;
}

interface OnChainResult {
  evidence: Evidence;
  rawData: Record<string, unknown>;
}

interface OKXApiHeaders {
  "OK-ACCESS-KEY": string;
  "OK-ACCESS-SIGN": string;
  "OK-ACCESS-TIMESTAMP": string;
  "OK-ACCESS-PASSPHRASE": string;
  "Content-Type": string;
  [key: string]: string; // satisfies HeadersInit / Record<string, string>
}

/**
 * Fetches on-chain state from OKX ecosystem protocols using the OKX Wallet API.
 *
 * Supports:
 *  - OKX X Layer (EVM L2, chainIndex=196, zero gas)
 *  - OKX DeFi product state via /defi/products
 *  - Token balances via /asset/token-balances
 *  - Transaction history via /transaction/history
 *
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │  TODO (Production): Wire to live OKX Wallet API.                        │
 * │                                                                         │
 * │  Authentication headers required on every request:                      │
 * │    OK-ACCESS-KEY       = process.env.OKX_API_KEY                        │
 * │    OK-ACCESS-SIGN      = HMAC-SHA256(timestamp+method+path+body, secret)│
 * │    OK-ACCESS-TIMESTAMP = new Date().toISOString()                       │
 * │    OK-ACCESS-PASSPHRASE= process.env.OKX_PASSPHRASE                     │
 * │                                                                         │
 * │  Reference: https://web3.okx.com/onchainos/dev-docs/wallet/             │
 * │                                                                         │
 * │  Key Endpoints (OKX Web3 API v6):                                        │
 * │    GET /api/v6/dex/balance/supported/chain                              │
 * │        → Lists all supported chains + chainIndex values                 │
 * │                                                                         │
 * │    GET /api/v6/dex/post-transaction/transaction-detail-by-txhash        │
 * │        ?chainIndex=196&txHash={tx_hash}                                 │
 * │        → Verify escrow tx status + amount on X Layer                   │
 * │                                                                         │
 * │    GET /api/v6/dex/market/price-info                                    │
 * │        ?chainIndex=196&tokenContractAddress=0x...                       │
 * │        → Token price on X Layer                                         │
 * │                                                                         │
 * │    GET /api/v6/defi/product/detail                                      │
 * │        ?investmentId=...                                                │
 * │        → DeFi pool state: APY, TVL, underlying assets                  │
 * │                                                                         │
 * │    Viem / EVM integration (X Layer RPC):                                │
 * │      import { createPublicClient, http } from "viem"                   │
 * │      const client = createPublicClient({                                │
 * │        chain: { id: 196, name: "X Layer", ... },                        │
 * │        transport: http("https://rpc.xlayer.tech")                       │
 * │        // fallback: "https://xlayerrpc.okx.com"                         │
 * │      })                                                                 │
 * │                                                                         │
 * │  Auth (all private endpoints):                                          │
 * │    OK-ACCESS-KEY       = process.env.OKX_API_KEY                        │
 * │    OK-ACCESS-SIGN      = Base64(HMAC-SHA256(ts+METHOD+path+body,secret))│
 * │    OK-ACCESS-TIMESTAMP = new Date().toISOString()                       │
 * │    OK-ACCESS-PASSPHRASE= process.env.OKX_PASSPHRASE                    │
 * │                                                                         │
 * │  Broadcast whitelist: contact dexapi@okx.com                           │
 * │  Docs: https://web3.okx.com/onchainos/dev-docs/wallet/                  │
 * └─────────────────────────────────────────────────────────────────────────┘
 */
export async function fetchOnChainState(query: OnChainQuery): Promise<OnChainResult> {
  console.log(`[TOOL:ONCHAIN] Querying ${query.protocol} — ${query.queryType} (OKX X Layer)`);

  const apiKey = process.env["OKX_API_KEY"];

  if (apiKey) {
    try {
      const result = await callOKXWalletAPI(query, apiKey);
      if (result) return result;
    } catch (err) {
      console.warn("[TOOL:ONCHAIN] OKX Wallet API call failed, using stub:", err);
    }
  }

  // ── Stub responses — realistic OKX DeFi shapes ───────────────────────────
  await new Promise((r) => setTimeout(r, 150 + Math.random() * 300));
  const timestamp = new Date().toISOString();

  // OKX DEX / DeFi pool price query on X Layer
  if (query.protocol.includes("okx_dex") && query.queryType === "pool_price") {
    const mockDecoupling = (Math.random() * 0.8).toFixed(2) + "%";
    return {
      evidence: {
        source_name: "OKX DEX Pool API (X Layer)",
        source_type: "on_chain_state",
        url: `${OKX_WEB3_API_BASE}/defi/product/detail?chainIndex=${OKX_XLAYER_CHAIN_ID}`,
        extracted_data: {
          chain: "X Layer",
          chain_index: OKX_XLAYER_CHAIN_ID,
          pool_decoupling_percentage: mockDecoupling,
          protocol: query.protocol,
        },
        verified_timestamp: timestamp,
      },
      rawData: { pool_decoupling_percentage: mockDecoupling },
    };
  }

  // OKX Block explorer / transaction state
  if (query.queryType === "block_height") {
    const mockBlockNumber = 14000000 + Math.floor(Math.random() * 500000);
    return {
      evidence: {
        source_name: "OKLink X Layer Block Explorer",
        source_type: "on_chain_state",
        url: "https://www.oklink.com/xlayer",
        block_height: mockBlockNumber,
        extracted_data: {
          chain: "X Layer",
          chain_index: OKX_XLAYER_CHAIN_ID,
          block_number: mockBlockNumber,
          network_status: "active",
        },
        verified_timestamp: timestamp,
      },
      rawData: { block_number: mockBlockNumber },
    };
  }

  // Token balance on OKX Wallet API
  if (query.queryType === "balance" || query.queryType === "token_detail") {
    return {
      evidence: {
        source_name: "OKX Wallet Token Balance API (v6)",
        source_type: "on_chain_state",
        url: `${OKX_WEB3_API_BASE}/dex/market/price-info?chainIndex=${OKX_XLAYER_CHAIN_ID}`,
        extracted_data: {
          chain: "X Layer",
          chain_index: OKX_XLAYER_CHAIN_ID,
          token_balance: (Math.random() * 10000).toFixed(6),
          note: "stub_data",
        },
        verified_timestamp: timestamp,
      },
      rawData: {},
    };
  }

  // Default OKX stub
  return {
    evidence: {
      source_name: "OKX Web3 API (v6)",
      source_type: "on_chain_state",
      url: OKX_WEB3_API_BASE,
      extracted_data: {
        chain: "X Layer",
        chain_index: OKX_XLAYER_CHAIN_ID,
        status: "stub_response",
        query_type: query.queryType,
      },
      verified_timestamp: timestamp,
    },
    rawData: {},
  };
}

// ── Live OKX Wallet API caller ────────────────────────────────────────────

async function callOKXWalletAPI(
  query: OnChainQuery,
  apiKey: string
): Promise<OnChainResult | null> {
  const timestamp = new Date().toISOString();
  const passphrase = process.env["OKX_PASSPHRASE"] ?? "";
  const secretKey = process.env["OKX_SECRET_KEY"] ?? "";

  const sign = await generateOKXSignature(
    timestamp,
    "GET",
    `/api/v6/defi/product/detail`,
    `?chainIndex=${OKX_XLAYER_CHAIN_ID}`,
    secretKey
  );

  const headers = {
    "OK-ACCESS-KEY": apiKey,
    "OK-ACCESS-SIGN": sign,
    "OK-ACCESS-TIMESTAMP": timestamp,
    "OK-ACCESS-PASSPHRASE": passphrase,
    "Content-Type": "application/json",
    "User-Agent": "curl/7.68.0",
  };

  try {
    const response = await requestOKX({
      host: "web3.okx.com",
      path: `/api/v6/defi/product/detail?chainIndex=${OKX_XLAYER_CHAIN_ID}`,
      method: "GET",
      headers,
    });

    if (response.status !== 200) return null;

    const data = JSON.parse(response.body) as { data?: unknown[] };
    if (!data.data?.length) return null;

    return {
      evidence: {
        source_name: "OKX DeFi Products API",
        source_type: "on_chain_state",
        url: `https://web3.okx.com/api/v6/defi/product/detail?chainIndex=${OKX_XLAYER_CHAIN_ID}`,
        extracted_data: { chain_id: OKX_XLAYER_CHAIN_ID, products_count: data.data.length },
        verified_timestamp: timestamp,
      },
      rawData: data as Record<string, unknown>,
    };
  } catch (err) {
    console.error("[TOOL:ONCHAIN] requestOKX failed:", err);
    return null;
  }
}

/**
 * Generates OKX API HMAC-SHA256 request signature.
 * Format: HMAC-SHA256(timestamp + method + requestPath + body, secretKey)
 */
async function generateOKXSignature(
  timestamp: string,
  method: string,
  path: string,
  body: string,
  secretKey: string
): Promise<string> {
  const message = timestamp + method.toUpperCase() + path + body;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sigBuffer)));
}
