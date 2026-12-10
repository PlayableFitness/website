import { createCard, demoSession, leagueAt, ownRoster, skills, sports, trainingEffect, trainingWeekProgress, trainingWeekTarget } from './game.mjs';
import { mountPartners } from './partners.mjs';
import { defaultPortrait, initialsFor, portraits } from './portraits.mjs';

const storageKey = 'iy-season-zero-v1';
const element = id => document.getElementById(id);
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short' });
const displayDate = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', weekday: 'long', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
});
let sessions = load();
let view = leagueAt(Date.now(), sessions);
let pilot = null;
let pilotReady = false;
let pilotLoading = false;
let linkToken = '';
const renderPartners = mountPartners(element);
let renderedRoster;
let rosterMembers = [];
let memberIndex = null;
const screens = [...document.querySelectorAll('.screen')];
const navigation = [...document.querySelectorAll('.tabs a')];

function showScreen(focusHeading = false) {
  const hash = location.hash.slice(1);
  const memberRoute = /^team-spieler-([1-6])$/.exec(hash);
  const tokenRoute = /^(beitreten|team-start)=([A-Za-z0-9_-]{43})$/.exec(hash);
  linkToken = tokenRoute?.[2] ?? '';
  memberIndex = memberRoute ? Number(memberRoute[1]) - 1 : null;
  const requested = memberRoute ? 'team-spieler' : tokenRoute?.[1] ?? hash;
  const screen = screens.find(page => page.id === requested) ?? screens[0];
  const visible = screen.id === 'team-spieler' && memberIndex === null ? element('mein-team') : screen;
  for (const page of screens) page.hidden = page !== visible;
  for (const link of navigation) {
    if (link.hash === '#' + visible.dataset.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  renderMember();
  if (focusHeading) {
    const heading = element(visible.getAttribute('aria-labelledby'));
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    element('screens').scrollTop = 0;
  }
}

function renderMember() {
  const member = rosterMembers[memberIndex];
  if (!member) return;
  element('member-name').textContent = member.name;
  element('member-rating').textContent = ratingText(member) + ' · ' + memberRole(member);
  const thumb = element('member-portrait');
  thumb.hidden = !member.portrait;
  if (member.portrait) setPortraitThumb(thumb, member.portrait, member.name);
  element('member-changes').textContent = skillChanges(member) || 'Keine Skill-Veränderung in diesem Zeitraum.';
  element('member-empty').hidden = member.activities.length > 0;
  element('member-activities').replaceChildren(...member.activities.map(activity => {
    const item = document.createElement('li');
    item.textContent = `${activity.label} · ${displayDate.format(activity.at)} Uhr`;
    return item;
  }));
}

function ratingText(member) {
  return `${member.ovr} OVR${member.change ? ` · +${member.change}` : ''}`;
}

function memberRole(member) {
  return member.slot === (pilot?.slot ?? 0) ? 'Du' : member.simulated ? 'Simuliert' : 'Mitspieler';
}

function setPortraitThumb(tile, choice, name) {
  const source = portraits[choice].image;
  if (!source) {
    tile.textContent = initialsFor(name);
    return;
  }
  const img = document.createElement('img');
  img.src = source;
  img.alt = '';
  tile.replaceChildren(img);
}

function renderPortrait(name, choice) {
  const portrait = portraits[choice];
  const photo = element('player-portrait');
  const monogram = element('card-monogram');
  element('card-visual').dataset.portrait = choice;
  photo.hidden = !portrait.image;
  if (portrait.image && photo.getAttribute('src') !== portrait.image) photo.src = portrait.image;
  monogram.hidden = Boolean(portrait.image);
  monogram.textContent = portrait.image ? '' : initialsFor(name);
  element('portrait-caption').textContent = (portrait.image ? 'Illustratives Portrait' : 'Karte mit Initialen') + ' · Fiktive Marken';
}

async function pilotRequest(input) {
  const response = await fetch('/play/team', input ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
  } : { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function refreshPilot(fresh = false) {
  if (fresh && pilotLoading) await pilotLoading.catch(() => {});
  if (pilotLoading) return pilotLoading;
  pilotLoading = (async () => {
    try {
      const state = await pilotRequest();
      pilot = state.mode === 'team' ? state : null;
      pilotReady = true;
      element('pilot-status').textContent = '';
      render();
    } finally {
      pilotLoading = false;
    }
  })();
  return pilotLoading;
}

function showPilotError(error) {
  element('pilot-status').textContent = error.message || 'Der Teamstand ist gerade nicht erreichbar.';
}

function pilotForm(id, status, action) {
  const form = element(id);
  const button = form.querySelector('button');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    element(status).textContent = '';
    try {
      await action();
    } catch (error) {
      element(status).textContent = error.message || 'Bitte versuch es noch einmal.';
    } finally {
      button.disabled = false;
    }
  });
}

function skillChanges(member) {
  return skills.flatMap((skill, i) => member.changes[i] ? [`${skill} +${member.changes[i]}`] : []).join(' · ');
}

function renderTrainingResult(effect, now) {
  element('training-result').hidden = !effect;
  element('spieler').classList.toggle('has-training-result', Boolean(effect));
  if (!effect) return;

  const hasImprovement = effect.changes.some(change => change > 0);
  const title = hasImprovement ? effect.label + ' gespeichert' : effect.label + ' gespeichert · Skills am Limit';
  const today = localDate.format(now);
  const tomorrow = new Date(today + 'T00:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const matchDay = localDate.format(effect.matchAt);
  const matchTime = matchDay === today ? 'heute um 18 Uhr'
    : matchDay === tomorrow.toISOString().slice(0, 10) ? 'morgen um 18 Uhr'
      : 'am ' + displayDate.format(effect.matchAt) + ' Uhr';
  const message = effect.matchAt <= now
    ? `Hat ${matchTime} für dein Team gezählt.`
    : `Zählt ${matchTime} für dein Team.`;
  if (element('trained-activity').textContent !== title) element('trained-activity').textContent = title;
  if (element('trained-match').textContent !== message) element('trained-match').textContent = message;
}

function renderReport(match) {
  const report = element('report');
  report.replaceChildren();
  if (!match) { report.textContent = 'Der erste Spielbericht erscheint nach dem Abpfiff.'; return; }
  const intro = document.createElement('p');
  const { contributions } = match;
  intro.textContent = contributions.length
    ? 'Training vor dem Anpfiff'
    : 'Vor dem Anpfiff kam kein neues Training im Team hinzu.';
  report.append(intro);
  if (!contributions.length) return;
  const list = document.createElement('ul');
  for (const member of contributions) {
    const item = document.createElement('li');
    const activities = [...new Set(member.activities.map(activity => activity.label))].join(', ');
    const changes = skillChanges(member);
    const title = document.createElement('strong');
    title.textContent = member.name + ' · ' + activities;
    item.append(title);
    if (changes) {
      const detail = document.createElement('small');
      detail.textContent = changes;
      item.append(detail);
    }
    list.append(item);
  }
  report.append(list);
}

function renderRoster(now, lastMatch) {
  const roster = pilot?.roster ?? ownRoster(sessions, now, lastMatch?.at ?? -Infinity);
  const key = JSON.stringify([pilot?.slot, lastMatch?.at, roster]);
  if (key === renderedRoster) return;
  renderedRoster = key;
  rosterMembers = roster;
  element('team-period').textContent = lastMatch ? 'Seit dem letzten Spieltag' : 'Vor dem ersten Spieltag';
  element('team-roster').replaceChildren(...roster.map((member, index) => {
    const row = document.createElement('li');
    const link = document.createElement('a');
    link.href = `#team-spieler-${index + 1}`;
    const portrait = document.createElement('span');
    portrait.className = 'portrait-thumb team-portrait';
    portrait.setAttribute('aria-hidden', 'true');
    setPortraitThumb(portrait, member.portrait ?? (member.simulated ? 'initials' : defaultPortrait), member.name);
    const player = document.createElement('span');
    player.className = 'team-player';
    const name = document.createElement('strong');
    name.textContent = member.name;
    const meta = document.createElement('small');
    meta.textContent = memberRole(member);
    player.append(name, ' ', meta);
    const latest = document.createElement('span');
    latest.className = 'team-latest';
    latest.textContent = member.activities.at(-1)?.label ?? 'Keine neue Aktivität';
    const rating = document.createElement('strong');
    rating.className = 'team-rating';
    rating.textContent = ratingText(member);
    link.append(portrait, player, rating, latest);
    row.append(link);
    return row;
  }));
  renderMember();
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(raw)) {
      return raw.filter(entry => Number.isSafeInteger(entry?.at) && Object.hasOwn(sports, entry.sport))
        .sort((a, b) => a.at - b.at);
    }
  } catch {
    // When storage is unavailable, the current tab still works.
  }
  return [];
}

function renderTable() {
  const division = Number(element('division').value);
  const standings = view.standings[division];
  element('table').replaceChildren(...standings.map((row, i) => {
    const tr = document.createElement('tr');
    if (row.name === 'LA United') tr.className = 'own';
    const values = [i + 1, row.name, row.played, row.wins, row.draws, row.losses,
      row.scored - row.conceded, row.points];
    for (const value of values) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    return tr;
  }));

  const results = view.lastResults[division] ?? [];
  element('results-title').textContent = `Letzte Spiele · Division ${division + 1}`;
  element('results').replaceChildren(...results.map(match => {
    const li = document.createElement('li');
    li.textContent = `${match.home} ${match.goals.join(':')} ${match.away}`;
    return li;
  }));
  if (!results.length) element('results').textContent = 'Noch keine Ergebnisse.';
  element('division-note').textContent = [
    'Division 1 · Platz 6 steigt ab.',
    'Division 2 · Platz 1 steigt auf, Platz 6 steigt ab.',
    'Division 3 · Platz 1 steigt auf.'
  ][division];
}

function render() {
  const now = pilot?.now ?? Date.now();
  const ownSessions = pilot?.sessions ?? sessions;
  const today = ownSessions.find(entry => entry.at <= now && localDate.format(entry.at) === localDate.format(now));
  const effect = today ? trainingEffect({ slot: pilot?.slot ?? 0, sessions: ownSessions }, today) : null;
  const active = pilot?.card ?? createCard(sessions, now);
  const previous = pilot?.baseline ?? createCard([], now);
  const selectedTier = view.tier;
  view = pilot?.league ?? leagueAt(now, sessions);
  if (selectedTier !== view.tier) element('division').value = view.tier;
  const name = pilot?.name ?? 'Matthias';
  element('player').textContent = name;
  renderPortrait(name, pilot?.portrait ?? defaultPortrait);
  element('ovr').textContent = active.ovr;
  const canInvite = pilot?.slot === 0;
  element('invite-link').hidden = !canInvite;
  element('invite-form').hidden = !canInvite;
  element('invite-slots').textContent = canInvite
    ? `${pilot.roster.filter(player => player.simulated).length - pilot.pending} freie Plätze · ${pilot.pending} offene Einladungen`
    : 'Einladungen verwaltet der Teamgründer.';
  element('training-storage').textContent = pilot
    ? 'Dein Beispieltraining zählt im gemeinsamen Teamstand.'
    : 'Beispieltrainings speichert die Demo in diesem Browser.';
  renderPartners(active.ovr);
  renderTrainingResult(effect, now);
  element('skills').replaceChildren(...skills.map((skill, i) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    const value = document.createElement('strong');
    label.textContent = skill;
    value.textContent = active.values[i];
    row.append(label, value);
    const change = effect ? effect.changes[i] : active.values[i] - previous.values[i];
    if (effect && change > 0) row.classList.add('just-improved');
    if (change) {
      const delta = document.createElement('small');
      delta.textContent = `+${change}`;
      row.append(delta);
    }
    return row;
  }));

  const weekEntries = pilot && pilot.slot !== 0 ? ownSessions : [demoSession, ...ownSessions];
  const { days, streak } = trainingWeekProgress(weekEntries, now);
  const counted = Math.min(days, trainingWeekTarget);
  element('days').textContent = `${counted} von ${trainingWeekTarget} Tagen`;
  element('progress').max = trainingWeekTarget;
  element('progress').value = counted;
  element('goal-note').textContent = counted === trainingWeekTarget ? 'Wochenziel erreicht.' : counted === trainingWeekTarget - 1
    ? 'Noch ein Trainingstag bis zu deinem Wochenziel.' : 'Drei Trainingstage in dieser Woche.';
  element('training-streak').textContent = streak === 1 ? '1 Woche in Folge' : `${streak} Wochen in Folge`;
  element('add').disabled = !pilotReady || Boolean(today);
  element('training-note').textContent = today
    ? `${sports[today.sport].label} zählt für ${today.at <= (view.lastMatch?.at ?? 0) ? 'den letzten' : 'den nächsten'} Spieltag.`
    : '';

  const result = view.lastMatch;
  element('match').textContent = result ? `${result.home} gegen ${result.away}` : 'Erstes Match steht bevor';
  element('score').textContent = result ? result.goals.join(' : ') : '– : –';
  renderReport(result);
  renderRoster(now, result);
  const nextMatch = view.nextMatch;
  element('next-match').textContent = nextMatch ? `${nextMatch.home} gegen ${nextMatch.away}` : 'Nächster Anpfiff';
  element('season').textContent = `Saison ${view.season} · Spieltag ${view.nextDay} · Division ${view.tier + 1}`;
  element('next').textContent = `${displayDate.format(view.next)} Uhr`;
  element('movement').textContent = view.seasonMove
    ? `Letztes Saisonende · LA United spielte in Division ${view.seasonMove.from} und startet in Division ${view.seasonMove.to}.`
    : '';
  renderTable();
}

