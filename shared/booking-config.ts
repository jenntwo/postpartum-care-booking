export const DURATION = 90;
export const PRESET_TIMES = [
  "10:00",
  "11:30",
  "13:00",
  "14:30",
  "16:00",
  "17:30",
];
export const SERVICE_NAMES = [
  "孕期按摩",
  "骨盆修复",
  "腹直肌分离修复",
  "盆底肌康复",
  "淋巴护理",
  "疼痛管理",
  "深层放松按摩",
];
export const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export function endTime(time: string) {
  const end = minutes(time) + DURATION;
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}
export const timeRange = (time: string) => `${time}–${endTime(time)}`;
