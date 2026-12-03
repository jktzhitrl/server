// Aktionskatalog: Jede Schaltfläche der Live-Erfassung erzeugt genau EIN Ereignis
// (type + situation + detail). Kennzahlen werden ausschließlich aus diesen atomaren
// Ereignissen abgeleitet – dadurch sind Doppelzählungen ausgeschlossen
// (ein 7m-Tor ist ein einziges Ereignis "goal/7m", das als Tor UND als 7m-Tor zählt).

import type { EventType, Situation } from './types.ts';

export type ActionColor = 'green' | 'red' | 'blue' | 'teal' | 'orange' | 'gray';
export type ActionGroup = 'shot' | 'attack' | 'defense' | 'discipline' | 'gk';

export interface ActionDef {
  key: string;
  label: string;
  short: string; // Kurzbeschriftung in Listen
  group: ActionGroup;
  color: ActionColor;
  icon: string; // Lucide-Icon-Name
  type: EventType;
  situation: Situation | null;
  detail: string | null;
  primary: boolean; // ohne "Details" sichtbar
  forGoalkeeper: boolean; // erscheint im Torhüter-Bedienfeld
  forField: boolean; // erscheint im Feldspieler-Bedienfeld
  defaultEnabled: boolean;
}

const A = (
  key: string,
  label: string,
  short: string,
  group: ActionGroup,
  color: ActionColor,
  icon: string,
  type: EventType,
  situation: Situation | null,
  detail: string | null,
  opts: Partial<Pick<ActionDef, 'primary' | 'forGoalkeeper' | 'forField' | 'defaultEnabled'>> = {},
): ActionDef => ({
  key,
  label,
  short,
  group,
  color,
  icon,
  type,
  situation,
  detail,
  primary: opts.primary ?? false,
  forGoalkeeper: opts.forGoalkeeper ?? false,
  forField: opts.forField ?? true,
  defaultEnabled: opts.defaultEnabled ?? true,
});

export const ACTIONS: ActionDef[] = [
  // Würfe
  A('goal', 'Tor', 'Tor', 'shot', 'green', 'CircleDot', 'goal', 'field', null, { primary: true }),
  A('goal_7m', '7m-Tor', '7m-Tor', 'shot', 'green', 'Target', 'goal', '7m', null, { primary: true }),
  A('goal_fb', 'Tempogegenstoß-Tor', 'TG-Tor', 'shot', 'green', 'Zap', 'goal', 'fb', null, { primary: true }),
  A('miss', 'Fehlwurf', 'Fehlwurf', 'shot', 'red', 'CircleX', 'miss', 'field', null, { primary: true }),
  A('miss_saved', 'Gehalten (TW)', 'Gehalten', 'shot', 'red', 'Hand', 'miss', 'field', 'saved'),
  A('miss_blocked', 'Geblockt', 'Geblockt', 'shot', 'red', 'ShieldOff', 'miss', 'field', 'blocked'),
  A('miss_post', 'Pfosten/Latte', 'Pfosten', 'shot', 'red', 'RectangleVertical', 'miss', 'field', 'post'),
  A('miss_wide', 'Vorbei', 'Vorbei', 'shot', 'red', 'MoveUpRight', 'miss', 'field', 'wide'),
  A('miss_7m', '7m vergeben', '7m vergeben', 'shot', 'red', 'Target', 'miss', '7m', null, { primary: true }),
  A('miss_fb', 'Tempogegenstoß vergeben', 'TG vergeben', 'shot', 'red', 'Zap', 'miss', 'fb', null, { primary: true }),

  // Angriff
  A('assist', 'Torvorlage', 'Assist', 'attack', 'blue', 'Handshake', 'assist', null, null, { primary: true }),
  A('tf', 'Technischer Fehler', 'Techn. Fehler', 'attack', 'red', 'TriangleAlert', 'turnover', null, 'tech', { primary: true }),
  A('tf_pass', 'Fehlpass', 'Fehlpass', 'attack', 'red', 'Send', 'turnover', null, 'pass'),
  A('tf_catch', 'Fangfehler', 'Fangfehler', 'attack', 'red', 'HandMetal', 'turnover', null, 'catch'),
  A('tf_steps', 'Schritte', 'Schritte', 'attack', 'red', 'Footprints', 'turnover', null, 'steps'),
  A('tf_foul', 'Stürmerfoul', 'Stürmerfoul', 'attack', 'red', 'UserX', 'turnover', null, 'offensive_foul'),
  A('tf_dribble', 'Doppeldribbling', 'Doppeldribb.', 'attack', 'red', 'Repeat', 'turnover', null, 'double_dribble'),
  A('tf_other', 'Sonstiger Ballverlust', 'Ballverlust', 'attack', 'red', 'CircleMinus', 'turnover', null, 'other'),
  A('drawn_7m', '7m herausgeholt', '7m rausgeholt', 'attack', 'blue', 'Flag', 'drawn_7m', null, null, { primary: true }),
  A('drawn_2min', 'Zeitstrafe herausgeholt', '2 Min rausgeholt', 'attack', 'blue', 'Timer', 'drawn_2min', null, null),

  // Abwehr
  A('steal', 'Ballgewinn', 'Ballgewinn', 'defense', 'teal', 'ShieldCheck', 'steal', null, null, { primary: true }),
  A('intercept', 'Pass abgefangen', 'Abgefangen', 'defense', 'teal', 'Magnet', 'steal', null, 'interception'),
  A('block', 'Block', 'Block', 'defense', 'teal', 'Shield', 'block', null, null, { primary: true }),
  A('def_action', 'Erfolgreiche Abwehraktion', 'Abwehraktion', 'defense', 'teal', 'ShieldPlus', 'def_action', null, null),
  A('caused_7m', '7m verursacht', '7m verursacht', 'defense', 'red', 'Flag', 'caused_7m', null, null),

  // Disziplin
  A('yellow', 'Gelbe Karte', 'Gelb', 'discipline', 'orange', 'Square', 'yellow', null, null, { primary: true, forGoalkeeper: true }),
  A('two_min', '2-Minuten-Strafe', '2 Min', 'discipline', 'orange', 'Timer', 'two_min', null, null, { primary: true, forGoalkeeper: true }),
  A('red', 'Rote Karte', 'Rot', 'discipline', 'orange', 'Square', 'red', null, null, { forGoalkeeper: true }),
  A('blue', 'Blaue Karte', 'Blau', 'discipline', 'orange', 'Square', 'blue', null, null, { forGoalkeeper: true }),

  // Torhüter
  A('gk_save', 'Parade', 'Parade', 'gk', 'teal', 'Hand', 'gk_save', 'field', null, { primary: true, forGoalkeeper: true, forField: false }),
  A('gk_conceded', 'Gegentor', 'Gegentor', 'gk', 'red', 'CircleAlert', 'gk_conceded', 'field', null, { primary: true, forGoalkeeper: true, forField: false }),
  A('gk_save_7m', '7m gehalten', '7m gehalten', 'gk', 'teal', 'Target', 'gk_save', '7m', null, { primary: true, forGoalkeeper: true, forField: false }),
  A('gk_conceded_7m', '7m-Gegentor', '7m-Gegentor', 'gk', 'red', 'Target', 'gk_conceded', '7m', null, { primary: true, forGoalkeeper: true, forField: false }),
  A('gk_save_fb', 'Tempogegenstoß gehalten', 'TG gehalten', 'gk', 'teal', 'Zap', 'gk_save', 'fb', null, { primary: true, forGoalkeeper: true, forField: false }),
  A('gk_conceded_fb', 'Tempogegenstoß-Gegentor', 'TG-Gegentor', 'gk', 'red', 'Zap', 'gk_conceded', 'fb', null, { primary: true, forGoalkeeper: true, forField: false }),
  // Optionale Torhüter-Zusatzaktionen (dieselben Ereignistypen wie bei Feldspielern)
  A('gkx_goal', 'Tor (Torwart)', 'Tor', 'gk', 'green', 'CircleDot', 'goal', 'field', null, { forGoalkeeper: true, forField: false, defaultEnabled: false }),
  A('gkx_assist', 'Torvorlage (Torwart)', 'Assist', 'gk', 'blue', 'Handshake', 'assist', null, null, { forGoalkeeper: true, forField: false }),
  A('gkx_tf', 'Technischer Fehler (Torwart)', 'Techn. Fehler', 'gk', 'red', 'TriangleAlert', 'turnover', null, 'tech', { forGoalkeeper: true, forField: false, defaultEnabled: false }),
];

