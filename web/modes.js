// modes.js — Tirage libre : choisir quelles cartes entrent dans le tirage (logique pure, aucun accès au DOM).
// Un tirage libre n'attribue jamais de carte : c'est un tirage au sort « pour le fun », avec ses propres filtres.

export const SAGAS = [
  { id: 'saiyens', name: 'Saïyens', icon: '🌌' },
  { id: 'freezer', name: 'Freezer', icon: '❄️' },
  { id: 'cell', name: 'Cell', icon: '🧬' },
  { id: 'boo', name: 'Boo', icon: '👹' },
];
export const sagaName = (id) => (SAGAS.find((s) => s.id === id) || { name: id }).name;

// Points de vie d'une carte, lus comme un nombre (« 150 000 000 » → 150000000).
export const pvOf = (c) => +String(c.hp || 0).replace(/[\s ]/g, '') || 0;

// Filtres. Une liste vide veut dire « tous » (tous les joueurs, toutes les sagas).
export const defaultFilter = () => ({ owners: [], sagas: [], sel: 'all', n: 10, noRepeat: false, used: [] });

// Remet un filtre lu depuis la sauvegarde dans un état valide (données abîmées, anciennes versions…).
export function sanitize(f, players, cards) {
  const d = defaultFilter(), o = f && typeof f === 'object' ? f : {};
  const pid = new Set(players.map((p) => p.id)), sid = new Set(SAGAS.map((s) => s.id)), cid = new Set(cards.map((c) => c.id));
  return {
    owners: Array.isArray(o.owners) ? [...new Set(o.owners.filter((x) => pid.has(x)))] : d.owners,
    sagas: Array.isArray(o.sagas) ? [...new Set(o.sagas.filter((x) => sid.has(x)))] : d.sagas,
    sel: ['all', 'top', 'low'].includes(o.sel) ? o.sel : d.sel,
    n: Number.isFinite(+o.n) ? Math.min(239, Math.max(1, Math.round(+o.n))) : d.n,
    noRepeat: !!o.noRepeat,
    used: Array.isArray(o.used) ? [...new Set(o.used.filter((x) => cid.has(x)))] : d.used,
  };
}

// Cartes qui répondent aux filtres (propriétaire ACTUEL, saga, puis « les N plus fortes / plus faibles » parmi elles).
export function eligible(cards, f) {
  let list = cards.filter((c) => (!f.owners.length || f.owners.includes(c.owner)) && (!f.sagas.length || f.sagas.includes(c.saga)));
  if (f.sel === 'top' || f.sel === 'low') {
    const dir = f.sel === 'top' ? 1 : -1; // égalité de PV : l'ordre des numéros de carte tranche, toujours le même
    list = [...list].sort((a, b) => dir * (pvOf(b) - pvOf(a)) || a.id - b.id).slice(0, Math.max(1, f.n));
  }
  return list;
}

// Cartes réellement tirables : les éligibles, moins celles déjà sorties si « sans remise » est actif.
export function drawable(cards, f) {
  const base = eligible(cards, f);
  if (!f.noRepeat) return base;
  const used = new Set(f.used);
  return base.filter((c) => !used.has(c.id));
}

// Phrase qui décrit le mode (affichée dans la barre et gardée dans le journal).
export function describe(f, players) {
  const names = players.filter((p) => f.owners.includes(p.id)).map((p) => p.name);
  const parts = [];
  parts.push(names.length && names.length < players.length ? `Cartes de ${names.join(' + ')}` : 'Toutes les cartes');
  if (f.sagas.length && f.sagas.length < SAGAS.length) parts.push(`saga ${f.sagas.map(sagaName).join(' + ')}`);
  if (f.sel === 'top') parts.push(`les ${f.n} plus fortes`);
  if (f.sel === 'low') parts.push(`les ${f.n} plus faibles`);
  if (f.noRepeat) parts.push('sans remise');
  return parts.join(' · ');
}
