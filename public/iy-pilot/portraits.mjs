export const portraits = Object.freeze({
  woman: { label: 'Weibliches Portrait', image: '/iy-pilot/player-portrait-woman.webp' },
  man: { label: 'Männliches Portrait', image: '/iy-pilot/player-portrait.webp' },
  initials: { label: 'Karte mit Initialen', image: null }
});

export const defaultPortrait = 'man';

export function initialsFor(name) {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return 'LA';
  const ends = words.length === 1 ? words : [words[0], words.at(-1)];
  return ends.map(word => Array.from(word)[0].toLocaleUpperCase('de-DE')).join('');
}
