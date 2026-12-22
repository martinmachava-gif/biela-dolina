'use strict';
/* Biela dolina: udalosti. Raz za pár dní sa v stredisku niečo stane a hráč rozhodne, čo s tým.
   Stav je v S.ev: plán dnešnej udalosti, bežiace účinky (mods) a veci, ktoré sa vyhodnotia večer (due).
   Dni sú číslované cez všetky sezóny, preto sa pri opätovnom načítaní hry nič nezdvojí. */

const EV_GAP = [3, 5];                 // koľko dní prejde medzi udalosťami
const EV_REPEAT = 14;                  // tá istá udalosť sa skôr nezopakuje
const blankEvents = () => ({ next: 4, plan: null, last: {}, mods: [], due: [], n: 0 });

const evDay = () => (S.season - 1) * SEASON_DAYS + (S.off || 0) + S.day;
const evOn = m => { const d = evDay(); return d >= m.from && d <= m.to && !(m.tc && d === m.to && S.clock >= m.tc); };
/* Súčin bežiacich účinkov daného druhu: vis = návštevnosť, liftCost = prevádzka lanoviek, risk = poruchy. */
const evMod = k => S.ev.mods.reduce((a, m) => (m.k === k && evOn(m) ? a * m.v : a), 1);
const evAdd = (k, v, first, days, t, tc) => S.ev.mods.push({ k, v, from: evDay() + first, to: evDay() + first + days - 1, t, tc: tc || 0 });
const evLater = (id, inDays, p) => S.ev.due.push({ id, day: evDay() + inDays, p: p || {} });
const evRep = v => { S.rep = clamp(S.rep + (v < 0 ? v * (1 - 0.06 * crew('zachranar')) : v), 0, 100); };
/* Lavínová uzávera platí pre čierne diely. */
let evBlack = false;
const evShut = i => evBlack && diff[i] === 2;

/* Sumy sa odvíjajú od bežného denného príjmu, aby mali váhu v malom aj veľkom stredisku. */
function evBase() {
  const h = S.hist.filter(d => d.vis > 0 && (d.d >= 1000) === !!S.su).slice(-6);      // leto sa meria letom a zima zimou
  return clamp(h.length ? h.reduce((a, d) => a + d.inc, 0) / h.length : 1200, 900, 40000);
}
const evSum = k => { const v = evBase() * k; return v < 1000 ? Math.max(100, Math.round(v / 50) * 50) : Math.round(v / 100) * 100; };
const evWho = s => (s && typeof guestName === 'function' ? guestName(s) + ' z ' + guestTown(s) : 'Jeden z hostí');
const evAll = (k, v) => { for (const s of skiers) if (s.st !== 'gone') mood(s, k, v); };
const evDays = n => n + (n === 1 ? ' deň' : n < 5 ? ' dni' : ' dní');
const evFoods = () => S.buildings.filter(b => BUILDINGS[b.type].cap && !b.off);
const evForecast = k => (k <= 0 ? S.weather : S.fc && S.fc[k - 1]) || S.weather;
const evWeather = k => { const w = evForecast(k); return WEATHER[w.type].n.toLowerCase() + ', ' + (w.temp < 0 ? '−' : '') + Math.abs(w.temp) + ' °C'; };

/* Zastaví všetky jazdiace lanovky na daný počet minút. */
function evStopLifts(min) {
  for (const l of S.lifts) {
    if (!l.open || !l._acc) continue;
    l._broken = Math.max(l._broken, min); l._out = true;
    for (const s of l._queue.splice(0)) atNodeNear(s);
  }
  staticDirty = true; panelDirty = true;
}
/* Prevádzku zavrie na jeden celý deň; večer sa sama otvorí. */
function evLockFood(b, inDays, days, why) {
  if (inDays === 0) { setBuildingOpen(b, false); b.lock = why; } else evLater('lock', inDays - 1, { b: b.id, why });
  evLater('unlock', inDays + days - 1, { b: b.id });
}

