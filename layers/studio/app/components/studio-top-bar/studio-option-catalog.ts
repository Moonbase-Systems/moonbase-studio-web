export const OPTION_FIELD_SECTIONS = [
  'transmission',
  'picture',
  'devices',
  'control',
  'readout',
  'audio',
  'recording',
  'connection',
] as const;

export type OptionFieldSection = (typeof OPTION_FIELD_SECTIONS)[number];

export type OptionFieldKind = 'text' | 'password' | 'number' | 'select' | 'check' | 'readout' | 'action';

export type OptionFieldChoice = {
  value: string;
  labelKey?: string;
};

/** One entry of the options dialog dropdown (StudioOptionSelect). */
export type StudioOptionSelectChoice = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type OptionFieldSpec = {
  id: string;
  section: OptionFieldSection;
  groupKey: string;
  labelKey: string;
  /** Visible, but not available until the pipeline exists. */
  off: true;
  kind: OptionFieldKind;
  value?: string;
  valueKey?: string;
  checked?: boolean;
  choices?: OptionFieldChoice[];
};

/** Recording encoders. The stream encoder list comes from Bridge (`StudioTransmissionSection`). */
const encoderChoices: OptionFieldChoice[] = [
  { value: 'auto', labelKey: 'studio.options.values.auto' },
  { value: 'x264' },
  { value: 'nvenc' },
  { value: 'amf' },
  { value: 'qsv' },
  { value: 'videotoolbox' },
];

const presetChoices: OptionFieldChoice[] = [
  { value: 'ultrafast' },
  { value: 'superfast' },
  { value: 'veryfast' },
  { value: 'faster' },
  { value: 'fast' },
  { value: 'medium' },
  { value: 'slow' },
];

