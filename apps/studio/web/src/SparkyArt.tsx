import type { CSSProperties, ReactNode } from 'react';
import { COLORS, type Gear, type Prefs } from './sparkyStore';

// Grille 24×16 : chaque caractère d'une carte est un pixel, '.' est transparent.
type Pal = Record<string, string>;

function Sprite({ map, x, y, pal, className }: { map: string[]; x: number; y: number; pal: Pal; className?: string }) {
  const rects: ReactNode[] = [];
  map.forEach((row, j) => {
    for (let i = 0; i < row.length; ) {
      const ch = row[i];
      if (ch === '.') {
        i++;
        continue;
      }
      let k = i;
      while (row[k + 1] === ch) k++;
      rects.push(<rect key={`${i}-${j}`} x={x + i} y={y + j} width={k - i + 1} height={1} style={{ fill: pal[ch] }} />);
      i = k + 1;
    }
  });
  return <g className={className}>{rects}</g>;
}

const BODY: Pal = { b: 'var(--sp-body)', d: 'var(--sp-dark)', l: 'var(--sp-light)' };
const INK = '#0b1730';

const BODY_MAP = [
  '....bbbb....',
  '...lbbbbb...',
  '..bbbbbbbb..',
  '..bbbbbbbb..',
  '.bbbbbbbbbb.',
  '.bbbbbbbbbb.',
  'bbbbbbbbbbbb',
  'dddddddddddd',
  '.dd.dddd.dd.',
];

const HAT_MAPS: Record<string, { x: number; y: number; map: string[]; pal: Pal }> = {
  cap: { x: 8, y: 4, map: ['..rrrr..', '.rrwrrr.', 'rrrrrrrr'], pal: { r: '#e5484d', w: '#ffd2d4' } },
  wizard: {
    x: 8,
    y: 0,
    map: ['...pp...', '...pp...', '..pppp..', '..ppyp..', '.pppppp.', '.pppppp.', 'pppppppp'],
    pal: { p: '#6b4ad1', y: '#ffd23f' },
  },
  crown: { x: 9, y: 4, map: ['y.yy.y', 'yyyyyy', 'yryyry'], pal: { y: '#ffd23f', r: '#e5484d' } },
  party: {
    x: 9,
    y: 1,
    map: ['..yy..', '..pp..', '.pbbp.', '.pppp.', 'pbbbbp', 'pppppp'],
    pal: { y: '#ffd23f', p: '#ff5db1', b: '#4cc9f0' },
  },
  hardhat: { x: 8, y: 4, map: ['...yy...', '.yyyyyy.', 'yyhyyyyy'], pal: { y: '#ffc928', h: '#fff0a0' } },
  beret: { x: 8, y: 4, map: ['....s...', '.bbbbbb.', 'bbbbbbbb'], pal: { b: '#3a5bd9', s: '#1d2d73' } },
  mortar: { x: 8, y: 3, map: ['...hh...', '.hhhhhh.', 'kkkkkkky', '..kkkk.y'], pal: { k: '#2d3a5a', h: '#6a7fbd', y: '#ffd23f' } },
  explorer: { x: 7, y: 4, map: ['..tttttt..', '.bbbbbbbb.', 'nnnnnnnnnn'], pal: { t: '#c9a36a', b: '#7a4a1e', n: '#a67c45' } },
  miner: { x: 8, y: 3, map: ['...yy...', '..oooo..', '.oooooo.', 'oooooooo'], pal: { o: '#ff8a1f', y: '#fff3a0' } },
  headlamp: { x: 8, y: 3, map: ['...ww...', '.kkkkkk.', 'kkkkkkkk'], pal: { w: '#fff3a0', k: '#4a5568' } },
  dollar: {
    x: 7,
    y: 0,
    map: ['.ggggggg.', '.ggyyygg.', '.ggygggg.', '.ggyyygg.', '.ggggygg.', '.ggyyygg.', 'ddddddddd'],
    pal: { g: '#2f9e44', d: '#1f6f30', y: '#ffe066' },
  },
};

