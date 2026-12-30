// tournament.js — Mode Tournoi : tableau à élimination directe entre les cartes d'une saga (logique pure + dessin SVG « Dragon Ball »).
// Aucune carte ne change de deck : un tournoi est un jeu à part (comme le tirage libre). Seul le champion est noté dans le journal.
import { pvOf } from './modes.js';

export const RULES = [
  { id: 'weighted', icon: '⚖️', name: 'Proportionnel aux PV', hint: 'Plus de PV = plus de chances, mais la surprise reste possible' },
  { id: 'pv', icon: '⚡', name: 'Le plus fort gagne', hint: 'Plus de PV gagne toujours (égalité : tirée au sort)' },
  { id: 'coin', icon: '🎲', name: 'Pile ou face', hint: '50/50 à chaque combat, les PV ne comptent pas' },
];

// Nom d'un tour d'après le nombre de cartes encore en lice à ce tour.
export function roundName(cardsInRound) {
  const m = cardsInRound / 2; // nombre de combats
  if (m === 1) return 'Finale';
  if (m === 2) return 'Demi-finales';
  if (m === 4) return 'Quarts de finale';
  if (m === 8) return '8es de finale';
  if (m === 16) return '16es de finale';
  if (m === 32) return '32es de finale';
  if (m === 64) return '64es de finale';
  return `${m}es de finale`;
}

// Plan d'un tournoi pour n cartes (affiché avant de lancer).
export function plan(n) {
  if (n < 2) return { ok: false, n, size: 0, byes: 0, rounds: 0, fights: 0, first: '' };
  let size = 2; while (size < n) size *= 2;
  return { ok: true, n, size, byes: size - n, rounds: Math.log2(size), fights: n - 1, first: roundName(size) };
}

// Cartes qui entrent dans le tournoi : celles de la saga, chez les joueurs choisis (propriétaire ACTUEL).
export const entrants = (cards, saga, owners) => cards.filter((c) => c.saga === saga && (!owners.length || owners.includes(c.owner)));

const shuffle = (arr, randomInt) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Crée un tournoi. Tirage au sort par « pots » (un pot par joueur) : on oppose d'abord les cartes de pots différents
// (Pot 1 contre Pot 2, etc.). Les qualifiés d'office (byes) sont les cartes les plus fortes ; l'ordre des combats dans le tableau est aussi aléatoire.
export function create({ cards, saga, owners = [], rule = 'coin', mode = 'champion', randomInt, ts = Date.now() }) {
  const list = entrants(cards, saga, owners), p = plan(list.length);
  if (!p.ok) throw new Error('Il faut au moins 2 cartes');
  const ids = shuffle(list, randomInt), ownerOf = new Map(list.map((c) => [c.id, c.owner]));
  // Qualifiés d'office : les cartes les PLUS FORTES (PV) d'abord ; à PV égaux, le hasard (l'ordre vient du mélange, le tri est stable).
  const byeCards = [...ids].sort((a, b) => pvOf(b) - pvOf(a)).slice(0, p.byes).map((c) => c.id), isBye = new Set(byeCards), rest = ids.filter((c) => !isBye.has(c.id)).map((c) => c.id);
  const groups = new Map(); for (const id of rest) { const o = ownerOf.get(id); if (!groups.has(o)) groups.set(o, []); groups.get(o).push(id); }
  const pairs = [];
  for (;;) {
    const g = [...groups.values()].filter((x) => x.length).sort((a, b) => b.length - a.length);
    if (!g.length) break;
    pairs.push(g.length > 1 ? [g[0].pop(), g[1].pop()] : [g[0].pop(), g[0].pop()]);
  }
  const round0 = shuffle([...pairs.map(([a, b]) => (randomInt(2) ? { a, b, w: null } : { a: b, b: a, w: null })), ...byeCards.map((a) => ({ a, b: null, w: null }))], randomInt);
  const rounds = [round0];
  for (let m = p.size / 4; m >= 1; m /= 2) rounds.push(Array.from({ length: m }, () => ({ a: null, b: null, w: null })));
  const t = { v: 1, mode: mode === 'points' ? 'points' : 'champion', id: ts.toString(36), ts, saga, owners: [...owners], rule, n: list.length, size: p.size, rounds, champion: null, logged: false, played: 0, log: [] };
  settleByes(t);
  return t;
}

