import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { deleteTrip, listTrips, loadTrip, publishTrip, saveTrip, type TripRow } from '../lib/cloud';
import { getApp, useApp } from '../store';
import { locale, t, t as tr } from '../i18n';
import { copyText, siteUrl } from '../lib/platform';

/** Conta e viagens na nuvem (Supabase). Some quando a nuvem não está configurada. */
export function AccountPanel() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [working, setWorking] = useState(false);
  const cloudId = useApp((s) => s.cloudId);
  const busy = useApp((s) => !!s.busy);
  const { setStatus } = getApp();

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    try {
      setTrips(await listTrips());
    } catch (e) {
      setStatus(t('Nuvem: {msg}', { msg: (e as Error).message }));
    }
  }, [setStatus]);

  useEffect(() => {
    if (session) refresh();
  }, [session, refresh]);

  if (!supabase) {
    return (
      <details className="account">
        <summary>{t('Conta e nuvem')}</summary>
        <p className="muted">
          {t('Nuvem desativada. Para salvar viagens com fotos e compartilhar por link, configure o Supabase no arquivo')}
          <code> .env</code> {t('(veja o README).')}
        </p>
      </details>
    );
  }

  const run = async (fn: () => Promise<void>) => {
    setWorking(true);
    try {
      await fn();
    } catch (e) {
      setStatus(t('Nuvem: {msg}', { msg: (e as Error).message }));
    } finally {
      setWorking(false);
    }
  };

  const save = () =>
    run(async () => {
      const { trip, settings, cloudId, replaceTrip } = getApp();
      setStatus(t('Salvando na nuvem…'));
      const out = await saveTrip(trip, settings, cloudId);
      replaceTrip(out.trip, { cloudId: out.id });
      setStatus(t('Viagem salva na nuvem.'));
      await refresh();
    });

  const publish = () =>
    run(async () => {
      if (!getApp().cloudId) await save();
      const id = getApp().cloudId;
      if (!id) return;
      const url = await publishTrip(id);
      await copyText(url, t('Copie o link:'));
      setStatus(t('Link público copiado (inclui fotos).'));
      await refresh();
    });

  const open = (id: string) =>
    run(async () => {
      const { trip, settings, mine } = await loadTrip(id);
      getApp().replaceTrip(trip, { cloudId: mine ? id : null, settings });
      setStatus(t('Viagem “{title}” carregada.', { title: trip.title }));
    });

  const remove = (row: TripRow) =>
    run(async () => {
      if (!window.confirm(t('Apagar “{title}” da nuvem? Isso não pode ser desfeito.', { title: row.title }))) return;
      await deleteTrip(row.id);
      if (getApp().cloudId === row.id) getApp().setCloudId(null);
      await refresh();
    });

  return (
    <details className="account">
      <summary>{t('Conta e nuvem')} {session && <span className="muted">· {session.user.email}</span>}</summary>
      {!session && !sent ? (
        <form
          className="login"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              // o e-mail traz um link (site) e um código de 6 dígitos (funciona também no app)
              const { error } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: siteUrl() } });
              if (error) throw error;
              setSent(true);
              setStatus(t('Enviamos um link e um código de acesso para o seu e-mail.'));
            });
          }}
        >
          <input type="email" required maxLength={254} autoComplete="email" placeholder={t('seu@email.com')} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="ghost" disabled={working}>{t('Entrar')}</button>
        </form>
      ) : !session ? (
        <form
          className="login"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const { error } = await supabase!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
              if (error) throw error;
              setSent(false);
              setCode('');
            });
          }}
        >
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,10}"
            maxLength={10}
            required
            placeholder={t('Código do e-mail')}
            aria-label={t('Código do e-mail')}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          <button className="ghost" disabled={working}>{t('Confirmar')}</button>
          <button type="button" className="link" onClick={() => setSent(false)}>{t('Trocar e-mail')}</button>
        </form>
      ) : (
        <>
          <div className="row small">
            <button className="ghost" disabled={working || busy} onClick={save}>
              {cloudId ? t('Atualizar na nuvem') : t('Salvar na nuvem')}
            </button>
            <button className="ghost" disabled={working || busy} onClick={publish}>{t('Publicar link')}</button>
          </div>
          {trips.length > 0 && (
            <ul className="trips">
              {trips.map((t) => (
                <li key={t.id} className={t.id === cloudId ? 'current' : ''}>
                  <button className="link" disabled={working || busy} onClick={() => open(t.id)}>
                    {t.title}
                    <small>
                      {new Date(t.updated_at).toLocaleDateString(locale())}
                      {t.is_public ? ` · ${tr('pública')}` : ''}
                    </small>
                  </button>
                  <button className="icon-btn" title={tr('Apagar')} disabled={working || busy} onClick={() => remove(t)}>✕</button>
                </li>
              ))}
            </ul>
          )}
          <button className="link small-link" onClick={() => supabase!.auth.signOut()}>{t('Sair')}</button>
        </>
      )}
    </details>
  );
}
