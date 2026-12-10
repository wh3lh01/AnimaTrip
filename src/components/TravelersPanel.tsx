import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { AVATAR_COLORS, AVATAR_EMOJIS, MAX_TRAVELERS } from '../lib/config';
import { Avatar } from './Avatar';
import { AvatarCropper } from './AvatarCropper';
import type { Traveler } from '../types';
import { t as tr } from '../i18n';

const NO_TRAVELERS: Traveler[] = [];
/** foto original de cada avatar nesta sessão, para reajustar o enquadramento */
const originals = new Map<string, Blob>();

/** Quem viaja: avatares (emoji pronto ou foto) que descem dos veículos a cada parada. */
export function TravelersPanel() {
  const travelers = useApp((s) => s.trip.travelers) ?? NO_TRAVELERS;
  const disabled = useApp((s) => !!s.busy);
  const { addTraveler, updateTraveler, removeTraveler } = useApp.getState();
  const editing = useApp((s) => s.editTravelerId);
  const setEditing = useApp((s) => s.editTraveler);
  const panelRef = useRef<HTMLDetailsElement>(null);
  // aberto de fora (clique num avatar do roteiro): abre o painel e rola até ele
  useEffect(() => {
    if (!editing || !panelRef.current) return;
    panelRef.current.open = true;
    panelRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [editing]);
  const [cropping, setCropping] = useState<{ id: string; file: Blob; color: string } | null>(null);

  return (
    <details className="travelers" open ref={panelRef}>
      <summary>{tr('Viajantes')} {travelers.length > 0 && <span className="count">{travelers.length}</span>}</summary>
      <fieldset disabled={disabled}>
        <div className="crew-row">
          {travelers.map((t) => (
            <button
              key={t.id}
              className={`crew-btn ${editing === t.id ? 'on' : ''}`}
              onClick={() => setEditing(editing === t.id ? null : t.id)}
              title={tr('Editar {name}', { name: t.name })}
            >
              <Avatar t={t} size={38} />
              <small>{t.name}</small>
            </button>
          ))}
          {travelers.length < MAX_TRAVELERS && (
            <button className="crew-btn add" onClick={addTraveler} title={tr('Adicionar viajante')}>
              <span className="avatar ghost">＋</span>
              <small>{tr('Adicionar')}</small>
            </button>
          )}
        </div>
        {!travelers.length && <p className="hint">{tr('Adicione avatares: eles descem do carro ou da moto em cada parada.')}</p>}
        {travelers
          .filter((t) => t.id === editing)
          .map((t) => (
            <div className="crew-edit" key={t.id}>
              <div className="row">
                <input aria-label={tr('Nome')} value={t.name} maxLength={24} onChange={(e) => updateTraveler(t.id, { name: e.target.value })} />
                <button className="icon-btn" title={tr('Remover viajante')} onClick={() => (removeTraveler(t.id), setEditing(null))}>
                  🗑
                </button>
              </div>
              <div className="emoji-grid" role="radiogroup" aria-label="Avatar">
                {AVATAR_EMOJIS.map((e) => (
                  <button
                    key={e}
                    role="radio"
                    aria-checked={!t.photo && t.emoji === e}
                    className={!t.photo && t.emoji === e ? 'on' : ''}
                    onClick={() => updateTraveler(t.id, { emoji: e, photo: undefined })}
                  >
                    {e}
                  </button>
                ))}
                <label className="file-btn" title={tr('Usar uma foto (você escolhe o rosto em seguida)')}>
                  📷
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = ''; // permite escolher a mesma foto de novo
                      if (f) setCropping({ id: t.id, file: f, color: t.color });
                    }}
                  />
                </label>
              </div>
              {t.photo && originals.has(t.id) && (
                <button className="link-btn" onClick={() => setCropping({ id: t.id, file: originals.get(t.id)!, color: t.color })}>
                  ✂️ {tr('Ajustar enquadramento do rosto')}
                </button>
              )}
              <div className="swatches" role="radiogroup" aria-label={tr('Cor')}>
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    role="radio"
                    aria-checked={t.color === c}
                    aria-label={c}
                    className={t.color === c ? 'on' : ''}
                    style={{ background: c }}
                    onClick={() => updateTraveler(t.id, { color: c })}
                  />
                ))}
              </div>
            </div>
          ))}
      </fieldset>
      {cropping && (
        <AvatarCropper
          file={cropping.file}
          color={cropping.color}
          onCancel={() => setCropping(null)}
          onDone={(photo) => {
            originals.set(cropping.id, cropping.file);
            updateTraveler(cropping.id, { photo });
            setCropping(null);
          }}
        />
      )}
    </details>
  );
}
