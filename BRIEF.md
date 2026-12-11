# Symulator FIRE

**Status:** gotowe (11.12.2026) · **Właściciel:** Tymoteusz Szkrobol · **Repo:** https://github.com/Szkrobol/symulator-fire · **Demo:** https://szkrobol.github.io/symulator-fire/
**Brief z:** 11.12.2026 · **Orchestrator:** sesja Superagent, Issue #1

Symulator niezależności finansowej: projekcje kapitału, inflacja, podatki, IKE/IKZE, faza wypłaty. Wykresy i eksport CSV.

---

## Cel

Policzyć realnie, kiedy kapitał pokryje wydatki: projekcje rok po roku z inflacją, podatkiem i wpłatami, faza wypłaty z bezpieczną stopą, porównanie scenariuszy. Ma być narzędziem decyzyjnym, nie motywacyjnym plakatem.

## Dla kogo

1. Tymoteusz: własny plan niezależności finansowej.
2. Studenci i osoby zaczynające inwestować: wersja publiczna jako narzędzie i pozycja w portfolio.

## Zakres MVP

- Dane: kapitał startowy, wpłata miesięczna i jej wzrost, horyzont, oczekiwana realna stopa zwrotu, inflacja, podatek od zysków (Belka 19%, opcja IKE/IKZE), wydatki miesięczne dziś i docelowe.
- Projekcja deterministyczna: tabela rok po roku (kapitał, wpłaty, zysk, podatek, wartość realna).
- Projekcja scenariuszowa: pesymistyczny / bazowy / optymistyczny oraz prosta Monte Carlo (1000 ścieżek) z percentylami.
- Faza wypłaty: reguła 4% i własna stopa, ryzyko wyczerpania kapitału, wykres.
- Wynik: rok osiągnięcia celu, brakująca kwota miesięczna, „co jeśli" suwakami.
- Wykresy (własny renderer canvas albo Chart.js z `vendor/`), eksport CSV i PNG, zapis scenariuszy.

## Ekrany

1. Panel wejściowy z podglądem wyniku na żywo.
2. Projekcja: wykres + tabela rok po roku.
3. Scenariusze i porównanie.
4. Faza wypłaty.

## Stos i ograniczenia


- **Frontend:** HTML + CSS + JavaScript (vanilla, bez frameworka i bez build-stepu). Jeśli okaże się, że framework daje realną korzyść, decyzja musi być uzasadniona w README.
- **Zależności:** tylko biblioteki ładowane lokalnie z `vendor/` (żadnych CDN w produkcji), wersje przypięte.
- **Dane:** pliki JSON w repo albo localStorage. Żadnych encji Base44, żadnych backend functions, żadnych workflowów Base44.
- **Hosting:** GitHub Pages z gałęzi `main`, katalog główny.
- **Sekrety:** `.env` lokalnie, GitHub Secrets w CI. Zero kluczy w repo i w historii commitów.
- **Wygląd:** wspólny motyw `assets/theme.css` (ciemny, responsywny, dostępny), własne SVG zamiast obrazków, bez zewnętrznych fontów.

- Logika finansowa w `src/finance.js`, oddzielona od UI, testowalna bez przeglądarki.

## Kryteria akceptacji


- [x] Działa na GitHub Pages pod publicznym linkiem wpisanym w README — https://szkrobol.github.io/symulator-fire/ (HTTP 200, poprawny tytuł, przegląd w przeglądarce na produkcji: 26/26 OK).
- [x] Działa na telefonie (360 px) i na desktopie, bez poziomego przewijania — sprawdzane automatycznie w `tests/przeglad.html` dla 360 px i 1280 px (`scrollWidth` ≤ szerokość okna).
- [x] Zero requestów do Base44 i zero zależności od płatnych usług — strona nie wykonuje żadnych requestów sieciowych poza własnymi plikami; brak CDN, brak `vendor/`, brak backendu.
- [x] README: co robi, jak uruchomić lokalnie, jak wdrożyć, link do demo, ograniczenia.
- [x] `LICENSE` (MIT), `.gitignore`, `BRIEF.md` zaktualizowany o decyzje podjęte w trakcie (sekcja niżej).
- [x] Testy logiki w `tests/` z runnerem bez zależności (`node tests/run.js`), wszystkie przechodzą — 45 testów, 0 błędów.
- [x] Lighthouse (mobile) min. 90 w każdej kategorii — na produkcji 11.12.2026: Performance 100, Accessibility 100, Best Practices 100, SEO 100 (Lighthouse 13.8).
- [x] Commit po polsku: `projekt: co zmieniono`, jedna zmiana = jeden commit.
- [x] Issue z etykietą `orchestrator` zamknięte z linkiem do demo i listą tego, co zostało poza zakresem.

