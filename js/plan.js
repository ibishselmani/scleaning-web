// Week plan, today's status and staff hours. Mirrors the app: WeekPlan.kt, ReportAnalyticsCalculator,
// HomeDashboardCalculator and StaffHoursIdentity. Dates are UTC-midnight Dates that stand for a local calendar day.
import { isoDay, isScheduledOn, visitsPerDay, activeReplacement, effectiveWorkerCodes } from './model.js?v=ca3ae9f75f';

const DAY = 86400000;
const norm = (s) => String(s ?? '').trim().toLowerCase();
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const addDays = (date, n) => new Date(date.getTime() + n * DAY);
export const mondayOf = (date) => addDays(date, 1 - isoDay(date));
export function isoWeek(date) {
  const thursday = addDays(mondayOf(date), 3);
  return Math.floor((thursday - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / (7 * DAY)) + 1;
}
/** Start of the local calendar day `date` stands for, as epoch milliseconds (right on clock-change days too). */
const localStart = (date) => new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()).getTime();

/** "8:00" → "08:00"; null when it is no time. */
function parseTime(raw) {
  const s = String(raw ?? '').trim();
  const padded = s.length === 4 && s[1] === ':' ? `0${s}` : s;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(padded) ? padded : null;
}
export function slotLabel(slot) {
  const start = String(slot?.startTime ?? '').trim();
  const end = String(slot?.endTime ?? '').trim();
  return start && end ? `${start}–${end}` : start || (end ? `≤ ${end}` : '');
}
export const timeSummary = (b) => (b.shiftWindows || []).slice(0, visitsPerDay(b)).map(slotLabel).filter(Boolean).join(' • ');

// ---------- Workers ----------
/** Buildings may name a worker by code, name or id. */
export function findWorker(token, workers) {
  const t = norm(token);
  return workers.find((w) => norm(w.workerCode) === t || norm(w.name) === t || norm(w.id) === t) || null;
}
export const workerNames = (codes, workers) => codes.map((c) => findWorker(c, workers)?.name || String(c).trim());

// ---------- Week plan ----------
export const hasWeekdays = (b) => (b.scheduleFrequency || 'WEEKLY') !== 'MONTHLY';
export function plannedOn(b, day) {
  return (hasWeekdays(b) && (b.dayWorkerCodes || {})[day]) || b.assignedWorkerCodes || [];
}
const startKey = (b) => {
  const s = String(b.shiftWindows?.[0]?.startTime ?? '').trim();
  return s ? s.padStart(5, '0') : '99';
};
function slots(b) {
  return (b.shiftWindows || []).slice(0, visitsPerDay(b))
    .map((s) => [parseTime(s.startTime), parseTime(s.endTime)]).filter(([from, to]) => from && to && from < to);
}
const sameTime = (a, b) => slots(a.building).some(([f1, t1]) => slots(b.building).some(([f2, t2]) => f1 < t2 && f2 < t1));
const clash = (a, b) => a.workerCodes.some((x) => b.workerCodes.some((y) => norm(x) === norm(y))) && sameTime(a, b);
/** Seven days from Monday, each with its jobs. Nothing extra is stored: everything comes from the buildings. */
export function weekPlan(buildings, week) {
  const monday = mondayOf(week);
  return [0, 1, 2, 3, 4, 5, 6].map((offset) => {
    const date = addDays(monday, offset);
    const entries = buildings.filter((b) => isScheduledOn(b, date))
      .map((building) => ({ building, date, workerCodes: effectiveWorkerCodes(building, date), isReplacement: !!activeReplacement(building, date) }))
      .sort((a, b) => byText(startKey(a.building), startKey(b.building)) || byText(norm(a.building.name), norm(b.building.name)));
    return { date, entries: entries.map((e) => ({ ...e, overlaps: entries.some((o) => o !== e && clash(e, o)) })) };
  });
}
/**
 * One table row per worker; a job without workers goes to `open`, codes nobody has any more get a row of their own.
 * In a row `overlaps` is about this worker only, so a colleague in the same building is not marked too.
 */
