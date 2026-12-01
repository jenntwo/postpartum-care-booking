import "dotenv/config";
import { z } from "zod";
const env = z
  .object({
    DATABASE_URL: z.string().url(),
    ADMIN_PASSWORD: z.string().min(16),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    HOST: z.string().default("127.0.0.1"),
    APP_ORIGINS: z
      .string()
      .default(
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3001,http://127.0.0.1:3001",
      ),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  })
  .parse(process.env);
if (
  env.NODE_ENV === "production" &&
  env.ADMIN_PASSWORD === "replace-with-a-long-random-password"
)
  throw new Error("Configure a real ADMIN_PASSWORD before deployment.");
export const config = {
  ...env,
  origins: env.APP_ORIGINS.split(",").map((s) => new URL(s.trim()).origin),
};
