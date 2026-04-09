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
import { registerZap } from "./tools/zap.js";
import { registerLimitOrderBuild } from "./tools/limit-order-build.js";
import { registerLimitOrderSubmit } from "./tools/limit-order-submit.js";
import { registerLimitOrderCancelBuild } from "./tools/limit-order-cancel-build.js";
import { registerLimitOrderCancelSubmit } from "./tools/limit-order-cancel-submit.js";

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

// Limit order tools (build → sign externally → submit)
registerLimitOrderBuild(server);
registerLimitOrderSubmit(server);
registerLimitOrderCancelBuild(server);
registerLimitOrderCancelSubmit(server);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
