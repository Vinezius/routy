<p align="center">
  <img src="public/icons/icon.svg" width="88" alt="Ícone do Routy" />
</p>

<h1 align="center">Routy</h1>

<p align="center">
  App de hábitos, tarefas e rotina — <b>mobile-first, offline, acessível e privado</b>.<br />
  Inspirado no HabitNow, para quem quer migrar sem estranhar nada.
</p>

<p align="center">
  <a href="https://routy-habitos.web.app"><b>▶ Abrir o Routy</b></a> ·
  <a href="https://routy-habitos.web.app/privacidade">Privacidade</a> ·
  <a href="https://routy-habitos.web.app/termos">Termos</a>
</p>

> [!NOTE]
> **Sobre este projeto:** o Routy foi feito como um **estudo das capacidades do Claude** (Anthropic) para criar um
> app completo — do design e acessibilidade à infraestrutura na nuvem — a partir de conversas em linguagem natural.
> Ele foi feito para **uso pessoal, meu e de amigos**: não é um produto comercial, não tem vínculo com o HabitNow
> e o plano "Premium" é liberado manualmente, sem nenhuma cobrança.

---

## Funcionalidades

### Rotina
- **Hoje** — faixa de dias da semana, calendário mensal, progresso do dia, filtros, nota do dia e compromissos do Google Agenda.
- **Hábitos** — avaliação Sim/Não, Quantidade, Tempo ou Checklist; metas "pelo menos / no máximo / exatamente";
  frequência diária, dias da semana, dias do mês, a cada X dias ou X vezes por semana/mês.
- **Tarefas e eventos** — únicos ou recorrentes, com horário, duração, prioridade e atrasadas.
- **Ações do dia** — concluir, registrar valor, pular (não quebra a sequência), "não consegui", nota.
- **Estatísticas** — sequência atual e recorde, força do hábito, taxa de 30 dias, calendário, gráficos e mapa de constância.
- **Timer** — cronômetro com voltas, regressivo (minutos e segundos) e intervalos (Pomodoro/HIIT); soma o tempo no hábito.

### Lembretes
- **Mensagens amigáveis** — frases variadas por tipo ("Beber água: bora? 💪 A meta de hoje é 8 copos").
- **Com o app fechado (Premium)** — push pela nuvem no minuto certo, só se o item ainda não foi feito.
- **Timer no segundo exato** — o fim do timer (e cada troca foco/descanso) é agendado na nuvem.
- **Notificação de teste** — confirma em segundos que o push chega no aparelho.
- **Conferência do horário** — "Hoje, daqui a 8 min" embaixo de cada lembrete, para evitar horários errados.

### Agendas
- **Adicionar à agenda** (todos) — abre o Google Agenda preenchido ou baixa um `.ics` para iPhone/Outlook, mostrando antes como o evento vai ficar.
- **Link de assinatura** (Premium) — agenda ICS secreta que o iPhone, o Outlook e o Google assinam e mantêm atualizada.
- **Google Agenda conectado** (Premium) — compromissos de todas as agendas visíveis aparecem no Hoje (com botão de
  atualizar e atualização a cada minuto), e os itens do Routy vão para uma agenda "Routy" atualizada na hora.
  Permissões mínimas: o app só mexe na agenda que ele mesmo cria e apenas **lê** as outras.

### Conta, dados e app
- **Personalização** — tema claro/escuro/sistema, 6 cores, primeiro dia da semana, categorias e ícones.
- **Privacidade** — dados no próprio aparelho, bloqueio por PIN + biometria, backup JSON e exportação CSV.
- **Nuvem (Premium)** — login com Google e sincronização entre aparelhos.
- **Instalável** — PWA com guia de instalação para iPhone, Android e computador.
- **Política de Privacidade e Termos** — páginas próprias, em linguagem simples.

## Destaques técnicos

| | |
|---|---|
| **Local-first** | IndexedDB (Dexie) é a fonte da verdade; a UI reage a consultas ao vivo. Tudo funciona offline. |
| **Sincronização** | Registros com `updatedAt` + `dirty` e exclusão lógica; envio em lotes, "última edição vence" e envio imediato quando o app vai para segundo plano (o iPhone congela o app logo em seguida). |
| **Firebase sob demanda** | O SDK só é baixado quando a pessoa entra na nuvem — o app inicial fica leve. |
| **Lembretes por push** | Cloud Function agendada (1×/min) consulta só os itens com lembrete naquele minuto via índice de grupo de coleções, respeitando o fuso de cada usuário. |
| **Timer exato** | Cada início de timer agenda tarefas no **Cloud Tasks** para o segundo do fim; pausar/zerar invalida o agendamento. |
| **Google Agenda** | OAuth com escopos mínimos (`calendar.app.created`, `calendar.events.readonly`, `calendar.calendarlist.readonly`); gatilho do Firestore mantém a agenda "Routy" igual aos itens; segredo no **Secret Manager** e tokens inacessíveis pelo app. |
| **Conversor de agenda compartilhado** | Um único módulo gera ICS, link do Google e evento da API (`functions/shared/calendar.js`), usado pelo app e pelas funções. |
| **Segurança** | Regras do Firestore isolam cada usuário e impedem o cliente de alterar o próprio plano. |
| **Acessibilidade** | `<dialog>` nativo, alvos de toque ≥ 48 px, contraste AA, navegação por teclado, rótulos para leitores de tela, "reduzir movimento". |
| **Safari/iOS** | `100dvh`, áreas seguras, inputs de 16 px, login no mesmo domínio do app, botões que respondem ao primeiro toque mesmo durante a rolagem, sem "hover" grudado em telas de toque. |
| **Custo zero** | Tudo dentro das cotas gratuitas do Firebase/Google Cloud, com limites de instâncias e limpeza automática de imagens das funções. |

**Stack:** React 19 · TypeScript · Vite · Dexie · Firebase (Auth, Firestore, Hosting, Cloud Functions, FCM) · Cloud Tasks · Google Calendar API · lucide-react

## Rodar localmente

```bash
npm install
npm run dev        # http://localhost:5173 (também acessível pelo celular na mesma rede)
npm run build      # gera dist/
npm run preview    # testa o build de produção (com service worker)
```

Sem configuração do Firebase o app funciona 100% local. Para a nuvem, veja [docs/FIREBASE.md](docs/FIREBASE.md)
(script `scripts/setup-firebase.ps1` cria tudo e gera o `.env.local`).

```bash
cd functions && npm test   # testes de lembretes (agenda, fuso, mensagens) e do conversor de agenda (ICS, Google)
```

## Estrutura

```
src/
  db/         IndexedDB (Dexie): tipos, consultas reativas, operações
  domain/     regras: agenda, metas, sequências, estatísticas
  features/   lembretes, timer, bloqueio, backup, notificações, instalação
  sync/       Firebase (carregado sob demanda), sincronização Premium e agendas
  ui/         componentes, ícones, folhas inferiores, guia de instalação, agenda
  screens/    telas
functions/
  index.js    lembretes por push, notificação de teste e timer (Cloud Tasks)
  agenda.js   link de assinatura ICS e integração com o Google Agenda
  shared/     conversor de agenda usado pelo app e pelas funções
public/       manifest, service worker, ícones, política de privacidade e termos
scripts/      gerador de ícones e setup do Firebase
docs/         integração com Firebase, custos e Premium
```
