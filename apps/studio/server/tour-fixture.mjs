// Enregistreur factice : un journal valide et ses captures, pour tester sans l'extension.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);

export function fakeTour() {
  const journal = {
    version: 1,
    startedAt: '2026-10-09T10:02:11Z',
    endedAt: '2026-10-09T10:07:40Z',
    target: 'https://app.example.com',
    events: [
      { t: 0, type: 'navigate', url: 'https://app.example.com/login', title: 'Connexion' },
      { t: 4200, type: 'input', field: { label: 'Email', kind: 'email' }, value: 'demo@example.com' },
      { t: 5100, type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true },
      { t: 6000, type: 'click', target: { role: 'button', text: 'Se connecter' }, url: 'https://app.example.com/login' },
      { t: 9300, type: 'navigate', url: 'https://app.example.com/dashboard', title: 'Tableau de bord', shot: 's04' },
      { t: 12000, type: 'click', target: { role: 'button', text: 'Nouveau rapport' } },
      { t: 13500, type: 'input', field: { label: 'Nom du rapport', kind: 'text' }, value: 'Ventes T3' },
      { t: 14800, type: 'submit' },
      { t: 15200, type: 'mark', note: 'Rapport créé', shot: 's09' },
    ],
    shots: [
      { id: 's04', t: 9300, url: 'https://app.example.com/dashboard', file: 's04.png' },
      { id: 's09', t: 15200, url: 'https://app.example.com/dashboard', file: 's09.png' },
    ],
  };
  return { journal, files: { 's04.png': PNG, 's09.png': PNG } };
}