export const OPTION_FIELD_CATALOG: OptionFieldSpec[] = [
  {
    id: 'enforceServiceLimits',
    section: 'transmission',
    groupKey: 'studio.options.groups.quality',
    labelKey: 'studio.options.fields.enforceServiceLimits',
    off: true,
    kind: 'check',
    checked: true,
  },
  {
    id: 'rateControl',
    section: 'transmission',
    groupKey: 'studio.options.groups.quality',
    labelKey: 'studio.options.fields.rateControl',
    off: true,
    kind: 'select',
    value: 'cbr',
    choices: [{ value: 'cbr' }],
  },
  {
    id: 'encoderPreset',
    section: 'transmission',
    groupKey: 'studio.options.groups.encoder',
    labelKey: 'studio.options.fields.encoderPreset',
    off: true,
    kind: 'select',
    value: 'veryfast',
    choices: presetChoices,
  },
  {
    id: 'colorSpace',
    section: 'picture',
    groupKey: 'studio.options.groups.color',
    labelKey: 'studio.options.fields.colorSpace',
    off: true,
    kind: 'text',
    value: '',
  },
  {
    id: 'colorFormat',
    section: 'picture',
    groupKey: 'studio.options.groups.color',
    labelKey: 'studio.options.fields.colorFormat',
    off: true,
    kind: 'select',
    value: 'NV12',
    choices: [{ value: 'NV12' }, { value: 'I420' }, { value: 'I444' }],
  },
  {
    id: 'colorRange',
    section: 'picture',
    groupKey: 'studio.options.groups.color',
    labelKey: 'studio.options.fields.colorRange',
    off: true,
    kind: 'select',
    value: 'partial',
    choices: [
      { value: 'partial', labelKey: 'studio.options.values.partial' },
      { value: 'full', labelKey: 'studio.options.values.full' },
    ],
  },
  {
    id: 'programMicDeviceId',
    section: 'devices',
    groupKey: 'studio.options.groups.mic',
    labelKey: 'studio.options.fields.programMicDeviceId',
    off: true,
    kind: 'text',
    value: '',
  },
  {
    id: 'cameraDeviceId',
    section: 'devices',
    groupKey: 'studio.options.groups.camera',
    labelKey: 'studio.options.fields.cameraDeviceId',
    off: true,
    kind: 'text',
    value: '',
  },
  {
    id: 'cameraAudioDeviceId',
    section: 'devices',
    groupKey: 'studio.options.groups.camera',
    labelKey: 'studio.options.fields.cameraAudioDeviceId',
    off: true,
    kind: 'text',
    value: '',
  },
  {
    id: 'captureTarget',
    section: 'devices',
    groupKey: 'studio.options.groups.screen',
    labelKey: 'studio.options.fields.captureTarget',
    off: true,
    kind: 'select',
    value: 'display',
    choices: [
      { value: 'display', labelKey: 'studio.options.values.display' },
      { value: 'window', labelKey: 'studio.options.values.window' },
    ],
  },
  {
    id: 'displayId',
    section: 'devices',
    groupKey: 'studio.options.groups.screen',
    labelKey: 'studio.options.fields.displayId',
    off: true,
    kind: 'text',
    value: '',
  },
  {
    id: 'restoreToken',
    section: 'devices',
    groupKey: 'studio.options.groups.screen',
    labelKey: 'studio.options.fields.restoreToken',
    off: true,
    kind: 'text',
    value: '',
  },
  {
    id: 'start',
    section: 'control',
    groupKey: 'studio.options.groups.control',
    labelKey: 'studio.options.fields.start',
    off: true,
    kind: 'action',
  },
  {
    id: 'resume',
    section: 'control',
    groupKey: 'studio.options.groups.control',
    labelKey: 'studio.options.fields.resume',
    off: true,
    kind: 'action',
  },
  {
    id: 'stop',
    section: 'control',
    groupKey: 'studio.options.groups.control',
    labelKey: 'studio.options.fields.stop',
    off: true,
    kind: 'action',
  },
  {
    id: 'linkQuality',
    section: 'readout',
    groupKey: 'studio.options.groups.readout',
    labelKey: 'studio.options.fields.linkQuality',
    off: true,
    kind: 'readout',
    value: '—',
  },
  {
    id: 'latency',
    section: 'readout',
    groupKey: 'studio.options.groups.readout',
    labelKey: 'studio.options.fields.latency',
    off: true,
    kind: 'readout',
    value: '—',
  },
  {
    id: 'audioCodec',
    section: 'audio',
    groupKey: 'studio.options.groups.streamAudio',
    labelKey: 'studio.options.fields.audioCodec',
    off: true,
    kind: 'select',
    value: 'aac',
    choices: [{ value: 'aac' }],
  },
  {
    id: 'sampleRate',
    section: 'audio',
    groupKey: 'studio.options.groups.signal',
    labelKey: 'studio.options.fields.sampleRate',
    off: true,
    kind: 'number',
    value: '48000',
  },
  {
    id: 'channels',
    section: 'audio',
    groupKey: 'studio.options.groups.signal',
    labelKey: 'studio.options.fields.channels',
    off: true,
    kind: 'select',
    value: '2',
    choices: [
      { value: '1', labelKey: 'studio.options.values.mono' },
      { value: '2', labelKey: 'studio.options.values.stereo' },
    ],
  },
  {
    id: 'monitorDeviceId',
    section: 'audio',
    groupKey: 'studio.options.groups.monitor',
    labelKey: 'studio.options.fields.monitorDeviceId',
    off: true,
    kind: 'text',
    valueKey: 'studio.options.values.systemOutput',
  },
  {
    id: 'programAudioDelayMs',
    section: 'audio',
    groupKey: 'studio.options.groups.delay',
    labelKey: 'studio.options.fields.programAudioDelayMs',
    off: true,
    kind: 'number',
    value: '0',
  },
  {
    id: 'quality',
    section: 'recording',
    groupKey: 'studio.options.groups.recording',
    labelKey: 'studio.options.fields.quality',
    off: true,
    kind: 'select',
    value: 'same-as-stream',
    choices: [
      { value: 'same-as-stream', labelKey: 'studio.options.values.sameAsStream' },
      { value: 'high', labelKey: 'studio.options.values.high' },
      { value: 'indistinguishable', labelKey: 'studio.options.values.indistinguishable' },
    ],
  },
  {
    id: 'recordingPath',
    section: 'recording',
    groupKey: 'studio.options.groups.recording',
    labelKey: 'studio.options.fields.recordingPath',
    off: true,
    kind: 'text',
    value: '',
  },
  {
    id: 'container',
    section: 'recording',
    groupKey: 'studio.options.groups.recording',
    labelKey: 'studio.options.fields.container',
    off: true,
    kind: 'select',
    value: 'mkv',
    choices: [{ value: 'mkv' }, { value: 'mp4' }, { value: 'mov' }],
  },
  {
    id: 'filenamePattern',
    section: 'recording',
    groupKey: 'studio.options.groups.recording',
    labelKey: 'studio.options.fields.filenamePattern',
    off: true,
    kind: 'text',
    value: '%CCYY-%MM-%DD_%hh-%mm-%ss',
  },
  {
    id: 'overwrite',
    section: 'recording',
    groupKey: 'studio.options.groups.encoder',
    labelKey: 'studio.options.fields.overwrite',
    off: true,
    kind: 'check',
    checked: false,
  },
  {
    id: 'recordingBitrateKbps',
    section: 'recording',
    groupKey: 'studio.options.groups.recording',
    labelKey: 'studio.options.fields.recordingBitrateKbps',
    off: true,
    kind: 'number',
    value: '15000',
  },
  {
    id: 'recordingEncoder',
    section: 'recording',
    groupKey: 'studio.options.groups.encoder',
    labelKey: 'studio.options.fields.recordingEncoder',
    off: true,
    kind: 'select',
    value: 'auto',
    choices: encoderChoices,
  },
  {
    id: 'reconnectEnabled',
    section: 'connection',
    groupKey: 'studio.options.groups.reconnect',
    labelKey: 'studio.options.fields.reconnectEnabled',
    off: true,
    kind: 'check',
    checked: true,
  },
  {
    id: 'retryDelaySec',
    section: 'connection',
    groupKey: 'studio.options.groups.reconnect',
    labelKey: 'studio.options.fields.retryDelaySec',
    off: true,
    kind: 'number',
    value: '2',
  },
  {
    id: 'maxRetries',
    section: 'connection',
    groupKey: 'studio.options.groups.reconnect',
    labelKey: 'studio.options.fields.maxRetries',
    off: true,
    kind: 'number',
    value: '20',
  },
  {
    id: 'dynamicBitrate',
    section: 'connection',
    groupKey: 'studio.options.groups.reconnect',
    labelKey: 'studio.options.fields.dynamicBitrate',
    off: true,
    kind: 'check',
    checked: false,
  },
  {
    id: 'streamDelaySec',
    section: 'connection',
    groupKey: 'studio.options.groups.streamDelay',
    labelKey: 'studio.options.fields.streamDelaySec',
    off: true,
    kind: 'number',
    value: '0',
  },
  {
    id: 'preserveDelayOnReconnect',
    section: 'connection',
    groupKey: 'studio.options.groups.streamDelay',
    labelKey: 'studio.options.fields.preserveDelayOnReconnect',
    off: true,
    kind: 'check',
    checked: true,
  },
  {
    id: 'bindAddress',
    section: 'connection',
    groupKey: 'studio.options.groups.network',
    labelKey: 'studio.options.fields.bindAddress',
    off: true,
    kind: 'text',
    value: '',
  },
];
