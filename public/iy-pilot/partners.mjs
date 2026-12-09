// Keep the partner IDs stable so a browser's existing selections survive a rename.
export const catalog = {
  outfitter: [
    { id: 'neravo', name: 'Yelvero Teamwear', category: 'Regionale Teamwear', ovr: 55, colors: ['#153c36', '#25786c', '#9bf2df'] },
    { id: 'velqora', name: 'Kordavi Sport', category: 'Spezialist für Trainingsshirts', ovr: 55, colors: ['#49212c', '#96394f', '#ffc2b2'] },
    { id: 'torvani', name: 'Arveniq Athletics', category: 'Überregionale Sportswear-Marke', ovr: 65, colors: ['#3b3e22', '#818448', '#edf4b7'] },
    { id: 'kaventra', name: 'Vantaro Performance', category: 'Nationale Ausrüstermarke', ovr: 75, colors: ['#24304c', '#3f61a5', '#b2d8ff'] },
    { id: 'vorqen', name: 'Oryvex Sportswear', category: 'Internationale Sportswear-Marke', ovr: 85, colors: ['#322342', '#724d92', '#efcfff'] }
  ],
  shirt: [
    { id: 'bruvello', name: 'Felsröst', tagline: 'Kaffeerösterei', category: 'Regionale Kaffeerösterei', ovr: 55 },
    { id: 'lendavo', name: 'Tretivo', category: 'Regionaler Fahrradverleih', ovr: 55 },
    { id: 'zarvena', name: 'Quellava', category: 'Überregionale Getränkemarke', ovr: 65 },
    { id: 'velmora', name: 'Weitnest', category: 'Nationale Marke für Unterkünfte', ovr: 75 },
    { id: 'talovex', name: 'Auvoriq', category: 'Internationale Marke für Audiotechnik', ovr: 85 }
  ]
};

const partnerKey = 'iy-season-zero-demo-partners';

export function availablePartner(slot, id, ovr) {
  return catalog[slot].find(partner => partner.id === id && ovr >= partner.ovr);
}

export function mountPartners(element) {
  const preferences = { outfitter: 'neravo', shirt: 'bruvello' };
  try {
    const saved = JSON.parse(localStorage.getItem(partnerKey));
    if (typeof saved?.outfitter === 'string') preferences.outfitter = saved.outfitter;
    if (typeof saved?.shirt === 'string') preferences.shirt = saved.shirt;
  } catch {
    // The sample selection still works in this tab.
  }

  const inputs = {};
  for (const [slot, container, empty] of [
    ['outfitter', 'outfitters', 'Kein Ausrüster'],
    ['shirt', 'sponsors', 'Kein Trikotsponsor']
  ]) {
    inputs[slot] = [{ id: '', name: empty, ovr: 0 }, ...catalog[slot]].map(choice => {
      const row = document.createElement('label');
      row.className = 'partner-choice';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = slot;
      input.value = choice.id;
      const title = document.createElement('span');
      title.textContent = choice.name;
      if (choice.category) {
        const category = document.createElement('small');
        category.textContent = choice.category;
        title.append(category);
      }
      const level = document.createElement('span');
      level.className = 'partner-level';
      if (choice.ovr) level.textContent = `ab ${choice.ovr} OVR`;
      row.append(input, title, level);
      element(container).append(row);
      input.addEventListener('change', () => {
        if (input.disabled || !input.checked) return;
        preferences[slot] = choice.id;
        try {
          localStorage.setItem(partnerKey, JSON.stringify(preferences));
        } catch {
          // The sample selection remains available until this tab closes.
        }
        render(currentOvr);
      });
      return { input, row, choice };
    });
  }

  let currentOvr;
  function render(ovr) {
    currentOvr = ovr;
    const outfit = availablePartner('outfitter', preferences.outfitter, ovr);
    const sponsor = availablePartner('shirt', preferences.shirt, ovr);
    for (const [slot, selection] of [['outfitter', outfit], ['shirt', sponsor]]) {
      for (const { input, row, choice } of inputs[slot]) {
        input.disabled = ovr < choice.ovr;
        input.checked = (selection?.id ?? '') === choice.id;
        row.classList.toggle('locked', input.disabled);
      }
    }

    const jersey = element('kit-shirt');
    const [, color, trim] = outfit?.colors ?? ['#2a5147', '#356c5e', '#72e9c7'];
    jersey.style.setProperty('--kit-color', color);
    jersey.style.setProperty('--kit-trim', trim);
    element('kit-maker').textContent = outfit?.name.split(' ')[0] ?? '';
    const sponsorMark = element('kit-sponsor');
    sponsorMark.hidden = !sponsor;
    sponsorMark.dataset.brand = sponsor?.id ?? '';
    element('kit-sponsor-name').textContent = sponsor?.name ?? '';
    const sponsorTag = element('kit-sponsor-tag');
    sponsorTag.textContent = sponsor?.tagline ?? '';
    sponsorTag.hidden = !sponsor?.tagline;
    element('card-outfitter').textContent = outfit?.name ?? 'Kein Ausrüster';
    element('card-shirt').textContent = sponsor?.name ?? 'Kein Trikotsponsor';
    element('kit-description').textContent = [
      'LA-United-Trikot',
      outfit ? 'Ausrüster: ' + outfit.name : 'ohne Ausrüster',
      sponsor ? 'Trikotsponsor: ' + sponsor.name : 'ohne Trikotsponsor'
    ].join('. ');
    for (const [slot, id] of [['outfitter', 'next-partners'], ['shirt', 'next-sponsors']]) {
      const next = catalog[slot].find(partner => partner.ovr > ovr);
      const message = next ? `Weitere Marken ab ${next.ovr} OVR.` : 'Alle Marken sind verfügbar.';
      const status = element(id);
      if (status.textContent !== message) status.textContent = message;
    }
  }

  return render;
}