/* ---------- Zoznam udalostí ----------
   w = váha, ok = kedy môže nastať, at = čas od–do, make = údaje, opts = možnosti.
   Možnosť: t nápis, d čo spraví, c cena (zaplatí sa sama), go vráti výsledok. */
const EVENTS = {
  lavina: {
    t: 'Lavínové nebezpečenstvo', w: 1.6, at: [500, 530],
    ok: () => RS.by[2] >= 4 && S.snow > 45 && (S.weather.snowfall >= 8 || S.weather.temp > 1 || S.weather.type === 'blizzard'),
    make() {
      const acc = S.lifts.filter(l => l._acc).map(l => l.id);
      evBlack = true; rebuildNav();
      const cut = S.lifts.filter(l => acc.includes(l.id) && !l._acc).map(l => l.name);
      evBlack = false; rebuildNav();
      return { cut, blast: evSum(0.35), fine: evSum(1.2) };
    },
    text: p => 'Horská služba hlási tretí stupeň. Nad čiernymi zjazdovkami drží vrstva snehu, ktorá sa môže odtrhnúť.' + (p.cut.length ? ' Bez čiernych zjazdoviek sa hostia nedostanú na: ' + p.cut.join(', ') + '.' : ''),
    opts: p => [
      { t: 'Zavrieť čierne zjazdovky', d: 'Dnes a zajtra. Bezpečné a zadarmo, experti však budú frflať.', go() { evAdd('black', 1, 0, 2, 'Čierne zjazdovky sú zavreté pre lavíny'); for (const s of skiers) if (s.skill === 2) mood(s, 'event', -4); return 'Na čiernych zjazdovkách visia zákazy. Pozajtra ráno ich otvoríš.'; } },
      { t: 'Odstreliť lavínu', d: 'Čierne zjazdovky budú zavreté len do 11:00.', c: p.blast, go() { evAdd('black', 1, 0, 1, 'Odstrel lavíny do 11:00', 660); return 'O jedenástej sa svah otvorí a bude bezpečný.'; } },
      { t: 'Nechať otvorené', d: 'Riskneš to. Asi v jednom prípade zo štyroch lavína spadne.', go() {
        if (Math.random() < 0.27) { addExp('event', p.fine); evRep(-7); evAll('event', -8); evAdd('black', 1, 0, 3, 'Čierne zjazdovky zavrela horská služba'); return 'Lavína zasypala okraj zjazdovky. Nikto sa vážne nezranil, no úrad ti dal pokutu ' + fmt(p.fine) + ', svah je na tri dni zavretý a píše sa o tom v novinách.'; }
        return 'Svah vydržal a experti si užili prašan. Tentoraz to vyšlo.';
      } }
    ]
  },
  uraz: {
    t: 'Úraz na svahu', w: 1.3, at: [600, 860],
    ok: () => skiers.filter(s => s.st === 'ski').length >= 4 || S.clock < 560,
    make() { const a = skiers.filter(s => s.st === 'ski'), s = a[Math.floor(Math.random() * a.length)]; return { who: evWho(s), heli: evSum(0.3), nets: evSum(0.55) }; },
    text: p => p.who + ' leží pri kraji zjazdovky a nemôže sa postaviť na nohu. Okolo sa zbiehajú ďalší lyžiari.',
    opts: p => [
      { t: 'Zavolať vrtuľník', d: 'Najrýchlejšia pomoc. Ľudia si zapamätajú, že sa o hostí staráš.', c: p.heli, go() { evRep(2); evAll('event', 2); return 'Vrtuľník bol na mieste o desať minút. Hostia tlieskali.'; } },
      { t: 'Zviezť na saniach', d: 'Zvládne to tvoja hliadka a je to zadarmo. ' + (crew('zachranar') >= 3 ? 'Skúsená horská služba sa zdrží len málokedy.' : 'Občas to trvá pridlho.'), go() { if (Math.random() < 0.35 * Math.max(0.15, 1 - 0.16 * crew('zachranar'))) { evRep(-2.5); evAll('event', -3); return 'Hliadka sa na svahu zdržala a čakanie v mraze všetko zhoršilo. Rodina napísala sťažnosť.'; } return 'Hliadka prišla rýchlo a v dedine už čakala sanitka.'; } },
      { t: 'Sane a ochranné siete', d: 'Hliadka pomôže a ty dáš na kraj zjazdoviek siete. Do konca sezóny bude úrazov výrazne menej.', c: p.nets, go() { S.ev.safe = S.season; evRep(1); return 'Siete sú natiahnuté. Rodiny s deťmi si to všimli.'; } }
    ]
  },
  zajazd: {
    t: 'Školský zájazd', w: 1.4, at: [540, 800],
    ok: () => RS.by[0] >= 5 && S.day < SEASON_DAYS - 4 && (S.today.expected || 0) >= 30,
    make: () => ({ n: clamp(Math.round((S.today.expected || 60) * 0.4 / 5) * 5, 20, 90), pr: Math.max(3, Math.round(S.price * 0.5)), s: RS.schools > 0 }),
    text: p => 'Volá riaditeľka základnej školy. Zajtra by prišla s ' + p.n + ' deťmi a pýta sa na zľavu. Na zajtra hlásia: ' + evWeather(1) + '.',
    opts: p => [
      { t: 'Vziať ich za polovicu', d: p.n + ' detí po ' + fmt(p.pr) + '. Sú to začiatočníci, potrebujú modré zjazdovky a predĺžia rady.', go() { evAdd('group', p.n, 1, 1, 'Príde školský zájazd: ' + p.n + ' detí'); S.ev.mods[S.ev.mods.length - 1].pr = p.pr; return 'Autobusy dorazia zajtra ráno.'; } },
      p.s ? { t: 'Aj s inštruktormi', d: 'K zľave pridáš výcvik v lyžiarskej škole za ' + fmt(9) + ' na dieťa. Odídu spokojnejšie.', c: evSum(0.12), go() { evAdd('group', p.n, 1, 1, 'Príde školský zájazd s výcvikom: ' + p.n + ' detí'); const m = S.ev.mods[S.ev.mods.length - 1]; m.pr = p.pr + 9; m.happy = 14; return 'Inštruktori sa tešia. Autobusy dorazia zajtra ráno.'; } } : null,
      { t: 'Odmietnuť', d: 'Na svahu ostane viac miesta pre ostatných.', go: () => 'Riaditeľka poďakovala a zavolala inam.' }
    ]
  },
  novinar: {
    t: 'V stredisku je novinárka', w: 1.1, at: [520, 580], ok: () => (S.today.expected || 0) >= 30,
    make: () => ({ c: evSum(0.2) }),
    text: () => 'Redaktorka cestovateľského magazínu si práve kúpila skipas. Večer napíše, ako sa jej u teba páčilo. Rozhodne spokojnosť dnešných hostí.',
    opts: p => [
      { t: 'Venovať sa jej', d: 'Obed, sprievod a skipas zadarmo. O stredisku sa bude písať viac, v dobrom aj v zlom.', c: p.c, go() { evLater('clanok', 0, { k: 1 }); return 'Redaktorka si robí poznámky. Článok vyjde večer.'; } },
      { t: 'Nechať ju lyžovať', d: 'Napíše krátku správu.', go() { evLater('clanok', 0, { k: 0.45 }); return 'Zaradila sa do radu ako každý iný. Správa vyjde večer.'; } }
    ]
  },
  prud: {
    t: 'Výpadok prúdu', w: 1, at: [590, 800], ok: () => S.lifts.some(l => l._acc),
    make: () => ({ gen: evSum(0.3), back: Math.max(100, Math.round(skiers.length * S.price * 0.3 / 50) * 50), m: Math.round(70 + Math.random() * 60) }),
    text: () => 'Celá dolina je bez elektriny a lanovky stoja. Energetici hovoria, že to potrvá jednu až dve hodiny.',
    opts: p => [
      { t: 'Požičať agregát', d: 'Lanovky pôjdu znova asi o 15 minút.', c: p.gen, go() { evStopLifts(15); return 'Agregát z hasičskej zbrojnice už hučí.'; } },
      { t: 'Vrátiť časť skipasu', d: 'Lanovky budú stáť, no hostia dostanú späť tretinu ceny.', c: p.back, go() { evStopLifts(p.m); evAll('event', 10); evRep(1); return 'Hostia si sadli na slnko a sú prekvapene pokojní. Prúd sa vráti okolo ' + evClock(S.clock + p.m) + '.'; } },
      { t: 'Počkať', d: 'Nič to nestojí, hostia však budú nahnevaní.', go() { evStopLifts(p.m); evAll('event', -7); return 'Pri staniciach sa šomre. Prúd sa vráti okolo ' + evClock(S.clock + p.m) + '.'; } }
    ]
  },
  preteky: {
    t: 'Preteky o pohár doliny', w: 1.3, at: [540, 800],
    ok: () => RS.by[1] + RS.by[2] >= 6 && S.day < SEASON_DAYS - 6 && (S.today.expected || 0) >= 50,
    make: () => ({ d: 3, big: evSum(0.7), small: evSum(0.25) }),
    text: p => 'Lyžiarsky zväz hľadá miesto na preteky o tri dni (' + dateStr(S.day + p.d) + '). Predpoveď: ' + evWeather(p.d) + '. Preteky pokazí fujavica, hmla, dážď aj neupravený svah.',
    opts: p => [
      { t: 'Usporiadať veľké preteky', d: 'Tribúna, časomiera a ceny. Príde asi o 40 % viac ľudí, ak majú kde zaparkovať. Keď všetko vyjde, zväz prispeje.', c: p.big, go() { evAdd('vis', 1.4, p.d, 1, 'Preteky o pohár doliny'); evLater('preteky', p.d, { k: 1, back: Math.round(p.big * 0.6 / 100) * 100 }); return 'Plagáty visia po celom kraji. Postaraj sa, aby bol svah upravený.'; } },
      { t: 'Malé klubové preteky', d: 'Pár bránok a guláš. Menej starostí, menší ohlas.', c: p.small, go() { evAdd('vis', 1.15, p.d, 1, 'Klubové preteky'); evLater('preteky', p.d, { k: 0.45, back: 0 }); return 'Klub sa teší, bránky si dovezie sám.'; } },
      { t: 'Odmietnuť', d: 'Bežná prevádzka bez rizika.', go: () => 'Preteky pôjdu do susednej doliny.' }
    ]
  },
  chladnicka: {
    t: 'Pokazená chladnička', w: 1, at: [530, 640], ok: () => evFoods().length > 0,
    make() { const f = evFoods(), b = f[Math.floor(Math.random() * f.length)]; return { b: b.id, n: typeof bName === 'function' ? bName(b) : BUILDINGS[b.type].name, c: evSum(b.type === 'koliba' ? 0.16 : 0.1), fine: evSum(0.5) }; },
    text: p => p.n + ' hlási, že v noci vypadla chladnička. Mäso vyzerá v poriadku, kuchár si však nie je istý.',
    opts: p => [
      { t: 'Vyhodiť a objednať nové', d: 'Zásoby prídu ešte pred obedom.', c: p.c, go: () => 'O hodinu bolo doplnené. Nikto si nič nevšimol.' },
      { t: 'Dnes nevariť', d: 'Prevádzka bude do večera zavretá, hostia pôjdu inam alebo ostanú hladní.', go() { const b = S.buildings.find(o => o.id === p.b); if (b) evLockFood(b, 0, 1, 'Dnes sa tu nevarí, chladnička je v oprave.'); return p.n + ' má dnes zavreté. Do večera bude chladnička opravená.'; } },
      { t: 'Predať to', d: 'Asi v jednom prípade z troch niekomu príde zle a hygiena prevádzku na dva dni zavrie.', go() {
        if (Math.random() < 0.34) { const b = S.buildings.find(o => o.id === p.b); addExp('event', p.fine); evRep(-5); evAll('event', -5); if (b) evLockFood(b, 0, 3, 'Prevádzku dočasne zavrela hygiena.'); return 'Popoludní bolo zle šiestim hosťom. Hygiena dala pokutu ' + fmt(p.fine) + ' a prevádzku zavrela.'; }
        return 'Guláš chutil a nikomu nič nebolo. Tentoraz.';
      } }
    ]
  },
  mzdy: {
    t: 'Obsluha lanoviek chce viac', w: 0.8, at: [500, 700], ok: () => S.lifts.filter(l => l.open).length >= 2 && S.day > 15 && S.day < SEASON_DAYS - 12 && S.ev.wage !== S.season,
    make: () => ({ one: Math.max(200, Math.round(fixedCosts().lifts * 0.9 / 100) * 100) }),
    text: () => 'Lanovkári prišli do kancelárie všetci naraz. Pracujú od svitania do tmy a v susednom stredisku vraj platia lepšie.',
    opts: p => [
      { t: 'Zvýšiť mzdy', d: 'Prevádzka lanoviek bude do konca sezóny o 6 % drahšia, no spokojní ľudia sa o ne lepšie starajú: porúch bude o tretinu menej.', go() { S.ev.wage = S.season; const n = SEASON_DAYS - S.day; evAdd('liftCost', 1.06, 0, n, 'Vyššie mzdy lanovkárov'); evAdd('risk', 0.67, 0, n, 'Menej porúch vďaka spokojnej obsluhe'); return 'Podali ste si ruky a ráno boli stanice odhrabané skôr než inokedy.'; } },
      { t: 'Dať jednorazovú odmenu', d: 'Na čas je pokoj.', c: p.one, go: () => 'Obálky potešili. Lanovkári sa vrátili do práce.' },
      { t: 'Odmietnuť', d: 'Nič neplatíš. Najbližšie štyri dni budú lanovky často stáť.', go() { evAdd('risk', 4, 1, 4, 'Nahnevaná obsluha: viac porúch'); return 'Odišli bez slova. Kontroly lanoviek budú pár dní len na papieri.'; } }
    ]
  },
  sused: {
    t: 'Susedné stredisko stojí', w: 1.1, at: [560, 860], ok: () => S.day < SEASON_DAYS - 4 && !S.today.closed,
    make: () => ({ bus: evSum(0.3) }),
    text: () => 'V susednej doline sa pokazila hlavná lanovka a dva dni nepôjde. Ich hostia hľadajú, kde by si zalyžovali.',
    opts: p => [
      { t: 'Poslať po nich autobus', d: 'Dva dni príde asi o 30 % viac ľudí, ak máš kde zaparkovať a lanovky to zvládnu.', c: p.bus, go() { evAdd('vis', 1.3, 1, 2, 'Hostia zo susednej doliny'); return 'Autobus začne jazdiť zajtra ráno.'; } },
      { t: 'Uznať ich skipasy', d: 'Prídu bez platenia za skipas, ale minú peniaze na jedlo a zlepšia ti povesť.', go() { const n = clamp(Math.round((S.today.expected || 60) * 0.2), 10, 80); evAdd('group', n, 1, 2, 'Hostia zo susednej doliny s vlastným skipasom'); const m = S.ev.mods[S.ev.mods.length - 1]; m.pr = 0; m.adult = 1; evRep(2.5); return 'Sused ti zavolal poďakovať. Prvých hostí čakaj zajtra.'; } },
      { t: 'Nechať to tak', d: 'Niektorí prídu aj sami.', go() { evAdd('vis', 1.08, 1, 2, 'Pár hostí zo susednej doliny'); return 'Zajtra uvidíš na parkovisku pár nových značiek.'; } }
    ]
  },
  strateny: {
    t: 'Hosť sa nevrátil', w: 1.6, at: [900, 950], ok: () => ['fog', 'blizzard', 'snow'].includes(S.weather.type) && (S.today.expected || 0) >= 30,
    make() { const s = skiers[Math.floor(Math.random() * skiers.length)]; return { who: evWho(s), hzs: evSum(0.3) }; },
    text: p => p.who + ' sa mal ohlásiť pri aute pred hodinou a nedvíha telefón. Viditeľnosť je zlá a o chvíľu sa zotmie.',
    opts: p => [
      { t: 'Zavolať horskú službu', d: 'Profesionáli so psami a skútrami.', c: p.hzs, go() { evRep(2); return 'Za hodinu bolo po všetkom. Psy našli stopu pri hornom okraji lesa.'; } },
      { t: 'Hľadať vlastnými ľuďmi', d: 'Ratrakisti poznajú svah. Asi v dvoch prípadoch z troch to stačí.', go() { if (Math.random() < 0.33) { evRep(-5); return 'Pátranie sa skončilo až po polnoci a s omrzlinami. Všetci sa pýtajú, prečo neprišla horská služba.'; } evRep(1.5); return 'Vo svetle ratraku sa medzi stromami mihla bunda. Všetko dobre dopadlo.'; } }
    ]
  },
  svadba: {
    t: 'Svadba na kolibe', w: 0.9, at: [560, 860], ok: () => S.day < SEASON_DAYS - 4 && evFoods().some(b => b.type === 'koliba' && !b.lock),
    make() { const b = evFoods().find(o => o.type === 'koliba'); return { b: b.id, m: Math.max(evSum(0.4), 900) }; },
    text: p => 'Mladý pár by si zajtra chcel prenajať celú kolibu na svadbu. Ponúka ' + fmt(p.m) + '. Pre bežných hostí by bola celý deň zavretá.',
    opts: p => [
      { t: 'Prenajať', d: 'Istý príjem ' + fmt(p.m) + '. Hostia sa zajtra najedia len inde.', go() { const b = S.buildings.find(o => o.id === p.b); addInc('event', p.m); if (b) evLockFood(b, 1, 1, 'Dnes je tu svadba.'); return 'Muzikanti sú objednaní a nevesta príde lanovkou.'; } },
      { t: 'Odmietnuť', d: 'Koliba ostane pre lyžiarov.', go: () => 'Pár si našiel kaštieľ v podhorí.' }
    ]
  },
  svetlo: {
    t: 'Ochranári a svetlo na svahu', w: 0.9, at: [520, 700], ok: () => RS.lights >= 2 && S.nightOn !== false && S.ev.shade !== 1 && S.day < SEASON_DAYS - 8,
    make: () => ({ c: 400 + 150 * RS.lights, fine: evSum(0.8) }),
    text: () => 'Ochranári namerali, že reflektory svietia do lesa, kde zimujú tetrovy. Žiadajú nápravu, inak podajú podnet na úrad.',
    opts: p => [
      { t: 'Kúpiť tienidlá', d: 'Svetlo pôjde len na svah. Tento problém sa už nevráti.', c: p.c, go() { S.ev.shade = 1; evRep(2); return 'Reflektory majú tienidlá a v miestnych novinách ťa pochválili.'; } },
      { t: 'Päť dní večer nelyžovať', d: 'Vtáky sa stihnú presunúť. Prídeš o večerné tržby.', go() { evAdd('dark', 1, 0, 5, 'Večerné lyžovanie je zrušené pre tetrovy'); evRep(1.5); return 'Svah ostane päť večerov tmavý.'; } },
      { t: 'Nerobiť nič', d: 'Asi v polovici prípadov príde pokuta.', go() { if (Math.random() < 0.5) { addExp('event', p.fine); evRep(-2); return 'Inšpekcia prišla ešte v ten deň. Pokuta je ' + fmt(p.fine) + '.'; } return 'Podnet na úrade zapadol prachom.'; } }
    ]
  },
  reklama: {
    t: 'Nakrúcanie reklamy', w: 0.9, at: [505, 560], ok: () => (S.today.expected || 0) >= 40 && ['sun', 'cloud', 'snow'].includes(S.weather.type),
    make: () => ({ m: evSum(0.45), t: evSum(0.2) }),
    text: () => 'Výrobca zimných búnd chce na tvojom svahu dnes nakrúcať. Štáb by hosťom stál v ceste a miestami ich zastavoval.',
    opts: p => [
      { t: 'Povoliť celý deň', d: 'Dostaneš ' + fmt(p.m) + ', hosťom to však pokazí náladu.', go() { addInc('event', p.m); S.today.film = -6; evAll('event', -6); return 'Režisér kričí do megafónu a hostia obchádzajú káble.'; } },
      { t: 'Len hodinu ráno', d: 'Dostaneš ' + fmt(p.t) + ' a skoro nikto si nič nevšimne.', go() { addInc('event', p.t); return 'Štáb stihol východ slnka nad hrebeňom a odišiel.'; } },
      { t: 'Odmietnuť', d: 'Pokojný deň pre hostí.', go: () => 'Štáb zbalil kamery.' }
    ]
  }
};
const evClock = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');

