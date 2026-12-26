# Ustawienia poza edytorem

Katalog pól, których nie da się zmienić w edytorze warstw. Porównanie: OBS Studio (Stream, Output, Audio, Video, Hotkeys, Advanced) i vMix (Streaming Quality, szyny audio, opóźnienie wyjścia). Z OBS i vMix dochodzą propozycje oznaczone **Propozycja**. Reszta jest w issue Linear FR-02–FR-20. Stan sprawdzony w kodzie 25 grudnia 2026.

Z katalogu wypadły kontrolki, które edytor już ma: nazwa projektu i sceny, kolejność, widoczność, blokada i grupa warstw, transformacja i kadr, tekst, kształt, obraz, dopasowanie ekranu i kamery, odtwarzanie wideo i animacji, przeglądarka (adres, zoom, odświeżanie, dźwięk karty) oraz miks kanału (głośność, wzmocnienie, mute, solo, balans, monitoring, przesunięcie, equalizer, kompresor, limiter, bramka, presety, mikrofony z przeglądarki, szyna nakładek).

Kolejność idzie od tego, co operator ustawia przed startem, do pól, które zwykle zostają na wartościach domyślnych.

1. Transmisja
2. Obraz
3. Urządzenia
4. Sterowanie
5. Odczyt
6. Dźwięk
7. Nagranie
8. Tło sceny
9. Skróty
10. Połączenie
11. Realizator

**Dostęp** mówi, kiedy pole da się ustawić.