- [x] Wartość przyszła liczona zgodnie ze wzorem na rentę, sprawdzona na 5 przypadkach z arkuszem kontrolnym w `tests/przypadki.md` — test parsuje tabelę z pliku i porównuje z `futureValue()`; liczby policzone niezależnie (pętla w Pythonie).
- [x] Podatek Belki liczony od zysku, nie od kapitału; IKE/IKZE opisane z zastrzeżeniem limitów — test sprawdza `podatek = 0,19 × (wartość − wpłaty)`, limity 2026 w polu wejściowym z zastrzeżeniem „sprawdź rok planu”.
- [x] Monte Carlo daje stabilne wyniki (ziarno losowe ustawialne) i kończy się poniżej 2 s — 1000 ścieżek × 40 lat w ~20 ms; test porównuje wyniki dla tego samego ziarna.
- [x] Wyraźne zastrzeżenie: „symulacja, nie porada inwestycyjna" — w stopce aplikacji i w README.

## Poza zakresem

Podłączenie do rachunku maklerskiego, konkretne instrumenty, rekomendacje, podatki zagraniczne.

## Ryzyka

Pokusa, żeby pokazać ładny wykres zamiast prawdy. Rozwiązanie: zawsze pokazywać wartość realną (po inflacji) obok nominalnej i pesymistyczny scenariusz.

---

## Decyzje podjęte w trakcie

1. **Własny renderer wykresów zamiast Chart.js.** Chart.js to ~200 kB po minifikacji, a potrzebne były cztery wykresy liniowe z pasmem percentyli i linią celu. `src/charts.js` to ~330 linii bez zależności, z podpowiedzią po najechaniu i obsługą DPI. `vendor/` nie powstał, więc nie ma czego przypinać wersjami.
2. **Wzrost wpłaty rośnie płynnie (miesiąc po miesiącu), nie skokowo co rok.** Dzięki temu silnik miesięczny zgadza się ze wzorem na rentę do grosza, a test „wzór = pętla” jest sensowny. Różnica wobec skoków rocznych to promile.
3. **Stopa zwrotu: przełącznik „nominalna / realna”.** Brief podawał realną stopę, ale inflacja jest osobnym wejściem — przyjęcie obu bez przeliczenia liczyłoby inflację dwa razy. Wejście nominalne jest domyślne, realne przelicza się wzorem Fishera.
4. **Podatek Belki narastająco, płacony przy przejściu do wypłaty.** Odzwierciedla fundusze akumulujące (podatek odroczony do realizacji). Pokazywany w każdym wierszu jako „podatek od zysku”, więc widać, ile naprawdę zostaje.
5. **IKE/IKZE w uproszczeniu limitowym.** IKE: 0% w limicie rocznym, nadwyżka opodatkowana Belką proporcjonalnie do udziału nadwyżki w wpłatach. IKZE: 0% w akumulacji, 10% przy wypłacie; ulga w PIT nie jest modelowana (nie znamy sytuacji podatkowej użytkownika). Domyślne limity 2026: IKE 28 260 zł, IKZE 11 304 zł, w polu edytowalnym.
6. **Faza wypłaty: wartości realne, wypłata na początku roku.** Wypłata na początku roku jest ostrożniejsza od wypłaty na końcu, a wartości realne od razu pokazują, co wypłata znaczy w dzisiejszych złotych.
7. **Rozdzielenie „bezpiecznej stopy” od „stopy na skończony horyzont”.** 4% = kapitał 25× wydatki (perpetuum). Przy 35-letnim horyzoncie można wyciągać więcej — aplikacja liczy to bisekcją i pokazuje obie liczby, żeby nie udawać, że 4% to jedyna prawda.
8. **Zapisy scenariuszy w `localStorage`, nie w plikach JSON.** Zapis jest natychmiastowy i prywatny; pliki JSON w repo wymagałyby serwera albo ręcznego eksportu.
9. **Domyślne dane: 50 000 zł startu, 3000 zł/mies., 25 lat, cel 4000 zł/mies.** Dobrane tak, żeby cel wypadał w 22. roku, a szansa z Monte Carlo była około 60% — czyli pokazuje realną niepewność, a nie „uda się na pewno”.
10. **Motyw: `theme.css` nietknięty, poprawki w `assets/app.css`.** Wspólny motyw nie ciemni akcentów w trybie jasnym (kontrast 1,4:1 na zieleni), więc nadpisuję `--accent-2`, `--warn`, `--danger` i kolory wykresów tylko w tym projekcie.
11. **Brak CI.** Konektor GitHub użyty do pracy nie ma zakresu `workflow`, więc plików `.github/workflows/*` nie da się wypchnąć. Testy są w repo i uruchamiane jednym poleceniem; runner przeglądarkowy sam stawia serwer.

## Co zostaje poza zakresem

- Rachunek maklerski, konkretne instrumenty, rekomendacje.
- Podatki zagraniczne, przewalutowania, PPK/PPE i limity łączne.
- Symulacja sekwencji stóp w fazie wypłaty (ryzyko kolejności zwrotów) — pokazana tylko tabelą wrażliwości.
- Ulga PIT z IKZE i warunki wypłaty z IKE/IKZE (wiek 60/65).
- PWA i tryb offline.

## Definicja ukończenia

Projekt uznajemy za skończony, gdy wszystkie punkty z „Kryteria akceptacji" są spełnione i sprawdzone, demo działa pod publicznym linkiem, a Issue #1 jest zamknięte z podsumowaniem.
