# CookieLab

Veebirakendus minifirmadele ja väikeettevõtetele: toodete omahind, QR-koodiga klienditagasiside, müügiürituste tasuvusanalüüs ning Monte Carlo simulatsioonil põhinev tootmiskoguse optimeerimine. Esimene kasutaja on õpilasfirma **Kuldpruun**, kes küpsetab ja müüb küpsiseid koolilaatadel.

Rakendus ei kasuta generatiivset tehisintellekti. Kõik soovitused tulevad programmeeritud matemaatilistest algoritmidest (NumPy/SciPy) ja andmebaasis olevatest andmetest.

## Milleks see on?

Enne laata tekib alati sama küsimus: **mitu küpsist küpsetada?** Kui küpsetad liiga vähe, jääb müük saamata. Kui küpsetad liiga palju, jääb raha toorainesse kinni. Nõudlust ei tea keegi täpselt ette. CookieLab laseb sisestada hinnangu („halval juhul 30, tõenäoliselt 60, heal juhul 110“), simuleerib 10 000 võimalikku laadapäeva ja näitab:

- kui suur on tõenäosus kahjumisse jääda;
- milline tootmiskogus annab valitud riskitaluvuse juures parima tulemuse;
- kas osalustasuga linnalaat tasub end ära võrreldes tasuta koolilaadaga.

Lisaks seob rakendus kliendi tagasiside retseptiversiooniga. Nii on näha, kas retsepti muutmine päriselt parandas hinnanguid, ja see on kontrollitud statistilise testiga, mitte lihtsalt kõhutundega.

## Tehnoloogiad

| Osa | Tehnoloogia |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| CSS-raamistik | Tailwind CSS 4 |
| Graafikud | Plotly.js |
| Backend | Python 3.12, FastAPI |
| Arvutused | NumPy, SciPy |
| Andmebaas | PostgreSQL (Supabase, tasuta pakett) |
| Autentimine | Supabase Auth |
| Väline API | Eleringi börsihinna API |

## Arhitektuur

```
Brauser (React)
 ├── Supabase (otse, kasutaja JWT-ga) ─ tavalised CRUD-toimingud; ligipääsu piirab RLS
 ├── FastAPI backend (kasutaja JWT-ga) ─ simulatsioon, optimeerimine, statistika, tasuvus
 │     ├── Supabase REST API ─ andmed loetakse kasutaja õigustega (RLS kehtib ka siin)
 │     └── Elering API ─ börsihinnad, salvestatakse tabelisse electricity_prices
 └── Avalik tagasisideleht /t/<token> ─ ainult kaks SQL-funktsiooni, finantsandmetele ligipääs puudub
```

```
backend/
  app/core/          puhas matemaatika, ei sõltu andmebaasist (testitav)
    montecarlo.py    nõudluse jaotused, kasumifunktsioon, riskimõõdud, graafikute andmed
    optimizer.py     kolm strateegiat, piirangud, teostatavuse kontroll
    statistics.py    kirjeldav statistika, usaldusvahemik, Bayesi keskmine, testid
    breakeven.py     omahind, ühikumajandus, ürituse tasuvuspunkt
    electricity.py   elektrikulu arvutus 15-min börsihindadest
  app/routers/       HTTP-endpointid
  app/services/      Supabase REST klient, Eleringi klient
  tests/             pytest (36 testi)
frontend/src/
  pages/             8 põhilehte + toote/ürituse detailvaade + avalik tagasisideleht
  components/        UI komponendid, Plotly ümbris, elektrikalkulaator, QR
supabase/migrations/ SQL skeem, RLS-reeglid, RPC-funktsioonid, näidisandmed
```

## Käivitamine

### 1. Supabase'i projekt (tasuta)

1. Loo konto aadressil <https://supabase.com> ja seejärel uus projekt (Free plan).
2. Ava **SQL Editor** ja käivita failid järjekorras:
   `supabase/migrations/001_schema.sql`, `002_security.sql`, `003_functions.sql`, `004_grants.sql` (või kõik korraga: `supabase/koik_korraga.sql`).
