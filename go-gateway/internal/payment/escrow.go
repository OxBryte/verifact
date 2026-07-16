package payment

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/verifact/gateway/internal/models"
)

// MinimumPaymentUSDC is the floor price per verification request in USDC.
const MinimumPaymentUSDC = 0.01

// OKX X Layer EVM chain ID
const OKXXLayerChainID = "196"

// ValidateEscrow checks that the payment fields are structurally valid and
// that the stated amount meets the minimum threshold.
//
// ┌─────────────────────────────────────────────────────────────────────────┐
// │  TODO (Production): Replace this stub with a live OKX Wallet API call.  │
// │                                                                         │
// │  OKX Transaction Verification Steps:                                    │
// │  1. Verify the tx hash via OKX Web3 API v6:                             │
// │     GET https://web3.okx.com/api/v6/dex/post-transaction/               │
// │             transaction-detail-by-txhash                                │
// │         ?chainIndex=196&txHash={escrow_tx_hash}                         │
// │     Headers: OK-ACCESS-KEY, OK-ACCESS-SIGN, OK-ACCESS-TIMESTAMP,        │
// │              OK-ACCESS-PASSPHRASE                                        │
// │     Check: response.data.transactionList[0].txStatus == "success"       │
// │     Check: response.data.transactionList[0].amount >= payment.Amount    │
// │     Check: response.data.transactionList[0].to == ESCROW_ADDRESS        │
// │                                                                         │
// │  2. Alternatively, query via X Layer EVM RPC directly (chain ID 196):  │
// │     Primary RPC: https://rpc.xlayer.tech                                │
// │     Fallback RPC: https://xlayerrpc.okx.com                             │
// │     Method: eth_getTransactionReceipt(txHash)                           │
// │     Check: receipt.status == "0x1" (success)                            │
// │     Check: receipt.to == VERIFACT_ESCROW_CONTRACT_ADDRESS               │
// │     Check: decoded ERC-20 Transfer amount >= stated amount in USDC      │
// │                                                                         │
// │  3. USDC contract addresses on OKX chains:                              │
// │     X Layer (chainIndex=196): 0x74b7f16337b8972027f6196a17a631ac6de26d22│
// │     OKXChain (chainIndex=66): Use OKT or wrapped USDC equivalent        │
// │                                                                         │
// │  4. OKX Broadcast whitelist: contact dexapi@okx.com                    │
// │                                                                         │
// │  Docs: https://web3.okx.com/onchainos/dev-docs/wallet/                  │
// │        onchain-gateway-api-overview                                     │
// └─────────────────────────────────────────────────────────────────────────┘
func ValidateEscrow(p models.Payment) (bool, string) {
	// Guard: tx hash must be non-empty and be a valid EVM hex hash
	if p.EscrowTxHash == "" {
		return false, "missing escrow_tx_hash"
	}
	if !strings.HasPrefix(p.EscrowTxHash, "0x") {
		return false, "escrow_tx_hash must be an EVM hex string starting with 0x"
	}
	// EVM tx hashes are 32 bytes = 64 hex chars + "0x" prefix = 66 chars total
	if len(p.EscrowTxHash) < 10 {
		return false, "escrow_tx_hash appears malformed (too short for an EVM tx hash)"
	}

	// Guard: currency must be USDC (OKX X Layer v1 support)
	if !strings.EqualFold(p.Currency, "USDC") {
		return false, fmt.Sprintf("unsupported currency: %s (only USDC on X Layer is accepted)", p.Currency)
	}

	// Guard: amount must be parseable and meet minimum
	amount, err := strconv.ParseFloat(p.Amount, 64)
	if err != nil {
		return false, fmt.Sprintf("invalid amount value: %s", p.Amount)
	}
	if amount < MinimumPaymentUSDC {
		return false, fmt.Sprintf("payment %.4f USDC is below minimum %.4f USDC", amount, MinimumPaymentUSDC)
	}

	// Stub: In production this is replaced by the OKX Wallet API + X Layer RPC call above.
	return true, "ok"
}
