# Arkusz kontrolny — wartość przyszła (wzór na rentę)

Ten plik jest jednocześnie dokumentacją wzoru i źródłem danych dla testu
`tests/run.js` (test parsuje tabelę poniżej i porównuje z wynikiem
`futureValue()` z `src/finance.js`). Zmiana liczby w tabeli bez zmiany kodu
wywali test — to celowe.

## Wzór

Kapitalizacja miesięczna, wpłata na **koniec miesiąca**, wpłata rośnie płynnie
o `g` w skali roku (miesięcznie o stopę równoważną):

```
n = lata * 12
r = (1 + stopa_roczna)^(1/12) - 1
g = (1 + wzrost_wpłaty)^(1/12) - 1

FV = C0 * (1+r)^n  +  PMT * ((1+r)^n - (1+g)^n) / (r - g)      dla r != g
FV = C0 * (1+r)^n  +  PMT * n * (1+r)^(n-1)                    dla r == g
```

gdzie `C0` — kapitał startowy, `PMT` — pierwsza wpłata miesięczna.

## Przypadki

| # | Kapitał startowy | Wpłata/mies. | Wzrost wpłaty | Stopa roczna | Lat | Wartość przyszła |
|---|------------------|--------------|---------------|--------------|-----|------------------|
| 1 | 0 | 1 000 | 0% | 6% | 10 | 162 473,44 |
| 2 | 10 000 | 500 | 0% | 5% | 20 | 229 435,22 |
| 3 | 50 000 | 2 000 | 3% | 6% | 20 | 1 327 254,24 |
| 4 | 0 | 1 500 | 2% | 4% | 30 | 1 324 194,84 |
| 5 | 20 000 | 1 000 | 6% | 6% | 15 | 477 222,04 |

Przypadek 5 celowo ma `r == g` (6% i 6%), czyli wariant wzoru z granicą
`PMT * n * (1+r)^(n-1)` — to najczęstsze miejsce na dzielenie przez zero.

## Jak powstały liczby

Wartości policzone niezależnie od kodu aplikacji: pętla miesięczna w Pythonie
(12·lata kroków, `v = v*(1+r) + wpłata`, `wpłata *= (1+g)`) — inna droga
obliczeniowa niż wzór w `src/finance.js`. Zgodność obu dróg sprawdza test
„wzór = pętla”.

## Co jeszcze jest sprawdzane w testach

- podatek Belki liczony od **zysku**, nie od kapitału (19% z `wartość - wpłaty`),
- IKE: zero podatku w limicie, Belka od nadwyżki ponad limit roczny,
- IKZE: zero podatku w akumulacji, 10% przy wypłacie,
- Monte Carlo: identyczne wyniki dla tego samego ziarna, inne dla innego,
- faza wypłaty: 4% reguła przy stopie realnej 4% nie wyczerpuje kapitału,
- solver brakującej wpłaty trafia w cel z tolerancją 1 zł.
