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

// Crée un tournoi : cartes mélangées au hasard, qualifiés d'office (byes) répartis au hasard, un par match au plus.
export function create({ cards, saga, owners = [], rule = 'weighted', randomInt, ts = Date.now() }) {
  const list = entrants(cards, saga, owners), p = plan(list.length);
  if (!p.ok) throw new Error('Il faut au moins 2 cartes');
  const order = shuffle(list.map((c) => c.id), randomInt);
  const matches0 = p.size / 2;
  const byeAt = new Set(shuffle([...Array(matches0).keys()], randomInt).slice(0, p.byes)); // p.byes <= matches0 car n >= size/2 + 1
  const round0 = []; let k = 0;
  for (let i = 0; i < matches0; i++) round0.push(byeAt.has(i) ? { a: order[k++], b: null, w: null } : { a: order[k++], b: order[k++], w: null });
  const rounds = [round0];
  for (let m = matches0 / 2; m >= 1; m /= 2) rounds.push(Array.from({ length: m }, () => ({ a: null, b: null, w: null })));
  const t = { v: 1, id: ts.toString(36), ts, saga, owners: [...owners], rule, n: list.length, size: p.size, rounds, champion: null, logged: false, played: 0 };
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
export const isStarted = (t) => t.played > 0;

// Joue tous les combats du tour en cours. Retourne la liste des combats joués [{r,i}] (pour l'animation).
export function playRound(t, byId, randomInt) {
  const r = currentRound(t); if (r < 0) return [];
  const done = [];
  t.rounds[r].forEach((m, i) => {
    if (m.w != null || m.a == null || m.b == null) return;
    setWinner(t, r, i, decide(t.rule, m.a, m.b, byId, randomInt));
    done.push({ r, i });
  });
  if (done.length) t.played++;
  return done;
}
export function playAll(t, byId, randomInt) { const all = []; while (currentRound(t) >= 0) { const d = playRound(t, byId, randomInt); if (!d.length) break; all.push(...d); } return all; }

// Re-tirage complet du tableau (uniquement tant qu'aucun tour n'a été joué).
export const reseed = (t, cards, randomInt) => create({ cards, saga: t.saga, owners: t.owners, rule: t.rule, randomInt });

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

// Contrôle d'un tournoi relu depuis la sauvegarde (données abîmées, cartes inconnues…). Retourne le tournoi ou null.
export function validate(t, byId) {
  try {
    if (!t || t.v !== 1 || !Array.isArray(t.rounds) || !t.size || t.rounds.length !== Math.log2(t.size) || !RULES.some((x) => x.id === t.rule)) return null;
    for (let r = 0; r < t.rounds.length; r++) {
      if (!Array.isArray(t.rounds[r]) || t.rounds[r].length !== t.size / 2 ** (r + 1)) return null;
      for (const m of t.rounds[r]) for (const k of ['a', 'b', 'w']) if (m[k] != null && !byId.has(m[k])) return null;
    }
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

export function bracketSVG(t, byId, colorOf, fresh = new Map()) {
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
        nodes.push(`<g class="${cls}" style="--c:${col};--d:${fresh.get(key) || 0}s"><title>${esc(c0.name)} · ${esc(c0.hp || '?')} PV</title><rect x="${x0}" y="${y0}" width="${NW}" height="${NH}" rx="9"/><rect class="own" x="${x0}" y="${y0 + 5}" width="3.5" height="${NH - 10}" rx="1.7"/>${img}<text x="${x0 + 3 + (NH - 4) * 0.72 + 6}" y="${y + 4}">${esc(short(c0.name, 15))}</text></g>`);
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