/* ---------- Čo sa vyhodnotí večer ---------- */
const EV_DUE = {
  lock(p) { const b = S.buildings.find(o => o.id === p.b); if (b && !b.off) { b.off = true; b.lock = p.why; navDirty = true; } },
  unlock(p) { const b = S.buildings.find(o => o.id === p.b); if (b && b.lock) { b.off = false; delete b.lock; navDirty = true; } },
  clanok(p) {
    const t = S.today, a = t.gone ? t.sat / t.gone : 45;
    if (a >= 60) { evRep(5 * p.k); evAdd('vis', 1 + 0.14 * p.k, 1, 5, 'Pochvalný článok v magazíne'); return ['Článok v magazíne chváli: „Tu sa človek cíti vítaný.“ Príde viac ľudí.', 1]; }
    if (a < 48) { evRep(-4 * p.k); evAdd('vis', 1 - 0.12 * p.k, 1, 4, 'Nelichotivý článok v magazíne'); return ['Článok v magazíne je nelichotivý. Pár dní príde menej ľudí.', -1]; }
    evRep(1 * p.k);
    return ['Článok v magazíne vyšiel. Ani nechváli, ani nehaní.', 0];
  },
  preteky(p) {
    const w = S.weather.type, bad = ['blizzard', 'fog', 'rain'].includes(w) ? WEATHER[w].n.toLowerCase() : RS.groomQ < 0.7 ? 'rozbitý svah' : S.today.closed ? 'zatvorené stredisko' : '';
    S.ev.race = 1;
    if (bad) { evRep(-3 * p.k); return ['Preteky pokazil dôvod, o ktorom sa bude hovoriť: ' + bad + '.', -1]; }
    if (p.back) addInc('event', p.back);
    evRep(4.5 * p.k); evAdd('vis', 1 + 0.12 * p.k, 1, 4, 'Ohlas po pretekoch');
    return ['Preteky vyšli na jednotku.' + (p.back ? ' Zväz prispel ' + fmt(p.back) + '.' : ''), 1];
  }
};

