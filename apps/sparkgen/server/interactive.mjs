// Storyboard interactif : le graphe de scènes est découpé en segments (suites linéaires rendues chacune en un MP4).
// Un lecteur HTML autonome enchaîne les segments selon les choix. Le tout est livré dans un zip.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';

export const INTERACTIVE_MANIFEST = 'story.json';
export const INTERACTIVE_PLAYER = 'index.html';
export const INTERACTIVE_ZIP = 'interactive.zip';
export const segmentFile = (index) => `segment-${index + 1}.mp4`;
export const INTERACTIVE_ENGINES = ['hyperframes', 'brag', 'raea'];
// HyperFrames garde les chemins historiques à la racine du job ; Brag et Raea ont leur dossier.
export const interactiveDir = (jobDir, engine) => (engine === 'hyperframes' ? jobDir : join(jobDir, `interactive-${engine}`));
export const interactiveZipPath = (jobDir, engine) => join(interactiveDir(jobDir, engine), INTERACTIVE_ZIP);

// Scène sans `suivant` : la scène suivante dans la liste ; la dernière finit l'histoire.
const nextIdOf = (scenes, index) => (scenes[index].suivant !== undefined ? scenes[index].suivant : scenes[index + 1]?.id ?? null);

// Découpe le storyboard en segments. Une cible est `{ segment: n }` ou `{ fin: titre | null }`.
// Un segment est une suite de scènes : il s'arrête à un choix (scène interactive) ou à une cible qui doit commencer un autre segment.
export function planStory({ scenes, sorties = [] }) {
  const sceneIndex = new Map(scenes.map((s, i) => [s.id, i]));
  const sortieById = new Map(sorties.map((s) => [s.id, s]));

  // Successeurs bruts (scènes et sorties) et sources de chaque nœud.
  const targetsOf = (id) => {
    if (sceneIndex.has(id)) {
      const index = sceneIndex.get(id);
      const scene = scenes[index];
      return scene.type === 'interactive' ? scene.choix.map((c) => c.cible) : [nextIdOf(scenes, index)];
    }
    return [sortieById.get(id)?.suivant ?? null];
  };
  const incoming = new Map();
  const addIncoming = (target, source) => {
    if (target === null) return;
    incoming.set(target, [...(incoming.get(target) ?? []), source]);
  };
  for (const scene of scenes) targetsOf(scene.id).forEach((t) => addIncoming(t, scene.id));
  for (const sortie of sorties) targetsOf(sortie.id).forEach((t) => addIncoming(t, sortie.id));

  // Nœuds atteignables depuis la première scène.
  const reachable = new Set();
  const queue = [scenes[0].id];
  while (queue.length) {
    const id = queue.pop();
    if (id === null || reachable.has(id)) continue;
    reachable.add(id);
    queue.push(...targetsOf(id));
  }

  // Une scène rejoint le segment de sa source seulement si cette source est une scène linéaire unique.
  const isChainLink = (id) => {
    const sources = incoming.get(id) ?? [];
    return id !== scenes[0].id && sources.length === 1 && sceneIndex.has(sources[0]) && scenes[sceneIndex.get(sources[0])].type !== 'interactive';
  };
  const entries = scenes.filter((s) => reachable.has(s.id) && !isChainLink(s.id));
  const segmentOf = new Map(entries.map((s, k) => [s.id, k]));

  // Suit les sorties sans scène jusqu'à une scène (segment) ou une fin.
  const resolve = (id) => {
    const seen = new Set();
    while (id !== null && !sceneIndex.has(id)) {
      if (seen.has(id)) throw new Error('Sorties en boucle sans scène.');
      seen.add(id);
      const sortie = sortieById.get(id);
      if (sortie.suivant === undefined || sortie.suivant === null) return { fin: sortie.titre };
      id = sortie.suivant;
    }
    if (id === null) return { fin: null };
    return { segment: segmentOf.get(id) };
  };

  const segments = entries.map((entry) => {
    let index = sceneIndex.get(entry.id);
    const members = [scenes[index]];
    while (scenes[index].type !== 'interactive') {
      const next = nextIdOf(scenes, index);
      if (next === null || !sceneIndex.has(next) || !isChainLink(next)) break;
      index = sceneIndex.get(next);
      members.push(scenes[index]);
    }
    const last = scenes[index];
    const interactive = last.type === 'interactive';
    return {
      scenes: members,
      choix: interactive ? last.choix.map((c) => {
        if (c.cible === null) throw new Error(`Choix « ${c.libelle} » non relié : reliez-le avant de générer la vidéo.`);
        return { libelle: c.libelle, cible: resolve(c.cible), ...(c.zone ? { zone: c.zone } : {}) };
      }) : [],
      suite: interactive ? null : resolve(nextIdOf(scenes, index)),
    };
  });

  // Une suite de segments sans choix ni fin tournerait en boucle dans le lecteur.
  segments.forEach((start, id) => {
    const seen = new Set();
    let current = start;
    let currentId = id;
    while (current.choix.length === 0 && current.suite.segment !== undefined) {
      if (seen.has(currentId)) throw new Error('Boucle sans choix ni fin : ajoutez une sortie ou une scène interactive.');
      seen.add(currentId);
      currentId = current.suite.segment;
      current = segments[currentId];
    }
  });

  return { segments };
}

