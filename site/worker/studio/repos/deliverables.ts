// Deliverables: what each booking still owes the client (edited photos, films,
// albums, commercial edits), with a due date, the editor doing it and a status.
// Owners manage everything; an editor can move their own items along and add
// the delivery link.
import { all, first, mustFind, run } from '../db';
import { HttpError } from '../http';
import * as v from '../validate';
import type { User } from '../auth';

export const DELIVERABLE_KINDS = ['photos', 'film', 'physical', 'commercial'] as const;
export const DELIVERABLE_STATUSES = ['not_started', 'editing', 'client_review', 'delivered'] as const;

type Row = {
  id: number; booking_id: number; kind: string; title: string; due_date: string | null; assignee_id: number | null;
  status: string; delivered_on: string | null; link: string | null; notes: string | null; created_at: string;
};

const SELECT = `SELECT d.*, p.name AS assignee_name, p.phone AS assignee_phone,
    b.title AS booking_title, b.kind AS booking_kind, b.status AS booking_status, c.name AS client_name, c.phone AS client_phone
  FROM deliverables d JOIN bookings b ON b.id = d.booking_id JOIN clients c ON c.id = b.client_id
  LEFT JOIN people p ON p.id = d.assignee_id`;

/** Deliverables for one booking (owners, on the booking page). */
export const deliverablesFor = (db: D1Database, bookingId: number) =>
  all(db, `${SELECT} WHERE d.booking_id = ? ORDER BY d.due_date IS NULL, d.due_date, d.id`, bookingId);

/** Every deliverable (owners) or only the ones assigned to `personId` (staff). Cancelled bookings are left out. */
export const listDeliverables = (db: D1Database, personId?: number) =>
  all(db, `${SELECT} WHERE b.status != 'cancelled' ${personId ? 'AND d.assignee_id = ?' : ''}
    ORDER BY d.status = 'delivered', d.due_date IS NULL, d.due_date, d.id`, ...(personId ? [personId] : []));

/** Today in Nepal (UTC+5:45), as YYYY-MM-DD. */
const today = () => new Date(Date.now() + 345 * 60_000).toISOString().slice(0, 10);

/** A new editor must be active; keeping the current one is fine even after they leave. */
async function checkAssignee(db: D1Database, id: number | null, current: number | null = null) {
  if (!id || id === current) return;
  const p = await first<{ active: number }>(db, 'SELECT active FROM people WHERE id = ?', id);
  if (!p || !p.active) throw new HttpError(400, 'assignee_id: unknown or inactive person');
}

function parse(body: Record<string, unknown>) {
  return {
    kind: v.oneOf(body, 'kind', DELIVERABLE_KINDS, 'photos'),
    title: v.str(body, 'title', { required: true, max: 120 })!,
    due_date: v.date(body, 'due_date'),
    assignee_id: v.int(body, 'assignee_id', { min: 1 }),
    status: v.oneOf(body, 'status', DELIVERABLE_STATUSES, 'not_started'),
    link: v.url(body, 'link'),
    notes: v.str(body, 'notes', { max: 2000 }),
  };
}

/** Delivered items keep the day they were delivered; moving one back clears it. */
const deliveredOn = (status: string, before: string | null) => (status === 'delivered' ? before || today() : null);

/** Adds one or more deliverables to a booking (`items` list, or the body itself). Returns the booking id. */
export async function addDeliverables(db: D1Database, bookingId: number, body: Record<string, unknown>) {
  await mustFind(db, 'SELECT id FROM bookings WHERE id = ?', bookingId);
  const items = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [body];
  if (!items.length || items.length > 20) throw new HttpError(400, 'items: add between 1 and 20 deliverables');
  const rows = items.map((x) => {
    if (!x || typeof x !== 'object') throw new HttpError(400, 'items: must be a list of deliverables');
    return parse(x);
  });
  for (const d of rows) await checkAssignee(db, d.assignee_id);
  await db.batch(rows.map((d) => db.prepare(
    'INSERT INTO deliverables (booking_id, kind, title, due_date, assignee_id, status, delivered_on, link, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(bookingId, d.kind, d.title, d.due_date, d.assignee_id, d.status, deliveredOn(d.status, null), d.link, d.notes)));
  return bookingId;
}

/**
 * Owners change everything. The assigned editor may change only the status,
 * link and notes of their own item. Returns the saved row.
 */
export async function updateDeliverable(db: D1Database, id: number, body: Record<string, unknown>, user: User) {
  const cur = await mustFind<Row>(db, 'SELECT * FROM deliverables WHERE id = ?', id);
  if (user.access === 'owner') {
    const d = parse(body);
    await checkAssignee(db, d.assignee_id, cur.assignee_id);
    await run(db, `UPDATE deliverables SET kind = ?, title = ?, due_date = ?, assignee_id = ?, status = ?, delivered_on = ?, link = ?, notes = ? WHERE id = ?`,
      d.kind, d.title, d.due_date, d.assignee_id, d.status, deliveredOn(d.status, cur.delivered_on), d.link, d.notes, id);
  } else {
    if (cur.assignee_id !== user.personId) throw new HttpError(403, 'Only the assigned editor or an owner can change this.');
    const status = v.oneOf(body, 'status', DELIVERABLE_STATUSES, cur.status as (typeof DELIVERABLE_STATUSES)[number]);
    const link = 'link' in body ? v.url(body, 'link') : cur.link;
    const notes = 'notes' in body ? v.str(body, 'notes', { max: 2000 }) : cur.notes;
    await run(db, 'UPDATE deliverables SET status = ?, delivered_on = ?, link = ?, notes = ? WHERE id = ?',
      status, deliveredOn(status, cur.delivered_on), link, notes, id);
  }
  return first(db, `${SELECT} WHERE d.id = ?`, id);
}

/** Deletes a deliverable and returns its booking id. */
export async function deleteDeliverable(db: D1Database, id: number) {
  const { booking_id } = await mustFind<{ booking_id: number }>(db, 'SELECT booking_id FROM deliverables WHERE id = ?', id);
  await run(db, 'DELETE FROM deliverables WHERE id = ?', id);
  return booking_id;
}
