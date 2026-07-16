package signing

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

const (
	keyDir      = "keys"
	privKeyFile = "ed25519_private.hex"
	pubKeyFile  = "ed25519_public.hex"
)

// Node holds the Ed25519 signing identity for this VeriFact node.
type Node struct {
	ID         string
	publicKey  ed25519.PublicKey
	privateKey ed25519.PrivateKey
}

// LoadOrCreate loads existing Ed25519 keys from disk, or generates a fresh keypair.
// Keys are stored in go-gateway/keys/ (this directory is gitignored).
func LoadOrCreate(nodeID string) (*Node, error) {
	if err := os.MkdirAll(keyDir, 0700); err != nil {
		return nil, fmt.Errorf("failed to create key directory: %w", err)
	}

	privPath := filepath.Join(keyDir, privKeyFile)
	pubPath := filepath.Join(keyDir, pubKeyFile)

	// If both key files exist, load them
	if fileExists(privPath) && fileExists(pubPath) {
		privHex, err := os.ReadFile(privPath)
		if err != nil {
			return nil, fmt.Errorf("failed to read private key: %w", err)
		}
		privBytes, err := hex.DecodeString(string(privHex))
		if err != nil {
			return nil, fmt.Errorf("failed to decode private key: %w", err)
		}
		pubHex, err := os.ReadFile(pubPath)
		if err != nil {
			return nil, fmt.Errorf("failed to read public key: %w", err)
		}
		pubBytes, err := hex.DecodeString(string(pubHex))
		if err != nil {
			return nil, fmt.Errorf("failed to decode public key: %w", err)
		}
		fmt.Printf("[SIGNING] Loaded existing Ed25519 keypair for node: %s\n", nodeID)
		return &Node{
			ID:         nodeID,
			privateKey: ed25519.PrivateKey(privBytes),
			publicKey:  ed25519.PublicKey(pubBytes),
		}, nil
	}

	// Generate fresh keypair
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, fmt.Errorf("failed to generate Ed25519 keypair: %w", err)
	}

	if err := os.WriteFile(privPath, []byte(hex.EncodeToString(priv)), 0600); err != nil {
		return nil, fmt.Errorf("failed to write private key: %w", err)
	}
	if err := os.WriteFile(pubPath, []byte(hex.EncodeToString(pub)), 0644); err != nil {
		return nil, fmt.Errorf("failed to write public key: %w", err)
	}

	fmt.Printf("[SIGNING] Generated fresh Ed25519 keypair for node: %s\n", nodeID)
	fmt.Printf("[SIGNING] Public key: %s\n", hex.EncodeToString(pub))
	return &Node{
		ID:         nodeID,
		privateKey: priv,
		publicKey:  pub,
	}, nil
}

// Sign produces an Ed25519 signature over the canonical JSON of any signable payload.
// Returns a "0x"-prefixed hex signature string, consistent with the PRD attestation format.
func (n *Node) Sign(payload any) (string, error) {
	data, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("failed to marshal payload for signing: %w", err)
	}
	sig := ed25519.Sign(n.privateKey, data)
	return "0x" + hex.EncodeToString(sig), nil
}

// PublicKeyHex returns the node's Ed25519 public key as a hex string.
// Consuming agents can use this to verify the signature independently.
func (n *Node) PublicKeyHex() string {
	return hex.EncodeToString(n.publicKey)
}

func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
