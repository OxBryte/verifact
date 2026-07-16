// ============================================================
// VeriFact Protocol — TypeScript Engine HTTP Server
// Listens for dispatched jobs from the Go gateway
// ============================================================

import dotenv from "dotenv";
import path from "path";
dotenv.config(); // search current working directory
dotenv.config({ path: path.resolve(process.cwd(), "../.env") }); // search parent directory
import express, { type Request, type Response } from "express";
import { z } from "zod";
import { VeriFactEngine } from "./engine/pipeline.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

const PORT = parseInt(process.env["TS_PORT"] ?? "3001", 10);
const engine = new VeriFactEngine();

// ── Zod validation schema for inbound dispatch payloads ──────────────────
const DispatchSchema = z.object({
  request_id: z.string().min(1),
  claim_raw: z.string().min(1),
  domain_context: z
    .enum(["defi_financial", "on_chain_state", "news_media", "general"])
    .default("general"),
  constraints: z.object({
    max_latency_ms: z.number().default(4000),
    min_confidence_acceptable: z.number().min(0).max(1).default(0.7),
    force_fresh_fetch: z.boolean().default(false),
  }),
  callback_url: z.string().url().optional().default(""),
});

// ── POST /internal/pipeline ───────────────────────────────────────────────
// Receives dispatched jobs from the Go gateway.
// Returns 202 immediately — pipeline runs in background.
app.post("/internal/pipeline", (req: Request, res: Response) => {
  const parseResult = DispatchSchema.safeParse(req.body);
  if (!parseResult.success) {
    res.status(400).json({
      error: "Invalid dispatch payload",
      details: parseResult.error.flatten(),
    });
    return;
  }

  const job = parseResult.data;
  console.log(`[SERVER] ✓ Received job: ${job.request_id}`);

  // Acknowledge immediately — async pipeline runs in background
  res.status(202).json({ status: "accepted", request_id: job.request_id });

  // Fire pipeline asynchronously (do not await — non-blocking)
  engine.runPipeline(job).catch((err) => {
    console.error(`[SERVER] Unhandled pipeline error for ${job.request_id}:`, err);
  });
});

// ── GET /health ───────────────────────────────────────────────────────────
app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "verifact-ts-engine",
    timestamp: new Date().toISOString(),
    node_id: process.env["VERIFACT_NODE_ID"] ?? "node_local_ts_01",
  });
});

// ── POST /debug/verify (Development convenience endpoint) ─────────────────
// Allows direct testing of the TS engine without the Go gateway.
app.post("/debug/verify", async (req: Request, res: Response) => {
  const parseResult = DispatchSchema.safeParse({
    ...req.body,
    request_id: req.body.request_id ?? `debug_${Date.now()}`,
  });

  if (!parseResult.success) {
    res.status(400).json({ error: "Invalid payload", details: parseResult.error.flatten() });
    return;
  }

  const job = { ...parseResult.data, callback_url: "" }; // no callback in debug mode
  console.log(`[DEBUG] Running synchronous debug pipeline for ${job.request_id}`);

  try {
    await engine.runPipeline(job);
    res.json({ status: "complete", request_id: job.request_id, message: "Result logged to console" });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// ── Start server ──────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log("╔══════════════════════════════════════════════════════════════╗");
  console.log("║       VeriFact Protocol — TypeScript Agentic Engine v1.0    ║");
  console.log("╚══════════════════════════════════════════════════════════════╝");
  console.log(`  Node ID : ${process.env["VERIFACT_NODE_ID"] ?? "node_local_ts_01"}`);
  console.log(`  Port    : ${PORT}`);
  console.log(`  OpenAI  : ${process.env["OPENAI_API_KEY"] ? "✓ configured" : "⚠ NOT SET"}`);
  console.log(`  Anthropic: ${process.env["ANTHROPIC_API_KEY"] ? "✓ configured" : "⚠ NOT SET"}`);
  console.log(`  Firecrawl: ${process.env["FIRECRAWL_API_KEY"] ? "✓ configured" : "○ not set (using stubs)"}`);
  console.log("");
  console.log(`  POST /internal/pipeline   — Go gateway dispatch endpoint`);
  console.log(`  POST /debug/verify        — Direct debug endpoint (dev only)`);
  console.log(`  GET  /health              — Liveness probe`);
  console.log("");
});
