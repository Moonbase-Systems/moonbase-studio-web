/** The podcast director as Bridge reports it, copied from its `manifest.json`: for specs and /dev/studio-plan. */
import type { DirectorPlugin, DirectorPluginsStatePayload } from '../models/bridge/contract.generated';

export const podcastPlugin: DirectorPlugin = {
  id: 'moonbase.podcast',
  folder: 'moonbase-podcast',
  state: 'running',
  error: null,
  name: {
    pl: 'Realizator podcastowy',
    en: 'Podcast director',
  },
  description: {
    pl: 'Pokazuje osobę, która mówi. Schodzi z zasłoniętej kamery i z kadru bez twarzy.',
    en: 'Shows who speaks. Leaves a covered camera and a picture without a face.',
  },
  version: '0.1.0',
  author: 'MoonBase',
  inputs: {
    levels: true,
    frames: {
      width: 320,
    },
  },
  fields: [
    {
      id: 'minShotMs',
      type: 'slider',
      name: {
        pl: 'Najkrótsze ujęcie',
        en: 'Shortest shot',
      },
      min: 500,
      max: 20000,
      step: 100,
      unit: 'ms',
      default: 3000,
      description: {
        pl: 'Tyle czasu scena na pewno zostaje, zanim realizator ją zmieni.',
        en: 'A scene stays at least this long before the director changes it.',
      },
    },
    {
      id: 'maxShotMs',
      type: 'slider',
      name: {
        pl: 'Najdłuższe ujęcie',
        en: 'Longest shot',
      },
      min: 0,
      max: 120000,
      step: 1000,
      unit: 'ms',
      default: 0,
      description: {
        pl: 'Po tym czasie realizator pokazuje na chwilę ujęcie ogólne albo inne z tymi samymi osobami. 0 = bez limitu.',
        en: 'After this time the director shows the wide shot or another scene with the same people. 0 = no limit.',
      },
    },
    {
      id: 'switchMargin',
      type: 'slider',
      name: {
        pl: 'Przewaga do zmiany',
        en: 'Lead needed to switch',
      },
      min: 0,
      max: 0.5,
      step: 0.05,
      default: 0.15,
      description: {
        pl: 'O ile nowa scena musi być lepsza od obecnej. Więcej = mniej zmian.',
        en: 'How much better the new scene must be. More = fewer changes.',
      },
    },
    {
      id: 'cutDelayMs',
      type: 'slider',
      name: {
        pl: 'Zapowiedź przed zmianą',
        en: 'Announcement before a cut',
      },
      min: 0,
      max: 5000,
      step: 100,
      unit: 'ms',
      default: 500,
      description: {
        pl: 'Nowa scena musi tyle prowadzić, a Ty widzisz zapowiedź i możesz ją anulować.',
        en: 'The new scene must lead this long; you see it announced and can cancel it.',
      },
    },
    {
      id: 'operatorHoldMs',
      type: 'slider',
      name: {
        pl: 'Twój wybór sceny',
        en: 'Your pick is kept',
      },
      min: 1000,
      max: 60000,
      step: 1000,
      unit: 'ms',
      default: 8000,
      description: {
        pl: 'Tyle realizator nie rusza sceny, którą wybierzesz. Tyle też nie wraca do anulowanej.',
        en: 'The director leaves your scene alone this long, and does not offer a cancelled one again.',
      },
    },
  ],
  tools: [
    {
      id: 'speaker',
      name: {
        pl: 'Kto mówi',
        en: 'Who speaks',
      },
      description: {
        pl: 'Wybiera scenę z osobą, która mówi do mikrofonu.',
        en: 'Picks the scene with the person speaking into a microphone.',
      },
      fields: [
        {
          id: 'enabled',
          type: 'toggle',
          name: {
            pl: 'Włączone',
            en: 'On',
          },
          default: true,
        },
        {
          id: 'weight',
          type: 'slider',
          name: {
            pl: 'Waga',
            en: 'Weight',
          },
          min: 0,
          max: 5,
          step: 1,
          default: 5,
          description: {
            pl: 'Jak mocno to narzędzie liczy się w ocenie. 0 wyłącza jego wpływ.',
            en: 'How much this tool counts in the score. 0 removes its effect.',
          },
        },
        {
          id: 'thresholdDb',
          type: 'slider',
          name: {
            pl: 'Próg mowy',
            en: 'Speech level',
          },
          min: -60,
          max: 0,
          step: 1,
          unit: 'dB',
          default: -40,
          description: {
            pl: 'Poziom, od którego dźwięk to mowa. Liczony po suwaku miksera.',
            en: 'Sound at or above this level counts as speech. Measured after the fader.',
          },
        },
        {
          id: 'holdMs',
          type: 'slider',
          name: {
            pl: 'Podtrzymanie głosu',
            en: 'Voice hold',
          },
          min: 0,
          max: 5000,
          step: 100,
          unit: 'ms',
          default: 1000,
          description: {
            pl: 'Tyle po ostatnim słowie osoba nadal liczy się jako mówiąca.',
            en: 'A person still counts as speaking this long after the last word.',
          },
        },
      ],
    },
    {
      id: 'shot',
      name: {
        pl: 'Rodzaj ujęcia',
        en: 'Kind of shot',
      },
      description: {
        pl: 'Jedna osoba: zbliżenie. Cisza albo rozmowa: ujęcie ogólne.',
        en: 'One speaker: close-up. Silence or several: wide shot.',
      },
      fields: [
        {
          id: 'enabled',
          type: 'toggle',
          name: {
            pl: 'Włączone',
            en: 'On',
          },
          default: true,
        },
        {
          id: 'weight',
          type: 'slider',
          name: {
            pl: 'Waga',
            en: 'Weight',
          },
          min: 0,
          max: 5,
          step: 1,
          default: 3,
          description: {
            pl: 'Jak mocno to narzędzie liczy się w ocenie. 0 wyłącza jego wpływ.',
            en: 'How much this tool counts in the score. 0 removes its effect.',
          },
        },
      ],
    },
    {
      id: 'priority',
      name: {
        pl: 'Priorytet kamer',
        en: 'Camera priority',
      },
      description: {
        pl: 'Lubi kamery z wyższym priorytetem ze studia.',
        en: 'Prefers cameras with a higher priority in the studio.',
      },
      fields: [
        {
          id: 'enabled',
          type: 'toggle',
          name: {
            pl: 'Włączone',
            en: 'On',
          },
          default: true,
        },
        {
          id: 'weight',
          type: 'slider',
          name: {
            pl: 'Waga',
            en: 'Weight',
          },
          min: 0,
          max: 5,
          step: 1,
          default: 1,
          description: {
            pl: 'Jak mocno to narzędzie liczy się w ocenie. 0 wyłącza jego wpływ.',
            en: 'How much this tool counts in the score. 0 removes its effect.',
          },
        },
      ],
    },
    {
      id: 'occlusion',
      name: {
        pl: 'Zasłonięty obiektyw',
        en: 'Covered lens',
      },
      description: {
        pl: 'Schodzi z kamery, której obraz jest czarny albo jednolity.',
        en: 'Leaves a camera whose picture is black or flat.',
      },
      fields: [
        {
          id: 'enabled',
          type: 'toggle',
          name: {
            pl: 'Włączone',
            en: 'On',
          },
          default: true,
        },
        {
          id: 'weight',
          type: 'slider',
          name: {
            pl: 'Waga',
            en: 'Weight',
          },
          min: 0,
          max: 5,
          step: 1,
          default: 5,
          description: {
            pl: 'Jak mocno ocena sceny spada. 5 zeruje ją, 0 nic nie zmienia.',
            en: 'How far the score of a scene falls. 5 takes it all, 0 changes nothing.',
          },
        },
        {
          id: 'darkLevel',
          type: 'slider',
          name: {
            pl: 'Próg ciemności',
            en: 'Darkness level',
          },
          min: 0,
          max: 60,
          step: 1,
          default: 20,
          description: {
            pl: 'Średnia jasność (0-255), poniżej której obraz uznaje się za zasłonięty.',
            en: 'Mean brightness (0-255) below which the picture counts as covered.',
          },
        },
        {
          id: 'delayMs',
          type: 'slider',
          name: {
            pl: 'Czas do reakcji',
            en: 'Time to react',
          },
          min: 500,
          max: 5000,
          step: 250,
          unit: 'ms',
          default: 1000,
          description: {
            pl: 'Tyle obraz musi być zasłonięty.',
            en: 'The picture must be covered this long.',
          },
        },
      ],
    },
    {
      id: 'face',
      name: {
        pl: 'Twarz w kadrze',
        en: 'Face in the picture',
      },
      description: {
        pl: 'Schodzi ze zbliżenia i planu średniego, na którym nie widać twarzy.',
        en: 'Leaves a close or medium shot without a face.',
      },
      fields: [
        {
          id: 'enabled',
          type: 'toggle',
          name: {
            pl: 'Włączone',
            en: 'On',
          },
          default: true,
        },
        {
          id: 'weight',
          type: 'slider',
          name: {
            pl: 'Waga',
            en: 'Weight',
          },
          min: 0,
          max: 5,
          step: 1,
          default: 3,
          description: {
            pl: 'Jak mocno ocena sceny spada. 5 zeruje ją, 0 nic nie zmienia.',
            en: 'How far the score of a scene falls. 5 takes it all, 0 changes nothing.',
          },
        },
        {
          id: 'delayMs',
          type: 'slider',
          name: {
            pl: 'Czas do reakcji',
            en: 'Time to react',
          },
          min: 500,
          max: 10000,
          step: 500,
          unit: 'ms',
          default: 2000,
          description: {
            pl: 'Tyle twarzy musi nie być.',
            en: 'The face must be missing this long.',
          },
        },
        {
          id: 'minScore',
          type: 'slider',
          name: {
            pl: 'Pewność wykrycia',
            en: 'Detection confidence',
          },
          min: 0.5,
          max: 0.95,
          step: 0.05,
          default: 0.7,
          description: {
            pl: 'Mniej = więcej znalezionych twarzy i więcej pomyłek.',
            en: 'Lower = more faces found and more mistakes.',
          },
        },
      ],
    },
  ],
  reasons: {
    speaker: {
      pl: 'mówi',
      en: 'speaks',
    },
    silence_wide: {
      pl: 'cisza, ujęcie ogólne',
      en: 'silence, wide shot',
    },
    score: {
      pl: 'najlepsza ocena',
      en: 'best score',
    },
    camera_occluded: {
      pl: 'zasłonięty obiektyw',
      en: 'covered lens',
    },
    face_missing: {
      pl: 'brak twarzy',
      en: 'no face',
    },
    long_shot: {
      pl: 'długie ujęcie',
      en: 'long shot',
    },
  },
  signals: {
    speaking: {
      name: {
        pl: 'Mowa',
        en: 'Speech',
      },
      on: {
        pl: 'Mówi',
        en: 'Speaking',
      },
      off: {
        pl: 'Milczy',
        en: 'Silent',
      },
    },
    audio_level: {
      name: {
        pl: 'Poziom głosu',
        en: 'Voice level',
      },
    },
    occluded: {
      name: {
        pl: 'Obiektyw',
        en: 'Lens',
      },
      on: {
        pl: 'Zasłonięta',
        en: 'Covered',
      },
      off: {
        pl: 'Obraz OK',
        en: 'Picture OK',
      },
    },
    face_visible: {
      name: {
        pl: 'Twarz',
        en: 'Face',
      },
      on: {
        pl: 'Twarz widoczna',
        en: 'Face visible',
      },
      off: {
        pl: 'Brak twarzy',
        en: 'No face',
      },
    },
  },
};

