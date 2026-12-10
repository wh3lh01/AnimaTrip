import type { Attraction, Leg, ModeId, StopCard, Traveler, Trip, VideoSettings } from '../types';
import { MODES, STYLES } from '../lib/config';
import { modesUsed } from '../lib/crew';
import { fmtDate, tripSubtitle } from '../lib/format';
import { t } from '../i18n';

const FONT = '"Inter", system-ui, "Segoe UI", sans-serif';

export interface OverlayInput {
  trip: Trip;
  legs: Leg[];
  settings: VideoSettings;
  card: StopCard | null;
  /** passeios da parada do cartão atual */
  suggestions: Attraction[];
  /** true = passeios escolhidos pelo usuário (lista maior, título "PASSEIOS") */
  suggestionsPicked?: boolean;
  avatars: AvatarSprite[];
  vehicles: VehicleSprite[];
  /** rotas vinculadas: título, dia atual e legenda das rotas (substitui o quadro da viagem) */
  banner?: Banner | null;
}

export interface Banner {
  title: string;
  sub: string;
  legend: { label: string; color: string }[];
}

/** Veículo em pixels do canvas (centro do ícone); scale = pixel ratio. */
export interface VehicleSprite {
  mode: ModeId;
  x: number;
  y: number;
  scale: number;
}

/** Avatar já em pixels do canvas. (x, y) = ponta do balão; scale inclui o pixel ratio. */
export interface AvatarSprite {
  traveler: Traveler;
  x: number;
  y: number;
  scale: number;
  label: boolean;
  /** 0 a 1 — some ao entrar no veículo */
  alpha: number;
}

const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

/**
 * Desenha título, legenda, cartão da parada e atribuição num canvas 2D
 * do mesmo tamanho do canvas do mapa — é isso que entra no vídeo.
 */