/* ---------- Napojenie na simuláciu ---------- */

/* Ráno: uprace staré účinky, pripraví skupiny a naplánuje dnešnú udalosť. Volá sa aj po načítaní hry. */
function evMorning() {
  const d = evDay(), E = S.ev;
  E.mods = E.mods.filter(m => m.to >= d);
  evBlack = E.mods.some(m => m.k === 'black' && evOn(m));
}
function evGroups() {                                   // [{ n, pr, happy, adult }], ktoré dnes prídu autobusom
  return S.ev.mods.filter(m => m.k === 'group' && evOn(m)).map(m => ({ n: Math.round(m.v), pr: m.pr || 0, happy: m.happy || 0, kids: !m.adult }));
}
function evSchedule() {
  const d = evDay(), E = S.ev;
  if (E.plan && E.plan.day === d) return;               // po načítaní hry ostáva tá istá udalosť
  E.plan = null;
  if (d < E.next || S.today.closed || (S.su ? S.su.d > SUMMER_DAYS - 2 : S.day > SEASON_DAYS - 3)) return;
  const can = Object.keys(EVENTS).filter(k => (S.su ? EVENTS[k].su : EVENTS[k].su !== 1) && !(d - E.last[k] < EV_REPEAT) && EVENTS[k].ok());
  if (!can.length) return;
  const ws = can.map(k => EVENTS[k].w * (k === 'uraz' ? (E.safe === S.season ? 0.2 : 1) * Math.max(0.2, 1 - 0.13 * crew('zachranar')) : 1));
  const id = pickWeighted(can, ws), at = EVENTS[id].at;
  E.plan = { day: d, id, at: Math.round(at[0] + Math.random() * (at[1] - at[0])) };
}
/* Beží v každom kroku simulácie. Vráti true, keď sa má hra zastaviť a počkať na rozhodnutie. */
function evTick() {
  const E = S.ev, b = E.mods.some(m => m.k === 'black' && evOn(m));
  if (b !== evBlack) { evBlack = b; navDirty = true; if (!b) notify('info', 'Čierne zjazdovky sú opäť otvorené.'); }
  const P = E.plan;
  if (!P || P.done || S.clock < P.at) return false;
  P.done = true;
  const D = EVENTS[P.id];
  if (S.today.closed || !D.ok()) return false;
  const p = D.make();
  evLive = { id: P.id, t: D.t, text: D.text(p), opts: D.opts(p).filter(Boolean) };
  notify('event', evLive);
  return true;
}
let evLive = null;                                     // udalosť, ktorá čaká na rozhodnutie
function evChoose(k) {
  const L = evLive, o = L && L.opts[k];
  if (!o || (o.c && S.money < o.c)) return null;
  evLive = null;
  if (o.c) addExp('event', o.c);
  const E = S.ev, res = o.go();
  E.last[L.id] = evDay(); E.n++;
  E.next = evDay() + EV_GAP[0] + Math.floor(Math.random() * (EV_GAP[1] - EV_GAP[0] + 1));
  evBlack = E.mods.some(m => m.k === 'black' && evOn(m));
  navDirty = true; panelDirty = true;
  return { t: L.t, o: o.t, res };
}
/* Večer pred uzávierkou: výsledky, ktoré závisia od priebehu dňa. */
function evEvening() {
  const d = evDay(), E = S.ev, now = E.due.filter(q => q.day <= d);
  E.due = E.due.filter(q => q.day > d);
  for (const q of now.sort((a, b) => (a.id === 'unlock' ? -1 : 0) - (b.id === 'unlock' ? -1 : 0))) {
    const r = EV_DUE[q.id] && EV_DUE[q.id](q.p);
    if (r) notify('evresult', { text: r[0], good: r[1] });
  }
  evLive = null;
}
function evSeasonEnd() {
  for (const b of S.buildings) if (b.lock) { b.off = false; delete b.lock; }
  Object.assign(S.ev, { mods: [], due: [], plan: null, next: evDay() + 4 });
  evBlack = false;
}
