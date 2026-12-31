// Serves dist/source at /source/ — an installable Stash plugin source.
// In Stash: Settings → Plugins → Available plugins → Add source, URL
// https://<host>/source/index.yml
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

const DIR = path.resolve(import.meta.dirname, '..', 'dist', 'source');
const APK = path.resolve(DIR, '..', 'android', 'lounge-tv.apk');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.apk': 'application/vnd.android.package-archive', '.yml': 'application/yaml; charset=utf-8', '.zip': 'application/zip' };

export function serve(port = Number(process.env.PORT ?? 3000)) {
  createServer(async (req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/source\//, '')) || 'index.html';
    // The TV app, at an address short enough to type with a remote.
    const file = name === 'tv.apk' ? APK : path.join(DIR, name);
    if (!name || (file !== APK && !file.startsWith(DIR + path.sep))) {
      res.writeHead(404).end('not found\n');
      return;
    }
    try {
      const info = await stat(file);
      const head = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' };
      const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); // Safari asks for videos in parts
      if (part && Number(part[1]) < info.size) {
        const start = Number(part[1]), end = Math.min(part[2] ? Number(part[2]) : info.size - 1, info.size - 1);
        res.writeHead(206, { ...head, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${info.size}` });
        createReadStream(file, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, { ...head, 'content-length': info.size });
      createReadStream(file).pipe(res);
    } catch {
      res.writeHead(404).end('not found\n');
    }
  }).listen(port, '0.0.0.0', () => console.log(`plugin source on :${port}/source/index.yml`));
}

if (import.meta.url === `file://${process.argv[1]}`) serve();
