import type { OAuthTokenVerifier } from "@modelcontextprotocol/express";
import { OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import { supabase } from "../lib/supabase";
import type { Request, RequestHandler } from "express";

export const SCOPE_ADMIN = "mcp:admin"; // may connect to the admin endpoint at all
export const SCOPE_ORDERS_READ = "orders:read"; // may call tools that read orders

// Local testing only. NEVER set this on the deployed server.
const allowSessionTokens = process.env.MCP_ALLOW_SESSION_TOKENS === "true";

export const adminTokenVerifier: OAuthTokenVerifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const { data, error } = await supabase.auth.getClaims(token);
    const claims = data?.claims;
    if (error || !claims?.sub || typeof claims.exp !== "number") {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid or expired token");
    }

    const oauthClientId = (claims as { client_id?: unknown }).client_id;

    if (process.env.MCP_DEBUG_CLAIMS === "true") {
      // Claim NAMES and the public ones only. Remove once you have seen them.
      console.log(
        "MCP token claims:",
        JSON.stringify({
          keys: Object.keys(claims).sort(),
          aud: claims.aud,
          iss: claims.iss,
          client_id: oauthClientId ?? null,
        }),
      );
    }

    // An OAuth token was issued to an app the user approved. A website session token has no client_id.
    if (typeof oauthClientId !== "string" && !allowSessionTokens) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "This endpoint only accepts OAuth access tokens issued to an MCP client");
    }

    // Authorization comes from OUR database, never from what the token says about itself.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", claims.sub)
      .maybeSingle();
    if (profileError) throw profileError;

    const scopes = profile?.role === "admin" ? [SCOPE_ADMIN, SCOPE_ORDERS_READ] : [];

    return {
      token,
      clientId: typeof oauthClientId === "string" ? oauthClientId : "website-session",
      scopes,
      expiresAt: claims.exp,
      extra: { userId: claims.sub }, // who the admin is, for the audit log
    };
  },
};

// Runs AFTER the bearer gate. It answers 403 without naming any scope: a scope in the gate's
// `requiredScopes` goes into the challenge, clients then ask Supabase for it, and Supabase
// rejects scope names it does not know.
export const requireAdmin: RequestHandler = (req, res, next) => {
  const auth = (req as Request & { auth?: AuthInfo }).auth;
  if (auth?.scopes.includes(SCOPE_ADMIN)) return next();
  res.status(403).json({ error: "forbidden", error_description: "This account is not allowed to use the admin tools." });
};