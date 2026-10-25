import { expect, test } from '@playwright/test';

// /gen/ exige une session Sparks : sans connexion, l'app redirige vers /auth/login.
// Ce test vérifie que le front répond et capture ce qui est réellement servi.
// Pour tester l'écran StoryBoard, ajouter un storageState de session dans playwright.config.ts.
test('le front répond et fournit une capture', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveURL(/\/gen\/|\/auth\/login/);

  // Capture jointe au rapport HTML (npx playwright show-report) pour la montrer à la demande.
  await test.info().attach('page', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});
