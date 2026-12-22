# Ustawienia poza edytorem

Katalog pól, których nie da się zmienić w edytorze warstw. Porównanie: OBS Studio (Stream, Output, Audio, Video, Hotkeys, Advanced) i vMix (Streaming Quality, szyny audio, opóźnienie wyjścia). Z OBS i vMix dochodzą propozycje oznaczone **Propozycja**. Reszta jest w issue Linear FR-02–FR-20.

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

**Wdrożenie** mówi, czy skutek da się uzyskać na kodzie studia z tego repozytorium. To osobna oś od **Dostępu**: pole może być „od razu” w dokumencie i jednocześnie czekać na przebudowę potoku.

- `Działa` — mechanizm już chodzi. Zostaje wystawić go w oknie albo pod skrót.
- `Od razu` — skutek da się dopiąć do podglądu, dokumentu albo istniejącej komendy, bez potoku Bridge.
- `Przebudowa` — skutek wymaga nowego potoku. Sam zapis w pliku go nie uruchamia.

Podgląd czyta wymiary kanwy i rysuje `SceneBackground`. Ekran ma żywy strumień `getDisplayMedia`, mikrofon przeglądarki jest w inspektorze. `updateProject` zapisuje ustawienia wideo i audio. Pasek trzyma `bridgeOnline` na `false`. Nie ma klienta RTMP, kodera, nagrywania programu ani odczytu procesu. `AudioContext` startuje bez częstotliwości z projektu. `syncOffsetMs` jest w mikserze i graf go nie stosuje. Kamera w Pixi jest placeholderem, żywy obraz ma tylko ekran.

## 1. Transmisja

