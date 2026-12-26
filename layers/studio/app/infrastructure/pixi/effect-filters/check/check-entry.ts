/**
 * The browser side of `pnpm effects:check`: the filters cannot run in vitest. Draws with the real
 * filter classes and the real engine, and posts the errors (in 8-bit steps, premultiplied) to the
 * script that serves the page.
 */
import { backdropBench } from './backdrop-bench';
import { backdropCases } from './backdrop-cases';
import type { CaseResult } from './check-kit';
import { composeCases } from './compose-cases';
import { edgeCases } from './edge-cases';
import { engineCases } from './engine-cases';
import { lutCases } from './lut-cases';
import { neighborCases } from './neighbor-cases';
import { goldenCases } from './per-pixel-cases';

const cases = async (): Promise<CaseResult[]> => [
  ...(await goldenCases()),
  ...(await composeCases()),
  ...(await neighborCases()),
  ...(await edgeCases()),
  ...(await engineCases()),
  ...(await lutCases()),
  ...(await backdropCases()),
];

const run = location.search === '?bench' ? backdropBench : cases;

/** What the page logged, such as a shader that did not link. */
const logged: string[] = [];
for (const level of ['warn', 'error', 'log', 'groupCollapsed'] as const) {
  console[level] = (...values: unknown[]) => void logged.push(values.map(String).join(' '));
}

const send = (body: object): void => {
  void fetch('/results', { method: 'POST', body: JSON.stringify({ ...body, logged: [...new Set(logged)] }) });
};

run().then(
  (results) => send({ results }),
  (error: unknown) => send({ error: error instanceof Error ? `${error.message}\n${error.stack}` : String(error) }),
);
