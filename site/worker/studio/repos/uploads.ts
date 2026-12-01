// Photo uploader: the dashboard converts photos to WebP (a 2000px copy and a
// 900px "-sm" copy, like tools/process.mjs and tools/make-small.mjs), sends
// each file here as a GitHub blob, then asks for one commit that adds them to
// a wedding story, pre-wedding shoot or commercial project. The commit to main
// makes Cloudflare rebuild the site.
import { Document, parseDocument, YAMLSeq } from 'yaml';
import { all, run } from '../db';
import { HttpError } from '../http';
import * as v from '../validate';
import { GitHub, type CommitFile, type GitHubEnv } from '../github';
import type { User } from '../auth';

/** Content the uploader can add photos to. `create` lists the fields a new entry needs. */
export const COLLECTIONS = {
  stories: { label: 'Wedding story', create: true },
  prewedding: { label: 'Pre-wedding shoot', create: true },
  projects: { label: 'Commercial project', create: false },
} as const;
type Collection = keyof typeof COLLECTIONS;

const LAYOUTS = ['full', 'half', 'third', 'center'] as const;
const MAX_PHOTOS = 60;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

const contentPath = (c: Collection, slug: string) => `site/src/content/${c}/${slug}.md`;
const uploadDir = (c: Collection, slug: string) => `site/public/uploads/${c}/${slug}`;

/* ---------- files ---------- */

/** Only WebP or JPEG may reach the public repo: checked by the file's first bytes, not its name. */
function imageKind(base64: string): 'webp' | 'jpeg' | null {
  let head: string;
  try {
    head = atob(base64.slice(0, 24));
  } catch {
    return null;
  }
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'webp';
  if (head.charCodeAt(0) === 0xff && head.charCodeAt(1) === 0xd8 && head.charCodeAt(2) === 0xff) return 'jpeg';
  return null;
}

/** Stores one photo in GitHub (not committed yet) and returns its blob sha. */
export async function uploadBlob(env: GitHubEnv, body: Record<string, unknown>) {
  const data = typeof body.data === 'string' ? body.data : '';
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new HttpError(400, 'data: must be the photo as base64');
  if ((data.length * 3) / 4 > MAX_FILE_BYTES) throw new HttpError(400, 'data: photo is larger than 4 MB after conversion');
  const kind = imageKind(data);
  if (!kind) throw new HttpError(400, 'data: only WebP or JPEG photos can be uploaded');
  return { sha: await new GitHub(env).createBlob(data), kind };
}

/* ---------- commit ---------- */

const slugOf = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

interface Photo { sha: string; small_sha: string; ext: 'webp' | 'jpg'; name: string; alt: string | null; layout: (typeof LAYOUTS)[number]; cover: boolean }

function parsePhotos(body: Record<string, unknown>): Photo[] {
  if (!Array.isArray(body.photos) || !body.photos.length) throw new HttpError(400, 'photos: add at least one photo');
  if (body.photos.length > MAX_PHOTOS) throw new HttpError(400, `photos: at most ${MAX_PHOTOS} per upload`);
  const sha = (p: Record<string, unknown>, f: string) => {
    const s = v.str(p, f, { required: true, max: 40 })!;
    if (!/^[0-9a-f]{40}$/.test(s)) throw new HttpError(400, `${f}: not a valid upload`);
    return s;
  };
  return body.photos.map((p: Record<string, unknown>) => ({
    sha: sha(p, 'sha'),
    small_sha: sha(p, 'small_sha'),
    ext: v.oneOf(p, 'ext', ['webp', 'jpg'] as const, 'webp'),
    name: slugOf(v.str(p, 'name', { max: 120 }) || 'photo') || 'photo',
    alt: v.str(p, 'alt', { max: 300 }),
    layout: v.oneOf(p, 'layout', LAYOUTS, 'half'),
    cover: p.cover === true,
  }));
}

/** Front matter + body of a content file. */
function splitMarkdown(text: string) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new HttpError(500, 'This content file has no front matter; edit it in the content manager instead.');
  return { doc: parseDocument(m[1]), body: m[2] };
}

const joinMarkdown = (doc: Document, body: string) =>
  `---\n${doc.toString({ lineWidth: 0, defaultStringType: 'QUOTE_DOUBLE', defaultKeyType: 'PLAIN' })}---\n${body}`;