- `Od razu` — zapis w dokumencie, bez sesji Bridge.
- `Po Bridge` — lista urządzeń albo stan wykonania przychodzi z sesji Bridge. [STU-7](https://linear.app/moonbase-systems/issue/STU-7/tryb-standalone-i-connected).

Zerwanie Bridge zostawia wartości w pliku i chowa pola `Po Bridge`.

**Wdrożenie** mówi, jak jest dziś w kodzie. To osobna oś od **Dostępu**.

- `Działa` — operator może tego użyć, a skutek jest prawdziwy.
- `Nieczynne` — pole widać w Opcjach jako wyłączone, żeby było wiadomo, czego brakuje. Spis tych pól jest w `components/studio-top-bar/studio-option-catalog.ts`.
- `Nie ma` — nie ma nawet pola.

Pola, które działają, mają własne komponenty: `StudioTransmissionSection.vue`, `StudioOutputFormatSection.vue`, `StudioReadoutSection.vue`, `StudioRecordingSection.vue`. Sekcje Transmisja, Urządzenia, Odczyt i Połączenie są ukryte bez Bridge (`bridge-section-availability.ts`). Opcje mają też sekcję Wygląd (motyw jasny i ciemny).

## 1. Transmisja

Pola z [STU-8](https://linear.app/moonbase-systems/issue/STU-8/fr-02-ustawienia-transmisji-w-dokumencie), uzupełnione o koder z OBS i vMix. Zapis nie otwiera połączenia. Start jest w sterowaniu. Zmiana w trakcie transmisji działa od następnego startu.

### Cel

| Właściwość  | Typ   | Zakres                                          | Domyślnie | Dostęp  | Wdrożenie                                                                                                                           |
| ----------- | ----- | ----------------------------------------------- | --------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `target`    | enum  | `custom`, `youtube`, `twitch`                   | `custom`  | Od razu | Działa. Podpowiada adres. Kick nie ma na liście: można wpisać jego adres jako własny serwer.                                        |
| `serverUrl` | tekst | adres `rtmp://` albo `rtmps://`, do 2048 znaków | pusty     | Od razu | Działa (`destination.url`). Klucza nie wpisuje się w adres.                                                                         |
| `streamKey` | tekst | klucz z panelu platformy                        | pusty     | Od razu | Działa. Domyślnie ukryty. Zapisuje się w przeglądarce, a eksport do paczki `.moonbase` go pomija. Po imporcie Studio prosi o klucz. |

`custom` to własny serwer RTMP. Dla platformy z listy `serverUrl` można wypełnić z wybranego ingestu, a operator i tak może go nadpisać. Klucz nie wchodzi do podglądu ani do logu sesji.

### Jakość

| Właściwość             | Typ          | Zakres                     | Domyślnie | Dostęp  | Wdrożenie                                                                          |
| ---------------------- | ------------ | -------------------------- | --------- | ------- | ---------------------------------------------------------------------------------- |
| `videoBitrateKbps`     | liczba, kb/s | 100…100000                 | 4500      | Od razu | Działa (`video.bitrateKbps`).                                                      |
| `frameRate`            | liczba, kl/s | zgodne z kanwą albo niższe | 30        | Od razu | Działa. Osobnego pola nie ma: strumień bierze klatki z formatu wyjścia (sekcja 2). |
| `enforceServiceLimits` | bool         | tak / nie                  | tak       | Od razu | Nieczynne, pole widać jako wyłączone. Limity usług zna tylko kreator.              |
| `rateControl`          | enum         | `cbr`                      | `cbr`     | Od razu | Nieczynne, pole widać jako wyłączone. Zawsze CBR.                                  |
| `keyframeIntervalSec`  | liczba, s    | 0,5–20                     | 2         | Od razu | Działa.                                                                            |

`cbr` trzyma stały bitrate, którego wymagają Twitch, YouTube i Kick. Interwał klatek kluczowych 2 s jest wspólnym wymaganiem tych platform.

### Koder

| Właściwość      | Typ  | Zakres                                                  | Domyślnie                        | Dostęp    | Wdrożenie                                                                                         |
| --------------- | ---- | ------------------------------------------------------- | -------------------------------- | --------- | ------------------------------------------------------------------------------------------------- |
| `encoder`       | enum | `auto` albo identyfikator z listy Bridge                | `auto`                           | Po Bridge | Działa. Lista przychodzi z Bridge i zawiera tylko kodery, które przeszły próbę na tym komputerze. |
| `encoderPreset` | enum | `ultrafast`…`slow` dla x264; preset jakości dla sprzętu | `veryfast` / odpowiednik jakości | Po Bridge | Nieczynne, pole widać jako wyłączone.                                                             |

`auto` bierze pierwszy koder z listy Bridge. Lista koderów zależy od maszyny, na której stoi Bridge, dlatego wybór czeka na sesję.

### Automatyczna konfiguracja

Kreator w oknie Opcji, na górze zakładki Transmisja, widoczny także bez Bridge. Raz oferuje go karta w obszarze roboczym (znacznik `moonbase.studio.autoSetup` w `localStorage`, nie w projekcie). Zadaje trzy pytania: gdzie nadajesz, co jest ważniejsze (ruch albo szczegóły) i jaka jest prędkość wysyłania. Odpowiedź o usłudze dobiera tylko limity. Kreator nie zmienia adresu ani klucza.

Reguły są w `application/stream-recommendation.ts`: limity bitrate usług, drabina rozmiarów i klatek, zapas 30% łącza oraz marginesy 1,5× dla kodera sprzętowego i 2× dla programowego. Bez pomiaru wynik jest oszacowaniem i tak jest opisany.

Z Bridge, który zgłasza `benchmark` (kontrakt 1.10), po pytaniach jest krok pomiaru (`auto-setup-measure.ts`, `AutoSetupMeasure.vue`). Ma jeden przycisk z uczciwym czasem (około 15 s na koder: 2 s renderer + 9 s na koder + 1 s, zaokrąglone w górę do 5 s, Bridge przerywa po 60 s), postęp słowami („Test 3 z 6: kodowanie, NVIDIA NVENC, 1920×1080”), Zatrzymaj i Pomiń (wtedy jest oszacowanie). Po sukcesie kreator sam przechodzi do wyniku, który mówi, kiedy i na której karcie zmierzono, a ostrzeżenie o oszacowaniu znika. Licznik kroków to „z 3” z pomiarem i „z 2” bez. Bez funkcji (starszy Bridge) albo bez Bridge kreator jest taki jak przedtem.

Wynik, który Bridge już ma w pamięci (powtarza go każdemu nowemu połączeniu), jest użyty od razu, gdy jest świeży: **nie starszy niż doba i z tej samej karty, której używa teraz renderer** (`checkMeasurement`). Wtedy wynik daje „Zmierz ponownie”. Starszy albo z innej karty wychodzi na krok pomiaru. Bridge trzyma wynik tylko w pamięci, więc po jego restarcie zawsze trzeba zmierzyć od nowa. Stan, który był już najnowszy przy otwarciu kroku, jest „starą wiadomością” i nigdy nie jest uznany za wynik tego uruchomienia (`measurePhase`).

Zamknięcie okna kończy uruchomienie, które zaczęła ta karta, i tylko takie. Start transmisji albo nagrania z innej karty kończy pomiar (`cancelled`, `stream_started`, `recording_started`), a utrata Bridge ma własny tekst. Każdy z tych końców oferuje ponowny pomiar albo oszacowanie.

Zastosowanie to jedna komenda (`applyAutoSetup`) i jeden krok historii: profil wyjścia, tempo przechwytywania, wideo i dźwięk strumienia oraz przeskalowanie wszystkich scen. Jest wyłączone w czasie transmisji, zatrzymywania i nagrywania, lokalnego albo Bridge.

## 2. Obraz

### Kanwa

Źródło: `settings.outputProfile` ([output-frame.md](./architecture/output-frame.md)). Kanwa jest ramką kompozycji. Warstwy układają się w tych wymiarach.

| Właściwość  | Typ          | Zakres | Domyślnie | Dostęp  | Wdrożenie                                           |
| ----------- | ------------ | ------ | --------- | ------- | --------------------------------------------------- |
| `width`     | liczba, px   | > 0    | 1920      | Od razu | Działa. Format wyjścia: preset albo własne wymiary. |
| `height`    | liczba, px   | > 0    | 1080      | Od razu | Działa. Tak samo jak `width`.                       |
| `frameRate` | liczba, kl/s | > 0    | 30        | Od razu | Działa. Tempo Programu i obu nagrań.                |

### Rozdzielczość wyjścia

**Propozycja** z OBS (Output / Scaled Resolution) i vMix (Encode Size). Osobna od kanwy, żeby 1080p w edytorze mogło zejść do 720p na strumieniu. Tego podziału nie wprowadzono: do zejścia na 720p służy zmiana formatu albo kreator, który skaluje też sceny.

| Właściwość     | Typ        | Zakres               | Domyślnie      | Dostęp  | Wdrożenie                                                                             |
| -------------- | ---------- | -------------------- | -------------- | ------- | ------------------------------------------------------------------------------------- |
| `outputWidth`  | liczba, px | > 0, proporcje kanwy | równe `width`  | Od razu | Nie ma. Projekt ma jedną ramkę: kompozycja, strumień i nagranie mają ten sam rozmiar. |
| `outputHeight` | liczba, px | > 0, proporcje kanwy | równe `height` | Od razu | Nie ma. Tak samo jak `outputWidth`.                                                   |

### Kolor

`colorSpace` jest w modelu projektu. Format i zakres to **propozycja** z OBS Advanced. Dotyczą kodera RTMP, nie podglądu w przeglądarce. `partial` to zakres ograniczony, którego oczekują Twitch, YouTube i Kick. `full` rozjaśnia czerń i biel, gdy odbiorca też czyta pełny zakres.

| Właściwość    | Typ   | Zakres                 | Domyślnie | Dostęp  | Wdrożenie                                                                       |
| ------------- | ----- | ---------------------- | --------- | ------- | ------------------------------------------------------------------------------- |
| `colorSpace`  | tekst | dowolny identyfikator  | puste     | Od razu | Nieczynne, pole widać jako wyłączone. Wartość jest w pliku, nikt jej nie czyta. |
| `colorFormat` | enum  | `NV12`, `I420`, `I444` | `NV12`    | Od razu | Nieczynne, pole widać jako wyłączone.                                           |
| `colorRange`  | enum  | `partial`, `full`      | `partial` | Od razu | Nieczynne, pole widać jako wyłączone.                                           |

## 3. Urządzenia

Sekcja Urządzenia w Opcjach pokazuje listę urządzeń Bridge. Wybór urządzenia jest w inspektorze źródła. Lista pochodzi z Bridge. Definicja źródła (nazwa, typ, włączenie) zostaje w dokumencie. Wybór fizycznego urządzenia czeka na sesję.

### Mikrofon programu

[STU-29](https://linear.app/moonbase-systems/issue/STU-29/fr-16-miks-programu). Utrata mikrofonu nie zatrzymuje obrazu.

| Właściwość           | Typ   | Zakres                       | Domyślnie | Dostęp    | Wdrożenie                                                                                  |
| -------------------- | ----- | ---------------------------- | --------- | --------- | ------------------------------------------------------------------------------------------ |
| `programMicDeviceId` | tekst | wejście audio z listy Bridge | puste     | Po Bridge | Nieczynne tutaj. Mikrofony dodaje się pod listą scen jako źródła, z listy urządzeń Bridge. |

### Kamera

[STU-26](https://linear.app/moonbase-systems/issue/STU-26/fr-04-zrodla-na-programie), [STU-65](https://linear.app/moonbase-systems/issue/STU-65/linux-kamera-v4l2). Źródło kamery na scenie 2D. Lista urządzeń przychodzi z Bridge. Na Linuxie `deviceId` to ścieżka `/dev/v4l/by-id/...`. Brak urządzenia jest błędem źródła, program jedzie dalej.

| Właściwość           | Typ   | Zakres                                        | Domyślnie | Dostęp    | Wdrożenie                                                                                                                          |
| -------------------- | ----- | --------------------------------------------- | --------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `deviceId`           | tekst | pozycja z listy kamer Bridge                  | puste     | Po Bridge | Działa w inspektorze warstwy kamery: lista z Bridge, a bez niego z przeglądarki. Pole w Opcjach (`cameraDeviceId`) jest nieczynne. |
| `audioInputDeviceId` | tekst | wejście audio tej kamery albo osobny mikrofon | puste     | Po Bridge | Nieczynne. Dźwięk kamery dodaje się jako osobny mikrofon.                                                                          |

### Ekran

[STU-26](https://linear.app/moonbase-systems/issue/STU-26/fr-04-zrodla-na-programie), [STU-66](https://linear.app/moonbase-systems/issue/STU-66/linux-ekran-przez-portal-screencast-i-pipewire). `captureTarget` jest wskazówką w dokumencie. Na Windows ekran albo okno wybiera się z listy, a na Linuksie w oknie systemu (przycisk „Wybierz w systemie”). Token przywrócenia portalu trzyma Bridge, więc kolejna sesja na Linuksie nie pyta o zgodę. Nie ma go w dokumencie ani w opcjach.

| Właściwość      | Typ   | Zakres                   | Domyślnie | Dostęp    | Wdrożenie                                                                                       |
| --------------- | ----- | ------------------------ | --------- | --------- | ----------------------------------------------------------------------------------------------- |
| `captureTarget` | enum  | `display`, `window`      | `display` | Od razu   | Działa w inspektorze warstwy ekranu. Bridge przechwytuje ekran albo jedno okno.                 |
| `displayId`     | tekst | ekran albo okno z Bridge | puste     | Po Bridge | Działa w inspektorze warstwy ekranu, z listy Bridge, a na Linuksie z okna systemu (`portal:…`). |

## 4. Sterowanie

Akcje, nie pola dokumentu. [STU-19](https://linear.app/moonbase-systems/issue/STU-19/fr-03-sterowanie-transmisja). Wszystkie `Po Bridge`. Przycisk pokazuje stan zgłoszony przez Bridge (`connected` albo `error`), nie samo kliknięcie.

| Akcja              | Skutek                                                           | Wdrożenie                                                                         |
| ------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Start              | Publikuje Program Output i miks na `serverUrl` oraz `streamKey`. | Działa. Przycisk Stream na pasku.                                                 |
| Pauza              | Rozłącza publikację, zostawia proces i projekt.                  | Nie ma, celowo. Rozłączenie RTMP kończy transmisję u widzów na Twitchu i YouTube. |
| Wznowienie         | Łączy się tym samym adresem i kluczem.                           | Działa po błędzie RTMP albo po pauzie wywołanej przez innego klienta Bridge.      |
| Stop               | Zostawia proces i dokument. Adres i klucz zostają.               | Działa.                                                                           |
| Przełączenie sceny | Zmienia kompozycję programu bez zrywania RTMP.                   | Działa: przycisk PGM, dwuklik nazwy, menu sceny, skróty i pulpit realizatora.     |

## 5. Odczyt

[STU-18](https://linear.app/moonbase-systems/issue/STU-18/fr-17-panel-monitorowania), [STU-31](https://linear.app/moonbase-systems/issue/STU-31/fr-17-liczby-z-wykonania). Studio ich nie wpisuje. Brak pomiaru zostaje pustym polem. Dostęp: `Po Bridge`.

| Odczyt            | Jednostka                    | Źródło        | Wdrożenie                                                                                                                            |
| ----------------- | ---------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Jakość połączenia | skala zgłoszona przez Bridge | stan RTMP     | Nieczynne w Opcjach. Pasek nad planem w widoku Studio ma słowo o łączu (`broadcast-strip-view.ts`): stabilne, niestabilne, utracone. |
| Bitrate           | kb/s                         | postęp FFmpeg | Działa, z wykresem z ostatniej minuty.                                                                                               |
| FPS renderu       | kl/s                         | proces Bridge | Działa. Obok jest wartość docelowa.                                                                                                  |
| Opóźnienie        | ms                           | postęp FFmpeg | Nieczynne. Bridge go nie mierzy.                                                                                                     |
| CPU               | procent                      | proces        | Działa.                                                                                                                              |
| Pamięć            | MB                           | proces        | Działa.                                                                                                                              |

## 6. Dźwięk

### Bitrate strumienia

**Propozycja** z OBS (Audio Bitrate) i vMix (Audio Bit Rate). Linear mówi o jednym bitrate transmisji. To pole jest osobno od wideo. 160 kb/s to sufit Twitcha dla AAC. vMix przyjmuje od 64 kb/s.

| Właściwość         | Typ          | Zakres | Domyślnie | Dostęp  | Wdrożenie                                         |
| ------------------ | ------------ | ------ | --------- | ------- | ------------------------------------------------- |
| `audioBitrateKbps` | liczba, kb/s | 32–512 | 160       | Od razu | Działa, w sekcji Transmisja.                      |
| `audioCodec`       | enum         | `aac`  | `aac`     | Od razu | Nieczynne, pole widać jako wyłączone. Zawsze AAC. |

### Format sygnału

Źródło: model `ProjectAudioSettings`.

| Właściwość   | Typ        | Zakres           | Domyślnie | Dostęp  | Wdrożenie                                                      |
| ------------ | ---------- | ---------------- | --------- | ------- | -------------------------------------------------------------- |
| `sampleRate` | liczba, Hz | 44100 albo 48000 | 48000     | Od razu | Nieczynne, pole widać jako wyłączone. Bridge miksuje w 48 kHz. |
| `channels`   | liczba     | 1 albo 2         | 2         | Od razu | Nieczynne, pole widać jako wyłączone. Miks jest stereo.        |

### Wyjście odsłuchu

**Propozycja** z OBS (Audio Monitoring Device). Monitoring kanału jest już w inspektorze. Tu wybiera się urządzenie, na które ten odsłuch idzie.

| Właściwość        | Typ                      | Zakres                     | Domyślnie         | Dostęp    | Wdrożenie                                                                                                                           |
| ----------------- | ------------------------ | -------------------------- | ----------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `monitorDeviceId` | identyfikator urządzenia | lista wyjść audio z Bridge | wyjście systemowe | Po Bridge | Działa, gdy Bridge podaje listę wyjść. Kto gra odsłuch: [audio-engine.md](./architecture/audio-engine.md#who-plays-the-headphones). |

### Opóźnienie względem obrazu

**Propozycja** z vMix (External Output → Audio Delay). Przesunięcie kanału jest już w inspektorze. To pole przesuwa cały miks względem obrazu programu. Dodatnia wartość opóźnia dźwięk, gdy głos wyprzedza usta.

| Właściwość            | Typ        | Zakres     | Domyślnie | Dostęp  | Wdrożenie                                                                                                                                        |
| --------------------- | ---------- | ---------- | --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `programAudioDelayMs` | liczba, ms | −1000…1000 | 0         | Od razu | Nieczynne, pole widać jako wyłączone. Opóźnienie jednego kanału (`syncOffsetMs`) działa na Programie, od 0 do 1000 ms. Wartość ujemna gra jak 0. |

## 7. Nagranie

Lokalne nagranie idzie przez `MediaRecorder` w tej przeglądarce, bez Bridge. Z Bridge, który ma flagę `recording` (kontrakt 1.9), przycisk Record nagrywa Program do pliku MKV w folderze Bridge: folder wybiera Bridge (`--recording-dir`), żadna komenda nie niesie ścieżki, a poniższe ustawienia Pliku dotyczą tylko nagrania lokalnego. Od kontraktu 1.13 zakładka Nagranie pokazuje u góry odczyt nagrania Bridge (stan, folder, plik, rozmiar, wolne miejsce, klatki na sekundę, prędkość, pominięte klatki, dodaną ciszę i odrzucony dźwięk, tylko w czasie nagrywania) oraz przycisk Otwórz folder (flaga `recording_open_folder`, tylko Windows). Przycisk nie niesie ścieżki, a odmowa (folder powstaje przy pierwszym nagraniu) ma własny komunikat pod przyciskiem. Wiersz `recordingPath` jest wtedy ukryty. Kategoria Plik w zakładce Nagranie ustawia jakość, kontener i nazwę. Katalog, `mkv`, `mov`, nadpisywanie i koder sprzętowy zostają przy Bridge.

| Właściwość             | Typ          | Zakres                                   | Domyślnie                | Dostęp    | Wdrożenie                                                                                                |
| ---------------------- | ------------ | ---------------------------------------- | ------------------------ | --------- | -------------------------------------------------------------------------------------------------------- |
| `quality`              | enum         | `low`, `standard`, `high`, `veryHigh`    | `standard`               | Od razu   | Działa. Bitrate wideo skaluje się liczbą pikseli kadru. Audio zostaje 128 kb/s.                          |
| `recordingPath`        | ścieżka      | katalog zapisu na maszynie Bridge        | katalog domowy operatora | Po Bridge | Nie da się wybrać w Studiu. Bridge zapisuje w swoim folderze (`--recording-dir`), a przycisk go otwiera. |
| `container`            | enum         | `auto`, `webm`, `mp4`                    | `auto`                   | Od razu   | Działa. Lista jest obcięta do typów, które zgłasza `MediaRecorder`.                                      |
| `filenamePattern`      | tekst        | `{name}` `{date}` `{time}` i części daty | `{name}-{date}-{time}`   | Od razu   | Działa. Rozszerzenie dokłada kontener.                                                                   |
| `overwrite`            | bool         | tak / nie                                | nie                      | Od razu   | Nieczynne, pole widać jako wyłączone.                                                                    |
| `recordingBitrateKbps` | liczba, kb/s | używane, gdy jakość nie jest presetem    | 15000                    | Od razu   | Nieczynne. Lokalnie bitrate wynika z jakości.                                                            |
| `recordingEncoder`     | enum         | te same kodery co transmisja             | `auto`                   | Po Bridge | Nieczynne, pole widać jako wyłączone.                                                                    |

## 8. Tło sceny

Model `SceneBackground`. Rysuje je podgląd i Bridge.

| Właściwość | Typ                         | Zakres                   | Domyślnie | Dostęp  | Wdrożenie                                                             |
| ---------- | --------------------------- | ------------------------ | --------- | ------- | --------------------------------------------------------------------- |
| `kind`     | enum                        | `none`, `color`, `image` | `none`    | Od razu | Działa: Opcje → Tło sceny (`setSceneBackground`), dla aktywnej sceny. |
| `color`    | kolor                       | gdy `kind` = `color`     | —         | Od razu | Działa. Wraz z `kind`.                                                |
| `assetId`  | identyfikator assetu obrazu | gdy `kind` = `image`     | —         | Od razu | Działa. Lista obrazów z projektu.                                     |

### Przejście wejściowe

Menu kontekstowe sceny, podmenu „Przejście”. Pole `Scene.settings.defaultTransitionId`, model `Transition` w [data-models.md](./architecture/data-models.md).

| Właściwość            | Typ                   | Zakres                             | Domyślnie | Dostęp  | Wdrożenie                                                                                                                                                                                                                                                                               |
| --------------------- | --------------------- | ---------------------------------- | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defaultTransitionId` | `TransitionId`/`null` | cięcie, fade 300, 500 albo 1000 ms | `null`    | Od razu | Działa (`setSceneEntryTransition`, jeden krok historii). Bridge gra tylko `fade`, gdy ogłasza `scene_transitions` (`playsTransitions`). Bez tej funkcji tnie, a podmenu to mówi. Inny typ z pliku (`dissolve`, `slide`, `zoom`) podmenu pokazuje z uwagą, że Bridge gra go jako cięcie. |

## 9. Skróty

`mod` to Ctrl na Windows i Linux oraz Cmd na macOS. Jeden skrót należy do jednej akcji. Push-to-talk i push-to-mute wykluczają się na tym samym kanale. Shift+strzałki są zajęte przez kolejność warstw, więc przesuwanie o większy krok idzie na Alt+strzałki.

### Już w edytorze

Wiązania z `layers/studio/app/config/keyboard-shortcuts.ts` oraz gesty płótna.

| Akcja                              | Skrót                           | Dostęp  | Wdrożenie                                                                                                                                                                                                     |
| ---------------------------------- | ------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cofnij                             | `mod`+Z                         | Od razu | Działa                                                                                                                                                                                                        |
| Ponów                              | `mod`+Y                         | Od razu | Działa                                                                                                                                                                                                        |
| Zmień nazwę sceny lub warstwy      | F2                              | Od razu | Działa                                                                                                                                                                                                        |
| Zatwierdź nazwę                    | Enter                           | Od razu | Działa                                                                                                                                                                                                        |
| Anuluj nazwę                       | Escape                          | Od razu | Działa                                                                                                                                                                                                        |
| Dodaj do zaznaczenia               | `mod`+klik                      | Od razu | Działa                                                                                                                                                                                                        |
| Zaznacz zakres                     | Shift+klik                      | Od razu | Działa                                                                                                                                                                                                        |
| Warstwa wyżej                      | Shift+↑ oraz `mod`+]            | Od razu | Działa                                                                                                                                                                                                        |
| Warstwa niżej                      | Shift+↓ oraz `mod`+[            | Od razu | Działa                                                                                                                                                                                                        |
| Scena na program                   | `mod`+Enter na liście scen      | Od razu | Działa                                                                                                                                                                                                        |
| Scena na program                   | dwuklik nazwy albo przycisk PGM | Od razu | Działa                                                                                                                                                                                                        |
| Anuluj gest na płótnie             | Escape                          | Od razu | Działa. Gest jest w `SceneTransformOverlay`.                                                                                                                                                                  |
| Obrót                              | Alt+przeciągnięcie narożnika    | Od razu | Działa. Gest jest w `SceneTransformOverlay`.                                                                                                                                                                  |
| Kadr                               | Alt+przeciągnięcie boku         | Od razu | Działa dla obrazu, ekranu, strony, kamery, filmu i animacji. Kamera z lustrem przycina stronę, którą widać. Gest jest w `SceneTransformOverlay`.                                                              |
| Krok obrotu                        | Shift w trakcie obrotu          | Od razu | Działa. Gest jest w `SceneTransformOverlay`.                                                                                                                                                                  |
| Zachowaj proporcje przy skalowaniu | Shift w trakcie skalowania      | Od razu | Działa. Gest jest w `SceneTransformOverlay`.                                                                                                                                                                  |
| Wyłącz przyciąganie                | Ctrl w trakcie przeciągania     | Od razu | Działa. Gest jest w `SceneTransformOverlay`.                                                                                                                                                                  |
| Reset widoku planu studia          | Home w widoku Studio            | Od razu | Działa. Obie kamery planu wracają do widoku startowego, rzut zostaje. Nie działa w polu, w dialogu ani w kontrolce, która sama używa Home (zakładki, suwak). Ten sam skutek ma przycisk „Reset” w rogu planu. |
| Scena realizatora 1–9 na program   | 1…9 w widoku Studio             | Od razu | Działa. To samo co klik rakiety.                                                                                                                                                                              |
| Scena z orbity 1–9 na program      | Shift+1…9 w widoku Studio       | Od razu | Działa. To samo co klik satelity.                                                                                                                                                                             |

Skróty scen zmienia się w Opcje → Skróty (Backspace albo Delete w trakcie przechwytywania wyłącza skrót, Escape anuluje). Liczy się klawisz fizyczny, więc Shift i układ klawiatury nie zmieniają wyniku. Zapis jest na tym komputerze (`localStorage`), nie w projekcie. Kombinacja zajęta przez inną akcję nie jest zapisywana. Skróty nie działają w polu, w dialogu, w otwartej liście albo menu i w trakcie przeciągania. „Przywróć domyślne” zostawia bez skrótu inną akcję, która przejęła przywracaną kombinację. Pozostałe skróty są tylko do odczytu.

Skróty globalne (Opcje → Skróty, „Skróty globalne (Bridge)”) przełączają te same sceny z dowolnego programu, także przy zamkniętym Studiu. Obsługuje je Bridge z cechą `global_hotkeys` (kontrakt 1.19): na Windows i na Linuksie z portalem skrótów, gdzie klawisze przydziela i zmienia system. To Bridge trzyma listę; Studio niczego z nich u siebie nie zapisuje. Domyślnie są wyłączone. Domyślnie: Ctrl+Alt+1…9 dla scen realizatora i Ctrl+Alt+Shift+1…9 dla scen z orbity. Potrzebny jest Ctrl, Alt albo Win (F13–F24 mogą stać same), a dozwolone klawisze to cyfry, litery, F1–F24 i klawiatura numeryczna. Zarejestrowany skrót zabiera klawisze innym programom; na polskiej klawiaturze prawy Alt to Ctrl+Alt. Skrót, który trzyma inny program, jest oznaczony w wierszu. Kombinacji, która jest właśnie zarejestrowana, system nie przekazuje przeglądarce, więc żeby przenieść ją do innego wiersza, trzeba najpierw wyłączyć przełącznik.

### Skróty dokumentu i warstw

Te same akcje są w menu, na liście albo na pasku. Wiązania są w tym samym pliku. Skróty warstw nie działają w widoku Studio, bo warstw tam nie widać.

| Akcja                           | Skrót                               | Dostęp  | Wdrożenie                                               |
| ------------------------------- | ----------------------------------- | ------- | ------------------------------------------------------- |
| Zapisz projekt                  | `mod`+S                             | Od razu | Działa                                                  |
| Otwórz projekt                  | `mod`+O                             | Od razu | Działa                                                  |
| Usuń zaznaczoną warstwę         | Delete                              | Od razu | Działa. W widoku Studio usuwa zaznaczony element planu. |
| Duplikuj warstwę                | `mod`+D                             | Od razu | Działa                                                  |
| Nowa scena                      | `mod`+Shift+N                       | Od razu | Działa                                                  |
| Wycisz / włącz kanał audio      | `mod`+Shift+M                       | Od razu | Działa                                                  |
| Pokaż / ukryj warstwę           | `mod`+Shift+H                       | Od razu | Działa                                                  |
| Zablokuj / odblokuj warstwę     | `mod`+Shift+L                       | Od razu | Działa                                                  |
| Zaznacz wszystkie warstwy sceny | `mod`+A                             | Od razu | Działa                                                  |
| Przesuń o 1 px                  | strzałki, gdy fokus jest na płótnie | Od razu | Działa                                                  |
| Przesuń o 10 px                 | Alt+strzałki                        | Od razu | Działa                                                  |
| Na wierzch                      | `mod`+Shift+]                       | Od razu | Działa                                                  |
| Pod spód                        | `mod`+Shift+[                       | Od razu | Działa                                                  |
| Grupuj                          | `mod`+G                             | Od razu | Działa                                                  |
| Rozgrupuj                       | `mod`+Shift+G                       | Od razu | Działa                                                  |

### Transmisja i kanały

| Akcja                            | Skrót                               | Dostęp    | Wdrożenie                                                |
| -------------------------------- | ----------------------------------- | --------- | -------------------------------------------------------- |
| Start transmisji                 | `mod`+Shift+Enter                   | Po Bridge | Nie ma. Opcje pokazują ten skrót jako przyszły.          |
| Stop transmisji                  | `mod`+Shift+Backspace               | Po Bridge | Nie ma. Tak samo.                                        |
| Pauza / wznowienie               | `mod`+Shift+P                       | Po Bridge | Nie ma. Pauzy nie ma też na pasku (sekcja 4).            |
| Przełączenie na następną scenę   | `mod`+→                             | Od razu   | Działa w edytorze: zmienia edytowaną scenę, nie Program. |
| Przełączenie na poprzednią scenę | `mod`+←                             | Od razu   | Działa, tak samo jak następna.                           |
| Start / stop nagrania            | `mod`+Shift+R                       | Po Bridge | Nie ma. Opcje pokazują ten skrót jako przyszły.          |
| Push-to-talk zaznaczonego kanału | przytrzymanie przypisanego klawisza | Od razu   | Działa: przytrzymanie klawisza `` ` ``.                  |
| Push-to-mute zaznaczonego kanału | przytrzymanie przypisanego klawisza | Od razu   | Działa: przytrzymanie klawisza `\`.                      |

## 10. Połączenie

**Propozycja** z OBS Advanced. Żadne z tych pól jeszcze nie działa: Bridge nie wznawia RTMP sam, robi to operator przyciskiem. Tu trafiają pola, których domyślne wartości wystarczają, dopóki strumień nie zrywa albo obraz nie wychodzi za wcześnie.

### Ponowne łączenie

Błąd serwera zostaje osobnym stanem. Kolejne próby nie zamieniają się w potwierdzenie, że strumień żyje.

| Właściwość         | Typ       | Zakres                     | Domyślnie | Dostęp  | Wdrożenie                             |
| ------------------ | --------- | -------------------------- | --------- | ------- | ------------------------------------- |
| `reconnectEnabled` | bool      | tak / nie                  | tak       | Od razu | Nieczynne, pole widać jako wyłączone. |
| `retryDelaySec`    | liczba, s | 1–60                       | 2         | Od razu | Nieczynne, pole widać jako wyłączone. |
| `maxRetries`       | liczba    | 0–100, 0 znaczy bez limitu | 20        | Od razu | Nieczynne, pole widać jako wyłączone. |
| `dynamicBitrate`   | bool      | tak / nie                  | nie       | Od razu | Nieczynne, pole widać jako wyłączone. |

`dynamicBitrate` schodzi z `videoBitrateKbps` przy zatorze zamiast gubić klatki i wraca do ustawionej wartości, gdy łącze nadąża.

### Opóźnienie emisji

0 wyłącza opóźnienie. Wartość powyżej 0 trzyma obraz i dźwięk w pamięci Bridge, zanim wyjdą na RTMP. `preserveDelayOnReconnect` nie skraca opóźnienia po powrocie połączenia. Zmiana wymaga nowego startu.

| Właściwość                 | Typ       | Zakres    | Domyślnie | Dostęp  | Wdrożenie                             |
| -------------------------- | --------- | --------- | --------- | ------- | ------------------------------------- |
| `streamDelaySec`           | liczba, s | 0–1800    | 0         | Od razu | Nieczynne, pole widać jako wyłączone. |
| `preserveDelayOnReconnect` | bool      | tak / nie | tak       | Od razu | Nieczynne, pole widać jako wyłączone. |

### Interfejs sieciowy

Puste `bindAddress` zostawia wybór interfejsu systemowi. Lista adresów przychodzi z Bridge.

| Właściwość    | Typ   | Zakres                                | Domyślnie | Dostęp    | Wdrożenie                             |
| ------------- | ----- | ------------------------------------- | --------- | --------- | ------------------------------------- |
| `bindAddress` | tekst | adres lokalnego interfejsu albo puste | puste     | Po Bridge | Nieczynne, pole widać jako wyłączone. |

## 11. Realizator

Nie jest sekcją Opcji. Strojenie jest w widoku Studio, w prawej kolumnie: zakładka Realizator (analizy i wagi, przełączanie) i zakładka Pakiety. Ustawienia są w dokumencie (`project.settings.director`) i da się je zmieniać bez Bridge, z cofaniem. Tryb realizatora jest na pulpicie widoku Studio i wymaga Bridge z flagą `director` (kontrakt 1.15, Windows). Tryb i stan realizatora żyją w sesji Bridge, nie w dokumencie. W widoku Edytor zostaje plakietka realizatora i „Wróć do automatu” w górnym pasku.

| Pole                  | Typ        | Zakres                     | Domyślnie   | Dostęp    | Wdrożenie                                                                                                                                                                                                |
| --------------------- | ---------- | -------------------------- | ----------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tryb                  | wybór      | Automat / Ręczne przejęcie | ręcznie     | Po Bridge | Działa. Pulpit widoku Studio. Wysyła `director.setMode`, wynik wraca jako `director.state`.                                                                                                              |
| Wróć do automatu      | przycisk   | —                          | —           | Po Bridge | Działa (kontrakt 1.17). Pulpit widoku Studio i pasek górny, gdy scena spoza realizatora wstrzymała automat (`paused`). Wysyła `director.setMode auto`.                                                   |
| Mówca                 | waga       | 1–5, włączona / wyłączona  | 5, włączona | Od razu   | Działa. Bridge ocenia scenę po mówiącym.                                                                                                                                                                 |
| Typ ujęcia            | waga       | 1–5, włączona / wyłączona  | 3, włączona | Od razu   | Działa.                                                                                                                                                                                                  |
| Priorytet kamer       | waga       | 1–5, włączona / wyłączona  | 1, włączona | Od razu   | Działa.                                                                                                                                                                                                  |
| Zasłonięcie obiektywu | waga       | 1–5, włączona / wyłączona  | 5, włączona | Od razu   | Działa. Obniża ocenę sceny z zasłoniętą kamerą (waga 5 zeruje). Tylko w trybie Automat.                                                                                                                  |
| Twarz                 | —          | —                          | —           | —         | Waga i włącznik jak reguła, gdy analiza działa. Bez pakietu notka („Wymaga pakietu”, „Pobieranie n%”, „Analiza jeszcze nie działa”) i przycisk „Pobierz” albo „Pakiety”, który otwiera zakładkę Pakiety. |
| Minimalny czas ujęcia | liczba, s  | 0,5–60                     | 3,0         | Od razu   | Działa.                                                                                                                                                                                                  |
| Próg poprawy oceny    | liczba     | 0–1                        | 0,15        | Od razu   | Działa.                                                                                                                                                                                                  |
| Podtrzymanie mówcy    | liczba, s  | 0–10                       | 1,0         | Od razu   | Działa.                                                                                                                                                                                                  |
| Próg mowy             | liczba, dB | −60–0                      | −40         | Od razu   | Działa. Schemat dokumentu dopuszcza −90, Bridge przycina do −60.                                                                                                                                         |

Wartość spoza zakresu jest przycinana. Przecinek i kropka są równoważne. Pakiet analizy twarzy ma zakładkę Pakiety z przyciskiem „Pobierz” (opis niżej).

Zakładka Pakiety, karta „Wykrywanie twarzy”, tylko z flagą `director_modules` (kontrakt 1.16): nazwa i rozmiar, stan („Nie pobrano”, „Pobieranie {percent}%”, „Zainstalowany”, „Pobrany. Analiza twarzy wczytuje się albo ten Bridge jej nie uruchamia.”), przycisk „Pobierz” albo „Spróbuj ponownie” (tylko przy braku pakietu albo błędzie) i pasek postępu z `role="progressbar"` (`aria-valuemin/max/now`, `aria-label`, 20 segmentów), bez animacji. Błąd pobierania i odmowa polecenia są w `role="alert"`. Bez połączenia, bez flagi albo przed pierwszym stanem jest sam tekst, bez przycisku. Wiersz „Twarz w kadrze” w tabeli analiz jest nieaktywny („Wymaga pakietu” albo „Analiza jeszcze nie działa”), dopóki pakiet nie jest `ready` albo Bridge nie podaje `face_visible` w `signals`; potem ma wagę i włącznik jak reguła (domyślnie włączona, waga 3).

Karta „Silnik stron internetowych” działa tak samo. Jest tylko wtedy, gdy Bridge podaje pakiet `browser` (Linux x64, kontrakt 1.23). Po pobraniu pokazuje „Rozpakowywanie…”. Ten sam pakiet pobiera przycisk w inspektorze warstwy „Przeglądarka”.

Gdy Bridge podaje wersje silnika (kontrakt 1.24), karta pokazuje używaną wersję i listę „Wersja”: „Automatycznie (zalecane)” i wersje od Bridge, z oznaczeniem najnowszej i rozmiarem tych, których nie ma na komputerze. Lista działa też przed pobraniem silnika i wtedy decyduje, co pobierze „Pobierz”. Pokazuje zawsze to, co podaje Bridge. Wersja wybrana ręcznie wyłącza automatyczne aktualizacje (jest o tym tekst), a starsza od najnowszej ma ostrzeżenie o braku poprawek bezpieczeństwa. Pod listą, w `role="status"`, są też: pobieranie następnej wersji, czekanie na koniec transmisji albo nagrania, błąd pobierania, wycofanie wersji i wersja, która się nie uruchomiła. Procent czyta tylko pasek postępu. Starszy Bridge nie podaje wersji i karta wygląda jak wcześniej.
