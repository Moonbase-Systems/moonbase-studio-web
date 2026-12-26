/**
 * Draw every effect with the real Pixi filters in headless Chromium and compare the pixels with
 * the formulas of `element-effects.md`.
 *
 * `pnpm effects:check` bundles the check page, opens it and prints the largest error per effect.
 * `--verbose` prints every case. `--bench` times paints with backdrop blurs instead.
 * `EFFECT_CHECK_BROWSER` names a Chromium when Playwright's headless
 * shell is not installed; `--serve` only prints the address, to open it in any browser.
 * `EFFECT_CHECK_ANGLE` picks another ANGLE backend than SwiftShader, such as `gl-egl` for a GPU.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const studioRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(studioRoot, 'layers/studio/app/infrastructure/pixi/effect-filters/check/check-entry.ts');
const TIMEOUT_MS = 180_000;

type CaseResult = { group: string; name: string; error: number; tolerance: number; detail?: string };

const headlessShell = (): string | undefined => {
  const cache = join(homedir(), '.cache/ms-playwright');
  if (!existsSync(cache)) {
    return undefined;
  }
  return readdirSync(cache)
    .filter((name) => name.startsWith('chromium_headless_shell-'))
    .sort()
    .reverse()
    .map((name) => join(cache, name, 'chrome-headless-shell-linux64/chrome-headless-shell'))
    .find((path) => existsSync(path));
};

const bundle = await build({ entryPoints: [entry], bundle: true, format: 'esm', write: false, logLevel: 'warning' });
const script = bundle.outputFiles[0]!.text;

let finish: (body: string) => void = () => undefined;
const posted = new Promise<string>((done) => {
  finish = done;
});

const server = createServer((request, response) => {
  if (request.url === '/' || request.url === '/?bench') {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end('<!doctype html><meta charset="utf-8"><script type="module" src="/check.js"></script>');
  } else if (request.url === '/check.js') {
    response.setHeader('content-type', 'text/javascript; charset=utf-8');
    response.end(script);
  } else if (request.url === '/results' && request.method === 'POST') {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      response.writeHead(204).end();
      finish(Buffer.concat(chunks).toString('utf8'));
    });
  } else {
    response.writeHead(404).end();
  }
});
await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
const bench = process.argv.includes('--bench');
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/${bench ? '?bench' : ''}`;

const serveOnly = process.argv.includes('--serve');
let browser: ReturnType<typeof spawn> | null = null;
let profile: string | null = null;
let timer: NodeJS.Timeout | undefined;
try {
  if (serveOnly) {
    console.log(`Open ${url}`);
  } else {
    const path = process.env.EFFECT_CHECK_BROWSER ?? headlessShell();
    if (!path) {
      throw new Error('No Chromium found. Set EFFECT_CHECK_BROWSER or use --serve');
    }
    profile = mkdtempSync(join(tmpdir(), 'moonbase-effects-'));
    browser = spawn(
      path,
      [
        '--headless',
        '--no-sandbox',
        `--use-angle=${process.env.EFFECT_CHECK_ANGLE ?? 'swiftshader'}`,
        '--enable-unsafe-swiftshader',
        '--force-device-scale-factor=1',
        '--remote-debugging-port=0',
        `--user-data-dir=${profile}`,
        url,
      ],
      { stdio: 'ignore' },
    );
  }
  const timeout = new Promise<never>((_, reject) => {
    if (!serveOnly) {
      timer = setTimeout(() => reject(new Error('The browser did not answer. Try --serve')), TIMEOUT_MS);
    }
  });
  const answer = JSON.parse(await Promise.race([posted, timeout])) as {
    results?: CaseResult[];
    error?: string;
    logged?: string[];
  };
  for (const line of answer.logged ?? []) {
    console.log(`browser: ${line.slice(0, 2000)}`);
  }
  if (!answer.results) {
    throw new Error(answer.error ?? 'The page sent nothing');
  }

  // The bench has times, not errors.
  const failed = bench ? [] : answer.results.filter((result) => !(result.error <= result.tolerance));
  const groups = new Map<string, CaseResult[]>();
  for (const result of answer.results) {
    groups.set(result.group, [...(groups.get(result.group) ?? []), result]);
  }
  console.log(`group               cases  ${bench ? 'slowest (ms)' : 'max error (of 255)'}`);
  for (const [group, results] of groups) {
    const worst = Math.max(...results.map((result) => result.error));
    console.log(`${group.padEnd(20)}${String(results.length).padEnd(7)}${worst.toFixed(2)}`);
  }
  for (const result of bench || process.argv.includes('--verbose') ? answer.results : failed) {
    const { group, name, error, tolerance, detail } = result;
    console.log(`${group}: ${name}: ${error.toFixed(2)} ${bench ? '' : `(limit ${tolerance}) `} ${detail ?? ''}`);
  }
  console.log(`${answer.results.length} cases, ${failed.length} over their limit`);
  process.exitCode = failed.length ? 1 : 0;
} finally {
  clearTimeout(timer);
  // Only the browser this run started.
  browser?.kill();
  server.closeAllConnections();
  server.close();
  if (profile) {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