// `over` : dessinées par-dessus les yeux (bandeau, cache-œil) au lieu de derrière.
const GLASSES_MAPS: Record<string, { y: number; maps: string[][]; xs: number[]; pal: Pal; over?: boolean }> = {
  round: { y: 8, xs: [8, 12], maps: [['ffff', 'f..f', 'f..f', 'ffff'], ['ffff', 'f..f', 'f..f', 'ffff']], pal: { f: '#ffffff' } },
  sun: { y: 9, xs: [9], maps: [['dddddd', 'dd..dd']], pal: { d: INK } },
  star: { y: 8, xs: [7, 12], maps: [['..y..', 'yyyyy', '.yyy.', '.y.y.'], ['..y..', 'yyyyy', '.yyy.', '.y.y.']], pal: { y: '#ffd23f' } },
  sleep: { y: 9, xs: [7], maps: [['.mmmmmmmm.', 'mllmmmmllm', '.mmmmmmmm.']], pal: { m: '#3b2f7a', l: '#c3b5ff' }, over: true },
  pirate: { y: 8, xs: [8], maps: [['ssssssss', '.ppp....', '.ppp....']], pal: { s: '#3a2a1a', p: '#15151c' }, over: true },
};

const INK_PAL: Pal = { i: INK };
const TEAR = '#5ec8ff';
const CONFETTI = ['#ff5db1', '#4cc9f0', '#ffd23f', '#7ee081', '#b28dff'];
const CONFETTI_AT: [number, number][] = [[3, 2], [6, 0], [9, 1], [12, 0], [15, 1], [18, 0], [21, 2], [4, 5], [20, 5]];
// Cape de héros, dessinée derrière le corps.
const CAPE_MAP = ['..rrrrrrrrrr..', '.rrrrrrrrrrrr.', 'rrrrrrrrrrrrrr', 'rrrrrrrrrrrrrr', 'rrrrrrrrrrrrrr', '.rddddddddddr.'];
// Bras levés : main de 2×2 puis un trait diagonal jusqu'au flanc du corps.
const ARM_L = ['ll...', 'll...', '.l...', '..l..', '...l.', '....l'];
const ARM_R = ['...ll', '...ll', '...l.', '..l..', '.l...', 'l....'];

