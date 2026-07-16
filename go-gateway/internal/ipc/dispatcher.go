package ipc

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"time"

	"github.com/verifact/gateway/internal/models"
)

// Dispatcher sends verified jobs from the Go gateway to the TypeScript engine
// over an internal HTTP loopback channel.
//
// ┌─────────────────────────────────────────────────────────────────────────┐
// │  gRPC UPGRADE PATH (when ready):                                        │
// │  1. Define pipeline.proto with PipelineService.RunVerification() RPC    │
// │  2. Generate Go stubs: protoc --go-grpc_out=.                           │
// │  3. Replace the HTTP client below with grpc.Dial() + stub.Invoke()      │
// │  4. Generate TS stubs: protoc --ts_grpc_out=.                           │
// │  5. Update ts-engine/src/server.ts to a @grpc/grpc-js server            │
// └─────────────────────────────────────────────────────────────────────────┘
type Dispatcher struct {
	tsEngineURL string
	client      *http.Client
}

// New creates a Dispatcher pointed at the TypeScript engine.
func New() *Dispatcher {
	url := os.Getenv("TS_ENGINE_URL")
	if url == "" {
		url = "http://localhost:3001"
	}
	return &Dispatcher{
		tsEngineURL: url,
		client: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

// Dispatch sends a DispatchPayload to the TypeScript engine's pipeline endpoint.
// Called from a goroutine — errors are logged, not returned.
func (d *Dispatcher) Dispatch(req models.VerificationRequest) {
	payload := models.DispatchPayload{
		RequestID:     req.RequestID,
		ClaimRaw:      req.ClaimRaw,
		DomainContext: req.DomainContext,
		Constraints:   req.Constraints,
		CallbackURL:   req.CallbackURL,
	}

	body, err := json.Marshal(payload)
	if err != nil {
		fmt.Printf("[IPC] Failed to marshal dispatch payload for %s: %v\n", req.RequestID, err)
		return
	}

	endpoint := d.tsEngineURL + "/internal/pipeline"
	resp, err := d.client.Post(endpoint, "application/json", bytes.NewReader(body))
	if err != nil {
		fmt.Printf("[IPC] Failed to reach TS engine for request %s: %v\n", req.RequestID, err)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusAccepted && resp.StatusCode != http.StatusOK {
		fmt.Printf("[IPC] TS engine returned unexpected status %d for request %s\n", resp.StatusCode, req.RequestID)
		return
	}

	fmt.Printf("[IPC] ✓ Request %s dispatched to TypeScript engine (%s)\n", req.RequestID, endpoint)
}
