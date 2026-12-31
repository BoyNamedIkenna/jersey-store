import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { registerLookupOrder } from "./tools/lookupOrder";
import { registerSearchProducts } from "./tools/searchProducts";

// Both factories run once per HTTP request, so keep them cheap and stateless.
function buildPublicServer() {
  const server = new McpServer({ name: "jersey-store", version: "1.0.0" }, { maxToolInputElements: 200 });
  registerSearchProducts(server);
  return server;
}

function buildAdminServer() {
  const server = new McpServer({ name: "jersey-store-admin", version: "1.0.0" }, { maxToolInputElements: 200 });
  registerLookupOrder(server);
  return server;
}

export const publicMcpHandler = toNodeHandler(createMcpHandler(buildPublicServer));
export const adminMcpHandler = toNodeHandler(createMcpHandler(buildAdminServer));