// Les qualifiés d'office passent tout seuls au tour suivant.
function settleByes(t) {
  t.rounds[0].forEach((m, i) => { if (m.a != null && m.b == null && m.w == null) setWinner(t, 0, i, m.a); });
}

function setWinner(t, r, i, id) {
  t.rounds[r][i].w = id;
  if (r + 1 < t.rounds.length) { const nx = t.rounds[r + 1][i >> 1]; if (i % 2 === 0) nx.a = id; else nx.b = id; }
  else t.champion = id;
}

// Résout un combat selon la règle choisie. Retourne l'identifiant de la carte gagnante.
export function decide(rule, a, b, byId, randomInt) {
  const pa = pvOf(byId.get(a)), pb = pvOf(byId.get(b));
  if (rule === 'pv') return pa === pb ? (randomInt(2) ? a : b) : pa > pb ? a : b;
  if (rule === 'weighted') { const tot = pa + pb; if (!tot) return randomInt(2) ? a : b; return randomInt(1e9) < (pa / tot) * 1e9 ? a : b; }
  return randomInt(2) ? a : b;
}

// Premier tour qui n'est pas fini (index), ou -1 si le tournoi est terminé.
export const currentRound = (t) => (t.champion != null ? -1 : t.rounds.findIndex((r) => r.some((m) => m.w == null)));
export const isStarted = (t) => t.played > 0 || (t.log || []).length > 0;
export const isReady = (m) => m.a != null && m.b != null && m.w == null;

// Résultat entré à la main : l'utilisateur touche la carte gagnante d'un combat. Retourne true si c'est pris en compte.
export function setResult(t, r, i, id) {
  const m = t.rounds[r] && t.rounds[r][i];
  if (!m || !isReady(m) || (id !== m.a && id !== m.b)) return false;
  setWinner(t, r, i, id); (t.log = t.log || []).push({ r, i }); t.played++;
  return true;
}
// Annule le dernier résultat entré (le plus récent est toujours sans suite : aucun combat suivant n'a pu être joué avant lui).
export function undo(t) {
  const last = (t.log || []).pop(); if (!last) return false;
  const m = t.rounds[last.r][last.i]; m.w = null;
  if (last.r + 1 < t.rounds.length) { const nx = t.rounds[last.r + 1][last.i >> 1]; if (last.i % 2 === 0) nx.a = null; else nx.b = null; } else t.champion = null;
  t.played = Math.max(0, t.played - 1);
  return true;
}

// Joue tous les combats du tour en cours. Retourne la liste des combats joués [{r,i}] (pour l'animation).
export function playRound(t, byId, randomInt) {
  const r = currentRound(t); if (r < 0) return [];
  const done = [];
  t.rounds[r].forEach((m, i) => {
    if (m.w != null || m.a == null || m.b == null) return;
    setWinner(t, r, i, decide(t.rule, m.a, m.b, byId, randomInt)); (t.log = t.log || []).push({ r, i });
    done.push({ r, i });
  });
  if (done.length) t.played++;
  return done;
}
export function playAll(t, byId, randomInt) { const all = []; while (currentRound(t) >= 0) { const d = playRound(t, byId, randomInt); if (!d.length) break; all.push(...d); } return all; }

// Re-tirage complet du tableau (uniquement tant qu'aucun tour n'a été joué).
export const reseed = (t, cards, randomInt) => create({ cards, saga: t.saga, owners: t.owners, rule: t.rule, mode: t.mode, randomInt });

// Classement final (champion, finaliste, demi-finalistes…) et nombre de victoires par carte (« points » : 1 par combat gagné).
export function podium(t) {
  if (t.champion == null) return [];
  const last = t.rounds[t.rounds.length - 1][0], second = last.a === t.champion ? last.b : last.a, out = [{ id: t.champion, rank: 1 }];
  if (second != null) out.push({ id: second, rank: 2 });
  if (t.rounds.length >= 2) t.rounds[t.rounds.length - 2].forEach((m) => { if (m.w != null) { const l = m.a === m.w ? m.b : m.a; if (l != null) out.push({ id: l, rank: 3 }); } });
  return out;
}
export function wins(t) {
  const w = new Map();
  t.rounds.forEach((rd) => rd.forEach((m) => { if (m.w != null && m.a != null && m.b != null) w.set(m.w, (w.get(m.w) || 0) + 1); }));
  return w;
}

