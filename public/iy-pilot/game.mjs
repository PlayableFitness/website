const dayMs = 86_400_000;
const epoch = Date.UTC(2026, 11, 6);
// The first two matchdays retain their original schedule.
const firstDailyRound = 2;
const dailyEpoch = Date.UTC(2026, 11, 10);
const berlinHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23'
});
const berlinDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short' });
export const trainingWeekTarget = 3;

function mondayOf(day) {
  const date = new Date(day + 'T00:00:00Z');
  return date.getTime() - ((date.getUTCDay() + 6) % 7) * dayMs;
}

export function trainingWeekProgress(entries, now) {
  const days = new Set(entries.filter(entry => entry.at <= now).map(entry => berlinDate.format(entry.at)));
  const weeks = new Map();
  for (const day of days) {
    const monday = mondayOf(day);
    weeks.set(monday, (weeks.get(monday) ?? 0) + 1);
  }
  const thisWeek = mondayOf(berlinDate.format(now));
  const count = weeks.get(thisWeek) ?? 0;
  const weekMs = 7 * dayMs;
  let monday = count >= trainingWeekTarget ? thisWeek : thisWeek - weekMs;
  let streak = 0;
  while (weeks.get(monday) >= trainingWeekTarget) {
    streak++;
    monday -= weekMs;
  }
  return { days: count, streak };
}
export const skills = ['Pace', 'Ausdauer', 'Kraft', 'Technik', 'Mobility', 'Discipline'];
export const sports = {
  run: { label: 'Lockerer Lauf', optionLabel: 'Laufen', delta: [1, 2, 0, 0, 0, 1] },
  padel: { label: 'Padel', delta: [0, 0, 0, 2, 1, 1] },
  swim: { label: 'Schwimmen', delta: [0, 2, 0, 0, 1, 1] },
  football: { label: 'Fußballtraining', optionLabel: 'Fußball', delta: [1, 0, 0, 2, 0, 1] },
  fitness: { label: 'Fitness', delta: [0, 0, 1, 0, 2, 1] },
  strength: { label: 'Krafttraining', optionLabel: 'Kraftsport', delta: [0, 0, 2, 0, 0, 1] },
  martialArts: { label: 'Kampfsport', delta: [0, 0, 1, 2, 0, 1] }
};
export const initialDivisions = [
  ['Köln Athletic', 'Rhein Rovers', 'Hamburg Nord', 'Dresden City', 'Bremen Eleven', 'Stuttgart 06'],
  ['Mainz Union', 'Kiel Sporting', 'Munich City', 'Leipzig Tempo', 'Essen Crew', 'Dortmund Nord'],
  ['LA United', 'Berlin Ballers', 'Urban Runners', 'Mannheim Six', 'Heidelberg 96', 'Worms United']
];
const humanTeam = 'LA United';
const baseline = [59, 60, 53, 56, 55, 58];
// Start training the demo teammates after the last already published match.
const teammateTrainingStart = 1;
const demoTeammates = [
  { name: 'Leon', sport: sports.football, hours: 1, interval: 1 },
  { name: 'Mika', sport: sports.run, hours: 17, interval: 2 },
  { name: 'Samir', sport: sports.strength, hours: 2, interval: 1 },
  { name: 'Jona', sport: sports.swim, hours: 20, interval: 2 },
  { name: 'Noah', sport: sports.padel, hours: 21, interval: 1 }
];
const teams = Object.fromEntries(initialDivisions.flatMap((division, tier) => division.map((name, index) => {
  const members = Array.from({length: 6}, (_, slot) => skills.map((_, i) =>
    63 - tier * 4 + ((index * 7 + slot * 3 + i * 5) % 9) - 4 + (index === i ? 4 : 0)
  ));
  if (name === humanTeam) members[0] = baseline;
  return [name, members];
})));

export function kickoff(round) {
  const day = round < firstDailyRound
    ? epoch + round * 3 * dayMs
    : dailyEpoch + (round - firstDailyRound) * dayMs;
  const utc18 = day + 18 * 3_600_000;
  return utc18 - (Number(berlinHour.format(utc18)) - 18) * 3_600_000;
}
export const demoSession = Object.freeze({ at: kickoff(0) - dayMs, sport: 'run' });
export function doneAt(now) {
  if (now < kickoff(0)) return -1;
  let round = now < dailyEpoch
    ? Math.floor((now - epoch) / (3 * dayMs))
    : firstDailyRound + Math.floor((now - dailyEpoch) / dayMs);
  while (round > 0 && kickoff(round) > now) round--;
  return round;
}

