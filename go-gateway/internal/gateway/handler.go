package gateway

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/verifact/gateway/internal/cache"
	"github.com/verifact/gateway/internal/ipc"
	"github.com/verifact/gateway/internal/models"
	"github.com/verifact/gateway/internal/payment"
)

// Handler orchestrates the full request lifecycle for POST /api/v1/verify.
type Handler struct {
	cache      *cache.ClaimCache
	dispatcher *ipc.Dispatcher
}

// NewHandler wires up all dependencies and returns a ready handler.
func NewHandler(claimCache *cache.ClaimCache, dispatcher *ipc.Dispatcher) *Handler {
	return &Handler{
		cache:      claimCache,
		dispatcher: dispatcher,
	}
}

// HandleVerify is the primary ingress endpoint.
//
// Lifecycle:
//  1. Parse & validate request payload
//  2. Validate payment escrow (format + amount guards)
//  3. Check Redis claim cache — serve HIT immediately if found
//  4. Honour force_fresh_fetch by evicting the cache entry if requested
//  5. Dispatch job to TypeScript engine asynchronously (goroutine)
//  6. Return 202 Accepted immediately — result arrives via callback_url
func (h *Handler) HandleVerify(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed — use POST")
		return
	}

	// ─── 1. Parse request ────────────────────────────────────────────────────
	var req models.VerificationRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed JSON payload: "+err.Error())
		return
	}

	if req.RequestID == "" || req.ClaimRaw == "" {
		writeError(w, http.StatusBadRequest, "request_id and claim_raw are required")
		return
	}

	if req.CallbackURL == "" {
		writeError(w, http.StatusBadRequest, "callback_url is required for async result delivery")
		return
	}

	fmt.Printf("[GATEWAY] ─── Received request %s from agent %s\n", req.RequestID, req.ClientAgentID)

	// ─── 2. Payment validation ────────────────────────────────────────────────
	ok, reason := payment.ValidateEscrow(req.Payment)
	if !ok {
		writeError(w, http.StatusPaymentRequired, "payment validation failed: "+reason)
		return
	}
	fmt.Printf("[GATEWAY] ✓ Payment validated for request %s\n", req.RequestID)

	ctx := context.Background()

	// ─── 3. Cache lookup ──────────────────────────────────────────────────────
	// If force_fresh_fetch is set, evict the existing cache entry first
	if req.Constraints.ForceFreshFetch {
		h.cache.Delete(ctx, req.ClaimRaw)
		fmt.Printf("[GATEWAY] Cache evicted (force_fresh_fetch) for request %s\n", req.RequestID)
	} else {
		if cachedVerdict, hit := h.cache.Get(ctx, req.ClaimRaw); hit {
			fmt.Printf("[GATEWAY] Cache HIT for request %s\n", req.RequestID)
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("X-Cache", "HIT")
			w.Header().Set("X-Request-ID", req.RequestID)
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(cachedVerdict))
			return
		}
	}

	// ─── 4. Dispatch to TypeScript engine (async) ─────────────────────────────
	go h.dispatcher.Dispatch(req)
	fmt.Printf("[GATEWAY] ✓ Request %s dispatched to TS engine\n", req.RequestID)

	// ─── 5. Immediate 202 acknowledgement ────────────────────────────────────
	estimated := "3000"
	if req.Constraints.MaxLatencyMs > 0 {
		estimated = fmt.Sprintf("%d", req.Constraints.MaxLatencyMs)
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Cache", "MISS")
	w.Header().Set("X-Request-ID", req.RequestID)
	w.WriteHeader(http.StatusAccepted)
	json.NewEncoder(w).Encode(models.AcceptedResponse{
		Status:      "processing",
		RequestID:   req.RequestID,
		EstimatedMs: estimated,
	})
}

// HandleHealth returns service liveness status for load-balancer probes.
func HandleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"status":    "ok",
		"service":   "verifact-go-gateway",
		"timestamp": time.Now().UTC().Format(time.RFC3339),
	})
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{
		"error":  message,
		"status": http.StatusText(status),
	})
}
