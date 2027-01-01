import "dotenv/config"; // must stay first so env vars exist before other modules read them
import express from "express";
import cors from "cors";
import { productsRouter } from "./routes/products";
import { leaguesRouter } from "./routes/leagues";
import { errorHandler, notFound } from "./middleware/error";
import { cartRouter } from "./routes/cart"
import { meRouter } from "./routes/me"
import { ordersRouter } from "./routes/orders";
import { paymentsRouter } from "./routes/payments";
import { webhooksRouter } from "./routes/webhooks";
import { assistantRouter } from "./routes/assistant";
import { requireBearerAuth } from "@modelcontextprotocol/express";
import { adminTokenVerifier, requireAdmin } from "./mcp/auth";
import { adminMcpHandler, publicMcpHandler } from "./mcp/server";
import { generalLimiter, mcpAdminLimiter, mcpLimiter, orderWriteLimiter, paymentLimiter } from "./middleware/rateLimit";
import { adminResourceMetadataUrl, oauthMetadataMiddleware } from "./mcp/oauthMetadata";

const app = express();
// Render sits behind a proxy. Without this, every visitor looks like the same IP and shares one rate limit.
app.set("trust proxy", 1);
app.use(cors({ origin: process.env.CLIENT_URL ?? "*" }));

app.use("/webhooks", webhooksRouter);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use(generalLimiter); // applies to everything registered below
app.use(oauthMetadataMiddleware);

app.post("/orders", orderWriteLimiter);
app.post("/orders/:reference/pay", orderWriteLimiter);
app.post("/payments/verify", paymentLimiter);

app.use("/products", productsRouter);
app.use("/leagues", leaguesRouter);
app.use("/cart", cartRouter);
app.use("/me", meRouter);
app.use("/orders", ordersRouter);
app.use("/payments", paymentsRouter);
app.use("/assistant", assistantRouter);

const adminGate = requireBearerAuth({
  verifier: adminTokenVerifier,
  resourceMetadataUrl: adminResourceMetadataUrl, // no requiredScopes: requireAdmin does the admin check
});


app.all("/mcp", mcpLimiter, (req, res) => void publicMcpHandler(req, res, req.body));
app.all("/mcp-admin", mcpAdminLimiter, adminGate, requireAdmin, (req, res) => void adminMcpHandler(req, res, req.body));
// Order matters: these two must come after every route.
app.use(notFound);
app.use(errorHandler);

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => console.log(`API listening on ${port}`));