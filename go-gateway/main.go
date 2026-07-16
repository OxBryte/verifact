package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/joho/godotenv"
	"github.com/verifact/gateway/internal/cache"
	"github.com/verifact/gateway/internal/gateway"
	"github.com/verifact/gateway/internal/ipc"
	"github.com/verifact/gateway/internal/signing"
)

func main() {
	// ─── Load environment ─────────────────────────────────────────────────────
	// .env is optional in production (env vars may be injected by the host)
	if err := godotenv.Load("../.env"); err != nil {
		fmt.Println("[MAIN] No .env file found — reading from environment")
	}

	port := getEnv("GO_PORT", "8080")
	redisAddr := getEnv("REDIS_ADDR", "localhost:6379")
	nodeID := getEnv("VERIFACT_NODE_ID", "node_local_dev_01")
	redisTTL := getEnvInt("REDIS_CLAIM_TTL_SECONDS", 300)

	fmt.Println("╔══════════════════════════════════════════════════════════════╗")
	fmt.Println("║           VeriFact Protocol — Go Core Gateway v1.0          ║")
	fmt.Println("╚══════════════════════════════════════════════════════════════╝")
	fmt.Printf("  Node ID : %s\n", nodeID)
	fmt.Printf("  Port    : %s\n", port)
	fmt.Printf("  Redis   : %s (TTL: %ds)\n\n", redisAddr, redisTTL)

	// ─── Boot: Ed25519 signing node ───────────────────────────────────────────
	signingNode, err := signing.LoadOrCreate(nodeID)
	if err != nil {
		log.Fatalf("[MAIN] Failed to initialise signing node: %v", err)
	}
	fmt.Printf("[MAIN] ✓ Signing node ready — public key: %s\n", signingNode.PublicKeyHex())

	// ─── Boot: Redis claim cache ──────────────────────────────────────────────
	claimCache := cache.New(redisAddr, redisTTL)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := claimCache.Ping(ctx); err != nil {
		log.Fatalf("[MAIN] Redis unavailable at %s — start Redis first (docker compose up -d): %v", redisAddr, err)
	}
	fmt.Printf("[MAIN] ✓ Redis connected at %s\n", redisAddr)

	// ─── Boot: IPC dispatcher ─────────────────────────────────────────────────
	dispatcher := ipc.New()
	fmt.Printf("[MAIN] ✓ IPC dispatcher ready → %s\n", getEnv("TS_ENGINE_URL", "http://localhost:3001"))

	// ─── Route registration ───────────────────────────────────────────────────
	handler := gateway.NewHandler(claimCache, dispatcher)

	mux := http.NewServeMux()
	mux.HandleFunc("/api/v1/verify", handler.HandleVerify)
	mux.HandleFunc("/health", gateway.HandleHealth)

	// Serve swagger.json specification file
	mux.HandleFunc("/swagger.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		http.ServeFile(w, r, "swagger.json")
	})

	// Serve self-contained dark-themed Swagger UI documentation
	mux.HandleFunc("/docs", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		w.Write([]byte(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>VeriFact Protocol API Docs</title>
  <link rel="stylesheet" type="text/css" href="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.9.0/swagger-ui.css" />
  <link rel="icon" type="image/png" href="https://web3.okx.com/cdn/assets/imgs/677/F0367E2A21CC4FCAB7C24991E1947318.png" />
  <style>
    html { box-sizing: border-box; overflow-y: scroll; }
    *, *:before, *:after { box-sizing: inherit; }
    body { margin: 0; background-color: #121212; color: #fff; font-family: sans-serif; }
    
    /* Elegant Dark Mode override for Swagger UI */
    .swagger-ui { filter: invert(0.9) hue-rotate(180deg); }
    .swagger-ui .topbar { display: none; } /* Hide default topbar */
    .swagger-ui .info { margin: 30px 0; }
    .swagger-ui .info .title { color: #000; font-weight: bold; }
    .swagger-ui .scheme-container { background: #fafafa; border: 1px solid #e0e0e0; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.9.0/swagger-ui-bundle.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.9.0/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function() {
      window.ui = SwaggerUIBundle({
        url: "/swagger.json",
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIStandalonePreset
        ],
        plugins: [
          SwaggerUIBundle.plugins.DownloadUrl
        ],
        layout: "BaseLayout"
      });
    };
  </script>
</body>
</html>`))
	})

	// ─── HTTP server with graceful shutdown ───────────────────────────────────
	server := &http.Server{
		Addr:         ":" + port,
		Handler:      mux,
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 30 * time.Second,
		IdleTimeout:  120 * time.Second,
	}

	// Start listening in a goroutine so we can intercept signals
	go func() {
		fmt.Printf("\n[MAIN] ✓ VeriFact Gateway listening on http://localhost:%s\n", port)
		fmt.Println("[MAIN]   POST /api/v1/verify   — Submit a claim for verification")
		fmt.Println("[MAIN]   GET  /docs             — Interactive Swagger API documentation")
		fmt.Println("[MAIN]   GET  /health           — Liveness probe\n")
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("[MAIN] Server error: %v", err)
		}
	}()

	// Block until OS signal
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	fmt.Println("\n[MAIN] Shutdown signal received — draining connections...")
	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer shutdownCancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Fatalf("[MAIN] Graceful shutdown failed: %v", err)
	}
	fmt.Println("[MAIN] VeriFact Gateway stopped cleanly.")
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return fallback
}