/* ───────── Mode points : une carte « meurt » quand elle perd ; plus elle va loin, plus elle rapporte ───────── */
// Barème : mort au 1er tour = 1, au 2e = 2, puis 4, 7, 10, puis +3 à chaque tour. Le champion (qui ne meurt pas) reçoit un cran de plus.
export function pointsTable(rounds) { const base = [1, 2, 4, 7, 10], out = []; for (let i = 0; i <= rounds; i++) out.push(i < base.length ? base[i] : out[i - 1] + 3); return out; }
// Points gagnés par chaque carte déjà éliminée (+ champion). Retourne Map(idCarte → { pts, out }) ; out = tour de l'élimination (R = champion).
export function scores(t) {
  const R = t.rounds.length, P = pointsTable(R), map = new Map();
  t.rounds.forEach((rd, r) => rd.forEach((m) => { if (m.w != null) { const l = m.a === m.w ? m.b : m.a; if (l != null) map.set(l, { pts: P[r], out: r }); } }));
  if (t.champion != null) map.set(t.champion, { pts: P[R], out: R });
  return map;
}
// Total par joueur (propriétaire de la carte). Retourne [{ owner, pts, cards }] trié du plus au moins de points.
export function teamScores(t, byId) {
  const tot = new Map();
  for (const [id, v] of scores(t)) { const o = byId.get(id).owner; const x = tot.get(o) || { owner: o, pts: 0, cards: 0 }; x.pts += v.pts; x.cards++; tot.set(o, x); }
  return [...tot.values()].sort((a, b) => b.pts - a.pts);
}

// Contrôle d'un tournoi relu depuis la sauvegarde (données abîmées, cartes inconnues…). Retourne le tournoi ou null.
export function validate(t, byId) {
  try {
    if (!t || t.v !== 1 || !Array.isArray(t.rounds) || !t.size || t.rounds.length !== Math.log2(t.size) || !RULES.some((x) => x.id === t.rule)) return null;
    for (let r = 0; r < t.rounds.length; r++) {
      if (!Array.isArray(t.rounds[r]) || t.rounds[r].length !== t.size / 2 ** (r + 1)) return null;
      for (const m of t.rounds[r]) for (const k of ['a', 'b', 'w']) if (m[k] != null && !byId.has(m[k])) return null;
    }
    if (!Array.isArray(t.log)) t.log = [];
    return t;
  } catch { return null; }
}

/* ───────────────────────── Dessin du tableau (SVG) ───────────────────────── */
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const ROW = 30, NW = 132, NH = 25, GAP = 34, PADX = 16, TOP = 64, CENTER = 240;
const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// Une boule de cristal avec k étoiles (la finale = 1 étoile).
function ball(cx, cy, r, k, extra = '') {
  const stars = [];
  const pts = k === 1 ? [[0, 0]] : Array.from({ length: k }, (_, i) => { const a = (i / k) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52]; });
  for (const [x, y] of pts) stars.push(`<text x="${(cx + x).toFixed(1)}" y="${(cy + y + r * 0.2).toFixed(1)}" font-size="${(r * (k === 1 ? 0.9 : 0.5)).toFixed(1)}" text-anchor="middle" fill="#b3200c">★</text>`);
  return `<g ${extra}><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#gBall)" stroke="#ffe27a" stroke-width="1"/>${stars.join('')}</g>`;
}

