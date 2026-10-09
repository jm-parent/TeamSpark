// @ts-check
// Service worker sans état : il ouvre la fenêtre de contrôle et nettoie. Toute la visite vit dans la fenêtre de contrôle.
import { parseStudioMessage } from './protocol.js';

const RECORDER_ID = 'ts-recorder';

const toStudio = (tabId, message) => chrome.tabs.sendMessage(tabId, { type: 'to-page', message }).catch(() => {});

async function cleanup() {
  await chrome.storage.session.remove(['pending', 'controllerWindowId']);
  await chrome.scripting.unregisterContentScripts({ ids: [RECORDER_ID] }).catch(() => {});
}

let starting = false;

async function start(m, sender) {
  const studioTabId = sender.tab.id;
  if (starting) return void toStudio(studioTabId, { type: 'error', message: 'Une visite est déjà en cours : terminez-la ou annulez-la dans la fenêtre TeamSpark.' });
  starting = true;
  try {
    const stored = await chrome.storage.session.get('controllerWindowId');
    const controllerWindowId = /** @type {number | undefined} */ (stored.controllerWindowId);
    if (controllerWindowId !== undefined) {
      const alive = await chrome.windows.get(controllerWindowId).then(() => true, () => false);
      if (alive) return void toStudio(studioTabId, { type: 'error', message: 'Une visite est déjà en cours : terminez-la ou annulez-la dans la fenêtre TeamSpark.' });
    }
    const studioOrigin = sender.origin ?? new URL(sender.url).origin;
    await chrome.storage.session.set({ pending: { id: m.id, token: m.token, url: m.url, studioTabId, studioOrigin } });
    const win = await chrome.windows.create({ url: chrome.runtime.getURL('controller.html'), type: 'popup', width: 460, height: 440 });
    await chrome.storage.session.set({ controllerWindowId: win?.id });
  } catch {
    toStudio(studioTabId, { type: 'error', message: 'Impossible d’ouvrir la fenêtre TeamSpark.' });
    await cleanup();
  } finally {
    starting = false;
  }
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== chrome.runtime.id || !sender.tab?.id) return;
  const m = parseStudioMessage({ ...msg, source: 'teamspark-studio' });
  if (m?.type === 'start') void start(m, sender);
  else if (m?.type === 'cancel') chrome.runtime.sendMessage({ type: 'controller:cancel' }).catch(() => {});
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const { controllerWindowId } = await chrome.storage.session.get('controllerWindowId');
  if (windowId !== controllerWindowId) return;
  const pending = /** @type {{ studioTabId: number } | undefined} */ ((await chrome.storage.session.get('pending')).pending);
  if (pending) await toStudio(pending.studioTabId, { type: 'error', message: 'La fenêtre TeamSpark a été fermée : la visite est annulée.' });
  await cleanup();
});

chrome.runtime.onStartup.addListener(cleanup);
chrome.runtime.onInstalled.addListener(cleanup);