export function createCard(entries, at) {
  return cardFrom(baseline, [demoSession, ...entries], at);
}

function cardFrom(startingValues, entries, at) {
  const eligible = entries.filter(entry => entry.at <= at);
  const values = startingValues.map((value, i) => Math.min(99,
    value + eligible.reduce((sum, entry) => sum + sports[entry.sport].delta[i], 0)));
  return { values, ovr: overall(values) };
}

function overall(values) {
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function teammateAt(slot, at) {
  const { sport, hours, interval } = demoTeammates[slot - 1];
  const round = doneAt(at);
  let count = Math.max(0, Math.floor((round - teammateTrainingStart) / interval) + 1);
  const timeFor = number => kickoff(teammateTrainingStart + (number - 1) * interval) + hours * 3_600_000;
  if (count && timeFor(count) > at) count--;
  const values = teams[humanTeam][slot].map((value, i) => Math.min(99, value + count * sport.delta[i]));
  return { values, ovr: overall(values), lastTraining: count ? { at: timeFor(count), label: sport.label } : null };
}

export function participantCard(member, at) {
  if (!member.slot) return createCard(member.sessions, at);
  return cardFrom(teams[humanTeam][member.slot], member.sessions, at);
}

export function trainingEffect(member, entry) {
  const before = participantCard(member, entry.at - 1);
  const after = participantCard(member, entry.at);
  return {
    label: sports[entry.sport].label,
    changes: after.values.map((value, i) => value - before.values[i]),
    matchAt: kickoff(doneAt(entry.at - 1) + 1)
  };
}

export function ownRoster(sessions, now, since, guests = []) {
  const player = createCard(sessions, now);
  const playerBefore = createCard(sessions, since);
  const activity = [demoSession, ...sessions].filter(entry => entry.at > since && entry.at <= now)
    .map(entry => ({ at: entry.at, label: sports[entry.sport].label }));
  const row = (slot, name, current, previous, activities, simulated) => ({
    slot, name, simulated, ovr: current.ovr, change: current.ovr - previous.ovr,
    activities, changes: current.values.map((value, i) => value - previous.values[i])
  });
  return [
    row(0, 'Matthias', player, playerBefore, activity, false),
    ...demoTeammates.map(({ name }, i) => {
      const slot = i + 1;
      const guest = guests.find(member => member.slot === slot && member.joinedAt <= now);
      if (guest) {
        const current = participantCard(guest, now);
        const previous = participantCard(guest, since);
        const activities = guest.sessions.filter(entry => entry.at > since && entry.at <= now)
          .map(entry => ({ at: entry.at, label: sports[entry.sport].label }));
        return row(slot, guest.name, current, previous, activities, false);
      }
      const current = teammateAt(slot, now);
      const previous = teammateAt(slot, since);
      const activity = current.lastTraining;
      return row(slot, name, current, previous, activity?.at > since ? [activity] : [], true);
    })
  ];
}

function pairings(division, matchday) {
  const circle = [...division];
  for (let i = 0; i < matchday % 5; i++) circle.splice(1, 0, circle.pop());
  return [0, 1, 2].map(i => {
    const pair = [circle[i], circle[5 - i]];
    return ((matchday % 5 + i) % 2 !== 0) === (matchday >= 5) ? pair : pair.reverse();
  });
}

function random(round, match, step) {
  let bits = Math.imul(round + 37, 1618033989) ^ Math.imul(match + 13, 747796405) ^ Math.imul(step + 11, 2891336453);
  bits = Math.imul(bits ^ (bits >>> 16), 2246822519);
  return ((bits ^ (bits >>> 13)) >>> 0) / 4294967296;
}

function teamSkills(name, player, at, guests) {
  const roster = name === humanTeam
    ? [player.values, ...demoTeammates.map((_, i) => {
      const slot = i + 1;
      const guest = guests.find(member => member.slot === slot && member.joinedAt <= at);
      return guest ? participantCard(guest, at).values : teammateAt(slot, at).values;
    })]
    : teams[name];
  return skills.map((_, i) => roster.reduce((sum, values) => sum + values[i], 0) / roster.length);
}

function fixture(home, away, player, sessions, round, match, at, guests) {
  const ratings = [teamSkills(home, player, at, guests), teamSkills(away, player, at, guests)];
  const goals = ratings.map((own, side) => {
    const opponent = ratings[1 - side];
    const attack = 0.21 + (own[0] + own[3] - opponent[2] - opponent[4]) / 125;
    return Array.from({length: 6}, (_, shot) => random(round, match, side * 8 + shot))
      .filter(chance => chance < Math.max(0.08, Math.min(0.45, attack))).length;
  });
  const side = [home, away].indexOf(humanTeam);
  let contributions = [];
  if (side >= 0) {
    const since = kickoff(round - 1);
    const activeGuests = guests.filter(member => member.joinedAt <= at);
    const recent = [demoSession, ...sessions, ...activeGuests.flatMap(member => member.sessions)]
      .filter(entry => entry.at <= at && entry.at > since)
      .reduce((latest, entry) => !latest || entry.at >= latest.at ? entry : latest, null);
    if (recent) {
      const { delta } = sports[recent.sport];
      const guest = activeGuests.find(member => member.sessions.includes(recent));
      const current = guest ? participantCard(guest, at) : player;
      const value = current.values[delta.indexOf(Math.max(...delta))];
      const chance = random(round, match, 19);
      if (chance < Math.min(0.45, 0.16 + (value - 50) / 100)) goals[side]++;
    }
    contributions = ownRoster(sessions, at, since, guests).filter(member => member.activities.length);
  }
  return { home, away, goals, contributions, at };
}

const blankStats = name => ({ name, played: 0, wins: 0, draws: 0, losses: 0, scored: 0, conceded: 0, points: 0 });
function record(stats, scored, conceded) {
  stats.played++;
  stats.scored += scored;
  stats.conceded += conceded;
  if (scored > conceded) { stats.wins++; stats.points += 3; }
  else if (scored === conceded) { stats.draws++; stats.points++; }
  else stats.losses++;
}
function rankings(table) {
  return table.map(rows => Object.values(rows).sort((a, b) =>
    b.points - a.points || (b.scored - b.conceded) - (a.scored - a.conceded) ||
    b.scored - a.scored || a.name.localeCompare(b.name, 'de')));
}
function newTable(divisions) {
  return divisions.map(division => Object.fromEntries(division.map(name => [name, blankStats(name)])));
}
function promote(tables) {
  const divisions = tables.map(rows => rows.map(row => row.name));
  for (let tier = 0; tier < divisions.length - 1; tier++) {
    divisions[tier][5] = tables[tier + 1][0].name;
    divisions[tier + 1][0] = tables[tier][5].name;
  }
  return divisions;
}

export function leagueAt(now, sessions, guests = []) {
  const lastRound = doneAt(now);
  let divisions = initialDivisions.map(division => [...division]);
  let table = newTable(divisions);
  let lastMatch = null;
  let lastResults = [];
  let seasonMove = null;

  for (let round = 0; round <= lastRound; round++) {
    const at = kickoff(round);
    const player = createCard(sessions, at);
    lastResults = divisions.map((division, tier) => pairings(division, round % 10).map(([home, away], i) => {
      const match = fixture(home, away, player, sessions, round, tier * 3 + i, at, guests);
      record(table[tier][home], ...match.goals);
      record(table[tier][away], ...[...match.goals].reverse());
      if (home === humanTeam || away === humanTeam) lastMatch = match;
      return match;
    }));

    if (round % 10 === 9) {
      const before = divisions.findIndex(division => division.includes(humanTeam));
      const ordered = rankings(table);
      divisions = promote(ordered);
      const after = divisions.findIndex(division => division.includes(humanTeam));
      seasonMove = { from: before + 1, to: after + 1 };
      table = newTable(divisions);
    }
  }

  const tier = divisions.findIndex(division => division.includes(humanTeam));
  const nextRound = lastRound + 1;
  const [home, away] = pairings(divisions[tier], nextRound % 10).find(pair => pair.includes(humanTeam));

  return {
    standings: rankings(table), lastMatch, lastResults, seasonMove,
    tier, nextMatch: { home, away },
    next: kickoff(nextRound), season: Math.floor(nextRound / 10) + 1,
    nextDay: nextRound % 10 + 1
  };
}
