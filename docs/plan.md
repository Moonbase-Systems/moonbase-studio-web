# Plan prac

Stan na 25 grudnia 2026, sprawdzony w kodzie gałęzi `dev`. Zadania są w Linearze. Wymagania: [requirements.md](./requirements.md). Gdzie co leży w kodzie: [mapa projektu](../.ai/docs/README.md).

Studio jest edytorem dokumentu projektu. Bridge, osobna aplikacja, rysuje jeden Program, miksuje dźwięk, publikuje przez RTMP, nagrywa i prowadzi automatycznego realizatora. Realizator to wtyczka, którą uruchamia Bridge: Studio rysuje jej ustawienia z manifestu, a w projekcie zapisuje wybór i wartości. Wtyczka nie zapisuje dokumentu. Studio jest wdrożone pod https://app.moonbasestudio.pl.

## Wymagania i stan

„Działa” znaczy: jest w kodzie. Większość transmisji i realizatora wymaga Bridge na Windows.

| Wymaganie                         | Stan      | Uwagi                                                                                                                                                                                     |
| --------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-02 konfiguracja transmisji     | działa    | Adres, klucz, bitrate, koder, format obrazu. Kreator automatycznej konfiguracji z pomiarem komputera                                                                                      |
| FR-03 zarządzanie transmisją      | działa    | Start, wznowienie po błędzie, stop. Przycisku pauzy celowo nie ma: pauza rozłącza RTMP i serwis kończy transmisję u widzów                                                                |
| FR-04 źródła                      | częściowo | Kamera, ekran, okno, obraz, film, animacja, dźwięk, strona internetowa. Brak źródła sieciowego (RTMP, SRT). Strona na Programie nie ma dźwięku                                            |
| FR-05 warstwy                     | działa    | Kolejność, grupy, blokada, widoczność, kadr, obrót                                                                                                                                        |
| FR-06 sceny                       | działa    | Przełączanie bez zrywania transmisji. Przejście: cięcie albo fade                                                                                                                         |
| FR-07 przestrzeń studia           | działa    | Widok Studio z planem 3D                                                                                                                                                                  |
| FR-08 kamery fizyczne i wirtualne | działa    | Kamera planu wskazuje źródło kamery w projekcie                                                                                                                                           |
| FR-09 obecność w obrazie          | częściowo | Zależy od wtyczki realizatora. Podcastowa patrzy na twarz w zbliżeniu i planie średnim                                                                                                    |
| FR-10 zachowanie osoby            | częściowo | Tylko kto mówi (poziom mikrofonu). Brak wzroku i gestów                                                                                                                                   |
| FR-11 jakość kadru                | brak      |                                                                                                                                                                                           |
| FR-12 zasłonięcie kamery          | działa    | Tylko w trybie Automat                                                                                                                                                                    |
| FR-13 wybór ujęcia                | działa    | Próby z pomiarem na żywym programie jeszcze nie było                                                                                                                                      |
| FR-14 priorytety kamer            | działa    |                                                                                                                                                                                           |
| FR-15 ręczne nadpisanie           | działa    | Wybór sceny, pauza automatu, tryb ręczny, skróty także globalne                                                                                                                           |
| FR-16 dźwięk                      | działa    | Głośność, balans, korektor, kompresor, limiter, bramka                                                                                                                                    |
| FR-17 monitoring                  | częściowo | Są klatki, bitrate, prędkość kodera, zgubione klatki, procesor, pamięć. Brak opóźnienia transmisji                                                                                        |
| FR-18 zapis i odczyt              | działa    | IndexedDB przeglądarki, razem z plikami. Otwarty dokument wraca po odświeżeniu strony                                                                                                     |
| FR-19 import i eksport            | działa    | Paczka `.moonbase`: projekt i pliki. Klucz transmisji też w niej jest                                                                                                                     |
| FR-20 elementy dodatkowe          | częściowo | Tekst, kształt, obraz, dźwięki. Alerty usunięte: robi je strona w warstwie browser ([ADR-012](../.ai/docs/architecture/decisions.md)). Warstwy overlay (podpis, licznik) panel nie dodaje |

## Otwarte

### Do sprawdzenia ręcznie

- [ ] Próba realizatora: dwie osoby, trzy kamery, czas reakcji i błędne przełączenia. Dopiero po niej wartości domyślne progów mają podstawę.
- [ ] Koszt podglądu następnej sceny na Windows.
- [ ] Dwa mikrofony i dźwięk systemu naraz, zmiana słuchawek w trakcie, echo, zablokowane urządzenia.
- [ ] Instalator na Windows ARM.
- [ ] Czas rysowania klatki wyjścia w przeglądarce ([output-frame.md](../.ai/docs/architecture/output-frame.md#pomiar-rendertexture)).

### Do zrobienia

- [ ] Zakładka „Realizator” i pulpit z wtyczką: sprawdzone testami i na stronie podglądu, nie z działającym Bridge.
- [ ] Po zmianie formatu projektu uruchomić `pnpm bridge:fixtures` i zatwierdzić wynik w repozytorium Bridge.
- [ ] Pola liczbowe `BaseScrubField` gubią przecinek („4,9” daje 49). Poprawka w `moonbase-core`.
- [ ] Dźwięk stron internetowych na Programie.
- [ ] Przejścia dissolve, slide i zoom. Są w modelu, nic ich nie odtwarza. Tak samo animacje wejścia i wyjścia sceny.
- [ ] Efekty obrazu poza rozmyciem i maską. Inspektor pokazuje je jako nieaktywne.
- [ ] Dopasowanie scen przy ręcznej zmianie formatu obrazu. Dziś skaluje je tylko kreator.
- [ ] W kreatorze: test prawdziwego łącza i wybór karty graficznej.
- [ ] Pola opcji oznaczone jako nieczynne: spis w [ustawienia-dostepnosc.md](../.ai/docs/ustawienia-dostepnosc.md).
- [ ] Urządzenia w Bridge na Linuksie (`moonbase-bridge/docs/linux-plan.md`).

Poza zakresem: własny silnik animacji, klatki kluczowe, oś czasu, Lottie, Rive, wspólna edycja projektu przez wiele osób.

## Zasady, które zostają

- Kolejność warstw to indeks w `scene.elements`. Program nie dostaje drugiej listy.
- Cofanie przywraca cały dokument. Do Bridge idzie dokument po cofnięciu, nie operacja.
- Bridge dostaje zawsze cały projekt.
- Studio pokazuje stan, który zgłosił Bridge, nigdy skutek kliknięcia z góry. Brak pomiaru to puste pole, nie zero.
- Awaria realizatora albo jednego źródła nie zatrzymuje transmisji.
- Edycja i zapis działają bez Bridge.
