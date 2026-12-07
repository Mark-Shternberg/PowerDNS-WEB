import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(directory, '../..');
const output = join(directory, '.preview');
const port = Number(process.env.PDNS_STAND_HTTP_PORT || 5198);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PDNS_STAND_HTTP_PORT');

const result = spawnSync('dotnet', ['run', '--project', join(directory, 'Stand.csproj'), '--', root, output], {
    cwd: root,
    stdio: 'inherit'
});
if (result.status !== 0) process.exit(result.status ?? 1);

await cp(join(root, 'wwwroot'), output, { recursive: true });
await cp(join(directory, 'stand.js'), join(output, 'stand.js'));
await writeFile(join(output, 'index.html'), '<!doctype html><html lang="ru"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/ru/zones.html"><title>PowerDNS Web</title><a href="/ru/zones.html">Открыть стенд</a></html>');
if (process.argv.includes('--build-only')) {
    console.log('Static files: ' + output);
    process.exit(0);
}

const contentTypes = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
    '.ico': 'image/x-icon', '.png': 'image/png'
};
const server = createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
    }
    try {
        const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
        const file = resolve(output, path === '/' ? 'index.html' : '.' + path);
        if (!file.startsWith(output + sep)) {
            response.writeHead(404).end();
            return;
        }
        const body = await readFile(file);
        response.writeHead(200, {
            'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
            'Cache-Control': 'no-store'
        }).end(request.method === 'HEAD' ? undefined : body);
    } catch {
        response.writeHead(404).end();
    }
});
server.listen(port, '127.0.0.1', () => console.log(`PowerDNS Web UI stand: http://127.0.0.1:${port}/`));
