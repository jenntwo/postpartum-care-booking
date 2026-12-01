import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createHash, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { ZodError } from "zod";
import { actionSchema, HttpError, listSlots, perform } from "./booking.js";
type Options = {
  adminPassword: string;
  origins: string[];
  production?: boolean;
  trustProxyHops?: number;
};
export function createApp(pool: Pool, options: Options) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", options.trustProxyHops || false);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            "https://fonts.googleapis.com",
          ],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          upgradeInsecureRequests: options.production ? [] : null,
        },
      },
      strictTransportSecurity: options.production ? undefined : false,
    }),
  );
  app.use(express.json({ limit: "16kb" }));
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  const expected = createHash("sha256")
    .update(`Bearer ${options.adminPassword}`)
    .digest();
  const authorized = (header: string | undefined) =>
    timingSafeEqual(
      expected,
      createHash("sha256")
        .update(header || "")
        .digest(),
    );
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "密码尝试过多，请稍后重试" },
  });
  const bookingLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "预约请求过于频繁，请稍后重试" },
  });
  app.get("/api/health", async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ ok: true });
  });
  app.get("/api/booking", loginLimit, async (req, res) => {
    const admin = Object.hasOwn(req.query, "admin");
    if (admin && !authorized(req.headers.authorization))
      throw new HttpError(401, "管理密码不正确");
    res.json({ slots: await listSlots(pool, admin) });
  });
  app.post("/api/booking", loginLimit, bookingLimit, async (req, res) => {
    const origin = req.headers.origin;
    if (origin && !options.origins.includes(origin))
      throw new HttpError(403, "请求来源无效");
    if (req.body?.action !== "book" && !authorized(req.headers.authorization))
      throw new HttpError(401, "管理密码不正确");
    const action = actionSchema.parse(req.body);
    res.json(await perform(pool, action));
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "接口不存在" });
  });
  if (options.production) {
    app.use(express.static(resolve("dist/client")));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(resolve("dist/client/index.html"));
    });
  }
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    if (error instanceof ZodError || error.type === "entity.parse.failed") {
      res
        .status(400)
        .json({ error: "输入格式无效，请检查日期、时间、姓名和电话" });
      return;
    }
    if (["23505", "23P01"].includes(error.code)) {
      res.status(409).json({ error: "时间已存在或与其他预约重叠" });
      return;
    }
    if (error.type === "entity.too.large") {
      res.status(413).json({ error: "请求内容过大" });
      return;
    }
    console.error("Request failed:", error.code || error.name);
    res.status(503).json({ error: "服务暂不可用，请稍后再试" });
  };
  app.use(errors);
  return app;
}
