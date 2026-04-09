#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { registerGetQuote } from "./tools/get-quote.js";
import { registerTokenInfo } from "./tools/token-info.js";
import { registerGetPoolInfo } from "./tools/get-pool-info.js";
import { registerOrderManager } from "./tools/order-manager.js";
import { registerPositionManager } from "./tools/position-manager.js";
import { registerSwapBuild } from "./tools/swap-build.js";
import { registerSwapSimulate } from "./tools/swap-simulate.js";
import { registerSwapStatus } from "./tools/swap-status.js";
import { registerSwapExecute } from "./tools/swap-execute.js";
import { registerSwapExecuteFast } from "./tools/swap-execute-fast.js";
import { registerZap } from "./tools/zap.js";
import { registerZapFast } from "./tools/zap-fast.js";
import { registerLimitOrder } from "./tools/limit-order.js";
import { registerLimitOrderFast } from "./tools/limit-order-fast.js";

const server = new McpServer({
  name: "kyberswap-mcp-server",
  version: "1.0.0",
});

// Read-only tools
registerGetQuote(server);
registerTokenInfo(server);
registerGetPoolInfo(server);
registerOrderManager(server);
registerPositionManager(server);

// Build tools
registerSwapBuild(server);
registerZap(server);

// Verify tools (read-only, no wallet needed)
registerSwapSimulate(server);
registerSwapStatus(server);

// Execute tools
registerSwapExecute(server);
registerSwapExecuteFast(server);
registerZapFast(server);

// Limit order tools
registerLimitOrder(server);
registerLimitOrderFast(server);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
