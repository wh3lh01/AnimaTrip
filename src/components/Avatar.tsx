import type { Traveler } from '../types';

/** Balãozinho do avatar (o mesmo visual do vídeo). */
export function Avatar({ t, size = 30, dim = false }: { t: Traveler; size?: number; dim?: boolean }) {
  return (
    <span
      className={`avatar ${dim ? 'dim' : ''}`}
      style={{ '--avc': t.color, width: size, height: size, fontSize: size * 0.58 } as React.CSSProperties}
      title={t.name}
    >
      {t.photo ? <img src={t.photo} alt="" /> : t.emoji || t.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
