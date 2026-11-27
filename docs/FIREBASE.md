# Routy + Firebase

O Routy é **local-first**: tudo funciona offline no IndexedDB do aparelho. O Firebase entra
só para o **backup/sincronização na nuvem (Premium)** e, no futuro, **lembretes por push com o app fechado**.

## 1. Configuração inicial (uma vez)

1. Aceite os Termos do Google Cloud em <https://console.cloud.google.com/> (só na primeira vez da conta).
2. Rode o script (cria projeto, app web, Firestore em São Paulo, regras e o `.env.local`):

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/setup-firebase.ps1
   ```

3. Ative o login com Google: Console → Authentication → Método de login → Google → Ativar.
4. Reinicie o `npm run dev`. Em Configurações → Backup na nuvem aparecerá "Entrar com Google".

## 2. Modelo de dados

```
users/{uid}                       { plan: 'free' | 'premium', createdAt, tz, locale }
users/{uid}/items/{id}            hábitos, tarefas e eventos
users/{uid}/entries/{itemId_data} registros diários
users/{uid}/categories/{id}
users/{uid}/notes/{AAAA-MM-DD}    notas do dia
users/{uid}/devices/{fcmToken}    aparelhos para push
```

Cada documento espelha o registro local + `serverUpdatedAt`. Exclusões são lógicas (`deleted: true`)
para que se propaguem entre aparelhos. Conflitos: vence o `updatedAt` mais recente.

## 3. Plano Premium

As regras (`firestore.rules`) só permitem escrever em `items/entries/categories/notes` se
`users/{uid}.plan == 'premium'`, e **o cliente não pode alterar o campo `plan`**.

- **Para testar agora:** no Console → Firestore → `users/{seu uid}` → mude `plan` para `premium`.
  No app: Configurações → "Verificar meu plano".
- **Em produção:** uma Cloud Function do provedor de pagamento (Stripe, Google Play Billing,
  Mercado Pago…) define `plan` via Admin SDK.

## 4. Lembretes com o app fechado (Premium, plano Blaze)

Navegadores só mostram notificações com o app fechado via **push do servidor**. Como funciona:

1. Em Configurações → Backup na nuvem, a pessoa Premium ativa **"Lembretes com o app fechado"**.
   O app pede permissão, gera o token FCM e salva em `users/{uid}/devices/{token}`
   (`src/sync/cloud.ts → enablePush`).
2. Ao sincronizar, cada item ganha `reminderMinutesUtc` (minutos do dia em UTC dos lembretes).
3. A função `sendReminders` (`functions/index.js`, região `southamerica-east1`) roda **a cada minuto**,
   busca só os itens com lembrete naquele minuto (índice de grupo de coleções), confere no fuso
   `users/{uid}.tz` se o item está agendado e ainda não foi feito, e envia o push.
4. `public/sw.js` mostra a notificação. A `tag` é a mesma do lembrete local, então nunca aparecem duas.

As frases amigáveis ficam em `functions/reminder-messages.json` (usadas pelo push **e** pelos lembretes locais).

```powershell
cd functions; npm test        # testa agenda, fuso e mensagens
firebase deploy --only functions
```

**Custos:** 1 execução/minuto ≈ 43 mil/mês (cota grátis: 2 milhões). 1 job do Cloud Scheduler (3 grátis por
conta de faturamento). ~1.440 leituras/dia no Firestore (cota grátis: 50 mil/dia). As imagens antigas da função
são apagadas automaticamente após 1 dia (`firebase functions:artifacts:setpolicy`). Proteções na função:
1 instância no máximo, 256 MiB, sem novas tentativas.

> iPhone/iPad: push na web só funciona com o Routy **instalado na Tela de Início** (iOS 16.4+), e o login
> dentro do app instalado exige o domínio `web.app` autorizado no cliente OAuth (ver seção 5).

## 5. Publicar (Firebase Hosting)

```powershell
npm run deploy
```

Publica `dist/` + regras. O login usa o **mesmo domínio do app** (`VITE_FIREBASE_AUTH_DOMAIN=routy-habitos.web.app`),
o que é obrigatório para entrar com Google no iPhone com o app instalado (o Safari bloqueia o domínio
`firebaseapp.com` como terceiro). Para isso, o endereço `https://routy-habitos.web.app/__/auth/handler`
está cadastrado em Google Cloud → Google Auth Platform → Clientes → "Web client (auto created by Google Service)".
Se usar domínio próprio no futuro, repita o cadastro com o novo domínio e adicione-o em
Authentication → Configurações → Domínios autorizados.

## Por que Firebase (e não outro banco)?

| | Firebase | Supabase |
|---|---|---|
| Login Google/Apple | ✅ | ✅ |
| Push (lembretes) | ✅ FCM integrado | ❌ precisa de serviço extra |
| Projeto grátis pausa por inatividade | ❌ não pausa | ⚠️ pausa após 1 semana |
| Hospedagem do app | ✅ | ❌ |
| SQL / código aberto | ❌ | ✅ |

Para um app de hábitos com backup e lembretes, o Firebase cobre tudo num lugar só.
