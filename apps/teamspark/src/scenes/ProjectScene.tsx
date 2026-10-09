import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import QRCode from 'qrcode';
import type { Project } from '../types';
import { useScene, Wipes } from './scene';

const titleSize = (t: string) => (t.length > 40 ? 56 : t.length > 24 ? 68 : 84);

const youtubeSrc = (id: string) =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&controls=0&loop=1&playlist=${id}&modestbranding=1&rel=0&playsinline=1&disablekb=1&fs=0&iv_load_policy=3`;

// Vidéo dessinée sur un canvas depuis un <video> hors DOM : les navigateurs TV (TCL…) ne détectent plus de balise <video> à proposer en popup.
function CanvasVideo({ src }: { src: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.src = src;
    v.play().catch(() => {});
    let raf = 0;
    const draw = () => {
      if (v.readyState >= 2 && v.videoWidth) {
        if (canvas.width !== v.videoWidth) {
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
        }
        ctx.drawImage(v, 0, 0);
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, [src]);
  return <canvas className="vid" ref={ref} />;
}

const isHiring = (p: Project) => p.status?.trim().toLowerCase() === 'recherche de dev';

export default function ProjectScene({ project: p }: { project: Project }) {
  const [qr, setQr] = useState<string>();
  const msg = `RECHERCHE DE DÉVELOPPEUR(S) : ${p.title} renforce son équipe technique`;

  useEffect(() => {
    if (!p.link) return;
    QRCode.toDataURL(p.link, { margin: 1, width: 300 }).then(setQr, () => {});
  }, [p.link]);

  const root = useScene(p.duration, (tl) => {
    tl.from('.word', { yPercent: 115, duration: 0.9, stagger: 0.08, ease: 'power4.out' }, 0.6)
      .from('.frame, .frame-ring', { x: 140, opacity: 0, duration: 1, ease: 'power3.out' }, 0.5);
    if (p.logo) tl.from('.logo', { scale: 0.6, opacity: 0, duration: 0.7, ease: 'back.out(1.7)' }, 0.5);
    if (p.status && !isHiring(p)) tl.from('.status', { x: -80, opacity: 0, duration: 0.7, ease: 'power3.out' }, 0.3);
    if (p.description) tl.from('.desc', { y: 30, opacity: 0, duration: 0.8, ease: 'power2.out' }, 1.1);
    if (p.team.length) tl.from('.pill', { y: 20, opacity: 0, duration: 0.5, stagger: 0.1, ease: 'power2.out' }, 1.4);
    if (p.link) tl.from('.qr', { scale: 0.8, opacity: 0, duration: 0.6, ease: 'back.out(1.7)' }, 1.8);
    if (p.youtube) tl.fromTo('.yt', { opacity: 0 }, { opacity: 1, duration: 0.8 }, 2);
    if (p.video) tl.fromTo('.vid', { opacity: 0 }, { opacity: 1, duration: 0.8 }, 1);

    // Diaporama Ken Burns : chaque image recouvre la précédente.
    const shots = gsap.utils.toArray<HTMLElement>('.shot');
    const seg = (p.duration - 2) / Math.max(shots.length, 1);
    shots.forEach((el, k) => {
      const at = 0.8 + k * seg;
      tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.8, ease: 'power1.inOut' }, at)
        .fromTo(el, { scale: 1.04 }, { scale: 1.16, duration: seg + 1, ease: 'none' }, at);
    });
  });

  return (
    <div className="scene project" ref={root}>
      {isHiring(p) && (
        <div className="ticker">
          <div className="ticker-flash">
            <i /> Flash recrutement
          </div>
          <div className="ticker-view">
            <div className="ticker-track">
              {[0, 1].map((k) => (
                <span className="ticker-seq" key={k} aria-hidden={k ? true : undefined}>
                  {[0, 1].map((j) => (
                    <span key={j}>
                      <b>⚡ {msg}</b>
                      <em>•</em>
                      <b>Scannez le QR Code en bas de page pour postuler !</b>
                      <em>•</em>
                    </span>
                  ))}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      {p.status && !isHiring(p) && <div className="status">{p.status}</div>}
      <div className="text">
        {p.logo && <img className="logo" src={p.logo} alt="" />}
        <h2 className="title" style={{ fontSize: titleSize(p.title) }}>
          {p.title.split(' ').map((w, i) => (
            <span className="mask" key={i}>
              <span className="word">{w}</span>
            </span>
          ))}
        </h2>
        {p.description && <p className="desc">{p.description}</p>}
        <div className="team">
          {p.team.map((n) => (
            <span className="pill" key={n}>
              {n}
            </span>
          ))}
        </div>
      </div>

      <div className="frame-ring" />
      <div className="frame">
        {p.images.length === 0 && !p.youtube && !p.video && <div className="frame-fallback">{p.title.charAt(0)}</div>}
        {p.images.map((src) => (
          <img className="shot" src={src} alt="" key={src} />
        ))}
        {p.video && <CanvasVideo src={p.video} />}
        {p.youtube && <iframe className="yt" src={youtubeSrc(p.youtube)} allow="autoplay; encrypted-media" tabIndex={-1} title={p.title} />}
      </div>

      {p.link && (
        <div className="qr">
          <div className="qr-box">{qr && <img src={qr} alt="" />}</div>
          <div className="qr-text">
            <strong>Scanner pour en savoir plus</strong>
            <span>Découvrir la solution &amp; nous contacter</span>
            <code>{p.title.toLowerCase().replace(/\s+/g, '-')}</code>
          </div>
        </div>
      )}
      <div className="timer" style={{ animationDuration: `${p.duration}s` }} />
      <Wipes />
    </div>
  );
}
