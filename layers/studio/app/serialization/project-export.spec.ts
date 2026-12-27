import { describe, expect, it } from 'vitest';

import { createValidProject } from '../test-utils/project-fixtures';
import {
  parseProjectFile,
  projectExportPayload,
  serializeExportedProjectFile,
  serializeProjectFile,
} from './project-file';
import { decodeProjectPackage, encodeProjectPackage } from './project-package';

describe('projectExportPayload', () => {
  it('builds a project file download and leaves history out of the file', () => {
    const project = createValidProject();
    project.history.past.push({
      id: 'history-1',
      label: 'secret-history-marker',
      timestamp: '2026-01-01T00:00:00.000Z',
      patch: {
        forward: { document: { ...project, history: undefined } as never, activeSceneId: null, selectedElementIds: [] },
        inverse: { document: { ...project, history: undefined } as never, activeSceneId: null, selectedElementIds: [] },
      },
    });

    const payload = projectExportPayload(project);

    expect(payload.filename).toBe('Test-Project.json');
    expect(payload.body).not.toContain('secret-history-marker');
    const parsed = parseProjectFile(payload.body);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.file.project).not.toHaveProperty('history');
      expect(parsed.project.name).toBe('Test Project');
    }
  });
});

describe('stream key in an export', () => {
  const KEY = 'secret-stream-key';

  const projectWithKey = () => {
    const project = createValidProject();
    project.settings.output = {
      ...project.settings.output,
      destination: { service: 'youtube', url: 'rtmp://a.rtmp.youtube.com/live2', streamKey: KEY },
    };
    return project;
  };

  it('leaves the key out of both export formats and keeps the other settings', () => {
    const project = projectWithKey();

    expect(projectExportPayload(project).body).not.toContain(KEY);

    const packed = encodeProjectPackage(serializeExportedProjectFile(project), []);
    expect(new TextDecoder().decode(packed)).not.toContain(KEY);
    const unpacked = decodeProjectPackage(packed);
    expect(unpacked.ok).toBe(true);
    if (!unpacked.ok) {
      return;
    }
    const parsed = parseProjectFile(unpacked.projectJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.settings).toEqual({
        ...project.settings,
        output: {
          ...project.settings.output,
          destination: { service: 'youtube', url: 'rtmp://a.rtmp.youtube.com/live2', streamKey: '' },
        },
      });
    }
  });

  it('keeps the key in the open project and in the browser save', () => {
    const project = projectWithKey();
    serializeExportedProjectFile(project);

    expect(project.settings.output?.destination?.streamKey).toBe(KEY);
    expect(serializeProjectFile(project)).toContain(KEY);
  });
});
