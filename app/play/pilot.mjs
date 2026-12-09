import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { BlobPreconditionFailedError, get, put } from '@vercel/blob';
import { demoSession, leagueAt, ownRoster, participantCard, sports } from '../../public/iy-pilot/game.mjs';
import { defaultPortrait, portraits } from '../../public/iy-pilot/portraits.mjs';

const day = 86_400_000;
const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short' });
const cookieName = '__Secure-iy-pilot';
export const sessionLifetime = 90 * day;
const access = 'private';
const path = process.env.VERCEL_ENV === 'production' ? 'iy-pilot/team.json' : 'iy-pilot-preview/team.json';

export const digest = value => createHash('sha256').update(value).digest('hex');
const issueToken = () => randomBytes(32).toString('base64url');

export class PilotError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readTeam() {
  const blob = await get(path, { access, useCache: false });
  if (!blob) return { state: { players: [], invitations: [] }, etag: null };
  return { state: await new Response(blob.stream).json(), etag: blob.blob.etag };
}

export async function changeTeam(change) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { state, etag } = await readTeam();
    const result = change(state, Date.now());
    try {
      await put(path, JSON.stringify(state), {
        access, cacheControlMaxAge: 60, contentType: 'application/json',
        addRandomSuffix: false, ...(etag ? { allowOverwrite: true, ifMatch: etag } : {})
      });
      return result;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError) continue;
      if (!etag && (await readTeam()).etag) continue;
      throw error;
    }
  }
  throw new PilotError(409, 'Bitte versuch es noch einmal.');
}

function isToken(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

function getMember(state, token, now) {
  if (!isToken(token)) return null;
  const hash = digest(token);
  return state.players.find(member => member.sessionHash === hash && member.sessionExpires > now) ?? null;
}

function requireMember(state, token, now) {
  const member = getMember(state, token, now);
  if (!member) throw new PilotError(401, 'Du bist für dieses Team gerade nicht angemeldet.');
  return member;
}

function newMember(slot, name, now, sessions = [], portrait = defaultPortrait) {
  const token = issueToken();
  return { token, member: { slot, name, joinedAt: now, sessionHash: digest(token), sessionExpires: now + sessionLifetime, sessions, portrait } };
}

function demoHistory(raw, now) {
  if (!Array.isArray(raw)) return [];
  const byDay = new Map();
  for (const entry of raw.slice(0, 400)) {
    if (!Number.isSafeInteger(entry?.at) || entry.at < demoSession.at || entry.at > now || !Object.hasOwn(sports, entry.sport)) continue;
    const key = date.format(entry.at);
    if (!byDay.has(key)) byDay.set(key, { at: entry.at, sport: entry.sport });
  }
  return [...byDay.values()].sort((a, b) => a.at - b.at);
}

export function activate(state, now, input) {
  const expected = process.env.IY_PILOT_OWNER_HASH;
  if (!isToken(input.token) || !/^[a-f0-9]{64}$/.test(expected ?? '') ||
      !timingSafeEqual(Buffer.from(digest(input.token), 'hex'), Buffer.from(expected, 'hex'))) {
    throw new PilotError(403, 'Dieser Einrichtungslink ist ungültig.');
  }
  if (state.players.length) throw new PilotError(409, 'LA United wurde bereits eingerichtet.');
  const { token, member } = newMember(0, 'Matthias', now, demoHistory(input.sessions, now));
  state.players.push(member);
  return { token };
}

export function createInvitation(state, now, token) {
  if (requireMember(state, token, now).slot !== 0) throw new PilotError(403, 'Einladen kann nur der Teamgründer.');
  state.invitations = state.invitations.filter(invite => invite.expires > now);
  const taken = new Set([...state.players, ...state.invitations].map(record => record.slot));
  const slot = [1, 2, 3, 4, 5].find(candidate => !taken.has(candidate));
  if (!slot) throw new PilotError(409, 'Alle Computerplätze sind belegt oder für Einladungen reserviert.');
  const invite = issueToken();
  const expires = now + 7 * day;
  state.invitations.push({ slot, hash: digest(invite), expires });
  return { invite, expires };
}

export function joinTeam(state, now, input, activeToken) {
  if (getMember(state, activeToken, now)) {
    throw new PilotError(409, 'In diesem Browser ist bereits ein Spieler angemeldet. Öffne die Einladung auf dem Gerät des Mitspielers.');
  }
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/gu, ' ') : '';
  if (!name || name.length > 32 || /[\p{Cc}\p{Cf}]/u.test(name)) throw new PilotError(400, 'Gib einen Spielernamen mit 1 bis 32 Zeichen ein.');
  if (input.adult !== true) throw new PilotError(400, 'Bestätige bitte, dass du mindestens 18 Jahre alt bist.');
  const portrait = input.portrait ?? defaultPortrait;
  if (typeof portrait !== 'string' || !Object.hasOwn(portraits, portrait)) throw new PilotError(400, 'Wähle ein Portrait oder die Karte mit Initialen.');
  const hash = isToken(input.token) ? digest(input.token) : '';
  const invitation = state.invitations.find(invite => invite.hash === hash && invite.expires > now);
  if (!invitation) throw new PilotError(410, 'Die Einladung ist abgelaufen oder wurde schon verwendet.');
  const { token, member } = newMember(invitation.slot, name, now, [], portrait);
  state.players.push(member);
  state.invitations = state.invitations.filter(invite => invite !== invitation);
  return { token };
}

export function addActivity(state, now, token, sport) {
  const member = requireMember(state, token, now);
  if (typeof sport !== 'string' || !Object.hasOwn(sports, sport)) throw new PilotError(400, 'Wähle eine Sportart.');
  const today = date.format(now);
  if (member.sessions.some(entry => date.format(entry.at) === today)) throw new PilotError(409, 'Für heute hast du bereits ein Training hinzugefügt.');
  member.sessions.push({ sport, at: now });
  return {};
}

export function sessionCookie(token) {
  return `${cookieName}=${token}; Max-Age=${sessionLifetime / 1000}; Path=/play; HttpOnly; Secure; SameSite=Lax`;
}

export function requestToken(request) {
  return request.headers.get('cookie')?.split('; ').find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

export async function teamView(token) {
  if (!isToken(token)) return { mode: 'demo' };
  const { state } = await readTeam();
  const now = Date.now();
  const member = getMember(state, token, now);
  if (!member) return { mode: 'demo' };
  const owner = state.players.find(player => player.slot === 0);
  const guests = state.players.filter(player => player.slot !== 0);
  const league = leagueAt(now, owner.sessions, guests);
  const profile = player => player.portrait ?? defaultPortrait;
  return {
    mode: 'team', slot: member.slot, name: member.name, portrait: profile(member), sessions: member.sessions, now, league,
    card: participantCard(member, now), baseline: participantCard({ ...member, sessions: [] }, now),
    roster: ownRoster(owner.sessions, now, league.lastMatch?.at ?? -Infinity, guests).map(row => {
      const player = state.players.find(player => player.slot === row.slot);
      return player ? { ...row, portrait: profile(player) } : row;
    }),
    pending: member.slot === 0 ? state.invitations.filter(invite => invite.expires > now).length : 0
  };
}
