<script setup lang="ts">
import { INITIAL_DIRECTOR_STATE } from '../../application/director-bar-view';
import StudioPlanView from '../../components/studio-plan/StudioPlanView.vue';
import { DIRECTOR_PREVIEW_KEY, type DirectorPreview } from '../../composables/useDirector';
import type { DirectorStatePayload, Signal } from '../../models/bridge/contract.generated';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { directorPluginsState, everyFieldPlugin, listeningPlugin, podcastPlugin } from '../../test-utils/director-demo';

definePageMeta({
  title: 'nav.studio',
});

const store = useStudioSessionStore();
const ready = ref(false);
const route = useRoute();

/**
 * ?director=demo shows the director without Bridge, for screenshots; `next` is announced and carried out in a loop.
 * With &paused=1 an operator pick outside the director's scenes pauses it, with &log=demo only the change log
 * moves faster. ?director=demo2 is the same with a second made-up plugin that has every field type;
 * ?director=failed, =none, =missing and =empty show those states. ?director=demo&decision=none: a scene is on
 * Program and the director has not decided anything yet.
 */
const variant = String(route.query.director ?? '');
/** A running director, announced changes included. */
const isDemo = variant === 'demo' || variant === 'demo2';
const directorPreview = ref<DirectorPreview>({
  state: structuredClone(INITIAL_DIRECTOR_STATE),
  plugins: directorPluginsState(),
});
if (['demo', 'demo2', 'failed', 'none', 'missing', 'empty'].includes(variant)) {
  provide(DIRECTOR_PREVIEW_KEY, directorPreview);
}

/** The id the project of the preview names. */
const demoPluginId = (): string | null => {
  if (variant === 'missing') {
    return 'example.other';
  }
  if (variant === 'demo2') {
    return everyFieldPlugin.id ?? null;
  }
  return variant === 'none' || variant === 'empty' ? null : (podcastPlugin.id ?? null);
};

function buildPluginsDemo() {
  if (variant === 'empty') {
    return directorPluginsState({ selected: null, plugins: [] });
  }
  if (variant === 'demo2') {
    return directorPluginsState({
      selected: { id: everyFieldPlugin.id!, installed: true },
      plugins: [podcastPlugin, everyFieldPlugin],
    });
  }
  if (variant === 'none') {
    return directorPluginsState({ selected: null });
  }
  if (variant === 'missing') {
    return directorPluginsState({ selected: { id: 'example.other', installed: false } });
  }
  const failed = { ...podcastPlugin, state: 'failed' as const, error: { code: 'exited', message: 'exit code 101' } };
  if (variant === 'failed') {
    return directorPluginsState({ plugins: [failed] });
  }
  return directorPluginsState({ plugins: [...directorPluginsState().plugins, listeningPlugin] });
}

function buildDirectorDemo(): DirectorStatePayload {
  const project = store.project!;
  const studio = store.studio!;
  const at = new Date().toISOString();
  const sceneId = (name: string) => project.scenes.find((scene) => scene.name === name)!.id;
  const signal = (type: 'person' | 'camera', id: string, kind: string, value: number): Signal => ({
    kind,
    subject: { type, id },
    value,
    confidence: 1,
    at,
    ttlMs: 5000,
    source: podcastPlugin.id!,
  });
  const [anna, marek] = studio.people;
  return {
    mode: 'auto',
    failed: false,
    plugin: demoPluginId(),
    decision: {
      sceneId: sceneId('Anna'),
      at: new Date(Date.now() - 12_000).toISOString(),
      reason: { code: 'speaker', personId: anna!.id, cameraId: studio.cameras[0]!.id },
    },
    signals: [
      signal('person', anna!.id, 'speaking', 1),
      signal('person', anna!.id, 'audio_level', 0.62),
      signal('person', marek!.id, 'speaking', 0),
      signal('person', marek!.id, 'audio_level', 0.1),
      signal('camera', studio.cameras[0]!.id, 'occluded', 0),
      signal('camera', studio.cameras[1]!.id, 'occluded', 1),
      signal('camera', studio.cameras[2]!.id, 'occluded', 0),
      signal('camera', studio.cameras[0]!.id, 'face_visible', 1),
      signal('camera', studio.cameras[1]!.id, 'face_visible', 0),
    ],
    scores: [
      {
        sceneId: sceneId('Anna'),
        score: 0.86,
        contributions: [
          { rule: 'speaker', value: 0.56 },
          { rule: 'shot', value: 0.22 },
          { rule: 'priority', value: 0.08 },
        ],
      },
      {
        sceneId: sceneId('Marek'),
        score: 0.1,
        contributions: [
          { rule: 'shot', value: 0.07 },
          { rule: 'priority', value: 0.03 },
        ],
      },
      {
        sceneId: sceneId('Oboje'),
        score: 0.54,
        contributions: [
          { rule: 'speaker', value: 0.4 },
          { rule: 'shot', value: 0.1 },
          { rule: 'priority', value: 0.04 },
        ],
      },
      {
        sceneId: sceneId('Ogólne'),
        score: 0.41,
        contributions: [
          { rule: 'speaker', value: 0.3 },
          { rule: 'shot', value: 0.08 },
          { rule: 'priority', value: 0.03 },
        ],
      },
    ],
  };
}

