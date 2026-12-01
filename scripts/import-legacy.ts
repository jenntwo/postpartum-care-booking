import "dotenv/config";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { createPool, transaction } from "../server/src/db.js";
const file = process.argv[2];
if (!file || !process.env.DATABASE_URL)
  throw Error(
    "Usage: npm run db:import -- path/to/slots.json (requires DATABASE_URL)",
  );
const row = z.object({
  id: z.string(),
  date: z.string(),
  time: z.string(),
  available: z.union([z.boolean(), z.number()]),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  service: z.string().nullable(),
  booking_id: z.string().nullable(),
});
const raw: unknown = JSON.parse(await readFile(file, "utf8"));
const rows = z.array(row).parse(raw);
const pool = createPool(process.env.DATABASE_URL);
try {
  await transaction(pool, async (db) => {
    const result = await db.query("SELECT count(*)::int AS count FROM slots");
    if (result.rows[0].count !== 0)
      throw Error(
        "Import requires an empty slots table. No existing records have been modified.",
      );
    for (const s of rows)
      await db.query(
        "INSERT INTO slots(id,date,start_time,available,name,phone,service,booking_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          s.id,
          s.date,
          s.time,
          !!s.available,
          s.name,
          s.phone,
          s.service,
          s.booking_id,
        ],
      );
  });
  console.log(
    `Imported ${rows.length} slots. IDs and reservation details preserved.`,
  );
} catch (error) {
  console.error(
    "Import rolled back. Check for duplicate or overlapping 90-minute slots in the export.",
  );
  throw error;
} finally {
  await pool.end();
}
