import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MEASURE_OUTCOMES } from './auto-setup-measure';
import { RECORDING_FAILURE_REASONS } from './recording-errors';

const root = resolve(__dirname, '../../../../i18n/locales');

const keysOf = (language: string): string[] => {
  const walk = (value: unknown, prefix: string): string[] =>
    value !== null && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, child]) => walk(child, prefix ? `${prefix}.${key}` : key))
      : [prefix];
  return walk(JSON.parse(readFileSync(resolve(root, language, 'studio.json'), 'utf8')), '').sort();
};

describe('studio texts', () => {
  it('has the same keys in English and Polish', () => {
    expect(keysOf('pl')).toEqual(keysOf('en'));
  });

  it('has the texts of the recording readout of Bridge in both', () => {
    for (const language of ['en', 'pl']) {
      const keys = keysOf(language);
      for (const key of [
        'title',
        'state',
        'folder',
        'file',
        'size',
        'free',
        'fps',
        'speed',
        'skipped',
        'filled',
        'dropped',
        'folderUnknown',
      ]) {
        expect(keys, `${language} ${key}`).toContain(`studio.bridgeRecording.readout.${key}`);
      }
      for (const key of ['openFolder', 'openFolderFailed']) {
        expect(keys, `${language} ${key}`).toContain(`studio.bridgeRecording.${key}`);
      }
    }
  });

  it('has the monitor texts of Bridge in both', () => {
    for (const language of ['en', 'pl']) {
      const keys = keysOf(language);
      for (const key of [
        'options.audio.monitorFromBridge',
        'options.audio.monitorFromBridgeSounds',
        'options.audio.monitorMissingBridge',
        'audio.bridge.monitorFailed',
        'audio.bridge.visual',
        'properties.animation.sound.label',
        'properties.animation.sound.turnOn',
        'properties.animation.sound.turnOff',
        'properties.animation.sound.none',
        'audio.bridge.page',
        'audio.bridge.monitorEcho',
        'audio.bridge.browserDeniedMonitored',
        'audio.bridge.mirrorMissingMonitored',
        'audio.bridge.systemFailed',
        'audio.bridge.systemFromBridge',
        'audio.bridge.overlayBroken',
        'audio.bridge.overlayMissing',
        'audio.bridge.overlayRecordingMissing',
        'audio.bridge.overlayUrlOnly',
        'audio.bridge.offsetEarly',
      ]) {
        expect(keys, `${language} ${key}`).toContain(`studio.${key}`);
      }
    }
  });

  it('has the browser source notes in both', () => {
    for (const language of ['en', 'pl']) {
      const keys = keysOf(language);
      for (const key of [
        'noFeature',
        'engineMissing',
        'engineDownloading',
        'engineUnpacking',
        'engineFailed',
        'pageFailed',
        'crashed',
        'noAudio',
        'noAudioLinux',
        'limitsLinux',
      ]) {
        expect(keys, `${language} ${key}`).toContain(`studio.properties.browserNotes.${key}`);
      }
    }
  });

  it('has the automatic setup texts in both', () => {
    for (const language of ['en', 'pl']) {
      const keys = keysOf(language);
      for (const key of [
        'title',
        'offer',
        'open',
        'later',
        'service',
        'priority',
        'motion',
        'detail',
        'upload',
        'uploadUnknown',
        'estimate',
        'uploadWarning',
        'noBridge',
        'live',
        'apply',
        'undoHint',
        'scaleNote',
        'measured',
        'measure.heading',
        'measure.intro',
        'measure.duration',
        'measure.hint',
        'measure.stopStarts',
        'measure.start',
        'measure.again',
        'measure.stop',
        'measure.stopping',
        'measure.skip',
        'measure.continueEstimate',
        'measure.useEarlier',
        'measure.earlier',
        'measure.starting',
        'measure.progress.render',
        'measure.progress.encode',
        'measure.blocked.stream',
        'measure.blocked.recording',
        ...MEASURE_OUTCOMES.map((outcome) => `measure.outcome.${outcome}`),
        'warnings.link_too_slow',
        'warnings.computer_too_slow',
        'warnings.software_encoder',
        'warnings.software_renderer',
      ]) {
        expect(keys, `${language} ${key}`).toContain(`studio.autoSetup.${key}`);
      }
    }
  });

  it('has a recording text for every reason and state in both', () => {
    for (const language of ['en', 'pl']) {
      const keys = keysOf(language);
      const wanted = [
        'group',
        'record',
        'hint',
        'stop',
        'retry',
        'close',
        'lowDisk',
        'lowDiskHint',
        'saved',
        'savedFile',
        'freeLeft',
        ...['idle', 'starting', 'recording', 'stopping', 'error'].flatMap((state) => [
          `status.${state}`,
          `statusShort.${state}`,
        ]),
        ...[...RECORDING_FAILURE_REASONS, 'unknown', 'busy', 'no_answer'].map((reason) => `error.${reason}`),
      ];
      for (const key of wanted) {
        expect(keys, `${language} ${key}`).toContain(`studio.bridgeRecording.${key}`);
      }
      expect(keys, language).toContain('studio.transport.sync.foreignRecording');
    }
  });

  it('has the transition menu texts in both', () => {
    for (const language of ['en', 'pl']) {
      const keys = keysOf(language);
      for (const key of ['transition', 'transitionCut', 'transitionFade', 'transitionNoBridge', 'transitionOther']) {
        expect(keys, `${language} ${key}`).toContain(`studio.contextMenu.${key}`);
      }
    }
  });
});
