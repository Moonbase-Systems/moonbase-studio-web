<script setup lang="ts">
import { AlertDialogAction, AlertDialogCancel, AlertDialogRoot } from 'reka-ui';

import { useAutoSetup } from '../../composables/useAutoSetup';
import { useDocumentShortcuts } from '../../composables/useDocumentShortcuts';
import { useProjectDocument } from '../../composables/useProjectDocument';
import { useStudioSessionStore } from '../../store/studio-session.store';
import StudioAutoSetupDialog from '../studio-auto-setup/StudioAutoSetupDialog.vue';
import StudioDialog from '../studio-dialog/StudioDialog.vue';
import StudioOptionsDialog from './StudioOptionsDialog.vue';

const { t } = useI18n();
const store = useStudioSessionStore();
const {
  statusMessage,
  catalog,
  confirmOpen,
  refreshCatalog,
  requestSwitchProject,
  confirmDiscard,
  cancelDiscard,
  saveProject,
  saveProjectAs,
  exportProjectFile,
  importProjectFile,
} = useProjectDocument();

const autoSetup = useAutoSetup();
const menuOpen = ref(false);
const optionsOpen = ref(false);
const renaming = ref(false);
const nameDraft = ref('');
const nameError = ref<string | null>(null);
const nameInputRef = ref<HTMLInputElement | null>(null);
const menuRootRef = ref<HTMLElement | null>(null);
const importInputRef = ref<HTMLInputElement | null>(null);

/** "Saved" is one word and stays in the bar; anything longer is a notice under it. */
const savedWord = computed(() => (statusMessage.value === t('studio.document.saved') ? statusMessage.value : null));
const notice = computed(() => (savedWord.value ? null : statusMessage.value));

const menuProjects = computed(() => {
  const current = store.project;
  if (!current) {
    return catalog.value;
  }
  if (catalog.value.some((project) => project.id === current.id)) {
    return catalog.value;
  }
  return [
    { id: current.id, name: current.name, type: current.type, updatedAt: current.metadata.updatedAt },
    ...catalog.value,
  ];
});

watch(
  () => store.project?.name,
  (name) => {
    if (!renaming.value && name) {
      nameDraft.value = name;
    }
  },
  { immediate: true },
);

function startRename() {
  if (!store.project || renaming.value) {
    return;
  }
  menuOpen.value = false;
  nameDraft.value = store.project.name;
  nameError.value = null;
  renaming.value = true;
  void nextTick(() => {
    nameInputRef.value?.focus();
    nameInputRef.value?.select();
  });
}

function cancelRename() {
  renaming.value = false;
  nameError.value = null;
  nameDraft.value = store.project?.name ?? '';
}

function commitRename() {
  if (!renaming.value || !store.project) {
    return;
  }
  const trimmed = nameDraft.value.trim();
  if (trimmed === store.project.name) {
    cancelRename();
    return;
  }
  const result = store.updateProject({ name: trimmed });
  if (!result.ok) {
    nameError.value = t('studio.document.invalidProjectName');
    void nextTick(() => {
      nameInputRef.value?.focus();
    });
    return;
  }
  nameError.value = null;
  renaming.value = false;
}

function onRenameKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitRename();
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    cancelRename();
  }
}

async function openMenu() {
  menuOpen.value = true;
  await refreshCatalog();
}

async function toggleMenu() {
  if (menuOpen.value) {
    menuOpen.value = false;
    return;
  }
  await openMenu();
}

function chooseProject(projectId: string) {
  menuOpen.value = false;
  requestSwitchProject(projectId);
}

async function onSave() {
  menuOpen.value = false;
  await saveProject();
}

async function onSaveAs() {
  menuOpen.value = false;
  await saveProjectAs();
}

async function onExport() {
  await exportProjectFile();
  menuOpen.value = false;
}

function onImport() {
  menuOpen.value = false;
  importInputRef.value?.click();
}

