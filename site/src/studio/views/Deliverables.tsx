// Every open deliverable across bookings (owners) or the ones assigned to you (staff),
// with overdue items first.
import { useState } from 'preact/hooks';
import { useApi } from '../lib/api';
import { isOverdue } from '../lib/deliverables';
import type { Deliverable, Me } from '../lib/types';
import { DeliverablesTable } from '../ui/Deliverables';
import { ErrorNote, Loading } from '../ui/forms';

const FILTERS = { open: 'Still to deliver', late: 'Overdue', review: 'Client review', delivered: 'Delivered', all: 'All' } as const;
type Filter = keyof typeof FILTERS;

const matches: Record<Filter, (d: Deliverable) => boolean> = {
  open: (d) => d.status !== 'delivered',
  late: (d) => isOverdue(d),
  review: (d) => d.status === 'client_review',
  delivered: (d) => d.status === 'delivered',
  all: () => true,
};

export function Deliverables({ me }: { me: Me }) {
  const { data, error, loading, setData } = useApi<Deliverable[]>('/deliverables');
  const [filter, setFilter] = useState<Filter>('open');
  const [who, setWho] = useState<string>('all');
  const owner = me.access === 'owner';
  const all = data ?? [];
  const editors = [...new Map(all.filter((d) => d.assignee_id).map((d) => [d.assignee_id!, d.assignee_name!])).entries()];
  const rows = all.filter(matches[filter]).filter((d) => who === 'all' || String(d.assignee_id ?? 'none') === who);
  const late = all.filter((d) => isOverdue(d)).length;

  return (
    <section>
      <header class="page-head">
        <div><p class="eyebrow">Deliverables</p><h1>{owner ? 'What we owe clients' : 'My editing'}</h1></div>
      </header>
      {data && (
        <div class="stats">
          <div><b>{all.filter(matches.open).length}</b><span>still to deliver</span></div>
          <div class={late ? 'alert' : ''}><b>{late}</b><span>overdue</span></div>
          <div><b>{all.filter(matches.review).length}</b><span>with the client for review</span></div>
          <div><b>{all.filter((d) => d.status !== 'delivered' && !d.assignee_id).length}</b><span>without an editor</span></div>
        </div>
      )}
      <div class="row filters">
        <select value={filter} onChange={(e) => setFilter(e.currentTarget.value as Filter)}>
          {Object.entries(FILTERS).map(([k, l]) => <option value={k}>{l}</option>)}
        </select>
        {owner && (
          <select value={who} onChange={(e) => setWho(e.currentTarget.value)}>
            <option value="all">Every editor</option>
            <option value="none">Not assigned</option>
            {editors.map(([id, name]) => <option value={id}>{name}</option>)}
          </select>
        )}
        {owner && <small class="muted">Add deliverables on each booking's page.</small>}
      </div>
      <ErrorNote error={error} />
      {loading && !data && <Loading />}
      {data && (
        <DeliverablesTable items={rows} me={me} showBooking
          onSaved={(d) => setData(all.map((x) => (x.id === d.id ? d : x)))}
          onEdit={owner ? (d) => (location.hash = `#/bookings/${d.booking_id}`) : undefined} />
      )}
    </section>
  );
}
