// Deliverables table (booking page, Deliverables page, dashboard) and the
// add/edit form. Anyone who may change an item can move its status on the
// spot; owners also edit it and send the "ready" message to the client.
import { api, useApi } from '../lib/api';
import { bsLabel, todayIso } from '../lib/bs';
import { daysLeft, isOverdue } from '../lib/deliverables';
import { deliveryReady } from '../lib/messages';
import {
  DELIVERABLE_KIND_LABEL, DELIVERABLE_STATUS_LABEL, ROLE_LABEL,
  type Deliverable, type DeliverableKind, type DeliverableStatus, type Me, type Person,
} from '../lib/types';
import { BsDateInput } from './BsDateInput';
import { ErrorNote, Field, Options, useForm, useSave } from './forms';
import { WhatsAppButton } from './WhatsAppButton';

/** Fields the API takes for a deliverable. */
export const editable = (d: Partial<Deliverable>) => ({
  kind: d.kind ?? 'photos', title: d.title ?? '', due_date: d.due_date ?? null, assignee_id: d.assignee_id ?? null,
  status: d.status ?? 'not_started', link: d.link ?? '', notes: d.notes ?? '',
});

function DueCell({ d }: { d: Deliverable }) {
  if (!d.due_date) return <span class="muted">—</span>;
  const left = daysLeft(d)!;
  const late = isOverdue(d);
  return (
    <>
      {bsLabel(d.due_date)}<br />
      <small class={late ? 'neg' : 'muted'}>
        {d.status === 'delivered' ? `delivered ${d.delivered_on ? bsLabel(d.delivered_on) : ''}` : late ? `${-left} days late` : left === 0 ? 'due today' : `in ${left} days`}
      </small>
    </>
  );
}

interface TableProps {
  items: Deliverable[];
  me: Me;
  showBooking?: boolean;
  onSaved: (d: Deliverable) => void;
  onEdit?: (d: Deliverable) => void;
}

export function DeliverablesTable({ items, me, showBooking = false, onSaved, onEdit }: TableProps) {
  const save = useSave();
  const owner = me.access === 'owner';
  const canChange = (d: Deliverable) => owner || d.assignee_id === me.personId;
  const setStatus = (d: Deliverable, status: DeliverableStatus) => {
    const link = status === 'delivered' && !d.link ? prompt('Delivery link (Google Drive, Pixieset…), or leave empty:') ?? '' : d.link;
    save.run(async () => onSaved(await api<Deliverable>(`/deliverables/${d.id}`, 'PUT', { ...editable(d), status, link })));
  };

  if (!items.length) return <p class="muted">Nothing here.</p>;
  return (
    <>
      <ErrorNote error={save.error} />
      <table class="tbl">
        <thead><tr><th>Deliverable</th>{showBooking && <th>Booking</th>}<th>Due (BS)</th><th>Editor</th><th>Status</th><th /></tr></thead>
        <tbody>{items.map((d) => (
          <tr class={`${d.status === 'delivered' ? 'inactive' : ''}${isOverdue(d) ? ' late' : ''}`}>
            <td>
              <b>{d.title}</b><br /><small class="muted">{DELIVERABLE_KIND_LABEL[d.kind]}</small>
              {d.link && <> · <a href={d.link} target="_blank" rel="noopener">Link</a></>}
              {d.notes && <><br /><small class="muted pre">{d.notes}</small></>}
            </td>
            {showBooking && <td>{owner ? <a href={`#/bookings/${d.booking_id}`}>{d.booking_title}</a> : d.booking_title}<br /><small class="muted">{d.client_name}</small></td>}
            <td><DueCell d={d} /></td>
            <td>{d.assignee_name ?? <span class="warn">Not assigned</span>}</td>
            <td>
              {canChange(d) ? (
                <select class={`st st-${d.status}`} value={d.status} disabled={save.busy} onChange={(e) => setStatus(d, e.currentTarget.value as DeliverableStatus)}>
                  <Options labels={DELIVERABLE_STATUS_LABEL} />
                </select>
              ) : <span class={`tag st-${d.status}`}>{DELIVERABLE_STATUS_LABEL[d.status]}</span>}
            </td>
            <td class="actions">
              {owner && onEdit && <button class="link" onClick={() => onEdit(d)}>Edit</button>}
              {owner && d.status === 'delivered' && (
                <WhatsAppButton small phone={d.client_phone} message={deliveryReady(d, { title: d.booking_title, client_name: d.client_name })}>Tell client</WhatsAppButton>
              )}
            </td>
          </tr>
        ))}</tbody>
      </table>
    </>
  );
}

