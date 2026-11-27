import { CalendarPlus, Download, ExternalLink } from 'lucide-react';
import { buildIcs, eventTimes, googleCalendarUrl, isCalendarEligible } from '../../functions/shared/calendar.js';
import { fullDate } from '../lib/dates';
import type { Item } from '../db/types';
import { toast } from '../features/feedback';
import { isIOS } from '../features/notify';
import { Tile } from './components';
import { Sheet } from './Sheet';

const userTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

export const canAddToCalendar = (item: Item | null | undefined) => isCalendarEligible(item);

function downloadIcs(item: Item) {
  const ics = buildIcs([item], { tz: userTz(), name: item.name });
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${item.name.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'routy'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Opção 1 da integração: copia o item para uma agenda, uma vez (sem sincronizar depois). */
export function AddToCalendarSheet({ item, onClose }: { item: Item | null; onClose: () => void }) {
  return (
    <Sheet open={!!item} onClose={onClose} title="Adicionar à agenda">
      {item && (
        <div className="stack">
          <WhenPreview item={item} />
          <p className="small muted">
            Cria uma cópia de “{item.name}” na sua agenda{item.frequency.type !== 'once' ? ', já com as repetições' : ''}. Se você
            mudar o item no Routy depois, a cópia não muda. Para isso, use a conexão com o Google Agenda ou o link de
            assinatura, em Configurações → Agenda.
          </p>
          <button
            type="button"
            className="option-card"
            onClick={() => {
              window.open(googleCalendarUrl(item, { tz: userTz() }), '_blank', 'noopener');
              onClose();
            }}
          >
            <Tile icon={CalendarPlus} color="blue" />
            <span className="grow">
              <span className="t">Google Agenda</span>
              <br />
              <span className="d">Abre o Google Agenda com tudo preenchido; é só salvar.</span>
            </span>
            <ExternalLink size={18} className="muted" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="option-card"
            onClick={() => {
              downloadIcs(item);
              toast(isIOS() ? 'Abra o arquivo baixado e toque em “Adicionar”' : 'Arquivo .ics baixado: abra para adicionar');
              onClose();
            }}
          >
            <Tile icon={Download} color="teal" />
            <span className="grow">
              <span className="t">{isIOS() ? 'Agenda do iPhone' : 'Outlook, Apple ou outra agenda'}</span>
              <br />
              <span className="d">Baixa um arquivo .ics que qualquer agenda abre.</span>
            </span>
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** Mostra exatamente como o evento vai entrar na agenda. */
function WhenPreview({ item }: { item: Item }) {
  const t = eventTimes(item);
  return (
    <div className="notice small">
      <CalendarPlus size={18} aria-hidden="true" />
      <span>
        <b>{fullDate(t.startDate)}</b>
        {t.allDay ? (
          <>
            {' '}
            · dia inteiro
            <br />
            <span className="muted">Para entrar com hora, defina um horário ou um lembrete no item.</span>
          </>
        ) : (
          <>
            {' '}
            · {t.startTime} às {t.endTime}
            {!item.time && (
              <>
                <br />
                <span className="muted">Horário do lembrete, já que o item não tem horário próprio.</span>
              </>
            )}
          </>
        )}
      </span>
    </div>
  );
}