export function bracketSVG(t, byId, colorOf, fresh = new Map(), layout = 'duel') {
  if (layout === 'tenkaichi') return treeSVG(t, byId, colorOf, fresh);
  const R = t.rounds.length;
  const leaves = t.size / 2; // cartes dans une moitié, au tour 0
  const H = TOP + leaves * ROW + 28;
  const colX = (side, c) => (side === 0 ? PADX + c * (NW + GAP) : null);
  const W = PADX * 2 + 2 * R * NW + 2 * (R - 1) * GAP + CENTER;
  const xs = (side, c) => (side === 0 ? PADX + c * (NW + GAP) : W - PADX - NW - c * (NW + GAP));
  void colX;
  // y de chaque « place » : tour 0 = ligne par ligne ; tours suivants = milieu des deux places qui l'alimentent.
  const ys = [];
  for (let c = 0; c < R; c++) {
    const n = t.size / 2 ** (c + 1); // places par moitié à ce tour
    ys[c] = Array.from({ length: n }, (_, k) => (c === 0 ? TOP + k * ROW + ROW / 2 : (ys[c - 1][2 * k] + ys[c - 1][2 * k + 1]) / 2));
  }
  const slot = (side, c, k) => { // (moitié, tour, rang) → { m: combat, who: 'a'|'b', id }
    const global = side === 0 ? k : t.size / 2 ** (c + 1) + k; // rang global parmi les places du tour c
    const m = t.rounds[c][global >> 1], who = global % 2 === 0 ? 'a' : 'b';
    return { m, who, id: m[who], mi: global >> 1 };
  };
  const out = [], lines = [], nodes = [], heads = [];
  const midY = (ys[R - 1][0]); // la finale est au milieu
  for (let side = 0; side < 2; side++) {
    for (let c = 0; c < R; c++) {
      const x = xs(side, c), n = ys[c].length;
      const hx = x + NW / 2;
      if (side === 0 || R === 1 || true) heads.push(`<g class="rh" transform="translate(${hx.toFixed(1)} 30)">${ball(0, 0, 11, R - c)}<text y="27" text-anchor="middle" class="rt">${esc(roundName(t.size / 2 ** c))}</text></g>`);
      for (let k = 0; k < n; k++) {
        const s = slot(side, c, k), y = ys[c][k], id = s.id, m = s.m, decided = m.w != null;
        const isBye = c === 0 && s.who === 'b' && m.b == null && m.a != null;
        const won = decided && id != null && m.w === id, lost = decided && id != null && m.w !== id;
        const key = `${c}:${s.mi}`;
        // lien vers le tour suivant
        if (c < R - 1) {
          const nx = xs(side, c + 1), ny = ys[c + 1][k >> 1], x1 = side === 0 ? x + NW : x, x2 = side === 0 ? nx : nx + NW, mx = (x1 + x2) / 2;
          lines.push(`<path d="M${x1.toFixed(1)} ${y.toFixed(1)}H${mx.toFixed(1)}V${ny.toFixed(1)}H${x2.toFixed(1)}" class="ln${won ? ' won' : ''}${won && fresh.has(key) ? ' fresh' : ''}" style="--d:${fresh.get(key) || 0}s"/>`);
        } else { // finaliste → centre
          const x1 = side === 0 ? x + NW : x, x2 = W / 2 + (side === 0 ? -CENTER / 2 + 14 : CENTER / 2 - 14);
          lines.push(`<path d="M${x1.toFixed(1)} ${y.toFixed(1)}H${x2.toFixed(1)}" class="ln${won ? ' won' : ''}${won && fresh.has(key) ? ' fresh' : ''}" style="--d:${fresh.get(key) || 0}s"/>`);
        }
        const x0 = x, y0 = y - NH / 2;
        if (id == null) {
          nodes.push(isBye
            ? `<g class="nd bye"><rect x="${x0}" y="${y0}" width="${NW}" height="${NH}" rx="9"/><text x="${x0 + NW / 2}" y="${y + 4}" text-anchor="middle">✦ qualifié d'office</text></g>`
            : `<g class="nd empty"><rect x="${x0}" y="${y0}" width="${NW}" height="${NH}" rx="9"/><text x="${x0 + NW / 2}" y="${y + 5}" text-anchor="middle" class="q">?</text></g>`);
          continue;
        }
        const c0 = byId.get(id), col = colorOf(c0.owner), cls = `nd${won ? ' won' : ''}${lost ? ' lost' : ''}${(won || lost) && fresh.has(key) ? ' fresh' : ''}${c === R - 1 ? ' fin' : ''}`;
        const img = c0.img ? `<image href="${esc(c0.img)}" x="${x0 + 3}" y="${y0 + 2}" width="${(NH - 4) * 0.72}" height="${NH - 4}" preserveAspectRatio="xMidYMid slice" clip-path="inset(0 round 3px)"/>` : '';
        nodes.push(`<g class="${cls}" data-id="${id}" data-r="${c}" data-m="${s.mi}" style="--c:${col};--d:${fresh.get(key) || 0}s"><title>${esc(c0.name)} · ${esc(c0.hp || '?')} PV</title><rect x="${x0}" y="${y0}" width="${NW}" height="${NH}" rx="9"/><rect class="own" x="${x0}" y="${y0 + 5}" width="3.5" height="${NH - 10}" rx="1.7"/>${img}<text x="${x0 + 3 + (NH - 4) * 0.72 + 6}" y="${y + 4}">${esc(short(c0.name, 15))}</text></g>`);
      }
    }
  }
  // centre : coupe, boules de cristal, champion
  const cx = W / 2, champ = t.champion != null ? byId.get(t.champion) : null;
  const orbit = Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * Math.PI * 2 - Math.PI / 2; return ball(cx + Math.cos(a) * 88, midY + Math.sin(a) * 88, 12, i + 1, `class="orb${champ ? ' on' : ''}" style="--i:${i}"`); }).join('');
  const center = `<g class="center"><circle cx="${cx}" cy="${midY}" r="${champ ? 74 : 62}" class="aura${champ ? ' on' : ''}"/>${orbit}` + (champ
    ? `<g class="champ">${champ.img ? `<image href="${esc(champ.img)}" x="${cx - 40}" y="${midY - 56}" width="80" height="112" preserveAspectRatio="xMidYMid slice" clip-path="inset(0 round 8px)"/>` : ''}<rect x="${cx - 40}" y="${midY - 56}" width="80" height="112" rx="8" class="cf"/><text x="${cx}" y="${midY + 82}" text-anchor="middle" class="ct">👑 ${esc(short(champ.name, 18))}</text></g>`
    : `<text x="${cx}" y="${midY + 10}" text-anchor="middle" class="trophy">🏆</text><text x="${cx}" y="${midY + 38}" text-anchor="middle" class="tt">CHAMPION</text>`) + '</g>';
  const defs = `<defs><radialGradient id="gBall" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fffbe0"/><stop offset=".5" stop-color="#ffc933"/><stop offset="1" stop-color="#d86a00"/></radialGradient></defs>`;
  const sky = Array.from({ length: Math.min(90, Math.round((W * H) / 26000)) }, (_, i) => { const x = (i * 7919) % W, y = (i * 104729) % H; return `<circle cx="${x}" cy="${y}" r="${(i % 3) * 0.5 + 0.6}" class="sk"/>`; }).join('');
  void out;
  return { W, H, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Tableau du tournoi">${defs}<g>${sky}</g>${heads.join('')}${lines.join('')}${nodes.join('')}${center}</svg>` };
}


