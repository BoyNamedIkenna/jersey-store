import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { registerSearchProducts } from "./tools/searchProducts";

// Runs once per HTTP request, so keep it cheap and keep nothing about a "connection" in here.
function buildServer() {
  const server = new McpServer({ name: "jersey-store", version: "1.0.0" }, { maxToolInputElements: 200 });
  registerSearchProducts(server);
  return server;
}

export const mcpNodeHandler = toNodeHandler(createMcpHandler(buildServer));