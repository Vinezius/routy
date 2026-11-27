import {
  Bell,
  CalendarDays,
  Check,
  Cloud,
  CloudUpload,
  Crown,
  Download,
  EyeOff,
  FileBraces,
  FileSpreadsheet,
  FingerprintPattern,
  HardDrive,
  Info,
  Lock,
  Menu,
  ShieldCheck,
  FileText,
  Code,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Send,
  Smartphone,
  Sun,
  Timer,
  Trash,
  Upload,
  Vibrate,
  Volume2,
} from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { requestPersistentStorage } from '../db/db';
import { wipeAllData } from '../db/repo';
import { exportCSV, exportJSON, importBackup } from '../features/backup';
import { toast } from '../features/feedback';
import {
  biometricAvailable,
  cryptoAvailable,
  disableLock,
  lockNow,
  registerBiometric,
  removeBiometric,
  setAutoLock,
  setPin,
  useLockConfig,
} from '../features/lock';
import { isIOS, isStandalone, notifySupport, requestNotifyPermission, type NotifySupport } from '../features/notify';
import { ACCENTS, type ThemeMode, updateSettings, useSettings } from '../lib/settings';
import {
  refreshPlan,
  enablePush,
  disablePush,
  sendTestPush,
  setAutoSync,
  signInWithGoogle,
  signOutCloud,
  syncNow,
  useCloud,
} from '../sync/cloud';
import { Header, IconButton, Segmented, SwitchRow, Tile } from '../ui/components';
import { Sheet } from '../ui/Sheet';
import { PinPad } from './Lock';
import { InstallGuide } from '../ui/Install';
import { TapButton } from '../ui/TapButton';
import { AgendaSettings } from '../ui/AgendaSettings';

const fmtDateTime = (ms: number) =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);

