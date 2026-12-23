'use strict';
/* Biela dolina: krok späť. Do rána sa dá vrátiť stavba, zjazdovka, búranie aj objednaná modernizácia,
   vždy za plnú sumu. Kroky sa vracajú v opačnom poradí, takže miesto je vždy v takom stave, v akom bolo. */

const UNDO_MAX = 30;
let undoLog = [], undoStroke = 0;          // jeden ťah myšou po zjazdovke je jeden krok

function undoPush(a) {
  a.g = undoStroke;
  const p = undoLog[undoLog.length - 1];
  if (p && a.t && p.k === a.k && p.g === a.g) { p.t.push(...a.t); p.c += a.c; return; }
  undoLog.push(a);
  if (undoLog.length > UNDO_MAX) undoLog.shift();
}
function undoClear() { undoLog = []; }

const undoTiles = n => n + (n === 1 ? ' diel' : n < 5 ? ' diely' : ' dielov');
function undoName(a) {
  switch (a.k) {
    case 'p+': return 'zjazdovka, ' + undoTiles(a.t.length);
    case 'p-': return 'zrušená zjazdovka, ' + undoTiles(a.t.length);
    case 'l+': return a.l.name;
    case 'l-': return 'zbúraná ' + a.l.name;
    case 'b+': return BUILDINGS[a.b.type].name;
    case 'b-': return 'búranie, ' + BUILDINGS[a.b.type].name.toLowerCase();
    case 'sp': return 'rozšírenie snowparku';
    case 'pj': return PROJ[a.key].n + ', ' + PROJ[a.key].st[pN(a.key)].n.toLowerCase();
    default: return LIFT_UPS[a.l.type][a.key].n;
  }
}
/* Vráti posledný krok: { ok, name, money } alebo null, keď nie je čo vrátiť. */
function undoLast() {
  const a = undoLog[undoLog.length - 1];
  if (!a) return null;
  const name = undoName(a);
  if ((a.k === 'l-' || a.k === 'b-') && S.money < a.c) return { ok: false, name, money: -a.c };
  undoLog.pop();
  undoStroke++;
  let d = a.c;
  if (a.k === 'p+') for (const i of a.t) S.piste[i] = 0;
  else if (a.k === 'p-') for (const i of a.t) S.piste[i] = 1;
  else if (a.k === 'l+') { d -= removeLift(a.l); for (const i of a.p) S.piste[i] = 1; }
  else if (a.k === 'b+') d -= removeBuilding(a.b);
  else if (a.k === 'pj') projUndo(a);
  else if (a.k === 'sp') parkUndo(a);
  else if (a.k === 'up') { delete a.l.work; a.l.cost -= a.c; }
  else {
    d = -a.c;
    if (a.k === 'l-') { a.l._queue = []; S.lifts.splice(a.at, 0, a.l); } else { a.b._occ = 0; S.buildings.splice(a.at, 0, a.b); }
    rebuildTileObj();
  }
  S.money += d;
  if (a.k === 'p+' || a.k === 'l+' || a.k === 'b+' || a.k === 'up' || a.k === 'pj' || a.k === 'sp') S.tot.build -= a.c;
  navDirty = true; staticDirty = true; panelDirty = true;
  return { ok: true, name, money: a.k === 'l-' || a.k === 'b-' ? -a.c : a.c };
}