/** Without a running director the mode is manual and nothing is scored; a failed one says so. */
function demoStateOf(state: DirectorStatePayload): DirectorStatePayload {
  if (isDemo) {
    // The made-up second director declares no signals, so it reports none.
    return variant === 'demo2' ? { ...state, signals: [] } : state;
  }
  const idle: DirectorStatePayload = { ...state, mode: 'manual', plugin: null, next: null, scores: [], signals: [] };
  return variant === 'failed'
    ? { ...idle, failed: true }
    : { ...idle, decision: idle.decision ? { ...idle.decision, reason: { code: 'operator' } } : null };
}

/** A sample studio, built through the real commands. */
function buildMockupStudio() {
  const sourceIds: string[] = [];
  for (const name of ['Kamera USB 1', 'Kamera USB 2', 'Kamera USB 3']) {
    store.addSource({ type: 'camera', name, deviceId: `dev-${name}` });
    sourceIds.push(store.project!.sources.at(-1)!.id);
  }
  const channelIds: string[] = [];
  for (const name of ['Mikrofon 1', 'Mikrofon 2']) {
    store.addAudioChannel({ name });
    channelIds.push(store.project!.audioMixer.channels.at(-1)!.id);
  }

  store.updateStudioRoom({ width: 6, depth: 4 });
  const personIds: string[] = [];
  for (const [name, x, rotationDeg] of [
    ['Anna', 1.6, 90],
    ['Marek', 4.4, 270],
  ] as const) {
    store.addStudioPerson({ name, position: { x, z: 2 }, rotationDeg });
    personIds.push(store.studio!.people.at(-1)!.id);
  }
  store.addStudioMicrophone({
    name: 'Mikrofon 1',
    channelId: channelIds[0]!,
    personId: personIds[0]!,
    position: { x: 2.4, z: 2 },
  });
  store.addStudioMicrophone({
    name: 'Mikrofon 2',
    channelId: channelIds[1]!,
    personId: personIds[1]!,
    position: { x: 3.7, z: 2 },
  });
  const cameras = [
    { name: 'Kamera 1', x: 4.9, z: 3.6, rotationDeg: 206, fovDeg: 52, shot: 'close', priority: 4 },
    { name: 'Kamera 2', x: 0.8, z: 3.4, rotationDeg: 339, fovDeg: 52, shot: 'close', priority: 3 },
    { name: 'Kamera 3', x: 3.0, z: 3.8, rotationDeg: 270, fovDeg: 96, shot: 'wide', priority: 2 },
  ] as const;
  cameras.forEach((camera, index) => {
    store.addStudioCamera({
      name: camera.name,
      sourceId: sourceIds[index]!,
      position: { x: camera.x, z: camera.z },
      height: 1.4,
      rotationDeg: camera.rotationDeg,
      fovDeg: camera.fovDeg,
      shot: camera.shot,
      priority: camera.priority,
      target: { mode: 'auto', personIds: [] },
    });
  });

  const scenes: [string, number[]][] = [
    ['Anna', [0]],
    ['Marek', [1]],
    ['Oboje', [0, 1]],
    ['Ogólne', [2]],
    ['Przerwa', []],
  ];
  for (const [name, cameraIndexes] of scenes) {
    store.createScene(name);
    const sceneId = store.project!.scenes.at(-1)!.id;
    for (const index of cameraIndexes) {
      store.addLayer(sceneId, sourceIds[index]!);
    }
    if (cameraIndexes.length > 0) {
      store.setSceneDirectorEnabled(sceneId, true);
    }
  }
}

