import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { fetchMe } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/store/auth";

interface ConsentDetails {
  authorization_id: string;
  client: { name: string };
  redirect_uri: string;
  scope?: string;
}

function redirectTarget(uri: string) {
  try {
    return new URL(uri).host || uri;
  } catch {
    return uri;
  }
}

export default function OAuthConsentPage() {
  const [params] = useSearchParams();
  const authorizationId = params.get("authorization_id");
  const navigate = useNavigate();
  const session = useAuth((s) => s.session);
  const authLoading = useAuth((s) => s.loading);

  const [details, setDetails] = useState<ConsentDetails | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const userId = session?.user.id;

  useEffect(() => {
    if (authLoading || !authorizationId) return;

    // Not signed in: go and sign in, then come back to this exact request.
    if (!session) {
      const back = `/oauth/consent?authorization_id=${authorizationId}`;
      navigate(`/login?next=${encodeURIComponent(back)}`, { replace: true });
      return;
    }

    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (cancelled) return;
      if (error || !data) {
        setError(error?.message ?? "This authorization request is invalid or has expired.");
        return;
      }
      // Already approved before: Supabase hands back the redirect instead of asking again.
      if (!("authorization_id" in data)) {
        window.location.href = (data as { redirect_url: string }).redirect_url;
        return;
      }
      setDetails(data as ConsentDetails);
      try {
        setIsAdmin((await fetchMe(session.access_token)).role === "admin");
      } catch {
        /* the admin warning is optional */
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, authorizationId, userId]);

  async function decide(approve: boolean) {
    if (!authorizationId || busy) return;
    setBusy(true);
    const { data, error } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorizationId)
      : await supabase.auth.oauth.denyAuthorization(authorizationId);
    if (error || !data) {
      setError(error?.message ?? "Could not complete the request.");
      setBusy(false);
      return;
    }
    window.location.href = data.redirect_url;
  }

  if (!authorizationId) return <p className="p-6">Missing authorization request.</p>;
  if (error) {
    return (
      <main className="mx-auto max-w-md space-y-3 p-6">
        <p role="alert" className="text-destructive">{error}</p>
        <Link to="/" className="underline">Back to the store</Link>
      </main>
    );
  }
  if (!details) return <p className="p-6 text-muted-foreground">Loading…</p>;

  const scopes = (details.scope ?? "").split(" ").filter(Boolean);

  return (
    <main className="mx-auto max-w-md space-y-5 p-6">
      <h1 className="text-xl font-semibold">Connect “{details.client.name}”?</h1>
      <p className="text-sm text-muted-foreground">
        This app asked to act as you ({session?.user.email}) through the Jersey Store's MCP tools.
      </p>

      <dl className="space-y-2 rounded-lg border p-4 text-sm">
        <div>
          <dt className="text-muted-foreground">App name</dt>
          <dd>{details.client.name}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">It will send you back to</dt>
          <dd className="font-medium">{redirectTarget(details.redirect_uri)}</dd>
        </div>
        {scopes.length > 0 && (
          <div>
            <dt className="text-muted-foreground">Requested permissions</dt>
            <dd>{scopes.join(", ")}</dd>
          </div>
        )}
      </dl>

      {isAdmin && (
        <p role="alert" className="rounded-lg border border-destructive/50 p-3 text-sm text-destructive">
          Your account is an administrator. Approving lets this app look up customer orders.
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        Anyone can register an app under any name. Approve only if you started this connection yourself.
      </p>

      <div className="flex gap-2">
        <Button onClick={() => decide(true)} disabled={busy}>Approve</Button>
        <Button variant="outline" onClick={() => decide(false)} disabled={busy}>Deny</Button>
      </div>
    </main>
  );
}