export function SettingsScreen({ section, openMenu }: { section?: string; openMenu: () => void }) {
  const s = useSettings();
  const lock = useLockConfig();
  const cloud = useCloud();
  const [notify, setNotify] = useState<NotifySupport>(notifySupport());
  const [pinSetup, setPinSetup] = useState(false);
  const [bioOk, setBioOk] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void biometricAvailable().then(setBioOk);
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  useEffect(() => {
    if (!section) return;
    // rola direto (sem animação, que pode ser interrompida) e confere de novo após o layout assentar
    const go = () => document.getElementById(`sec-${section}`)?.scrollIntoView({ block: 'start' });
    const t1 = setTimeout(go, 50);
    const t2 = setTimeout(go, 400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [section]);

  const backupAge = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / 86400000) : null;

  return (
    <>
      <Header title="Configurações" left={<IconButton icon={Menu} label="Abrir menu" onClick={openMenu} />} />

      {/* ------------------------- Aparência ------------------------- */}
      <section className="section" id="sec-appearance" aria-labelledby="h-appearance">
        <h2 className="section-title" id="h-appearance">
          Aparência
        </h2>
        <div className="form-card">
          <span className="label">
            <Palette size={16} aria-hidden="true" /> Tema
          </span>
          <Segmented<ThemeMode>
            label="Tema"
            value={s.theme}
            onChange={(theme) => updateSettings({ theme })}
            options={[
              { value: 'system', label: 'Sistema', icon: Monitor },
              { value: 'light', label: 'Claro', icon: Sun },
              { value: 'dark', label: 'Escuro', icon: Moon },
            ]}
          />
          <span className="label">Cor de destaque</span>
          <div className="color-grid" role="radiogroup" aria-label="Cor de destaque">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={s.accent === a.id}
                aria-pressed={s.accent === a.id}
                aria-label={a.label}
                title={a.label}
                style={{ '--c': a.color } as CSSProperties}
                onClick={() => updateSettings({ accent: a.id })}
              >
                {s.accent === a.id && <Check size={20} strokeWidth={3} aria-hidden="true" />}
              </button>
            ))}
          </div>
          <span className="label">
            <CalendarDays size={16} aria-hidden="true" /> A semana começa no
          </span>
          <Segmented<0 | 1>
            label="Primeiro dia da semana"
            value={s.firstDay}
            onChange={(firstDay) => updateSettings({ firstDay })}
            options={[
              { value: 0, label: 'Domingo' },
              { value: 1, label: 'Segunda' },
            ]}
          />
        </div>
        <div className="settings-group mt-8">
          <SwitchRow
            checked={s.showCompleted}
            onChange={(showCompleted) => updateSettings({ showCompleted })}
            label="Mostrar itens concluídos"
            description="Na tela Hoje, mantém os itens feitos no fim da lista"
            icon={EyeOff}
            color="slate"
          />
        </div>
      </section>

      {/* ------------------------ Lembretes ------------------------- */}
      <section className="section" id="sec-reminders" aria-labelledby="h-reminders">
        <h2 className="section-title" id="h-reminders">
          Lembretes e sons
        </h2>
        <div className="settings-group">
          <SwitchRow
            checked={s.remindersEnabled}
            onChange={(remindersEnabled) => updateSettings({ remindersEnabled })}
            label="Lembretes"
            description="Avisos nos horários definidos em cada item"
            icon={Bell}
            color="orange"
          />
          <div className="settings-row">
            <Tile icon={Smartphone} color="blue" size="sm" />
            <span className="grow">
              <span className="t">Notificações do sistema</span>
              <span className="d" style={{ display: 'block' }}>
                {notify === 'granted' && 'Permitidas neste aparelho.'}
                {notify === 'default' && 'Ainda não permitidas.'}
                {notify === 'denied' && 'Bloqueadas. Libere nas configurações do navegador.'}
                {notify === 'needs-install' && 'No iPhone/iPad, instale o Routy na tela inicial para receber notificações.'}
                {notify === 'unsupported' && 'Não suportadas neste navegador: os lembretes aparecem dentro do app.'}
              </span>
            </span>
            {notify === 'default' && (
              <button type="button" className="btn sm soft" onClick={async () => setNotify(await requestNotifyPermission())}>
                Permitir
              </button>
            )}
          </div>
          <SwitchRow checked={s.sound} onChange={(sound) => updateSettings({ sound })} label="Sons" icon={Volume2} color="purple" />
          <SwitchRow
            checked={s.vibration}
            onChange={(vibration) => updateSettings({ vibration })}
            label="Vibração"
            description={isIOS() ? 'O iPhone não permite vibração em apps da web' : undefined}
            icon={Vibrate}
            color="pink"
          />
          <SwitchRow
            checked={s.keepAwakeTimer}
            onChange={(keepAwakeTimer) => updateSettings({ keepAwakeTimer })}
            label="Manter a tela acesa no timer"
            icon={Timer}
            color="teal"
          />
        </div>
        <p className="tiny muted mt-8" style={{ padding: '0 4px' }}>
          Os lembretes funcionam com o Routy aberto ou em segundo plano recente. Com o app totalmente fechado, apenas o envio
          pela nuvem (Premium) consegue avisar você.
        </p>
      </section>

      {/* ------------------------ Privacidade ----------------------- */}
      <section className="section" id="sec-privacy" aria-labelledby="h-privacy">
        <h2 className="section-title" id="h-privacy">
          Privacidade
        </h2>
        <div className="settings-group">
          <SwitchRow
            checked={lock.enabled}
            disabled={!cryptoAvailable()}
            onChange={(on) => (on ? setPinSetup(true) : disableLock())}
            label="Bloqueio por PIN"
            description={cryptoAvailable() ? 'Pede um PIN de 4 dígitos ao abrir o Routy' : 'Disponível apenas em conexão segura (HTTPS)'}
            icon={Lock}
            color="indigo"
          />
          {lock.enabled && bioOk && (
            <SwitchRow
              checked={!!lock.biometricId}
              onChange={async (on) => {
                if (!on) return removeBiometric();
                toast((await registerBiometric()) ? 'Biometria ativada' : 'Não foi possível ativar a biometria');
              }}
              label="Desbloquear com biometria"
              description="Digital ou rosto, conforme o aparelho"
              icon={FingerprintPattern}
              color="teal"
            />
          )}
          {lock.enabled && (
            <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <span className="t">Bloquear depois de sair do app</span>
              <Segmented<number>
                label="Tempo para bloquear"
                value={lock.autoLockSec}
                onChange={setAutoLock}
                options={[
                  { value: 0, label: 'Na hora' },
                  { value: 60, label: '1 min' },
                  { value: 300, label: '5 min' },
                ]}
              />
              <button type="button" className="btn soft mt-8" onClick={lockNow}>
                <Lock size={18} aria-hidden="true" /> Bloquear agora
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ------------------------- Backup --------------------------- */}
      <section className="section" id="sec-backup" aria-labelledby="h-backup">
        <h2 className="section-title" id="h-backup">
          Backup e dados
        </h2>
        <div className="notice">
          <HardDrive size={20} aria-hidden="true" />
          <div className="small">
            Seus dados ficam <b>somente neste aparelho</b>, no navegador.{' '}
            {backupAge === null
              ? 'Você ainda não fez nenhum backup.'
              : `Último backup: ${backupAge === 0 ? 'hoje' : `há ${backupAge} ${backupAge === 1 ? 'dia' : 'dias'}`}.`}
            {persisted === false && (
              <>
                {' '}
                <button
                  type="button"
                  className="btn sm ghost"
                  style={{ padding: 0, minHeight: 0 }}
                  onClick={async () => {
                    const ok = await requestPersistentStorage();
                    setPersisted(ok);
                    toast(ok ? 'Armazenamento protegido' : 'O navegador não liberou: instale o app para proteger os dados');
                  }}
                >
                  Proteger contra limpeza automática
                </button>
              </>
            )}
          </div>
        </div>
        <div className="settings-group mt-8">
          <button type="button" className="settings-row" onClick={() => void exportJSON().then(() => toast('Backup salvo'))}>
            <Tile icon={FileBraces} color="teal" size="sm" />
            <span className="grow">
              <span className="t">Exportar backup</span>
              <span className="d" style={{ display: 'block' }}>
                Arquivo .json com tudo, para guardar ou levar a outro aparelho
              </span>
            </span>
            <Download size={20} className="muted" aria-hidden="true" />
          </button>
          <button type="button" className="settings-row" onClick={() => void exportCSV()}>
            <Tile icon={FileSpreadsheet} color="green" size="sm" />
            <span className="grow">
              <span className="t">Exportar planilha</span>
              <span className="d" style={{ display: 'block' }}>
                Arquivo .csv com todos os registros (Excel, Planilhas)
              </span>
            </span>
            <Download size={20} className="muted" aria-hidden="true" />
          </button>
          <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <div className="row-flex">
              <Tile icon={Upload} color="blue" size="sm" />
              <span className="grow">
                <span className="t">Restaurar backup</span>
                <span className="d" style={{ display: 'block' }}>
                  Importa um arquivo exportado pelo Routy
                </span>
              </span>
            </div>
            <Segmented<'merge' | 'replace'>
              label="Modo de importação"
              value={importMode}
              onChange={setImportMode}
              options={[
                { value: 'merge', label: 'Juntar' },
                { value: 'replace', label: 'Substituir tudo' },
              ]}
            />
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Arquivo de backup"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const n = await importBackup(file, importMode);
                  toast(`Backup restaurado (${n} registros)`);
                } catch (err) {
                  toast((err as Error).message);
                }
              }}
            />
            <button type="button" className="btn soft" onClick={() => fileRef.current?.click()}>
              <Upload size={18} aria-hidden="true" /> Escolher arquivo
            </button>
          </div>
        </div>
      </section>

      {/* -------------------------- Nuvem --------------------------- */}
      <section className="section" id="sec-cloud" aria-labelledby="h-cloud">
        <h2 className="section-title" id="h-cloud">
          <span>Backup na nuvem</span>
          <span className="badge gold">
            <Crown size={13} aria-hidden="true" /> Premium
          </span>
        </h2>
        <div className="settings-group">
          {cloud.status === 'off' && (
            <div className="settings-row">
              <Tile icon={Cloud} color="slate" size="sm" />
              <span className="grow">
                <span className="t">Nuvem indisponível nesta versão</span>
                <span className="d" style={{ display: 'block' }}>
                  O Routy funciona 100% offline. A sincronização será liberada em breve.
                </span>
              </span>
            </div>
          )}
          {(cloud.status === 'signedOut' || cloud.status === 'loading') && (
            <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div className="row-flex">
                <Tile icon={Cloud} color="blue" size="sm" />
                <span className="grow">
                  <span className="t">Guarde tudo com segurança na nuvem</span>
                  <span className="d" style={{ display: 'block' }}>
                    Sincronize entre aparelhos e nunca perca seu histórico.
                  </span>
                </span>
              </div>
              <button type="button" className="btn primary" disabled={cloud.status === 'loading'} onClick={() => void signInWithGoogle()}>
                <LogIn size={18} aria-hidden="true" /> Entrar com Google
              </button>
            </div>
          )}
          {cloud.status === 'signedIn' && cloud.user && (
            <>
              <div className="settings-row">
                {cloud.user.photo ? (
                  <img src={cloud.user.photo} alt="" width={38} height={38} style={{ borderRadius: 13 }} referrerPolicy="no-referrer" />
                ) : (
                  <Tile icon={Cloud} color="blue" size="sm" />
                )}
                <span className="grow">
                  <span className="t">{cloud.user.name ?? 'Conta Google'}</span>
                  <span className="d" style={{ display: 'block' }}>
                    {cloud.user.email}
                  </span>
                </span>
                <span className={`badge ${cloud.plan === 'premium' ? 'gold' : ''}`}>{cloud.plan === 'premium' ? 'Premium' : 'Grátis'}</span>
              </div>
              {cloud.plan !== 'premium' ? (
                <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <p className="small">
                    O <b>Routy Premium</b> inclui backup na nuvem e lembretes com o app fechado. No plano grátis seus dados continuam salvos neste aparelho.
                  </p>
                  <button type="button" className="btn soft" onClick={() => void refreshPlan()}>
                    <RefreshCw size={18} aria-hidden="true" /> Verificar meu plano
                  </button>
                </div>
              ) : (
                <>
                  <SwitchRow
                    checked={cloud.autoSync}
                    onChange={setAutoSync}
                    label="Sincronização automática"
                    description={cloud.lastSyncAt ? `Última: ${fmtDateTime(cloud.lastSyncAt)}` : 'Ainda não sincronizado'}
                    icon={CloudUpload}
                    color="teal"
                  />
                  <button type="button" className="settings-row" disabled={cloud.syncing} onClick={() => void syncNow().then(() => toast('Sincronizado'))}>
                    <Tile icon={RefreshCw} color="blue" size="sm" />
                    <span className="t grow">{cloud.syncing ? 'Sincronizando…' : 'Sincronizar agora'}</span>
                  </button>
                  <SwitchRow
                    checked={cloud.pushEnabled}
                    disabled={pushBusy}
                    onChange={async (on) => {
                      setPushBusy(true);
                      try {
                        if (on) {
                          await enablePush();
                          toast('Prontinho! Vou te lembrar mesmo com o app fechado 🔔');
                        } else {
                          await disablePush();
                          toast('Lembretes com o app fechado desativados neste aparelho');
                        }
                      } catch (e) {
                        toast((e as Error).message);
                      } finally {
                        setPushBusy(false);
                      }
                    }}
                    label="Lembretes com o app fechado"
                    description={
                      isIOS() && !isStandalone()
                        ? 'No iPhone, instale o Routy na Tela de Início e ative por lá'
                        : 'Avisos no horário certo, mesmo sem o Routy aberto (neste aparelho)'
                    }
                    icon={Bell}
                    color="orange"
                  />
                  {cloud.pushError && (
                    <div className="settings-row" role="alert">
                      <span className="small" style={{ color: 'var(--danger)' }}>
                        {cloud.pushError}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    className="settings-row"
                    disabled={testing}
                    onClick={async () => {
                      setTesting(true);
                      try {
                        const r = await sendTestPush();
                        toast(
                          r.devices === 0
                            ? 'Nenhum aparelho com lembretes ativos. Ligue a opção acima primeiro.'
                            : r.sent > 0
                              ? 'Notificação de teste enviada! Deve chegar em alguns segundos 📬'
                              : 'Não consegui entregar. Desligue e ligue a opção acima de novo.',
                        );
                      } catch (e) {
                        toast((e as Error).message || 'Não foi possível enviar o teste agora.');
                      } finally {
                        setTesting(false);
                      }
                    }}
                  >
                    <Tile icon={Send} color="blue" size="sm" />
                    <span className="grow">
                      <span className="t">{testing ? 'Enviando…' : 'Enviar notificação de teste'}</span>
                      <span className="d" style={{ display: 'block' }}>
                        Chega em segundos. Dica: saia do app logo depois de tocar.
                      </span>
                    </span>
                  </button>
                </>
              )}
              <button type="button" className="settings-row" onClick={() => void signOutCloud()}>
                <Tile icon={LogOut} color="slate" size="sm" />
                <span className="t grow">Sair da conta</span>
              </button>
            </>
          )}
        </div>
        {cloud.error && (
          <p className="small mt-8" role="alert" style={{ color: 'var(--danger)', padding: '0 4px' }}>
            {cloud.error}
          </p>
        )}
      </section>

      {/* --------------------------- Agenda --------------------------- */}
      <section className="section" id="sec-calendar" aria-labelledby="h-calendar">
        <h2 className="section-title" id="h-calendar">
          <span>Agenda</span>
          <span className="badge gold">
            <Crown size={13} aria-hidden="true" /> Premium
          </span>
        </h2>
        <AgendaSettings />
      </section>

      {/* -------------------------- Instalar ------------------------- */}
      {!isStandalone() && (
        <section className="section" id="sec-install" aria-labelledby="h-install">
          <h2 className="section-title" id="h-install">
            Instalar o app
          </h2>
          <div className="form-card">
            <InstallGuide />
          </div>
        </section>
      )}

      {/* --------------------------- Zona perigosa ------------------- */}
      <section className="section" aria-labelledby="h-danger">
        <h2 className="section-title" id="h-danger">
          Dados deste aparelho
        </h2>
        <div className="settings-group">
          {confirmWipe ? (
            <div className="settings-row" role="alert" style={{ alignItems: 'flex-start' }}>
              <Tile icon={Trash} color="red" size="sm" />
              <span className="grow">
                <span className="t">Apagar tudo deste aparelho?</span>
                <span className="d" style={{ display: 'block' }}>
                  Hábitos, tarefas, registros e notas serão apagados e isso não pode ser desfeito. Exporte um backup antes.
                </span>
                <span className="row-flex mt-8">
                  <TapButton className="btn sm" onTap={() => setConfirmWipe(false)}>
                    Cancelar
                  </TapButton>
                  <TapButton
                    className="btn sm danger"
                    onTap={async () => {
                      await wipeAllData();
                      setConfirmWipe(false);
                      toast('Dados apagados');
                    }}
                  >
                    Apagar tudo
                  </TapButton>
                </span>
              </span>
            </div>
          ) : (
            <TapButton className="settings-row" onTap={() => setConfirmWipe(true)}>
              <Tile icon={Trash} color="red" size="sm" />
              <span className="t grow" style={{ color: 'var(--danger)' }}>
                Apagar todos os dados
              </span>
            </TapButton>
          )}
        </div>
      </section>

      <section className="section" id="sec-about" aria-labelledby="h-about">
        <h2 className="section-title" id="h-about">
          Sobre
        </h2>
        <div className="settings-group">
          <div className="settings-row" style={{ alignItems: 'flex-start' }}>
            <Tile icon={Info} color="slate" size="sm" />
            <span className="grow">
              <span className="t">Routy {__APP_VERSION__}</span>
              <span className="d" style={{ display: 'block' }}>
                Vindo do HabitNow? A navegação é a mesma: Hoje, Hábitos, Tarefas, Categorias e Timer. Toque no círculo para
                concluir e no nome para mais opções (pular dia, nota, detalhes).
              </span>
            </span>
          </div>
          <a className="settings-row" href="/privacidade">
            <Tile icon={ShieldCheck} color="teal" size="sm" />
            <span className="t grow">Política de Privacidade</span>
          </a>
          <a className="settings-row" href="/termos">
            <Tile icon={FileText} color="slate" size="sm" />
            <span className="t grow">Termos de Uso</span>
          </a>
          <a className="settings-row" href="https://github.com/Vinezius/routy" target="_blank" rel="noopener">
            <Tile icon={Code} color="indigo" size="sm" />
            <span className="grow">
              <span className="t">Código aberto no GitHub</span>
              <span className="d" style={{ display: 'block' }}>
                Projeto de estudo das capacidades do Claude, para uso pessoal e de amigos
              </span>
            </span>
          </a>
        </div>
      </section>

      <PinSetupSheet open={pinSetup} onClose={() => setPinSetup(false)} />
    </>
  );
}

function PinSetupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Criar PIN">
      <PinSetup onDone={onClose} />
    </Sheet>
  );
}

function PinSetup({ onDone }: { onDone: () => void }) {
  const [first, setFirst] = useState<string | null>(null);
  const [err, setErr] = useState(0);
  return (
    <div className="stack" style={{ alignItems: 'center', gap: 18, paddingBottom: 8 }}>
      <PinPad
        key={first ? 'confirm' : 'new'}
        title={first ? 'Confirme o PIN' : 'Escolha um PIN'}
        subtitle={first ? 'Digite de novo para confirmar' : '4 dígitos que só você sabe'}
        errorKey={err}
        onComplete={async (pin) => {
          if (!first) return setFirst(pin);
          if (pin !== first) {
            setErr((n) => n + 1);
            setFirst(null);
            toast('Os PINs não conferem. Tente de novo.');
            return;
          }
          await setPin(pin);
          toast('Bloqueio ativado');
          onDone();
        }}
      />
    </div>
  );
}