interface FormProps {
  initial: Partial<Deliverable>;
  onSave: (values: ReturnType<typeof editable>) => Promise<unknown>;
  onCancel: () => void;
  onDelete?: () => Promise<unknown>;
}

/** Add or edit one deliverable (owners). */
export function DeliverableForm({ initial, onSave, onCancel, onDelete }: FormProps) {
  const people = useApi<Person[]>('/people');
  const form = useForm(editable(initial));
  const save = useSave();
  const v = form.values;
  // Editors first, then everyone else who is active.
  const active = (people.data ?? []).filter((p) => p.active !== false);
  const editors = [...active.filter((p) => p.roles.includes('editor')), ...active.filter((p) => !p.roles.includes('editor'))];

  return (
    <form class="card" onSubmit={(e) => { e.preventDefault(); save.run(() => onSave({ ...v, assignee_id: v.assignee_id ? Number(v.assignee_id) : null })); }}>
      <h2>{initial.id ? `Edit ${initial.title}` : 'New deliverable'}</h2>
      <div class="grid">
        <Field label="What"><input required value={v.title} onInput={form.on('title')} placeholder="e.g. Highlight film" /></Field>
        <Field label="Type"><select value={v.kind} onChange={(e) => form.set('kind', e.currentTarget.value as DeliverableKind)}><Options labels={DELIVERABLE_KIND_LABEL} /></select></Field>
        <Field label="Due (BS)">
          {v.due_date
            ? <span class="row"><BsDateInput value={v.due_date} onChange={(d) => form.set('due_date', d)} /><button type="button" class="link" onClick={() => form.set('due_date', null)}>No due date</button></span>
            : <button type="button" class="btn ghost sm" onClick={() => form.set('due_date', initial.due_date ?? todayIso())}>Set a due date</button>}
        </Field>
        <Field label="Editor">
          <select value={v.assignee_id ?? ''} onChange={(e) => form.set('assignee_id', e.currentTarget.value ? Number(e.currentTarget.value) : null)}>
            <option value="">Not assigned</option>
            {editors.map((p) => <option value={p.id}>{p.name}{p.roles.length ? ` · ${p.roles.map((r) => ROLE_LABEL[r]).join(', ')}` : ''}</option>)}
          </select>
        </Field>
        <Field label="Status"><select value={v.status} onChange={(e) => form.set('status', e.currentTarget.value as DeliverableStatus)}><Options labels={DELIVERABLE_STATUS_LABEL} /></select></Field>
        <Field label="Delivery link" wide hint="Google Drive, Pixieset or YouTube link the client gets"><input type="url" value={v.link} onInput={form.on('link')} placeholder="https://" /></Field>
        <Field label="Notes" wide><textarea rows={2} value={v.notes} onInput={form.on('notes')} placeholder="Song choice, album size, client's favourite photos…" /></Field>
      </div>
      <ErrorNote error={save.error || people.error} />
      <div class="row">
        <button class="btn" disabled={save.busy}>{save.busy ? 'Saving…' : 'Save'}</button>
        <button type="button" class="btn ghost" onClick={onCancel}>Cancel</button>
        {onDelete && <button type="button" class="link danger" onClick={() => confirm(`Delete "${initial.title}"?`) && save.run(onDelete)}>Delete</button>}
      </div>
    </form>
  );
}
