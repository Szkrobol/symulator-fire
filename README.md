# Symulator FIRE

Kiedy kapitał pokryje Twoje wydatki: projekcja rok po roku z inflacją, podatek od zysku, IKE/IKZE, trzy scenariusze, Monte Carlo i faza wypłaty.

**Demo:** https://szkrobol.github.io/symulator-fire/ · **Licencja:** MIT · **Status:** działa

Statyczna strona: HTML + CSS + JavaScript bez frameworka, bez build-stepu, bez zależności (także bez `vendor/`). Zero requestów do Base44 i zero płatnych usług. Wszystko liczy się w przeglądarce, zapisy siedzą w `localStorage`.

## Co robi

- **Panel** — dane wejściowe z suwakami „co jeśli” i wynik na żywo: rok osiągnięcia celu, brakująca wpłata miesięczna, kapitał nominalny i realny, podatek, szansa z Monte Carlo.
- **Projekcja** — wykres i tabela rok po roku: kapitał, wpłacone, zysk, podatek, netto, netto realnie. Eksport CSV i PNG.
- **Scenariusze** — pesymistyczny / bazowy / optymistyczny (różnica stóp o zadany rozrzut) plus Monte Carlo 1000 ścieżek z percentylami 10/50/90. Ziarno losowe ustawialne, więc wynik jest powtarzalny. Zapis własnych scenariuszy.
- **Wypłata** — ile lat wystarczy kapitał przy zadanej wypłacie, najwyższa wypłata, która przetrwa cały horyzont, tabela wrażliwości na stopę realną.

## Jak liczy

Cała matematyka jest w `src/finance.js` — czyste funkcje, bez DOM, testowalne w Node.

**Kapitalizacja miesięczna.** Stopa roczna przeliczana na miesięczną efektywnie: `r = (1+roczna)^(1/12) − 1` (nie `roczna/12`). Wpłata na koniec miesiąca, rośnie płynnie o stopę równoważną rocznemu wzrostowi.

**Wartość przyszła (wzór na rentę):**

```
n = lata × 12,  r = stopa miesięczna,  g = miesięczny wzrost wpłaty

FV = C₀·(1+r)ⁿ + PMT·((1+r)ⁿ − (1+g)ⁿ)/(r−g)     dla r ≠ g
FV = C₀·(1+r)ⁿ + PMT·n·(1+r)ⁿ⁻¹                  dla r = g
```

Sprawdzone na 5 przypadkach w [`tests/przypadki.md`](tests/przypadki.md), policzonych niezależnie (pętla w Pythonie) i porównywanych przez test.

**Inflacja.** Każdy wiersz ma wartość nominalną i realną (`nominalna / (1+inflacja)^rok`). Cel i decyzje liczone są na wartościach realnych — inaczej wynik byłby plakatem, nie narzędziem.

**Podatek.** Belka 19% liczona **od zysku** (`wartość − wpłaty`), nie od kapitału. Model: podatek narastająco, płacony przy przejściu do wypłaty (fundusze akumulujące i tak odraczają realizację zysku).

- `Belka 19%` — 19% od zysku.
- `IKE` — 0% w limicie rocznym, nadwyżka ponad limit opodatkowana Belką proporcjonalnie do udziału nadwyżki w wpłatach. Domyślny limit: 28 260 zł (2026).
- `IKZE` — 0% w akumulacji, 10% przy wypłacie. Domyślny limit: 11 304 zł (2026). Ulga w PIT **nie** jest modelowana.
- `bez podatku` — dla porównania.

**Faza wypłaty.** Wartości realne, wypłata na początku roku, kapitał rośnie o stopę realną. Podatek IKZE pobierany u źródła. „Bezpieczna stopa wypłaty” 4% oznacza kapitał 25× wydatki roczne; przy skończonym horyzoncie (np. 35 lat) można wyciągać nieco więcej — tabela pokazuje dokładnie ile.

## Uruchomienie lokalne

```bash
git clone https://github.com/Szkrobol/symulator-fire.git
cd symulator-fire
python3 -m http.server 8000
# otwórz http://localhost:8000
```

Serwer jest potrzebny, bo strona używa modułów ES (`<script type="module">`) — z `file://` przeglądarka je zablokuje.

## Testy

```bash
node tests/run.js        # 45 testów logiki finansowej, zero zależności
./tests/przeglad.sh      # 26 sprawdzeń w prawdziwym Chrome (wymaga google-chrome)
npm test                 # to samo co node tests/run.js
```

