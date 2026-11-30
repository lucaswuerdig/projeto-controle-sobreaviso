# Fase 2 — Registro de implementação

PRD: [prd.md](./prd.md) · Implementado em 30/11/2026.

## Estado das etapas (seção 11 do PRD)

| # | Etapa | Estado | Onde |
| --- | --- | --- | --- |
| 1 | Portas e eventos + `VoiceProvider` fake | ✅ | `lib/domain/ports/` (voice, messaging, chat, eventos, repositorio), `lib/providers/fake/voice.ts` |
| 2 | `EscalonamentoService` e máquina de estados, T2–T10 sem rede | ✅ | `lib/services/escalonamento.ts`, `lib/domain/escalonamento.ts`, `tests/escalonamento.test.ts` |
| 3 | Cron de escalonamento | ✅ | `app/api/cron/escalonamento/route.ts`, `vercel.json` (a cada minuto), claim com `FOR UPDATE SKIP LOCKED` em `lib/repo/prisma-escalonamento.ts` |
| 4 | Formulário de abertura e `POST /api/acionamentos` | ✅ | `app/(app)/abrir/`, `app/api/acionamentos/route.ts`, validação em `lib/services/abertura.ts` |
| 5 | Adaptador Infobip + teste de contrato T1 | ✅ | `lib/providers/infobip/voice.ts` (+ Twilio como segundo adaptador), `tests/contrato-voz.test.ts` |
| 6 | Webhooks de voz | ✅ | `app/api/webhooks/voz/[provider]/{resposta,status}/route.ts`, tratamento comum em `lib/services/webhook-voz.ts` |
| 7 | Slack: mensagem que se atualiza, thread e botões | ✅ | `lib/providers/slack/chat.ts`, `app/api/webhooks/slack/interatividade/route.ts`, montagem agnóstica em `lib/domain/escalonamento.ts` |
| 8 | Ingest com chave de API | ✅ | `app/api/acionamentos/ingest/route.ts` (`X-Api-Key` = `ACIONAMENTOS_API_KEY`, aceita `dedupKey`) |
| 9 | `horasAcionado` automático | ✅ | O ack grava `pessoaId` e o encerramento grava `encerradoEm`; o relatório da Fase 1 (`lib/domain/horas.ts`) passa a medir sem mudança. `NAO_ATENDIDO` não gera hora (T12) |
| 10 | Simulado de madrugada | ⬜ pendente | Depende da habilitação de voz/número brasileiro na Infobip. Registrar aqui horários, quem atendeu e o que falhou |

## Entregáveis

- **Migrations**: `prisma/migrations/20261130120000_fase2_acionamento_escalonamento/` — `NAO_ATENDIDO`, campos novos em `Pessoa`/`Acionamento`, `PoliticaEscalonamento`, `NivelEscalonamento`, `TentativaNotificacao`, `EventoWebhook` (dedup B10), índice em `proximaEscalacaoEm`.
- **Seed**: política padrão do time em `prisma/seed.ts` (primário → secundário → Lucas Wuerdig → `#eng-plantao-critico`).
- **Testes**: T1–T14 passando (`npm test`): contrato de providers contra Infobip, Twilio e fake; escalonamento inteiro sem rede com repositório em memória; mais B4, B7, B8, B9 e B10.
- **Adaptadores**: Infobip e fake (e Twilio), todos passando o mesmo teste de contrato.
- **README**: seção "Fase 2" com variáveis de ambiente, app do Slack, cron e checklist operacional.

## Decisões de implementação (além do PRD)

- O webhook fake exercita `traduzirWebhook` como qualquer adaptador — dev local funciona com `VOICE_PROVIDER=fake`.
- Rotas web extras: `POST /api/acionamentos/:id/{ack,escalar,encerrar,reabrir}` — mesma transição de domínio da voz e do Slack.
- A resposta do endpoint de interatividade do Slack é sempre `200` vazio: corpo substituiria a mensagem do canal.
- `turnoId` do `Acionamento` virou opcional (chamado P2/P3 sem cobertura não tem turno); o editor manual da Fase 1 recusa registro sem turno com `acionamento_sem_turno`.
- O claim do cron empurra `proximaEscalacaoEm` 2 minutos à frente como lease antes de processar — uma execução que morrer no meio é retomada pelo minuto seguinte.

## Pendências operacionais (caminho crítico fora do código)

1. Habilitação de voz e número brasileiro na Infobip (semanas — iniciar já).
2. App do Slack criado, bot no canal, escopos e Interactivity configurados.
3. Plantonistas com o número salvo como contato prioritário (fura Foco/Não Perturbe).
4. Validação do áudio TTS real em homologação.
5. Simulado de madrugada (seção 10 do PRD) antes do go-live.
