// @ts-check
// Script de contenu des pages de Studio : pont entre window.postMessage (page) et l'extension.
import { pageMessage, parseStudioMessage } from './protocol.js';

const version = chrome.runtime.getManifest().version;

const toPage = (message) => {
  const m = pageMessage(message);
  if (m) window.postMessage(m, location.origin);
};

// Annonce spontanée : la page peut avoir fini de charger avant l'injection.
toPage({ type: 'pong', version });

const fail = () => toPage({ type: 'error', message: 'L’extension ne répond pas : rechargez-la puis réessayez.' });

addEventListener('message', (e) => {
  if (e.source !== window || e.origin !== location.origin) return;
  const m = parseStudioMessage(e.data);
  if (!m) return;
  if (m.type === 'ping') toPage({ type: 'pong', version });
  else {
    try { chrome.runtime.sendMessage(m).catch(fail); } catch { fail(); }
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'to-page') toPage(msg.message);
});