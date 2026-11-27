<p align="center">
  <img src="public/icons/icon.svg" width="88" alt="Ícone do Routy" />
</p>

<h1 align="center">Routy</h1>

<p align="center">
  App de hábitos, tarefas e rotina — <b>mobile-first, offline, acessível e privado</b>.<br />
  Inspirado no HabitNow, para quem quer migrar sem estranhar nada.
</p>

<p align="center">
  <a href="https://routy-habitos.web.app"><b>▶ Abrir o Routy</b></a>
</p>

> [!NOTE]
> **Sobre este projeto:** o Routy foi feito como um **estudo das capacidades do Claude** (Anthropic) para criar um
> app completo — do design e acessibilidade à infraestrutura na nuvem — a partir de conversas em linguagem natural.
> Ele foi feito para **uso pessoal, meu e de amigos**: não é um produto comercial, não tem vínculo com o HabitNow
> e o plano "Premium" é liberado manualmente, sem nenhuma cobrança.

---

## Funcionalidades

- **Hoje** — faixa de dias da semana, calendário mensal, progresso do dia, filtros e nota do dia.
- **Hábitos** — avaliação Sim/Não, Quantidade, Tempo ou Checklist; metas "pelo menos / no máximo / exatamente";
  frequência diária, dias da semana, dias do mês, a cada X dias ou X vezes por semana/mês.
- **Tarefas e eventos** — únicos ou recorrentes, com horário, duração, prioridade e atrasadas.
- **Ações do dia** — concluir, registrar valor, pular (não quebra a sequência), "não consegui", nota.
- **Estatísticas** — sequência atual e recorde, força do hábito, taxa de 30 dias, calendário, gráficos e mapa de constância.
- **Timer** — cronômetro com voltas, regressivo e intervalos (Pomodoro/HIIT); soma o tempo direto no hábito.
- **Lembretes** — notificação ou alarme em tela cheia, com mensagens amigáveis; push com o app fechado (Premium).
- **Personalização** — tema claro/escuro/sistema, 6 cores, primeiro dia da semana, categorias e ícones.
- **Privacidade** — dados no próprio aparelho, bloqueio por PIN + biometria, backup JSON e exportação CSV.
- **Nuvem (Premium)** — login com Google e sincronização entre aparelhos.
- **Instalável** — PWA com guia de instalação para iPhone, Android e computador.

## Destaques técnicos

| | |
|---|---|
| **Local-first** | IndexedDB (Dexie) é a fonte da verdade; a UI reage a consultas ao vivo. Tudo funciona offline. |
| **Sincronização** | Registros com `updatedAt` + `dirty` e exclusão lógica; envio em lotes e "última edição vence". |
| **Firebase sob demanda** | O SDK só é baixado quando a pessoa entra na nuvem — o app inicial fica leve. |
| **Push sem servidor próprio** | Cloud Function agendada (1×/min) consulta só os itens com lembrete naquele minuto via índice de grupo de coleções, respeitando o fuso de cada usuário. |
| **Segurança** | Regras do Firestore isolam cada usuário e impedem o cliente de alterar o próprio plano. |
| **Acessibilidade** | `<dialog>` nativo, alvos de toque ≥ 48 px, contraste AA, navegação por teclado, rótulos para leitores de tela, "reduzir movimento". |
| **Safari/iOS** | `100dvh`, áreas seguras, inputs de 16 px, login no mesmo domínio do app, avisos honestos sobre limitações da web no iPhone. |

**Stack:** React 19 · TypeScript · Vite · Dexie · Firebase (Auth, Firestore, Hosting, Cloud Functions, FCM) · lucide-react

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
cd functions && npm test   # testes da lógica de lembretes (agenda, fuso, mensagens)
```

## Estrutura

```
src/
  db/         IndexedDB (Dexie): tipos, consultas reativas, operações
  domain/     regras: agenda, metas, sequências, estatísticas
  features/   lembretes, timer, bloqueio, backup, notificações, instalação
  sync/       Firebase (carregado sob demanda) e sincronização Premium
  ui/         componentes, ícones, paleta, folhas inferiores, guia de instalação
  screens/    telas
functions/    Cloud Function de lembretes por push + mensagens compartilhadas
public/       manifest, service worker, ícones
scripts/      gerador de ícones e setup do Firebase
docs/         integração com Firebase, custos e Premium
```
