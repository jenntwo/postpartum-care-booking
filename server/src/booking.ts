import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import {
  DURATION,
  PRESET_TIMES,
  ASSESSMENT_NAME,
  minutes,
} from "../../shared/booking-config.js";
import { transaction } from "./db.js";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const now = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
export const future = (date: string, time: string) => `${date} ${time}` > now();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) =>
      !isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d,
    "日期无效",
  );
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .refine((t) => minutes(t) + DURATION <= 1440, "评估必须在当天结束");
const id = z.string().min(1).max(100);
export const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("book"),
    id,
    name: z.string().trim().min(1).max(60),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d\s()-]{7,25}$/),
    service: z.literal(ASSESSMENT_NAME),
  }),
  z.object({ action: z.literal("week"), days: z.array(z.object({
    date, enabled: z.boolean(),
    ranges: z.array(z.object({ start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  })).min(1).max(12), })).length(7) }),
  z.object({ action: z.literal("preset"), date, endDate: date }),
  z.object({ action: z.literal("add"), date, time }),
  z.object({ action: z.literal("reschedule"), id, date, time }),
  z.object({ action: z.literal("move"), id, date, time }),
  z.object({ action: z.literal("toggle"), id }),
  z.object({ action: z.literal("cancel"), id }),
]);
type Action = z.infer<typeof actionSchema>;
type RecordRow = {
  id: string;
  date: string;
  time: string;
  available: boolean;
  booking_id: string | null;
  name: string | null;
  phone: string | null;
  service: string | null;
};
const columns =
  "id,to_char(date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS time,available,booking_id,name,phone,service";
