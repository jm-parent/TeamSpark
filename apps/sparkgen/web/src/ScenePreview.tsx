import { useEffect, useRef, useState } from 'react';

// Les maquettes sont conçues sur un cadre de 1280×720 px, réduit à la largeur de la carte.
const FRAME_WIDTH = 1280;
const FRAME_HEIGHT = 720;

// Le HTML vient de l'IA : iframe sans script ni accès à la page (sandbox sans jeton), et CSP qui interdit tout réseau.
const HEAD =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">` +
  '<style>html,body{margin:0;overflow:hidden;background:#000}</style>';

export function ScenePreview({ html, title }: { html: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / FRAME_WIDTH);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} className="preview-frame">
      <iframe
        title={`Maquette : ${title}`}
        sandbox=""
        srcDoc={HEAD + html}
        tabIndex={-1}
        style={{ width: FRAME_WIDTH, height: FRAME_HEIGHT, transform: `scale(${scale})` }}
      />
    </div>
  );
}
