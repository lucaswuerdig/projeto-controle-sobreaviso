# Sistema de Sobreaviso — Appmax

Controle de escala de sobreaviso do time de Engenharia: geração automática da grade por mês, substituições sem perda de histórico, fechamento de mês e relatório de horas por pessoa e por regime de contratação (Fase 1) — e acionamento real com ligação telefônica, ack por DTMF/Slack/web e escalonamento automático entre níveis (Fase 2).

PRDs em `tarefas/001-v1-sistema-sobreaviso/` e `tarefas/002-fase2-acionamento-escalonamento/`.

## Stack

- Next.js (App Router) + TypeScript
- Postgres + Prisma (migrations versionadas em `prisma/migrations`)
- NextAuth v5 com provider Google, restrito ao domínio corporativo
- Tailwind CSS 4 (tokens do design system como CSS variables em `app/globals.css`)
- Luxon para todo cálculo de data e timezone — nunca aritmética manual de offset
- Vitest

## Estrutura

```
/app            → telas (escala, jornadas, times, pessoas, substituições, horas) e rotas /api
/lib/domain     → regras puras, sem I/O: expansão de regras em turnos, união de blocos
                  contíguos, geração do mês, resolução de cobertura e soma de horas
/lib/services   → orquestração com banco (Prisma)
/lib/auth       → config do NextAuth, guards de papel e serializers por permissão
/prisma         → schema, migrations e seed
/tests          → testes T1–T18 do PRD (Vitest, sem banco)
```

## Variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

| Variável | Descrição |
| --- | --- |
| `DATABASE_URL` | Connection string do Postgres (Neon ou outro provedor do Marketplace da Vercel) |
| `NEXTAUTH_URL` | URL base da aplicação (`http://localhost:3000` em dev) |
| `NEXTAUTH_SECRET` | Segredo de sessão. Gere com `openssl rand -base64 32` |
| `GOOGLE_CLIENT_ID` | Credencial OAuth 2.0 do Google Cloud Console |
| `GOOGLE_CLIENT_SECRET` | Idem |
| `ALLOWED_EMAIL_DOMAIN` | Domínio corporativo permitido no login (ex.: `appmax.com.br`) |
| `DEFAULT_TIMEZONE` | Timezone padrão para recortes de mês (`America/Sao_Paulo`) |

No Google Cloud Console, cadastre o redirect URI `<NEXTAUTH_URL>/api/auth/callback/google`.

## Rodando localmente

```bash
npm install
npx prisma migrate deploy   # aplica as migrations (requer DATABASE_URL)
npm run seed                # popula o cenário real do time (PRD 11.1) — rodar uma vez
npm run dev
```

O primeiro acesso via Google cria a pessoa como `MEMBER` inativa; um `ADMIN` ativa e completa o cadastro em `/pessoas`. O seed já cria as pessoas do time e marca Lucas Wuerdig como `ADMIN`.

## Testes

```bash
npm test
```

Os testes cobrem os 18 casos obrigatórios do PRD da Fase 1 (seção 11.2) e os 14 da Fase 2 (T1–T14, seção 10) — tudo sem banco e sem rede: o escalonamento roda contra um repositório em memória e providers falsos (`tests/apoio-escalonamento.ts`), e o teste de contrato T1 roda a mesma suíte contra Infobip, Twilio e o fake.

## Deploy na Vercel

1. Importe o repositório na Vercel.
2. Provisione um Postgres (Neon via Marketplace) e conecte ao projeto — isso define `DATABASE_URL`.
3. Configure as demais variáveis de ambiente (tabela acima) em Production.
4. O build command já roda `prisma generate && prisma migrate deploy && next build` (script `vercel-build`).
5. Após o primeiro deploy, rode o seed uma única vez apontando para o banco de produção:
   `DATABASE_URL=<url de produção> npm run seed`

A migration inicial habilita a extensão `btree_gist` e cria a constraint de exclusão que impede turnos sobrepostos da mesma jornada — garanta que o provedor de Postgres permita `CREATE EXTENSION` (Neon permite).

## Papéis

| Papel | O que faz |
| --- | --- |
| `ADMIN` | Gerencia pessoas, jornadas, times e duplas; gera ciclos; registra substituições e acionamentos; fecha o mês; acessa o relatório de horas |
| `MEMBER` | Consulta a escala e vê quem está de sobreaviso. Telefone e regime não aparecem nem na API |

## Regras que o sistema garante

- A grade é materializada: cada turno é uma linha no banco.
- Regras contíguas viram um turno só (fim de semana = um turno de 60h).
- O ponteiro do rodízio é persistente e atravessa meses.
- Substituição nunca altera o turno — é um registro sobreposto, resolvido na leitura.
- `horasEspera` e `horasAcionado` são campos separados e nunca somados num total.
- Fora de janela de cobertura, `/api/plantao/agora` devolve `{ cobertura: null }` explicitamente.
- Mês fechado recusa substituição, acionamento e geração no período com `423`; a exportação segue funcionando.

---

# Fase 2 — Acionamento e escalonamento

Alguém abre o chamado (formulário em `/abrir` ou API com chave), o sistema **liga** para o plantonista, ele confirma pelo teclado do telefone ou por um botão no Slack, e o escalonamento para o próximo nível acontece sozinho quando ninguém responde. `horasAcionado` passa a ser dado medido: conta de `abertoEm` a `encerradoEm`, atribuída a quem deu o ack. Um chamado `NAO_ATENDIDO` (esgotou níveis e repetições sem ack) é estado próprio — nunca vira `ENCERRADO`, porque é a métrica que motivou o projeto.

## Arquitetura de providers