export function manifestFor(plan) {
  return {
    version: 1,
    start: 0,
    segments: plan.segments.map((seg, k) => ({
      id: k,
      file: segmentFile(k),
      duree: seg.scenes.reduce((n, s) => n + s.duree, 0),
      choix: seg.choix,
      suite: seg.suite,
    })),
  };
}

// Lecteur autonome : fonctionne en ouvrant index.html directement (manifeste intégré, pas de requête réseau).
export function playerHtml(manifest) {
  const data = JSON.stringify(manifest).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Storyboard interactif</title>
<style>
  html,body{margin:0;height:100%;background:#000;color:#fff;font-family:system-ui,sans-serif}
  .stage{position:relative;width:100%;max-width:1280px;aspect-ratio:16/9;margin:0 auto;background:#000}
  video{width:100%;height:100%;display:block}
  .overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:12px;padding:24px;background:linear-gradient(transparent,rgba(0,0,0,.6))}
  .overlay[hidden]{display:none}
  .choice{min-width:260px;padding:14px 22px;border:2px solid #fff;border-radius:999px;background:rgba(0,0,0,.55);color:#fff;font:600 18px system-ui,sans-serif;cursor:pointer;opacity:0;transform:translateY(16px);animation:rise .5s ease forwards}
  .choice:hover,.choice:focus-visible{background:#fff;color:#000}
  .start,.restart{padding:14px 26px;border:0;border-radius:999px;background:#fff;color:#000;font:600 18px system-ui,sans-serif;cursor:pointer}
  .title{font:700 28px system-ui,sans-serif;text-align:center}
  .overlay.zoned{display:block;padding:0;background:none}
  .zone{position:absolute;margin:0;padding:0;border:1px solid transparent;border-radius:12px;background:transparent;cursor:pointer}
  .zone:hover,.zone:focus-visible{border-color:rgba(255,255,255,.85);background:rgba(255,255,255,.08);outline:none}
  @keyframes rise{to{opacity:1;transform:none}}
  @media (prefers-reduced-motion:reduce){.choice{animation:none;opacity:1;transform:none}}
</style>
</head>
<body>
<div class="stage">
  <video id="video" playsinline></video>
  <div id="start" class="overlay"><button class="start" type="button">Lancer</button></div>
  <div id="choices" class="overlay" hidden></div>
  <div id="end" class="overlay" hidden><p class="title" id="end-title"></p><button class="restart" type="button">Revoir depuis le début</button></div>
</div>
<script type="application/json" id="story">${data}</script>
<script>
(() => {
  const story = JSON.parse(document.getElementById('story').textContent);
  const segments = new Map(story.segments.map((s) => [s.id, s]));
  const video = document.getElementById('video');
  const startBox = document.getElementById('start');
  const choicesBox = document.getElementById('choices');
  const endBox = document.getElementById('end');
  const endTitle = document.getElementById('end-title');
  let current = null;

  const hide = (box) => { box.hidden = true; };
  const show = (box) => { box.hidden = false; };

  function play(id) {
    current = segments.get(id);
    hide(choicesBox);
    hide(endBox);
    hide(startBox);
    video.src = current.file;
    video.play();
  }

  function go(target) {
    if ('segment' in target) play(target.segment);
    else {
      current = null;
      endTitle.textContent = target.fin ?? 'Fin';
      show(endBox);
    }
  }

  function renderChoices() {
    // Zones sur la vidéo quand chaque bouton a été repéré ; sinon pilules en bas du cadre.
    const zoned = current.choix.every((c) => c.zone);
    choicesBox.classList.toggle('zoned', zoned);
    choicesBox.replaceChildren(...current.choix.map((choix, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      if (zoned) {
        button.className = 'zone';
        button.setAttribute('aria-label', choix.libelle);
        Object.assign(button.style, {
          left: choix.zone.x + '%', top: choix.zone.y + '%', width: choix.zone.w + '%', height: choix.zone.h + '%',
        });
      } else {
        button.className = 'choice';
        button.textContent = choix.libelle;
        button.style.animationDelay = (i * 0.15) + 's';
      }
      button.addEventListener('click', () => go(choix.cible));
      return button;
    }));
    show(choicesBox);
  }

  video.addEventListener('ended', () => {
    if (!current) return;
    if (current.choix.length) renderChoices();
    else go(current.suite);
  });
  startBox.querySelector('button').addEventListener('click', () => play(story.start));
  endBox.querySelector('button').addEventListener('click', () => play(story.start));
})();
</script>
</body>
</html>
`;
}

// Zip sans compression (les MP4 sont déjà compressés). Format minimal : un en-tête local, un index central par fichier.
export function zipStore(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  const DOS_DATE = 0x0021; // 1er janvier 1980
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // nom en UTF-8
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    locals.push(local, nameBuf, data);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, end]);
}

// Rendu complet : chaque segment est rendu par `render({ scenes, output, workDir, labels, choix })`, puis le manifeste, le lecteur et le zip sont écrits dans le dossier du moteur.
// `choix` porte les libellés avec leur zone enregistrée (null si absente) ; `labels` n'est fourni que si une zone manque (détection).
export async function renderInteractive({ jobDir, plan, engine = 'hyperframes', render, emit = () => {}, onProgress = () => {}, readFile }) {
  const outDir = interactiveDir(jobDir, engine);
  mkdirSync(outDir, { recursive: true });
  const total = plan.segments.length;
  for (const [k, seg] of plan.segments.entries()) {
    emit({ type: 'log', text: `Segment ${k + 1}/${total}` });
    const segmentStarted = Date.now();
    onProgress({ segment: k, segments: total, label: seg.scenes[0]?.titre, segmentStartedAt: new Date(segmentStarted).toISOString() });
    // Zones enregistrées (détection à la génération ou placement manuel) : la détection ne tourne que pour les choix qui n'en ont pas.
    const stored = seg.choix.map((c) => c.zone ?? null);
    const labels = stored.some((z) => !z) ? seg.choix.map((c) => c.libelle) : null;
    const choix = seg.choix.map((c, i) => ({ libelle: c.libelle, zone: stored[i] }));
    const { zones: detected } = await render({ scenes: seg.scenes, output: join(outDir, segmentFile(k)), workDir: join(outDir, `segment-${k + 1}-work`), labels, choix });
    emit({ type: 'timing', step: `segment-${k + 1}`, durationMs: Date.now() - segmentStarted });
    const zones = stored.map((z, i) => z ?? detected?.[i] ?? null);
    const missing = seg.choix.filter((_, i) => !zones[i]).map((c) => `« ${c.libelle} »`);
    if (missing.length) throw new Error(`Choix introuvable dans la maquette (segment ${k + 1}) : ${missing.join(', ')}. Le libellé doit être le texte affiché sur le bouton : régénérez la maquette de la scène interactive de ce segment.`);
    seg.choix.forEach((choix, i) => (choix.zone = zones[i]));
    onProgress({ segment: k + 1, segments: total });
  }
  const manifest = manifestFor(plan);
  writeFileSync(join(outDir, INTERACTIVE_MANIFEST), JSON.stringify(manifest, null, 2));
  writeFileSync(join(outDir, INTERACTIVE_PLAYER), playerHtml(manifest));
  const files = [INTERACTIVE_PLAYER, INTERACTIVE_MANIFEST, ...plan.segments.map((_, k) => segmentFile(k))];
  const zip = zipStore(files.map((name) => ({ name, data: readFile(join(outDir, name)) })));
  writeFileSync(join(outDir, INTERACTIVE_ZIP), zip);
  return { segments: total };
}
