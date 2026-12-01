// Photo uploader: pick a wedding story, pre-wedding shoot or commercial
// project (or start a new story), drop photos, and publish. Photos are turned
// into WebP here in the browser, sent to GitHub, and committed in one go; the
// website rebuilds by itself a minute or two later.
import { useState } from 'preact/hooks';
import { api, useApi } from '../lib/api';
import { bsLabel, nepalDay, todayIso } from '../lib/bs';
import { FULL, SMALL, baseName, decode, encode, layoutFor, toBase64 } from '../lib/images';
import { BsDateInput } from '../ui/BsDateInput';
import { ErrorNote, Field, Loading, Options, useSave } from '../ui/forms';

type Collection = 'stories' | 'prewedding' | 'projects';
const COLLECTION_LABEL: Record<Collection, string> = { stories: 'Wedding story', prewedding: 'Pre-wedding shoot', projects: 'Commercial project' };
const LAYOUT_LABEL = { full: 'Full width', half: 'Half (pairs)', third: 'Third (rows of 3)', center: 'Centred' };
const MAX = 60;

interface Entry { collection: Collection; slug: string; title: string; date: string; cover: string; photos: number; url: string }
interface ContentIndex { pages: Record<Collection, string>; entries: Entry[] }
interface Upload { id: number; collection: Collection; slug: string; title: string; photo_count: number; commit_sha: string; person_name: string | null; created_at: string }
interface Pick { file: File; preview: string; alt: string; layout: keyof typeof LAYOUT_LABEL; cover: boolean }
interface Done { url: string; title: string; page: string; count: number }