O domínio nunca conhece um fornecedor. As portas em `lib/domain/ports/` (`VoiceProvider`, `MessagingProvider`, `ChatProvider`, `EscalonamentoRepo`) são implementadas pelos adaptadores em `lib/providers/` (Infobip, Twilio, Slack e um fake para testes/dev), registrados em `lib/providers/registry.ts`.

- **Trocar de fornecedor** é mudar `VOICE_PROVIDER` (`infobip` | `twilio` | `fake`).
- **Adicionar um** é escrever uma classe e registrar — nenhum arquivo do domínio muda.
- `traduzirWebhook` é o único lugar do código que entende o formato do fornecedor; o serviço consome `EventoChamada` e nunca sabe de onde veio.
- O teste de contrato (`tests/contrato-voz.test.ts`, T1) roda a mesma suíte contra toda implementação registrada.
- Caixa postal é **não atendida**, nunca ack — a detecção de secretária eletrônica é obrigatória (critério de avaliação de fornecedor).

## Variáveis de ambiente da Fase 2

Veja o bloco "Fase 2" em `.env.example`:

| Variável | Descrição |
| --- | --- |
| `APP_BASE_URL` | URL pública, usada nos webhooks de voz e nos links do Slack |
| `VOICE_PROVIDER` | `infobip` (padrão) \| `twilio` \| `fake` |
| `MESSAGING_PROVIDER` | Opcional, `infobip` para SMS/WhatsApp |
| `INFOBIP_BASE_URL` / `INFOBIP_API_KEY` / `INFOBIP_FROM_NUMBER` / `INFOBIP_WEBHOOK_SECRET` | Conta Infobip. O número de origem precisa ser brasileiro; a habilitação de voz é o caminho crítico do cronograma |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | Só se `VOICE_PROVIDER=twilio` |
| `SLACK_BOT_TOKEN` / `SLACK_SIGNING_SECRET` | App do Slack (abaixo) |
| `SLACK_CANAL_ACIONAMENTOS` | Canal onde a mensagem única de cada chamado é publicada e atualizada |
| `SLACK_CANAL_LIDERANCA` | Canal citado quando ninguém respondeu (`NAO_ATENDIDO`) |
| `CRON_SECRET` | A Vercel envia `Authorization: Bearer $CRON_SECRET` no cron |
| `ACIONAMENTOS_API_KEY` | Chave do `POST /api/acionamentos/ingest` (header `X-Api-Key`) |

Cada adaptador valida a própria configuração na primeira construção e falha cedo, com mensagem clara, se faltar variável.

## App do Slack

1. Crie um app em api.slack.com com os escopos `chat:write`, `chat:write.public`, `users:read`, `users:read.email`.
2. Ative **Interactivity** apontando para `<APP_BASE_URL>/api/webhooks/slack/interatividade`.
3. Instale no workspace, convide o bot para o canal de acionamentos e preencha `SLACK_BOT_TOKEN` e `SLACK_SIGNING_SECRET`.
4. Qualquer pessoa do canal pode **Assumir** — o sistema resolve o usuário do Slack para a `Pessoa` pelo e-mail corporativo e grava quem assumiu de fato.

O Slack **nunca é caminho crítico**: se `chat.postMessage` falhar, a falha vira `TentativaNotificacao` com status `FALHOU` e a ligação acontece do mesmo jeito.

## Cron de escalonamento

`vercel.json` agenda `GET /api/cron/escalonamento` a cada minuto. Em serverless não há processo vivo esperando 10 minutos: o cron varre `proximaEscalacaoEm <= now()` com `SELECT ... FOR UPDATE SKIP LOCKED` — duas execuções simultâneas nunca escalam o mesmo chamado duas vezes (T14). Defina `CRON_SECRET` no projeto da Vercel.

## Webhooks de voz

```
POST /api/webhooks/voz/:provider/resposta    ← tecla do DTMF
POST /api/webhooks/voz/:provider/status      ← atendida, não atendida, caixa postal…
```

O `:provider` na rota permite rodar dois fornecedores em paralelo durante uma migração. Assinatura verificada em todo request; reenvios deduplicados por `providerMessageId` + tipo de evento.

## Ingest do monitoramento

```
POST /api/acionamentos/ingest        [X-Api-Key]
{ severidade, titulo, descricao, dedupKey?, ... }
```

Mesmo corpo do formulário; `dedupKey` evita 50 chamados do mesmo alerta (janela de 5 minutos).

## Política de escalonamento

O seed cria a política padrão do time: nível 1 primário, nível 2 secundário, nível 3 Lucas Wuerdig (todos VOZ+SLACK, espera 10 min, 2 tentativas de voz), nível 4 canal `#eng-plantao-critico`. `PRIMARIO` e `SECUNDARIO` são resolvidos em tempo de execução contra o turno vigente, **já com substituições aplicadas**. Status ruins (`NAO_ATENDIDA`, `OCUPADO`, `FALHOU`, `CAIXA_POSTAL`) escalam assim que as tentativas do nível se esgotam, sem esperar.

## Checklist operacional (antes do go-live)

- Iniciar a habilitação de voz e do número brasileiro na Infobip — leva semanas e é o caminho crítico, não o código.
- Cada plantonista salva o número de origem como contato e ativa **Ignorar Não Perturbe** (iPhone) ou favorito liberado no Não Perturbe (Android). Sem isso a ligação chega silenciosa.
- Validar o áudio real do TTS em homologação ("P1" pode sair como "P um").
- Simulado de madrugada: primário não atende de propósito com o celular em modo Foco, a ligação precisa tocar, aos 10 minutos o secundário recebe, aperta 1, e a timeline completa fica na thread do Slack. Registrar horários e falhas em `tarefas/002-fase2-acionamento-escalonamento/`.
