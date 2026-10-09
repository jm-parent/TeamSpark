// Remplace l'extension en développement : même journal, même envoi (PUT /ext/tours/:id) que l'extension réelle.
export function fakeJournal(target: string, now = Date.now()) {
  const origin = new URL(target).origin;
  return {
    version: 1,
    startedAt: new Date(now - 329_000).toISOString(),
    endedAt: new Date(now).toISOString(),
    target: origin,
    events: [
      { t: 0, type: 'navigate', url: `${origin}/login`, title: 'Connexion' },
      { t: 4200, type: 'input', field: { label: 'Email', kind: 'email' }, value: 'demo@example.com' },
      { t: 5100, type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true },
      { t: 6000, type: 'click', target: { role: 'button', text: 'Se connecter' }, url: `${origin}/login` },
      { t: 9300, type: 'navigate', url: `${origin}/dashboard`, title: 'Tableau de bord', shot: 's04' },
      { t: 12000, type: 'click', target: { role: 'button', text: 'Nouveau rapport' } },
      { t: 13500, type: 'input', field: { label: 'Nom du rapport', kind: 'text' }, value: 'Ventes T3' },
      { t: 14800, type: 'submit' },
      { t: 15200, type: 'mark', note: 'Rapport créé', shot: 's09' },
    ],
    shots: [
      { id: 's04', t: 9300, url: `${origin}/dashboard`, file: 's04.png' },
      { id: 's09', t: 15200, url: `${origin}/dashboard`, file: 's09.png' },
    ],
  };
}

function placeholder(label: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000038';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#ffc33c';
  g.font = 'bold 64px sans-serif';
  g.fillText(label, 80, 200);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas indisponible.'))), 'image/png'));
}

export async function simulateTour(t: { id: string; token: string; target: string }) {
  const form = new FormData();
  form.set('journal', JSON.stringify(fakeJournal(t.target)));
  form.set('s04.png', await placeholder('Tableau de bord'), 's04.png');
  form.set('s09.png', await placeholder('Rapport créé'), 's09.png');
  const r = await fetch(`/ext/tours/${t.id}`, { method: 'PUT', headers: { Authorization: `Bearer ${t.token}` }, body: form });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Simulation impossible.');
}