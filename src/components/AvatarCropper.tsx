import { useEffect, useRef, useState } from 'react';
import { clampView, drawCrop, initialView, MAX_ZOOM, MIN_ZOOM, zoomAt, type CropView } from '../lib/crop';
import { loadOriented } from '../lib/photos';
import { t } from '../i18n';

const V = 280; // lado do quadro de recorte (px CSS)
const OUT = 256; // lado da imagem final do avatar

/**
 * Janela para escolher o rosto na foto: arrastar, zoom (roda, pinça ou controle) e girar.
 * Devolve um JPEG quadrado de 256 px; o avatar é o círculo inscrito nele.
 */
export function AvatarCropper({ file, color, onDone, onCancel }: { file: Blob; color: string; onDone: (dataUrl: string) => void; onCancel: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLCanvasElement | null>(null);
  const [view, setView] = useState<CropView>({ x: 0, y: 0, zoom: 1, rot: 0 });
  const [error, setError] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number }[]>([]);
  const pinch = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    loadOriented(file)
      .then((c) => {
        if (!alive) return;
        setImg(c);
        setView(initialView(c.width, c.height, V));
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [file]);

  const update = (fn: (v: CropView) => CropView) => img && setView((v) => clampView(fn(v), img.width, img.height, V));

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !img) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = c.height = Math.round(V * dpr);
    drawCrop(c.getContext('2d')!, img, img.width, img.height, view, V, c.width);
  }, [img, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const rel = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [e.clientX - r.left - V / 2, e.clientY - r.top - V / 2] as const;
  };

  const finish = () => {
    if (!img) return;
    const out = document.createElement('canvas');
    out.width = out.height = OUT;
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, OUT, OUT);
    drawCrop(ctx, img, img.width, img.height, view, V, OUT);
    onDone(out.toDataURL('image/jpeg', 0.88));
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal cropper" role="dialog" aria-modal="true" aria-label={t('Ajustar foto do avatar')}>
        <h2>{t('Enquadre o rosto')}</h2>
        <p className="muted">{t('Arraste a foto e use o zoom até o rosto ficar dentro do círculo.')}</p>
        <div className="crop-stage" style={{ width: V, height: V, '--avc': color } as React.CSSProperties}>
          {error ? (
            <p className="muted">{t('Não consegui abrir essa imagem.')}</p>
          ) : (
            <canvas
              ref={canvasRef}
              style={{ width: V, height: V }}
              aria-label={t('Foto: arraste para mover')}
              tabIndex={0}
              onKeyDown={(e) => {
                const d = e.shiftKey ? 20 : 6;
                const mv: Record<string, [number, number]> = { ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
                if (mv[e.key]) {
                  e.preventDefault();
                  update((v) => ({ ...v, x: v.x + mv[e.key][0], y: v.y + mv[e.key][1] }));
                } else if (e.key === '+' || e.key === '=') update((v) => ({ ...v, zoom: v.zoom * 1.1 }));
                else if (e.key === '-') update((v) => ({ ...v, zoom: v.zoom / 1.1 }));
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current.push({ id: e.pointerId, x: e.clientX, y: e.clientY });
                pinch.current = null;
              }}
              onPointerMove={(e) => {
                const pts = drag.current;
                const p = pts.find((q) => q.id === e.pointerId);
                if (!p) return;
                if (pts.length === 2) {
                  // pinça: zoom pela variação da distância entre os dedos
                  p.x = e.clientX;
                  p.y = e.clientY;
                  const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
                  if (pinch.current) {
                    const k = dist / pinch.current;
                    const [cx, cy] = rel({ clientX: (pts[0].x + pts[1].x) / 2, clientY: (pts[0].y + pts[1].y) / 2 });
                    update((v) => zoomAt(v, Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * k)), cx, cy));
                  }
                  pinch.current = dist;
                  return;
                }
                const dx = e.clientX - p.x;
                const dy = e.clientY - p.y;
                p.x = e.clientX;
                p.y = e.clientY;
                update((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
              }}
              onPointerUp={(e) => {
                drag.current = drag.current.filter((q) => q.id !== e.pointerId);
                pinch.current = null;
              }}
              onPointerCancel={(e) => {
                drag.current = drag.current.filter((q) => q.id !== e.pointerId);
                pinch.current = null;
              }}
              onWheel={(e) => {
                const [px, py] = rel(e);
                update((v) => zoomAt(v, Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * Math.exp(-e.deltaY * 0.0015))), px, py));
              }}
            />
          )}
          <div className="crop-mask" aria-hidden />
        </div>
        <div className="crop-tools">
          <span aria-hidden>−</span>
          <input
            type="range"
            aria-label="Zoom"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            disabled={!img}
            onChange={(e) => update((v) => zoomAt(v, +e.target.value, 0, 0))}
          />
          <span aria-hidden>+</span>
          <button
            className="ghost"
            disabled={!img}
            title={t('Girar 90°')}
            onClick={() => img && setView((v) => initialView(img.width, img.height, V, (v.rot + 90) % 360))}
          >
            ↻ {t('Girar')}
          </button>
        </div>
        <div className="modal-actions">
          <button className="ghost" onClick={onCancel}>{t('Cancelar')}</button>
          <button className="primary" disabled={!img} onClick={finish}>{t('Usar foto')}</button>
        </div>
      </div>
    </div>
  );
}
