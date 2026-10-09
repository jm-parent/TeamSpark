// @ts-check
// Fenêtre de contrôle : consentement, partage d'onglet, captures, envoi. Elle reste ouverte pendant la visite et porte tout l'état.
import { CAPTURE } from './capture.js';
import { LIMITS } from './journal.js';
import { originPattern } from './protocol.js';
import { RecordingSession } from './session.js';
import { uploadVisit } from './upload.js';

const RECORDER_ID = 'ts-recorder';
const $ = (id) => document.getElementById(id);
const video = /** @type {HTMLVideoElement} */ ($('video'));

let pending;
let targetTabId;
let session;
let stream;
let result;
let finished = false;
let stopTimer;
let lastReport = 0;

const toStudio = (message) => (pending ? chrome.tabs.sendMessage(pending.studioTabId, { type: 'to-page', message }).catch(() => {}) : undefined);
const unregister = () => chrome.scripting.unregisterContentScripts({ ids: [RECORDER_ID] }).catch(() => {});

function show(status, buttons = [], error = '') {
  $('status').textContent = status;
  $('error').textContent = error;
  const actions = $('actions');
  actions.replaceChildren(
    ...buttons.map(([label, handler]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', () => void handler());
      return b;
    }),
  );
}

function fail(message) {
  void toStudio({ type: 'error', message });
  show('La visite ne peut pas continuer.', [['Fermer', () => window.close()]], message);
}

async function boot() {
  ({ pending } = await chrome.storage.session.get('pending'));
  if (!pending) return show('Aucune visite à démarrer. Relancez-la depuis TeamSpark Studio.', [['Fermer', () => window.close()]]);
  $('site').textContent = `Site : ${pending.url}`;
  show('Étape 1 sur 2 : autorisez TeamSpark à enregistrer votre navigation sur ce site. Les mots de passe et les champs sensibles ne sont jamais enregistrés.', [
    ['Autoriser et ouvrir le site', authorize],
    ['Annuler', cancel],
  ]);
}

async function authorize() {
  const pattern = originPattern(pending.url);
  if (!(await chrome.permissions.request({ origins: [pattern] }))) return fail('Accès au site refusé : la visite ne peut pas être enregistrée.');
  await unregister();
  await chrome.scripting.registerContentScripts([{ id: RECORDER_ID, matches: [pattern], js: ['recorder.js'], runAt: 'document_start', persistAcrossSessions: false }]);
  const win = await chrome.windows.create({ url: pending.url, type: 'normal', focused: true });
  targetTabId = win?.tabs?.[0]?.id ?? (await chrome.tabs.query({ windowId: win?.id }))[0]?.id;
  show('Étape 2 sur 2 : revenez ici, cliquez sur « Partager l’onglet » puis choisissez l’onglet du site dans la liste « Onglet Chrome ». L’enregistrement démarre aussitôt ; gardez cette fenêtre ouverte.', [
    ['Partager l’onglet', share],
    ['Annuler', cancel],
  ]);
}

async function grabFrame() {
  if (!video.videoWidth) return undefined;
  const w = Math.min(video.videoWidth, 1600);
  const h = Math.round((video.videoHeight * w) / video.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(video, 0, 0, w, h);
  const n = CAPTURE.thumb;
  const small = document.createElement('canvas');
  small.width = n;
  small.height = n;
  const sg = small.getContext('2d', { willReadFrequently: true });
  sg.drawImage(canvas, 0, 0, n, n);
  const px = sg.getImageData(0, 0, n, n).data;
  const thumb = new Uint8Array(n * n);
  for (let i = 0; i < thumb.length; i++) thumb[i] = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
  for (const quality of [0.85, 0.6]) {
    const data = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (data && data.size <= 1_900_000) return { thumb, data, ext: 'jpg' };
  }
  return undefined;
}

function report(m) {
  $('counts').textContent = `${m.events} actions, ${m.shots} captures`;
  const now = Date.now();
  if (now - lastReport < 500) return;
  lastReport = now;
  void toStudio(m);
}

async function share() {
  try {
    const options = /** @type {any} */ ({ video: { displaySurface: 'browser' }, audio: false, selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude' });
    stream = await navigator.mediaDevices.getDisplayMedia(options);
  } catch {
    return fail('Partage de l’onglet refusé : la visite ne peut pas être enregistrée.');
  }
  stream.getVideoTracks()[0].addEventListener('ended', () => void finish());
  video.srcObject = stream;
  await video.play();
  session = new RecordingSession({ target: pending.url, grabFrame, notify: report });
  stopTimer = setTimeout(() => void finish(), LIMITS.durationMs - 30_000);
  void toStudio({ type: 'started' });
  if (targetTabId !== undefined) chrome.tabs.sendMessage(targetTabId, { type: 'rec:start' }).catch(() => {});
  show('Enregistrement en cours : connectez-vous et naviguez normalement dans l’onglet du site.', [
    ['Poser un repère', () => session.onEvent({ type: 'mark', note: 'Repère' })],
    ['Arrêter et envoyer', finish],
    ['Annuler', cancel],
  ]);
}

async function finish() {
  if (finished || !session) return;
  finished = true;
  clearTimeout(stopTimer);
  stream?.getTracks().forEach((t) => t.stop());
  await unregister();
  result = session.stop();
  if (!result.journal.events.length) return fail('Aucune action n’a été enregistrée : recommencez la visite.');
  await send();
}

async function send() {
  show('Envoi de la visite à Studio…');
  try {
    await uploadVisit(pending.studioOrigin, pending.id, pending.token, result.journal, result.files);
  } catch (err) {
    void toStudio({ type: 'error', message: err.message });
    return show('L’envoi a échoué.', [['Réessayer l’envoi', send], ['Annuler', cancel]], err.message);
  }
  void toStudio({ type: 'uploaded' });
  await chrome.storage.session.remove('pending');
  show('Visite envoyée à Studio. Cette fenêtre va se fermer.');
  setTimeout(() => window.close(), 2500);
}

async function cancel() {
  finished = true;
  clearTimeout(stopTimer);
  session?.stop();
  stream?.getTracks().forEach((t) => t.stop());
  await unregister();
  void toStudio({ type: 'error', message: 'Visite annulée depuis l’extension.' });
  window.close();
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'controller:cancel') void cancel();
  else if (msg?.type === 'rec:hello') sendResponse({ record: !!session?.recording && sender.tab?.id === targetTabId });
  else if (msg?.type === 'rec:event' && session && sender.tab?.id === targetTabId) session.onEvent(msg.event);
});

void boot();