`tests/run.js` sprawdza m.in. zgodność wzoru z pętlą miesięczną, podatek od zysku (a nie od kapitału), IKE/IKZE, determinizm Monte Carlo, czas poniżej 2 s, fazę wypłaty i solver brakującej wpłaty.

`tests/przeglad.sh` serwuje katalog i otwiera `tests/przeglad.html` w Chrome headless: sprawdza brak poziomego przewijania przy 360 px i 1280 px, wyliczone KPI, narysowany wykres, reakcję na zmianę pola i suwaka, przełączanie zakładek, rozmiary kontrolek i to, że nic nie wystaje z kart.

## Wdrożenie

GitHub Pages z gałęzi `main`, katalog główny — push publikuje zmiany. Nic więcej nie trzeba, nie ma build-stepu.

Alternatywy bez zmian w kodzie: Netlify, Cloudflare Pages albo Vercel (katalog publikacji: `.`, brak komendy build). CI nie ma, bo konektor GitHub użyty do pracy nie ma zakresu `workflow`; testy uruchamia się lokalnie.

## Struktura

```
.
├── index.html            # aplikacja (cztery widoki)
├── assets/
│   ├── theme.css         # wspólny motyw projektów (ciemny + jasny)
│   └── app.css           # układ i komponenty symulatora
├── src/
│   ├── finance.js        # cała logika finansowa (czysta, bez DOM)
│   ├── charts.js         # własny renderer wykresów na canvas
│   └── ui.js             # formularz, renderowanie, eksport, localStorage
├── tests/
│   ├── run.js            # testy logiki (node)
│   ├── przypadki.md      # arkusz kontrolny: 5 przypadków + wzory
│   ├── przeglad.html     # sprawdzenia w przeglądarce
│   └── przeglad.sh       # runner: serwer + Chrome headless
├── BRIEF.md              # zakres, kryteria akceptacji, decyzje
├── LICENSE               # MIT
└── README.md
```

## Jakość

- Lighthouse 13.8, mobile, 11.12.2026: **Performance 99, Accessibility 100, Best Practices 100, SEO 100**.
- Bez zewnętrznych fontów, obrazów i bibliotek: jeden dokument HTML, dwa pliki CSS, trzy moduły JS.
- Motyw ciemny i jasny (`prefers-color-scheme`), kontrast tekstu poprawiony dla trybu jasnego w `assets/app.css`.
- Wykresy mają tekstową alternatywę (`role="img"` + `aria-label` z liczbami), tabele przewijają się w kontenerze, kontrolki mają min. 26 px.

## Ograniczenia i założenia

- **To symulacja, nie porada inwestycyjna.** Deterministyczna projekcja z jedną stopą zwrotu to nie prognoza rynku.
- Monte Carlo losuje roczne stopy z rozkładu lognormalnego o zadanej średniej i zmienności; nie modeluje korelacji, podatków od przewalutowania ani inflacji scenariuszowej.
- Podatek Belki płacony w modelu przy przejściu do wypłaty. W rzeczywistości zależy od tego, czym i jak często obracasz.
- IKE/IKZE: uproszczenie limitów (kwota roczna), brak ulgi PIT z IKZE, brak limitu łącznego z PPK/PPE, brak warunków wypłaty (wiek 60/65).
- Faza wypłaty jest deterministyczna — nie ma symulacji sekwencji stóp (ryzyko kolejności zwrotów). Tabela wrażliwości pokazuje skalę tego ryzyka.
- Brak rachunku maklerskiego, konkretnych instrumentów, rekomendacji i podatków zagranicznych (poza zakresem briefu).
- Waluta: złote, bez przewalutowań.

## Zasady projektu

1. **Zero zależności od Base44** — brak encji, backend functions, workflowów i hostingu Base44. Po wygaśnięciu subskrypcji strona działa dalej.
2. **Zero sekretów w repo** — projekt nie potrzebuje żadnych kluczy; `.env` w `.gitignore`.
3. **Bez frameworka i build-stepu** — dopóki statyczny HTML/CSS/JS wystarcza, a wystarcza.
4. **Commit po polsku:** `projekt: co zmieniono`.
5. **Test przed commitem** — `node tests/run.js` musi przechodzić.

Pełny zakres i lista kryteriów: [BRIEF.md](BRIEF.md). Zadanie orchestratora: [Issue #1](https://github.com/Szkrobol/symulator-fire/issues/1).

## Licencja

MIT, szczegóły w [LICENSE](LICENSE).
