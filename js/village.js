'use strict';
/* Biela dolina: dedina rastie s povesťou strediska. Za cestou pribúdajú domy, najviac jeden za VIL_GAP dní.
   Čo už stojí, ostane stáť, aj keď reputácia klesne. Na hospodárenie to nemá vplyv.
   Stav: S.vil = koľko stavieb pribudlo, S.vilNext = deň, odkedy smie pribudnúť ďalšia. */

const VIL_GAP = 5;
/* rep = potrebná reputácia, x a z = stred stavby na mape (za cestou), m = [šírka, výška steny, stena, strecha, komín] */
const VGROW = [
  { rep: 48, k: 'dom', x: 21.5, z: 30.65, t: 'V dedine pribudol nový dom.', m: [0.72, 0.36, '#f0e4cc', '#6a4a39', 1] },
  { rep: 50, k: 'obchod', x: 24.7, z: 30.65, t: 'V dedine otvorili obchod so športom.' },
  { rep: 52, k: 'dom', x: 20.2, z: 30.75, t: 'Do dediny sa prisťahovala ďalšia rodina.', m: [0.66, 0.34, '#e9dcc3', '#8c3b2e', 0] },
  { rep: 54, k: 'strom', x: 23.1, z: 30.75, t: 'Na novom námestí svieti ozdobený strom.' },
  { rep: 56, k: 'penzion', x: 26.3, z: 30.75, t: 'V dedine otvorili penzión.' },
  { rep: 58, k: 'dom', x: 22.3, z: 32.05, t: 'V dedine pribudol nový dom.', m: [0.78, 0.4, '#f4ecdc', '#4c5564', 1] },
  { rep: 60, k: 'hasici', x: 18.7, z: 30.75, t: 'Dedina má novú hasičskú zbrojnicu.' },
  { rep: 62, k: 'dom', x: 23.8, z: 32.1, t: 'Za námestím vyrástol ďalší dom.', m: [0.68, 0.36, '#efe6d2', '#7b3329', 1] },
  { rep: 64, k: 'dom', x: 20.8, z: 32.1, t: 'Do dediny sa prisťahovala ďalšia rodina.', m: [0.74, 0.36, '#ece2cf', '#5d4636', 0] },
  { rep: 66, k: 'penzion', x: 25.4, z: 32.15, t: 'V dedine otvorili druhý penzión.' },
  { rep: 68, k: 'dom', x: 27.9, z: 30.8, t: 'Dedina sa rozrástla popri ceste.', m: [0.7, 0.38, '#f3ead9', '#8c3b2e', 1] },
  { rep: 70, k: 'dom', x: 19.3, z: 32.15, t: 'Na okraji dediny stojí nový dom.', m: [0.66, 0.34, '#e9dcc3', '#4c5564', 1] },
  { rep: 72, k: 'dom', x: 27.0, z: 32.2, t: 'Na okraji dediny stojí nový dom.', m: [0.8, 0.4, '#f1e7d4', '#6a4a39', 0] }
];
const vilNow = () => clamp(S.vil || 0, 0, VGROW.length);
/* Hra uložená pred touto verziou dostane dedinu, akú by už mala. */
const vilCatch = () => Math.min(VGROW.filter(g => S.rep >= g.rep).length, Math.floor(evDay() / VIL_GAP));

function villageEvening() {
  const g = VGROW[vilNow()];
  if (!g || S.rep < g.rep || evDay() < (S.vilNext || 0)) return;
  S.vil = vilNow() + 1; S.vilNext = evDay() + VIL_GAP;
  notify('village', g);
}
