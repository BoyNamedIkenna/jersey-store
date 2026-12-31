import type { OAuthTokenVerifier } from "@modelcontextprotocol/express";
import { OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import { supabase } from "../lib/supabase";

export const SCOPE_ADMIN = "mcp:admin"; // may connect to the admin endpoint at all
export const SCOPE_ORDERS_READ = "orders:read"; // may call tools that read orders

export const adminTokenVerifier: OAuthTokenVerifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    // Same check the website's API uses: verifies the signature and expiry.
    const { data, error } = await supabase.auth.getClaims(token);
    const claims = data?.claims;
    if (error || !claims?.sub || typeof claims.exp !== "number") {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid or expired token");
    }

    // Authorization comes from OUR database, never from what the token says about itself.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", claims.sub)
      .maybeSingle();
    if (profileError) throw profileError; // a database problem is a 500, not a 401

    const scopes = profile?.role === "admin" ? [SCOPE_ADMIN, SCOPE_ORDERS_READ] : [];

    // The SDK's own example puts the token's subject in clientId, so handlers can say who called.
    return { token, clientId: claims.sub, scopes, expiresAt: claims.exp };
  },
};