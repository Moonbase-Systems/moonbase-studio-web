/**
 * Record what Chrome's Web Audio computes, as goldens for Bridge's DSP tests.
 *
 * `pnpm bridge:audio-goldens` serves audio-goldens.html and opens it in headless Chrome or Edge on
 * Windows (WSL starts the .exe). `--serve` only prints the address, to open it in any Chromium.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const studioRoot = resolve(scriptsDir, '..');
const outDir = resolve(studioRoot, '../moonbase-bridge/crates/bridge-audio/tests/goldens');
const FILES = ['biquad.json', 'compressor.json', 'worklets.json'] as const;
const TIMEOUT_MS = 120_000;
const browsers = [
  process.env.AUDIO_GOLDENS_BROWSER,
  '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
  '/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

const run = (command: string, args: string[]): string =>
  execFileSync(command, args, { cwd: '/mnt/c', encoding: 'utf8' }).trim();

let held: ServerResponse | null = null;
let posted = false;
let finish: (body: string) => void = () => undefined;
const results = new Promise<string>((done) => {
  finish = done;
});

const server = createServer((request, response) => {
  const path = request.url ?? '/';
  const worklet = /^\/audio-worklets\/([a-z-]+\.js)$/.exec(path);
  if (path === '/') {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(readFileSync(join(scriptsDir, 'audio-goldens.html')));
  } else if (worklet) {
    response.setHeader('content-type', 'text/javascript');
    response.end(readFileSync(join(studioRoot, 'public/audio-worklets', worklet[1]!)));
  } else if (path === '/hold') {
    if (posted) {
      response.writeHead(204).end();
    } else {
      held = response;
    }
  } else if (path === '/results' && request.method === 'POST') {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      posted = true;
      response.writeHead(204).end();
      held?.writeHead(204).end();
      finish(Buffer.concat(chunks).toString('utf8'));
    });
  } else {
    response.writeHead(404).end();
  }
});
await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
const url = `http://localhost:${(server.address() as AddressInfo).port}/`;

const serveOnly = process.argv.includes('--serve');
let profile: string | null = null;
let timer: NodeJS.Timeout | undefined;
try {
  if (serveOnly) {
    console.log(`Open ${url} in Chrome`);
  } else {
    const browser = browsers.find((path) => path && existsSync(path));
    if (!browser) {
      throw new Error('No Chrome or Edge found. Set AUDIO_GOLDENS_BROWSER or use --serve');
    }
    const temp = run('wslpath', ['-u', run('cmd.exe', ['/c', 'echo %TEMP%'])]);
    profile = mkdtempSync(join(temp, 'moonbase-goldens-'));
    const userData = run('wslpath', ['-w', profile]);
    spawn(
      browser,
      [
        '--headless=new',
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${userData}`,
        '--dump-dom',
        url,
      ],
      { cwd: '/mnt/c', stdio: 'ignore' },
    ).unref();
  }
  const timeout = new Promise<never>((_, reject) => {
    if (!serveOnly) {
      timer = setTimeout(() => reject(new Error('The browser did not answer. Try --serve')), TIMEOUT_MS);
    }
  });
  const files = JSON.parse(await Promise.race([results, timeout])) as Record<string, unknown>;
  if (typeof files.error === 'string') {
    throw new Error(files.error);
  }
  mkdirSync(outDir, { recursive: true });
  for (const name of FILES) {
    if (!files[name]) {
      throw new Error(`The page sent no ${name}`);
    }
    writeFileSync(join(outDir, name), `${JSON.stringify(files[name])}\n`);
  }
  console.log(`Wrote ${FILES.join(', ')} to ${outDir}`);
} finally {
  clearTimeout(timer);
  if (profile) {
    // Only the browser of this run: its command line names the profile made above.
    const filter = `$_.CommandLine -like '*${basename(profile)}*' -and $_.ProcessId -ne $PID`;
    run('powershell.exe', [
      '-NoProfile',
      '-Command',
      `Get-CimInstance Win32_Process | Where-Object { ${filter} } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; exit 0`,
    ]);
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
  server.closeAllConnections();
  server.close();
}
