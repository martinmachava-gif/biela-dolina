'use strict';
/* Biela dolina – technika: skutočné názvy, parametre a opisy zariadení.
   Čísla v `rows` opisujú skutočnú predlohu, nie zmenšenú prevádzku v hre. */

const TECH = {
  piste: {
    name: 'Zjazdovka', full: 'Zjazdová lyžiarska trať', cls: 'upravovaná a značená trať',
    rows: [
      ['Modrá', 'ľahká, sklon do 25 %'],
      ['Červená', 'stredne ťažká, sklon do 40 %'],
      ['Čierna', 'ťažká, sklon nad 40 %'],
      ['Sklon 100 %', 'uhol 45°']
    ],
    info: [
      'Farba hovorí o náročnosti a tá sa určuje najmä z pozdĺžneho sklonu. V alpských krajinách platí hranica 25 % pre modré a 40 % pre červené trate; touto stupnicou sa riadi aj hra. Sklon v percentách udáva, o koľko metrov trať klesne na sto metroch vodorovnej dĺžky.',
      'Prevádzkovateľ trať značí tyčami po okrajoch, pred otvorením ju upraví a zabezpečí prekážky: podpery lanoviek a snežné delá obloží matracmi, nad zrázmi natiahne siete. Na Slovensku to upravuje norma STN 01 8027 o označovaní a zabezpečovaní lyžiarskych tratí.'
    ],
    game: 'Sklon a nadmorskú výšku každého dielu ukáže bublina pri kurzore. Zjazdovka sa otvorí od ' + MIN_SNOW + ' cm snehu.'
  },
  vlek: {
    full: 'Lyžiarsky vlek s tanierovými unášačmi', cls: 'vlek s vysokým vedením lana',
    v: 2.8, q: 720, seats: 1, unit: 'unášačov',
    rows: [
      ['Dopravná rýchlosť', 'do 3 m/s'],
      ['Prepravná kapacita', '600 až 900 osôb za hodinu'],
      ['Unášač', 'tanier na teleskopickej tyči, 1 osoba'],
      ['Dĺžka trate', 'zvyčajne 300 až 1 200 m']
    ],
    info: [
      'Lyžiar ostáva stáť na lyžiach a obežné lano ho ťahá hore po upravenej stope. Tanier si vloží medzi nohy, nesadá si naň; teleskopická tyč s pružinou stlmí trhnutie pri rozjazde.',
      'Vlek je lacný na stavbu aj prevádzku a vietor mu neprekáža. Zaberá však pás svahu, dlhá jazda unaví nohy a začiatočníci či snoubordisti z neho často vypadnú.',
      'Na Slovensku vleky od roku 1975 vyrábala v licencii francúzskej firmy Poma kežmarská Tatrapoma, od roku 2010 pod menom Tatralift.'
    ]
  },
  sedacka: {
    full: 'Štvormiestna sedačková lanovka s pevným uchytením', code: '4-CLF', cls: 'jednolanová obežná lanovka',
    v: 2.5, q: 2000, seats: 4, unit: 'sedačiek',
    rows: [
      ['Dopravná rýchlosť', 'do 2,6 m/s'],
      ['Prepravná kapacita', 'do 2 400 osôb za hodinu'],
      ['Vozeň', 'sedačka pre 4 osoby s bezpečnostnou zábranou'],
      ['Nástup', 'za jazdy, často z rozbehového pásu'],
      ['Dĺžka trate', 'zvyčajne do 2 km']
    ],
    info: [
      'Sedačky sú na lane prichytené natrvalo, takže stanicou prechádzajú rovnakou rýchlosťou, akou idú po trati. Preto lanovka nemôže jazdiť rýchlo: nastupuje sa za jazdy. Rozbehový pás v nástupisku lyžiara rozbehne a nástup zjemní.',
      'Oproti odpojiteľným lanovkám má jednoduché stanice a nižšiu cenu. Lano napína hydraulický valec, aby sa pri zmene zaťaženia a teploty neprevísalo. Pri výpadku prúdu dovezie ľudí do stanice núdzový naftový pohon.',
      'Označenie 4-CLF znamená štyri miesta, sedačková lanovka (chairlift), pevné uchytenie (fixed).'
    ]
  },
  kabinka: {
    full: 'Osemmiestna kabínková lanovka', code: '8-MGD', cls: 'jednolanová obežná lanovka s odpojiteľným uchytením',
    v: 6, q: 2400, seats: 8, unit: 'kabín',
    rows: [
      ['Dopravná rýchlosť', 'do 6 m/s'],
      ['Prepravná kapacita', '2 000 až 2 800 osôb za hodinu'],
      ['Vozeň', 'kabína pre 8 sediacich osôb'],
      ['V stanici', 'kabína sa odpojí z lana a spomalí na krok'],
      ['Dĺžka trate', 'aj niekoľko kilometrov']
    ],
    info: [
      'Jedno obiehajúce lano kabíny nesie aj ťahá. V stanici sa svorka kabíny z lana odpojí, kabínu preberú pneumatikové dopravníky, spomalia ju na rýchlosť chôdze a dvere sa otvoria. Pri odchode ju dopravníky rozbehnú na rýchlosť lana a svorka sa znova zovrie.',
      'Vďaka tomu sa nastupuje pohodlne a na trati sa jazdí viac než dvakrát rýchlejšie než na pevnej sedačke. Kabíny chránia pred vetrom a mrazom a odvezú aj peších. Slabinou je bočný vietor: pri silných nárazoch sa prevádzka zastavuje.',
      'Označenie 8-MGD znamená osem miest, jednolanová kabínková lanovka (monocable gondola), odpojiteľné uchytenie (detachable). Najväčšími výrobcami sú rakúsky Doppelmayr a juhotirolský Leitner.'
    ]
  },
  modern: {
    name: 'Modernizácia lanoviek', full: 'Modernizácia lanoviek', cls: 'výmena a doplnenie častí staršej lanovky',
    rows: [
      ['Vlek s kotvami', '2 osoby na unášač, okolo 1 200 osôb za hodinu'],
      ['Pevná sedačka', 'do 2,6 m/s, s rozbehovým pásom o niečo viac'],
      ['Odpojiteľná sedačka', 'okolo 5 m/s'],
      ['Priamy pohon', 'motor bez prevodovky']
    ],
    info: [
      'Pri pevnej sedačke rýchlosť obmedzuje nástup. Odpojiteľné uchytenie to obchádza: svorka sa v stanici z lana uvoľní, sedačka spomalí na krok a potom sa znova rozbehne. V skutočnosti sa kvôli tomu zvyčajne stavia celá nová lanovka v tej istej trase; hra to zjednodušuje na prestavbu.',
      'Priehľadný kryt, po anglicky bubble, si lyžiari stiahnu pred seba ako štít. Vyhrievanie sedadiel dostáva prúd počas prejazdu stanicou. Oboje sa montuje najmä na odpojiteľné sedačky, lebo tie stanicou idú pomaly.',
      'Bežný pohon má rýchlobežný motor a prevodovku. Priamy pohon používa veľký pomalobežný motor priamo na osi lanového kotúča, je tichší a nepotrebuje prevodový olej. Leitner ho predáva pod menom DirectDrive, vlastné riešenie má aj Doppelmayr.',
      'Pri vlekoch pomáha frekvenčný menič, ktorý plynulo riadi otáčky motora. Kotva v tvare obráteného T ťahá naraz dvoch lyžiarov, zjazd s ňou však vyžaduje trochu cviku.'
    ],
    game: 'Vylepšenia sa objednávajú v karte lanovky. Menšie zvládnu montéri cez noc, pri veľkej prestavbe lanovka niekoľko dní stojí. Čo sa objedná na konci sezóny, dokončí sa v lete.'
  },
  delo: {
    full: 'Vrtuľové snežné delo', cls: 'technické zasnežovanie',
    rows: [
      ['Štart výroby', 'vlhká teplota okolo −2,5 °C'],
      ['Z 1 m³ vody', 'asi 2 až 2,5 m³ snehu'],
      ['Spotreba energie', '1 až 2 kWh na m³ snehu'],
      ['Suroviny', 'len voda a vzduch']
    ],
    info: [
      'Dýzy rozprášia vodu na jemné kvapky, nukleátory k nim primiešajú stlačený vzduch so zárodkami ľadu a ventilátor zmes vyfúkne desiatky metrov ďaleko. Kým kvapky dopadnú, zamrznú.',
      'Rozhoduje vlhká teplota, teda teplota vzduchu opravená o vlhkosť. V suchom vzduchu sa dá snežiť už okolo nuly, vo vlhkom až pri silnejšom mraze. Čím je chladnejšie, tým viac vody delo premení na sneh.',
      'Technický sneh je hustejší než prírodný, a preto na svahu vydrží dlhšie. Vodu privádza potrubie zo zásobnej nádrže, tlak dodáva čerpacia stanica.'
    ],
    game: 'V hre jedna stavba zastupuje celú vetvu zasnežovania s niekoľkými delami. Do −2 °C stojí, od −2 °C pridá 7 cm za noc, od −5 °C 10 cm a od −8 °C 13 cm.'
  },
  snowpark: {
    full: 'Snowpark', cls: 'skoky, boxy a zábradlia z upraveného snehu',
    rows: [
      ['Veľkosť skokov', 'od S po XL, podľa dĺžky preletu'],
      ['Prelet', 'začiatočnícke do 5 m, veľké aj 20 m'],
      ['Tvar', 'nájazd, odraz, stôl a dopad v sklone svahu'],
      ['Úprava', 'ratrak s naklápacou radlicou a hrable']
    ],
    info: [
      'Skok má štyri časti: nájazd, na ktorom jazdec naberie rýchlosť, odraz, rovný stôl a šikmý dopad. Bezpečný je vtedy, keď jazdec doletí až na dopad. Kto ide pomaly, padne na stôl, kto prirýchlo, preletí na rovinu.',
      'Najviac snehu spotrebuje stavba na začiatku sezóny, preto parky vznikajú s pomocou technického snehu. O tvar sa potom starajú ľudia s hrabľami, ktorým sa hovorí shaperi, a najväčšie kusy formuje ratrak.',
      'V parku platia vlastné pravidlá: najprv si ho prejsť, začať na najmenších prekážkach, z dopadu hneď odísť a pred jazdou dať znamenie ostatným.'
    ],
    game: 'V hre park stojí na dieloch zjazdovky a má tri veľkosti. Stav prekážok kazia jazdy, sneženie aj odmäk a nočná úprava ho vracia. V rozbitom parku je úrazov mnohonásobne viac. Na väčšie skoky treba hrubší sneh.'
  },
  zabrana: {
    full: 'Snehové mosty', cls: 'trvalá protilavínová ochrana v odtrhovom pásme',
    rows: [
      ['Kde stoja', 'svahy so sklonom asi 30 až 50 stupňov'],
      ['Výška', 'bežne 2 až 5 m, podľa najvyššej snehovej pokrývky'],
      ['Materiál', 'oceľové nosníky zakotvené do skaly, inde pružné siete'],
      ['Iná ochrana', 'odstrel, usmerňovacie hrádze, les']
    ],
    info: [
      'Mosty stoja v radoch naprieč svahom priamo tam, kde by sa lavína odtrhla. Snehovú vrstvu podopierajú, takže sa nezačne kĺzať, a prípadný malý zosuv zastavia skôr, než naberie rýchlosť.',
      'Nebezpečenstvo sa v Európe udáva v piatich stupňoch: malé, mierne, zvýšené, veľké a veľmi veľké. Najviac nehôd sa stáva pri treťom stupni, lebo ho ľudia podceňujú.',
      'Kde sa zábrany neoplatia, sneh sa uvoľňuje riadene: ručne odpálenou náložou, z vrtuľníka alebo zo stožiarov, ktoré odpália zmes plynov na diaľku. Svah je vtedy vždy zavretý.'
    ],
    game: 'V hre jedna stavba zastupuje niekoľko radov mostov a v dosahu takmer odstráni riziko odtrhnutia. Napätie v snehu rastie po každom snežení, najviac po fujavici, a za pár dní bez snehu opadne.'
  },
  svetlo: {
    full: 'Osvetľovací stožiar', cls: 'umelé osvetlenie zjazdovky',
    rows: [
      ['Svietidlá', 'LED reflektory, staršie halogenidové výbojky'],
      ['Umiestnenie', 'po okraji zjazdovky, svetlo v smere jazdy']
    ],
    info: [
      'Stožiare stoja po okraji zjazdovky a svietia šikmo v smere jazdy, aby lyžiara neoslňovali a aby tiene zvýraznili nerovnosti snehu.',
      'LED reflektory sa rozsvietia okamžite a majú výrazne nižšiu spotrebu než staršie výbojky, ktoré nabiehajú niekoľko minút. Večer mrzne, takže sneh je tvrdší a rýchlejší než cez deň.'
    ],
    game: 'V hre jedna stavba zastupuje rad stožiarov. Osvetlená musí byť celá trasa od hornej stanice až dolu.'
  },
  ratrak: {
    full: 'Snežné pásové vozidlo', cls: 'stroj na úpravu zjazdoviek',
    rows: [
      ['Pohon', 'naftový motor s výkonom stoviek kW'],
      ['Vpredu', 'radlica nastaviteľná do všetkých smerov'],
      ['Vzadu', 'snežná fréza s finišerom'],
      ['Na strmé svahy', 'navijak s lanom ukotveným nad svahom']
    ],
    info: [
      'Predná radlica rozhŕňa sneh a zarovnáva hrby, široké pásy ho zhutnia a zadná fréza ho rozdrví a premieša. Finišer za frézou vytlačí do povrchu jemné ryhy, známy manšester.',
      'Upravuje sa večer po zatvorení alebo v noci, aby mal sneh pár hodín na premrznutie. Čerstvo upravený mäkký svah by lyžiari rozbili za hodinu. Na strmých zjazdovkách sa stroj istí lanom navijaka, ktoré ho pomáha ťahať hore a brzdiť dolu.',
      'Novšie stroje merajú cez satelitnú navigáciu hrúbku snehu pod pásmi, takže vodič vie, kam sneh presunúť. Vyrábajú ich najmä nemecký Kässbohrer pod značkou PistenBully a taliansky Prinoth. Slovo ratrak zľudovelo zo staršej značky Ratrac.'
    ]
  },
  pozicovna: {
    full: 'Požičovňa a servis lyží', cls: 'výpožička výstroja',
    rows: [
      ['Nastavenie viazania', 'podľa normy ISO 11088'],
      ['Vypínacia sila', 'hodnota Z'],
      ['Servis', 'brúsenie hrán, oprava sklznice, voskovanie']
    ],
    info: [
      'Obsluha zmeria chodidlo, vyberie lyže podľa výšky a zdatnosti a nastaví viazanie. Vypínacia sila, hodnota Z, sa určuje z hmotnosti, výšky, veku, dĺžky podrážky a štýlu jazdy. Pri páde má viazanie povoliť skôr, než sa poraní koleno.',
      'Po vrátení sa lyžiarky sušia a dezinfikujú. Hrany lyží sa pravidelne brúsia a sklznica voskuje, inak lyža na tvrdom snehu nedrží a na mokrom nekĺže.'
    ]
  },
  skola: {
    full: 'Lyžiarska škola s cvičnou lúkou', cls: 'výučba lyžovania',
    rows: [
      ['Postup výučby', 'pluh, oblúky v pluhu, paralelné oblúky'],
      ['Pomôcky', 'pojazdný koberec, slalomové figúrky']
    ],
    info: [
      'Začiatočníci sa učia na miernom cvičnom svahu mimo hlavných zjazdoviek. Hore ich vyvezie pojazdný koberec, pás v úrovni snehu, na ktorý sa dá postaviť aj s lyžami.',
      'Výučba postupuje od brzdenia v pluhu cez oblúky v pluhu k paralelným oblúkom. Deti sa učia hrou medzi figúrkami a bránkami.'
    ]
  },
  parkovisko: {
    full: 'Záchytné parkovisko', cls: 'doprava hostí',
    rows: [['Obsadenosť auta', 'v priemere dvaja až traja lyžiari']],
    info: [
      'Väčšina jednodňových hostí prichádza autom, a tak návštevnosť strediska často neobmedzujú lanovky, ale počet parkovacích miest. Veľké strediská preto dopĺňajú parkoviská skibusmi z údolia.'
    ]
  },
  hotel: {
    full: 'Horský hotel', cls: 'ubytovanie pri zjazdovke',
    rows: [['Lyžiareň', 'vyhrievané sušiče lyžiarok']],
    info: [
      'Ubytovaní hostia stredisku vyrovnávajú výkyvy: lyžujú aj v týždni a za horšieho počasia, keď jednodňoví návštevníci ostanú doma. Stredisko, kde sa dá na lyžiach prísť až k dverám, sa označuje ski-in, ski-out.'
    ]
  },
  bufet: {
    full: 'Bufet pri zjazdovke', cls: 'rýchle občerstvenie',
    rows: [],
    info: ['Stánok s okienkom a pár stolmi na snehu. Predáva sa čaj, polievka, párky a hranolky; hosť sa zdrží štvrť hodiny a ide ďalej lyžovať.']
  },
  koliba: {
    full: 'Zrubová koliba', cls: 'reštaurácia s obsluhou',
    rows: [],
    info: ['Drevená reštaurácia v štýle pastierskych salašov. Na lístku bývajú bryndzové halušky, kapustnica a pirohy. Hosť si sadne, zohreje sa a minie viac než v bufete.']
  },
  bikepark: {
    full: 'Bikepark s požičovňou', cls: 'letné trate pre horské bicykle',
    rows: [
      ['Náročnosť tratí', 'modrá, červená, čierna ako na zjazdovkách'],
      ['Bicykel', 'celoodpružený, na zjazd so zdvihom okolo 200 mm'],
      ['Povinná výbava', 'prilba, na ťažších tratiach aj chrániče']
    ],
    info: [
      'Cyklista sa vyvezie lanovkou a dolu jazdí po trati s klopenými zákrutami, vlnami a skokmi. Bicykel visí na držiaku na sedačke alebo sa zmestí do kabínky.',
      'Hladké trate stavané strojom sa označujú ako flow, prírodné s koreňmi a kameňmi ako technické. Dážď trate vymýva, preto sa počas leta priebežne opravujú.'
    ],
    game: 'V hre jazdia cyklisti po tvojich zjazdovkách. Viac ich príde, keď máš otvorené modré, červené aj čierne diely.'
  },
  vyhliadka: {
    full: 'Drevená vyhliadková veža', cls: 'turistická atrakcia',
    rows: [
      ['Konštrukcia', 'lepené smrekové hranoly a oceľové spoje'],
      ['Prístup', 'schodisko, novšie veže aj bezbariérová rampa']
    ],
    info: [
      'Vyhliadkové veže a chodníky v korunách stromov patria k hlavným letným lákadlám horských stredísk. Lanovka k nim privezie aj ľudí, ktorí by na hrebeň nevyšli pešo.',
      'Plošina býva nad vrcholmi stromov, aby výhľad po rokoch nezarástol. Pri búrke sa veža zatvára, lebo ako najvyšší bod na hrebeni priťahuje blesky.'
    ]
  },
  lanpark: {
    full: 'Lanové centrum', cls: 'lezecké prekážky v korunách',
    rows: [
      ['Istenie', 'sedací úväz a dve karabíny alebo priebežný vozík'],
      ['Trate', 'odstupňované podľa výšky a veku']
    ],
    info: [
      'Návštevník prechádza medzi plošinami po lávkach, sieťach a hojdajúcich sa kladách, na konci sa zvezie na kladke. Celý čas je pripnutý k istiacemu lanu.',
      'Pri priebežnom istení sa karabína po celej trati neodopína, takže ju bezpečne zvládnu aj deti. Laná a istenie sa pravidelne kontrolujú.'
    ]
  }
};