export function Upload() {
  const index = useApi<ContentIndex>('/studio/content.json');
  const history = useApi<Upload[]>('/uploads');
  const [collection, setCollection] = useState<Collection>('stories');
  const [target, setTarget] = useState<string>(''); // slug, or '' for a new entry
  const [created, setCreated] = useState({ title: '', date: todayIso(), place: '' });
  const [picks, setPicks] = useState<Pick[]>([]);
  const [progress, setProgress] = useState('');
  const [done, setDone] = useState<Done | null>(null);
  const save = useSave();

  const entries = (index.data?.entries ?? []).filter((e) => e.collection === collection);
  const canCreate = collection !== 'projects';
  const creating = !target && canCreate;
  const entry = entries.find((e) => e.slug === target);

  const addFiles = async (files: FileList | null) => {
    const list = [...(files ?? [])].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    const room = MAX - picks.length;
    const added: Pick[] = [];
    const unreadable: string[] = [];
    for (const file of list.slice(0, room)) {
      try {
        const img = await decode(file);
        added.push({ file, preview: URL.createObjectURL(file), alt: '', layout: layoutFor(img.width, img.height), cover: false });
        img.close();
      } catch {
        unreadable.push(file.name);
      }
    }
    setPicks((p) => [...p, ...added]);
    const notes = [
      unreadable.length && `This browser cannot read ${unreadable.join(', ')}. Export them as JPEG (HEIC and RAW are not supported).`,
      list.length > room && `Only ${MAX} photos per upload. Publish these, then add the rest.`,
    ].filter(Boolean);
    if (notes.length) alert(notes.join('\n\n'));
  };
  const update = (i: number, patch: Partial<Pick>) =>
    setPicks((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : patch.cover ? { ...x, cover: false } : x)));
  const remove = (i: number) => setPicks((p) => { URL.revokeObjectURL(p[i].preview); return p.filter((_, j) => j !== i); });

  const publish = () => save.run(async () => {
    if (!picks.length) throw new Error('Add some photos first.');
    if (creating && !created.title.trim()) throw new Error('Give the new entry a name.');
    if (!creating && !entry) throw new Error('Choose where the photos go.');
    const photos = [];
    for (const [i, p] of picks.entries()) {
      setProgress(`Converting and sending photo ${i + 1} of ${picks.length}…`);
      const img = await decode(p.file);
      const full = await encode(img, FULL);
      const small = await encode(img, SMALL);
      img.close();
      const [a, b] = await Promise.all([full, small].map(async (c) => api<{ sha: string }>('/uploads/blob', 'POST', { data: await toBase64(c.blob) })));
      photos.push({ sha: a.sha, small_sha: b.sha, ext: full.ext, name: baseName(p.file.name), alt: p.alt, layout: p.layout, cover: p.cover });
    }
    setProgress('Publishing to the website…');
    const res = await api<{ url: string; slug: string; title: string }>('/uploads/commit', 'POST', {
      collection, photos,
      ...(creating ? { create: { title: created.title, date: created.date, date_bs: bsLabel(created.date).replace(/^\d+ /, ''), place: created.place } } : { slug: target }),
    });
    picks.forEach((p) => URL.revokeObjectURL(p.preview));
    setDone({ url: res.url, title: res.title, page: `${index.data?.pages[collection] ?? '/'}${res.slug}/`, count: photos.length });
    setPicks([]);
    history.reload();
  }).finally(() => setProgress(''));

  if (index.loading && !index.data) return <Loading />;

  return (
    <section>
      <header class="page-head"><div><p class="eyebrow">Website</p><h1>Upload photos</h1></div></header>
      {done && (
        <div class="card ok-box">
          <h2>Sent {done.count} photos to {done.title}</h2>
          <p>The website rebuilds by itself: the photos show on <a href={done.page} target="_blank" rel="noopener">{done.page}</a> in about 2 minutes. To reorder them or change captions, use <a href="/admin/" target="_blank" rel="noopener">Website content</a>.</p>
          <p class="muted"><a href={done.url} target="_blank" rel="noopener">See the change on GitHub</a> · <button class="link" onClick={() => setDone(null)}>Upload more</button></p>
        </div>
      )}
      <ErrorNote error={index.error} />

      <div class="card">
        <h2>1. Where do the photos go?</h2>
        <div class="grid">
          <Field label="Section">
            <select value={collection} onChange={(e) => { setCollection(e.currentTarget.value as Collection); setTarget(''); }}><Options labels={COLLECTION_LABEL} /></select>
          </Field>
          <Field label={COLLECTION_LABEL[collection]}>
            <select value={target} onChange={(e) => setTarget(e.currentTarget.value)}>
              {canCreate ? <option value="">+ New {COLLECTION_LABEL[collection].toLowerCase()}</option> : <option value="">Choose…</option>}
              {entries.map((e) => <option value={e.slug}>{e.title} · {bsLabel(e.date)} · {e.photos} photos</option>)}
            </select>
          </Field>
        </div>
        {creating && (
          <div class="grid">
            <Field label="Name" hint={collection === 'stories' ? 'The couple, e.g. Aashma & Rohan' : 'e.g. Sabin & Puja, Patan'}>
              <input value={created.title} onInput={(e) => setCreated({ ...created, title: e.currentTarget.value })} />
            </Field>
            <Field label="Shoot date (BS)"><BsDateInput value={created.date} onChange={(d) => setCreated({ ...created, date: d })} /></Field>
            <Field label={collection === 'stories' ? 'Venue' : 'Location'}><input value={created.place} onInput={(e) => setCreated({ ...created, place: e.currentTarget.value })} /></Field>
            <p class="muted field wide">The new page goes live with just a title and photos. Add the story text, excerpt and film later in Website content.</p>
          </div>
        )}
        {!creating && entry && <p class="muted">Adding to <a href={entry.url} target="_blank" rel="noopener">{entry.title}</a>, which has {entry.photos} photos now. New photos go at the end of its gallery.</p>}
      </div>

      <div class="card">
        <h2>2. Photos <small>({picks.length}/{MAX})</small></h2>
        <label class="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer?.files ?? null); }}>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple onChange={(e) => { addFiles(e.currentTarget.files); e.currentTarget.value = ''; }} />
          <b>Drop photos here or click to choose</b>
          <small class="muted">Edited JPEGs straight from Lightroom are best. They are resized to 2000px and turned into WebP before upload.</small>
        </label>
        <div class="thumbs">
          {picks.map((p, i) => (
            <figure>
              <img src={p.preview} alt="" />
              <figcaption>
                <input placeholder="Describe the photo (for Google)" value={p.alt} onInput={(e) => update(i, { alt: e.currentTarget.value })} />
                <select value={p.layout} onChange={(e) => update(i, { layout: e.currentTarget.value as Pick['layout'] })}><Options labels={LAYOUT_LABEL} /></select>
                <span class="row">
                  <label class="checks"><input type="radio" name="cover" checked={p.cover} onChange={() => update(i, { cover: true })} /> Cover</label>
                  <button type="button" class="link danger" onClick={() => remove(i)}>Remove</button>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      <ErrorNote error={save.error} />
      <div class="row">
        <button class="btn" disabled={save.busy || !picks.length} onClick={publish}>{save.busy ? 'Working…' : `Publish ${picks.length || ''} photos`}</button>
        {progress && <span class="muted">{progress}</span>}
      </div>

      <section class="group">
        <h2>Recent uploads</h2>
        {(history.data ?? []).length === 0 ? <p class="muted">Nothing uploaded from here yet.</p> : (
          <table class="tbl compact">
            <tbody>{history.data!.map((u) => (
              <tr>
                <td>{bsLabel(nepalDay(u.created_at))}</td>
                <td><a href={`${index.data?.pages[u.collection] ?? '/'}${u.slug}/`} target="_blank" rel="noopener">{u.title}</a><br /><small class="muted">{COLLECTION_LABEL[u.collection]}</small></td>
                <td>{u.photo_count} photos</td>
                <td>{u.person_name ?? '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </section>
  );
}
