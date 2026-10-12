import { zipSync } from 'fflate';

// Minimal view of FileSystemDirectoryHandle: lets the scan be tested with fake trees.
export type FileH = { kind: 'file'; name: string; getFile(): Promise<{ size: number; arrayBuffer(): Promise<ArrayBuffer> }> };
export type DirH = { kind: 'directory'; name: string; values(): AsyncIterable<FileH | DirH> };

export const SCAN_LIMITS = { fileBytes: 150_000, files: 3000, totalBytes: 16_000_000, entries: 50_000, candidates: 10_000, depth: 12 };

// Même règles que le serveur (server/repo.mjs, qui fait foi : il re-filtre tout ce qu'il reçoit).
const SKIP_DIR = new Set([
  'node_modules', '.git', 'dist', 'build', '.next', 'vendor', 'bin', 'obj', '__pycache__', '.venv', 'venv', 'target', 'coverage', '.idea', '.vs',
  'out', 'release', 'debug', 'publish', 'artifacts', 'testresults', 'x64', 'x86', '.gradle', '.angular', '.nuxt', '.svelte-kit', '.turbo', '.cache',
  '.parcel-cache', '.pytest_cache', '.mypy_cache', '.terraform', '.dart_tool', 'pods', 'bower_components', '.vscode',
]);
const SKIP_DIR_RE = /^net(standard|coreapp)?\d[\w.-]*$/i;
const SKIP_FILE =
  /\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|tgz|mp[34]|mov|woff2?|ttf|eot|otf|dll|exe|so|class|jar|lock|map|snap)$|^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$|\.min\.(js|css)$/i;
const SKIP_SECRET = /^\.env(\.(?!example$|sample$|template$).*)?$|\.(pem|key|pfx|p12|cer|crt|user)$|^id_(rsa|dsa|ecdsa|ed25519)|^local\.settings\.json$|^appsettings\.[^.]+\.json$|^secrets?\./i;
const IMPORTANT = /^(readme(\.\w+)?|package\.json|pyproject\.toml|pom\.xml|go\.mod|cargo\.toml|.*\.(csproj|sln))$/i;

export const isSkippedDir = (name: string) => SKIP_DIR.has(name.toLowerCase()) || SKIP_DIR_RE.test(name);
export const isSkippedFile = (name: string) => SKIP_FILE.test(name) || SKIP_SECRET.test(name);

export type ScanResult = {
  files: Map<string, Uint8Array>;
  bytes: number;
  ignoredDirs: string[];
  truncated: boolean;
};

export type Progress = { visited: number; kept: number };

// Parcours en largeur : les dossiers ignorés ne sont jamais ouverts, et les fichiers proches de la racine passent avant les profonds si un plafond est atteint.
export async function scanFolder(root: DirH, opts: { signal?: AbortSignal; onProgress?: (p: Progress) => void } = {}): Promise<ScanResult> {
  const { signal, onProgress } = opts;
  const L = SCAN_LIMITS;
  const ignored = new Set<string>();
  const candidates: { path: string; h: FileH }[] = [];
  let truncated = false;
  let visited = 0;
  let queue: { h: DirH; path: string; depth: number }[] = [{ h: root, path: '', depth: 0 }];

  walk: while (queue.length) {
    const next: typeof queue = [];
    for (const dir of queue) {
      for await (const e of dir.h.values()) {
        signal?.throwIfAborted();
        if (++visited > L.entries || candidates.length >= L.candidates) {
          truncated = true;
          break walk;
        }
        if (visited % 200 === 0) {
          onProgress?.({ visited, kept: candidates.length });
          await new Promise((r) => setTimeout(r)); // laisse l'interface respirer sur un gros dossier
        }
        if (e.kind === 'directory') {
          if (isSkippedDir(e.name)) ignored.add(e.name);
          else if (dir.depth + 1 > L.depth) truncated = true;
          else next.push({ h: e, path: `${dir.path}${e.name}/`, depth: dir.depth + 1 });
        } else if (!isSkippedFile(e.name)) candidates.push({ path: dir.path + e.name, h: e });
      }
    }
    queue = next;
  }

  // Tri stable : manifestes et README d'abord, puis l'ordre de découverte (peu profond d'abord).
  const rank = (path: string) => (IMPORTANT.test(path.split('/').pop()!) ? 0 : 1);
  candidates.sort((a, b) => rank(a.path) - rank(b.path));

  const files = new Map<string, Uint8Array>();
  let bytes = 0;
  const BATCH = 16;
  read: for (let i = 0; i < candidates.length; i += BATCH) {
    const batch = await Promise.all(
      candidates.slice(i, i + BATCH).map(async ({ path, h }) => {
        signal?.throwIfAborted();
        const f = await h.getFile().catch(() => undefined);
        if (!f || f.size === 0 || f.size > L.fileBytes) return undefined;
        const data = new Uint8Array(await f.arrayBuffer());
        return data.subarray(0, 1024).includes(0) ? undefined : { path, data }; // binaire
      }),
    );
    for (const item of batch) {
      if (!item) continue;
      if (files.size >= L.files || bytes + item.data.length > L.totalBytes) {
        truncated = true;
        break read;
      }
      files.set(item.path, item.data);
      bytes += item.data.length;
    }
    onProgress?.({ visited, kept: files.size });
  }
  return { files, bytes, ignoredDirs: [...ignored].sort(), truncated };
}

export const zipFiles = (files: Map<string, Uint8Array>) => zipSync(Object.fromEntries(files), { level: 6 });

// Repli sans showDirectoryPicker (Firefox, Safari) : reconstitue un arbre à partir de webkitRelativePath.
export function dirFromFileList(list: FileList | File[]): DirH {
  type Node = { dirs: Map<string, Node>; files: File[] };
  const root: Node = { dirs: new Map(), files: [] };
  let rootName = '';
  for (const f of Array.from(list)) {
    const parts = (f.webkitRelativePath || f.name).split('/');
    rootName ||= parts[0];
    let n = root;
    for (const p of parts.slice(1, -1)) n = n.dirs.get(p) ?? (n.dirs.set(p, { dirs: new Map(), files: [] }), n.dirs.get(p)!);
    n.files.push(f);
  }
  const toDir = (name: string, n: Node): DirH => ({
    kind: 'directory',
    name,
    async *values() {
      for (const [d, sub] of n.dirs) yield toDir(d, sub);
      for (const f of n.files) yield { kind: 'file', name: f.name, getFile: async () => f };
    },
  });
  return toDir(rootName, root);
}
