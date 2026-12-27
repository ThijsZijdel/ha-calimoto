import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

const exportDir = process.env.CALIMOTO_EXPORT_DIR ?? fileURLToPath(new URL('../out', import.meta.url));
const exportFile = /^\/(?:account|bikes|rides|routes|summary|(?:points|routes)\/[\w-]+)\.json$/;

function serveLocalExport(server) {
  server.middlewares.use('/data', async (request, response) => {
    const file = request.url?.split('?')[0] ?? '';
    response.setHeader('Cache-Control', 'no-store');
    if (!exportFile.test(file)) {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    try {
      const data = await readFile(join(exportDir, 'data', file));
      response.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': data.length,
        'X-Content-Type-Options': 'nosniff',
      }).end(request.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (error.code === 'ENOENT') {
        response.writeHead(404).end('Export file not found. Run npm run download from the repository root.');
        return;
      }
      console.error('Could not read the preview export', error);
      response.writeHead(500).end('Could not read the export file.');
    }
  });
}

export default defineConfig({
  integrations: [react()],
  // Older checkouts may have a private export linked inside public/.
  publicDir: './static',
  server: { host: '127.0.0.1', port: 4331 },
  devToolbar: { enabled: false },
  vite: {
    plugins: [{
      name: 'local-calimoto-export',
      configureServer: serveLocalExport,
    }],
    server: {
      fs: {
        allow: [
          fileURLToPath(new URL('.', import.meta.url)),
          fileURLToPath(new URL('../src/lib/ride.ts', import.meta.url)),
        ],
      },
    },
  },
});
