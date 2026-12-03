// Beispieldaten – ausschließlich für Test- und Demonstrationszwecke.
// Alle IDs beginnen mit "demo-" und lassen sich daher vollständig entfernen (Einstellungen → Beispieldaten).

import type { DataSet, Game, GameEvent, Player, Position, RosterEntry, Season, SeasonPlayer, Opponent, ClockState } from './types.ts';

function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PLAYERS: [string, string, Position, number][] = [
  ['Jonas', 'Becker', 'TW', 1],
  ['Lukas', 'Hoffmann', 'TW', 12],
  ['Felix', 'Schulz', 'LA', 7],
  ['Max', 'Wagner', 'LA', 23],
  ['Tim', 'Krüger', 'RL', 9],
  ['Paul', 'Neumann', 'RL', 33],
  ['Niklas', 'Braun', 'RM', 10],
  ['Leon', 'Zimmermann', 'RM', 18],
  ['David', 'Hartmann', 'RR', 11],
  ['Jan', 'Lange', 'RR', 25],
  ['Moritz', 'Schmitt', 'RA', 4],
  ['Simon', 'Wolf', 'RA', 14],
  ['Tobias', 'Richter', 'KM', 5],
  ['Erik', 'Koch', 'KM', 19],
  ['Ben', 'Klein', 'RL', 21],
  ['Fabian', 'Schröder', 'LA', 3],
];

const OPPONENTS = ['TV Musterstadt', 'HSG Nordtal', 'SG Bergheim', 'TSV Waldau', 'HC Seeblick', 'SV Rotfeld', 'TuS Kirchberg', 'HSV Altstadt'];

export interface SimOptions {
  seed: number;
  periods?: number;
  periodMinutes?: number;
  strength?: number; // 0.4 … 0.7 Torwahrscheinlichkeit des eigenen Angriffs
}

/** Simuliert ein vollständiges Spiel als Folge atomarer Aktionen. */
export function simulateGame(game: Game, roster: RosterEntry[], opt: SimOptions): GameEvent[] {
  const rnd = prng(opt.seed);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const gks = roster.filter((r) => r.position === 'TW').map((r) => r.player_id);
  const field = roster.filter((r) => r.position !== 'TW').map((r) => r.player_id);
  const shooters = field.flatMap((pid) => {
    const pos = roster.find((r) => r.player_id === pid)!.position;
    return Array(pos === 'RM' || pos === 'RL' || pos === 'RR' ? 3 : 2).fill(pid);
  });
  const events: GameEvent[] = [];
  const total = (opt.periods ?? game.periods) * (opt.periodMinutes ?? game.period_minutes) * 60;
  const plen = (opt.periodMinutes ?? game.period_minutes) * 60;
  const strength = opt.strength ?? 0.55;
  let n = 0;
  let gk = gks[0] ?? null;
  const add = (time: number, type: GameEvent['type'], player: string | null, situation: GameEvent['situation'] = null, detail: string | null = null) => {
    const period = Math.min(Math.floor(time / plen) + 1, opt.periods ?? game.periods);
    events.push({
      id: `${game.id}-e${String(++n).padStart(4, '0')}`,
      game_id: game.id,
      player_id: player,
      type,
      situation,
      detail,
      period,
      time_s: Math.floor(time),
      created_at: new Date(Date.parse(game.kickoff) + time * 1000).toISOString(),
      created_by: null,
      device_id: 'demo',
      updated_at: new Date(Date.parse(game.kickoff) + time * 1000).toISOString(),
      deleted: 0,
    });
  };
  let t = 20 + rnd() * 20;
  let own = rnd() < 0.5;
  while (t < total - 5) {
    if (t > plen && gks[1] && gk === gks[0] && rnd() < 0.5 && t < plen + 60) gk = gks[1]; // Torwartwechsel zur Pause
    if (own) {
      const r = rnd();
      const fb = rnd() < 0.12;
      if (r < 0.07) {
        // 7m
        const drawer = pick(field);
        add(t - 3, 'drawn_7m', drawer);
        const taker = shooters[0];
        if (rnd() < 0.75) add(t, 'goal', taker, '7m');
        else add(t, 'miss', taker, '7m');
      } else if (r < 0.07 + strength * 0.8) {
        const s = pick(shooters);
        add(t, 'goal', s, fb ? 'fb' : 'field');
        if (!fb && rnd() < 0.5) {
          let a = pick(field);
          if (a === s) a = pick(field);
          if (a !== s) add(t, 'assist', a);
        }
      } else if (r < 0.8) {
        const s = pick(shooters);
        const details = [null, 'saved', 'saved', 'blocked', 'post', 'wide'];
        add(t, 'miss', s, fb ? 'fb' : 'field', fb ? null : pick(details));
      } else {
        const details = ['tech', 'pass', 'pass', 'catch', 'steps', 'offensive_foul', 'double_dribble', 'other'];
        add(t, 'turnover', pick(field), null, pick(details));
      }
    } else {
      const r = rnd();
      if (r < 0.06) {
        add(t - 3, 'caused_7m', pick(field));
        if (rnd() < 0.72) add(t, 'gk_conceded', gk, '7m');
        else add(t, 'gk_save', gk, '7m');
      } else if (r < 0.52) {
        const fb = rnd() < 0.1;
        add(t, 'gk_conceded', rnd() < 0.02 ? null : gk, fb ? 'fb' : 'field');
      } else if (r < 0.72) {
        add(t, 'gk_save', gk, rnd() < 0.08 ? 'fb' : 'field');
      } else if (r < 0.84) {
        add(t, 'steal', pick(field), null, rnd() < 0.4 ? 'interception' : null);
      } else if (r < 0.92) {
        add(t, 'block', pick(field));
      } else {
        // Gegnerischer Fehlwurf neben das Tor: wird NICHT erfasst (beeinflusst die Paradequote nicht)
      }
      if (rnd() < 0.05) add(t + 2, rnd() < 0.25 ? 'yellow' : 'two_min', pick(field));
      if (rnd() < 0.03) add(t + 2, 'drawn_2min', pick(field));
    }
    own = !own;
    t += 22 + rnd() * 26;
  }
  return events.sort((a, b) => a.time_s - b.time_s);
}