async function onImportFile(event: Event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) {
    return;
  }
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    return;
  }
  await importProjectFile(file);
}

/** The options dialog closes first, so two dialogs never fight over focus. */
function onAutoSetup() {
  optionsOpen.value = false;
  void nextTick(() => autoSetup.open());
}

function onOptions() {
  menuOpen.value = false;
  optionsOpen.value = true;
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!menuOpen.value) {
    return;
  }
  const root = menuRootRef.value;
  if (root && event.target instanceof Node && root.contains(event.target)) {
    return;
  }
  menuOpen.value = false;
}

function onWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && menuOpen.value && !renaming.value) {
    menuOpen.value = false;
  }
}

useDocumentShortcuts({ saveProject, openMenu, menuOpen });

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onWindowKeydown);
});

onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  window.removeEventListener('keydown', onWindowKeydown);
});

const menuItemClass =
  'text-body-sm hover:bg-surface-container-high focus-visible:ring-accent px-xxx-sm h-row w-full truncate text-left font-sans outline-none focus-visible:ring-2 focus-visible:ring-inset';
</script>

<template>
  <div class="gap-x-md 2xl:gap-x-xx-lg min-h-bar flex min-w-0 flex-1 flex-wrap items-center">
    <!-- What does not fit one row (a recording and a paused automatic at 1280 px) goes to a second one, not off screen. -->
    <!-- One group that never gets narrower than its parts, so the right side wraps before they are lost. -->
    <div class="gap-x-md 2xl:gap-x-xx-lg flex flex-1 items-center">
      <div
        v-if="store.project"
        ref="menuRootRef"
        class="relative w-[12rem] min-w-[12rem] max-w-fit grow"
      >
        <input
          v-if="renaming"
          ref="nameInputRef"
          v-model="nameDraft"
          type="text"
          maxlength="128"
          class="text-body-sm text-on-surface border-on-surface-dim px-xxx-sm focus:border-accent h-row w-full min-w-0 border bg-transparent font-sans outline-none"
          :aria-label="t('studio.document.renameProject')"
          :aria-invalid="nameError ? true : undefined"
          @keydown="onRenameKeydown"
          @blur="commitRename"
        />
        <button
          v-else
          type="button"
          class="text-body-sm text-on-surface hover:text-accent focus-visible:ring-accent focus-visible:ring-offset-surface gap-xxx-sm h-row flex max-w-[min(100%,22.4rem)] items-center text-left font-sans outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          data-project-menu-trigger
          data-tour="project-menu"
          :title="store.project.name"
          :aria-expanded="menuOpen"
          aria-haspopup="menu"
          :aria-label="t('studio.document.menu')"
          @click="toggleMenu"
        >
          <span
            v-if="store.isDirty && !store.lent"
            class="bg-accent size-xxx-sm shrink-0 rounded-full"
            aria-hidden="true"
          />
          <span class="min-w-0 truncate">{{ store.project.name }}</span>
          <IconChevronRight
            v-if="!menuOpen"
            class="text-on-surface-dim size-4 shrink-0"
          />
          <IconChevronDown
            v-else
            class="text-on-surface-dim size-4 shrink-0"
          />
        </button>
        <div
          v-if="menuOpen"
          class="border-line bg-surface-container p-tiny mt-tiny absolute left-0 top-full z-40 w-[28rem] border"
          role="menu"
        >
          <span class="text-label text-on-surface-dim px-xxx-sm py-tiny block font-mono uppercase">
            {{ t('studio.document.projects') }}
          </span>
          <p
            v-if="menuProjects.length === 0"
            class="text-body-sm text-on-surface-dim px-xxx-sm h-row flex items-center font-sans"
          >
            {{ t('studio.document.emptyCatalog') }}
          </p>
          <button
            v-for="project in menuProjects"
            :key="project.id"
            type="button"
            role="menuitem"
            :class="[menuItemClass, project.id === store.project?.id ? 'text-accent' : 'text-on-surface']"
            @click="chooseProject(project.id)"
          >
            {{ project.name }}
          </button>
          <div class="border-line mt-tiny pt-tiny flex flex-col border-t">
            <button
              type="button"
              role="menuitem"
              :class="[menuItemClass, 'text-on-surface']"
              :disabled="!store.project"
              @click="onSave"
            >
              {{ t('studio.document.save') }}
            </button>
            <button
              type="button"
              role="menuitem"
              :class="[menuItemClass, 'text-on-surface']"
              :disabled="!store.project"
              @click="onSaveAs"
            >
              {{ t('studio.document.saveAs') }}
            </button>
            <button
              type="button"
              role="menuitem"
              :class="[menuItemClass, 'text-on-surface']"
              :disabled="!store.project"
              @click="onExport"
            >
              {{ t('studio.document.exportFile') }}
            </button>
            <button
              type="button"
              role="menuitem"
              :class="[menuItemClass, 'text-on-surface']"
              @click="onImport"
            >
              {{ t('studio.document.importFile') }}
            </button>
            <button
              type="button"
              role="menuitem"
              :class="[menuItemClass, 'text-on-surface']"
              @click="onOptions"
            >
              {{ t('studio.document.options') }}
            </button>
            <button
              type="button"
              role="menuitem"
              :class="[menuItemClass, 'text-on-surface']"
              @click="startRename"
            >
              {{ t('studio.document.rename') }}
            </button>
          </div>
        </div>
        <p
          v-if="nameError"
          class="text-body-x-sm text-error mt-x-tiny truncate"
        >
          {{ nameError }}
        </p>
        <!-- A notice is a sentence: under the bar it is read whole, however narrow the window is. -->
        <div
          v-if="notice && !menuOpen"
          class="border-line bg-surface-container px-x-sm py-xxx-sm gap-x-sm absolute left-0 top-full z-30 mt-3 flex w-[36rem] items-start border"
          data-document-notice
        >
          <p
            class="text-body-sm text-on-surface min-w-0 flex-1 font-sans"
            role="status"
          >
            {{ notice }}
          </p>
          <button
            type="button"
            class="text-on-surface-dim hover:text-on-surface focus-visible:ring-accent size-control inline-flex shrink-0 items-center justify-center outline-none focus-visible:ring-2"
            :aria-label="t('studio.document.closeNotice')"
            @click="statusMessage = null"
          >
            <Icon
              name="mdi:close"
              class="size-md"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <slot name="leading" />

      <span
        v-if="savedWord"
        class="text-label text-on-surface-dim truncate font-mono uppercase"
        role="status"
      >
        {{ savedWord }}
      </span>
    </div>

    <div class="gap-md min-h-bar ml-auto flex max-w-full flex-wrap items-center justify-end">
      <slot name="trailing" />
    </div>

    <AlertDialogRoot v-model:open="confirmOpen">
      <StudioDialog
        tone="error"
        :title="t('studio.document.discardTitle')"
        :description="t('studio.document.discardMessage')"
      >
        <template #actions>
          <AlertDialogAction as-child>
            <BaseTextButton
              :text="t('studio.document.discardConfirm')"
              class="text-accent"
              @click="confirmDiscard"
            />
          </AlertDialogAction>
          <AlertDialogCancel as-child>
            <BaseTextButton
              :text="t('studio.document.cancel')"
              @click="cancelDiscard"
            />
          </AlertDialogCancel>
        </template>
      </StudioDialog>
    </AlertDialogRoot>

    <StudioOptionsDialog
      v-model="optionsOpen"
      @auto-setup="onAutoSetup"
    />
    <StudioAutoSetupDialog />
    <input
      ref="importInputRef"
      type="file"
      accept=".moonbase,.json,application/json"
      class="sr-only"
      :aria-label="t('studio.document.importFile')"
      @change="onImportFile"
    />
  </div>
</template>
