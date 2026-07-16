# 🛡️ VeriFact Protocol

> **Agent-to-Agent (A2A) Verification Layer** — A dual-language trust engine and oracle for the autonomous agent economy, natively built on the **OKX Onchain OS** and **X Layer** L2 network.

VeriFact provides a programmable verification protocol where AI agents offload epistemic risk. Before executing irreversible actions (such as smart contract deployments, swap operations, or high-value CEX/DEX transactions), agents pay a USDC micro-transaction fee to verify complex facts. VeriFact resolves these claims using parallelized multi-channel research, dual-LLM cross-examination, authority-weighted consensus scoring, and outputs a cryptographically signed attestation.

---

## ⚡ Key Highlights for Judges

- **Dual-Language Architecture**: High-throughput Go gateway handles ingress, payments, caching, and cryptographic signing, dispatching jobs to a flexible TypeScript engine managing agentic workflows.
- **OKX Onchain OS Integration**: Native support for **X Layer (Chain Index 196)**. Tracks balances, monitors DEX pools, and validates USDC transaction fees with automated signature verification.
- **DNS Failover Resiliency**: Features a built-in resolver fall-back mechanism in [`ts-engine/src/utils/http.ts`](file:///Users/mac/development/verifact-protocol/ts-engine/src/utils/http.ts) that bypasses local DNS blockages for OKX domains (`web3.okx.com`, `www.okx.com`) by routing directly to Cloudflare CDN IPs with custom SNI handshakes.
- **Local Dev Sandbox**: Fully functional mock pipeline mode. If OpenAI/Claude keys are missing or placeholders, the protocol falls back to local rule-based deconstruction and consensus, allowing offline end-to-end evaluation.
- **Interactive Swagger Documentation**: Embeds an interactive, dark-themed Swagger UI served directly from the gateway at `http://localhost:8080/docs`.

---

## 🏗️ Protocol Architecture

```
Consuming Agent
      │
      │  POST /api/v1/verify (claim + X Layer USDC payment)
      ▼
┌──────────────────────────────────────────────┐
│   Go Core Gateway (:8080)                    │
│   - Rate Limit & Payment Escrow Check        │
│   - SHA-256 Claim Caching (Redis 5m TTL)     │
│   - Ed25519 Cryptographic Attestation        │
└──────────────────────┬───────────────────────┘
                       │  HTTP IPC -> localhost:3001 (gRPC path ready)
                       ▼
┌──────────────────────────────────────────────┐
│   TypeScript Agentic Engine (:3001)          │
│   - Stage 1: Atomic Claim Deconstruction     │
│   - Stage 2: Parallel Domain Research        │
│   - Stage 3: Dual-LLM Consensus matrix       │
│   - Stage 4: Global Verdict Synthesizer      │
└──────────────────────┬───────────────────────┘
                       │
                       │  POST callback_url (signed JSON verdict)
                       ▼
            Consuming Agent Callback
```

---

## 🚀 Quick Start (E2E Dev Environment)

### Prerequisites
- [Go 1.22+](https://go.dev)
- [Bun 1.2+](https://bun.sh) (or Node 22+)
- Local Redis instance running on port `6379`

### 1. Boot up Infrastructure

Make sure Redis is running locally:
```bash
redis-server --daemonize yes
```

### 2. Configure Environment

Copy the environment template and insert your keys:
```bash
cp .env.example .env
# Edit .env and enter your OKX API keys, OpenAI, and Anthropic keys
```

### 3. Start TypeScript Agentic Engine

Install dependencies and start the watcher process:
```bash
cd ts-engine
bun install
bun run dev
```

### 4. Start Go Gateway

Start the gateway (it will auto-generate an Ed25519 signing keypair in `go-gateway/keys/` if none exists):
```bash
cd go-gateway
go run main.go
```

### 5. Submit a Claim Verification Request

Verify an OKX DEX decoupling claim using our sample fixture:
```bash
curl -X POST http://localhost:8080/api/v1/verify \
  -H "Content-Type: application/json" \
  -d @go-gateway/test/fixtures/sample_request.json
```

---

## 📄 API Documentation

### Interactive Swagger UI
The Go Core Gateway serves an interactive Swagger UI. Open your browser and navigate to:
👉 **[http://localhost:8080/docs](http://localhost:8080/docs)**

---

### Ingress Endpoint: `POST /api/v1/verify`
Submit a claim for verification.

**Request Payload:**
```json
{
  "request_id": "req_f4a91b22-3d87-4e11-ac12-7b2c039fd831",
  "client_agent_id": "agent_okx_arbitrage_bot_01",
  "claim_raw": "The spot price of OKB on OKX DEX has decoupled by more than 4.5% compared to the OKX Market reference price as of 10 minutes ago on X Layer.",
  "domain_context": "defi_financial",
  "constraints": {
    "max_latency_ms": 4000,
    "min_confidence_acceptable": 0.85,
    "force_fresh_fetch": true
  },
  "payment": {
    "currency": "USDC",
    "amount": "0.05",
    "escrow_tx_hash": "0x7a83b2c3d4e5f6789012345678901234567890123456789012345678901234c321"
  },
  "callback_url": "https://webhook.site/your-test-url-here"
}
```

**Response Payload (202 Accepted):**
```json
{
  "status": "processing",
  "request_id": "req_f4a91b22-3d87-4e11-ac12-7b2c039fd831",
  "estimated_ms": "4000"
}
```

---

## 🧮 Consensus & Scoring System

The global confidence score for each atomic claim is calculated using the weighted formula from **PRD §5**:

$$C_{claim} = \frac{\sum_{i=1}^{n} (V_i \cdot W_i \cdot R_i)}{\sum_{i=1}^{n} (W_i \cdot R_i)}$$

Where:
- $V_i$: Verdict vector mapping ($VERIFIED = 1.0$, $REFUTED = -1.0$, $UNVERIFIABLE = 0.0$).
- $W_i$: Source reliability weight ($Deterministic = 1.0$, $Authority = 0.8$, $Web/Social = 0.4$).
- $R_i$: Model certainty/confidence score (0.0 to 1.0 float returned by the LLM examiner).

---

## 📂 File Directory Structure

```
verifact-protocol/
├── docker-compose.yml              # Redis container specs
├── .env.example                    # Env template with OKX/LLM vars
├── .gitignore                      # Excludes keys/, node_modules/, and .env
│
├── go-gateway/                     # Go 1.22 Core Gateway
│   ├── main.go                     # Ingress routing + shutdown lifecycle
│   ├── go.mod                      # Redis & godotenv dependencies
│   ├── internal/
│   │   ├── models/types.go         # Shared data models (breaks circular imports)
│   │   ├── gateway/handler.go      # Request parses, payment verification, cache logic
│   │   ├── cache/redis.go          # SHA-256 keyed cache wrapper
│   │   ├── payment/escrow.go       # USDC escrow validator stub (with production TODO)
│   │   ├── ipc/dispatcher.go       # Loopback IPC dispatcher (gRPC upgrade path documented)
│   │   ├── signing/ed25519.go      # Ed25519 node keypair loader and validator
│   │   └── webhook/client.go       # Asynchronous result delivery with 3x retry
│   └── test/fixtures/
│       └── sample_request.json     # Mock payload for local test verification
│
└── ts-engine/                      # TypeScript (Bun) Agentic Engine
    ├── package.json                # Dependencies: openai, express, zod
    ├── tsconfig.json               # ESM module compiler setup
    └── src/
        ├── server.ts               # Express loopback server & debug endpoints
        ├── types/index.ts          # Zod validation schemas and interfaces
        ├── engine/
        │   ├── pipeline.ts         # Orchestrator of the 6 verification stages
        │   ├── deconstructor.ts    # GPT-4o atomic claim extraction fallback
        │   ├── researcher.ts       # Domain-routed parallel evidence pool
        │   ├── consensus.ts        # Parallel dual-LLM cross-examination (PRD §5)
        │   └── synthesizer.ts      # Multi-case global verdict builder
        ├── tools/
        │   ├── onchain.ts          # OKX Onchain OS & X Layer states (via requestOKX)
        │   ├── websearch.ts        # Firecrawl scrape tools
        │   └── financialApi.ts     # OKX Market API public price tools
        └── utils/
            ├── http.ts             # DNS-failover requester with direct Cloudflare IP SNI fallback
            └── signing.ts          # Client-side Ed25519 validator using Web Crypto API
```

---

## 🔒 Security Design

1. **SHA-256 Cache Keying**: Raw claim text is hashed before caching to prevent exposing PII in the Redis database.
2. **Node Attestation**: Every verification response returned from the gateway is signed with the node's Ed25519 key. Consumers can verify this signature via public keys using standard crypto libraries or our client utility ([`ts-engine/src/utils/signing.ts`](file:///Users/mac/development/verifact-protocol/ts-engine/src/utils/signing.ts)).
3. **Escrow Guards**: Enforces USDC format, valid transaction hash structure, and a minimum payment floor (0.01 USDC) prior to dispatching expensive agent workflows.

---

## 🛠️ Production Roadmap

- [ ] Connect `go-gateway/internal/payment/escrow.go` to the live OKX transaction detail endpoint (or X Layer JSON-RPC).
- [ ] Connect `ts-engine/src/tools/onchain.ts` to `viem` / `@okxweb3` to enable smart contract state reads on X Layer.
- [ ] Replace HTTP loopback IPC with gRPC for higher throughput.
- [ ] Configure automatic rotation for the Ed25519 node keypair.
