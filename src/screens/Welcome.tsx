import { ArrowRight, Bell, ChartColumn, Flame, HardDrive, Smartphone, Sparkles, Timer } from 'lucide-react';
import { useState } from 'react';
import { createSamples } from '../db/samples';
import { updateSettings, useSettings } from '../lib/settings';
import { navigate } from '../lib/router';
import { requestPersistentStorage } from '../db/db';
import { Segmented, Tile } from '../ui/components';
import { InstallSheet } from '../ui/Install';
import { isStandalone } from '../features/notify';

const FEATURES = [
  { icon: Flame, color: 'orange', t: 'Hábitos com sequências', d: 'Sim/não, quantidade, tempo ou checklist.' },
  { icon: Bell, color: 'blue', t: 'Lembretes', d: 'No horário certo, com mensagens amigáveis.' },
  { icon: Timer, color: 'purple', t: 'Timer integrado', d: 'Cronômetro, regressivo e intervalos.' },
  { icon: ChartColumn, color: 'green', t: 'Estatísticas claras', d: 'Calendário, gráficos e força do hábito.' },
  { icon: HardDrive, color: 'teal', t: 'Privado por padrão', d: 'Seus dados ficam no seu aparelho.' },
];

export function WelcomeScreen() {
  const { firstDay } = useSettings();
  const [busy, setBusy] = useState(false);
  const [install, setInstall] = useState(false);

  const start = async (samples: boolean) => {
    setBusy(true);
    void requestPersistentStorage();
    if (samples) await createSamples();
    updateSettings({ onboarded: true });
    navigate('/today', { replace: true });
  };

  return (
    <main className="welcome" id="main">
      <div className="hero">
        <img src="/icons/icon.svg" width="84" height="84" alt="" />
        <h1 style={{ fontSize: '1.75rem' }}>Bem-vindo ao Routy</h1>
        <p className="muted">Sua rotina, um dia de cada vez. Simples, bonito e no seu ritmo.</p>
      </div>

      <ul className="feature-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {FEATURES.map((f) => (
          <li key={f.t} className="feature">
            <Tile icon={f.icon} color={f.color} />
            <span>
              <b>{f.t}</b>
              <br />
              <span className="small muted">{f.d}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="notice small">
        <Sparkles size={20} aria-hidden="true" />
        <span>
          <b>Vindo do HabitNow?</b> Você vai se sentir em casa: mesmas abas (Hoje, Hábitos, Tarefas, Categorias e Timer), mesmas
          categorias e o mesmo jeito de marcar o dia.
        </span>
      </div>

      {!isStandalone() && (
        <button type="button" className="option-card" onClick={() => setInstall(true)}>
          <Tile icon={Smartphone} color="var(--accent)" />
          <span className="grow">
            <span className="t">Instale no celular primeiro</span>
            <br />
            <span className="d">Tela cheia, funciona offline e recebe lembretes. Veja como (leva 10 segundos).</span>
          </span>
        </button>
      )}
      <InstallSheet open={install} onClose={() => setInstall(false)} />

      <div className="field">
        <span className="label">Sua semana começa no</span>
        <Segmented<0 | 1>
          label="Primeiro dia da semana"
          value={firstDay}
          onChange={(v) => updateSettings({ firstDay: v })}
          options={[
            { value: 0, label: 'Domingo' },
            { value: 1, label: 'Segunda' },
          ]}
        />
      </div>

      <div className="stack" style={{ marginTop: 'auto' }}>
        <button type="button" className="btn primary lg block" disabled={busy} onClick={() => start(false)}>
          Começar do zero <ArrowRight size={20} aria-hidden="true" />
        </button>
        <button type="button" className="btn soft lg block" disabled={busy} onClick={() => start(true)}>
          Começar com exemplos
        </button>
        <p className="tiny muted center">
          Ao usar o Routy você concorda com os <a href="/termos">Termos de Uso</a> e a{' '}
          <a href="/privacidade">Política de Privacidade</a>.
        </p>
      </div>
    </main>
  );
}