Pola z [STU-8](https://linear.app/moonbase-systems/issue/STU-8/fr-02-ustawienia-transmisji-w-dokumencie), uzupełnione o koder z OBS i vMix. Zapis nie otwiera połączenia. Start jest w sterowaniu.

### Cel

| Właściwość  | Typ   | Zakres                                    | Domyślnie | Dostęp  | Wdrożenie                                                             |
| ----------- | ----- | ----------------------------------------- | --------- | ------- | --------------------------------------------------------------------- |
| `target`    | enum  | `custom`, `twitch`, `youtube`, `kick`     | `custom`  | Od razu | Przebudowa. Nie ma modelu celu ani listy ingestów.                    |
| `serverUrl` | tekst | adres RTMP, na przykład `rtmp://host/app` | pusty     | Od razu | Przebudowa. Brak klienta RTMP, który by ten adres otworzył.           |
| `streamKey` | tekst | klucz z panelu platformy                  | pusty     | Od razu | Przebudowa. Brak klienta RTMP. Klucz zostaje poza podglądem i logiem. |

`custom` to własny serwer RTMP. Dla platformy z listy `serverUrl` można wypełnić z wybranego ingestu, a operator i tak może go nadpisać. Klucz nie wchodzi do podglądu ani do logu sesji.

### Jakość

| Właściwość             | Typ          | Zakres                     | Domyślnie | Dostęp  | Wdrożenie                                                                              |
| ---------------------- | ------------ | -------------------------- | --------- | ------- | -------------------------------------------------------------------------------------- |
| `videoBitrateKbps`     | liczba, kb/s | 1…20000                    | 6000      | Od razu | Przebudowa. Nic w studiu nie koduje obrazu.                                            |
| `frameRate`            | liczba, kl/s | zgodne z kanwą albo niższe | 30        | Od razu | Przebudowa. To klatki strumienia. Sufit przechwycenia ekranu jest osobno, przy kanwie. |
| `enforceServiceLimits` | bool         | tak / nie                  | tak       | Od razu | Przebudowa. Nie ma sufitów platform ani kodera, który by je zastosował.                |
| `rateControl`          | enum         | `cbr`                      | `cbr`     | Od razu | Przebudowa. Wartość jest jedna i nie ma kodera, który trzymałby CBR.                   |
| `keyframeIntervalSec`  | liczba, s    | 1–4                        | 2         | Od razu | Przebudowa. Interwał należy do kodera.                                                 |

`cbr` trzyma stały bitrate, którego wymagają Twitch, YouTube i Kick. Interwał klatek kluczowych 2 s jest wspólnym wymaganiem tych platform. `enforceServiceLimits` obcina bitrate do sufitu wybranego `target`.

### Koder

| Właściwość      | Typ  | Zakres                                                  | Domyślnie                        | Dostęp    | Wdrożenie                                          |
| --------------- | ---- | ------------------------------------------------------- | -------------------------------- | --------- | -------------------------------------------------- |
| `encoder`       | enum | `auto`, `x264`, `nvenc`, `amf`, `qsv`, `videotoolbox`   | `auto`                           | Po Bridge | Przebudowa. Lista koderów jest na maszynie Bridge. |
| `encoderPreset` | enum | `ultrafast`…`slow` dla x264; preset jakości dla sprzętu | `veryfast` / odpowiednik jakości | Po Bridge | Przebudowa. Preset idzie razem z koderem Bridge.   |

`auto` bierze pierwszy koder sprzętowy, a w razie braku schodzi na x264. Lista koderów zależy od maszyny, na której stoi Bridge, dlatego wybór czeka na sesję.

### Automatyczna konfiguracja

Kreator w oknie Opcji, na górze zakładki Transmisja, widoczny także bez Bridge. Raz oferuje go karta w obszarze roboczym (znacznik `moonbase.studio.autoSetup` w `localStorage`, nie w projekcie). Zadaje trzy pytania: gdzie nadajesz, co jest ważniejsze (ruch albo szczegóły) i jaka jest prędkość wysyłania. Odpowiedź o usłudze dobiera tylko limity. Kreator nie zmienia adresu ani klucza.

Reguły są w `application/stream-recommendation.ts`: limity bitrate usług, drabina rozmiarów i klatek, zapas 30% łącza oraz marginesy 1,5× dla kodera sprzętowego i 2× dla programowego. Bez pomiaru wynik jest oszacowaniem i tak jest opisany.

Z Bridge, który zgłasza `benchmark` (kontrakt 1.10), po pytaniach jest krok pomiaru (`auto-setup-measure.ts`, `AutoSetupMeasure.vue`). Ma jeden przycisk z uczciwym czasem (około 15 s na koder: 2 s renderer + 9 s na koder + 1 s, zaokrąglone w górę do 5 s, Bridge przerywa po 60 s), postęp słowami („Test 3 z 6: kodowanie, NVIDIA NVENC, 1920×1080”), Zatrzymaj i Pomiń (wtedy jest oszacowanie). Po sukcesie kreator sam przechodzi do wyniku, który mówi, kiedy i na której karcie zmierzono, a ostrzeżenie o oszacowaniu znika. Licznik kroków to „z 3” z pomiarem i „z 2” bez. Bez funkcji (starszy Bridge) albo bez Bridge kreator jest taki jak przedtem.

Wynik, który Bridge już ma w pamięci (powtarza go każdemu nowemu połączeniu), jest użyty od razu, gdy jest świeży: **nie starszy niż doba i z tej samej karty, której używa teraz renderer** (`checkMeasurement`). Wtedy wynik daje „Zmierz ponownie”. Starszy albo z innej karty wychodzi na krok pomiaru. Bridge trzyma wynik tylko w pamięci, więc po jego restarcie zawsze trzeba zmierzyć od nowa. Stan, który był już najnowszy przy otwarciu kroku, jest „starą wiadomością” i nigdy nie jest uznany za wynik tego uruchomienia (`measurePhase`).

Zamknięcie okna kończy uruchomienie, które zaczęła ta karta, i tylko takie. Start transmisji albo nagrania z innej karty kończy pomiar (`cancelled`, `stream_started`, `recording_started`), a utrata Bridge ma własny tekst. Każdy z tych końców oferuje ponowny pomiar albo oszacowanie.

Zastosowanie to jedna komenda (`applyAutoSetup`) i jeden krok historii: profil wyjścia, tempo przechwytywania, wideo i dźwięk strumienia oraz przeskalowanie wszystkich scen. Jest wyłączone w czasie transmisji, zatrzymywania i nagrywania, lokalnego albo Bridge.

## 2. Obraz

### Kanwa

Źródło: model `ProjectVideoSettings`. Podgląd czyta te liczby, edytor ich nie wystawia. Kanwa jest ramką kompozycji. Warstwy układają się w tych wymiarach.

| Właściwość  | Typ          | Zakres | Domyślnie | Dostęp  | Wdrożenie                                                                                                                                                                                   |
| ----------- | ------------ | ------ | --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `width`     | liczba, px   | > 0    | 1920      | Od razu | Od razu. `updateProject` zapisuje szerokość, ramka podglądu liczy z niej proporcje. Render Pixi trzeba odpalić także przy zmianie `settings.video`, bo dziś idzie tylko przy zmianie sceny. |
| `height`    | liczba, px   | > 0    | 1080      | Od razu | Od razu. Tak samo jak `width`.                                                                                                                                                              |
| `frameRate` | liczba, kl/s | > 0    | 30        | Od razu | Od razu jako sufit klatek `getDisplayMedia`. Kompozycja rysuje się w takt przeglądarki.                                                                                                     |

### Rozdzielczość wyjścia

**Propozycja** z OBS (Output / Scaled Resolution) i vMix (Encode Size). Osobna od kanwy, żeby 1080p w edytorze mogło zejść do 720p na strumieniu. Skutek na obrazie programu jest po Bridge. Wartość zapisuje się wcześniej.

| Właściwość     | Typ        | Zakres               | Domyślnie      | Dostęp  | Wdrożenie                                                               |
| -------------- | ---------- | -------------------- | -------------- | ------- | ----------------------------------------------------------------------- |
| `outputWidth`  | liczba, px | > 0, proporcje kanwy | równe `width`  | Od razu | Przebudowa. Podgląd zna tylko kanwę. Skala wyjścia jest krokiem kodera. |
| `outputHeight` | liczba, px | > 0, proporcje kanwy | równe `height` | Od razu | Przebudowa. Tak samo jak `outputWidth`.                                 |

### Kolor

`colorSpace` jest w modelu projektu. Format i zakres to **propozycja** z OBS Advanced. Dotyczą kodera RTMP, nie podglądu w przeglądarce. `partial` to zakres ograniczony, którego oczekują Twitch, YouTube i Kick. `full` rozjaśnia czerń i biel, gdy odbiorca też czyta pełny zakres.

| Właściwość    | Typ   | Zakres                 | Domyślnie | Dostęp  | Wdrożenie                                                                                  |
| ------------- | ----- | ---------------------- | --------- | ------- | ------------------------------------------------------------------------------------------ |
| `colorSpace`  | tekst | dowolny identyfikator  | puste     | Od razu | Pole jest w pliku i podgląd go nie czyta. Skutek na obrazie programu to przebudowa kodera. |
| `colorFormat` | enum  | `NV12`, `I420`, `I444` | `NV12`    | Od razu | Przebudowa. Format należy do ramki kodera.                                                 |
| `colorRange`  | enum  | `partial`, `full`      | `partial` | Od razu | Przebudowa. Zakres należy do ramki kodera.                                                 |

## 3. Urządzenia

Lista pochodzi z Bridge. Definicja źródła (nazwa, typ, włączenie) zostaje w dokumencie. Wybór fizycznego urządzenia czeka na sesję.

### Mikrofon programu

[STU-29](https://linear.app/moonbase-systems/issue/STU-29/fr-16-miks-programu). Inspektor już wybiera mikrofon przeglądarki do podglądu. To pole jest wejściem miksu programu w Bridge. Utrata mikrofonu nie zatrzymuje obrazu.

| Właściwość           | Typ   | Zakres                       | Domyślnie | Dostęp    | Wdrożenie                                                                                                        |
| -------------------- | ----- | ---------------------------- | --------- | --------- | ---------------------------------------------------------------------------------------------------------------- |
| `programMicDeviceId` | tekst | wejście audio z listy Bridge | puste     | Po Bridge | Przebudowa. Mikrofon podglądu już działa przez `getUserMedia` w inspektorze. To pole jest wejściem miksu Bridge. |

### Kamera

[STU-26](https://linear.app/moonbase-systems/issue/STU-26/fr-04-zrodla-na-programie), [STU-65](https://linear.app/moonbase-systems/issue/STU-65/linux-kamera-v4l2). Źródło kamery na scenie 2D. Lista urządzeń przychodzi z Bridge. Na Linuxie `deviceId` to ścieżka `/dev/v4l/by-id/...`. Brak urządzenia jest błędem źródła, program jedzie dalej.

| Właściwość           | Typ   | Zakres                                        | Domyślnie | Dostęp    | Wdrożenie                                                                              |
| -------------------- | ----- | --------------------------------------------- | --------- | --------- | -------------------------------------------------------------------------------------- |
| `deviceId`           | tekst | pozycja z listy kamer Bridge                  | puste     | Po Bridge | Przebudowa. Model ma `deviceId`, Pixi rysuje placeholder. Żywego obrazu kamery nie ma. |
| `audioInputDeviceId` | tekst | wejście audio tej kamery albo osobny mikrofon | puste     | Po Bridge | Przebudowa. To dźwięk kamery z Bridge. Mikrofon przeglądarki jest osobną ścieżką.      |

### Ekran

[STU-26](https://linear.app/moonbase-systems/issue/STU-26/fr-04-zrodla-na-programie), [STU-66](https://linear.app/moonbase-systems/issue/STU-66/linux-ekran-przez-portal-screencast-i-pipewire). `captureTarget` jest wskazówką w dokumencie. Konkretny ekran wybiera się z listy. `restoreToken` pomija dialog zgody przy kolejnej sesji na Linuxie.

| Właściwość      | Typ   | Zakres                         | Domyślnie | Dostęp    | Wdrożenie                                                                                            |
| --------------- | ----- | ------------------------------ | --------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `captureTarget` | enum  | `display`, `window`            | `display` | Od razu   | Od razu jako zapis w `ScreenSourceSettings`. `getDisplayMedia` i tak otwiera własny wybór operatora. |
| `displayId`     | tekst | ekran albo okno z listy Bridge | puste     | Po Bridge | Przebudowa. Żywy ekran w studiu to strumień trzymany przy inspektorze, nie `displayId`.              |
| `restoreToken`  | tekst | token portalu, tylko Linux     | pusty     | Po Bridge | Przebudowa. Token portalu należy do Bridge na Linuxie.                                               |

## 4. Sterowanie

Akcje, nie pola dokumentu. [STU-19](https://linear.app/moonbase-systems/issue/STU-19/fr-03-sterowanie-transmisja). Wszystkie `Po Bridge`. Przycisk pokazuje stan zgłoszony przez Bridge (`connected` albo `error`), nie samo kliknięcie.

| Akcja              | Skutek                                                           | Wdrożenie                                                                                                 |
| ------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Start              | Publikuje Program Output i miks na `serverUrl` oraz `streamKey`. | Przebudowa. Przycisk Stream jest na pasku, `bridgeOnline` stoi na `false`, wywołania publikacji nie ma.   |
| Pauza              | Rozłącza publikację, zostawia proces i projekt.                  | Przebudowa. Nie ma sesji publikacji, którą da się rozłączyć.                                              |
| Wznowienie         | Łączy się tym samym adresem i kluczem.                           | Przebudowa. Wraz ze startem.                                                                              |
| Stop               | Zostawia proces i dokument. Adres i klucz zostają.               | Przebudowa. Wraz ze startem.                                                                              |
| Przełączenie sceny | Zmienia kompozycję programu bez zrywania RTMP.                   | Zmiana sceny w edytorze działa (`setActiveScene`). Przełączenie programu bez zrywania RTMP to przebudowa. |

## 5. Odczyt

[STU-18](https://linear.app/moonbase-systems/issue/STU-18/fr-17-panel-monitorowania), [STU-31](https://linear.app/moonbase-systems/issue/STU-31/fr-17-liczby-z-wykonania). Studio ich nie wpisuje. Brak pomiaru zostaje pustym polem. Dostęp: `Po Bridge`.

| Odczyt            | Jednostka                    | Źródło        | Wdrożenie                                                          |
| ----------------- | ---------------------------- | ------------- | ------------------------------------------------------------------ |
| Jakość połączenia | skala zgłoszona przez Bridge | stan RTMP     | Przebudowa. Nie ma sesji RTMP, z której da się wziąć skalę.        |
| Bitrate           | kb/s                         | postęp FFmpeg | Przebudowa. Nie ma postępu FFmpeg.                                 |
| FPS renderu       | kl/s                         | proces Bridge | Przebudowa. Podgląd w przeglądarce ma własny takt, to inna liczba. |
| Opóźnienie        | ms                           | postęp FFmpeg | Przebudowa. Nie ma postępu FFmpeg.                                 |
| CPU               | procent                      | proces        | Przebudowa. Studio nie czyta procesu Bridge.                       |
| Pamięć            | MB                           | proces        | Przebudowa. Studio nie czyta procesu Bridge.                       |

## 6. Dźwięk

### Bitrate strumienia

**Propozycja** z OBS (Audio Bitrate) i vMix (Audio Bit Rate). Linear mówi o jednym bitrate transmisji. To pole jest osobno od wideo. 160 kb/s to sufit Twitcha dla AAC. vMix przyjmuje od 64 kb/s.

| Właściwość         | Typ          | Zakres | Domyślnie | Dostęp  | Wdrożenie                                                          |
| ------------------ | ------------ | ------ | --------- | ------- | ------------------------------------------------------------------ |
| `audioBitrateKbps` | liczba, kb/s | 64–320 | 160       | Od razu | Przebudowa. Bitrate AAC należy do kodera, graf podglądu go nie ma. |
| `audioCodec`       | enum         | `aac`  | `aac`     | Od razu | Przebudowa. Kodek należy do kodera.                                |

### Format sygnału

Źródło: model `ProjectAudioSettings`. Brak kontrolki w edytorze.

| Właściwość   | Typ        | Zakres           | Domyślnie | Dostęp  | Wdrożenie                                                                                                                                                                                                           |
| ------------ | ---------- | ---------------- | --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sampleRate` | liczba, Hz | 44100 albo 48000 | 48000     | Od razu | Liczba jest w `ProjectAudioSettings` i da się ją zapisać przez `updateProject`. `AudioContext` startuje bez niej, więc przeglądarka zostawia własną częstotliwość. Pewny skutek na strumieniu to przebudowa kodera. |
| `channels`   | liczba     | 1 albo 2         | 2         | Od razu | Liczba jest w modelu. Graf nie ustawia `channelCount`. Mono na wyjściu to przebudowa grafu.                                                                                                                         |

### Wyjście odsłuchu

**Propozycja** z OBS (Audio Monitoring Device). Monitoring kanału jest już w inspektorze. Tu wybiera się urządzenie, na które ten odsłuch idzie.

| Właściwość        | Typ                      | Zakres                     | Domyślnie         | Dostęp    | Wdrożenie                                                     |
| ----------------- | ------------------------ | -------------------------- | ----------------- | --------- | ------------------------------------------------------------- |
| `monitorDeviceId` | identyfikator urządzenia | lista wyjść audio z Bridge | wyjście systemowe | Po Bridge | Przebudowa. Odsłuch idzie na domyślne wyjście `AudioContext`. |

### Opóźnienie względem obrazu

**Propozycja** z vMix (External Output → Audio Delay). Przesunięcie kanału jest już w inspektorze. To pole przesuwa cały miks względem obrazu programu. Dodatnia wartość opóźnia dźwięk, gdy głos wyprzedza usta.

| Właściwość            | Typ        | Zakres     | Domyślnie | Dostęp  | Wdrożenie                                                                                                                                                                 |
| --------------------- | ---------- | ---------- | --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `programAudioDelayMs` | liczba, ms | −1000…1000 | 0         | Od razu | Przebudowa grafu. `syncOffsetMs` kanału silnik przeglądarki pomija, a Bridge stosuje na programie (0…1000 ms). Opóźnienie całego miksu to osobny stopień, którego nie ma. |

## 7. Nagranie

Lokalne nagranie idzie przez `MediaRecorder` w tej przeglądarce, bez Bridge. Z Bridge, który ma flagę `recording` (kontrakt 1.9), przycisk Record nagrywa Program do pliku MKV w folderze Bridge: folder wybiera Bridge (`--recording-dir`), żadna komenda nie niesie ścieżki, a poniższe ustawienia Pliku dotyczą tylko nagrania lokalnego. Od kontraktu 1.13 zakładka Nagranie pokazuje u góry odczyt nagrania Bridge (stan, folder, plik, rozmiar, wolne miejsce, klatki na sekundę, prędkość, pominięte klatki, dodaną ciszę i odrzucony dźwięk, tylko w czasie nagrywania) oraz przycisk Otwórz folder (flaga `recording_open_folder`, tylko Windows). Przycisk nie niesie ścieżki, a odmowa (folder powstaje przy pierwszym nagraniu) ma własny komunikat pod przyciskiem. Wiersz `recordingPath` jest wtedy ukryty. Kategoria Plik w zakładce Nagranie ustawia jakość, kontener i nazwę. Katalog, `mkv`, `mov`, nadpisywanie i koder sprzętowy zostają przy Bridge.

| Właściwość             | Typ          | Zakres                                   | Domyślnie                | Dostęp    | Wdrożenie                                                                       |
| ---------------------- | ------------ | ---------------------------------------- | ------------------------ | --------- | ------------------------------------------------------------------------------- |
| `quality`              | enum         | `low`, `standard`, `high`, `veryHigh`    | `standard`               | Od razu   | Działa. Bitrate wideo skaluje się liczbą pikseli kadru. Audio zostaje 128 kb/s. |
| `recordingPath`        | ścieżka      | katalog zapisu na maszynie Bridge        | katalog domowy operatora | Po Bridge | Wyłączone. Wybór katalogu czeka na Bridge.                                      |
| `container`            | enum         | `auto`, `webm`, `mp4`                    | `auto`                   | Od razu   | Działa. Lista jest obcięta do typów, które zgłasza `MediaRecorder`.             |
| `filenamePattern`      | tekst        | `{name}` `{date}` `{time}` i części daty | `{name}-{date}-{time}`   | Od razu   | Działa. Rozszerzenie dokłada kontener.                                          |
| `overwrite`            | bool         | tak / nie                                | nie                      | Od razu   | Przebudowa. Wraz z koderem Bridge.                                              |
| `recordingBitrateKbps` | liczba, kb/s | używane, gdy jakość nie jest presetem    | 15000                    | Od razu   | Przebudowa. Lokalnie bitrate wynika z presetu jakości.                          |
| `recordingEncoder`     | enum         | te same kodery co transmisja             | `auto`                   | Po Bridge | Przebudowa. Ta sama lista koderów co transmisja, na maszynie Bridge.            |

## 8. Tło sceny

Model `SceneBackground`. Renderer je rysuje, panelu nie ma.

| Właściwość | Typ                         | Zakres                   | Domyślnie | Dostęp  | Wdrożenie                                                                                       |
| ---------- | --------------------------- | ------------------------ | --------- | ------- | ----------------------------------------------------------------------------------------------- |
| `kind`     | enum                        | `none`, `color`, `image` | `none`    | Od razu | Od razu. Pixi rysuje `SceneBackground` przy renderze sceny. Brakuje komendy, która zapisze tło. |
| `color`    | kolor                       | gdy `kind` = `color`     | —         | Od razu | Od razu. Wraz z `kind`.                                                                         |
| `assetId`  | identyfikator assetu obrazu | gdy `kind` = `image`     | —         | Od razu | Od razu. Renderer bierze adres assetu tą samą ścieżką co obraz warstwy.                         |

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

Skróty globalne (Opcje → Skróty, „Skróty globalne (Bridge)”) przełączają te same sceny z dowolnego programu, także przy zamkniętym Studiu. Obsługuje je Bridge na Windows z cechą `global_hotkeys` (kontrakt 1.19) i to on je trzyma; Studio niczego z nich u siebie nie zapisuje. Domyślnie są wyłączone. Domyślnie: Ctrl+Alt+1…9 dla scen realizatora i Ctrl+Alt+Shift+1…9 dla scen z orbity. Potrzebny jest Ctrl, Alt albo Win (F13–F24 mogą stać same), a dozwolone klawisze to cyfry, litery, F1–F24 i klawiatura numeryczna. Zarejestrowany skrót zabiera klawisze innym programom; na polskiej klawiaturze prawy Alt to Ctrl+Alt. Skrót, który trzyma inny program, jest oznaczony w wierszu. Kombinacji, która jest właśnie zarejestrowana, system nie przekazuje przeglądarce, więc żeby przenieść ją do innego wiersza, trzeba najpierw wyłączyć przełącznik.

### Brakuje w edytorze

Akcja jest w menu, na liście albo na pasku. Klawisza nie ma. Proponowany skrót da się później podmienić w tym samym pliku wiązań.

| Akcja                           | Proponowany skrót                   | Dostęp  | Wdrożenie                                                   |
| ------------------------------- | ----------------------------------- | ------- | ----------------------------------------------------------- |
| Zapisz projekt                  | `mod`+S                             | Od razu | Od razu. `saveProject` już jest.                            |
| Otwórz projekt                  | `mod`+O                             | Od razu | Od razu. `requestOpen` już jest.                            |
| Usuń zaznaczoną warstwę         | Delete                              | Od razu | Od razu. `removeLayer` już jest.                            |
| Duplikuj warstwę                | `mod`+D                             | Od razu | Od razu. `duplicateLayer` już jest.                         |
| Nowa scena                      | `mod`+Shift+N                       | Od razu | Od razu. `createScene` już jest.                            |
| Wycisz / włącz kanał audio      | `mod`+Shift+M                       | Od razu | Od razu. `updateAudioChannel` przyjmuje `muted`.            |
| Pokaż / ukryj warstwę           | `mod`+Shift+H                       | Od razu | Od razu. `setLayerVisibility` już jest.                     |
| Zablokuj / odblokuj warstwę     | `mod`+Shift+L                       | Od razu | Od razu. `setLayerLocked` już jest.                         |
| Zaznacz wszystkie warstwy sceny | `mod`+A                             | Od razu | Od razu. `setSelectedLayers` już jest.                      |
| Przesuń o 1 px                  | strzałki, gdy fokus jest na płótnie | Od razu | Od razu. `updateLayer` zmienia transform. Brakuje klawisza. |
| Przesuń o 10 px                 | Alt+strzałki                        | Od razu | Od razu. Wraz z przesunięciem o 1 px.                       |
| Na wierzch                      | `mod`+Shift+]                       | Od razu | Od razu. `moveLayerRelative` ma kierunek `top`.             |
| Pod spód                        | `mod`+Shift+[                       | Od razu | Od razu. `moveLayerRelative` ma kierunek `bottom`.          |
| Grupuj                          | `mod`+G                             | Od razu | Od razu. `createGroupFromElements` już jest.                |
| Rozgrupuj                       | `mod`+Shift+G                       | Od razu | Od razu. `dissolveGroup` już jest.                          |

### Transmisja

Tych akcji nie ma w edytorze. Działają po sesji Bridge.

| Akcja                            | Proponowany skrót                   | Dostęp    | Wdrożenie                                                                                                   |
| -------------------------------- | ----------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------- |
| Start transmisji                 | `mod`+Shift+Enter                   | Po Bridge | Przebudowa. Nie ma akcji publikacji, do której da się podpiąć klawisz.                                      |
| Stop transmisji                  | `mod`+Shift+Backspace               | Po Bridge | Przebudowa. Wraz ze startem.                                                                                |
| Pauza / wznowienie               | `mod`+Shift+P                       | Po Bridge | Przebudowa. Wraz ze startem.                                                                                |
| Przełączenie na następną scenę   | `mod`+→                             | Po Bridge | Skrót edytora jest od razu (`setActiveScene` i lista scen). Scena programu bez zrywania RTMP to przebudowa. |
| Przełączenie na poprzednią scenę | `mod`+←                             | Po Bridge | Tak samo jak następna scena.                                                                                |
| Start / stop nagrania            | `mod`+Shift+R                       | Po Bridge | Przebudowa. Nie ma nagrywania, do którego da się podpiąć klawisz.                                           |
| Push-to-talk zaznaczonego kanału | przytrzymanie przypisanego klawisza | Po Bridge | Od razu na kanale podglądu, bo `muted` już jest. Tor programu Bridge to przebudowa.                         |
| Push-to-mute zaznaczonego kanału | przytrzymanie przypisanego klawisza | Po Bridge | Od razu na kanale podglądu, tak samo jak push-to-talk.                                                      |

## 10. Połączenie

**Propozycja** z OBS Advanced. Działa w trakcie sesji RTMP. Tu trafiają pola, których domyślne wartości wystarczają, dopóki strumień nie zrywa albo obraz nie wychodzi za wcześnie.

### Ponowne łączenie

Błąd serwera zostaje osobnym stanem. Kolejne próby nie zamieniają się w potwierdzenie, że strumień żyje.

| Właściwość         | Typ       | Zakres                     | Domyślnie | Dostęp  | Wdrożenie                                                        |
| ------------------ | --------- | -------------------------- | --------- | ------- | ---------------------------------------------------------------- |
| `reconnectEnabled` | bool      | tak / nie                  | tak       | Od razu | Przebudowa. Nie ma sesji RTMP, która by wznawiała połączenie.    |
| `retryDelaySec`    | liczba, s | 1–60                       | 2         | Od razu | Przebudowa. Wraz ze wznawianiem.                                 |
| `maxRetries`       | liczba    | 0–100, 0 znaczy bez limitu | 20        | Od razu | Przebudowa. Wraz ze wznawianiem.                                 |
| `dynamicBitrate`   | bool      | tak / nie                  | nie       | Od razu | Przebudowa. Schodzenie z bitrate wymaga kodera i pomiaru zatoru. |

`dynamicBitrate` schodzi z `videoBitrateKbps` przy zatorze zamiast gubić klatki i wraca do ustawionej wartości, gdy łącze nadąża.

### Opóźnienie emisji

0 wyłącza opóźnienie. Wartość powyżej 0 trzyma obraz i dźwięk w pamięci Bridge, zanim wyjdą na RTMP. `preserveDelayOnReconnect` nie skraca opóźnienia po powrocie połączenia. Zmiana wymaga nowego startu.

| Właściwość                 | Typ       | Zakres    | Domyślnie | Dostęp  | Wdrożenie                                                         |
| -------------------------- | --------- | --------- | --------- | ------- | ----------------------------------------------------------------- |
| `streamDelaySec`           | liczba, s | 0–1800    | 0         | Od razu | Przebudowa. Bufor emisji jest w pamięci Bridge, studio go nie ma. |
| `preserveDelayOnReconnect` | bool      | tak / nie | tak       | Od razu | Przebudowa. Wraz z buforem emisji.                                |

### Interfejs sieciowy

Puste `bindAddress` zostawia wybór interfejsu systemowi. Lista adresów przychodzi z Bridge.

| Właściwość    | Typ   | Zakres                                | Domyślnie | Dostęp    | Wdrożenie                                                              |
| ------------- | ----- | ------------------------------------- | --------- | --------- | ---------------------------------------------------------------------- |
| `bindAddress` | tekst | adres lokalnego interfejsu albo puste | puste     | Po Bridge | Przebudowa. Lista interfejsów i wiązanie gniazda są po stronie Bridge. |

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

Zakładka Pakiety, karta „Wykrywanie twarzy”, tylko z flagą `director_modules` (kontrakt 1.16): nazwa i rozmiar, stan („Nie pobrano”, „Pobieranie {percent}%”, „Zainstalowany”, „Pobrany. Analiza twarzy wczytuje się albo ten Bridge jej nie uruchamia.”), przycisk „Pobierz” albo „Pobierz ponownie” (tylko przy braku pakietu albo błędzie) i pasek postępu z `role="progressbar"` (`aria-valuemin/max/now`, `aria-label`, 20 segmentów), bez animacji. Błąd pobierania i odmowa polecenia są w `role="alert"`. Bez połączenia, bez flagi albo przed pierwszym stanem jest sam tekst, bez przycisku. Wiersz „Twarz w kadrze” w tabeli analiz jest nieaktywny („Wymaga pakietu” albo „Analiza jeszcze nie działa”), dopóki pakiet nie jest `ready` albo Bridge nie podaje `face_visible` w `signals`; potem ma wagę i włącznik jak reguła (domyślnie włączona, waga 3).
