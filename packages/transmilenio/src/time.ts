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
	/** "lunes", or "festivo" on a holiday. */
	label: string;
}

/** Services running on a date. Holidays come as exceptions that add the Sunday service. */
export function serviceDay(services: Record<string, Service>, date: string): ServiceDay {
	const day = date.replaceAll("-", "");
	const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
	let holiday = false;
	const active: string[] = [];
	for (const [id, s] of Object.entries(services)) {
		const added = s.added.includes(day);
		if (added && s.days[weekday] === "0") holiday = true;
		if (added || (!s.removed.includes(day) && s.days[weekday] === "1" && (!s.start || s.start <= day) && (!s.end || day <= s.end))) active.push(id);
	}
	return { date, active, holiday, label: holiday ? "festivo" : WEEKDAYS_ES[weekday] };
}