/** A made-up second director that uses every field type a manifest can declare. */
export const everyFieldPlugin: DirectorPlugin = {
  id: 'example.fields',
  folder: 'example-fields',
  state: 'running',
  error: null,
  name: { pl: 'Przykład wszystkich pól', en: 'Every field example' },
  description: {
    pl: 'Zmyślony realizator do zrzutów: przełącznik, lista, suwak i liczba.',
    en: 'A made-up director for screenshots: toggle, list, slider and number.',
  },
  version: '1.0.0',
  author: 'MoonBase',
  inputs: { levels: true },
  fields: [
    { id: 'follow', type: 'toggle', name: { pl: 'Śledź rozmowę', en: 'Follow the talk' }, default: true },
    {
      id: 'style',
      type: 'select',
      name: { pl: 'Styl montażu', en: 'Editing style' },
      description: { pl: 'Jak szybko zmieniają się ujęcia.', en: 'How fast the shots change.' },
      options: [
        { value: 'calm', name: { pl: 'Spokojny', en: 'Calm' } },
        { value: 'lively', name: { pl: 'Żywy, z częstymi zmianami ujęć', en: 'Lively, with frequent cuts' } },
      ],
      default: 'calm',
    },
    {
      id: 'minShotMs',
      type: 'slider',
      name: { pl: 'Najkrótsze ujęcie', en: 'Shortest shot' },
      min: 500,
      max: 20000,
      step: 100,
      unit: 'ms',
      default: 3000,
    },
    {
      id: 'seed',
      type: 'number',
      name: { pl: 'Ziarno losowości', en: 'Random seed' },
      description: { pl: 'Liczba całkowita od 0 do 9999.', en: 'A whole number from 0 to 9999.' },
      min: 0,
      max: 9999,
      default: 7,
    },
  ],
  tools: [
    {
      id: 'rest',
      name: { pl: 'Przerwy od mówiącego', en: 'Breaks from the speaker' },
      fields: [
        { id: 'enabled', type: 'toggle', name: { pl: 'Włączone', en: 'On' }, default: false },
        {
          id: 'everyS',
          type: 'number',
          name: { pl: 'Co ile pokazać słuchacza', en: 'Show a listener every' },
          min: 5,
          max: 600,
          unit: 's',
          default: 45,
        },
        {
          id: 'who',
          type: 'select',
          name: { pl: 'Kogo pokazać', en: 'Whom to show' },
          options: [
            { value: 'random', name: { pl: 'Losową osobę', en: 'A random person' } },
            { value: 'longest', name: { pl: 'Kto najdłużej milczy', en: 'Who was silent the longest' } },
          ],
          default: 'longest',
        },
      ],
    },
  ],
};

/** A made-up director that switches by words: it reads the sound of the microphones. */
export const listeningPlugin: DirectorPlugin = {
  id: 'example.words',
  folder: 'example-words',
  state: 'available',
  error: null,
  name: { pl: 'Realizator na słowa', en: 'Director by words' },
  description: {
    pl: 'Zmyślony realizator do zrzutów: zmienia sceny po tym, co mówicie.',
    en: 'A made-up director for screenshots: changes scenes by what you say.',
  },
  version: '1.0.0',
  author: 'MoonBase',
  inputs: { audio: { sampleRate: 16000 } },
};

export const directorPluginsState = (
  patch: Partial<DirectorPluginsStatePayload> = {},
): DirectorPluginsStatePayload => ({
  dir: 'C:\\Users\\Ola\\AppData\\Local\\MoonBase\\Bridge\\directors',
  canOpenFolder: true,
  selected: { id: podcastPlugin.id!, installed: true },
  plugins: [
    {
      id: null,
      folder: 'my-director',
      state: 'invalid',
      error: { code: 'manifest_invalid', message: 'tools[0].fields[1].min: expected a number' },
    },
    podcastPlugin,
  ],
  ...patch,
});
