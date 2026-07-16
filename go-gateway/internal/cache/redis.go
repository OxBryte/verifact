package cache

import (
	"context"
	"crypto/sha256"
	"fmt"
	"time"

	"github.com/go-redis/redis/v8"
)

// ClaimCache wraps a Redis client with TTL-aware claim deduplication logic.
// The cache key is SHA-256(claim_raw) to handle exact-duplicate claim lookups
// without exposing raw claim text as a Redis key.
type ClaimCache struct {
	client *redis.Client
	ttl    time.Duration
}

// New creates a new ClaimCache connected to the given Redis address.
func New(addr string, ttlSeconds int) *ClaimCache {
	rdb := redis.NewClient(&redis.Options{
		Addr:         addr,
		PoolSize:     20,
		MinIdleConns: 5,
		DialTimeout:  2 * time.Second,
		ReadTimeout:  1 * time.Second,
		WriteTimeout: 1 * time.Second,
	})
	return &ClaimCache{
		client: rdb,
		ttl:    time.Duration(ttlSeconds) * time.Second,
	}
}

// Ping checks Redis connectivity at startup.
func (c *ClaimCache) Ping(ctx context.Context) error {
	return c.client.Ping(ctx).Err()
}

// Get retrieves a cached verdict JSON by claim text.
// Returns ("", false) on cache miss or error.
func (c *ClaimCache) Get(ctx context.Context, claimRaw string) (string, bool) {
	key := claimKey(claimRaw)
	val, err := c.client.Get(ctx, key).Result()
	if err == redis.Nil {
		return "", false // cache miss — normal path
	}
	if err != nil {
		// Redis error: log and treat as miss to avoid blocking the pipeline
		fmt.Printf("[CACHE] Redis GET error for key %s: %v\n", key, err)
		return "", false
	}
	return val, true
}

// Set stores a verdict JSON string with the configured TTL.
func (c *ClaimCache) Set(ctx context.Context, claimRaw string, verdictJSON string) {
	key := claimKey(claimRaw)
	if err := c.client.Set(ctx, key, verdictJSON, c.ttl).Err(); err != nil {
		fmt.Printf("[CACHE] Redis SET error for key %s: %v\n", key, err)
	}
}

// Delete removes a cached entry — used when force_fresh_fetch is requested.
func (c *ClaimCache) Delete(ctx context.Context, claimRaw string) {
	key := claimKey(claimRaw)
	c.client.Del(ctx, key)
}

// claimKey returns a deterministic Redis key from the raw claim text.
// Using SHA-256 prevents key-length issues and avoids storing PII in Redis keyspace.
func claimKey(claimRaw string) string {
	hash := sha256.Sum256([]byte(claimRaw))
	return fmt.Sprintf("verifact:claim:%x", hash)
}
