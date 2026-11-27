import { CalendarPlus, CalendarSync, Copy, ExternalLink, Link2, RefreshCw, Rss, Smartphone, Unlink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from '../features/feedback';
import { isIOS } from '../features/notify';
import { navigate } from '../lib/router';
import { updateSettings, useSettings } from '../lib/settings';
import {
  calendarFeedUrl,
  connectGoogleCalendar,
  createCalendarFeed,
  disconnectGoogleCalendar,
  refreshPlan,
  revokeCalendarFeed,
  useCloud,
} from '../sync/cloud';
import { SwitchRow, Tile } from './components';

/**
 * Configurações → Agenda (Premium).
 * Opção 3: conexão com o Google Agenda. Opção 2: link de assinatura (ICS).
 * (A opção 1, "Adicionar à agenda", fica em cada item e vale para todos.)
 */
export function AgendaSettings() {
  const cloud = useCloud();
  const settings = useSettings();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'disconnect' | 'renew' | null>(null);

  // Volta do consentimento do Google: #/settings/calendar?google=ok|erro|cancelado
  useEffect(() => {
    const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
    const g = q.get('google');
    if (!g) return;
    if (g === 'ok') {
      toast('Google Agenda conectado! 🎉 Seus itens já estão na agenda “Routy”.');
      void refreshPlan();
    } else if (g === 'cancelado') toast('Conexão cancelada.');
    else toast(`Não deu certo: ${q.get('motivo') ?? 'tente de novo'}.`);
    navigate('/settings/calendar', { replace: true });
  }, []);

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try {
      await fn();
      if (ok) toast(ok);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  if (cloud.status !== 'signedIn' || cloud.plan !== 'premium') {
    return (
      <div className="settings-group">
        <div className="settings-row" style={{ alignItems: 'flex-start' }}>
          <Tile icon={CalendarSync} color="blue" size="sm" />
          <span className="grow">
            <span className="t">Agenda sincronizada</span>
            <span className="d" style={{ display: 'block' }}>
              Conectar o Google Agenda e assinar a agenda do Routy fazem parte do Premium. Para copiar um item avulso, use
              “Adicionar à agenda” nas opções do item: isso vale para todo mundo.
            </span>
          </span>
        </div>
      </div>
    );
  }

  const g = cloud.googleCalendar;
  const feed = cloud.calendarFeedToken ? calendarFeedUrl(cloud.calendarFeedToken) : null;
  const webcal = feed?.replace(/^https:/, 'webcal:');

  return (
    <div className="stack">
      {/* ------------------------- Google Agenda ------------------------- */}
      <div className="settings-group">
        {g?.connected ? (
          <>
            <div className="settings-row">
              <Tile icon={CalendarSync} color="blue" size="sm" />
              <span className="grow">
                <span className="t">Google Agenda conectado</span>
                <span className="d" style={{ display: 'block' }}>
                  {g.email ? `${g.email} · ` : ''}seus itens vão para a agenda “Routy”
                </span>
              </span>
            </div>
            {!g.allCalendars && (
              <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <span className="small">
                  Hoje o Routy lê só a sua <b>agenda principal</b>. Reconecte para ver também as outras agendas visíveis
                  (trabalho, família, feriados…).
                </span>
                <button type="button" className="btn soft sm" disabled={busy === 'connect'} onClick={() => run('connect', connectGoogleCalendar)}>
                  <CalendarSync size={16} aria-hidden="true" /> {busy === 'connect' ? 'Abrindo o Google…' : 'Reconectar'}
                </button>
              </div>
            )}
            <SwitchRow
              checked={settings.showGoogleEvents}
              onChange={(showGoogleEvents) => updateSettings({ showGoogleEvents })}
              label="Mostrar meus compromissos no Hoje"
              description="Os eventos da sua agenda principal aparecem no dia, só para leitura"
              icon={CalendarPlus}
              color="teal"
            />
            {confirm === 'disconnect' ? (
              <div className="settings-row" role="alert" style={{ alignItems: 'flex-start' }}>
                <Tile icon={Unlink} color="red" size="sm" />
                <span className="grow">
                  <span className="t">Desconectar o Google Agenda?</span>
                  <span className="d" style={{ display: 'block' }}>
                    A agenda “Routy” será apagada da sua conta Google. Sua agenda principal não é alterada.
                  </span>
                  <span className="row-flex mt-8">
                    <button type="button" className="btn sm" onClick={() => setConfirm(null)}>
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="btn sm danger"
                      disabled={busy === 'disconnect'}
                      onClick={() => run('disconnect', () => disconnectGoogleCalendar(true), 'Google Agenda desconectado')}
                    >
                      {busy === 'disconnect' ? 'Desconectando…' : 'Desconectar'}
                    </button>
                  </span>
                </span>
              </div>
            ) : (
              <button type="button" className="settings-row" onClick={() => setConfirm('disconnect')}>
                <Tile icon={Unlink} color="slate" size="sm" />
                <span className="t grow">Desconectar</span>
              </button>
            )}
          </>
        ) : (
          <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <div className="row-flex" style={{ alignItems: 'flex-start' }}>
              <Tile icon={CalendarSync} color="blue" size="sm" />
              <span className="grow">
                <span className="t">Conectar o Google Agenda</span>
                <span className="d" style={{ display: 'block' }}>
                  {g?.error === 'revogado'
                    ? 'O acesso expirou ou foi removido na sua conta Google. Conecte de novo.'
                    : 'Veja seus compromissos no Hoje e mande tarefas, eventos e hábitos com horário para uma agenda “Routy” no Google, atualizada na hora.'}
                </span>
              </span>
            </div>
            <button
              type="button"
              className="btn primary"
              disabled={busy === 'connect'}
              onClick={() => run('connect', connectGoogleCalendar)}
            >
              <CalendarSync size={18} aria-hidden="true" /> {busy === 'connect' ? 'Abrindo o Google…' : 'Conectar'}
            </button>
            <p className="tiny muted">
              Como o Routy é um projeto pessoal, o Google mostra “O Google não verificou este app”. Toque em{' '}
              <b>Avançado → Acessar routy-habitos (não seguro)</b> e marque as duas permissões da agenda. O Routy só cria e
              mexe na agenda “Routy” e apenas <b>lê</b> as outras. Detalhes na <a href="/privacidade">Política de Privacidade</a>.
            </p>
          </div>
        )}
      </div>

      {/* ----------------------- Link de assinatura ---------------------- */}
      <div className="settings-group">
        {!feed ? (
          <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <div className="row-flex" style={{ alignItems: 'flex-start' }}>
              <Tile icon={Rss} color="orange" size="sm" />
              <span className="grow">
                <span className="t">Assinar a agenda do Routy</span>
                <span className="d" style={{ display: 'block' }}>
                  Um link secreto que a Agenda do iPhone, o Outlook ou outros apps assinam e mantêm atualizado.
                </span>
              </span>
            </div>
            <button type="button" className="btn soft" disabled={busy === 'feed'} onClick={() => run('feed', createCalendarFeed)}>
              <Link2 size={18} aria-hidden="true" /> {busy === 'feed' ? 'Gerando…' : 'Gerar link da agenda'}
            </button>
          </div>
        ) : (
          <>
            <div className="settings-row" style={{ alignItems: 'flex-start' }}>
              <Tile icon={Rss} color="orange" size="sm" />
              <span className="grow" style={{ minWidth: 0 }}>
                <span className="t">Link da sua agenda</span>
                <span className="d feed-url" style={{ display: 'block' }}>
                  {feed}
                </span>
              </span>
            </div>
            {isIOS() && webcal && (
              <a className="settings-row" href={webcal}>
                <Tile icon={Smartphone} color="teal" size="sm" />
                <span className="grow">
                  <span className="t">Assinar na Agenda do iPhone</span>
                  <span className="d" style={{ display: 'block' }}>
                    Abre a Agenda e pede para confirmar a assinatura
                  </span>
                </span>
              </a>
            )}
            {!g?.connected && webcal && (
              <a
                className="settings-row"
                href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`}
                target="_blank"
                rel="noopener"
              >
                <Tile icon={ExternalLink} color="blue" size="sm" />
                <span className="grow">
                  <span className="t">Assinar no Google Agenda</span>
                  <span className="d" style={{ display: 'block' }}>
                    O Google atualiza assinaturas devagar (algumas horas). Conectar acima é instantâneo.
                  </span>
                </span>
              </a>
            )}
            <button
              type="button"
              className="settings-row"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(feed);
                  toast('Link copiado! Cole na sua agenda em “Assinar por URL”.');
                } catch {
                  toast('Não consegui copiar. Segure o link acima para copiar.');
                }
              }}
            >
              <Tile icon={Copy} color="slate" size="sm" />
              <span className="t grow">Copiar link (Outlook e outros)</span>
            </button>
            {confirm === 'renew' ? (
              <div className="settings-row" role="alert" style={{ alignItems: 'flex-start' }}>
                <Tile icon={RefreshCw} color="red" size="sm" />
                <span className="grow">
                  <span className="t">Desativar o link atual?</span>
                  <span className="d" style={{ display: 'block' }}>
                    Quem assinou o link atual deixa de receber atualizações. Use isso se o link vazou.
                  </span>
                  <span className="row-flex mt-8" style={{ flexWrap: 'wrap' }}>
                    <button type="button" className="btn sm" onClick={() => setConfirm(null)}>
                      Cancelar
                    </button>
                    <button type="button" className="btn sm danger" onClick={() => run('feed', revokeCalendarFeed, 'Link desativado')}>
                      Só desativar
                    </button>
                    <button type="button" className="btn sm soft" onClick={() => run('feed', createCalendarFeed, 'Novo link gerado')}>
                      Gerar um novo
                    </button>
                  </span>
                </span>
              </div>
            ) : (
              <button type="button" className="settings-row" onClick={() => setConfirm('renew')}>
                <Tile icon={RefreshCw} color="slate" size="sm" />
                <span className="t grow">Desativar ou trocar o link</span>
              </button>
            )}
          </>
        )}
      </div>
      <p className="tiny muted" style={{ padding: '0 4px' }}>
        Entram na agenda: tarefas e eventos (sem horário, ficam como dia inteiro) e hábitos com horário. Os lembretes continuam
        vindo do Routy, para não chegar aviso duplicado.
      </p>
    </div>
  );
}
