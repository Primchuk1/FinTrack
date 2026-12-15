
import express from "express";
import cors from "cors";

import authRoutes from "./routes/auth.routes.js";
import { errorHandler } from "./middleware/error.middleware.js";
import { requireTrustedOrigin } from "./middleware/auth.middleware.js";

const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173", credentials: true }));
app.use(requireTrustedOrigin);
app.use(express.json({ limit: "16kb" }));
app.use("/api/auth", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });

app.use("/api/auth", authRoutes);

app.use(errorHandler);

export default app;