3. **Authentication → Sign In / Providers → Email**: arenduse ajal on mugav lülitada välja „Confirm email“. Tasuta paketis saab saata ainult paar kinnituskirja tunnis.
4. **Project Settings → Data API**: kopeeri *Project URL*. **Project Settings → API Keys**: kopeeri *Publishable key* (`sb_publishable_...`) ja *Secret key* (`sb_secret_...`). Toetatud on ka vanad `anon` ja `service_role` võtmed.

> Tasuta paketi projekt läheb pausile, kui seda nädal aega ei kasutata. Supabase'i lehel saab selle ühe klikiga uuesti käivitada.

### 2. Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env             # täida SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY
uvicorn app.main:app --reload --port 8000
```

API dokumentatsioon: <http://localhost:8000/docs>

Testid: `pytest`

### 3. Frontend

```bash
cd frontend
npm install
copy .env.example .env             # täida VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev
```

Ava <http://localhost:5173>, loo konto ja ettevõte. Märgi linnuke „Lisa näidisandmed“, kui tahad rakendust kohe katsetada.

Salajane võti (`sb_secret_...`) läheb **ainult** backendi `.env` faili. Frontendis kasutatakse ainult avalikku publishable-võtit.

## Lehed

| Leht | Sisu |
|---|---|
| Ülevaade | Käive, kasum, müüdud kogus, kasum toote kohta, keskmine hinnang, kõige kasumlikum ja kõrgemalt hinnatud toode, eelseisvad üritused, viimased simulatsioonid, ajalooline graafik |
| Tooted ja retseptid | Tooted, retseptiversioonid, koostisosad, tootmispartiid. Omahind, ühikukasum, marginaal ja juurdehindlus arvutatakse automaatselt. QR-koodid toote ja partii kohta |
| Klienditagasiside | Keskmine, mediaan, standardhälve, jaotus, 95% usaldusvahemik, Bayesi keskmine, retseptiversioonide võrdlus, hüpoteesitestid |
| Müügiüritused | Ürituste planeerimine, tasuvuspunkt ja graafik, ürituse Monte Carlo, tegelike tulemuste sisestamine, ürituste võrdlus (risk vs kasum) |
| Monte Carlo simulatsioon | Kõik sisendid, 4 nõudlusjaotust, 3 optimeerimisstrateegiat, 7 interaktiivset graafikut, lihtne ja põhjalik vaade koos valemitega |
| Finantsanalüüs | Kuude kaupa käive ja kulud, kulukategooriad, ühikumajandus versiooniti, elektrikulu kalkulaator |
| Ajalugu ja statistika | Simulatsioon vs tegelik tulemus, müük vs nõudluse hinnang, varasemad müügikogused |
| Seaded | Ettevõte, liikmed, Bayesi kaal, elektritariifid, näidisandmed, uus ettevõte |

## Matemaatika

### Omahind

```
c = (Σ tooraine + energia partii kohta + muud kulud partii kohta) / partii suurus + pakend tk kohta
kasumimarginaal = (p − c) / p        juurdehindlus = (p − c) / c
```

### Ürituse tasuvus

Tooted küpsetatakse enne üritust, seega kogu tootmiskulu on üritusel juba tehtud.

```
F         = osalustasu + transport + muud püsikulud
Algkapital = F + Σ cᵢ·Qᵢ
Max käive  = Σ pᵢ·Qᵢ,   Max kasum = Max käive − Algkapital,   ROI = Max kasum / Algkapital
Min müügiprotsent = Algkapital / Max käive
Tasuvuspunkt (tk) = Min müügiprotsent · Σ Qᵢ   (toodete planeeritud vahekorras)
```

Võrdluseks kuvatakse ka klassikaline katteanalüüs F / kaalutud ühikukate.

### Monte Carlo simulatsioon (`backend/app/core/montecarlo.py`)

Nõudlus on juhuslik suurus. Toetatud jaotused:

| Jaotus | Parameetrid | Märkus |
|---|---|---|
| Kolmnurk | a, m, b | vaikimisi; `numpy.random.Generator.triangular` |
| Kärbitud normaal | μ = m, σ = (b − a)/6 | PERT-tüüpi hinnang, kärbitud nulli juures (`scipy.stats.truncnorm`) |
| Poisson | λ = m | |
| Empiiriline | varasemad müügikogused | bootstrap, vaja ≥ 3 vaatlust |

Nõudlus ümardatakse täisarvuks. Iga stsenaariumi i kohta:

```
Sᵢ = min(Q, Dᵢ)
πᵢ = p·Sᵢ + s·(Q − Sᵢ) − c·Q − F
```

Müümata jäänud tooted on kuludes sees (c·Q makstakse kogu toodangu eest), s on jääkväärtus.

Väljundid: E[π], mediaan, standardhälve, P(π < 0), P(π ≥ eesmärk), 5. ja 95. protsentiil, keskmine müük ja ülejääk, P(D ≥ Q), E[max(D − Q, 0)], VaR₉₅ = −q₀.₀₅(π), CVaR₉₅ = −E[π | π ≤ q₀.₀₅] ning oodatava kasumi ja kahjumiriski standardviga.

Simulatsioonide arv on 100–100 000 (vaikimisi 10 000). Fikseeritud seemne korral (`numpy.random.default_rng(seed)`) on tulemus täpselt korratav. Seeme salvestatakse koos simulatsiooniga.

### Optimeerimine (`backend/app/core/optimizer.py`)

Kõiki täisarvulisi Q väärtusi hinnatakse **samadel** nõudlusstsenaariumidel (*common random numbers*), seega erinevused Q-de vahel ei tulene simulatsioonimürast.

Kiire ja täpne meetod: kuna S = min(Q, D) on Q suhtes monotoonne, saab sorditud nõudluse ja prefikssummade abil arvutada iga Q jaoks E[π], sd(π) ja P(π < x) ajaga O(n log n + K log n). Tulemus on täpselt sama mis iga Q eraldi simuleerimisel (kontrollitud testiga `test_sweep_matches_bruteforce`). 100 000 stsenaariumi koos optimeerimise ja graafikute andmetega võtab umbes 25 ms.

```
P(π < x) = P(S < t),   t = (x − (s − c)·Q + F) / (p − s)
         = 1,          kui Q < t
         = P(D < t),   muidu
