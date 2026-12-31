<script setup lang="ts">
import { sceneEntryTransition } from '../../application/commands/scene-commands';
import { programView, sceneProgramAction } from '../../application/program-view';
import { useTourPreparation } from '../../composables/useTourPreparation';
import type { SceneId } from '../../models/ids.domain';
import { displayNameSchema } from '../../schemas/display-name.schema';
import { useBridgeConnectionStore } from '../../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../../store/bridge-project-sync.store';
import { useShortcutStore } from '../../store/shortcut.store';
import { useStudioSessionStore } from '../../store/studio-session.store';
import { SceneElementListScene } from '../scene-element-list';
import OverlaySoundList from './OverlaySoundList.vue';
import SceneContextMenu from './SceneContextMenu.vue';

const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const projectSync = useBridgeProjectSyncStore();

const program = computed(() => programView(bridge.state, scenes.value, store.activeSceneId));

function programMarker(sceneId: SceneId): 'program' | 'on_air' | null {
  const view = program.value;
  if (view.kind !== 'scene' || view.sceneId !== sceneId) {
    return null;
  }
  return view.onAir ? 'on_air' : 'program';
}

/** Program can switch once Bridge runs this tab's document. */
const canSetProgram = computed(
  () => projectSync.inSync && (bridge.sessionState === 'ready' || bridge.sessionState === 'running'),
);

function programActionFor(sceneId: SceneId) {
  return sceneProgramAction(
    { connected: bridgeConnected.value, canSetProgram: canSetProgram.value, programSceneId: bridge.programSceneId },
    sceneId,
  );
}

async function setProgram(sceneId: SceneId) {
  // Keeps the director in auto (1.17); an older Bridge ignores the field and turns to manual.
  const result = await bridge.send('program.setScene', { sceneId, keepAuto: true });
  if (!result.ok) {
    console.warn('[bridge] program.setScene failed', result.error);
  }
}
const shortcuts = useShortcutStore();
const { t } = useI18n();

const listRef = ref<HTMLElement | null>(null);
const openBySceneId = reactive<Record<string, boolean>>({});
const addPanelOpenBySceneId = reactive<Record<string, boolean>>({});
const renameId = ref<SceneId | null>(null);
const renameValue = ref('');
const renameError = ref<string | null>(null);

const scenes = computed(() => store.project?.scenes ?? []);
function entryTransition(sceneId: SceneId) {
  return store.project ? sceneEntryTransition(store.project, sceneId) : ({ kind: 'cut' } as const);
}
const bridgeConnected = computed(() => bridge.state.status === 'connected');
const canDeleteScene = computed(() => scenes.value.length > 1);

watch(
  () => scenes.value.map((scene) => scene.id),
  (ids) => {
    for (const id of ids) {
      if (!(id in openBySceneId)) {
        openBySceneId[id] = id === store.activeSceneId;
      }
      if (!(id in addPanelOpenBySceneId)) {
        addPanelOpenBySceneId[id] = false;
      }
    }
  },
  { immediate: true },
);

const sceneMenus = useTemplateRef<InstanceType<typeof SceneContextMenu>[]>('sceneMenus');

function unfoldActiveScene() {
  if (store.activeSceneId) {
    openBySceneId[store.activeSceneId] = true;
  }
}

useTourPreparation('scene-open', unfoldActiveScene);

useTourPreparation('elements-shown', () => {
  if (store.activeScene?.elements.length === 0) {
    const filled = scenes.value.find((scene) => scene.elements.length > 0);
    if (filled) {
      store.setActiveScene(filled.id);
    }
  }
  unfoldActiveScene();
});

useTourPreparation('add-panel', () => {
  const sceneId = store.activeSceneId;
  if (!sceneId) {
    return;
  }
  unfoldActiveScene();
  addPanelOpenBySceneId[sceneId] = true;
  return () => {
    addPanelOpenBySceneId[sceneId] = false;
  };
});

useTourPreparation('scene-menu', () => {
  let closed = false;
  let menu: InstanceType<typeof SceneContextMenu> | undefined;
  // The Editor may have been hidden until now, and a hidden row has no place.
  void nextTick(() => {
    const row = listRef.value?.querySelector('[data-tour="scene-row"]');
    menu = sceneMenus.value?.[scenes.value.findIndex((scene) => scene.id === store.activeSceneId)];
    if (closed || !row || !menu) {
      return;
    }
    row.scrollIntoView({ block: 'nearest' });
    const { left, width, bottom } = row.getBoundingClientRect();
    void menu.show({ x: left + width / 2, y: bottom });
  });
  return () => {
    closed = true;
    menu?.hide();
  };
});

function onSelect(sceneId: SceneId) {
  store.setActiveScene(sceneId);
  listRef.value?.focus();
}

function onAddScene() {
  const result = store.createScene();
  if (result.ok && store.activeSceneId) {
    openBySceneId[store.activeSceneId] = true;
  }
}

