import { lazy, Suspense } from 'react';
import Noise from './bits/Noise';

const LightRays = lazy(() => import('./bits/LightRays'));

export type Ambiance = 'idle' | 'running' | 'done' | 'quiet';

// Le faisceau du projecteur s'intensifie pendant la génération et s'ouvre en grand au résultat.
const RAYS: Record<Ambiance, { intensity: number; spread: number; length: number; opacity: number; pulsating: boolean }> = {
  idle: { intensity: 0.7, spread: 0.55, length: 1.6, opacity: 0.55, pulsating: false },
  running: { intensity: 1.1, spread: 0.4, length: 2.4, opacity: 0.85, pulsating: true },
  done: { intensity: 1.2, spread: 0.9, length: 2.2, opacity: 0.8, pulsating: false },
  quiet: { intensity: 0.5, spread: 0.7, length: 1.2, opacity: 0.35, pulsating: false },
};

export function Backdrop({ ambiance }: { ambiance: Ambiance }) {
  const r = RAYS[ambiance];
  return (
    <div className="backdrop" aria-hidden="true">
      <Suspense fallback={null}>
        <div className="backdrop-rays" style={{ opacity: r.opacity }}>
          <LightRays
            raysOrigin="top-center"
            raysColor="#ffb547"
            raysSpeed={ambiance === 'running' ? 1.4 : 0.7}
            lightSpread={r.spread}
            rayLength={r.length}
            intensity={r.intensity}
            pulsating={r.pulsating}
            followMouse
            mouseInfluence={0.06}
            noiseAmount={0.08}
            distortion={0.04}
            maxDevicePixelRatio={1.5}
          />
        </div>
      </Suspense>
      <Noise opacity={0.07} fps={18} dust={0.25} scratches={0.15} flicker={0.04} fixed zIndex={0} />
    </div>
  );
}