```

| Strateegia | Eesmärk | Piirangud |
|---|---|---|
| Konservatiivne | min P(π < 0) | E[π] ≥ kasumieesmärk |
| Tasakaalustatud | max E[π] | P(π < 0) ≤ riskipiir, E[π] ≥ kasumieesmärk |
| Agressiivne | max E[π] | ainult eelarve ja võimekus |

Kõigil juhtudel kehtib c·Q + F ≤ eelarve, Q ≤ tootmisvõimekus ja Q ∈ ℤ. Kui lahendust pole, öeldakse kasutajale, milline piirang ei ole täidetav ja mis on parim saavutatav väärtus.

Kontrolliks arvutatakse klassikalise uudistemüüja mudeli lahend Q* = F⁻¹((p − c)/(p − s)). Agressiivne strateegia peab sellega ühtima (test `test_aggressive_near_newsvendor`).

Mitu toodet: `simulate_portfolio` simuleerib ürituse kogukasumit, kus iga toote nõudlus on sõltumatu. Arhitektuur on mitme toote ühisoptimeerimiseks valmis.

### Tagasiside statistika (`backend/app/core/statistics.py`)

- Kirjeldav statistika: keskmine, mediaan, standardhälve (ddof = 1), jaotus 1–10.
- 95% usaldusvahemik: x̄ ± t₀.₉₇₅;ₙ₋₁ · s/√n.
- Bayesi korrigeeritud keskmine: **R = (v·r + m·C)/(v + m)**. Siin v on hinnangute arv, r toote keskmine, C kõigi hinnangute keskmine ja m eeljaotuse kaal (vaikimisi 5, muudetav seadetes). Üks hinnang 10 ei tõsta toodet automaatselt esikohale.
- Kahe grupi võrdlus: Welchi t-test, Mann–Whitney U-test ja bootstrap-usaldusvahemik keskmiste vahele (5000 kordust, fikseeritud seeme) ning Cohen d. Erinevust nimetatakse oluliseks ainult siis, kui p < 0,05 **ja** bootstrap-usaldusvahemik ei sisalda nulli.
- Alla 5 hinnangu korral kuvatakse hoiatus ja järeldusi ei tehta.

### Andmete liigid

Rakendus eristab alati kolme liiki andmeid:

1. **tegelikud andmed** (müük, kulud, tagasiside);
2. **kasutaja hinnangud** (nõudluse min/tõenäoline/max);
3. **simuleeritud tulemused**.

Kui toode müüdi täielikult välja, märgitakse vaatlus tsenseerituks: tegelik nõudlus oli vähemalt nii suur. Seda arvestatakse ajaloo vaates.

## Eleringi API

Dokumentatsioon: <https://dashboard.elering.ee/assets/api-doc.html>

```
GET https://dashboard.elering.ee/api/nps/price?start=2026-12-12T22:00:00.000Z&end=2026-12-13T22:00:00.000Z
→ {"success": true, "data": {"ee": [{"timestamp": 1797112800, "price": 137.99}, ...], "fi": [...]}}
```

- Hind on EUR/MWh ilma käibemaksuta. Ajatempel on intervalli algus Unixi sekundites (UTC).
- Alates 01.10.2025 on intervall 15 minutit, varem 60 minutit. Kood tuvastab intervalli pikkuse andmetest.
- Backend vaatab esmalt tabelit `electricity_prices` ja küsib API-st ainult puuduvad andmed, mille ta seejärel sinna salvestab.
- Kuluarvutus jagab küpsetusaja intervallideks ja arvestab osaliselt kattuvaid intervalle proportsionaalselt. Eraldi näidatakse börsihind, müüja marginaal, võrgutasu (päev E–R 7–22 / öö), taastuvenergia tasu, aktsiis ja käibemaks. Tariifid on seadetes muudetavad.
- Kui API ei vasta, saab kasutaja valida fikseeritud hinnaga paketi või sisestada elektrikulu käsitsi.

Seadete vaiketariifid on ligikaudsed näidised. Iga kasutaja peaks need oma lepingu järgi üle kontrollima.

## Andmebaas

Tabelid: `users`, `companies`, `company_members`, `products`, `recipe_versions`, `ingredients`, `production_batches`, `feedback`, `events`, `event_products`, `sales`, `expenses`, `simulations`, `electricity_prices`.

- Kõigil tabelitel on primaarvõtmed, välisvõtmed ja CHECK-piirangud (hinnangud 1–10, mittenegatiivsed summad, a ≤ m ≤ b jne).
- Liittabelid kasutavad liitvälisvõtmeid `(id, company_id)`. Nii ei saa näiteks koostisosa siduda teise ettevõtte retseptiga.
- Row Level Security: kasutaja näeb ainult nende ettevõtete andmeid, mille liige ta on (`is_member()`).
- Avalik tagasisideleht kasutab ainult funktsioone `get_feedback_target(token)` (tagastab toote nime, kirjelduse ja ettevõtte nime) ning `submit_feedback(...)`. Anonüümne kasutaja ei saa ühtegi tabelit otse lugeda.
- Näidisandmetel on `is_demo = true` ja kasutajaliideses silt „Näidis“. Need saab seadetes kustutada.

## Testimine

```bash
cd backend && pytest        # 36 testi: matemaatika ja API
```

Testid katavad muu hulgas järgmist: seemne korratavus, kasumivalem, nullnõudlus, võimatu kasumieesmärk, eelarve- ja võimekuspiirangud, vigased sisendid, optimeerija ja otsese simulatsiooni võrdsus, Bayesi keskmine, hüpoteesitestid, tasuvuspunkt, elektrikulu osaliste intervallidega ning Eleringi API tõrge.

SQL-migratsioonid ja RLS-reeglid on läbi testitud PostgreSQL 16-ga, kus Supabase'i `auth` skeem oli asendatud aseainega. Kontrolliti, et teine kasutaja ei näe ega muuda võõra ettevõtte andmeid, anonüümne kasutaja ei loe finantstabeleid ja tagasiside seotakse õige retseptiversiooni, partii ning üritusega.