function onDelete(sceneId: SceneId) {
  if (!canDeleteScene.value) {
    return;
  }
  store.deleteScene(sceneId);
}

function beginRename(sceneId: SceneId) {
  const scene = scenes.value.find((item) => item.id === sceneId);
  if (!scene) {
    return;
  }
  store.setActiveScene(sceneId);
  renameId.value = sceneId;
  renameValue.value = scene.name;
  renameError.value = null;
}

function cancelRename() {
  renameId.value = null;
  renameError.value = null;
}

function commitRename() {
  const sceneId = renameId.value;
  if (!sceneId) {
    return;
  }
  const parsed = displayNameSchema.safeParse(renameValue.value);
  if (!parsed.success) {
    renameError.value = t('studio.scene.invalidName');
    return;
  }
  const result = store.renameScene(sceneId, parsed.data);
  if (!result.ok) {
    renameError.value = t('studio.scene.invalidName');
    return;
  }
  renameId.value = null;
  renameError.value = null;
}

function moveScene(sceneId: SceneId, direction: 'up' | 'down') {
  store.moveSceneRelative(sceneId, direction);
}

function onRowContextMenu(sceneId: SceneId) {
  if (store.activeSceneId !== sceneId) {
    store.setActiveScene(sceneId);
  }
}

function handleKeyDown(event: KeyboardEvent) {
  const activeId = store.activeSceneId;
  if (!activeId) {
    return;
  }
  if (shortcuts.matchesKey(event, 'scene.toProgram')) {
    event.preventDefault();
    if (programActionFor(activeId) === 'ready') {
      void setProgram(activeId);
    }
    return;
  }
  // Scene rename/reorder only when the scene itself is selected (no layers).
  if (store.selectedLayerIds.length > 0) {
    return;
  }
  if (shortcuts.matchesKey(event, 'rename')) {
    event.preventDefault();
    beginRename(activeId);
    return;
  }
  if (shortcuts.matchesKey(event, 'reorder.up')) {
    event.preventDefault();
    moveScene(activeId, 'up');
  }
  if (shortcuts.matchesKey(event, 'reorder.down')) {
    event.preventDefault();
    moveScene(activeId, 'down');
  }
}
</script>

<template>
  <aside
    class="flex h-full min-h-0 w-full flex-col"
    data-tour="scenes-panel"
  >
    <div class="flex shrink-0 items-center justify-between">
      <h2 class="text-label text-on-surface-dim font-mono font-normal uppercase">
        {{ t('studio.sceneList.title') }}
      </h2>
      <BaseIconButton
        :label="t('studio.sceneList.add')"
        class="text-accent hover:text-accent-dim size-row"
        data-tour="scene-add"
        @click="onAddScene"
      >
        <IconPlus />
      </BaseIconButton>
    </div>

    <div
      ref="listRef"
      tabindex="0"
      class="mt-md flex min-h-0 flex-1 flex-col gap-0 overflow-y-auto outline-none"
      @keydown="handleKeyDown"
    >
      <SceneContextMenu
        v-for="(scene, index) in scenes"
        :key="scene.id"
        ref="sceneMenus"
        :can-delete="canDeleteScene"
        :can-rename="true"
        :can-move-up="index > 0"
        :can-move-down="index < scenes.length - 1"
        :can-set-program="canSetProgram && bridge.programSceneId !== scene.id"
        :entry-transition="entryTransition(scene.id)"
        :bridge-cuts="bridgeConnected && !bridge.playsTransitions"
        @set-program="setProgram(scene.id)"
        @set-transition="store.setSceneEntryTransition(scene.id, $event)"
        @delete="onDelete(scene.id)"
        @rename="beginRename(scene.id)"
        @move-up="moveScene(scene.id, 'up')"
        @move-down="moveScene(scene.id, 'down')"
      >
        <div @contextmenu.capture="onRowContextMenu(scene.id)">
          <SceneElementListScene
            :scene="scene"
            :open="openBySceneId[scene.id] ?? false"
            :add-panel-open="addPanelOpenBySceneId[scene.id] ?? false"
            :renaming="renameId === scene.id"
            :rename-draft="renameValue"
            :rename-error="renameId === scene.id ? renameError : null"
            :program="programMarker(scene.id)"
            :program-action="programActionFor(scene.id)"
            @update:open="openBySceneId[scene.id] = $event"
            @update:add-panel-open="addPanelOpenBySceneId[scene.id] = $event"
            @select-scene="onSelect(scene.id)"
            @deselect="store.clearSelection()"
            @delete-scene="onDelete(scene.id)"
            @update:rename-draft="renameValue = $event"
            @rename-commit="commitRename"
            @rename-cancel="cancelRename"
            @set-program="setProgram(scene.id)"
          />
        </div>
      </SceneContextMenu>
    </div>
    <OverlaySoundList />
  </aside>
</template>
