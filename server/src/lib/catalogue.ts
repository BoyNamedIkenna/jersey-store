import { supabase } from "./supabase";

export interface Catalogue {
  leagues: { slug: string; name: string; sport: string }[];
  teams: { slug: string; name: string; leagueSlug: string }[];
}

let cache: { at: number; value: Catalogue } | null = null;

// The real league and team slugs, cached for ten minutes.
export async function getCatalogue(): Promise<Catalogue> {
  if (cache && Date.now() - cache.at < 10 * 60 * 1000) return cache.value;

  const [leagues, teams] = await Promise.all([
    supabase.from("leagues").select("slug, name, sport").order("name"),
    supabase.from("teams").select("slug, name, leagues!inner(slug)").order("name"),
  ]);
  if (leagues.error) throw leagues.error;
  if (teams.error) throw teams.error;

  const value: Catalogue = {
    leagues: (leagues.data ?? []) as Catalogue["leagues"],
    teams: ((teams.data ?? []) as any[]).map((t) => ({ slug: t.slug, name: t.name, leagueSlug: t.leagues.slug })),
  };
  cache = { at: Date.now(), value };
  return value;
}