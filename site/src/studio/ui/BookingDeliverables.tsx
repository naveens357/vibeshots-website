// Deliverables on a booking page (owners): the usual set in one click, add, edit, status.
import { useState } from 'preact/hooks';
import { api } from '../lib/api';
import { presetItems } from '../lib/deliverables';
import type { Booking, Deliverable, Me } from '../lib/types';
import { DeliverableForm, DeliverablesTable } from './Deliverables';
import { ErrorNote, useSave } from './forms';

interface Props { b: Booking; me: Me; onChange: (b: Booking) => void }

export function BookingDeliverables({ b, me, onChange }: Props) {
  const [editing, setEditing] = useState<Deliverable | 'new' | null>(null);
  const save = useSave();
  const presets = presetItems(b.kind, b.events.at(-1)?.date ?? null, b.deliverables);
  const replace = (d: Deliverable) => onChange({ ...b, deliverables: b.deliverables.map((x) => (x.id === d.id ? d : x)) });
  const addPresets = () => save.run(async () => onChange(await api<Booking>(`/bookings/${b.id}/deliverables`, 'POST', { items: presets })));

  return (
    <section class="group">
      <h2>Deliverables <small>({b.deliverables.length})</small>
        <button class="btn sm" onClick={() => setEditing('new')}>Add deliverable</button>
        {presets.length > 0 && <button class="btn ghost sm" disabled={save.busy} onClick={addPresets}>Add the usual: {presets.map((p) => p.title).join(', ')}</button>}
      </h2>
      <ErrorNote error={save.error} />
      {editing === 'new' && (
        <DeliverableForm initial={{ due_date: presets[0]?.due_date ?? null }} onCancel={() => setEditing(null)}
          onSave={async (v) => { onChange(await api<Booking>(`/bookings/${b.id}/deliverables`, 'POST', v)); setEditing(null); }} />
      )}
      {editing && editing !== 'new' && (
        <DeliverableForm initial={editing} onCancel={() => setEditing(null)}
          onSave={async (v) => { replace(await api<Deliverable>(`/deliverables/${editing.id}`, 'PUT', v)); setEditing(null); }}
          onDelete={async () => { onChange(await api<Booking>(`/deliverables/${editing.id}`, 'DELETE')); setEditing(null); }} />
      )}
      <DeliverablesTable items={b.deliverables} me={me} onSaved={replace} onEdit={setEditing} />
    </section>
  );
}
