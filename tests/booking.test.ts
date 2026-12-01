import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/src/app.js";
import { createPool } from "../server/src/db.js";
import { migrate } from "../server/src/migrate.js";
import { timeRange } from "../shared/booking-config.js";

test("PostgreSQL booking lifecycle, concurrency and access controls", async () => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(
    url,
    "Set TEST_DATABASE_URL to an isolated PostgreSQL database ending in _test",
  );
  assert.match(
    new URL(url).pathname,
    /_test$/,
    "Tests only run against an isolated *_test database",
  );
  assert.notEqual(
    url,
    process.env.DATABASE_URL,
    "Tests must not use the application database",
  );
  const pool = createPool(url);
  await migrate(pool);
  await migrate(pool);
  await pool.query("TRUNCATE slots");
  const password = "integration-test-password-only";
  const server = createApp(pool, {
    adminPassword: password,
    origins: ["http://localhost:5173"],
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  async function request(body?: object, admin = false, origin?: string) {
    const response = await fetch(
      base + "/api/booking" + (!body && admin ? "?admin=1" : ""),
      {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(admin ? { Authorization: `Bearer ${password}` } : {}),
          ...(origin ? { Origin: origin } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    return {
      status: response.status,
      data: (await response.json()) as {
        slots: Array<{
          id: string;
          date: string;
          time: string;
          available: boolean;
          phone: string | null;
          booking_id: string | null;
        }>;
        bookingId?: string;
        message?: string;
      },
    };
  }
  const date = "2097-06-01";
  const write = (action: string, extra: object = {}) =>
    request({ action, ...extra }, true);
  try {
    assert.equal((await fetch(base + "/api/health")).status, 200);
    assert.equal((await fetch(base + "/api/booking?admin=1")).status, 401);
    assert.equal(
      (await request({ action: "preset", date, endDate: date })).status,
      401,
    );
    assert.equal(
      (
        await request(
          { action: "preset", date, endDate: date },
          true,
          "https://untrusted.example",
        )
      ).status,
      403,
    );
    assert.equal((await write("preset", { date, endDate: date })).status, 200);
    let rows = (await request(undefined, true)).data.slots;
    assert.equal(rows.length, 6);
    assert.deepEqual(
      rows.map((s) => s.time),
      ["10:00", "11:30", "13:00", "14:30", "16:00", "17:30"],
    );
    assert.equal(timeRange("17:30"), "17:30–19:00");
    const id = rows[0].id;
    assert.equal((await write("toggle", { id })).status, 200);
    assert.equal((await write("preset", { date, endDate: date })).status, 200);
    rows = (await request(undefined, true)).data.slots;
    assert.equal(rows.length, 6);
    assert.equal(rows[0].available, false);
    assert.equal(
      (await write("move", { id, date, time: "10:30" })).status,
      409,
    );
    assert.equal(
      (await write("move", { id, date, time: "09:30" })).status,
      200,
    );
    assert.equal((await write("add", { date, time: "10:00" })).status, 409);
    assert.equal((await write("add", { date, time: "19:00" })).status, 200);
    assert.equal(
      (await write("add", { date: "2097-02-30", time: "10:00" })).status,
      400,
    );
    assert.equal((await write("add", { date, time: "23:00" })).status, 400);
    assert.equal(
      (await write("add", { date: "2020-01-01", time: "10:00" })).status,
      409,
    );
    assert.equal(
      (await write("preset", { date, endDate: "2097-08-01" })).status,
      400,
    );
    assert.equal(
      (
        await request({
          action: "book",
          id,
          name: "",
          phone: "bad",
          service: "骨盆修复",
        })
      ).status,
      400,
    );
    const body = {
      action: "book",
      id,
      name: "测试顾客",
      phone: "2025550123",
      service: "一对一免费评估",
    };
    for (const service of [
      "孕期按摩",
      "骨盆修复",
      "腹直肌分离修复",
      "盆底肌康复",
      "淋巴护理",
      "疼痛管理",
      "深层放松按摩",
    ]) {
      assert.equal(
        (await request({ ...body, service })).status,
        400,
        "Informational care services cannot be booked",
      );
    }
    const concurrent = await Promise.all([request(body), request(body)]);
    assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
    const booked = (await request(undefined, true)).data.slots.find(
      (s) => s.id === id,
    )!;
    assert.ok(booked.booking_id);
    assert.equal(booked.phone, body.phone);
    const publicRows = (await request()).data.slots;
    assert.ok(!publicRows.some((s) => s.id === id));
    assert.ok(publicRows.every((s) => !Object.hasOwn(s, "phone")));
    assert.equal(
      (await write("move", { id, date, time: "08:00" })).status,
      409,
    );
    assert.equal((await write("toggle", { id })).status, 409);
    assert.equal((await write("cancel", { id })).status, 200);
    const canceled = (await request(undefined, true)).data.slots.find(
      (s) => s.id === id,
    )!;
    assert.equal(canceled.phone, null);
    assert.equal(canceled.available, false);
    assert.equal(canceled.booking_id, null);
    assert.equal((await write("toggle", { id })).status, 200);
    const additions = await Promise.all([
      write("add", { date: "2097-06-02", time: "10:00" }),
      write("add", { date: "2097-06-02", time: "10:30" }),
    ]);
    assert.deepEqual(additions.map((r) => r.status).sort(), [200, 409]);
    await assert.rejects(
      pool.query(
        "INSERT INTO slots(id,date,start_time) VALUES ('direct-overlap','2097-06-01','10:00')",
      ),
      (e: unknown) => (e as { code: string }).code === "23P01",
    );
    const malformed = await fetch(base + "/api/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });
    assert.equal(malformed.status, 400);
    // Validate the actual import command against the isolated database.
    await pool.query("TRUNCATE slots");
    const days = Array.from({length:7},(_,i) => ({date:`2098-07-0${i+1}`,enabled:true,ranges:[{start:"10:00",end:"19:00"}]}));
    assert.equal((await request({action:"week",days})).status,401);
    assert.equal((await write("week",{days})).status,200);
    assert.equal((await request()).data.slots.length,42);
    const first = (await request()).data.slots[0];
    assert.equal((await request({action:"book",id:first.id,name:"测试",phone:"2025550123",service:"一对一免费评估"})).status,200);
    days[0].enabled=false;
    days[1].ranges[0].start="12:00"; days[1].ranges[0].end="16:00";
    assert.equal((await write("week",{days})).status,200);
    const revised = (await request()).data.slots;
    assert.equal(revised.filter(s=>s.date===days[0].date).length,0);
    assert.deepEqual(revised.filter(s=>s.date===days[1].date).map(s=>s.time),["12:00","13:30"]);
    assert.ok((await request(undefined,true)).data.slots.find(s=>s.id===first.id)?.booking_id);
    days[0].enabled=true;
    assert.equal((await write("week",{days})).status,200);
    assert.equal((await request()).data.slots.filter(s=>s.date===days[0].date).length,5);
    days[1].ranges[0].end="12:30";
    assert.equal((await write("week",{days})).status,400);
    assert.equal((await request()).data.slots.filter(s=>s.date===days[0].date).length,5);
    days[1].ranges=[{start:"10:00",end:"13:00"},{start:"15:00",end:"19:00"}];
    assert.equal((await write("week",{days})).status,200);
    assert.deepEqual((await request()).data.slots.filter(s=>s.date===days[1].date).map(s=>s.time),["10:00","11:30","15:00","16:30"]);
    days[1].ranges[1].start="12:00";
    assert.equal((await write("week",{days})).status,400);
    assert.deepEqual((await request()).data.slots.filter(s=>s.date===days[1].date).map(s=>s.time),["10:00","11:30","15:00","16:30"]);
    const beforeMove = (await pool.query("SELECT * FROM slots WHERE id=$1",[first.id])).rows[0];
    assert.equal((await request({action:"reschedule",id:first.id,date:days[1].date,time:"10:00"})).status,401);
    assert.equal((await write("reschedule",{id:first.id,date:days[1].date,time:"10:00"})).status,200);
    const afterMove = (await pool.query("SELECT * FROM slots WHERE id=$1",[first.id])).rows[0];
    assert.equal(afterMove.booking_id,beforeMove.booking_id);
    assert.equal(afterMove.name,beforeMove.name);
    assert.equal(afterMove.phone,beforeMove.phone);
    assert.equal(afterMove.service,beforeMove.service);
    assert.ok(!(await request()).data.slots.some(s=>s.date===days[1].date && s.time==="10:00"));
    assert.equal((await write("reschedule",{id:first.id,date:days[1].date,time:"11:00"})).status,409);
    assert.equal((await request(undefined,true)).data.slots.find(s=>s.id===first.id)?.time,"10:00");
    assert.equal((await write("reschedule",{id:first.id,date:"2000-01-01",time:"10:00"})).status,409);
    assert.equal((await write("reschedule",{id:first.id,date:"2098-08-01",time:"13:00"})).status,200);
    const directory = await mkdtemp(join(tmpdir(), "booking-import-"));
    const file = join(directory, "slots.json");
    const run = promisify(execFile);
    const legacy = {
      id: "legacy-slot",
      date: "2096-05-01",
      time: "10:00",
      available: 1,
      name: "历史测试",
      phone: "2025550123",
      service: "骨盆修复",
      booking_id: "legacy-booking",
    };
    try {
      await pool.query("TRUNCATE slots");
      await writeFile(file, JSON.stringify([legacy]));
      await run(
        process.execPath,
        ["--import", "tsx", "scripts/import-legacy.ts", file],
        { env: { ...process.env, DATABASE_URL: url } },
      );
      const imported = await pool.query("SELECT id,booking_id FROM slots");
      assert.equal(imported.rows[0].booking_id, "legacy-booking");
      await assert.rejects(
        run(
          process.execPath,
          ["--import", "tsx", "scripts/import-legacy.ts", file],
          { env: { ...process.env, DATABASE_URL: url } },
        ),
      );
      await pool.query("TRUNCATE slots");
      await writeFile(
        file,
        JSON.stringify([
          legacy,
          {
            ...legacy,
            id: "overlap",
            booking_id: "overlap-booking",
            time: "10:30",
          },
        ]),
      );
      await assert.rejects(
        run(
          process.execPath,
          ["--import", "tsx", "scripts/import-legacy.ts", file],
          { env: { ...process.env, DATABASE_URL: url } },
        ),
      );
      assert.equal(
        (await pool.query("SELECT count(*)::int AS count FROM slots")).rows[0]
          .count,
        0,
      );
    } finally {
      await rm(directory, { recursive: true });
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve())),
    );
    await pool.end();
  }
});
