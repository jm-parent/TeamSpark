import { Fragment, useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@sparks/ui/Button';
import { IconButton } from '@sparks/ui/IconButton';
import { Input } from '@sparks/ui/Input';
import { Textarea } from '@sparks/ui/Textarea';
import ChoiceScreen, { FLOW_NAMES } from './ChoiceScreen';
import DeckStep from './DeckStep';
import FolderStep from './FolderStep';
import { fetchSlide, slideUrl } from './deckApi';
import { EMPTY, useDraft, clearDraft, type Draft, type Kind, type LogoMode, type VideoEngine } from './draft';
import { fetchDraftFile, loadDraft, newFileName } from './draftApi';
import { useDraftSync } from './useDraftSync';
import { VIDEO_ENGINE_LABELS, VideoEnginePicker, useVideoEngines } from './VideoEnginePicker';
import Err from './Err';
import { examples, imageUsageLevel, loadExampleImage, sceneRange, statusPresets, tonePresets } from './examples';
import { DurationPicker } from './DurationPicker';
import { MediaUsagePicker } from './MediaUsagePicker';
import { StepBox } from './StepBox';
import { CostEstimate, MIN_DURATION, ModelPicker, modelId, useModels } from './ModelPicker';
import RepoStep from './RepoStep';
import { sparkySay, useSparkyBusy, useSparkyStep, type Activity } from './sparkyStore';
import { unlock } from './achievementsStore';
import Stepper, { type StepDef } from './Stepper';
import TourStep from './TourStep';
import TourReview from './TourReviewStep';
import TestStep from './TestStep';
import { discardTour } from './tourApi';
import type { TourAnalysis } from './tourFlow';

type Shot = { id: number; name: string; file: File; caption: string; url: string };
type Logo = { name: string; file: File };
const mkShot = (file: File, caption: string): Shot => ({ id: nextId++, name: newFileName('s'), file, caption, url: URL.createObjectURL(file) });

const ALL_STEPS: StepDef[] = [
  { id: 'repo', label: 'Dépôt' },
  { id: 'essential', label: 'Essentiel' },
  { id: 'media', label: 'Médias' },
  { id: 'style', label: 'Style & durée' },
  { id: 'recap', label: 'Récapitulatif' },
];
const DECK_STEP: StepDef = { id: 'deck', label: 'Présentation' };
const FOLDER_STEP: StepDef = { id: 'folder', label: 'Dossier' };
const TOUR_STEP: StepDef = { id: 'tour', label: 'Visite' };
const TEST_STEP: StepDef = { id: 'test', label: 'Tests' };
const REVIEW_STEP: StepDef = { id: 'review', label: 'Revue' };
const stepsFor = (kind: Kind) =>
  kind === 'tech'
    ? ALL_STEPS
    : kind === 'deck'
      ? [DECK_STEP, ...ALL_STEPS.slice(1)]
      : kind === 'folder'
        ? [FOLDER_STEP, ...ALL_STEPS.slice(1)]
        : kind === 'tour'
          ? [TOUR_STEP, REVIEW_STEP, ...ALL_STEPS.slice(1)]
          : kind === 'test'
            ? [TEST_STEP, REVIEW_STEP, ...ALL_STEPS.slice(1)]
            : ALL_STEPS.slice(1);
const hashFor = (kind: Kind, i: number) => `#/new/${kind}/${i + 1}`;

// Place l'aperçu flottant près du curseur, replié sur l'autre côté s'il sort de la fenêtre.
const placeTip = (el: HTMLElement, { x, y }: { x: number; y: number }) => {
  const gap = 20;
  const { offsetWidth: w, offsetHeight: h } = el;
  el.style.left = `${Math.max(8, Math.min(x + gap, innerWidth - w - 8))}px`;
  el.style.top = `${Math.max(8, y + gap + h > innerHeight ? y - gap - h : y + gap)}px`;
};
const parseHash = () => {
  const m = location.hash.match(/^#\/new\/(tech|general|deck|tour|folder|test)\/(\d+)$/);
  return m ? { kind: m[1] as Kind, n: Number(m[2]) } : undefined;
};

let nextId = 0;
const MAX_IMAGES = 40;

type SavedInput = {
  brief: Omit<Draft['fields'], 'team' | 'status'> & { team: string[]; status?: string; duration: number; language?: 'fr' | 'en'; imageUsage?: number; logoMode: LogoMode; tone: string; focus?: string; model?: string };
  shots: { file: string; caption: string }[];
  logo?: string;
  repoContext: string;
};

const RecapCard = ({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) => (
  <section className="recap-card">
    <header>
      <h3>{title}</h3>
      <button type="button" className="link" onClick={onEdit}>Modifier</button>
    </header>
    {children}
  </section>
);

// SVG plutôt qu'emoji : les drapeaux emoji ne s'affichent pas sous Windows.
const Flag = ({ lang }: { lang: 'fr' | 'en' }) => (
  <svg className="flag" viewBox="0 0 60 40" aria-hidden="true">
    {lang === 'fr' ? (
      <>
        <rect width="20" height="40" fill="#0055a4" />
        <rect x="20" width="20" height="40" fill="#fff" />
        <rect x="40" width="20" height="40" fill="#ef4135" />
      </>
    ) : (
      <>
        <rect width="60" height="40" fill="#012169" />
        <path d="M0 0L60 40M60 0L0 40" stroke="#fff" strokeWidth="8" />
        <path d="M0 0L60 40M60 0L0 40" stroke="#c8102e" strokeWidth="3" />
        <path d="M30 0V40M0 20H60" stroke="#fff" strokeWidth="13" />
        <path d="M30 0V40M0 20H60" stroke="#c8102e" strokeWidth="8" />
      </>
    )}
  </svg>
);

export default function NewJob({ login, editId, resumeId, onStarted }: { login: string; editId?: string; resumeId?: string; onStarted: (id: string) => void }) {
  const { draft, update, clear, hydrate, sessionId, setSessionId } = useDraft(login);
  const { info, failed } = useModels();
  const engines = useVideoEngines();
  // Un moteur absent du serveur (ex. raea supprimé) retombe sur brag plutôt que de faire échouer l'envoi.
  const videoEngine: VideoEngine = engines && !engines[draft.videoEngine] ? 'brag' : draft.videoEngine;
  const [route, setRoute] = useState(parseHash);
  const imported = useRef<Record<string, string>>({});
  const [shots, setShots] = useState<Shot[]>([]);
  const [logo, setLogo] = useState<Logo>();
  const logoFile = logo?.file;
  const setLogoFile = (file?: File) => setLogo(file && { name: newFileName('logo'), file });
  const uploaded = useRef(new Set<string>());
  const hydrated = useRef<string | undefined>(undefined);
  // Tant qu'une session enregistrée est en cours de chargement, on n'affiche ni ne redirige rien (l'étape atteinte n'est pas encore connue).
  const [ready, setReady] = useState(() => !resumeId && !sessionId);
  const [resumeError, setResumeError] = useState('');
  const [repoBusy, setRepoBusy] = useState(false);
  const [repoActivity, setRepoActivity] = useState<Activity>();
  const [announceRepoCompletion, setAnnounceRepoCompletion] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadingExample, setLoadingExample] = useState('');
  const [editError, setEditError] = useState('');
  const [improving, setImproving] = useState(false);
  const [improveError, setImproveError] = useState('');
  const [hoveredTone, setHoveredTone] = useState<string>();
  const [statusCustom, setStatusCustom] = useState(false);
  const mouse = useRef({ x: 0, y: 0 });
  const tipRef = useRef<HTMLElement | null>(null);
  const [beforeImprove, setBeforeImprove] = useState<string>();
  const [tourAnalysis, setTourAnalysis] = useState<TourAnalysis>();

  const sync = useDraftSync({
    enabled: ready && !editId && !resumeId,
    draft,
    shots,
    logo,
    tourAnalysis,
    sessionId,
    setSessionId,
    uploaded,
    onSaved: () => clearDraft(login),
  });

  // Reprend une session enregistrée (depuis l'historique ou au rechargement) : formulaire, étape atteinte, captures, logo et analyse.
  useEffect(() => {
    const id = resumeId ?? sessionId;
    if (editId || !id) return void setReady(true);
    if (hydrated.current === id) return;
    hydrated.current = id;
    let cancelled = false;
    (async () => {
      const saved = await loadDraft(id);
      if (cancelled) return;
      if (!saved) {
        if (resumeId) setResumeError('Ce brouillon a expiré ou a été supprimé.');
        else setSessionId(undefined);
        return setReady(true);
      }
      const { draft: d, shots: metas, logo: logoName, tourAnalysis: analysis } = saved.state;
      const [files, logoBlob] = await Promise.all([Promise.all(metas.map((m) => fetchDraftFile(id, m.name))), logoName ? fetchDraftFile(id, logoName) : undefined]);
      if (cancelled) return;
      uploaded.current = new Set(saved.files);
      shots.forEach((s) => URL.revokeObjectURL(s.url));
      setShots(files.map((file, i) => ({ id: nextId++, name: metas[i].name, file, caption: metas[i].caption, url: URL.createObjectURL(file) })));
      setLogo(logoBlob && logoName ? { name: logoName, file: logoBlob } : undefined);
      setTourAnalysis(analysis as TourAnalysis | undefined);
      hydrate(d);
      setSessionId(id);
      if (resumeId && d.kind) {
        unlock('resume');
        const last = stepsFor(d.kind).reduce((n, s, i) => (d.reached.includes(s.id) ? i : n), 0);
        location.replace(hashFor(d.kind, last));
      }
      setReady(true);
    })().catch(() => {
      if (cancelled) return;
      hydrated.current = undefined;
      if (!resumeId) setSessionId(undefined); // ne jamais écraser une session qu'on n'a pas pu relire
      setResumeError('Impossible de charger cette session pour le moment.');
      setReady(true);
    });
    return () => void (cancelled = true);
  }, [resumeId, editId]);

  // Rouvre une génération terminée : formulaire, captures et logo d'origine, directement au récapitulatif.
  useEffect(() => {
    if (!editId) return;
    setSessionId(undefined); // une nouvelle session démarre : le brouillon précédent n'est pas écrasé
    uploaded.current = new Set();
    const get = (path: string) => fetch(`/api/jobs/${editId}/${path}`).then((r) => (r.ok ? r : Promise.reject(new Error('Cette génération a expiré : ses données ne sont plus disponibles.'))));
    const file = async (name: string) => {
      const blob = await (await get(`input/${name}`)).blob();
      return new File([blob], name, { type: blob.type });
    };
    (async () => {
      const data: SavedInput = await (await get('input')).json();
      const files = await Promise.all(data.shots.map((s) => file(s.file)));
      const logoFromJob = data.logo ? await file(data.logo) : undefined;
      const b = data.brief;
      const kind: Kind = data.repoContext ? 'tech' : 'general';
      const preset = tonePresets.some(({ value }) => value === b.tone);
      setShots(files.map((f, i) => mkShot(f, data.shots[i].caption)));
      setLogoFile(logoFromJob);
      imported.current = {};
      update({
        ...EMPTY,
        kind,
        reached: stepsFor(kind).map((s) => s.id),
        fields: { title: b.title, description: b.description, useCase: b.useCase, audience: b.audience, features: b.features, team: b.team.join(', '), link: b.link, status: b.status ?? '' },
        logoMode: b.logoMode,
        duration: b.duration,
        language: b.language ?? 'fr',
        imageUsage: b.imageUsage ?? 50,
        toneChoice: preset ? b.tone : b.tone ? 'custom' : '',
        customTone: preset ? '' : b.tone,
        focus: b.focus ?? '',
        model: b.model ?? '',
        repoContext: data.repoContext,
        repoDone: kind === 'tech',
        shotCount: files.length,
      });
      location.replace(hashFor(kind, stepsFor(kind).length - 1));
    })().catch((e) => setEditError(e.message));
  }, [editId]);

  useEffect(() => {
    const onHash = () => (setRoute(parseHash()), setError(''));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    setAnnounceRepoCompletion(false);
    setRepoBusy(false);
    setRepoActivity(undefined);
  }, [route?.kind]);
  useEffect(() => {
    if (!repoBusy) setAnnounceRepoCompletion(true);
  }, [repoBusy]);

  // Dernière étape atteinte pour ce parcours (0 si aucune) : sert à reprendre et à refuser un saut en avant.
  const furthest = (kind: Kind) => stepsFor(kind).reduce((last, s, i) => (draft.reached.includes(s.id) ? i : last), 0);

  // `/studio/` est l'entrée de l'app : reprise du parcours en cours s'il y en a un, sinon choix du parcours. `#/studio` : ancien lien (/studio/#/studio).
  useEffect(() => {
    if (ready && ['', '#', '#/', '#/studio'].includes(location.hash) && draft.kind) location.replace(hashFor(draft.kind, furthest(draft.kind)));
  }, [ready]);

  const steps = route ? stepsFor(route.kind) : [];
  const idx = route ? route.n - 1 : -1;
  const step = steps[idx];

  const FILLABLE = ['title', 'description', 'useCase', 'audience', 'features', 'team', 'link', 'status'] as const;
  const filled: string[] = [
    ...FILLABLE.filter((k) => draft.fields[k].trim()),
    ...(draft.shotCount > 0 ? ['shots'] : []),
    ...(draft.focus.trim() ? ['focus'] : []),
    ...(draft.toneChoice ? ['tone'] : []),
  ];
  useSparkyStep(step?.id ?? 'choice', filled);
  const reportRepoBusy = useCallback((busy: boolean, activity?: Activity) => {
    setRepoBusy(busy);
    setRepoActivity(activity);
  }, []);
  const repoKind = route?.kind;
  const repoWork =
    repoKind === 'deck'
      ? { quoi: 'J’analyse votre document', pourquoi: 'pour en extraire les diapositives' }
      : repoKind === 'folder'
        ? { quoi: 'J’analyse votre dossier', pourquoi: 'pour lire son code et préparer la vidéo' }
        : repoKind === 'tour'
        ? { quoi: 'J’analyse votre visite', pourquoi: 'pour en tirer les captures et les étapes du parcours' }
        : repoKind === 'test'
          ? { quoi: 'Je lance vos tests E2E', pourquoi: 'pour enregistrer le parcours de l’application' }
          : { quoi: 'J’analyse votre dépôt', pourquoi: 'pour lire son code et préparer la vidéo' };
  useSparkyBusy(repoBusy, repoActivity ?? repoWork, announceRepoCompletion);
  useSparkyBusy(!!loadingExample, { quoi: `Je charge l’exemple « ${loadingExample} »`, pourquoi: 'pour pré-remplir le formulaire' });
  useSparkyBusy(improving, { quoi: 'J’améliore votre texte', pourquoi: 'pour le rendre plus clair et plus percutant' });
  useSparkyBusy(busy, { quoi: 'J’envoie votre demande', pourquoi: 'pour lancer la génération de la vidéo' });
  // Sens du dernier changement d'étape : fixe pendant qu'on reste sur la même étape, pour ne pas relancer l'animation.
  const nav = useRef({ idx, dir: 'to-next' });
  if (nav.current.idx !== idx) nav.current = { idx, dir: idx > nav.current.idx ? 'to-next' : 'to-prev' };
  useEffect(() => {
    if (!route || !ready) return;
    if (!step || (idx > 0 && !draft.reached.includes(step.id))) {
      location.replace(hashFor(route.kind, furthest(route.kind)));
      return;
    }
    update((d) => ({ kind: route.kind, reached: d.reached.includes(step.id) ? d.reached : [...d.reached, step.id] }));
  }, [route?.kind, route?.n, ready]);

  const resetForm = () => {
    clear();
    shots.forEach((s) => URL.revokeObjectURL(s.url));
    setShots([]);
    setLogoFile(undefined);
    setTourAnalysis(undefined);
    uploaded.current = new Set();
    imported.current = {};
  };
  // Le brouillon laissé derrière reste dans l'historique : on peut le reprendre plus tard.
  const choose = (k: Kind) => {
    if (draft.kind && draft.kind !== k) {
      resetForm();
      location.hash = hashFor(k, 0);
      return;
    }
    location.hash = hashFor(k, furthest(k));
  };

  if (resumeError)
    return (
      <section className="job">
        <Err text={resumeError} />
        <Button onClick={() => ((location.hash = '#/new'), setResumeError(''))}>Nouveau formulaire</Button>
      </section>
    );
  if (resumeId || !ready)
    return (
      <section className="job">
        <p className="hint">Chargement de votre session…</p>
      </section>
    );
  if (editId)
    return (
      <section className="job">
        {editError ? <Err text={editError} /> : <p className="hint">Chargement de la génération…</p>}
        {editError && <Button onClick={() => (location.hash = '#/new')}>Nouveau formulaire</Button>}
      </section>
    );
  if (!route) return <ChoiceScreen hasDraft={draft.reached.length > 0} onChoose={choose} onFresh={() => resetForm()} />;
  if (!step) return null;

  const { kind } = route;
  const last = idx === steps.length - 1;
  const selectedTone = tonePresets.find(({ value }) => value === draft.toneChoice);
  const previewTone = tonePresets.find(({ value }) => value === hoveredTone);
  const statusIsPreset = statusPresets.some(({ value }) => value === draft.fields.status);
  const statusChoice = statusCustom || (draft.fields.status && !statusIsPreset) ? 'custom' : draft.fields.status;

  const field = (name: keyof Draft['fields']) => ({
    value: draft.fields[name],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = e.target.value;
      update((d) => ({ fields: { ...d.fields, [name]: value } }));
    },
  });

  // N'écrase que les champs vides ou encore tels qu'importés : une saisie de l'utilisateur est conservée.
  const fill = (values: Record<string, string>, replace = false) =>
    update((d) => {
      const fields: Record<string, string> = { ...d.fields };
      for (const [name, value] of Object.entries(values)) {
        if (!value || !(name in fields)) continue;
        if (!replace && fields[name] && fields[name] !== imported.current[name]) continue;
        fields[name] = imported.current[name] = value;
      }
      return { fields: fields as Draft['fields'] };
    });

  const applyShots = (next: Shot[]) => (setShots(next), update({ shotCount: next.length }));
  const replaceShots = (items: { file: File; caption: string }[]) => {
    shots.forEach((s) => URL.revokeObjectURL(s.url));
    applyShots(items.map(({ file, caption }) => mkShot(file, caption)));
  };

  async function applyExample(example: (typeof examples)[number]) {
    setLoadingExample(example.label);
    setError('');
    try {
      const file = await loadExampleImage(example.image, example.filename);
      fill(example.fields, true);
      shots.forEach((s) => URL.revokeObjectURL(s.url));
      applyShots([mkShot(file, example.caption)]);
      const tone = 'tone' in example ? example.tone : '';
      update({ logoMode: 'ai', duration: example.duration, toneChoice: tone ? 'custom' : '', customTone: tone });
      unlock('example');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingExample('');
    }
  }

  const addShots = (files: File[]) =>
    files.length && applyShots([...shots, ...files.map((file) => mkShot(file, ''))].slice(0, MAX_IMAGES));
  const move = (i: number, d: -1 | 1) => {
    const a = [...shots];
    [a[i], a[i + d]] = [a[i + d], a[i]];
    applyShots(a);
  };

  // Message d'erreur si l'étape n'est pas complète ; les champs requis sont aussi contrôlés par le navigateur.
  const problem = (id: string) => {
    if (id === 'repo' && (!draft.repoDone || repoBusy)) return repoBusy ? 'Import en cours…' : 'Importez d’abord le dépôt.';
    if (id === 'deck' && (!draft.deckDone || repoBusy)) return repoBusy ? 'Analyse en cours…' : 'Analysez d’abord le document.';
    if (id === 'folder' && (!draft.folderDone || repoBusy)) return repoBusy ? 'Analyse en cours…' : 'Analysez d’abord le dossier.';
    if (id === 'tour' && (!draft.tourDone || repoBusy)) return repoBusy ? 'Visite en cours…' : 'Faites d’abord une visite guidée.';
    if (id === 'test' && (!draft.tourDone || repoBusy)) return repoBusy ? 'Tests en cours…' : 'Lancez d’abord les tests E2E.';
    if (id === 'review' && !draft.tourReviewed) return 'Validez la revue du parcours pour continuer.';
    if (id === 'essential' && ['title', 'description', 'useCase'].some((k) => !draft.fields[k as keyof Draft['fields']].trim())) return 'Titre, description et cas d’usage sont obligatoires.';
    if (id === 'media' && draft.logoMode === 'upload' && !logoFile) return 'Importez votre logo (ou choisissez un autre mode).';
  };

  const go = (i: number) => (location.hash = hashFor(kind, i));
  const stepIndex = (id: string) => steps.findIndex((s) => s.id === id);
  const details = [
    ['Cas d\u2019usage', draft.fields.useCase],
    ['Public', draft.fields.audience],
    ['Fonctionnalités', draft.fields.features],
    ['Équipe', draft.fields.team],
    ['Lien', draft.fields.link],
    ['Statut', draft.fields.status],
  ] as const;

  // Durée changée : si un brief existe, Sparky propose de le réécrire pour la nouvelle durée.
  function changeDuration(d: number) {
    update({ duration: d });
    if (d !== duration && draft.focus.trim()) {
      const [min, max] = sceneRange(d);
      sparkySay(`Pour ${d} secondes, il faut entre ${min} et ${max} scènes. Est-ce que tu veux qu’on adapte le script de la vidéo ?`, 'advice', [
        { label: 'Accepter', run: () => void improve(d) },
        { label: 'Refuser', run: () => {} },
      ]);
    }
  }

  async function improve(targetDuration?: number) {
    setImproving(true);
    setImproveError('');
    try {
      const r = await fetch('/api/improve-focus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft.fields, focus: draft.focus, analysisText: draft.analysisText, language: draft.language, tone: draft.toneChoice === 'custom' ? draft.customTone : draft.toneChoice, ...(targetDuration && { duration: targetDuration }) }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error ?? 'Amélioration impossible, réessayez.');
      setBeforeImprove(draft.focus);
      update({ focus: body.focus });
      unlock('improve');
    } catch (err) {
      setImproveError((err as Error).message);
    } finally {
      setImproving(false);
    }
  }

  async function submit(compare = false) {
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
    const bad = steps.findIndex((s) => problem(s.id));
    if (bad >= 0) {
      go(bad);
      setTimeout(() => setError(problem(steps[bad].id) ?? ''));
      return;
    }
    const data = new FormData();
    for (const [k, v] of Object.entries(draft.fields)) data.set(k, v);
    data.set('duration', String(duration));
    data.set('language', draft.language);
    data.set('imageUsage', String(draft.imageUsage));
    data.set('logoMode', draft.logoMode);
    data.set('tone', draft.toneChoice === 'custom' ? draft.customTone : draft.toneChoice);
    data.set('focus', draft.focus);
    data.set('model', modelId(info, draft.model));
    data.set('videoEngine', videoEngine);
    if (compare) data.set('compare', '1');
    data.set('flow', kind);
    data.set('repoContext', kind === 'general' ? '' : draft.repoContext);
    if (sessionId) data.set('sessionId', sessionId);
    for (const s of shots) {
      data.append('screens', s.file);
      data.append('captions', s.caption);
    }
    if (draft.logoMode === 'upload' && logoFile) data.set('logo', logoFile);
    setBusy(true);
    try {
      const r = await fetch('/api/jobs', { method: 'POST', body: data });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? 'Échec de l’envoi.');
      if (draft.tourId) void discardTour(draft.tourId);
      sync.cancel(); // la génération prend le relais de la session : plus d'enregistrement du brouillon
      clear();
      // Comparaison : les trois vidéos apparaissent dans l'historique, côte à côte pour le même brief.
      if (compare) location.hash = '#/history';
      else onStarted(body.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const msg = problem(step.id);
    if (msg) return setError(msg);
    setError('');
    if (last) return void submit();
    update((d) => ({ reached: d.reached.includes(steps[idx + 1].id) ? d.reached : [...d.reached, steps[idx + 1].id] }));
    go(idx + 1);
  }

  const logoLabel = { ai: 'Généré par l’IA', upload: 'Mon logo', none: 'Sans logo' }[draft.logoMode];
  const toneLabel = selectedTone?.label ?? (draft.toneChoice === 'custom' ? draft.customTone || 'Personnalisé' : 'Aucun ton imposé');
  const modelName = info?.models.find((m) => m.id === modelId(info, draft.model))?.name ?? 'Par défaut';
  const duration = Math.max(draft.duration, MIN_DURATION);

  return (
    <form className={`ts-form ${nav.current.dir}`} onSubmit={onSubmit}>
      <div>
        <h1>Votre initiative</h1>
        <p className="lead">
          {FLOW_NAMES[kind]} ·{' '}
          <button type="button" className="link" onClick={() => (location.hash = '#/new')}>Changer de type</button>
        </p>
        <p className={`draft-status ${sync.status}`} role="status" aria-live="polite">
          {sync.status === 'saving' && 'Enregistrement de la session…'}
          {sync.status === 'saved' && 'Session enregistrée : retrouvez-la dans l’historique pour la reprendre.'}
          {sync.status === 'error' && `Session non enregistrée (${sync.error}). Vos saisies restent dans cet onglet.`}
        </p>
      </div>

      <Stepper steps={steps} current={idx} reached={draft.reached} onGo={go} />

      {kind === 'tech' && (
        <RepoStep
          draft={draft}
          update={update}
          fill={fill}
          hidden={step.id !== 'repo'}
          onBusy={reportRepoBusy}
        />
      )}

      {kind === 'deck' && (
        <DeckStep
          draft={draft}
          update={update}
          fill={fill}
          hidden={step.id !== 'deck'}
          onBusy={reportRepoBusy}
          onSlides={replaceShots}
        />
      )}

      {kind === 'folder' && (
        <FolderStep draft={draft} update={update} fill={fill} hidden={step.id !== 'folder'} onBusy={reportRepoBusy} />
      )}

      {kind === 'tour' && (
        <TourStep
          draft={draft}
          update={update}
          fill={fill}
          hidden={step.id !== 'tour'}
          onBusy={reportRepoBusy}
          onShots={replaceShots}
          onAnalysis={setTourAnalysis}
        />
      )}

      {kind === 'test' && (
        <TestStep
          draft={draft}
          update={update}
          fill={fill}
          hidden={step.id !== 'test'}
          onBusy={reportRepoBusy}
          onShots={replaceShots}
          onAnalysis={setTourAnalysis}
        />
      )}

      {(kind === 'tour' || kind === 'test') && step.id === 'review' && <TourReview draft={draft} update={update} analysis={tourAnalysis} onShots={replaceShots} />}

      {step.id === 'essential' && (
        <>
        <StepBox num={`${idx + 1}.1`} title="Informations essentielles" desc="Décrivez votre initiative : ces trois champs suffisent pour générer la vidéo." badge="Requis">
          {kind === 'general' && (
            <section className="example-presets" aria-label="Exemples préremplis">
              <p className="note">Choisir un exemple remplace les champs et les captures déjà saisis.</p>
              <div className="preset-list">
                {examples.map((example) => (
                  <button key={example.label} type="button" className="preset" disabled={!!loadingExample} onClick={() => applyExample(example)}>
                    {loadingExample === example.label ? 'Chargement…' : example.label}
                  </button>
                ))}
              </div>
            </section>
          )}
          <label>
            Titre *
            <Input {...field('title')} data-sparky="title" required maxLength={80} placeholder="Ex: Refonte du portail client et agent conversationnel unifié" />
          </label>
          <label>
            Description *
            <Textarea {...field('description')} data-sparky="description" required rows={3} maxLength={2000} placeholder="Que fait l'initiative, en quelques phrases ?" />
          </label>
          <label>
            Cas d'usage normal *
            <Textarea {...field('useCase')} data-sparky="useCase" required rows={5} maxLength={4000} placeholder="Qui l'utilise, dans quel contexte, étape par étape, jusqu'au résultat." />
          </label>
        </StepBox>

        <StepBox num={`${idx + 1}.2`} title="Pour enrichir la vidéo" desc="Public, équipe, lien… autant de détails qui rendent la vidéo plus juste." badge="Optionnel">
          <div className="cols">
            <label>
              Public visé
              <Input {...field('audience')} data-sparky="audience" maxLength={1000} placeholder="Ex: Équipes produit, développeurs, clients finaux" />
            </label>
            <label>
              Fonctionnalités clés
              <Textarea {...field('features')} data-sparky="features" rows={3} maxLength={3000} placeholder="Ex: Génération IA, export vidéo, scoring automatique" />
            </label>
          </div>
          <div className="cols">
            <label>
              <span>Équipe <small>(séparée par des virgules, 5 max)</small></span>
              <Input {...field('team')} data-sparky="team" placeholder="Prénom Nom, Prénom Nom" />
            </label>
            <label>
              <span>Lien public <small>(produit ou dépôt)</small></span>
              <Input {...field('link')} data-sparky="link" type="url" placeholder="https://…" />
            </label>
          </div>
          <div className="field-group">
            <span className="field-title">Bandeau de statut <small>(affiché sur l’écran TeamSpark)</small></span>
            <div className="choices wrap" role="radiogroup" aria-label="Bandeau de statut" data-sparky="status">
              {[{ value: '', icon: '🚫', label: 'Aucun' }, ...statusPresets, { value: 'custom', icon: '✏️', label: 'Personnalisé' }].map(({ value, icon, label }) => (
                <label key={value} className="choice">
                  <input
                    type="radio"
                    name="status"
                    value={value}
                    checked={statusChoice === value}
                    onChange={() => {
                      setStatusCustom(value === 'custom');
                      update((d) => ({ fields: { ...d.fields, status: value === 'custom' ? (statusIsPreset ? '' : d.fields.status) : value } }));
                    }}
                  />
                  <span className="choice-icon" aria-hidden="true">{icon}</span>
                  {label}
                </label>
              ))}
            </div>
          </div>
          {statusChoice === 'custom' && (
            <label>
              Bandeau personnalisé <small>(40 caractères max)</small>
              <Input {...field('status')} maxLength={40} placeholder="Ex: Recherche de dev, Projet en cours" />
            </label>
          )}
        </StepBox>
        </>
      )}

      {step.id === 'media' && (
        <>
        <StepBox num={`${idx + 1}.1`} title="Captures du parcours" desc="Importez vos captures dans l’ordre du parcours : elles illustrent les scènes de la vidéo.">
          {draft.shotCount > 0 && shots.length === 0 && (
            <p className="note" role="status">Vos captures ne sont pas conservées au rechargement de la page : importez-les de nouveau.</p>
          )}
          <label className="drop" data-sparky="shots">
            <b>Glissez vos captures ici, ou <u>parcourez vos fichiers</u></b>
            <span>{MAX_IMAGES} max, dans l'ordre du parcours · PNG, JPG, WebP</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={(e) => {
                addShots(Array.from(e.currentTarget.files ?? []));
                e.currentTarget.value = '';
              }}
            />
          </label>
          <ol className="shots">
            {shots.map((s, i) => (
              <li key={s.id}>
                <img src={s.url} alt="" />
                <Input value={s.caption} placeholder="Légende (optionnelle)" maxLength={200} onChange={(e) => applyShots(shots.map((x) => (x.id === s.id ? { ...x, caption: e.target.value } : x)))} />
                <IconButton type="button" appearance="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter">↑</IconButton>
                                <IconButton type="button" appearance="ghost" disabled={i === shots.length - 1} onClick={() => move(i, 1)} aria-label="Descendre">↓</IconButton>
                                <IconButton type="button" appearance="ghost" onClick={() => applyShots(shots.filter((x) => x.id !== s.id))} aria-label="Retirer">✕</IconButton>
              </li>
            ))}
          </ol>
          {kind === 'deck' && draft.deckJobId && draft.deckSlideCount > 0 && (
            <>
              <p className="note">Aperçus du document : cliquez pour en ajouter à la vidéo ({MAX_IMAGES} max).</p>
              <div className="deck-grid">
                {Array.from({ length: draft.deckSlideCount }, (_, i) => i + 1).map((n) => {
                  const name = `${String(n).padStart(2, '0')}.png`;
                  return (
                    <button
                      key={n}
                      type="button"
                      disabled={shots.length >= MAX_IMAGES || shots.some((s) => s.file.name === name)}
                      onClick={() => fetchSlide(draft.deckJobId, n).then((f) => addShots([f]), (err: Error) => setError(err.message))}
                    >
                      <img loading="lazy" src={slideUrl(draft.deckJobId, n)} alt={`Slide ${n}`} />
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </StepBox>

        <StepBox num={`${idx + 1}.2`} title="Logo" desc="Choisissez l’identité visuelle affichée dans la capsule.">
          <div className="field-group">
            <span className="field-title">Source du logo</span>
            <div className="choices" role="radiogroup" aria-label="Logo" data-sparky="logo">
              {([['ai', 'Généré par l’IA', 'Recommandé'], ['upload', 'Mon logo', 'Import direct'], ['none', 'Sans logo', 'Neutre']] as const).map(([v, label, sub]) => (
                <label key={v} className="choice">
                  <input type="radio" name="logoMode" value={v} checked={draft.logoMode === v} onChange={() => update({ logoMode: v as LogoMode })} />
                  {label}
                  <small>{sub}</small>
                </label>
              ))}
            </div>
          </div>
          {draft.logoMode === 'upload' && (
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => setLogoFile(e.currentTarget.files?.[0])} />
          )}
        </StepBox>
        </>
      )}

      {step.id === 'style' && (
        <>
        <StepBox num={`${idx + 1}.1`} title="Composition, Durée & Puissance" desc="Choisissez le moteur vidéo, ajustez le ratio d’images, le calibrage du timing et le profil de rendu de l’IA.">
          <VideoEnginePicker engines={engines} value={videoEngine} onChange={(v) => update({ videoEngine: v })} />
          <MediaUsagePicker value={draft.imageUsage} onChange={(imageUsage) => update({ imageUsage })} />
          <DurationPicker value={duration} onChange={changeDuration} />
          <ModelPicker info={info} failed={failed} value={draft.model} onChange={(model) => update({ model })} />
          <CostEstimate info={info} model={draft.model} duration={duration} logoAi={draft.logoMode === 'ai'} />
        </StepBox>
        <StepBox num={`${idx + 1}.2`} title="Langue & Orientation du contenu" desc="Choisissez la langue d’expression et précisez les éléments clés attendus dans la capsule." badge="Étape requise">
          <div className="field-group">
            <span className="field-title">Langue de la vidéo</span>
            <div className="choices two" role="radiogroup" aria-label="Langue de la vidéo" data-sparky="language">
              {([['fr', 'Français', 'Vidéo en français'], ['en', 'English', 'Video in English']] as const).map(([v, label, sub]) => (
                <label key={v} className="choice">
                  <input type="radio" name="language" value={v} checked={draft.language === v} onChange={() => update({ language: v })} />
                  <Flag lang={v} />
                  {label}
                  <small>{sub}</small>
                </label>
              ))}
            </div>
          </div>
          <label>
            <span className="field-title box-row">
              <span>Ce que je veux voir dans la vidéo <small>(facultatif)</small></span>
              <span className="hint">{draft.focus.length}/4000</span>
            </span>
            <Textarea
              data-sparky="focus"
              rows={5}
              maxLength={4000}
              value={draft.focus}
              onChange={(e) => (setBeforeImprove(undefined), update({ focus: e.target.value }))}
              placeholder="Ex. : montrer le tableau de bord, insister sur le gain de temps, finir sur l’écran de résultat…"
            />
          </label>
          <div className="focus-actions">
            <Button type="button" appearance="ghost" data-sparky="improve" disabled={improving} onClick={() => improve()}>
              {draft.focus.trim() ? (improving ? 'Amélioration…' : 'Améliorer ✨') : improving ? 'Génération…' : 'Générer ✨'}
            </Button>
            {beforeImprove !== undefined && !improving && (
              <button type="button" className="link" onClick={() => (update({ focus: beforeImprove }), setBeforeImprove(undefined))}>Annuler</button>
            )}
            <span className="box-aside">Laissez l’IA affiner vos idées ou rédigez votre brief précis.</span>
          </div>
          <Err text={improveError} />
        </StepBox>
        <StepBox num={`${idx + 1}.3`} title="Ton de l’animation & Style visuel" desc="Définissez l’ambiance graphique, la dynamique de transition et le rythme.">
          <div className="field-group">
            <span className="field-title">Sélectionner un ton</span>
            <div className="choices wrap" role="radiogroup" aria-label="Ton de l’animation" data-sparky="tone">
              {[
                { value: '', icon: '🎬', label: 'Aucun' },
                ...tonePresets,
                { value: 'custom', icon: '✏️', label: 'Personnalisé' },
              ].map(({ value, icon, label }) => (
                <label key={value} className="choice" onMouseEnter={() => setHoveredTone(value)} onMouseMove={(e) => { mouse.current = { x: e.clientX, y: e.clientY }; if (tipRef.current) placeTip(tipRef.current, mouse.current); }} onMouseLeave={() => setHoveredTone(undefined)}>
                  <input
                    type="radio"
                    name="tone"
                    value={value}
                    checked={draft.toneChoice === value}
                    onChange={() => update({ toneChoice: value })}
                    onFocus={(e) => {
                      if (!e.currentTarget.matches(':focus-visible')) return;
                      const r = e.currentTarget.parentElement!.getBoundingClientRect();
                      mouse.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
                      setHoveredTone(value);
                    }}
                    onBlur={() => setHoveredTone(undefined)}
                  />
                  <span className="choice-icon" aria-hidden="true">{icon}</span>
                  {label}
                </label>
              ))}
            </div>
          </div>
          {previewTone && createPortal(
            <figure
              className="tone-tip"
              ref={(el) => {
                tipRef.current = el;
                if (el) placeTip(el, mouse.current);
              }}
            >
              <video
                key={previewTone.preview}
                src={`${import.meta.env.BASE_URL}tone-previews/${previewTone.preview}.mp4`}
                autoPlay
                loop
                muted
                playsInline
                preload="auto"
                aria-label={`Aperçu vidéo du ton ${previewTone.label}`}
              />
              <figcaption>{previewTone.label}</figcaption>
            </figure>,
            document.body,
          )}
          {draft.toneChoice === 'custom' && (
            <label>
              Ton personnalisé
              <Textarea rows={2} maxLength={500} value={draft.customTone} onChange={(e) => update({ customTone: e.target.value })} placeholder="Décrivez le style, le rythme ou l’ambiance souhaités" />
            </label>
          )}
        </StepBox>
        </>
      )}

      {step.id === 'recap' && (
        <fieldset className="sec">
          <legend>Récapitulatif</legend>
          <p className="lead">Relisez avant de lancer la génération.</p>
          {kind === 'tech' && (
            <RecapCard title="Dépôt" onEdit={() => go(stepIndex('repo'))}>
              <p className="recap-text">{draft.repoUrl || '—'}</p>
              {draft.analysisText && <p className="hint">Analyse du code effectuée, non comptée dans l'estimation.</p>}
            </RecapCard>
          )}
          {kind === 'deck' && (
            <RecapCard title="Présentation" onEdit={() => go(stepIndex('deck'))}>
              <p className="recap-text">{draft.deckSlideCount} slides analysées</p>
            </RecapCard>
          )}
          {kind === 'folder' && (
            <RecapCard title="Dossier" onEdit={() => go(stepIndex('folder'))}>
              <p className="recap-text">{draft.folderName || '—'}</p>
              <p className="hint">{draft.folderFileCount} fichiers analysés, non comptés dans l'estimation.</p>
            </RecapCard>
          )}
          {kind === 'tour' && (
            <RecapCard title="Visite" onEdit={() => go(stepIndex('tour'))}>
              <p className="recap-text">{draft.tourTarget || '—'}</p>
              <p className="hint">{draft.tourStepCount} étapes observées ; le parcours est transmis comme contexte de la génération.</p>
            </RecapCard>
          )}
          {kind === 'test' && (
            <RecapCard title="Tests" onEdit={() => go(stepIndex('test'))}>
              <p className="recap-text">{draft.tourTarget || '—'}</p>
              <p className="hint">{draft.tourStepCount} étapes enregistrées pendant le test E2E ; le parcours est transmis comme contexte de la génération.</p>
            </RecapCard>
          )}
          <RecapCard title="Initiative" onEdit={() => go(stepIndex('essential'))}>
            <p className="recap-name">{draft.fields.title || '—'}</p>
            <p className="recap-text">{draft.fields.description || '—'}</p>
            <dl className="recap-list">
              {details.map(([label, value]) => value && <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}
            </dl>
          </RecapCard>
          <RecapCard title="Médias" onEdit={() => go(stepIndex('media'))}>
            {shots.length > 0 && (
              <div className="recap-shots">
                {shots.map((s) => <img key={s.id} src={s.url} alt="" />)}
              </div>
            )}
            <div className="recap-chips">
              <span>{shots.length} capture{shots.length > 1 ? 's' : ''}</span>
              <span>Logo : {logoLabel}</span>
            </div>
          </RecapCard>
          <RecapCard title="Style & durée" onEdit={() => go(stepIndex('style'))}>
            <div className="recap-chips">
              <span>{draft.language === 'en' ? 'English' : 'Français'}</span>
              <span>{toneLabel}</span>
              <span>Médias : {imageUsageLevel(draft.imageUsage).label}</span>
              <span>{duration} s</span>
              <span>{modelName}</span>
              <span>Moteur : {VIDEO_ENGINE_LABELS[videoEngine].name}</span>
            </div>
            {draft.focus.trim() && <p className="recap-text">{draft.focus}</p>}
          </RecapCard>
          <CostEstimate info={info} model={draft.model} duration={duration} logoAi={draft.logoMode === 'ai'} />
        </fieldset>
      )}

      <Err text={error} />
      <div className="wizard-nav">
        <Button type="button" appearance="ghost" disabled={idx === 0 || busy} onClick={() => go(idx - 1)}>Précédent</Button>
        {last && (
          <Button type="button" appearance="ghost" data-sparky="compare" disabled={busy || !engines?.raea} title={engines?.raea ? undefined : 'Nécessite raea sur le serveur'} onClick={() => void submit(true)}>
            Générer les 3 pour comparer
          </Button>
        )}
        <Button type="submit" data-sparky="next" disabled={busy || ((step.id === 'repo' || step.id === 'deck' || step.id === 'folder' || step.id === 'tour' || step.id === 'test') && repoBusy)}>{last ? (busy ? 'Envoi…' : 'Lancer la génération') : 'Suivant'}</Button>
      </div>
      {last && <p className="hint center">Génération motorisée par votre accès GitHub Copilot</p>}
      {last && <p className="hint center">« Générer les 3 » lance Brag, HyperFrames et raea sur le même brief, en parallèle : trois vidéos, donc environ trois fois le coût estimé.</p>}
    </form>
  );
}
