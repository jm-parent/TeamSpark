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
};

const GLASSES_MAPS: Record<string, { y: number; maps: string[][]; xs: number[]; pal: Pal }> = {
  round: { y: 8, xs: [8, 12], maps: [['ffff', 'f..f', 'f..f', 'ffff'], ['ffff', 'f..f', 'f..f', 'ffff']], pal: { f: '#ffffff' } },
  sun: { y: 9, xs: [9], maps: [['dddddd', 'dd..dd']], pal: { d: INK } },
};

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
        <Sprite className="sp-ant sp-ant-l" x={8} y={4} pal={BODY} map={['l.', '.l']} />
        <Sprite className="sp-ant sp-ant-r" x={14} y={4} pal={BODY} map={['.l', 'l.']} />
        <Sprite x={6} y={6} pal={BODY} map={BODY_MAP} />
        <g className="sp-face">
          {glasses && glasses.xs.map((x, i) => <Sprite key={x} x={x} y={glasses.y} pal={glasses.pal} map={glasses.maps[i]} />)}
          <g className="sp-eyes">
            <rect x={10} y={9} width={1} height={2} fill={INK} />
            <rect x={13} y={9} width={1} height={2} fill={INK} />
          </g>
          <g className="sp-closed" fill={INK}>
            <rect x={9} y={10} width={2} height={1} />
            <rect x={13} y={10} width={2} height={1} />
          </g>
          <rect className="sp-mouth" x={11} y={12} width={2} height={1} fill={INK} />
        </g>
        <rect className="sp-seam" x={11} y={8} width={2} height={5} fill={INK} />
        {hat && <Sprite x={hat.x} y={hat.y} pal={hat.pal} map={hat.map} />}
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
        <g className="sp-backhands" fill="var(--sp-light)">
          <g className="sp-k1">
            <rect x={5} y={12} width={1} height={1} />
            <rect x={18} y={13} width={1} height={1} />
          </g>
          <g className="sp-k2">
            <rect x={5} y={13} width={1} height={1} />
            <rect x={18} y={12} width={1} height={1} />
          </g>
        </g>
      </g>
      <Sprite className="sp-z sp-z1" x={18} y={3} pal={{ z: '#ffffff' }} map={['zzz', '..z', '.z.', 'zzz']} />
      <Sprite className="sp-z sp-z2" x={20} y={0} pal={{ z: '#ffffff' }} map={['zz', '.z', 'zz']} />
      <Sprite className="sp-bang" x={18} y={1} pal={{ y: '#ffd23f' }} map={['y', 'y', 'y', '.', 'y']} />
      <Sprite className="sp-food" x={11} y={-5} pal={{ y: '#ffd23f', o: '#ff9a3c' }} map={['.y', 'yy', 'oy', 'o.']} />
      <Sprite className="sp-heart sp-heart-a" x={7} y={3} pal={{ h: '#ff4d6d' }} map={['h.h', 'hhh', '.h.']} />
      <Sprite className="sp-heart sp-heart-b" x={15} y={3} pal={{ h: '#ff4d6d' }} map={['h.h', 'hhh', '.h.']} />
    </svg>
  );
}
