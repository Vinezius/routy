import { Compass, Download, EllipsisVertical, ExternalLink, MonitorDown, Share, Smartphone, SquarePlus, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { toast } from '../features/feedback';
import { promptInstall, useInstallPrompt } from '../features/install';
import { isIOS, isStandalone } from '../features/notify';
import { safeStorage } from '../lib/store';
import { Tile } from './components';
import { Sheet } from './Sheet';

/** Guia de instalação do PWA, com passos diferentes para iPhone, Android e computador. */

type Platform = 'ios-safari' | 'ios-other' | 'android' | 'desktop';

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (isIOS()) return /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) ? 'ios-other' : 'ios-safari';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/** Abriu dentro do WhatsApp/Instagram/Facebook? Lá não dá para instalar. */
const isInAppBrowser = () => /FBAN|FBAV|Instagram|Line\/|WhatsApp|; wv\)/i.test(navigator.userAgent);

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="install-step">
      <span className="install-n" aria-hidden="true">
        {n}
      </span>
      <span>{children}</span>
    </li>
  );
}

function Key({ icon: Icon, label }: { icon: typeof Share; label: string }) {
  return (
    <span className="install-key">
      <Icon size={16} aria-hidden="true" />
      {label}
    </span>
  );
}

export function InstallGuide({ onDone }: { onDone?: () => void }) {
  const evt = useInstallPrompt();
  const platform = detectPlatform();
  const inApp = isInAppBrowser();

  if (isStandalone()) return <p className="muted">O Routy já está instalado neste aparelho. 🎉</p>;

  return (
    <div className="stack">
      {inApp && (
        <div className="notice warn small">
          <ExternalLink size={18} aria-hidden="true" />
          <span>
            Você abriu o link dentro de outro app (WhatsApp, Instagram…). Toque no menu <b>⋯</b> e escolha{' '}
            <b>{platform.startsWith('ios') ? 'Abrir no Safari' : 'Abrir no navegador'}</b> para poder instalar.
          </span>
        </div>
      )}

      {evt && (
        <button
          type="button"
          className="btn primary lg block"
          onClick={async () => {
            const ok = await promptInstall();
            toast(ok ? 'Routy instalado! Procure o ícone na tela inicial.' : 'Instalação cancelada');
            if (ok) onDone?.();
          }}
        >
          <Download size={20} aria-hidden="true" /> Instalar o Routy
        </button>
      )}

      {platform === 'ios-safari' && (
        <ol className="install-steps">
          <Step n={1}>
            Toque no botão <Key icon={Share} label="Compartilhar" /> na barra do Safari (embaixo ou em cima, ao lado do
            endereço).
          </Step>
          <Step n={2}>
            Role a lista e toque em <Key icon={SquarePlus} label="Adicionar à Tela de Início" />.
          </Step>
          <Step n={3}>
            Toque em <b>Adicionar</b>. O ícone do Routy aparece na tela inicial: abra sempre por ele.
          </Step>
        </ol>
      )}

      {platform === 'ios-other' && (
        <ol className="install-steps">
          <Step n={1}>
            Toque no botão <Key icon={Share} label="Compartilhar" /> ao lado da barra de endereço.
          </Step>
          <Step n={2}>
            Escolha <Key icon={SquarePlus} label="Adicionar à Tela de Início" />. Se não aparecer, abra o link no{' '}
            <Key icon={Compass} label="Safari" />.
          </Step>
        </ol>
      )}

      {platform === 'android' && !evt && (
        <ol className="install-steps">
          <Step n={1}>
            Toque no menu <Key icon={EllipsisVertical} label="Menu" /> do navegador (canto superior direito).
          </Step>
          <Step n={2}>
            Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.
          </Step>
        </ol>
      )}

      {platform === 'desktop' && !evt && (
        <ol className="install-steps">
          <Step n={1}>
            No Chrome ou Edge, clique no ícone <Key icon={MonitorDown} label="Instalar" /> na barra de endereço.
          </Step>
          <Step n={2}>Ou use o menu do navegador → “Instalar Routy”.</Step>
        </ol>
      )}

      {platform.startsWith('ios') && (
        <p className="small muted">
          No iPhone, o app instalado guarda dados separados do Safari. Instale <b>antes</b> de começar a usar. Só
          instalado o Routy pode mostrar notificações.
        </p>
      )}
      {!platform.startsWith('ios') && (
        <p className="small muted">Instalado, o Routy abre em tela cheia, funciona offline e protege seus dados.</p>
      )}
    </div>
  );
}

export function InstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Instalar o Routy">
      <InstallGuide onDone={onClose} />
    </Sheet>
  );
}

const DISMISS_KEY = 'routy.installCard';

/** Cartão discreto na tela Hoje; some ao instalar ou se a pessoa dispensar (volta depois de 14 dias). */
export function InstallCard() {
  const [hidden, setHidden] = useState(() => {
    const until = Number(safeStorage.getRaw(DISMISS_KEY) ?? 0);
    return isStandalone() || Date.now() < until;
  });
  const [open, setOpen] = useState(false);
  if (hidden) return null;
  return (
    <div className="card install-card">
      <Tile icon={Smartphone} color="var(--accent)" />
      <button type="button" className="grow install-card-main" onClick={() => setOpen(true)}>
        <span className="bold">Instale o Routy no celular</span>
        <span className="small muted">Abre em tela cheia, funciona offline e avisa nos horários.</span>
      </button>
      <button
        type="button"
        className="icon-btn sm"
        aria-label="Dispensar aviso de instalação"
        onClick={() => {
          safeStorage.set(DISMISS_KEY, String(Date.now() + 14 * 86400000));
          setHidden(true);
        }}
      >
        <X size={18} aria-hidden="true" />
      </button>
      <InstallSheet open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
