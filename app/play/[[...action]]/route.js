import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  activate, addActivity, changeTeam, createInvitation, joinTeam, PilotError, requestToken, sessionCookie, teamView
} from '../pilot.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

function json(data, status = 200, cookie) {
  return Response.json(data, { status, headers: cookie ? { ...headers, 'Set-Cookie': cookie } : headers });
}

function failure(error) {
  if (error instanceof PilotError) return json({ error: error.message }, error.status);
  console.error('IY team request failed', error?.name);
  return json({ error: 'Der Teamstand ist gerade nicht erreichbar. Bitte versuch es noch einmal.' }, 503);
}

export async function GET(request, { params }) {
  const { action = [] } = await params;
  if (!action.length) {
    const html = await readFile(join(process.cwd(), 'app/play/demo.html'), 'utf8');
    return new Response(html, {
      headers: {
        ...headers,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
      }
    });
  }
  if (action.length !== 1 || action[0] !== 'team') return json({ error: 'Seite nicht gefunden.' }, 404);
  try {
    return json(await teamView(requestToken(request)));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request, { params }) {
  const { action = [] } = await params;
  if (action.length !== 1 || action[0] !== 'team') return json({ error: 'Seite nicht gefunden.' }, 404);
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  const localhost = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? '');
  if (!host || (origin !== 'https://' + host && !(localhost && origin === 'http://' + host))) {
    return json({ error: 'Ungültige Anfrage.' }, 403);
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Ungültige Anfrage.' }, 415);
  const raw = await request.text();
  if (raw.length > 45_000) return json({ error: 'Die Anfrage ist zu groß.' }, 413);
  let input;
  try { input = JSON.parse(raw); } catch { return json({ error: 'Ungültige Anfrage.' }, 400); }
  if (!input || typeof input !== 'object') return json({ error: 'Ungültige Anfrage.' }, 400);
  const token = requestToken(request);
  try {
    switch (input.action) {
      case 'activate':
      case 'join': {
        const { token: issued } = await changeTeam((state, now) =>
          input.action === 'activate' ? activate(state, now, input) : joinTeam(state, now, input, token));
        return json({}, 200, sessionCookie(issued));
      }
      case 'invite':
        return json(await changeTeam((state, now) => createInvitation(state, now, token)));
      case 'activity':
        return json(await changeTeam((state, now) => addActivity(state, now, token, input.sport)));
      default:
        return json({ error: 'Ungültige Anfrage.' }, 400);
    }
  } catch (error) {
    return failure(error);
  }
}
