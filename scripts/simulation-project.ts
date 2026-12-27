/**
 * Write a Studio project for a simulation pack: `pnpm simulation:project <pack dir>`.
 *
 * The pack's `symulacja.json` becomes `projekt-studio.moonbase` beside it, ready for
 * "Importuj z pliku" in Studio. The project is built by the app's own code, so it follows the
 * document format of this checkout. Bridge plays the pack with `--simulate-studio <pack dir>`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The app imports without file extensions, which the bundler resolves and Node does not.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL) {
      for (const candidate of [`${specifier}.ts`, `${specifier}/index.ts`]) {
        const url = new URL(candidate, context.parentURL);
        if (existsSync(fileURLToPath(url))) {
          return { url: url.href, shortCircuit: true };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const app = '../layers/studio/app';
const { buildSimulationProject } = await import(`${app}/application/simulation-project.ts`);
const { serializeExportedProjectFile } = await import(`${app}/serialization/project-file.ts`);
const { encodeProjectPackage } = await import(`${app}/serialization/project-package.ts`);

const argument = process.argv[2];
if (!argument) {
  throw new Error('Usage: pnpm simulation:project <pack dir>');
}
// pnpm runs the script in the repository root: a relative path means the caller's folder.
const dir = resolve(process.env.INIT_CWD ?? process.cwd(), argument);
const pack: unknown = JSON.parse(readFileSync(join(dir, 'symulacja.json'), 'utf8'));
const project = buildSimulationProject({ pack, name: `Symulacja ${basename(dir)}` });
const bytes = encodeProjectPackage(serializeExportedProjectFile(project), []);
const out = join(dir, 'projekt-studio.moonbase');
writeFileSync(out, bytes);

console.log(`Wrote ${out} (${bytes.length} bytes)`);
console.log(`  project "${project.name}", id ${project.id}`);
console.log(`  sources: ${project.sources.map((source: { name: string }) => source.name).join(', ')}`);
console.log(`  scenes: ${project.scenes.map((scene: { name: string }) => scene.name).join(', ')}`);
