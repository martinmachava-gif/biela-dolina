# Biela dolina

Budovateľská hra o lyžiarskom stredisku, ktorá beží priamo v prehliadači. Dedina pod kopcom ti zverí jeden vlek a kúsok svahu; ty z nich staviaš stredisko a staráš sa, aby sa uživilo.

## Čo v hre je

- **Štyri hory:** vyvážená Biela dolina, nízke Široké lúky s málom snehu, strmý Skalný kotol a Dve sedlá s údolím medzi hrebeňmi. Každá má vlastný tvar, podnebie, ceny stavby a hostí; pred hrou vidno obrázok a podiel svahov.
- **Medaily:** každá hora má tri vlastné úlohy za bronz, striebro a zlato. Získané medaily ostávajú aj po začatí novej hry.
- **Stavba strediska:** zjazdovky kreslené po svahu, vleky, sedačky a kabínky, bufety, koliby, požičovňa, lyžiarska škola, hotel a parkoviská.
- **Ekonomika:** cena skipasu, ceny jedla a služieb, údržba lanoviek, úver, sezónne výkyvy návštevnosti.
- **Modernizácia lanoviek:** kotvy na vleku, prestavba sedačky na odpojiteľnú s krytmi a vyhrievaním, hustejšie kabíny či priamy pohon.
- **Ľudia:** päť kľúčových miest s uchádzačmi, mzdami, skúsenosťami, školením a chuťou zostať.
- **Hostia:** každý lyžiar má vlastnú náladu, zdatnosť a trpezlivosť. Stoja v radoch na lanovky, jedia, sťažujú sa a odchádzajú, keď čakajú pridlho.
- **Sneh a počasie:** prírodný sneh, odmäk, zasnežovanie podľa mrazu, nočná úprava zjazdoviek ratrakmi.
- **Pohľad očami hosťa:** klik na lyžiara prenesie kameru do jeho očí, na zjazdovke aj na lanovke. Večer sa dá sadnúť do kabíny ratraka.
- **Vlastná jazda:** na každej otvorenej zjazdovke sa dá ísť slalom na čas alebo voľná jazda. Upravený svah drží, na rozbitom to hádže. V deň pretekov môže hráč ísť ako predjazdec. Najlepšia jazda sa nahrá a nabudúce ju pred hráčom zopakuje priesvitný súper, aj s medzičasmi na bránkach.
- **Snowpark:** skoky, boxy a zábradlia na kuse zjazdovky, v troch veľkostiach. Priláka snoubordistov a mladších lyžiarov, potrebuje dosť snehu a pravidelnú úpravu, inak pribúda úrazov. Hráč si ho môže zaskákať sám na body.
- **Lavíny:** po silnom snežení rastie na strmých svahoch nebezpečenstvo v piatich stupňoch. Hráč zjazdovky zavrie, dá sneh odstreliť, alebo riskuje. Natrvalo pomôžu zábrany.
- **Udalosti:** výpadok prúdu, školský zájazd, preteky a ďalšie. Hráč sa rozhodne a následky trvajú aj niekoľko dní.
- **Zvuky** vetra, fujavice, dažďa a ratraku zo skutočných nahrávok.
- **Večerné lyžovanie** na osvetlených zjazdovkách.
- **Výhľad snehu:** hra podľa predpovede varuje, kedy sa svah zavrie, ukáže slabé miesto na mape a poradí, kam postaviť snežné delo.
- **Leto:** po zime sa dá na dva týždne otvoriť pre turistov, rodiny a cyklistov. Pribudne vyhliadka, lanové centrum, bikepark, letné udalosti a zelená krajina.
- **Ročný prehľad:** grafy hostí, zisku a reputácie po sezónach, porovnanie zimy s letom a rebríček toho, čo zarába a čo prerába.
- **3D pohľad** s približovaním až k jednotlivým hosťom, tieňmi a pohybom slnka; farebné mapy snehu, vyťaženia, nálady a pokrytia.
- **Živé stredisko:** najatých ľudí vidno v 3D pri práci a dedina za cestou rastie s reputáciou.
- **Konkurencia:** stredisko vo vedľajšej doline investuje, zlacňuje a robí kampane. Dá sa predbehnúť aj kúpiť.
- **Veľké projekty:** druhý vrchol s kabínkou a zjazdovkami, ozubnicová železnica, horské kúpele a nové centrum dediny. Každý má tri etapy, vlastné náklady, prínos a cieľ.
- **Scenáre:** záchrana zadlženého strediska, teplá zima, svetový pohár a súboj dolín, každý s termínom a hviezdami.
- **Pohodlie:** návod krok za krokom, krok späť, tri uložené hry a prenos medzi zariadeniami.
- **Technika:** zariadenia majú skutočné predlohy s názvami, parametrami a opisom fungovania.

## Spustenie

Hra nepotrebuje inštaláciu ani zostavenie. Stačí priečinok ponúknuť cez ľubovoľný statický server a otvoriť ho v prehliadači:

```bash
python3 -m http.server 8765
```

Potom otvor `http://localhost:8765`.

Hra si z internetu načíta knižnicu three.js (cdnjs) a písma (Google Fonts). Bez podpory WebGL sa prepne do plochého 2D zobrazenia. Rozohraná hra sa ukladá do úložiska prehliadača každé herné ráno a pri odchode zo stránky. V okne Uložené hry sú tri miesta na ručné uloženie, záloha a prenos do iného zariadenia súborom alebo kódom.

## Ovládanie

- Myš: ťahanie posúva mapu, koliesko približuje, pravé tlačidlo otáča.
- Klávesy: `W A S D` posun, `Q E` otáčanie, `R F` priblíženie, medzerník pauza, `1` až `5` rýchlosť, `M` zvuk, `Esc` zruší nástroj, `Ctrl Z` alebo `Cmd Z` vráti posledný krok.
- Vlastná jazda: šípky alebo `A D` zatáčajú, `W` je zjazdový postoj, `S` brzda, `R` štart odznova, `Esc` späť na mapu. Na telefóne sa zatáča držaním ľavej alebo pravej strany obrazu, obe naraz brzdia.
- V snowparku: vo vzduchu `A D` točia, `W` alebo `S` je grab. Na boxe a zábradlí sa rovnakými klávesmi drží rovnováha.
- Dotyk: jeden prst posúva mapu, dva prsty približujú a otáčajú. Pri stavaní ťuknutím vyberieš miesto a potvrdíš ho tlačidlom Postaviť.
- Telefón a úzke okno: mapa je cez celú plochu, karty sa vysúvajú z lišty dole a podrobnosti sa rozbalia šípkou vpravo hore.

## Štruktúra

| Súbor | Obsah |
| --- | --- |
| `index.html`, `style.css` | stránka a vzhľad |
| `js/world.js` | mapa, terén, počasie, definície lanoviek a budov |
| `js/sim.js` | simulácia hostí, radov, ekonomiky a dňa |
| `js/events.js` | udalosti, možnosti a ich následky |
| `js/staff.js` | zamestnanci, mzdy a skúsenosti |
| `js/undo.js` | krok späť |
| `js/village.js` | rast dediny podľa reputácie |
| `js/summer.js` | letná prevádzka, letní hostia a udalosti |
| `js/projects.js` | veľké projekty: etapy, podmienky, účinky a hostia na druhom vrchole |
| `js/stats.js` | ročný prehľad: údaje po sezónach a grafy |
| `js/rival.js` | konkurenčné stredisko a podiel na trhu |
| `js/scenario.js` | scenáre, úlohy a výsledky |
| `js/laviny.js` | lavínové nebezpečenstvo, uzávery a zábrany |
| `js/jazda.js` | vlastná jazda: trať s bránkami, pohyb na lyžiach, časy a záznam najlepšej jazdy |
| `js/park.js` | snowpark: prekážky, jazdci, údržba, skoky a triky vo vlastnej jazde |
| `js/sneh.js` | výhľad snehu: kedy sa svah zavrie a kam postaviť snežné delo |
| `js/medaily.js` | tri úlohy pre každú horu a získané medaily |
| `js/save.js` | uložené hry, prenos a kontrola cudzích súborov |
| `js/mobile.js` | rozloženie pre telefón: vysúvacie karty a stavanie prstom |
| `js/guide.js` | návod pre nových hráčov |
| `js/audio.js`, `zvuk/` | prehrávanie zvukov a nahrávky |
| `js/tech.js` | skutočné názvy a údaje o technike |
| `js/render.js` | 2D kreslenie a podklad pre 3D |
| `js/efekty.js` | obloha, veľhory na obzore, zatienenie, žiara a farby hotového obrazu |
| `js/render3d.js` | 3D scéna |
| `js/hory.js` | výber hory pri novej hre a jej obrázok |
| `js/ui.js` | panely, karty a ovládanie |

## Zdroj zvukov

Nahrávky v priečinku `zvuk/` sú voľné dielo. Pochádzajú od National Park Service (USA) a pre hru sú skrátené a upravené.

| Súbor | Pôvodná nahrávka |
| --- | --- |
| `vietor.mp3` | [Lower Geyser Basin (Strong Wind)](https://www.nps.gov/yell/learn/photosmultimedia/sounds-soundscapes.htm), Yellowstone, NPS / Peter Comley |
| `fujavica.mp3` | tá istá nahrávka spolu s [Wind on Peale Island](https://www.nps.gov/yell/learn/photosmultimedia/sounds-soundscapes.htm), Yellowstone, NPS & MSU Acoustic Atlas / Jennifer Jerrett |
| `dazd.mp3` | [Rain](https://www.nps.gov/subjects/sound/sounds-rain.htm), Devils Postpile, NPS |
| `ratrak.mp3` | [Rotary Snowplow](https://www.nps.gov/subjects/sound/sounds-snowplow.htm), NPS |
