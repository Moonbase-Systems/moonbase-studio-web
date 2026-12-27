import { describe, expect, it } from 'vitest';

import en from '../../../../i18n/locales/en/studio.json';
import pl from '../../../../i18n/locales/pl/studio.json';
import { directorPluginsState, listeningPlugin, podcastPlugin } from '../test-utils/director-demo';
import { directorFormView, directorTabView, findPlugin } from './director-plugins-view';

const tab = (patch: Partial<Parameters<typeof directorTabView>[0]> = {}) =>
  directorTabView({
    availability: 'ready',
    plugins: directorPluginsState(),
    chosenId: 'moonbase.podcast',
    locale: 'pl',
    ...patch,
  });

describe('findPlugin', () => {
  it('finds a plugin by its id, never a folder that is invalid', () => {
    expect(findPlugin(directorPluginsState(), 'moonbase.podcast')?.folder).toBe('moonbase-podcast');
    expect(findPlugin(directorPluginsState(), 'gone')).toBeNull();
    expect(findPlugin(directorPluginsState(), null)).toBeNull();
    expect(findPlugin(null, 'moonbase.podcast')).toBeNull();
  });
});

describe('the sentence of a plugin failure', () => {
  // Every `PluginError.code` of the contract.
  const codes = [
    'manifest_invalid',
    'api_unsupported',
    'duplicate_id',
    'spawn_failed',
    'handshake_timeout',
    'exited',
    'silent',
    'protocol',
  ];
  const problemKey = (code: string) =>
    directorTabView({
      availability: 'ready',
      plugins: directorPluginsState({
        plugins: [{ id: null, folder: 'broken', state: 'invalid', error: { code, message: 'log text' } }],
      }),
      chosenId: null,
      locale: 'pl',
    }).invalid[0]!.problem.key;

  it('is chosen by the code, in both languages', () => {
    const keys = codes.map(problemKey);
    expect(new Set(keys).size).toBe(codes.length);
    expect(keys).not.toContain('unknown');
    expect(problemKey('something_new')).toBe('unknown');
    for (const texts of [pl, en]) {
      expect(Object.keys(texts.studio.plan.panel.director.errors).sort()).toEqual([...keys, 'unknown'].sort());
    }
  });
});

describe('directorTabView', () => {
  it('lists the plugins and the invalid folders apart', () => {
    const view = tab();
    expect(view.connection).toBe('ready');
    expect(view.choices).toEqual([
      expect.objectContaining({
        id: 'moonbase.podcast',
        name: 'Realizator podcastowy',
        state: 'running',
        chosen: true,
        selectable: true,
      }),
    ]);
    expect(view.invalid).toEqual([
      { folder: 'my-director', problem: { key: 'manifestInvalid', message: expect.stringContaining('expected') } },
    ]);
    expect(view).toMatchObject({ missingId: null, empty: false, canRestart: false, canOpenFolder: true });
  });

  it('names the microphones and the cameras a plugin reads, and nothing for levels alone', () => {
    const uses = (inputs: (typeof podcastPlugin)['inputs']) =>
      tab({ plugins: directorPluginsState({ plugins: [{ ...podcastPlugin, inputs }] }) }).choices[0]!.uses;
    expect(uses({ levels: true })).toEqual([]);
    expect(uses({ levels: true, frames: false, audio: false })).toEqual([]);
    expect(uses({ frames: { width: 320 } })).toEqual(['cameras']);
    expect(uses(listeningPlugin.inputs)).toEqual(['microphones']);
    expect(uses({ frames: { width: 320 }, audio: { sampleRate: 48000 } })).toEqual(['microphones', 'cameras']);
    // Both languages have a line for each.
    for (const texts of [pl, en]) {
      expect(Object.keys(texts.studio.plan.panel.director.list.uses).sort()).toEqual(['cameras', 'microphones']);
    }
  });

  it('says that the plugin of the project is not installed', () => {
    expect(tab({ chosenId: 'a.gone' }).missingId).toBe('a.gone');
    expect(tab({ chosenId: null }).missingId).toBeNull();
  });

  it('offers a restart of a failed plugin only while Bridge runs this project', () => {
    const plugins = directorPluginsState({
      plugins: [{ ...podcastPlugin, state: 'failed', error: { code: 'exited', message: 'x' } }],
    });
    expect(tab({ plugins }).canRestart).toBe(true);
    expect(tab({ plugins }).choices[0]!.problem).toEqual({ key: 'exited', message: 'x' });
    expect(tab({ plugins, availability: 'other-project' }).canRestart).toBe(false);
  });

  it('does not let an unsupported plugin be chosen', () => {
    const plugins = directorPluginsState({ plugins: [{ ...podcastPlugin, state: 'unsupported' }] });
    expect(tab({ plugins, chosenId: null }).choices[0]!.selectable).toBe(false);
    expect(tab({ plugins }).choices[0]!.selectable).toBe(true);
  });

  it('is empty without folders, and hides the folder button when Bridge cannot open it', () => {
    const view = tab({ plugins: directorPluginsState({ plugins: [], canOpenFolder: false }), chosenId: null });
    expect(view).toMatchObject({ empty: true, canOpenFolder: false, choices: [] });
    expect(view.dir).toContain('directors');
  });

  it('shows no list without a Bridge, with an older one, or before the first one', () => {
    expect(tab({ availability: 'offline' })).toMatchObject({ connection: 'offline', choices: [], missingId: null });
    expect(tab({ availability: 'incompatible' }).connection).toBe('offline');
    expect(tab({ availability: 'old-bridge' })).toMatchObject({ connection: 'old-bridge', choices: [], dir: null });
    expect(tab({ plugins: null }).connection).toBe('waiting');
  });
});

describe('directorFormView', () => {
  it('draws the general fields first, then one group per tool', () => {
    const groups = directorFormView(podcastPlugin, {}, 'en');
    expect(groups.map((group) => group.toolId)).toEqual([null, 'speaker', 'shot', 'priority', 'occlusion', 'face']);
    expect(groups[1]!.title).toBe('Who speaks');
    expect(groups[1]!.fields.map((field) => field.key)).toEqual([
      'speaker.enabled',
      'speaker.weight',
      'speaker.thresholdDb',
      'speaker.holdMs',
    ]);
  });

  it('shows the value Bridge uses and offers a reset only for a stored difference', () => {
    const [general] = directorFormView(podcastPlugin, { minShotMs: 99999, maxShotMs: 0 }, 'en');
    const [minShot, maxShot, margin] = general!.fields;
    expect(minShot).toMatchObject({ value: 20000, canReset: true, unit: 'ms', min: 500, max: 20000, step: 100 });
    expect(maxShot).toMatchObject({ value: 0, canReset: false });
    expect(margin).toMatchObject({ value: 0.15, canReset: false });
  });

  it('leaves out a tool without fields and a field type of a later API', () => {
    const groups = directorFormView(
      {
        fields: [{ type: 'color', id: 'c', name: 'C', default: '' } as never],
        tools: [{ id: 'empty', name: 'Empty', fields: [] }],
      },
      {},
      'en',
    );
    expect(groups).toEqual([]);
  });

  it('words the options of a select', () => {
    const [group] = directorFormView(
      {
        fields: [
          {
            type: 'select',
            id: 's',
            name: 'S',
            default: 'a',
            options: [{ value: 'a', name: { pl: 'Spokojnie', en: 'Calm' } }],
          },
        ],
      },
      { s: 'gone' },
      'pl',
    );
    expect(group!.fields[0]).toMatchObject({ value: 'a', options: [{ value: 'a', label: 'Spokojnie' }] });
  });
});
