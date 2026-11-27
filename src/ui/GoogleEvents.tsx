import { CalendarDays, ExternalLink, MapPin, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { type DateKey, addDays, fromKey } from '../lib/dates';
import { useSettings } from '../lib/settings';
import { fetchGoogleEvents, type GoogleEvent, syncNow, useCloud } from '../sync/cloud';

const hm = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function overlapsDay(e: GoogleEvent, day: DateKey) {
  if (e.allDay) return e.start <= day && day < e.end;
  const start = fromKey(day).getTime();
  const end = fromKey(addDays(day, 1)).getTime();
  return new Date(e.start).getTime() < end && new Date(e.end).getTime() > start;
}

/**
 * Compromissos da agenda principal do Google no dia (somente leitura).
 * Atualiza sozinho a cada minuto com o app aberto, ao voltar para o app e pelo botão de atualizar.
 */
export function GoogleEventsCard({ date, weekStart }: { date: DateKey; weekStart: DateKey }) {
  const cloud = useCloud();
  const { showGoogleEvents } = useSettings();
  const enabled =
    cloud.status === 'signedIn' && cloud.plan === 'premium' && !!cloud.googleCalendar?.connected && showGoogleEvents;
  const [events, setEvents] = useState<GoogleEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const weekEnd = addDays(weekStart, 6);

  const load = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        setEvents(await fetchGoogleEvents(weekStart, weekEnd, force));
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [weekStart, weekEnd],
  );

  useEffect(() => {
    if (!enabled) return;
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load(true);
    };
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible') void load(true);
    }, 60_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, load]);

  if (!enabled) return null;
  const dayEvents = (events ?? []).filter((e) => overlapsDay(e, date));

  return (
    <section className="section" aria-label="Agenda do Google">
      <h2 className="section-title">
        <span className="row-flex" style={{ gap: 6 }}>
          <CalendarDays size={16} aria-hidden="true" /> Agenda do Google
        </span>
        <button
          type="button"
          className="icon-btn sm"
          aria-label="Atualizar compromissos do Google"
          title="Atualizar"
          disabled={loading}
          onClick={() => {
            void syncNow();
            void load(true);
          }}
        >
          <RefreshCw size={17} className={loading ? 'spin' : undefined} aria-hidden="true" />
        </button>
      </h2>
      {error ? (
        <p className="small muted card">{error}</p>
      ) : !events ? (
        <p className="small muted card">Carregando seus compromissos…</p>
      ) : !dayEvents.length ? (
        <p className="small muted card">Nada na sua agenda do Google neste dia.</p>
      ) : (
        <ul className="list">
          {dayEvents.map((e) => (
            <li key={e.id}>
              <a
                className="gevent"
                href={e.link ?? undefined}
                target="_blank"
                rel="noopener"
                style={e.color ? { borderLeftColor: e.color } : undefined}
              >
                <span className="gevent-time">{e.allDay ? 'Dia inteiro' : `${hm(e.start)}–${hm(e.end)}`}</span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="item-name" style={{ display: 'block' }}>
                    {e.title}
                  </span>
                  {(e.location || e.calendar) && (
                    <span className="item-meta">
                      {e.calendar && <span>{e.calendar}</span>}
                      {e.location && (
                        <span className="meta">
                          <MapPin size={13} aria-hidden="true" /> {e.location}
                        </span>
                      )}
                    </span>
                  )}
                </span>
                <ExternalLink size={16} className="muted" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