const TECH_ORDER = ['piste', 'vlek', 'sedacka', 'kabinka', 'modern', 'delo', 'ratrak', 'svetlo', 'snowpark', 'zabrana', 'pozicovna', 'skola', 'parkovisko', 'hotel', 'bufet', 'koliba', 'bikepark', 'vyhliadka', 'lanpark'];
const techName = k => (LIFT_TYPES[k] || BUILDINGS[k] || TECH[k]).name;

/* Skutočná predloha lanovky aj s tým, čo sa na nej zmodernizovalo. */
function liftSpec(l) {
  const o = Object.assign({}, TECH[l.type]), has = k => liftHas(l, k);
  if (has('menic')) { o.v = 3.2; o.q = 820; }
  if (has('kotvy')) { o.full = 'Lyžiarsky vlek s dvojmiestnymi kotvami'; o.seats = 2; o.q = has('menic') ? 1300 : 1150; o.unit = 'kotiev';
    o.rows = [['Dopravná rýchlosť', 'okolo 3 m/s'], ['Prepravná kapacita', 'okolo 1 200 osôb za hodinu'], ['Unášač', 'kotva v tvare obráteného T, 2 osoby']];
    o.info = [TECH.vlek.info[1], TECH.modern.info[3]];
  }
  if (has('pas')) { o.v = 2.6; o.q = 2400; }
  if (has('odpoj')) {
    o.full = 'Štvormiestna odpojiteľná sedačková lanovka'; o.code = has('kryt') ? '4-CLD-B' : '4-CLD'; o.cls = 'jednolanová obežná lanovka s odpojiteľným uchytením';
    o.v = 5; o.q = 2400;
    o.rows = [['Dopravná rýchlosť', 'okolo 5 m/s'], ['Prepravná kapacita', 'do 2 400 osôb za hodinu'], ['Vozeň', 'sedačka pre 4 osoby ' + (has('kryt') ? 's priehľadným krytom' : 's bezpečnostnou zábranou')], ['V stanici', 'sedačka sa odpojí z lana a spomalí na krok']];
    o.info = TECH.modern.info.slice(0, 2);
  }
  if (has('kabiny')) o.q = 2800;
  return o;
}

/* Technické údaje konkrétnej lanovky, prepočítané na skutočnú predlohu. */
function liftTech(l) {
  const Tc = liftSpec(l), tiles = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
  const horiz = tiles * TILE_M, lo = elevM(idx(l.x1, l.y1)), hi = elevM(idx(l.x2, l.y2)), dh = Math.max(0, hi - lo);
  const len = Math.hypot(horiz, dh);
  const gap = Tc.seats * 3600 / Tc.q;                                    // sekundy medzi vozňami
  const kw = Tc.q / 3600 * 80 * 9.81 * dh / 1000 / 0.85 + len * 0.02;    // zdvih ľudí + trenie
  return {
    len: Math.round(len), lo, hi, dh,
    slope: Math.round(dh / horiz * 100),
    ride: len / Tc.v / 60,
    units: Math.max(2, Math.round(2 * len / (Tc.v * gap))),
    towers: Math.max(2, Math.round(tiles / 2.3)) - 1,
    kw: Math.max(15, Math.round(kw / 5) * 5)
  };
}
