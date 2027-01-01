import { getOAuthProtectedResourceMetadataUrl, mcpAuthMetadataRouter } from "@modelcontextprotocol/express";
import type { OAuthMetadata } from "@modelcontextprotocol/server";
import type { RequestHandler } from "express";

const publicUrl = (process.env.MCP_PUBLIC_URL ?? "").replace(/\/$/, "");
if (!publicUrl) throw new Error("Set MCP_PUBLIC_URL in server/.env (for example http://localhost:4000)");

export const adminResourceUrl = new URL(`${publicUrl}/mcp-admin`);
export const adminResourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(adminResourceUrl);

// Supabase publishes its authorization server metadata here.
async function loadAuthorizationServerMetadata(): Promise<OAuthMetadata> {
  const res = await fetch(`${process.env.SUPABASE_URL}/.well-known/oauth-authorization-server/auth/v1`);
  if (!res.ok) throw new Error(`Could not load the authorization server metadata (${res.status}). Is the OAuth server enabled?`);
  return (await res.json()) as OAuthMetadata;
}

// Built on the first request for a /.well-known/ path, so the server still starts if Supabase is slow.
let router: Promise<RequestHandler> | undefined;

export const oauthMetadataMiddleware: RequestHandler = (req, res, next) => {
  if (!req.path.startsWith("/.well-known/")) return next();
  router ??= loadAuthorizationServerMetadata().then((oauthMetadata) =>
    mcpAuthMetadataRouter({ oauthMetadata, resourceServerUrl: adminResourceUrl }),
  );
  router.then((handle) => handle(req, res, next)).catch((err) => {
    router = undefined; // try again next time
    next(err);
  });
};