async function getSlot(db: PoolClient, id: string) {
  const result = await db.query<RecordRow>(
    `SELECT ${columns} FROM slots WHERE id=$1 FOR UPDATE`,
    [id],
  );
  if (!result.rows[0]) throw new HttpError(404, "找不到该时段");
  return result.rows[0];
}
async function overlaps(
  db: PoolClient,
  date: string,
  time: string,
  except = "",
) {
  const r = await db.query(
    `SELECT 1 FROM slots WHERE date=$1::date AND id<>$3 AND (available OR booking_id IS NOT NULL) AND tsrange(date+start_time,date+start_time+interval '90 minutes','[)') && tsrange($1::date+$2::time,$1::date+$2::time+interval '90 minutes','[)')`,
    [date, time, except],
  );
  return !!r.rowCount;
}
function ensureFuture(date: string, time: string) {
  if (!future(date, time)) throw new HttpError(409, "请选择尚未开始的预约时段");
}
async function add(db: PoolClient, date: string, time: string, skip = false) {
  const exact = await db.query(
    "SELECT 1 FROM slots WHERE date=$1 AND start_time=$2",
    [date, time],
  );
  if (exact.rowCount || (await overlaps(db, date, time))) {
    if (skip) return false;
    throw new HttpError(
      409,
      "该时间已存在或与其他时段重叠；已关闭时段请使用重新开放",
    );
  }
  await db.query("INSERT INTO slots(id,date,start_time) VALUES($1,$2,$3)", [
    randomUUID(),
    date,
    time,
  ]);
  return true;
}
export async function listSlots(pool: Pool, admin: boolean) {
  if (admin)
    return (
      await pool.query<RecordRow>(
        `SELECT ${columns} FROM slots ORDER BY date,start_time`,
      )
    ).rows;
  const result = await pool.query<{ id: string; date: string; time: string }>(
    "SELECT id,to_char(date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS time FROM slots WHERE available AND booking_id IS NULL AND date>= $1::date ORDER BY date,start_time",
    [now().slice(0, 10)],
  );
  return result.rows.filter((s) => future(s.date, s.time));
}
export async function perform(pool: Pool, action: Action) {
  return transaction(pool, async (db) => {
    if (action.action === "book") {
      const slot = await getSlot(db, action.id);
      ensureFuture(slot.date, slot.time);
      if (!slot.available || slot.booking_id)
        throw new HttpError(409, "该时段已被预约或关闭，请选择其他时间");
      const bookingId = randomUUID();
      await db.query(
        "UPDATE slots SET name=$1,phone=$2,service=$3,booking_id=$4,updated_at=now() WHERE id=$5",
        [action.name, action.phone, action.service, bookingId, slot.id],
      );
      return { ok: true, bookingId };
    }
    if (action.action === "week") {
      const days = [...action.days].sort((a,b) => a.date.localeCompare(b.date));
      if (days[0].date < now().slice(0,10) || days.some((d,i) =>
        Date.parse(d.date) !== Date.parse(days[0].date) + i * 86400000 ||
        (d.enabled && d.ranges.some(r => minutes(r.end) - minutes(r.start) < DURATION))))
        throw new HttpError(400, "请选择从今天起连续七天；开放时间至少为 1.5 小时");
      for (const day of days) {
        if (!day.enabled) continue;
        day.ranges.sort((a,b) => a.start.localeCompare(b.start));
        if (day.ranges.some((r,i) => i > 0 && r.start < day.ranges[i-1].end))
          throw new HttpError(400, "同一天的开放时间段不能重叠");
      }
      let opened = 0;
      let skipped = 0;
      for (const day of days) {
        await db.query("UPDATE slots SET available=false,updated_at=now() WHERE date=$1 AND booking_id IS NULL", [day.date]);
        if (!day.enabled) continue;
        for (const range of day.ranges) for (let m = minutes(range.start); m + DURATION <= minutes(range.end); m += DURATION) {
          const time = `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`;
          if (!future(day.date,time)) continue;
          if (await overlaps(db,day.date,time)) { skipped++; continue; }
          await db.query(`INSERT INTO slots(id,date,start_time) VALUES($1,$2,$3)
            ON CONFLICT(date,start_time) DO UPDATE SET available=true,updated_at=now()
            WHERE slots.booking_id IS NULL`, [randomUUID(),day.date,time]);
          opened++;
        }
      }
      return {ok:true,message:`已保存一周安排，开放 ${opened} 个时段。已有预约保留，${skipped} 个重叠时段已跳过。`};
    }
    if (action.action === "preset") {
      const count =
        Math.round(
          (Date.parse(action.endDate) - Date.parse(action.date)) / 86400000,
        ) + 1;
      if (count < 1 || count > 31 || action.date < now().slice(0, 10))
        throw new HttpError(400, "请选择从今天起、不超过 31 天的日期范围");
      let added = 0;
      for (let i = 0; i < count; i++) {
        const date = new Date(Date.parse(action.date) + i * 86400000)
          .toISOString()
          .slice(0, 10);
        for (const time of PRESET_TIMES) {
          if (future(date, time) && (await add(db, date, time, true))) added++;
        }
      }
      return {
        ok: true,
        message: `已开放 ${added} 个评估时段；已有、已关闭或重叠时段自动跳过。`,
      };
    }
    if (action.action === "add") {
      ensureFuture(action.date, action.time);
      await add(db, action.date, action.time);
      return { ok: true };
    }
    const slot = await getSlot(db, action.id);
    if (action.action === "cancel") {
      if (!slot.booking_id)
        throw new HttpError(409, "该时段没有需要取消的预约");
      await db.query(
        "UPDATE slots SET name=NULL,phone=NULL,service=NULL,booking_id=NULL,available=false,updated_at=now() WHERE id=$1",
        [slot.id],
      );
      return { ok: true };
    }
    if (action.action === "reschedule") {
      if (!slot.booking_id) throw new HttpError(409, "此时段没有预约，请刷新日历");
      ensureFuture(action.date, action.time);
      // Reuse an empty destination without changing the booking identity.
      await db.query("DELETE FROM slots WHERE date=$1 AND start_time=$2 AND id<>$3 AND booking_id IS NULL", [action.date, action.time, slot.id]);
      if (await overlaps(db, action.date, action.time, slot.id))
        throw new HttpError(409, "时间与其他时段重叠，请选择空闲时间或现有开放时段的开始时间");
      await db.query("UPDATE slots SET date=$1,start_time=$2,updated_at=now() WHERE id=$3", [action.date, action.time, slot.id]);
      return {ok:true,message:"预约时间已修改，日历已同步更新。"};
    }
    if (slot.booking_id)
      throw new HttpError(409, "已预约时段不能直接修改，请先联系顾客处理预约");
    if (action.action === "move") {
      ensureFuture(action.date, action.time);
      if (await overlaps(db, action.date, action.time, slot.id))
        throw new HttpError(409, "时间与其他开放或已预约时段重叠");
      await db.query(
        "UPDATE slots SET date=$1,start_time=$2,available=true,updated_at=now() WHERE id=$3",
        [action.date, action.time, slot.id],
      );
    } else {
      if (!slot.available) {
        ensureFuture(slot.date, slot.time);
        if (await overlaps(db, slot.date, slot.time, slot.id))
          throw new HttpError(409, "该时段与其他开放或已预约时段重叠");
      }
      await db.query(
        "UPDATE slots SET available=NOT available,updated_at=now() WHERE id=$1",
        [slot.id],
      );
    }
    return { ok: true };
  });
}
