import { expect, test } from '@playwright/test';

for (const interactive of [false, true]) {
  for (const failure of [false, true]) {
    test(`generation ${interactive ? 'interactive' : 'lineaire'} ${failure ? 'apres erreur' : 'avec resultat'}`, async ({ page }) => {
      const mode = interactive ? 'interactive' : 'hyperframes';
      const launches: string[] = [];
      let state: { status: string; startedAt: string; segments?: number; error?: string } | null = failure
        ? { status: 'error', startedAt: new Date().toISOString(), error: 'Rendu interrompu.' } : null;
      let rejectLaunch = failure;
      let rejectPoll = false;
      const usage = { calls: 0, aiu: 0, inputTokens: 0, outputTokens: 0 };
      await page.route('**/api/sparks/me', (route) => route.fulfill({ json: { id: 1, login: 'test', name: 'Test' } }));
      await page.route('**/api/sparkgen/estimates/**', (route) => route.fulfill({ json: { ms: null } }));
      await page.route('**/api/sparkgen/jobs/test/**', async (route) => {
        const endpoint = new URL(route.request().url()).pathname.split('/').at(-1)!;
        if (route.request().method() === 'POST') {
          launches.push(endpoint);
          if (rejectLaunch) {
            rejectLaunch = false;
            await route.fulfill({ status: 400, json: { error: 'Choix non relié : corrigez le storyboard.' } });
            return;
          }
          state = { status: 'rendering', startedAt: new Date().toISOString(), segments: 2 };
          rejectPoll = failure;
          await route.fulfill({ status: 202, json: { status: 'rendering', segments: 2 } });
          return;
        }
        if (endpoint === mode && rejectPoll) {
          rejectPoll = false;
          await route.fulfill({ status: 503, json: { error: 'Suivi temporairement indisponible.' } });
          return;
        }
        if (endpoint === 'video') await route.fulfill({ json: { video: { status: 'done', startedAt: new Date().toISOString(), frames: 250, frame: 250 }, usage } });
        else if (endpoint === 'hyperframes') await route.fulfill({ json: { hyperframes: mode === endpoint ? state : null, events: [], usage } });
        else if (endpoint === 'brag') await route.fulfill({ json: { brag: null, events: [], usage } });
        else if (endpoint === 'raea') await route.fulfill({ json: { raea: null, events: [], usage } });
        else if (endpoint === 'interactive') {
          const picked = new URL(route.request().url()).searchParams.get('engine');
          const legacy = { status: 'done', startedAt: new Date().toISOString(), segments: 1 };
          const interactiveState = picked !== 'hyperframes' ? null : mode === endpoint ? state : legacy;
          await route.fulfill({ json: { interactive: interactiveState, segments: 2, usage } });
        }
        else await route.fulfill({ status: 404, json: { error: 'Endpoint inattendu.' } });
      });
      await page.route('**/api/sparkgen/jobs/test', (route) => route.fulfill({ json: {
        id: 'test', status: 'done', events: [], error: null,
        storyboard: {
          version: 2, script: 'Test', theme: { nom: 'Test', couleurs: ['#000'], ambiance: 'sobre' },
          scenes: [{ id: 's1', titre: 'Scène', duree: 5, description: 'Test', animation: 'fade-in', html: '<p>Test</p>' },
          { id: 's2', titre: 'Suite', duree: 5, description: 'Suite', animation: 'fade-in', html: '<p>Fin</p>',
            ...(interactive ? { type: 'interactive', choix: [{ libelle: 'Fin', cible: 's3' }, { libelle: 'Terminer', cible: 's3' }] } : {}) },
          { id: 's3', titre: 'Fin', duree: 5, description: 'Fin', animation: 'fade-in', html: '<p>Fin</p>' }],
        },
      } }));
      if (failure) await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('./jobs/test/video');
      const generate = page.getByRole('button', { name: 'Génération', exact: true });
      await expect(generate).toHaveCount(1);
      await expect(page.getByRole('button', { name: /Générer|Lancer la génération/ })).toHaveCount(0);
      await expect(page.getByText(interactive ? 'Vidéo interactive (ZIP) : les choix restent cliquables.' : 'Vidéo (MP4), sans voix ni musique.', { exact: true })).toHaveCount(0);
      const notice = page.getByText('Les scènes seront verrouillées après le lancement.', { exact: true });
      await expect(notice).toBeVisible();
      await expect(generate).toHaveAttribute('aria-describedby', 'generation-notice');
      await expect(page.locator('#generation-notice svg')).toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator('#generation-notice svg')).toBeVisible();
      const buttonBox = await generate.boundingBox();
      const noticeBox = await page.locator('#generation-notice').boundingBox();
      expect(buttonBox).not.toBeNull();
      expect(noticeBox).not.toBeNull();
      if (buttonBox && noticeBox) {
        if (failure) expect(noticeBox.y).toBeGreaterThanOrEqual(buttonBox.y + buttonBox.height);
        else {
          expect(noticeBox.x).toBeGreaterThan(buttonBox.x + buttonBox.width);
          expect(Math.abs(noticeBox.y + noticeBox.height / 2 - buttonBox.y - buttonBox.height / 2)).toBeLessThan(2);
        }
      }
      await expect(page.getByText(interactive ? '3 scènes · 15 s cumulées' : '3 scènes · 15 s', { exact: true })).toHaveCount(0);
      await expect(page.getByText('La durée de lecture dépend des choix.', { exact: true })).toHaveCount(0);
      await page.getByRole('tab', { name: 'Parcours', exact: true }).click();
      await expect(page.getByRole('tabpanel', { name: 'Parcours' })).toBeVisible();
      await page.getByRole('tab', { name: 'Arbre', exact: true }).click();
      if (interactive) await expect(page.locator('.tl-node-kind').filter({ hasText: /^Choix$/ })).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'Télécharger l’ancienne vidéo (MP4)', exact: true })).toHaveAttribute('href', /\/video\/file$/);
      if (interactive) {
        await test.info().attach('recap-libelles', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
        await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
        await expect(generate).toBeVisible();
        await expect.poll(() => page.locator('.recap-tree').evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(200);
        const panelBottom = await page.locator('.recap-panel').evaluate((el) => el.getBoundingClientRect().bottom);
        const actionsBottom = await page.locator('.recap-actions').evaluate((el) => el.getBoundingClientRect().bottom);
        expect(actionsBottom).toBeLessThanOrEqual(panelBottom);
        await test.info().attach('recap-libelles-200', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
        await page.reload();
        await expect(generate).toBeEnabled();
      }
      await generate.click();
      if (failure) {
        await expect(page.getByText('Choix non relié : corrigez le storyboard.')).toBeVisible();
        await expect(generate).toBeEnabled();
        await generate.click();
      }
      await expect.poll(() => launches).toEqual(failure ? [mode, mode] : [mode]);
      await expect(page.getByRole('status').filter({ hasText: /Génération en cours|vidéo est en cours de composition/ })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Génération en cours', exact: true })).toBeVisible();
      await expect(page.getByRole('progressbar', { name: 'Avancement de la génération' })).toBeVisible();
      await expect(page.getByRole('tablist')).toHaveCount(0);
      await page.getByRole('button', { name: 'Relire le récapitulatif', exact: true }).click();
      await expect(page.getByRole('tablist')).toBeVisible();
      await page.getByRole('button', { name: 'Masquer le récapitulatif', exact: true }).click();
      await expect(page.getByRole('tablist')).toHaveCount(0);
      await expect(generate).toHaveCount(0);
      if (failure) {
        await expect(page.getByText('Suivi temporairement indisponible.')).toBeVisible();
        state = { status: 'error', startedAt: new Date().toISOString(), error: 'Le moteur a échoué.' };
        await expect(page.getByText(/Le moteur a échoué/)).toBeVisible();
        await expect(generate).toBeEnabled();
        await generate.click();
        await expect.poll(() => launches).toEqual([mode, mode, mode]);
        await expect(generate).toHaveCount(0);
      }
      state = { status: 'done', startedAt: new Date().toISOString(), segments: 2 };
      const download = page.getByRole('link', { name: interactive ? 'Télécharger la vidéo interactive (ZIP)' : 'Télécharger la vidéo (MP4)', exact: true });
      await expect(download).toHaveAttribute('href', new RegExp(`/${mode}/file${interactive ? '\\?engine=hyperframes' : ''}$`));
      await expect(generate).toHaveCount(0);
      await page.reload();
      await expect(download).toBeVisible();
      await expect(generate).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Télécharger l’ancienne vidéo (MP4)', exact: true })).toBeVisible();
      if (!interactive) await expect(page.getByRole('link', { name: 'Télécharger l’ancienne version interactive (ZIP)', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Retour au storyboard', exact: true })).toBeVisible();
    });
  }
}

test('Les 3 lance les trois moteurs sur le même job', async ({ page }) => {
  const launches: string[] = [];
  const running = new Set<string>();
  const usage = { calls: 0, aiu: 0, inputTokens: 0, outputTokens: 0 };
  await page.route('**/api/sparks/me', (route) => route.fulfill({ json: { id: 1, login: 'test', name: 'Test' } }));
  await page.route('**/api/sparkgen/estimates/**', (route) => route.fulfill({ json: { ms: null } }));
  await page.route('**/api/sparkgen/jobs/test/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/').at(-1)!;
    if (route.request().method() === 'POST') {
      launches.push(endpoint);
      running.add(endpoint);
      await route.fulfill({ status: 202, json: { status: 'rendering', segments: 2 } });
      return;
    }
    const state = running.has(endpoint) ? { status: 'rendering', startedAt: new Date().toISOString() } : null;
    if (endpoint === 'video') await route.fulfill({ json: { video: null, usage } });
    else if (endpoint === 'hyperframes') await route.fulfill({ json: { hyperframes: state, events: [], usage } });
    else if (endpoint === 'brag') await route.fulfill({ json: { brag: state, events: [], usage } });
    else if (endpoint === 'raea') await route.fulfill({ json: { raea: state, events: [], usage } });
    else if (endpoint === 'interactive') await route.fulfill({ json: { interactive: null, segments: 2 } });
    else await route.fulfill({ status: 404, json: { error: 'Endpoint inattendu.' } });
  });
  await page.route('**/api/sparkgen/jobs/test', (route) => route.fulfill({ json: {
    id: 'test', status: 'done', events: [], error: null,
    storyboard: {
      version: 2, script: 'Test', theme: { nom: 'Test', couleurs: ['#000'], ambiance: 'sobre' },
      scenes: [{ id: 's1', titre: 'Scène', duree: 5, description: 'Test', animation: 'fade-in', html: '<p>Test</p>' }],
    },
  } }));
  await page.goto('./jobs/test/video');
  await page.locator('label', { hasText: 'Les 3' }).click();
  await expect(page.getByRole('radio', { name: 'Les 3' })).toBeChecked();
  await page.getByRole('button', { name: 'Générer les 3', exact: true }).click();
  await expect.poll(() => launches.slice().sort()).toEqual(['brag', 'hyperframes', 'raea']);
  await expect(page.getByRole('heading', { name: 'Génération en cours', exact: true })).toBeVisible();
  await expect(page.getByText('En cours : HyperFrames, Brag, Raea. Cela peut prendre plusieurs minutes.', { exact: true })).toBeVisible();
});

for (const choice of ['brag', 'all'] as const) {
  test(`storyboard interactif : choix du moteur ${choice}`, async ({ page }) => {
    const launches: string[] = [];
    const running = new Set<string>();
    const usage = { calls: 0, aiu: 0, inputTokens: 0, outputTokens: 0 };
    await page.route('**/api/sparks/me', (route) => route.fulfill({ json: { id: 1, login: 'test', name: 'Test' } }));
    await page.route('**/api/sparkgen/estimates/**', (route) => route.fulfill({ json: { ms: null } }));
    await page.route('**/api/sparkgen/jobs/test/**', async (route) => {
      const url = new URL(route.request().url());
      const endpoint = url.pathname.split('/').at(-1)!;
      const engine = url.searchParams.get('engine');
      if (route.request().method() === 'POST') {
        launches.push(`${endpoint}:${engine}`);
        running.add(engine ?? endpoint);
        await route.fulfill({ status: 202, json: { status: 'rendering', segments: 2, engine } });
        return;
      }
      const state = (name: string) => (running.has(name) ? { status: 'rendering', startedAt: new Date().toISOString() } : null);
      if (endpoint === 'video') await route.fulfill({ json: { video: null, usage } });
      else if (endpoint === 'hyperframes') await route.fulfill({ json: { hyperframes: null, events: [], usage } });
      else if (endpoint === 'brag') await route.fulfill({ json: { brag: null, events: [], usage } });
      else if (endpoint === 'raea') await route.fulfill({ json: { raea: null, events: [], usage } });
      else if (endpoint === 'interactive') await route.fulfill({ json: { interactive: state(engine ?? ''), segments: 2, usage } });
      else await route.fulfill({ status: 404, json: { error: 'Endpoint inattendu.' } });
    });
    await page.route('**/api/sparkgen/jobs/test', (route) => route.fulfill({ json: {
      id: 'test', status: 'done', events: [], error: null,
      storyboard: {
        version: 2, script: 'Test', theme: { nom: 'Test', couleurs: ['#000'], ambiance: 'sobre' },
        scenes: [
          { id: 's1', titre: 'Accueil', duree: 5, description: 'Accueil', animation: 'fade-in', html: '<p>Accueil</p>', type: 'interactive', choix: [{ libelle: 'Suite', cible: 's2' }] },
          { id: 's2', titre: 'Fin', duree: 5, description: 'Fin', animation: 'fade-in', html: '<p>Fin</p>' },
        ],
      },
    } }));
    await page.goto('./jobs/test/video');
    await page.locator('label.engine-card', { hasText: choice === 'all' ? 'Les 3' : 'Brag' }).click();
    if (choice === 'all') {
      await page.getByRole('button', { name: 'Générer les 3', exact: true }).click();
      const expected = ['brag', 'hyperframes', 'raea'];
      await expect.poll(() => launches.map((l) => l.split(':')[1]).sort()).toEqual(expected);
      expect(launches.every((l) => l.startsWith('interactive:'))).toBe(true);
    } else {
      await page.getByRole('button', { name: 'Génération', exact: true }).click();
      await expect.poll(() => launches).toEqual(['interactive:brag']);
    }
  });
}
