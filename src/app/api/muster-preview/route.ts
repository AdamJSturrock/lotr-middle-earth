import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const dynamic = 'force-dynamic';

// Local artist previews stay out of public/, builds and the asset CDN.
const files = new Set(['saruman.glb', 'grima.glb', 'saruman.json', 'grima.json', 'contours.json', 'guides.json', 'train.json']);

export async function GET(request: Request) {
  const host = request.headers.get('host') ?? '';
  const file = new URL(request.url).searchParams.get('file');
  if (process.env.NODE_ENV !== 'development' || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
    || request.headers.get('sec-fetch-site') !== 'same-origin' || !file || !files.has(file)) {
    return new Response(null, { status: 404 });
  }
  const headers = {
    'Cache-Control': 'private, no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Type': file.endsWith('.glb') ? 'model/gltf-binary' : 'application/json',
  };
  try {
    const data = await readFile(join(process.cwd(), '.muster-private', file));
    return new Response(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), { headers });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 204, headers });
    throw error;
  }
}
