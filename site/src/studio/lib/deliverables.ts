// Deliverable rules for the dashboard: the usual set per booking type with
// due dates counted from the last event, and the overdue check.
import { addDays, todayIso } from './bs';
import type { BookingKind, Deliverable, DeliverableKind } from './types';

interface Preset { kind: DeliverableKind; title: string; days: number }

/** What a booking usually owes the client, and how many days after the last event it is due. */
export const PRESETS: Record<BookingKind, Preset[]> = {
  wedding: [
    { kind: 'photos', title: 'Edited photos', days: 21 },
    { kind: 'film', title: 'Highlight film', days: 45 },
    { kind: 'film', title: 'Full wedding film', days: 60 },
    { kind: 'physical', title: 'Album', days: 75 },
  ],
  prewedding: [
    { kind: 'photos', title: 'Edited photos', days: 14 },
    { kind: 'film', title: 'Pre-wedding film', days: 21 },
  ],
  commercial: [
    { kind: 'commercial', title: 'Final stills', days: 7 },
    { kind: 'commercial', title: 'Final film', days: 14 },
  ],
  other: [{ kind: 'photos', title: 'Edited photos', days: 14 }],
};

/** New deliverables for a booking from its presets, skipping titles it already has. */
export function presetItems(kind: BookingKind, lastEventDate: string | null, existing: { title: string }[]) {
  const have = new Set(existing.map((d) => d.title.toLowerCase()));
  const from = lastEventDate || todayIso();
  return PRESETS[kind]
    .filter((p) => !have.has(p.title.toLowerCase()))
    .map((p) => ({ kind: p.kind, title: p.title, due_date: addDays(from, p.days), status: 'not_started' as const }));
}

export const isOverdue = (d: Pick<Deliverable, 'status' | 'due_date'>, today = todayIso()) =>
  d.status !== 'delivered' && !!d.due_date && d.due_date < today;

/** Days until due (negative when late), or null without a due date. */
export const daysLeft = (d: Pick<Deliverable, 'due_date'>, today = todayIso()) =>
  d.due_date ? Math.round((Date.parse(d.due_date) - Date.parse(today)) / 864e5) : null;
