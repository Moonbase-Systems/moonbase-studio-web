# Recording Engine

`RecordingEngine` w `infrastructure/recording/` dostaje tylko `MediaStream`. Nie zna scen. Blob i `MediaRecorder` nie wchodzą do `Project`.

## Stany

`idle`, `preparing`, `recording`, `paused`, `finalizing`, `completed`, `error`.

Drugi start w trakcie nagrania jest odrzucany. `stop()` czeka na ostatnie `dataavailable`. Czas liczy `performance.now()` i stoi w pauzie.

## MIME i bitrate

`MediaRecorder.isTypeSupported` w kolejności: WebM VP9+Opus, WebM VP8+Opus, MP4 AVC+AAC. Rozszerzenie wynika z wybranego typu.

Wideo przy 1080p: Low 4, Standard 8, High 12, Very High 20 Mb/s. Inny rozmiar kadru skaluje bitrate liczbą pikseli względem 1920×1080. Audio jest osobno, 128 kb/s. FPS bierzemy z profilu. Lista 24, 25, 29.97, 30, 50, 59.94 i 60 jest dopuszczalna bez zaokrąglania; profil może nieść też inną dodatnią liczbę.

## Plik

Jakość to cztery presety bitrate wideo, skalowane liczbą pikseli kadru. Kontener to `auto`, WebM albo MP4, z typów, które `MediaRecorder` zgłasza. Nazwa jest wzorcem `{name}` `{date}` `{time}` i reszty daty. Rozszerzenie dokłada wybrany kontener. Katalogu nie da się wybrać: lokalnie robi to okno zapisu przeglądarki, a w Bridge opcja `--recording-dir`.

Gdy przeglądarka ma `showSaveFilePicker`, fragmenty idą do strumienia pliku. W przeciwnym razie powstaje Blob i pobranie, a adres obiektu jest zwalniany. Anulowanie wyboru pliku nie jest zapisem.

Domyślna nazwa: oczyszczona nazwa projektu, data `RRRRMMDD-ggmmss` i rozszerzenie MIME.

Metadane (`id`, `projectId`, `fileName`, `mimeType`, `sizeBytes`, `durationMs`, `width`, `height`, `frameRate`, `createdAt`) idą do store IndexedDB `recordings` w bazie `moonbase-studio`. Nie ma ich w `ProjectFile` i nie ma ich w PostgreSQL. `FileSystemFileHandle` zostaje tylko tam, gdzie przeglądarka umie go odtworzyć. Brak uchwytu oznacza wpis, którego nie da się otworzyć ponownie. UI mówi to wprost.

## Dwa nagrania

Są dwa różne nagrania i nie wolno ich mylić.

|                 | Lokalne (ten silnik)                                               | Bridge (kontrakt 1.9)                                    |
| --------------- | ------------------------------------------------------------------ | -------------------------------------------------------- |
| Nagrywa         | aktywną scenę edytora i dźwięk przeglądarki, przez `MediaRecorder` | Program i miks Bridge, do pliku MKV                      |
| Zamknięta karta | kończy nagranie                                                    | nagranie trwa                                            |
| Warstwa strony  | plansza zamiast strony                                             | prawdziwa strona, gdy Bridge ma `browser_source`         |
| Pauza           | tak                                                                | nie                                                      |
| Plik            | picker albo pobranie, wpis w IndexedDB                             | folder Bridge (`--recording-dir`), bez wpisu w IndexedDB |

Reguły (`application/recording-controls.ts`, `composables/useBridgeRecording.ts`):

- Z flagą `recording` w `capabilities.features` przycisk Record w górnym pasku steruje Bridge. Etykieta mówi „Nagraj Program” (Record Program), a podpowiedź wyjaśnia, że to nie jest edytowana scena. Bez flagi (brak Bridge, starszy Bridge) nic się nie zmienia: Record to ten silnik.
- Lokalne nagranie, które już trwa, gdy Bridge się połączy, zostaje przy swoich przyciskach do końca. Przycisk Bridge pojawia się po nim.
- Nagranie Bridge nie nagrywa się do IndexedDB, a straż zmiany sceny dotyczy tylko lokalnego.
- `StudioBridgeRecording.vue` stoi obok transportu: stan, czas, Stop, a gdy transmisja ukrywa Record, własny Start. Błąd (`recording.state.error`, albo odmowa komendy) pokazuje, co zrobić, a nie kod. Zapisany plik jest nazwany tylko wtedy, gdy ta karta widziała jego zamknięcie.
- Karta z innym projektem czeka, aż nagranie się skończy (`foreignProgram` liczy nagranie jak antenę). Kreator automatycznej konfiguracji też je liczy.
- `recording.state` nie zmienia `session.state`: stan sesji `ready` z nagraniem znaczy tylko, że nie ma transmisji.

## UI

Przycisk Record w górnym pasku uruchamia ten silnik, gdy Bridge nie nagrywa (patrz wyżej). Zakładka Nagranie w opcjach ma u góry odczyt nagrania Bridge (gdy trwa) i kategorię Plik: jakość, kontener i nazwa, tylko dla nagrania lokalnego. Niżej jest stan, czas, wymiary profilu, FPS żądane i zmierzone oraz MIME. Nie ma procentu zapisu. Kodera i nadpisywania pliku nie da się ustawić.

Usunięcie warstwy aktywnej sceny w trakcie nagrania pyta, czy zatrzymać nagranie. Reszta edytora działa.

Prawdziwe odtworzenie pliku 720p/1080p jest ręczne. Cisza `MediaRecorder` nie jest zaliczana jako sukces.
