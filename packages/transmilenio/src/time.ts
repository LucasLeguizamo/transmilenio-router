import type { Service } from "./network.ts";
import { TripError } from "./errors.ts";

export const DAY = 86_400;
const OFFSET_S = -5 * 3600; // Bogotá is UTC-5 all year.
const WEEKDAYS_ES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** Bogotá calendar date and second of the day of an instant (epoch seconds). */
export function bogota(epoch: number): { date: string; seconds: number } {
	const local = epoch + OFFSET_S;
	return { date: new Date(local * 1000).toISOString().slice(0, 10), seconds: Math.floor(((local % DAY) + DAY) % DAY) };
}

/** Epoch seconds of a second of the day in Bogotá. */
export const epochOf = (date: string, seconds: number) => Date.parse(`${date}T00:00:00Z`) / 1000 - OFFSET_S + seconds;

export const isoBogota = (epoch: number) => `${new Date((epoch + OFFSET_S) * 1000).toISOString().slice(0, 19)}-05:00`;

export const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY * 1000).toISOString().slice(0, 10);

export const clock = (seconds: number) => {
	const minutes = Math.round(seconds / 60);
	return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
};

export function parseDate(date: string): string {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`)) || shiftDate(date, 0) !== date)
		throw new TripError("invalid_input", "La fecha debe tener la forma AAAA-MM-DD, por ejemplo 2027-01-15.");
	return date;
}

export function parseTime(time: string): number {
	const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
	if (!m || +m[1] > 23 || +m[2] > 59) throw new TripError("invalid_input", "La hora debe tener la forma HH:MM en 24 horas, por ejemplo 17:30.");
	return +m[1] * 3600 + +m[2] * 60;
}

export interface ServiceDay {
	date: string;
	active: string[];
	holiday: boolean;
	/** A holiday the feed does not list yet: planned with the service of the last one it lists. */
	estimated?: true;
	/** "lunes", or "festivo" on a holiday. */
	label: string;
}

/** Public holidays of Colombia, as MMDD. Law 51 of 1983 moves most of them to the next Monday. */
function holidays(year: number): Set<string> {
	const date = (month: number, day: number) => new Date(Date.UTC(year, month - 1, day));
	const plus = (d: Date, days: number) => new Date(d.getTime() + days * DAY * 1000);
	const monday = (d: Date) => plus(d, (8 - d.getUTCDay()) % 7);
	// Easter Sunday, by the anonymous Gregorian algorithm.
	const [a, b, c] = [year % 19, Math.floor(year / 100), year % 100];
	const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
	const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
	const m = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
	const easter = date(Math.floor(m / 31), (m % 31) + 1);
	return new Set([
		...[date(1, 1), date(5, 1), date(7, 20), date(8, 7), date(12, 8), date(12, 25), plus(easter, -3), plus(easter, -2)],
		...[date(1, 6), date(3, 19), date(6, 29), date(8, 15), date(10, 12), date(11, 1), date(11, 11), plus(easter, 39), plus(easter, 60), plus(easter, 68)].map(monday),
	].map((d) => d.toISOString().slice(5, 10).replace("-", "")));
}

/** Services running on a date. Holidays come as exceptions that add the Sunday service. */
export function serviceDay(services: Record<string, Service>, date: string): ServiceDay {
	const day = date.replaceAll("-", "");
	const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
	let holiday = false;
	const listed = Object.values(services).flatMap((s) => s.added).sort().at(-1);
	if (listed && day > listed && holidays(+day.slice(0, 4)).has(day.slice(4)))
		return { date, active: Object.keys(services).filter((id) => services[id].added.includes(listed)), holiday: true, estimated: true, label: "festivo" };
	const active: string[] = [];
	for (const [id, s] of Object.entries(services)) {
		const added = s.added.includes(day);
		if (added && s.days[weekday] === "0") holiday = true;
		if (added || (!s.removed.includes(day) && s.days[weekday] === "1" && (!s.start || s.start <= day) && (!s.end || day <= s.end))) active.push(id);
	}
	return { date, active, holiday, label: holiday ? "festivo" : WEEKDAYS_ES[weekday] };
}
