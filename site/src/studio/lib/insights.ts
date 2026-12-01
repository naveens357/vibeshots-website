// Numbers for the Insights page, by BS month. Pure functions over API rows.
import { nepalDay } from './bs';
import { crewByPerson } from './crew';
import { monthKey, type MonthKey } from './finance';
import type { CalendarEvent, Lead } from './types';

/** Leads that count for conversion: date checks without any contact are only demand signals. */
export const realLeads = (leads: Lead[]) => leads.filter((l) => !(l.form === 'check' && !l.phone && !l.email));

export const leadMonth = (l: Lead): MonthKey => monthKey(nepalDay(l.created_at));

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export interface Funnel { total: number; open: number; quoted: number; booked: number; lost: number; rate: number }

export function funnel(leads: Lead[]): Funnel {
  const count = (s: Lead['status']) => leads.filter((l) => l.status === s).length;
  const booked = count('booked');
  const lost = count('lost');
  // Conversion over decided leads only, so new inquiries don't drag it down.
  return { total: leads.length, open: count('new'), quoted: count('quoted'), booked, lost, rate: pct(booked, booked + lost) };
}

/** Funnel per "how did you hear about us", busiest source first. */
export function bySource(leads: Lead[]) {
  const groups = new Map<string, Lead[]>();
  for (const l of leads) {
    const k = l.heard_from || (l.form === 'commercial' ? 'Commercial brief' : 'Not given');
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  return [...groups.entries()].map(([source, ls]) => ({ source, ...funnel(ls) })).sort((a, b) => b.total - a.total);
}

/** Leads received per month. */
export const leadsPerMonth = (leads: Lead[], months: MonthKey[]) =>
  months.map((k) => ({ key: k, count: leads.filter((l) => leadMonth(l) === k).length, booked: leads.filter((l) => leadMonth(l) === k && l.status === 'booked').length }));

/** Shoots per person per month (a person on two roles at one event counts once). */
export function workload(events: CalendarEvent[], months: MonthKey[]) {
  const people = new Map<number, { name: string; counts: Record<MonthKey, number>; total: number }>();
  for (const e of events) {
    const k = monthKey(e.date);
    if (!months.includes(k)) continue;
    for (const p of crewByPerson(e.crew)) {
      const row = people.get(p.person_id) ?? { name: p.name, counts: {}, total: 0 };
      row.counts[k] = (row.counts[k] ?? 0) + 1;
      row.total++;
      people.set(p.person_id, row);
    }
  }
  const eventsPerMonth = Object.fromEntries(months.map((k) => [k, events.filter((e) => monthKey(e.date) === k).length]));
  return { people: [...people.values()].sort((a, b) => b.total - a.total), eventsPerMonth };
}