element('division').value = view.tier;
element('division').addEventListener('change', renderTable);
for (const [id, sport] of Object.entries(sports)) {
  const option = document.createElement('option');
  option.value = id;
  option.textContent = sport.optionLabel ?? sport.label;
  element('activity').append(option);
}
function renderActivityPreview() {
  const { delta } = sports[element('activity').value];
  element('activity-preview').textContent = skillChanges({ changes: delta });
}
element('activity').addEventListener('change', renderActivityPreview);
renderActivityPreview();
window.addEventListener('hashchange', () => showScreen(true));
element('training').addEventListener('submit', async event => {
  event.preventDefault();
  if (element('add').disabled) return;
  const at = Date.now();
  const sport = element('activity').value;
  if (pilot) {
    element('add').disabled = true;
    try {
      await pilotRequest({ action: 'activity', sport });
      await refreshPilot(true);
      location.hash = 'spieler';
    } catch (error) {
      element('add').disabled = false;
      element('training-note').textContent = error.message;
    }
    return;
  }
  if (!Object.hasOwn(sports, sport) || sessions.some(entry => localDate.format(entry.at) === localDate.format(at))) return;
  sessions = [...sessions, { at, sport }];
  try {
    localStorage.setItem(storageKey, JSON.stringify(sessions));
  } catch {
    // The sample remains available until this tab closes.
  }
  render();
  location.hash = 'spieler';
});
pilotForm('setup-form', 'setup-status', async () => {
  await pilotRequest({ action: 'activate', token: linkToken, sessions });
  await refreshPilot(true);
  location.replace('#mein-team');
});
for (const [choice, portrait] of Object.entries(portraits)) {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'portrait';
  radio.value = choice;
  radio.checked = choice === 'initials';
  const tile = document.createElement('span');
  tile.className = 'portrait-thumb';
  tile.setAttribute('aria-hidden', 'true');
  if (choice === 'initials') tile.id = 'join-initials';
  setPortraitThumb(tile, choice, '');
  const caption = document.createElement('span');
  caption.textContent = portrait.label;
  label.append(radio, tile, caption);
  element('portrait-options').append(label);
}
element('join-name').addEventListener('input', event => {
  element('join-initials').textContent = initialsFor(event.target.value);
});
pilotForm('join-form', 'join-status', async () => {
  const portrait = new FormData(element('join-form')).get('portrait');
  await pilotRequest({ action: 'join', token: linkToken, name: element('join-name').value, adult: element('join-age').checked, portrait });
  await refreshPilot(true);
  location.replace('#spieler');
});
pilotForm('invite-form', 'invite-status', async () => {
  const email = element('invite-email').value.trim();
  const { invite } = await pilotRequest({ action: 'invite' });
  const url = new URL('/play', location.origin);
  url.hash = 'beitreten=' + invite;
  element('invite-url').value = url.href;
  const body = 'Spiel bei LA United mit. Öffne diesen Link und wähle deinen Spielernamen:\n\n' + url.href;
  const recipient = encodeURIComponent(email).replace('%40', '@');
  element('invite-mail').href = `mailto:${recipient}?subject=${encodeURIComponent('Deine Einladung zu LA United')}&body=${encodeURIComponent(body)}`;
  element('invite-created').hidden = false;
  element('invite-status').textContent = 'Einladung erstellt. Öffne die E-Mail oder kopiere den Link.';
  refreshPilot(true).catch(showPilotError);
});
element('copy-invite').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(element('invite-url').value);
    element('invite-status').textContent = 'Einladungslink kopiert.';
  } catch {
    element('invite-url').select();
    element('invite-status').textContent = 'Der Einladungslink ist markiert und kann kopiert werden.';
  }
});
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  sessions = load();
  render();
});
window.addEventListener('focus', () => refreshPilot().catch(showPilotError));
setInterval(() => {
  if (document.hidden) return;
  if (pilot || !pilotReady) refreshPilot().catch(showPilotError);
  else render();
}, 15_000);
render();
showScreen();
refreshPilot().catch(showPilotError);