onMounted(() => {
  // ?view=top&grid=off&cones=off&layout=plan&panel=director preset the switches, the layout and the tab, for screenshots.
  for (const key of ['view', 'grid', 'cones', 'layout', 'panel'] as const) {
    const value = route.query[key];
    if (typeof value === 'string') {
      localStorage.setItem(`moonbase.studioPlan.${key}`, value);
    }
  }
  if (!store.isInitialized) {
    store.initialize();
  }
  store.createProject({ name: 'Studio plan preview' });
  buildMockupStudio();
  const pluginId = demoPluginId();
  if (pluginId !== null && variant !== '') {
    store.setDirectorPlugin(pluginId ?? null);
  }
  if (variant !== '') {
    directorPreview.value = { plugins: buildPluginsDemo(), state: demoStateOf(buildDirectorDemo()) };
  }
  const undecided = isDemo && route.query.decision === 'none';
  if (undecided) {
    directorPreview.value = {
      ...directorPreview.value,
      programSceneId: directorPreview.value.state.decision?.sceneId,
      state: { ...directorPreview.value.state, decision: null },
    };
  }
  if (isDemo) {
    if (route.query.paused === '1') {
      // "Przerwa" has no layers, so the director never evaluates it: a pick there pauses auto.
      const pause = store.project?.scenes.find((scene) => scene.name === 'Przerwa');
      if (pause) {
        directorPreview.value.state = {
          ...directorPreview.value.state,
          mode: 'auto',
          paused: true,
          decision: { sceneId: pause.id, at: new Date().toISOString(), reason: { code: 'operator' } },
        };
      }
    }
  }
  store.setWorkspaceView('studio');
  // ?select=camera|person|microphone opens the first item of that kind, for screenshots.
  const kind = route.query.select;
  const studio = store.studio!;
  if (kind === 'camera') {
    store.selectStudioItem({ kind: 'camera', id: studio.cameras[0]!.id });
  } else if (kind === 'person') {
    store.selectStudioItem({ kind: 'person', id: studio.people[0]!.id });
  } else if (kind === 'microphone') {
    store.selectStudioItem({ kind: 'microphone', id: studio.microphones[0]!.id });
  }
  if (isDemo && !undecided && route.query.paused !== '1') {
    startDemoLoop(route.query.log === 'demo' ? 4000 : 8000);
  }
  ready.value = true;

  // ?cycle=20 closes and opens the view 20 times, to watch the WebGL contexts in the console.
  const cycles = Number(route.query.cycle ?? 0);
  if (cycles > 0) {
    void (async () => {
      for (let step = 0; step < cycles; step += 1) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        ready.value = false;
        await new Promise((resolve) => setTimeout(resolve, 200));
        ready.value = true;
      }
      console.info('studio-plan cycles done');
    })();
  }
});

/** Announces the next scene 5 s ahead, cuts when its time comes, and starts over. */
let demoTimer: ReturnType<typeof setInterval> | undefined;
function startDemoLoop(periodMs: number) {
  const project = store.project!;
  const studio = store.studio!;
  const sceneId = (name: string) => project.scenes.find((scene) => scene.name === name)!.id;
  const [anna, marek] = studio.people;
  const [camera1, camera2] = studio.cameras;
  const steps = [
    { sceneId: sceneId('Marek'), reason: { code: 'speaker', personId: marek!.id, cameraId: camera2!.id } },
    { sceneId: sceneId('Oboje'), reason: { code: 'long_shot' } },
    { sceneId: sceneId('Ogólne'), reason: { code: 'silence_wide' } },
    { sceneId: sceneId('Anna'), reason: { code: 'speaker', personId: anna!.id, cameraId: camera1!.id } },
  ];
  let step = 0;
  let startedAt = Date.now();
  const announce = () => {
    const next = steps[step % steps.length]!;
    const at = new Date(Date.now() + 5000).toISOString();
    directorPreview.value.state = { ...directorPreview.value.state, next: { id: `n-${step}`, at, ...next } };
  };
  announce();
  demoTimer = setInterval(() => {
    const { state } = directorPreview.value;
    if (state.next?.at && Date.parse(state.next.at) <= Date.now() && state.mode === 'auto' && !state.paused) {
      const { sceneId: id, reason } = state.next;
      directorPreview.value.state = {
        ...state,
        next: null,
        decision: { sceneId: id, at: new Date().toISOString(), reason },
      };
    }
    if (Date.now() - startedAt >= periodMs) {
      startedAt = Date.now();
      step += 1;
      announce();
    }
  }, 200);
}
onBeforeUnmount(() => clearInterval(demoTimer));
</script>

<template>
  <div class="bg-surface text-on-surface flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden font-sans">
    <StudioPlanView
      v-if="ready"
      class="min-h-0 flex-1"
    />
  </div>
</template>
