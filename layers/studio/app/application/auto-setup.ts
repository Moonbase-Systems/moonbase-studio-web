import type { BridgeHello, Device, RecordingStatePayload, SessionState } from '../models/bridge/contract.generated';
import { captureFrameRateOf } from '../models/capture-rate.domain';
import type { Project } from '../models/project.domain';
import type { StreamService } from '../models/stream-output.domain';
import { isRecordingBusy } from './bridge-connection';
import type { AutoSetupChanges } from './commands/project-commands';
import type { BenchmarkInput, Recommendation, RecommendationInput, StreamPriority } from './stream-recommendation';
import { resolveStreamSettings } from './stream-settings';

/** Steps of the dialog. `measure` is for the slice that lets Bridge measure this computer. */
export type AutoSetupStep = 'questions' | 'measure' | 'result';

/**
 * The steps the dialog goes through. `measure` is part of the flow while Bridge can measure, and
 * stays part of it for as long as the dialog shows it, so the counter does not change under it.
 */
export const autoSetupStepCount = (withMeasure: boolean): number => (withMeasure ? 3 : 2);

export const autoSetupStepNumber = (step: AutoSetupStep, withMeasure: boolean): number =>
  step === 'questions' ? 1 : step === 'measure' ? 2 : autoSetupStepCount(withMeasure);

/** A measurement needs Bridge's encoder and the card free: a stream or a recording is in the way. */
export const measureBlockedBy = (
  session: SessionState | null,
  recording: Pick<RecordingStatePayload, 'state'> | null,
): 'stream' | 'recording' | null =>
  session === 'running' || session === 'stopping' ? 'stream' : isRecordingBusy(recording) ? 'recording' : null;

/** What the operator answered. The service is prefilled from the document and never written back. */
export type AutoSetupAnswers = {
  service: StreamService;
  priority: StreamPriority;
  /** Text of the upload field. */
  uploadText: string;
  /** "I don't know". */
  uploadUnknown: boolean;
};

export const AUTO_SETUP_MARKER_KEY = 'moonbase.studio.autoSetup';
export const AUTO_SETUP_MARKER_SEEN = 'seen';

/** Largest upload speed we accept, in Mb/s. Anything above is a typing mistake. */
export const UPLOAD_MBPS_MAX = 100_000;

export type AutoSetupBlock = 'no_project' | 'live' | 'recording';

/** Local recorder states that already use the frame. */
const LOCAL_RECORDING_BUSY: readonly string[] = ['preparing', 'recording', 'paused', 'finalizing'];

/**
 * A recording is using the frame: the browser's, or Bridge's file. A change of the output size
 * or rate would close the Bridge file and open another.
 */
export const autoSetupRecordingActive = (local: string, bridge: Pick<RecordingStatePayload, 'state'> | null): boolean =>
  LOCAL_RECORDING_BUSY.includes(local) || isRecordingBusy(bridge);

/** The setup changes the frame, so it waits while anything is being sent or recorded. */
export const autoSetupAvailability = (input: {
  hasProject: boolean;
  session: SessionState | null;
  recordingActive: boolean;
}): { canApply: boolean; reason: AutoSetupBlock | null } => {
  const reason: AutoSetupBlock | null = !input.hasProject
    ? 'no_project'
    : input.session === 'running' || input.session === 'stopping'
      ? 'live'
      : input.recordingActive
        ? 'recording'
        : null;
  return { canApply: reason === null, reason };
};

/** `null` when the text is not a usable speed. */
export const parseUploadMbps = (text: string): number | null => {
  const value = Number(text.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 && value <= UPLOAD_MBPS_MAX ? value : null;
};

/** The question is answered: a speed, or "I don't know". */
export const uploadAnswered = (answers: AutoSetupAnswers): boolean =>
  answers.uploadUnknown || parseUploadMbps(answers.uploadText) !== null;

export const defaultAnswers = (project: Pick<Project, 'settings'> | null): AutoSetupAnswers => ({
  service: project?.settings.output.destination?.service ?? 'custom',
  priority: 'motion',
  uploadText: '',
  uploadUnknown: false,
});

/**
 * Everything the rules need, and nothing else. The stream key and the address are not read
 * here, so they cannot end up in a log or a test dump of the input.
 */
export const recommendationInput = (input: {
  project: Pick<Project, 'settings'>;
  hello: BridgeHello | null;
  devices: readonly Device[];
  answers: AutoSetupAnswers;
  benchmark: BenchmarkInput | null;
  logicalCores: number | null;
}): RecommendationInput => {
  const { project, hello, devices, answers } = input;
  const capabilities = hello?.capabilities;
  const profile = project.settings.outputProfile;
  return {
    service: answers.service,
    priority: answers.priority,
    uploadMbps: answers.uploadUnknown ? null : parseUploadMbps(answers.uploadText),
    provenVideoKbps: null,
    frame: { width: profile.width, height: profile.height },
    audioBitrateKbps: resolveStreamSettings(project.settings.output).audio.bitrateKbps,
    encoders: (capabilities?.encoders ?? []).map((encoder) => ({ id: encoder.id, hardware: encoder.hardware })),
    rendererSoftware: capabilities?.renderer?.software ?? false,
    displays: devices.flatMap((device) =>
      device.kind === 'display' && device.video ? [{ width: device.video.width, height: device.video.height }] : [],
    ),
    logicalCores: input.logicalCores,
    benchmark: input.benchmark,
  };
};

/** A 60 fps proposal also raises the capture clock, or the extra frames would be copies. */
export const autoSetupChanges = (recommendation: Recommendation): AutoSetupChanges => ({
  width: recommendation.width,
  height: recommendation.height,
  frameRate: recommendation.frameRate,
  captureFrameRate: recommendation.frameRate === 60 ? 60 : null,
  video: {
    bitrateKbps: recommendation.bitrateKbps,
    encoder: recommendation.encoder,
    keyframeIntervalSec: recommendation.keyframeIntervalSec,
  },
  audioBitrateKbps: recommendation.audioBitrateKbps,
});

/** The "highest level that fits" line is true only when a target was really picked. */
export const showsFitReason = (recommendation: Pick<Recommendation, 'warnings'>): boolean =>
  !recommendation.warnings.includes('link_too_slow') && !recommendation.warnings.includes('computer_too_slow');

export type ProposalRowId = 'frame' | 'frameRate' | 'capture' | 'bitrate' | 'encoder' | 'audio';

/** Raw values. The dialog formats them, and names the encoder. */
export type ProposalRow = { id: ProposalRowId; current: string; proposed: string };

/** Current setting next to the proposed one, in the order the dialog shows them. */
export const proposalRows = (project: Pick<Project, 'settings'>, recommendation: Recommendation): ProposalRow[] => {
  const profile = project.settings.outputProfile;
  const stream = resolveStreamSettings(project.settings.output);
  const changes = autoSetupChanges(recommendation);
  const capture = captureFrameRateOf(project);
  return [
    { id: 'frame', current: `${profile.width}×${profile.height}`, proposed: `${changes.width}×${changes.height}` },
    { id: 'frameRate', current: String(profile.frameRate), proposed: String(changes.frameRate) },
    { id: 'capture', current: String(capture), proposed: String(changes.captureFrameRate ?? capture) },
    { id: 'bitrate', current: String(stream.video.bitrateKbps), proposed: String(changes.video.bitrateKbps) },
    { id: 'encoder', current: stream.video.encoder, proposed: changes.video.encoder },
    { id: 'audio', current: String(stream.audio.bitrateKbps), proposed: String(changes.audioBitrateKbps) },
  ];
};