// Schéma n°2 : « arbre Tenkaichi » — une planche de tournoi en bois, les cartes à gauche, le champion à droite sur l'estrade.
// Les plaques grandissent à chaque tour : plus on avance, plus la carte est mise en valeur.
function treeSVG(t, byId, colorOf, fresh) {
  const R = t.rounds.length, n0 = t.size;
  const TOPT = 70, RW = 26, GAPT = 38, PAD = 18;
  const nw = (c) => 118 + 16 * c, nh = (c) => Math.min(22 + 7 * c, 50);
  const xs = []; let x = PAD; for (let c = 0; c < R; c++) { xs[c] = x; x += nw(c) + GAPT; }
  const stageW = 250, W = x + stageW - GAPT + PAD, H = TOPT + n0 * RW + 30;
  const ys = [];
  for (let c = 0; c < R; c++) {
    const n = n0 / 2 ** c;
    ys[c] = Array.from({ length: n }, (_, k) => (c === 0 ? TOPT + k * RW + RW / 2 : (ys[c - 1][2 * k] + ys[c - 1][2 * k + 1]) / 2));
  }
  const midY = (TOPT + n0 * RW / 2) , lines = [], nodes = [], heads = [];
  for (let c = 0; c < R; c++) {
    heads.push(`<g transform="translate(${xs[c] + nw(c) / 2} 30)">${ball(0, 0, 11, R - c)}<text y="28" text-anchor="middle" class="rt">${esc(roundName(t.size / 2 ** c))}</text></g>`);
    for (let k = 0; k < ys[c].length; k++) {
      const m = t.rounds[c][k >> 1], who = k % 2 === 0 ? 'a' : 'b', id = m[who], y = ys[c][k], w = nw(c), h = nh(c), x0 = xs[c], y0 = y - h / 2;
      const decided = m.w != null, won = decided && id != null && m.w === id, lost = decided && id != null && m.w !== id, key = `${c}:${k >> 1}`, fr = fresh.has(key) ? ' fresh' : '';
      const x1 = x0 + w, nx = c < R - 1 ? xs[c + 1] : xs[R - 1] + nw(R - 1) + GAPT, ny = c < R - 1 ? ys[c + 1][k >> 1] : midY, mx = x1 + GAPT / 2;
      lines.push(`<path d="M${x1} ${y.toFixed(1)}H${mx}V${ny.toFixed(1)}H${nx}" class="ln${won ? ' won' : ''}${won ? fr : ''}" style="--d:${fresh.get(key) || 0}s"/>`);
      const isBye = c === 0 && who === 'b' && m.b == null && m.a != null;
      if (id == null) { nodes.push(`<g class="pl empty"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="6"/><text x="${x0 + w / 2}" y="${y + 4}" text-anchor="middle" class="q">${isBye ? '✦ qualifié d\'office' : '?'}</text></g>`); continue; }
      const cd = byId.get(id), col = colorOf(cd.owner), iw = Math.round(h * 0.72 * 5 / 7 * 1.35), fs = 10.5 + Math.min(c, 4) * 0.8;
      const img = cd.img ? `<image href="${esc(cd.img)}" x="${x0 + 5}" y="${y0 + 2}" width="${iw}" height="${h - 4}" preserveAspectRatio="xMidYMid slice" clip-path="inset(0 round 3px)"/>` : '';
      nodes.push(`<g class="pl${isReady(m) ? ' rdy' : ''}${won ? ' won' : ''}${lost ? ' lost' : ''}${won || lost ? fr : ''}" data-id="${id}" data-r="${c}" data-m="${k >> 1}" style="--c:${col};--d:${fresh.get(key) || 0}s"><title>${esc(cd.name)} · ${esc(cd.hp || '?')} PV</title><rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="6"/><rect class="own" x="${x0}" y="${y0}" width="${w}" height="3.5" rx="1.7"/>${img}<text x="${x0 + 10 + iw}" y="${y + 4}" font-size="${fs}">${esc(short(cd.name, Math.floor((w - iw - 14) / (fs * 0.55))))}</text></g>`);
    }
  }
  const champ = t.champion != null ? byId.get(t.champion) : null, sx = xs[R - 1] + nw(R - 1) + GAPT, scx = sx + (stageW - GAPT) / 2;
  const stage = `<g class="center"><rect x="${sx + 6}" y="${midY + 70}" width="${stageW - GAPT - 12}" height="16" rx="4" class="dais"/><rect x="${sx - 6 + 20}" y="${midY + 86}" width="${stageW - GAPT - 40}" height="12" rx="3" class="dais2"/>` + (champ
    ? `<circle cx="${scx}" cy="${midY - 8}" r="82" class="aura on"/>${champ.img ? `<image href="${esc(champ.img)}" x="${scx - 42}" y="${midY - 68}" width="84" height="118" preserveAspectRatio="xMidYMid slice" clip-path="inset(0 round 8px)"/>` : ''}<rect x="${scx - 42}" y="${midY - 68}" width="84" height="118" rx="8" class="cf"/><text x="${scx}" y="${midY + 66}" text-anchor="middle" class="ct">👑 ${esc(short(champ.name, 16))}</text>`
    : `<circle cx="${scx}" cy="${midY - 8}" r="62" class="aura"/><text x="${scx}" y="${midY + 6}" text-anchor="middle" class="trophy">🏆</text><text x="${scx}" y="${midY + 38}" text-anchor="middle" class="tt">CHAMPION</text>`) + '</g>';
  const defs = `<defs><radialGradient id="gBall" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fffbe0"/><stop offset=".5" stop-color="#ffc933"/><stop offset="1" stop-color="#d86a00"/></radialGradient></defs>`;
  const title = `<text x="${W / 2}" y="${H - 8}" text-anchor="middle" class="tkh">天下一武道会 · ARBRE TENKAICHI · ${esc(String(t.n))} COMBATTANTS</text>`;
  return { W, H, svg: `<svg xmlns="http://www.w3.org/2000/svg" class="tk" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Arbre Tenkaichi">${defs}<rect x="0" y="0" width="${W}" height="${H}" class="board"/>${heads.join('')}${lines.join('')}${nodes.join('')}${stage}${title}</svg>` };
}
