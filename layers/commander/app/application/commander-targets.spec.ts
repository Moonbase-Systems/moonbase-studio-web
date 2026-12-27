import { describe, expect, it } from 'vitest';

import { createAudioEffect } from '../../../studio/app/models/audio-effect.domain';
import { action, commanderProject } from '../test-utils/commander-fixtures';
import { targetMissing } from './commander-actions';
import { missingMappings, newAction, newProfile, withMapping } from './commander-profile-edits';
import { parameterChoices, targetChoices, targetName } from './commander-targets';

const withCompressor = () => {
  const project = commanderProject();
  project.audioMixer.channels[0]!.effects = [createAudioEffect({ id: 'comp', type: 'compressor', name: 'Squeeze' })];
  return project;
};

describe('commander targets', () => {
  it('offers only what the action can point at', () => {
    const project = commanderProject();
    expect(targetChoices('scene-to-program', project).map(({ id }) => id)).toEqual(['wide', 'left', 'film-scene']);
    expect(targetChoices('camera-to-program', project).map(({ id }) => id)).toEqual(['cam-1', 'cam-2']);
    expect(targetChoices('video-toggle', project).map(({ id }) => id)).toEqual(['film']);
    expect(targetChoices('sound-toggle', project).map(({ id }) => id)).toEqual(['jingle']);
    expect(targetChoices('scene-next', project)).toEqual([]);
    expect(targetChoices('scene-to-program', null)).toEqual([]);
  });

  it('never offers a target that the action then calls missing', () => {
    const project = withCompressor();
    for (const kind of ['scene-to-program', 'channel-mute', 'effect-toggle', 'layer-toggle', 'video-toggle'] as const) {
      const choices = targetChoices(kind, project);
      expect(choices.length).toBeGreaterThan(0);
      for (const { id } of choices) {
        expect(targetMissing(action(kind, { targetId: id }), project)).toBe(false);
      }
    }
  });

  it('names an effect by its place and lists its parameters', () => {
    const project = withCompressor();
    const turn = action('effect-parameter', { targetId: 'comp' });
    expect(targetName(turn, project)).toBe('mic · Squeeze');
    expect(parameterChoices(turn, project)).toContain('thresholdDb');
    expect(parameterChoices(action('effect-parameter', { targetId: 'gone' }), project)).toEqual([]);
  });

  it('does not count an action without a chosen target as a gone one', () => {
    const place = {
      control: { moduleUid: 'deck', kind: 'key' as const, index: 0 },
      page: 0,
      gesture: 'press' as const,
    };
    const profile = withMapping(newProfile([], 'Test')!, place, { action: newAction('scene-to-program') });
    expect(missingMappings(profile, commanderProject())).toEqual([]);
  });
});