/** Erzeugt einen vollständigen Beispieldatensatz (eine Saison mit 10 abgeschlossenen Spielen + 1 geplantes Spiel). */
export function generateDemoData(now = new Date()): Omit<DataSet, 'team' | 'action_type' | 'setting'> {
  const year = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  const ts = now.toISOString();
  const season: Season = { id: 'demo-season', name: `Saison ${year}/${String(year + 1).slice(2)} (Demo)`, start_date: `${year}-08-01`, end_date: `${year + 1}-06-30`, split_date: `${year + 1}-01-01`, updated_at: ts, deleted: 0 };
  const players: Player[] = PLAYERS.map(([f, l, pos, nr], i) => ({
    id: `demo-p${i + 1}`,
    first_name: f,
    last_name: l,
    nickname: null,
    jersey_number: nr,
    position: pos,
    photo: null,
    active: 1,
    updated_at: ts,
    deleted: 0,
  }));
  const seasonPlayers: SeasonPlayer[] = players.map((p) => ({ id: `${season.id}:${p.id}`, season_id: season.id, player_id: p.id, jersey_number: p.jersey_number, position: p.position, updated_at: ts, deleted: 0 }));
  const opponents: Opponent[] = OPPONENTS.map((name, i) => ({ id: `demo-o${i + 1}`, name, updated_at: ts, deleted: 0 }));
  const games: Game[] = [];
  const roster: RosterEntry[] = [];
  const events: GameEvent[] = [];
  const rnd = prng(42);
  const ended: ClockState = { period: 2, phase: 'ended', elapsed_ms: 30 * 60_000, running_since: null };
  for (let i = 0; i < 11; i++) {
    const d = new Date(Date.UTC(year, 8, 13 + i * 7, 17, 0));
    const finished = i < 10;
    const g: Game = {
      id: `demo-g${String(i + 1).padStart(2, '0')}`,
      season_id: season.id,
      opponent_id: opponents[i % opponents.length].id,
      kickoff: d.toISOString().slice(0, 16),
      home: i % 2 === 0 ? 1 : 0,
      competition: i === 4 ? 'pokal' : 'liga',
      venue: i % 2 === 0 ? 'Sporthalle am Park' : null,
      notes: finished ? 'Beispielspiel (Demo-Daten).' : null,
      notes_public: 1,
      periods: 2,
      period_minutes: 30,
      extra_minutes: 5,
      status: finished ? 'finished' : 'planned',
      released: finished ? 1 : 0,
      clock: finished ? JSON.stringify(ended) : null,
      score_adj_own: 0,
      score_adj_opp: 0,
      updated_at: ts,
      deleted: 0,
    };
    games.push(g);
    // Kader: beide Torhüter + 12 Feldspieler (zufällig 2 Feldspieler fehlen)
    const missing = new Set([2 + Math.floor(rnd() * 14), 2 + Math.floor(rnd() * 14)]);
    const r = players.filter((p, idx) => idx < 2 || !missing.has(idx)).map((p) => ({ id: `${g.id}:${p.id}`, game_id: g.id, player_id: p.id, jersey_number: p.jersey_number, position: p.position, updated_at: ts, deleted: 0 as const }));
    roster.push(...r);
    if (finished) events.push(...simulateGame(g, r, { seed: 1000 + i, strength: 0.48 + rnd() * 0.18 }));
  }
  return { season: [season], player: players, season_player: seasonPlayers, opponent: opponents, game: games, roster, event: events };
}
