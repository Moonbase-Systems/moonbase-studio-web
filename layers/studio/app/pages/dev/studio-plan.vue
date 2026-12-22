<script setup lang="ts">
import { INITIAL_DIRECTOR_STATE } from '../../application/director-bar-view';
import StudioPlanView from '../../components/studio-plan/StudioPlanView.vue';
import { DIRECTOR_PREVIEW_KEY } from '../../composables/useDirector';
import type { DirectorStatePayload, Signal } from '../../models/bridge/contract.generated';
import { useStudioSessionStore } from '../../store/studio-session.store';

definePageMeta({
  title: 'nav.studio',
});

const store = useStudioSessionStore();
const ready = ref(false);
const route = useRoute();

/** ?director=demo shows the director bar without Bridge, for screenshots (the director runs on Windows only). With &paused=1 an operator pick outside the director's scenes pauses it. */
const directorPreview = ref<DirectorStatePayload>(structuredClone(INITIAL_DIRECTOR_STATE));
if (route.query.director === 'demo') {
  provide(DIRECTOR_PREVIEW_KEY, directorPreview);
}

function buildDirectorDemo(): DirectorStatePayload {
  const project = store.project!;
  const studio = store.studio!;
  const at = new Date().toISOString();
  const sceneId = (name: string) => project.scenes.find((scene) => scene.name === name)!.id;
  const signal = (personId: string, kind: string, value: number): Signal => ({
    kind,
    subject: { type: 'person', id: personId },
    value,
    confidence: 1,
    at,
    ttlMs: 500,
    source: 'speaker',
  });
  const cameraSignal = (cameraId: string, value: number): Signal => ({
    kind: 'occluded',
    subject: { type: 'camera', id: cameraId },
    value,
    confidence: 1,
    at,
    ttlMs: 1500,
    source: 'occlusion',
  });
  const faceSignal = (cameraId: string, value: number): Signal => ({
    kind: 'face_visible',
    subject: { type: 'camera', id: cameraId },
    value,
    confidence: 0.9,
    at,
    ttlMs: 1500,
    source: 'face',
  });
  const [anna, marek] = studio.people;
  return {
    mode: 'auto',
    failed: false,
    decision: {
      sceneId: sceneId('Anna'),
      at: new Date(Date.now() - 12_000).toISOString(),
      reason: { code: 'speaker', personId: anna!.id, cameraId: studio.cameras[0]!.id },
    },
    signals: [
      signal(anna!.id, 'speaking', 1),
      signal(anna!.id, 'audio_level', 0.62),
      signal(marek!.id, 'speaking', 0),
      signal(marek!.id, 'audio_level', 0.1),
      cameraSignal(studio.cameras[0]!.id, 0),
      cameraSignal(studio.cameras[1]!.id, 1),
      cameraSignal(studio.cameras[2]!.id, 0),
      faceSignal(studio.cameras[0]!.id, 1),
      faceSignal(studio.cameras[1]!.id, 0),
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

/** The studio of the mockup (plans-stage11/makieta/Main.png), built through the real commands. */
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
  if (route.query.director === 'demo') {
    directorPreview.value = buildDirectorDemo();
    if (route.query.paused === '1') {
      // "Przerwa" has no layers, so the director never evaluates it: a pick there pauses auto.
      const pause = store.project?.scenes.find((scene) => scene.name === 'Przerwa');
      if (pause) {
        directorPreview.value = {
          ...directorPreview.value,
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
  // Part K2: ?director=demo&next=ready gives a next scene past the threshold and a running shot lock, for the countdown.
  if (route.query.director === 'demo' && route.query.next === 'ready' && route.query.paused !== '1') {
    const demo = directorPreview.value;
    const sceneId = (name: string) => store.project!.scenes.find((item) => item.name === name)!.id;
    directorPreview.value = {
      ...demo,
      decision: demo.decision ? { ...demo.decision, at: new Date(Date.now() - 1000).toISOString() } : demo.decision,
      scores: demo.scores.map((entry) =>
        entry.sceneId === sceneId('Anna')
          ? { ...entry, score: 0.5 }
          : entry.sceneId === sceneId('Oboje')
            ? { ...entry, score: 0.8 }
            : entry,
      ),
    };
  }
  // ?director=demo&log=demo changes the demo Program every 4 s, to fill the change log (part K4).
  if (route.query.director === 'demo' && route.query.log === 'demo') {
    const project = store.project!;
    const studio = store.studio!;
    const sceneId = (name: string) => project.scenes.find((scene) => scene.name === name)!.id;
    const [anna, marek] = studio.people;
    const [camera1, camera2] = studio.cameras;
    const steps = [
      { sceneId: sceneId('Marek'), reason: { code: 'speaker', personId: marek!.id, cameraId: camera2!.id } },
      { sceneId: sceneId('Oboje'), reason: { code: 'speaker' } },
      { sceneId: sceneId('Ogólne'), reason: { code: 'silence_wide' } },
      { sceneId: sceneId('Anna'), reason: { code: 'speaker', personId: anna!.id, cameraId: camera1!.id } },
    ];
    let step = 0;
    logDemoTimer = setInterval(() => {
      const next = steps[step % steps.length]!;
      step += 1;
      directorPreview.value = {
        ...directorPreview.value,
        decision: { sceneId: next.sceneId, at: new Date().toISOString(), reason: next.reason },
      };
    }, 4000);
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

/** Timer of ?log=demo (part K4). */
let logDemoTimer: ReturnType<typeof setInterval> | undefined;
onBeforeUnmount(() => clearInterval(logDemoTimer));
</script>

<template>
  <div class="bg-surface text-on-surface flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden font-sans">
    <StudioPlanView
      v-if="ready"
      class="min-h-0 flex-1"
    />
  </div>
</template>