export default function SparkyArt({ prefs, pose = 'idle', gear, flip, size = 4 }: { prefs: Prefs; pose?: string; gear?: Gear; flip?: boolean; size?: number }) {
  const color = COLORS.find((c) => c.id === prefs.color) ?? COLORS[0];
  const hat = HAT_MAPS[prefs.hat];
  const glasses = GLASSES_MAPS[prefs.glasses];
  const style = { '--sp-body': color.body, '--sp-dark': color.dark, '--sp-light': color.light, transform: flip ? 'scaleX(-1)' : undefined } as CSSProperties;
  const wing: Pal = { w: '#ffffff', x: '#c9dcff' };
  const tank: Pal = { g: '#c4cad6', d: '#6b7385' };
  const fire: Pal = { o: '#ff7a1a', y: '#ffe066' };

  return (
    <svg className={`sp sp-${pose}`} width={24 * size} height={16 * size} viewBox="0 0 24 16" shapeRendering="crispEdges" style={style} aria-hidden="true" focusable="false">
      <rect x={7} y={15} width={10} height={1} fill="#000" opacity={0.22} />
      {gear === 'wings' && (
        <>
          <Sprite className="sp-wing sp-wing-l" x={0} y={5} pal={wing} map={['w.....', 'ww....', 'wwxx..', 'wwwwxx', '.wwwww', '..wwww']} />
          <Sprite className="sp-wing sp-wing-r" x={18} y={5} pal={wing} map={['.....w', '....ww', '..xxww', 'xxwwww', 'wwwww.', 'wwww..']} />
        </>
      )}
      {gear === 'jetpack' && (
        <>
          <Sprite x={4} y={8} pal={tank} map={['gg', 'gg', 'gg', 'dd']} />
          <Sprite x={18} y={8} pal={tank} map={['gg', 'gg', 'gg', 'dd']} />
          <Sprite className="sp-fire" x={4} y={12} pal={fire} map={['oo', 'oy', '.o']} />
          <Sprite className="sp-fire" x={18} y={12} pal={fire} map={['oo', 'yo', 'o.']} />
        </>
      )}
      <ellipse className="sp-halo" cx={12} cy={10} rx={10} ry={6} fill="#9fd0ff" />
      <g className="sp-bob">
        <Sprite className="sp-cape" x={5} y={9} pal={{ r: '#d6334a', d: '#9c1f33' }} map={CAPE_MAP} />
        <Sprite className="sp-ant sp-ant-l" x={8} y={4} pal={BODY} map={['l.', '.l']} />
        <Sprite className="sp-ant sp-ant-r" x={14} y={4} pal={BODY} map={['.l', 'l.']} />
        <Sprite x={6} y={6} pal={BODY} map={BODY_MAP} />
        <Sprite className="sp-arm sp-arm-l" x={2} y={6} pal={{ l: 'var(--sp-light)' }} map={ARM_L} />
        <Sprite className="sp-arm sp-arm-r" x={17} y={6} pal={{ l: 'var(--sp-light)' }} map={ARM_R} />
        <g className="sp-face">
          {glasses && !glasses.over && glasses.xs.map((x, i) => <Sprite key={x} x={x} y={glasses.y} pal={glasses.pal} map={glasses.maps[i]} />)}
          <g className="sp-eyes">
            <rect x={10} y={9} width={1} height={2} fill={INK} />
            <rect x={13} y={9} width={1} height={2} fill={INK} />
          </g>
          <g className="sp-closed" fill={INK}>
            <rect x={9} y={10} width={2} height={1} />
            <rect x={13} y={10} width={2} height={1} />
          </g>
          <Sprite className="sp-e-happy" x={8} y={9} pal={INK_PAL}           map={['.i....i.', 'i.i..i.i']} />
                    <Sprite className="sp-blush" x={8} y={11} pal={{ r: '#ff6b6b' }} map={['rr....rr']} />
          <Sprite className="sp-e-dot" x={10} y={10} pal={INK_PAL} map={['i..i']} />
          <rect className="sp-mouth" x={11} y={12} width={2} height={1} fill={INK} />
          <Sprite className="sp-m sp-m-smile" x={10} y={12} pal={INK_PAL} map={['i..i', '.ii.']} />
          <Sprite className="sp-m sp-m-big" x={10} y={12} pal={{ i: INK, r: '#ff6b81' }} map={['iiii', 'irri']} />
          <Sprite className="sp-m sp-m-frown" x={10} y={12} pal={INK_PAL} map={['.ii.', 'i..i']} />
          <Sprite className="sp-m sp-m-wave" x={10} y={12} pal={INK_PAL} map={['i.i.', '.i.i']} />
          <Sprite className="sp-m sp-m-grit" x={10} y={12} pal={{ i: INK, w: '#ffffff' }} map={['iiii', 'wwww']} />
          <Sprite className="sp-m sp-m-o" x={11} y={12} pal={INK_PAL} map={['ii', 'ii']} />
          <Sprite className="sp-brows sp-brows-angry" x={9} y={7} pal={INK_PAL} map={['i..', '.ii']} />
          <Sprite className="sp-brows sp-brows-angry" x={12} y={7} pal={INK_PAL} map={['..i', 'ii.']} />
          <Sprite className="sp-brows sp-brows-sad" x={9} y={7} pal={INK_PAL} map={['..i', 'ii.']} />
          <Sprite className="sp-brows sp-brows-sad" x={12} y={7} pal={INK_PAL} map={['i..', '.ii']} />
          <Sprite className="sp-brows sp-brows-flat" x={9} y={8} pal={INK_PAL} map={['ii']} />
          <Sprite className="sp-brows sp-brows-flat" x={13} y={8} pal={INK_PAL} map={['ii']} />
          <rect className="sp-tear sp-tear-a" x={9} y={11} width={1} height={2} fill={TEAR} />
          <rect className="sp-tear sp-tear-b" x={14} y={11} width={1} height={2} fill={TEAR} />
          {glasses?.over && glasses.xs.map((x, i) => <Sprite key={x} x={x} y={glasses.y} pal={glasses.pal} map={glasses.maps[i]} />)}
        </g>
        <rect className="sp-seam" x={11} y={8} width={2} height={5} fill={INK} />
        {hat && <Sprite x={hat.x} y={hat.y} pal={hat.pal} map={hat.map} />}
        <Sprite className="sp-facepalm" x={13} y={8} pal={{ l: 'var(--sp-light)', d: 'var(--sp-dark)' }} map={['lll', 'lll', 'dll']} />
        <Sprite className="sp-sweat" x={16} y={6} pal={{ s: '#9fd8ff' }} map={['.s', 'ss', 'ss']} />
        <Sprite className="sp-steam sp-steam-l" x={4} y={5} pal={{ w: '#e8f4ff' }} map={['.w.', 'www', '.w.']} />
        <Sprite className="sp-steam sp-steam-r" x={18} y={5} pal={{ w: '#e8f4ff' }} map={['.w.', 'www', '.w.']} />
        <Sprite className="sp-qmark" x={18} y={1} pal={{ y: '#ffd23f' }} map={['yyy', '..y', '.yy', '...', '.y.']} />
        <Sprite className="sp-crave" x={17} y={0} pal={{ w: '#ffffff', y: '#ffd23f', o: '#ff9a3c' }} map={['.wwww.', 'wwyyww', 'wyoyyw', 'wwyyww', '.wwww.', '.....w']} />
        <rect className="sp-drool" x={13} y={13} width={1} height={2} fill="#9fd8ff" />
        <g className="sp-dots" fill="#ffffff">
          <rect x={17} y={3} width={1} height={1} />
          <rect x={19} y={3} width={1} height={1} />
          <rect x={21} y={3} width={1} height={1} />
        </g>
        <Sprite className="sp-gear" x={19} y={5} pal={{ g: '#c4cad6' }} map={['..g..', '.ggg.', 'gg.gg', '.ggg.', '..g..']} />
        <Sprite className="sp-snot" x={15} y={10} pal={{ w: '#e8f4ff' }} map={['.ww.', 'w..w', 'w..w', '.ww.']} />
        <g className="sp-laptop">
          <Sprite x={18} y={13} pal={{ g: '#c4cad6', d: '#6b7385' }} map={['gggggg', 'dddddd']} />
          <Sprite x={23} y={8} pal={{ d: '#6b7385', l: '#9fd0ff' }} map={['d', 'l', 'l', 'l', 'd']} />
          <rect className="sp-spill" x={20} y={9} width={3} height={4} fill="#9fd0ff" />
        </g>
        <g className="sp-hands" fill="var(--sp-light)">
          <g className="sp-k1">
            <rect x={17} y={11} width={2} height={1} />
            <rect x={19} y={12} width={1} height={1} />
          </g>
          <g className="sp-k2">
            <rect x={17} y={12} width={2} height={1} />
            <rect x={20} y={12} width={1} height={1} />
          </g>
        </g>
      </g>
      <Sprite className="sp-z sp-z1" x={18} y={3} pal={{ z: '#ffffff' }} map={['zzz', '..z', '.z.', 'zzz']} />
      <Sprite className="sp-z sp-z2" x={20} y={0} pal={{ z: '#ffffff' }} map={['zz', '.z', 'zz']} />
      <Sprite className="sp-bang" x={18} y={1} pal={{ y: '#ffd23f' }} map={['y', 'y', 'y', '.', 'y']} />
      <Sprite className="sp-food" x={11} y={-5} pal={{ y: '#ffd23f', o: '#ff9a3c' }} map={['.y', 'yy', 'oy', 'o.']} />
      <Sprite className="sp-heart sp-heart-a" x={7} y={3} pal={{ h: '#ff4d6d' }} map={['h.h', 'hhh', '.h.']} />
      <Sprite className="sp-heart sp-heart-b" x={15} y={3} pal={{ h: '#ff4d6d' }} map={['h.h', 'hhh', '.h.']} />
      <g className="sp-confetti">
        {CONFETTI_AT.map(([x, y], i) => (
          <rect key={i} x={x} y={y} width={1} height={1} fill={CONFETTI[i % CONFETTI.length]} />
        ))}
      </g>
      <g className="sp-sparkles">
        {[[2, 3], [20, 2], [21, 9]].map(([x, y]) => (
          <Sprite key={`${x}-${y}`} x={x} y={y} pal={{ y: '#fff3a0' }} map={['.y.', 'yyy', '.y.']} />
        ))}
      </g>
    </svg>
  );
}
