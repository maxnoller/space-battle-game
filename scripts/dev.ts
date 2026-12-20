// Dev server: Bun bundles index.html on the fly (with hot reload); public/, the Draco
// decoder and the web fonts are served as plain files. `bun scripts/dev.ts --dist` serves a finished build instead.
import index from '../index.html';
import { DIST, DRACO, PUBLIC, fontSource, inside } from './paths';

const dist = process.argv.includes('--dist');
const port = Number(process.env.PORT ?? (dist ? 4173 : 5173));

async function file(dir: string, path: string): Promise<Response | null> {
  const p = inside(dir, path);
  if (!p) return null;
  const f = Bun.file(p);
  return (await f.exists()) ? new Response(f) : null;
}

const notFound = () => new Response('Not found', { status: 404 });

const server = dist
  ? Bun.serve({
      port,
      async fetch(req) {
        const path = decodeURIComponent(new URL(req.url).pathname);
        return (await file(DIST, path === '/' ? '/index.html' : path)) ?? notFound();
      },
    })
  : Bun.serve({
      port,
      routes: { '/': index },
      development: { hmr: true, console: true },
      async fetch(req) {
        const path = decodeURIComponent(new URL(req.url).pathname);
        if (path.startsWith('/draco/')) return (await file(DRACO, path.slice('/draco'.length))) ?? notFound();
        if (path.startsWith('/fonts/')) {
          const src = fontSource(path.slice('/fonts/'.length));
          return src ? new Response(Bun.file(src)) : notFound();
        }
        return (await file(PUBLIC, path)) ?? notFound();
      },
    });

console.log(`Void Armada ${dist ? '(dist)' : 'dev server'}: ${server.url}`);