export function weekRows(days, workers) {
  const rows = new Map(workers.filter((w) => w.active).sort((a, b) => byText(norm(a.name), norm(b.name)))
    .map((w) => [w.id, { id: w.id, name: w.name, days: days.map(() => []) }]));
  const open = days.map(() => []);
  days.forEach((day, i) => day.entries.forEach((entry) => {
    if (!entry.workerCodes.length) open[i].push(entry);
    for (const code of entry.workerCodes) {
      const w = findWorker(code, workers);
      const id = w?.id || `code:${norm(code)}`;
      if (!rows.has(id)) rows.set(id, { id, name: w?.name || String(code).trim(), missing: true, days: days.map(() => []) });
      const cell = rows.get(id).days[i];
      if (!cell.includes(entry)) cell.push(entry);
    }
  }));
  const own = (cell) => cell.map((e) => ({ ...e, overlaps: cell.some((o) => o !== e && sameTime(e, o)) }));
  return { open, rows: [...rows.values()].map((r) => ({ ...r, days: r.days.map(own) })) };
}
/** Plans `codes` for one weekday, or for every day when `day` is null. A day with the normal workers needs no entry. */
export function assignWorkers(b, day, codes) {
  const key = (list) => [...new Set((list || []).map(norm))].sort().join('\n');
  if (day == null || !hasWeekdays(b)) return { ...b, assignedWorkerCodes: codes, dayWorkerCodes: {} };
  const days = { ...(b.dayWorkerCodes || {}) };
  if (key(codes) === key(b.assignedWorkerCodes)) delete days[day];
  else days[day] = codes;
  return { ...b, dayWorkerCodes: days };
}

// ---------- Today ----------
const visitTime = (r) => (r.checkOutEpochMs > 0 ? r.checkOutEpochMs : r.checkInEpochMs);
/** Buildings planned today: open ones first (late, then by time), finished ones last. `now` is a local Date. */
export function todayJobs(buildings, reports, now) {
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const [from, to] = [localStart(date), localStart(addDays(date, 1))];
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const jobs = buildings.filter((b) => isScheduledOn(b, date)).map((building) => {
    const required = visitsPerDay(building);
    const done = reports.filter((r) => r.buildingId === building.id && visitTime(r) >= from && visitTime(r) < to).length;
    const windows = building.shiftWindows || [];
    const slot = done < required ? windows[done] : null;
    const late = windows.slice(done, required).some((w) => { const end = parseTime(w?.endTime); return end && clock > end; });
    const sortKey = String(slot?.endTime ?? '').trim() || String(slot?.startTime ?? '').trim() || '99:99';
    return { building, done, required, late, time: slotLabel(slot), workers: effectiveWorkerCodes(building, date), open: done < required, sortKey };
  });
  return jobs.sort((a, b) => b.open - a.open || b.late - a.late || byText(a.sortKey, b.sortKey) || byText(norm(a.building.name), norm(b.building.name)));
}
/** Visits done of visits planned; extra visits at one building never hide a missing one elsewhere. */
export const todayTotals = (jobs) => ({
  done: jobs.reduce((s, j) => s + Math.min(j.done, j.required), 0),
  required: jobs.reduce((s, j) => s + j.required, 0),
});
/** Visits of the last seven days and the team's minutes since Monday, by check-in day. */
export function weekStats(reports, now) {
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const end = localStart(addDays(today, 1));
  const days = [6, 5, 4, 3, 2, 1, 0].map((back) => {
    const date = addDays(today, -back);
    const [from, to] = [localStart(date), localStart(addDays(date, 1))];
    return { date, count: reports.filter((r) => r.checkInEpochMs >= from && r.checkInEpochMs < to).length };
  });
  const monday = localStart(mondayOf(today));
  const minutes = reports.filter((r) => r.checkInEpochMs >= monday && r.checkInEpochMs < end).reduce((s, r) => s + Math.max(r.durationMinutes || 0, 0), 0);
  return { days, minutes };
}

// ---------- Staff hours ----------
/** A report belongs to the worker by id, else by code, else by name. A clear id never falls back to an equal name. */
export function isVisitOf(report, worker, workers) {
  const id = String(report.workerId ?? '').trim();
  if (id) return id === String(worker.id).trim();
  const only = (list) => (list.length === 1 ? list[0].id === worker.id : false);
  if (norm(report.workerCode)) return only(workers.filter((w) => norm(w.workerCode) === norm(report.workerCode)));
  if (norm(report.cleanerName)) return only(workers.filter((w) => norm(w.name) === norm(report.cleanerName)));
  return false;
}
/** Visits finished in the month "2026-11", oldest first. */
export function visitsInMonth(reports, month) {
  const [y, m] = month.split('-').map(Number);
  const [from, to] = [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()];
  return reports.filter((r) => visitTime(r) >= from && visitTime(r) < to).sort((a, b) => a.checkInEpochMs - b.checkInEpochMs);
}
export const totalMinutes = (reports) => reports.reduce((s, r) => s + Math.max(r.durationMinutes || 0, 0), 0);
