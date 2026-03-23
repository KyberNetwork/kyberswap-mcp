# KyberSwap MCP Server

An MCP (Model Context Protocol) server that exposes KyberSwap trading, liquidity, and order-management flows as 12 tools for LLM agents.

The server currently includes:
- Read-only market and portfolio tools
- Swap build and execution flows
- Zap-in and zap-out flows for liquidity management
- Limit-order creation and cancellation flows

## Tool Overview

### Read-only tools
| Tool | Description |
|------|-------------|
| `get-quote` | Quote a swap with route details, gas, price impact, and trade economics |
| `token-info` | Resolve token metadata, USD price, verification status, and honeypot/FOT checks |
| `get-pool-info` | Inspect pools by address or token pair, with TVL, APR, volume, and fee data |
| `order-manager` | Query open, filled, cancelled, or expired limit orders for a wallet |
| `position-manager` | Query concentrated-liquidity positions, value, fees, and APR for a wallet |

### Build tools
| Tool | Description |
|------|-------------|
| `swap-build` | Build calldata for a swap without broadcasting |
| `zap` | Build calldata for `zap in` or `zap out` without broadcasting |

### Execute tools
| Tool | Description |
|------|-------------|
| `swap-execute` | Execute a pre-built swap transaction |
| `swap-execute-fast` | Quote, build, approve, simulate, and execute a swap in one call |
| `zap-fast` | Build, approve, simulate, and execute `zap in` or `zap out` in one call |

### Limit-order tools
| Tool | Description |
|------|-------------|
| `limit-order` | Create, cancel, or hard-cancel KyberSwap limit orders |
| `limit-order-fast` | Create and sign a gasless limit order in one call |

## Supported Chains

The chain registry currently includes 18 EVM chains:

- `ethereum`
- `bsc`
- `arbitrum`
- `polygon`
- `optimism`
- `base`
- `avalanche`
- `linea`
- `mantle`
- `sonic`
- `berachain`
- `ronin`
- `unichain`
- `hyperevm`
- `plasma`
- `etherlink`
- `monad`
- `megaeth`


## Installation

### Requirements

- Node.js 18+
- npm

### Install and build

```bash
npm install
npm run build
```

### Run locally

```bash
npm run dev
```

Or run the built server:

```bash
npm start
```

## Wallet Configuration

Execution tools require a wallet. Read-only tools do not.

The server supports:
- Raw private key
- Foundry keystore
- Config discovery from local Claude/Codex settings files

### Environment variables

Supported environment keys:

```bash
export PRIVATE_KEY=0x...
```

or

```bash
export KYBERSWAP_PRIVATE_KEY=0x...
```

Foundry keystore:

```bash
export KEYSTORE_PATH=/home/user/.foundry/keystores/["yourKeyStoreName"]
export KEYSTORE_PASSWORD=yourpassword
```

or

```bash
export KYBERSWAP_KEYSTORE_PATH=/home/user/.foundry/keystores/["yourKeyStoreName"]
export KYBERSWAP_KEYSTORE_PASSWORD=yourpassword
```

### Supported config-file discovery

If environment variables are not set, the server also searches upward from the current working directory and in `$HOME` for:

- `.claude/settings.local.json`
- `.claude/settings.json`
- `.codex/config.toml`

Environment variables win over settings files.


## Usage

### Claude Desktop

```json
{
  "mcpServers": {
    "kyberswap": {
      "command": "node",
      "args": ["/path/to/kyberswap-mcp-server/dist/index.js"],
      "env": {
        "KYBERSWAP_PRIVATE_KEY": "0x..."
      }
    }
  }
}
```

With Foundry keystore:

```json
{
  "mcpServers": {
    "kyberswap": {
      "command": "node",
      "args": ["/path/to/kyberswap-mcp-server/dist/index.js"],
      "env": {
        "KEYSTORE_PATH": "/home/user/.foundry/keystores/mykey",
        "KEYSTORE_PASSWORD": "yourpassword"
      }
    }
  }
}
```
```

```

## Key Tool Notes

### `get-pool-info`

Useful for discovery before zapping.

- Supports `poolAddress`
- Supports pair search with `tokenIn`/`tokenOut` or `token0`/`token1`
- Supports `dex`
- Supports sorting by `tvl`, `volume`, `apr`, or `earnFee`

### `swap-build`, `swap-execute` or `swap-execute-fast`

These tools:
- Resolve token symbols or addresses
- Apply token safety checks
- Use smart slippage defaults when omitted
- Handle ERC-20 approval where needed
- Simulate before broadcasting in execute flows

### `zap`

The `zap` build tool supports both directions through `action`:

- `action: "in"` for adding liquidity
- `action: "out"` for removing liquidity from an existing position into a chosen token

For `zap in`, common inputs are:
- `tokenIn`
- `amountIn`
- `pool`
- one range mode: `tickLower/tickUpper`, `fullRange`, `priceLower/priceUpper`, or `positionId`

For `zap out`, common inputs are:
- `positionId`
- `pool`
- `tokenOut`
- optional `liquidityOut`
- optional `burnNft`

The tool returns reviewable calldata and does not execute on-chain.

### `zap-fast`

`zap-fast` now supports both:
- `action: "in"`
- `action: "out"`

For supported V4-style/NFT-managed pools, the fast zap-out path can automatically send `setApprovalForAll(...)` on the position manager before execution if the zap router is not yet authorized.

Fast execution flows also:
- check balances where relevant
- simulate before broadcasting
- return approval transaction hashes when approvals were needed

## Common Examples

### Quote a swap

`Get me a quote on Ethereum to swap 1 ETH to USDC.`

### Build a swap

`Build a swap on Arbitrum from 0.1 ETH to USDC, but do not execute it.`

### Execute a swap

`Swap 0.05 ETH to USDC on Base and execute it immediately.`

### Inspect pools before zapping

`Show me the top USDT/WBNB pools on BSC sorted by TVL.`

### Build a zap-in

`Build a zap-in on Ethereum using 1000 USDC into pool 0x... with full range, but do not execute it.`

### Build a zap-out

`Build a zap-out on BSC for position 12345 in pool 0x..., withdraw everything into USDT`

### Execute a zap-out

`Zap out immediately on BSC from Uniswap V4 pool 0x... for position 12345 into USDT, withdraw all liquidity, and burn the NFT.`

### Create a limit order

`Create a limit order on Ethereum to sell 1000 USDC for 0.5 WETH.`

### Query positions

`Show my liquidity positions on Ethereum for wallet 0xYourWallet....`

## Development Notes

- The runtime entrypoint is `dist/index.js`.
- `npm run build` compiles TypeScript to `dist/`.
- `npm run dev` runs the server directly from `src/index.ts` via `tsx`.
- The repo is `type: "module"` and uses Node ESM.
