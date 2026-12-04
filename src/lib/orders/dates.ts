import { siteConfig } from "@/config/site";

/** Día de la semana (0 = domingo) en la zona horaria de la tienda */
function weekday(date: Date) {
  const name = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: siteConfig.timeZone }).format(date);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
}

/** Suma `days` días hábiles (siteConfig.workDays) a una fecha */
export function addWorkDays(from: Date, days: number) {
  const workDays = siteConfig.workDays as readonly number[];
  const date = new Date(from);
  let left = Math.max(0, days);
  while (left > 0) {
    date.setTime(date.getTime() + 24 * 60 * 60 * 1000);
    if (workDays.includes(weekday(date))) left--;
  }
  return date;
}
