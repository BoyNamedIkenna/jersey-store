import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { getCatalogue } from "../../lib/catalogue";
import { COLOR_FAMILIES } from "../../lib/color";
import { fetchProductDetails, searchProducts, type SearchFilters } from "../../lib/search";

const inputSchema = z.object({
  query: z
    .string()
    .max(200)
    .optional()
    .describe(
      "Only the vague part of the request, such as 'retro look' or 'good gift'. Do NOT put team names, colours, sizes, kits or prices here: the search index does not understand them, so use the fields below.",
    ),
  sport: z.enum(["football", "basketball", "baseball"]).optional(),
  league: z.string().optional().describe("League slug, for example 'premier-league'. An unknown slug returns the valid ones."),
  teams: z.array(z.string()).max(10).optional().describe("Team slugs, for example ['arsenal', 'liverpool']. Several means any of them."),
  kit: z.enum(["home", "away", "third"]).optional(),
  color: z
    .enum(COLOR_FAMILIES)
    .optional()
    .describe("The jersey's main colour. Maroon and crimson are red, navy and sky blue are blue, gold is yellow."),
  minPriceNaira: z.number().int().positive().optional().describe("Inclusive. 'At least 70k' is 70000. 'Over 70k' is 70001."),
  maxPriceNaira: z.number().int().positive().optional().describe("Inclusive. 'Up to 70k' is 70000. 'Under 70k' is 69999."),
  size: z.enum(["S", "M", "L", "XL", "XXL"]).optional().describe("Only returns jerseys that have this size in stock."),
  limit: z.number().int().min(1).max(12).optional().describe("How many results to return. Default 6."),
});

const outputSchema = z.object({
  count: z.number().int(),
  products: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      team: z.string(),
      league: z.string(),
      sport: z.string(),
      kit: z.string(),
      season: z.string(),
      priceNaira: z.number(),
      sizesInStock: z.array(z.string()),
      url: z.string().optional(),
    }),
  ),
});

function fail(text: string) {
  return { isError: true as const, content: [{ type: "text" as const, text }] };
}

export function registerSearchProducts(server: McpServer) {
  server.registerTool(
    "search_products",
    {
      title: "Search jerseys",
      description:
        "Search the Jersey Store catalogue. Every filter is exact and optional; results are the best matches (at most 12), not the whole catalogue, so never claim something is the cheapest or the only one unless fewer results than the limit came back. Prices are in naira.",
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const catalogue = await getCatalogue();

      const leagueSlugs = catalogue.leagues.map((l) => l.slug);
      const teamSlugs = catalogue.teams.map((t) => t.slug);
      const badTeams = (args.teams ?? []).filter((t) => !teamSlugs.includes(t));
      const badLeague = args.league && !leagueSlugs.includes(args.league) ? args.league : null;
      if (badLeague || badTeams.length > 0) {
        return fail(
          `Unknown ${badLeague ? `league '${badLeague}'` : ""}${badLeague && badTeams.length ? " and " : ""}${
            badTeams.length ? `team(s) ${badTeams.map((t) => `'${t}'`).join(", ")}` : ""
          }. Valid league slugs: ${leagueSlugs.join(", ")}. Valid team slugs: ${teamSlugs.join(", ")}.`,
        );
      }
      if (args.minPriceNaira && args.maxPriceNaira && args.minPriceNaira > args.maxPriceNaira) {
        return fail("minPriceNaira is higher than maxPriceNaira, so nothing can match.");
      }

      const filters: SearchFilters = {
        sport: args.sport,
        league: args.league,
        teams: args.teams?.length ? args.teams : undefined,
        kit: args.kit,
        color: args.color,
        size: args.size,
        minPriceKobo: args.minPriceNaira ? args.minPriceNaira * 100 : undefined,
        maxPriceKobo: args.maxPriceNaira ? args.maxPriceNaira * 100 : undefined,
      };

      const hits = await searchProducts(args.query ?? "", filters, args.limit ?? 6);
      const details = await fetchProductDetails(hits.map((h) => h.id));

      const clientUrl = process.env.CLIENT_URL;
      const products = details.map((p) => ({
        slug: p.slug,
        name: p.name,
        team: p.team.name,
        league: p.league.name,
        sport: p.sport,
        kit: p.kit,
        season: p.season,
        priceNaira: p.priceKobo / 100,
        sizesInStock: p.sizesInStock,
        ...(clientUrl ? { url: `${clientUrl}/products/${p.slug}` } : {}),
      }));

      const text =
        products.length === 0
          ? "No products matched. Try relaxing one filter, usually price, size or colour."
          : products
              .map((p) => `${p.name} | ₦${p.priceNaira.toLocaleString("en-NG")} | sizes in stock: ${p.sizesInStock.join(", ")} | ${p.slug}`)
              .join("\n");

      return { content: [{ type: "text" as const, text }], structuredContent: { count: products.length, products } };
    },
  );
}