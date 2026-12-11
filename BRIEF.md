# Symulator FIRE

**Status:** w budowie · **Właściciel:** Tymoteusz Szkrobol · **Repo:** https://github.com/Szkrobol/symulator-fire · **Demo:** https://szkrobol.github.io/symulator-fire/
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


- [ ] Działa na GitHub Pages pod publicznym linkiem wpisanym w README.
- [ ] Działa na telefonie (360 px) i na desktopie, bez poziomego przewijania.
- [ ] Zero requestów do Base44 i zero zależności od płatnych usług.
- [ ] README: co robi, jak uruchomić lokalnie, jak wdrożyć, link do demo, ograniczenia.
- [ ] `LICENSE` (MIT), `.gitignore`, `BRIEF.md` zaktualizowany o decyzje podjęte w trakcie.
- [ ] Testy logiki w `tests/` z runnerem bez zależności (`node tests/run.js` albo `python tests/run.py`), wszystkie przechodzą.
- [ ] Lighthouse (mobile) min. 90 w każdej kategorii poza PWA, jeśli PWA nie dotyczy.
- [ ] Commit po polsku: `projekt: co zmieniono`, jedna zmiana = jeden commit.
- [ ] Issue z etykietą `orchestrator` zamknięte z linkiem do demo i listą tego, co zostało poza zakresem.

- [ ] Wartość przyszła liczona zgodnie ze wzorem na rentę, sprawdzona na 5 przypadkach z arkuszem kontrolnym w `tests/przypadki.md`.
- [ ] Podatek Belki liczony od zysku, nie od kapitału; IKE/IKZE opisane z zastrzeżeniem limitów.
- [ ] Monte Carlo daje stabilne wyniki (ziarno losowe ustawialne) i kończy się poniżej 2 s.
- [ ] Wyraźne zastrzeżenie: „symulacja, nie porada inwestycyjna".

## Poza zakresem

Podłączenie do rachunku maklerskiego, konkretne instrumenty, rekomendacje, podatki zagraniczne.

## Ryzyka

Pokusa, żeby pokazać ładny wykres zamiast prawdy. Rozwiązanie: zawsze pokazywać wartość realną (po inflacji) obok nominalnej i pesymistyczny scenariusz.

---

## Definicja ukończenia

Projekt uznajemy za skończony, gdy wszystkie punkty z „Kryteria akceptacji" są spełnione i sprawdzone, demo działa pod publicznym linkiem, a Issue #1 jest zamknięte z podsumowaniem.