export const ACTION_BY_KEY: Record<string, ActionDef> = Object.fromEntries(ACTIONS.map((a) => [a.key, a]));

/** Findet die passende Katalog-Aktion zu einem gespeicherten Ereignis (für Anzeige/Bearbeitung). */
export function actionForEvent(e: { type: string; situation: string | null; detail: string | null }, goalkeeper = false): ActionDef | undefined {
  const matches = ACTIONS.filter((a) => a.type === e.type && (a.situation ?? null) === (e.situation ?? null) && (a.detail ?? null) === (e.detail ?? null));
  if (matches.length === 0) return ACTIONS.find((a) => a.type === e.type && (a.situation ?? null) === (e.situation ?? null));
  return matches.find((a) => (goalkeeper ? a.forGoalkeeper : a.forField)) ?? matches[0];
}

export const GROUP_LABELS: Record<ActionGroup, string> = {
  shot: 'Würfe',
  attack: 'Angriff',
  defense: 'Abwehr',
  discipline: 'Disziplin',
  gk: 'Torhüter',
};

export const DETAIL_LABELS: Record<string, string> = {
  saved: 'gehalten',
  blocked: 'geblockt',
  post: 'Pfosten/Latte',
  wide: 'vorbei',
  tech: 'technischer Fehler',
  pass: 'Fehlpass',
  catch: 'Fangfehler',
  steps: 'Schritte',
  offensive_foul: 'Stürmerfoul',
  double_dribble: 'Doppeldribbling',
  other: 'sonstiger Ballverlust',
  interception: 'abgefangener Pass',
};

export const SITUATION_LABELS: Record<string, string> = { field: 'Feld', '7m': '7m', fb: 'Tempogegenstoß' };

/** Ereignistypen, die den eigenen bzw. gegnerischen Spielstand verändern. */
export const isOwnGoal = (e: { type: string }) => e.type === 'goal';
export const isOppGoal = (e: { type: string }) => e.type === 'gk_conceded';
