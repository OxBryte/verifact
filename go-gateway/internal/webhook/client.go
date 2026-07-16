package webhook

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/verifact/gateway/internal/models"
)

// Client delivers signed VerificationResponse payloads to consuming agents.
type Client struct {
	httpClient *http.Client
}

// New creates a webhook client with a conservative timeout.
func New() *Client {
	return &Client{
		httpClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}
}

// DeliverResult posts the signed verdict to the agent's callback_url.
// Retries up to 3 times with exponential backoff on transient failures.
func (c *Client) DeliverResult(callbackURL string, result models.VerificationResponse) {
	body, err := json.Marshal(result)
	if err != nil {
		fmt.Printf("[WEBHOOK] Failed to marshal verdict for %s: %v\n", result.RequestID, err)
		return
	}

	var lastErr error
	for attempt := 1; attempt <= 3; attempt++ {
		req, err := http.NewRequest(http.MethodPost, callbackURL, bytes.NewReader(body))
		if err != nil {
			fmt.Printf("[WEBHOOK] Invalid callback URL for %s: %v\n", result.RequestID, err)
			return
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-VeriFact-Node", result.Attestation.VerifactNodeID)
		req.Header.Set("X-VeriFact-Signature", result.Attestation.Signature)
		req.Header.Set("X-VeriFact-Schema", result.Attestation.SchemaVersion)

		resp, err := c.httpClient.Do(req)
		if err != nil {
			lastErr = err
			backoff := time.Duration(attempt*attempt) * 500 * time.Millisecond
			fmt.Printf("[WEBHOOK] Attempt %d failed for %s (retrying in %v): %v\n", attempt, result.RequestID, backoff, err)
			time.Sleep(backoff)
			continue
		}
		resp.Body.Close()

		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			fmt.Printf("[WEBHOOK] ✓ Verdict delivered to %s (attempt %d, status %d)\n", callbackURL, attempt, resp.StatusCode)
			return
		}
		lastErr = fmt.Errorf("callback returned status %d", resp.StatusCode)
		time.Sleep(time.Duration(attempt) * 500 * time.Millisecond)
	}

	fmt.Printf("[WEBHOOK] ✗ All delivery attempts failed for request %s: %v\n", result.RequestID, lastErr)
}
