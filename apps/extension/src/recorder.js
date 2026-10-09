// @ts-check
// Script de contenu injecté (enregistrement dynamique) sur l'origine cible, dans l'onglet ouvert par l'extension seulement.
import { recordedInput } from './masking.js';

const send = (event) => chrome.runtime.sendMessage({ type: 'rec:event', event }).catch(() => {});

let active = false;
let lastHref = '';
let lastScroll = 0;

const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function roleOf(el) {
  const explicit = el.getAttribute('role');
  if (explicit) return explicit;
  switch (el.tagName) {
    case 'A':
      return 'link';
    case 'BUTTON':
    case 'SUMMARY':
      return 'button';
    case 'SELECT':
      return 'combobox';
    case 'INPUT':
      return ['submit', 'button', 'reset'].includes(el.type) ? 'button' : el.type === 'checkbox' || el.type === 'radio' ? el.type : 'textbox';
    default:
      return el.tagName.toLowerCase();
  }
}

// Hors éléments cliquables on n'utilise que aria-label/title ; un champ n'expose jamais sa valeur (sauf bouton de formulaire).
function nameOf(el, clickable) {
  const label = el.getAttribute('aria-label') || el.getAttribute('title') || '';
  if (!clickable) return clean(label, 80);
  const isInput = el.tagName === 'INPUT';
  const own = isInput ? (['submit', 'button', 'reset'].includes(el.type) ? el.value : '') : el.innerText;
  return clean(el.getAttribute('aria-label') || own || el.getAttribute('title') || el.querySelector?.('img[alt]')?.getAttribute('alt') || '', 80);
}
const labelOf = (el) => clean(el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || el.id || '', 200);
const hintOf = (el) => clean([...(el.labels ?? [])].map((l) => l.innerText).concat(el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title')).join(' '), 400);
const fieldInfo = (el) => ({ type: el.type ?? '', autocomplete: el.autocomplete ?? '', name: el.name ?? '', id: el.id ?? '', label: labelOf(el), hint: hintOf(el) });

function valueOf(el) {
  if (el.type === 'checkbox' || el.type === 'radio') return el.checked ? 'coché' : 'décoché';
  if (el.tagName === 'SELECT') return el.selectedOptions?.[0]?.text ?? el.value;
  return el.value;
}

const CLICKABLE = 'a,button,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],input[type=submit],input[type=button],input[type=checkbox],input[type=radio],label';
const TYPING = 'input:not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]):not([type=reset]),textarea,select';
const EDITABLE = '[contenteditable=""],[contenteditable=true],[role=textbox],[role=searchbox],[role=combobox]';

function onClick(e) {
  if (!e.isTrusted || !active || !(e.target instanceof Element) || e.target.matches(TYPING)) return;
  const clickable = e.target.closest(CLICKABLE);
  const el = clickable ?? e.target;
  const editable = e.target.isContentEditable || !!e.target.closest(EDITABLE);
  send({ type: 'click', target: { role: roleOf(el), text: editable ? '' : nameOf(el, !!clickable) }, url: location.href });
}

// La valeur finale d'un champ est enregistrée à `change` (sortie du champ), pas à chaque frappe ; les champs sensibles n'envoient jamais leur valeur.
function onChange(e) {
  const el = e.target;
  if (!e.isTrusted || !active || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return;
  const field = fieldInfo(el);
  send({ type: 'input', field: { label: field.label, kind: field.type || el.tagName.toLowerCase() }, ...recordedInput(field, valueOf(el)) });
}

function onSubmit(e) {
  if (e.isTrusted && active) send({ type: 'submit' });
}

function onScroll() {
  const now = Date.now();
  if (!active || now - lastScroll < 3000) return;
  lastScroll = now;
  send({ type: 'scroll' });
}

function reportNavigation() {
  lastHref = location.href;
  send({ type: 'navigate', url: location.href, title: document.title });
}

function begin() {
  if (active) return;
  active = true;
  reportNavigation();
}

addEventListener('click', onClick, true);
addEventListener('change', onChange, true);
addEventListener('submit', onSubmit, true);
addEventListener('scroll', onScroll, { capture: true, passive: true });
// Navigation dans une application monopage : l'URL change sans rechargement.
setInterval(() => {
  if (active && location.href !== lastHref) setTimeout(reportNavigation, 300);
}, 500);

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'rec:start') begin();
  else if (msg?.type === 'rec:stop') active = false;
});

chrome.runtime
  .sendMessage({ type: 'rec:hello' })
  .then(async (r) => {
    if (!r?.record) return;
    if (document.readyState === 'loading') await new Promise((res) => addEventListener('DOMContentLoaded', res, { once: true }));
    begin();
  })
  .catch(() => {});