/** Front matter for a new story or pre-wedding shoot; the content schema fills in the rest. */
function newEntry(c: Collection, body: Record<string, unknown>) {
  const create = (body.create ?? {}) as Record<string, unknown>;
  if (typeof create !== 'object') throw new HttpError(400, 'create: missing');
  const title = v.str(create, 'title', { required: true, max: 120 })!;
  const date = v.date(create, 'date', { required: true })!;
  const place = v.str(create, 'place', { max: 150 }) ?? '';
  const fields = c === 'stories'
    ? { title, headline: '', date, dateBS: v.str(create, 'date_bs', { max: 40 }) ?? '', venue: place || 'Nepal', excerpt: '', sample: false, featured: false }
    : { title, location: place, date, excerpt: '', sample: false };
  const doc = new Document({ ...fields, cover: '', coverAlt: '', gallery: [] }) as Document;
  return { title, slug: slugOf(v.str(create, 'slug', { max: 60 }) || title), doc, body: '' };
}

/** Next free file names in the folder: "07-name.webp", numbered after what is there. */
function fileNames(existing: string[], photos: Photo[]) {
  const taken = new Set(existing);
  let n = existing.filter((f) => !f.includes('-sm.')).length;
  return photos.map((p) => {
    let base: string;
    do base = `${String(++n).padStart(2, '0')}-${p.name}`; while (taken.has(`${base}.${p.ext}`));
    taken.add(`${base}.${p.ext}`);
    return base;
  });
}

/**
 * Adds the uploaded photos to an entry's gallery (and its cover if asked, or
 * if it has none), or creates a new entry, as one commit on the main branch.
 */
export async function commitUpload(db: D1Database, env: GitHubEnv, user: User, body: Record<string, unknown>) {
  const collection = v.oneOf(body, 'collection', Object.keys(COLLECTIONS) as Collection[]);
  const photos = parsePhotos(body);
  const creating = body.create !== undefined && body.create !== null;
  if (creating && !COLLECTIONS[collection].create) throw new HttpError(400, `create: new ${COLLECTIONS[collection].label.toLowerCase()}s are added in the content manager`);
  const created = creating ? newEntry(collection, body) : null;
  const slug = created ? created.slug : v.str(body, 'slug', { required: true, max: 80 })!;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new HttpError(400, 'slug: not a valid entry name');

  const gh = new GitHub(env);
  let title = created?.title ?? slug;
  const sha = await gh.commit(`${created ? 'Add' : 'Add photos to'} ${collection}/${slug}: ${photos.length} photo${photos.length > 1 ? 's' : ''} (studio upload by ${user.name})`, async (head) => {
    const existing = await gh.readText(contentPath(collection, slug), head);
    if (created && existing !== null) throw new HttpError(400, 'An entry with this name already exists. Pick it under "Add to existing" instead.');
    if (!created && existing === null) throw new HttpError(404, 'That entry is not on the website any more.');
    // Built fresh on every attempt: a retry must not add the photos twice.
    const { doc, body: text } = created ? newEntry(collection, body) : splitMarkdown(existing!);
    title = String(doc.get('title') ?? slug);

    const names = fileNames(await gh.listNames(uploadDir(collection, slug), head), photos);
    let gallery = doc.get('gallery');
    if (!(gallery instanceof YAMLSeq)) {
      gallery = doc.createNode([]);
      doc.set('gallery', gallery);
    }
    const files: CommitFile[] = [];
    photos.forEach((p, i) => {
      const src = `/uploads/${collection}/${slug}/${names[i]}.${p.ext}`;
      files.push({ path: `${uploadDir(collection, slug)}/${names[i]}.${p.ext}`, sha: p.sha });
      files.push({ path: `${uploadDir(collection, slug)}/${names[i]}-sm.${p.ext}`, sha: p.small_sha });
      (gallery as YAMLSeq).add(doc.createNode({ src, alt: p.alt ?? '', tone: 'ivory', label: '', layout: p.layout }));
    });
    const coverIdx = Math.max(0, photos.findIndex((p) => p.cover));
    if (photos.some((p) => p.cover) || !doc.get('cover')) {
      doc.set('cover', `/uploads/${collection}/${slug}/${names[coverIdx]}.${photos[coverIdx].ext}`);
      doc.set('coverAlt', photos[coverIdx].alt ?? '');
    }
    files.push({ path: contentPath(collection, slug), text: joinMarkdown(doc, text) });
    return files;
  });

  await run(db, 'INSERT INTO uploads (person_id, collection, slug, title, photo_count, commit_sha) VALUES (?, ?, ?, ?, ?, ?)',
    user.personId, collection, slug, title, photos.length, sha);
  return { commit: sha, url: `https://github.com/${gh.repo}/commit/${sha}`, collection, slug, title };
}

/** Recent uploads, newest first. */
export const listUploads = (db: D1Database) => all(db,
  `SELECT u.*, p.name AS person_name FROM uploads u LEFT JOIN people p ON p.id = u.person_id ORDER BY u.id DESC LIMIT 30`);