export class OverlayRenderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private photos = new Map<string, HTMLImageElement>();
  private onAsset: () => void;

  constructor(canvas: HTMLCanvasElement, onAsset: () => void) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.onAsset = onAsset;
  }

  /** Começa a baixar a imagem antes de ela aparecer (evita quadros sem foto no vídeo). */
  preload(src?: string) {
    this.photo(src);
  }

  private photo(src?: string): HTMLImageElement | null {
    if (!src) return null;
    let im = this.photos.get(src);
    if (!im) {
      im = new Image();
      im.crossOrigin = 'anonymous'; // fotos do Supabase não podem "sujar" o canvas
      im.onload = () => this.onAsset();
      im.src = src;
      this.photos.set(src, im);
    }
    return im.complete && im.naturalWidth ? im : null;
  }

  draw(width: number, height: number, { trip, legs, settings, card, suggestions, suggestionsPicked, avatars, vehicles, banner }: OverlayInput) {
    const { canvas, ctx } = this;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const W = width;
    const H = height;
    ctx.clearRect(0, 0, W, H);
    const s = Math.min(W, H) / 720;
    const pad = 22 * s;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    // veículos e avatares por baixo dos painéis
    for (const v of vehicles) this.vehicle(v);
    for (const a of [...avatars].sort((p, q) => p.y - q.y)) this.avatar(a);
    if (settings.overlays && banner) this.bannerCard(banner, s, pad, W);
    else if (settings.overlays && trip.stops.length) this.titleCard(trip, legs, s, pad, W);
    if (card && card.alpha > 0.01 && suggestions.length && trip.stops[card.idx]) {
      this.suggestionsPanel(trip.stops[card.idx].name, suggestions, card.alpha, s, pad, W, H, !!suggestionsPicked);
    }
    if (settings.overlays && card && card.alpha > 0.01 && trip.stops[card.idx]) this.stopCard(trip, card, s, pad, W, H);

    // Atribuição sempre visível: exigência das licenças de dados/mapas.
    const attr = STYLES[settings.style].attribution;
    ctx.font = `500 ${Math.max(10, 11 * s)}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3 * s;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeText(attr, W - 10 * s, H - 9 * s);
    ctx.fillStyle = '#333';
    ctx.fillText(attr, W - 10 * s, H - 9 * s);
    ctx.textAlign = 'left';
  }

  private panel(x: number, y: number, w: number, h: number, s: number) {
    const { ctx } = this;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.22)';
    ctx.shadowBlur = 20 * s;
    ctx.shadowOffsetY = 5 * s;
    ctx.fillStyle = 'rgba(255,253,249,0.95)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14 * s);
    ctx.fill();
    ctx.restore();
  }

  private bannerCard(b: Banner, s: number, pad: number, W: number) {
    const { ctx } = this;
    ctx.font = `700 ${26 * s}px ${FONT}`;
    const tw = ctx.measureText(b.title).width;
    ctx.font = `600 ${16 * s}px ${FONT}`;
    const sw = ctx.measureText(b.sub).width;
    ctx.font = `600 ${13 * s}px ${FONT}`;
    const items = b.legend.map((it) => ({ ...it, w: ctx.measureText(it.label).width + 34 * s }));
    const lw = items.reduce((a, x) => a + x.w, 0);
    const w = Math.min(W - 2 * pad, Math.max(tw, sw, lw) + 34 * s);
    const h = (items.length ? 102 : 78) * s;
    this.panel(pad, pad, w, h, s);
    ctx.fillStyle = '#1f1d1a';
    ctx.font = `700 ${26 * s}px ${FONT}`;
    ctx.fillText(b.title, pad + 17 * s, pad + 38 * s, w - 34 * s);
    ctx.fillStyle = '#1f5eff';
    ctx.font = `600 ${16 * s}px ${FONT}`;
    ctx.fillText(b.sub, pad + 17 * s, pad + 62 * s, w - 34 * s);
    let x = pad + 17 * s;
    const y = pad + 87 * s;
    ctx.font = `600 ${13 * s}px ${FONT}`;
    for (const it of items) {
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.arc(x + 6 * s, y - 4.5 * s, 5.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f1d1a';
      ctx.fillText(it.label, x + 17 * s, y, it.w - 20 * s);
      x += it.w;
    }
  }

  private titleCard(trip: Trip, legs: Leg[], s: number, pad: number, W: number) {
    const { ctx } = this;
    const title = trip.title || t('Minha viagem');
    const sub = tripSubtitle(trip, legs);
    const used = modesUsed(trip);
    ctx.font = `700 ${26 * s}px ${FONT}`;
    const tw = ctx.measureText(title).width;
    ctx.font = `500 ${14 * s}px ${FONT}`;
    const sw = ctx.measureText(sub).width;
    ctx.font = `500 ${13 * s}px ${FONT}`;
    const items = used.map((m) => ({ m, w: ctx.measureText(t(MODES[m].label)).width + 38 * s }));
    const lw = items.reduce((a, b) => a + b.w, 0);
    const w = Math.min(W - 2 * pad, Math.max(tw, sw, lw) + 34 * s);
    const h = (used.length ? 100 : 76) * s;
    this.panel(pad, pad, w, h, s);
    ctx.fillStyle = '#1f1d1a';
    ctx.font = `700 ${26 * s}px ${FONT}`;
    ctx.fillText(title, pad + 17 * s, pad + 38 * s, w - 34 * s);
    ctx.fillStyle = '#6f6a62';
    ctx.font = `500 ${14 * s}px ${FONT}`;
    ctx.fillText(sub, pad + 17 * s, pad + 61 * s, w - 34 * s);
    let x = pad + 17 * s;
    const y = pad + 85 * s;
    ctx.font = `500 ${13 * s}px ${FONT}`;
    for (const it of items) {
      ctx.fillStyle = MODES[it.m].color;
      ctx.beginPath();
      ctx.roundRect(x, y - 6 * s, 20 * s, 5 * s, 2.5 * s);
      ctx.fill();
      ctx.fillStyle = '#1f1d1a';
      ctx.fillText(t(MODES[it.m].label), x + 27 * s, y);
      x += it.w;
    }
  }

  private wrap(text: string, maxW: number, maxLines: number): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    let used = 0;
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (this.ctx.measureText(t).width > maxW && line) {
        lines.push(line);
        line = w;
        if (lines.length === maxLines) break;
      } else line = t;
      used++;
    }
    if (line && lines.length < maxLines) lines.push(line);
    if (used < words.length && lines.length) lines[lines.length - 1] += '…';
    return lines;
  }

  private stopCard(trip: Trip, card: StopCard, s: number, pad: number, W: number, H: number) {
    const { ctx } = this;
    const st = trip.stops[card.idx];
    const img = this.photo(st.photo);
    const cw = Math.min(W - 2 * pad, (img ? 470 : 360) * s);
    const imgW = img ? 150 * s : 0;
    const tx0 = img ? imgW + 26 * s : 18 * s;
    ctx.font = `400 ${14 * s}px ${FONT}`;
    const lines = st.note ? this.wrap(st.note, cw - tx0 - 16 * s, 3) : [];
    const ch = Math.max(img ? 116 * s : 0, (66 + lines.length * 20) * s);
    const x = pad;
    const y = H - pad - ch - 18 * s + 10 * s * (1 - card.alpha);
    ctx.save();
    ctx.globalAlpha = card.alpha;
    this.panel(x, y, cw, ch, s);
    if (img) {
      const bx = x + 10 * s;
      const by = y + 10 * s;
      const bw = imgW;
      const bh = ch - 20 * s;
      const r = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
      const sw = bw / r;
      const sh = bh / r;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 10 * s);
      ctx.clip();
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, bx, by, bw, bh);
      ctx.restore();
    }
    const tx = x + tx0;
    const maxW = cw - tx0 - 14 * s;
    ctx.fillStyle = '#1f1d1a';
    ctx.font = `700 ${19 * s}px ${FONT}`;
    ctx.fillText(`${card.idx + 1}. ${st.name}`, tx, y + 32 * s, maxW);
    ctx.fillStyle = '#6f6a62';
    ctx.font = `500 ${13 * s}px ${FONT}`;
    ctx.fillText([st.date ? fmtDate(st.date) : '', st.sub].filter(Boolean).join(' · '), tx, y + 52 * s, maxW);
    ctx.fillStyle = '#2b2925';
    ctx.font = `400 ${14 * s}px ${FONT}`;
    lines.forEach((l, k) => ctx.fillText(l, tx, y + (76 + k * 20) * s));
    ctx.restore();
  }

  private icons = new Map<ModeId, HTMLCanvasElement>();

  /** Ícone redondo do veículo (emoji com borda na cor do modo), 48 px CSS. */
  private vehicle({ mode, x, y, scale }: VehicleSprite) {
    let icon = this.icons.get(mode);
    if (!icon) {
      const s = 96;
      icon = document.createElement('canvas');
      icon.width = icon.height = s;
      const c = icon.getContext('2d')!;
      c.shadowColor = 'rgba(0,0,0,0.3)';
      c.shadowBlur = 8;
      c.shadowOffsetY = 3;
      c.beginPath();
      c.arc(s / 2, s / 2, s / 2 - 10, 0, Math.PI * 2);
      c.fillStyle = '#fff';
      c.fill();
      c.shadowColor = 'transparent';
      c.lineWidth = 6;
      c.strokeStyle = MODES[mode].color;
      c.stroke();
      c.font = `${Math.round(s * 0.42)}px ${EMOJI_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(MODES[mode].emoji, s / 2, s / 2 + 3);
      this.icons.set(mode, icon);
    }
    const size = 48 * scale;
    this.ctx.drawImage(icon, x - size / 2, y - size / 2, size, size);
  }

  /** Balão do avatar: círculo com foto/emoji e um biquinho apontando para baixo. */
  private avatar({ traveler: t, x, y, scale, label, alpha }: AvatarSprite) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    const r = 17 * scale;
    const tail = 7 * scale;
    const cy = y - tail - r;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 6 * scale;
    ctx.shadowOffsetY = 2 * scale;
    ctx.fillStyle = t.color;
    ctx.beginPath();
    ctx.arc(x, cy, r + 3 * scale, 0, Math.PI * 2);
    ctx.moveTo(x - 6 * scale, cy + r);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 6 * scale, cy + r);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.clip();
    const img = this.photo(t.photo);
    if (img) {
      const k = Math.max((2 * r) / img.naturalWidth, (2 * r) / img.naturalHeight);
      ctx.drawImage(img, x - (img.naturalWidth * k) / 2, cy - (img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    } else {
      ctx.font = `${r * 1.25}px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.emoji || t.name.slice(0, 1).toUpperCase() || '🙂', x, cy + r * 0.08);
    }
    ctx.restore();
    if (label && t.name) {
      ctx.save();
      ctx.font = `700 ${11 * scale}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3 * scale;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.strokeText(t.name, x, y + 12 * scale);
      ctx.fillStyle = '#1f1d1a';
      ctx.fillText(t.name, x, y + 12 * scale);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Painel à direita com os passeios mais famosos da região da parada. */
  private suggestionsPanel(place: string, items: Attraction[], alpha: number, s: number, pad: number, W: number, H: number, picked = false) {
    const { ctx } = this;
    const pw = Math.min(300 * s, W * 0.46);
    const head = 50 * s;
    // escolhidos: cabem até 6 (linhas menores se forem muitos); automáticos: 4 (3 em retrato)
    const room = W < H ? H * 0.42 : H - 2 * pad - 70 * s;
    let rowH = 62 * s;
    let cap = W < H ? 3 : 4;
    if (picked) {
      cap = Math.min(6, items.length);
      rowH = Math.max(46 * s, Math.min(62 * s, (room - head) / Math.max(1, cap)));
      cap = Math.max(1, Math.min(cap, Math.floor((room - head) / rowH)));
    }
    const more = items.length - cap;
    const list = items.slice(0, cap);
    const ph = head + list.length * rowH + (more > 0 ? 22 * s : 6 * s);
    const x = W - pad - pw + 14 * s * (1 - alpha);
    // retrato: abaixo do título; paisagem: centralizado na vertical
    const y = W < H ? pad + 118 * s : Math.max(pad + 52 * s, (H - ph) / 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    this.panel(x, y, pw, ph, s);
    ctx.fillStyle = '#9a6b00';
    ctx.font = `700 ${11 * s}px ${FONT}`;
    ctx.fillText(picked ? t('PASSEIOS') : t('PASSEIOS FAMOSOS'), x + 16 * s, y + 22 * s);
    ctx.fillStyle = '#1f1d1a';
    ctx.font = `700 ${15 * s}px ${FONT}`;
    ctx.fillText(t('em {place}', { place }), x + 16 * s, y + 40 * s, pw - 32 * s);
    list.forEach((a, k) => {
      const ry = y + head + k * rowH;
      const img = this.photo(a.img);
      const sz = Math.min(48 * s, rowH - 12 * s);
      const ix = x + 14 * s;
      const iy = ry + (rowH - sz) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(ix, iy, sz, sz, 9 * s);
      ctx.fillStyle = '#ece6da';
      ctx.fill();
      if (!img) {
        ctx.font = `${sz * 0.45}px ${EMOJI_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('📍', ix + sz / 2, iy + sz / 2 + 1 * s);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
      if (img) {
        ctx.clip();
        const r = Math.max(sz / img.naturalWidth, sz / img.naturalHeight);
        ctx.drawImage(img, ix + (sz - img.naturalWidth * r) / 2, iy + (sz - img.naturalHeight * r) / 2, img.naturalWidth * r, img.naturalHeight * r);
      }
      ctx.restore();
      const tx = ix + sz + 12 * s;
      const tw = x + pw - 14 * s - tx;
      ctx.fillStyle = '#1f1d1a';
      ctx.font = `700 ${14 * s}px ${FONT}`;
      ctx.fillText(this.fit(a.name, tw), tx, ry + rowH / 2 - 2 * s);
      if (a.desc) {
        ctx.fillStyle = '#6f6a62';
        ctx.font = `400 ${12 * s}px ${FONT}`;
        ctx.fillText(this.fit(a.desc, tw), tx, ry + rowH / 2 + 15 * s);
      }
    });
    if (more > 0) {
      ctx.fillStyle = '#6f6a62';
      ctx.font = `600 ${12 * s}px ${FONT}`;
      ctx.fillText(t('+ {n} passeios', { n: more }), x + 16 * s, y + head + list.length * rowH + 14 * s);
    }
    ctx.restore();
  }

  /** Corta o texto com reticências para caber na largura. */
  private fit(text: string, maxW: number): string {
    const { ctx } = this;
    if (ctx.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  }
}
