// List of website entries the studio photo uploader can add to. Built with the
// site; served only to signed-in team members (everything under /studio goes
// through the Worker's login check).
import { newestFirst } from '../../lib/content';

/** Public page of each collection, so the uploader can link to the result. */
const PAGES = { stories: '/weddings/', prewedding: '/pre-weddings/', projects: '/commercial/' } as const;

export async function GET() {
  const lists = await Promise.all((Object.keys(PAGES) as (keyof typeof PAGES)[]).map(async (collection) =>
    (await newestFirst(collection)).map((e) => ({
      collection,
      slug: e.id,
      title: e.data.title,
      date: e.data.date.toISOString().slice(0, 10),
      cover: e.data.cover,
      photos: e.data.gallery.length,
      url: `${PAGES[collection]}${e.id}/`,
    }))));
  return new Response(JSON.stringify({ pages: PAGES, entries: lists.flat() }), { headers: { 'Content-Type': 'application/json' } });
}
