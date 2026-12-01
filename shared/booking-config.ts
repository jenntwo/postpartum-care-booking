export const DURATION = 90;
export const PRESET_TIMES = [
  "10:00",
  "11:30",
  "13:00",
  "14:30",
  "16:00",
  "17:30",
];
export const ASSESSMENT_NAME = "一对一免费评估";
export const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export function endTime(time: string) {
  const end = minutes(time) + DURATION;
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}
export const timeRange = (time: string) => `${time}–${endTime(time)}`;
