# PRD — Acionamento e Escalonamento (Fase 2)

Nov 30, 2026 · @Lucas · Sistema de Sobreaviso Appmax

## 1. Contexto

Este documento cobre a **Fase 2** do Sistema de Sobreaviso da Appmax. A Fase 1 — cadastros, geração da escala, substituições, fechamento de mês e relatório de horas — está especificada em [PRD — Sistema de Sobreaviso Appmax](https://claude.ai/artifact/XfPpGX4Jzgan2AjpF8fynx) e é pré-requisito desta.

### O que esta fase resolve

Na Fase 1 o acionamento é digitado à mão por um `ADMIN` depois que o incidente já passou. Isso tapou o buraco do relatório de horas, mas não resolveu o problema original, que é este:

> O acionamento hoje acontece por Slack e WhatsApp. Nenhum dos dois acorda ninguém de madrugada, nenhum escala sozinho para o secundário, e nenhum deixa registro de quem foi chamado e quando. Já houve caso de 30 minutos sem resposta.

A Fase 2 substitui isso por um fluxo real: alguém abre o chamado, o sistema **liga** para o plantonista, ele confirma pelo teclado do telefone ou por um botão no Slack, e o escalonamento para o próximo nível acontece sozinho quando ninguém responde.

### Por que ligação e não notificação

Slack, WhatsApp e push de PWA são a mesma categoria: notificação comum, sujeita a Foco e Não Perturbe. Só duas coisas furam de verdade — uma ligação telefônica, porque o sistema operacional trata chamada como categoria separada de notificação, e um app nativo com o entitlement de Critical Alerts aprovado pela Apple.

A ligação é o caminho mais curto. Os outros canais entram como reforço e como forma de dar ack durante o dia, nunca como mecanismo de despertar.

### O que a Fase 2 aposenta

O registro manual de acionamento da Fase 1. `abertoEm` e `reconhecidoEm` passam a ser preenchidos automaticamente, e `horasAcionado` vira dado medido em vez de digitado.

## 2. Objetivos e não-objetivos

### Objetivos

| # | Objetivo | Como se mede |
| --- | --- | --- |
| O1 | Acordar o plantonista de fato | Simulado de madrugada com celular bloqueado e em modo Foco: a ligação toca |
| O2 | Escalar sem depender de alguém perceber o silêncio | Sem ack em 10 min, o secundário é acionado automaticamente |
| O3 | Registrar a linha do tempo completa de cada chamado | É possível responder "quanto tempo até o ack" para qualquer acionamento |
| O4 | Não ficar preso a um fornecedor | Trocar Infobip por Twilio é mudar uma variável de ambiente |
| O5 | Transformar horas acionadas em dado medido | `horasAcionado` deixa de ser digitado |
| O6 | Dar visibilidade do plantão ao time | O canal do Slack mostra o estado atual de cada acionamento |

### Não-objetivos

- Gestão de incidentes, postmortem, severidade dinâmica ou status page.
- App nativo. O PWA é interface, não canal de despertar.
- Roteamento por contexto ou produto. O acionamento vai para o plantonista da jornada, ponto.
- Integração de entrada com Slack. O chamado nasce no formulário ou na API; o Slack acompanha e recebe o ack.
- Cálculo de valores em reais.

### Critérios de sucesso

- Um simulado de madrugada em que o primário não atende e o secundário é acionado e confirma, com toda a linha do tempo gravada.
- Nenhum acionamento perdido por indisponibilidade do Slack.
- Dois adaptadores de voz implementados e passando o mesmo teste de contrato.

## 3. Visão do fluxo

```
Formulário web  ─┐
                 ├──► Acionamento criado ──► Notifica nível 1
API com chave   ─┘            │               (voz + mensagem + Slack)
                              │
                  Cron a cada 1 minuto
                  proximaEscalacaoEm <= agora?
                              │
                  sem ack → nível 2 → nível 3
                              │
     ack por voz, Slack ou web → para o relógio, grava evento
                              │
              Slack atualiza a mensagem do canal
```

Duas portas de entrada: o **formulário**, para quem está reportando um problema, e a **API com chave**, para o monitoramento. O monitoramento não deve depender do Slack nem de um humano para acordar alguém.

O Slack não é porta de entrada. Ele acompanha e recebe o ack.

## 4. Formulário de abertura

### Acesso

Login pelo Google, restrito ao domínio `@appmax.com.br`. Qualquer pessoa autenticada pode abrir chamado neste primeiro momento.

A permissão é controlada por um campo `podeAcionar` (Boolean, default `true`) na `Pessoa` — **não por um papel novo**. Isso permite que mais adiante um `ADMIN` desligue a permissão de pessoas específicas sem mexer no acesso delas ao resto do sistema, e sem deploy.

**O e-mail de quem abriu fica registrado em todo chamado** e aparece na mensagem do Slack e na timeline. Não há abertura anônima.

### Campos

| Campo | Tipo | Obrigatório | Nota |
| --- | --- | --- | --- |
| Severidade | P0 \| P1 \| P2 \| P3 | sim | Com a descrição de cada nível ao lado, não só a sigla |
| Título | texto curto | sim | Máx. 120 caracteres. Vira o assunto da ligação e do Slack |
| O que está acontecendo | texto | sim | Descrição livre |
| Desde quando | datetime | não | Default: agora |
| Cliente ou loja afetada | texto | não | Nome ou ID do lojista |
| Contexto / produto | select | não | Assinatura, Split, Link de Pagamento, Appstore, Integrações, AppHook, Checkout, Outro |
| Quantos afetados | select | não | Um lojista \| Vários \| Todos \| Não sei |
| Tem perda financeira? | select | não | Sim \| Não \| Não sei |
| Como reproduzir / onde ver | texto | não | Link do log, do pedido, do painel |
| Já tentou algo? | texto | não | Evita o plantonista repetir o que já foi feito |

Só severidade, título e descrição são obrigatórios. O resto ajuda e não pode virar barreira às 3h da manhã.

### Comportamento

**Antes de enviar**, a tela mostra quem será acionado — nome do primário e do secundário daquele momento — e o SLA de ack da severidade escolhida. Quem abre precisa saber que está acordando alguém.

**P2 e P3 não acionam ninguém.** O formulário aceita, registra e avisa na tela que entrará na fila do próximo dia útil. Sem isso, toda dúvida vira P1.

**Sem cobertura no momento** (janela descoberta entre 23:00 e 07:00 em dias de semana): a tela explica a janela e oferece acionar a liderança, em vez de abrir um chamado que não vai para ninguém.

## 5. Modelo de dados e estados

As tabelas `Acionamento` e `AcionamentoEvento` já nascem na Fase 1, vazias e sem UI, justamente para que esta fase não exija migration destrutiva.

### Campos novos em `Pessoa`

`podeAcionar` (Boolean, default `true`).

### Campos novos em `Acionamento`

| Campo | Tipo | Nota |
| --- | --- | --- |
| `abertoPorEmail` | String | E-mail de quem abriu. Sempre preenchido |
| `abertoPorId` | String? | Nulo quando a origem é API |
| `clienteAfetado` | String? |  |
| `contexto` | String? | Assinatura, Split, Checkout… |
| `alcance` | Enum? | `UM` \| `VARIOS` \| `TODOS` \| `DESCONHECIDO` |
| `perdaFinanceira` | Enum? | `SIM` \| `NAO` \| `DESCONHECIDO` |
| `comoReproduzir` | String? |  |
| `jaTentou` | String? |  |
| `desdeQuando` | DateTime? |  |
| `dedupKey` | String? | Único quando presente. Evita 50 chamados do mesmo alerta |
| `politicaId` | String | Política de escalonamento usada |
| `nivelAtual` | Int | Começa em 1 |
| `proximaEscalacaoEm` | DateTime? | Nulo quando há ack ou quando acabaram os níveis |
| `slackChannelId` | String? |  |
| `slackMessageTs` | String? | Para `chat.update` |

Índice em `proximaEscalacaoEm` — é o que o cron varre a cada minuto.

### `PoliticaEscalonamento`

`id`, `nome`, `severidades` (Enum\[\]), `jornadaId?`, `repeticoes` (Int, default 1), `ativo`.

`repeticoes` define quantas vezes o ciclo inteiro de níveis recomeça se ninguém responder até o fim.

### `NivelEscalonamento`

| Campo | Tipo | Nota |
| --- | --- | --- |
| `id` | String |  |
| `politicaId` | String | FK |
| `ordem` | Int | 1, 2, 3… |
| `alvoTipo` | Enum | `PRIMARIO` \| `SECUNDARIO` \| `PESSOA` \| `CANAL_SLACK` |
| `alvoPessoaId` | String? | Quando `alvoTipo = PESSOA` |
| `alvoCanal` | String? | Quando `alvoTipo = CANAL_SLACK` |
| `canais` | Enum\[\] | `VOZ`, `SMS`, `WHATSAPP`, `PUSH`, `SLACK` |
| `esperaMinutos` | Int | Antes de passar ao próximo nível |
| `tentativasVoz` | Int | Default 2. Liga de novo antes de escalar |

`PRIMARIO` e `SECUNDARIO` são resolvidos em tempo de execução contra o turno vigente, **já com as substituições aplicadas**. Nunca grave a pessoa no nível.

Política padrão do time:

| Ordem | Alvo | Canais | Espera | Tentativas |
| --- | --- | --- | --- | --- |
| 1 | Primário | VOZ, SLACK | 10 min | 2 |
| 2 | Secundário | VOZ, SLACK | 10 min | 2 |
| 3 | Lucas Wuerdig | VOZ, SLACK | 10 min | 2 |
| 4 | Canal `#eng-plantao-critico` | SLACK | — | — |

### `TentativaNotificacao`

Uma linha por tentativa de contato, para auditoria e para o relatório de confiabilidade.

`id`, `acionamentoId`, `nivel`, `pessoaId`, `canal`, `provider` (String), `providerMessageId` (String?), `status` (`ENVIANDO` | `ENTREGUE` | `ATENDIDA` | `NAO_ATENDIDA` | `OCUPADO` | `CAIXA_POSTAL` | `FALHOU`), `enviadoEm`, `finalizadoEm?`, `erro?`.

### Máquina de estados

```
ABERTO ──ack──► RECONHECIDO ──encerrar──► ENCERRADO
   │                  │
   │                  └──reabrir (ADMIN)──► ABERTO
   │
   └──sem ack após todos os níveis e repetições──► NAO_ATENDIDO
                                                        │
                                            ack tardio ─┘
```

| Estado | Significado |
| --- | --- |
| `ABERTO` | Criado, notificando, relógio correndo |
| `RECONHECIDO` | Alguém assumiu. Relógio parado, `proximaEscalacaoEm` nulo |
| `ENCERRADO` | Resolvido. `encerradoEm` preenchido |
| `NAO_ATENDIDO` | Esgotou níveis e repetições sem ack. **Estado próprio, não `ENCERRADO`** |

`NAO_ATENDIDO` existe porque é a métrica que motivou o projeto inteiro. Se virar `ENCERRADO`, a falha some do relatório.

**Transições:**

- Ack só é aceito em `ABERTO` ou `NAO_ATENDIDO`. Em `RECONHECIDO`, um segundo ack não troca o responsável — grava evento e devolve quem já assumiu.
- Encerrar exige `RECONHECIDO`. Um `ADMIN` pode encerrar direto de `ABERTO`, gravando que foi encerramento administrativo.
- `horasAcionado` conta de `abertoEm` a `encerradoEm`, atribuída a quem deu o ack. Um chamado `NAO_ATENDIDO` não gera hora acionada para ninguém.

## 6. Arquitetura de providers

A Infobip é a escolha inicial, **não uma decisão permanente**. O domínio não pode conhecer nenhum fornecedor. Trocar de provedor, ou usar dois ao mesmo tempo durante uma migração, não pode exigir mudança em regra de negócio.

### Portas — o domínio define, o fornecedor implementa

```ts
// lib/domain/ports/voice.ts

export type ChamadaId = string;

export interface OpcaoDtmf {
  tecla: string;              // "1", "2"
  acao: "ASSUMIR" | "ESCALAR";
}

export interface RoteiroVoz {
  texto: string;              // falado por TTS
  idioma: string;             // "pt-BR"
  opcoes: OpcaoDtmf[];
  repetir: number;            // repetições sem resposta
  urlRespostaDtmf: string;
  urlStatus: string;
}

export interface ResultadoChamada {
  chamadaId: ChamadaId;
  status: "INICIADA" | "REJEITADA";
  erro?: string;
}

export interface VoiceProvider {
  readonly nome: string;
  ligar(para: string, roteiro: RoteiroVoz): Promise<ResultadoChamada>;
  encerrar(chamadaId: ChamadaId): Promise<void>;
  verificarAssinatura(req: RequisicaoCrua): boolean;
  traduzirWebhook(req: RequisicaoCrua): EventoChamada;
}
```

Portas equivalentes para `MessagingProvider` (SMS e WhatsApp) e `ChatProvider` (Slack). Cada uma pequena e com um propósito só — o `VoiceProvider` não sabe mandar mensagem, e quem manda mensagem não sabe ligar.

### Eventos — o vocabulário é nosso, não do fornecedor

```ts
export type EventoChamada =
  | { tipo: "ATENDIDA";      chamadaId: ChamadaId }
  | { tipo: "DTMF";          chamadaId: ChamadaId; tecla: string }
  | { tipo: "NAO_ATENDIDA";  chamadaId: ChamadaId }
  | { tipo: "OCUPADO";       chamadaId: ChamadaId }
  | { tipo: "CAIXA_POSTAL";  chamadaId: ChamadaId }
  | { tipo: "FALHOU";        chamadaId: ChamadaId; erro: string }
  | { tipo: "ENCERRADA";     chamadaId: ChamadaId; duracaoSeg: number };
```

`traduzirWebhook` é o **único** lugar do código que entende o formato do fornecedor. Nenhum campo cru da Infobip, do Twilio ou de quem for atravessa essa fronteira. O serviço de escalonamento consome `EventoChamada` e nunca sabe de onde veio.

### Registro e seleção

```ts
// lib/providers/registry.ts
const registry = new Map<string, VoiceProvider>();
registry.set("infobip", new InfobipVoiceProvider(config));
registry.set("twilio",  new TwilioVoiceProvider(config));

export function voiceProvider(): VoiceProvider {
  const nome = process.env.VOICE_PROVIDER ?? "infobip";
  const p = registry.get(nome);
  if (!p) throw new Error(`Provider de voz desconhecido: ${nome}`);
  return p;
}
```

Trocar de fornecedor é mudar uma variável de ambiente. Adicionar um é escrever uma classe e registrar — **nenhum arquivo existente muda**.

### Onde cada princípio aparece

| Princípio | Onde |
| --- | --- |
| **S** · responsabilidade única | `VoiceProvider` só liga. `MessagingProvider` só manda mensagem. `EscalonamentoService` só decide o que fazer a seguir |
| **O** · aberto/fechado | Fornecedor novo = classe nova + linha no registry. O domínio não é tocado |
| **L** · substituição | Qualquer implementação de `VoiceProvider` serve no lugar de outra. A suíte de contrato roda igual contra todas |
| **I** · segregação de interface | Portas separadas por capacidade. Um fornecedor que só faz SMS implementa só `MessagingProvider` |
| **D** · inversão de dependência | O serviço depende da interface; a implementação é injetada. Em teste, entra um fake |

### Teste de contrato

Uma única suíte, rodada contra **toda** implementação registrada, verificando que cada uma traduz os webhooks para o mesmo vocabulário de `EventoChamada`.

É o que garante que trocar de fornecedor não quebra o escalonamento, e é o teste que deve ser escrito **antes** do adaptador da Infobip.

### Configuração

```
VOICE_PROVIDER=infobip
MESSAGING_PROVIDER=infobip

INFOBIP_BASE_URL=
INFOBIP_API_KEY=
INFOBIP_FROM_NUMBER=
INFOBIP_WEBHOOK_SECRET=

# TWILIO_ACCOUNT_SID=        (só se VOICE_PROVIDER=twilio)
# TWILIO_AUTH_TOKEN=
# TWILIO_FROM_NUMBER=

SLACK_BOT_TOKEN=
SLACK_SIGNING_SECRET=
SLACK_CANAL_ACIONAMENTOS=
CRON_SECRET=
```

Cada adaptador valida a própria configuração na inicialização e falha cedo, com mensagem clara, se faltar variável.

## 7. A ligação

### Roteiro

O texto é montado pelo domínio e entregue ao adaptador como `RoteiroVoz`. Nenhuma marcação de fornecedor no texto.

> Acionamento da Appmax. Severidade P1. Fila de webhooks parada. Aberto por Eduardo Tonel. Aperte 1 para assumir o chamado. Aperte 2 para escalar para o próximo nível.

Regras do texto:

- Severidade e título sempre. Nada de ler a descrição inteira — quem atendeu vai ler no celular.
- Nome de quem abriu, para dar contexto imediato.
- As opções por último, e **repetidas 2 vezes** se não houver tecla.
- Português do Brasil, frases curtas. TTS erra em frase longa e em sigla colada.
- Validar o áudio real na homologação. "P1" pode sair como "P um" e `webhook` pode virar algo irreconhecível — não assuma, escute.

### Teclas

| Tecla | Ação |
| --- | --- |
| 1 | Assumir. Grava ack, para o relógio, atualiza o Slack |
| 2 | Escalar agora. Pula a espera e vai ao próximo nível imediatamente |

Qualquer outra tecla repete o roteiro. Sem tecla até o fim das repetições, encerra a chamada e deixa o relógio correndo.

### Política de tentativas

Por nível, `tentativasVoz` (default 2): liga, e se não atender, liga de novo antes de escalar. Muita gente não atende a primeira e atende a segunda.

**Status acelera o escalonamento.** `NAO_ATENDIDA`, `OCUPADO`, `FALHOU` e `CAIXA_POSTAL` não esperam o `esperaMinutos` — escalam assim que as tentativas do nível se esgotam. Ninguém vai atender daqui a oito minutos um telefone que está desligado agora.

### Caixa postal

Sem detecção, a secretária eletrônica "ouve" o TTS, a chamada completa e o sistema registra como atendida. O plantonista continua dormindo e o escalonamento nunca acontece.

**A detecção de secretária eletrônica é obrigatória**, e caixa postal é tratada como não atendida. O adaptador que não suportar isso não serve para esta aplicação — é critério de avaliação de fornecedor, não detalhe de implementação.

### Particularidades da Infobip

| Ponto | O que fazer |
| --- | --- |
| Número de origem | Precisa ser brasileiro. Número estrangeiro derruba muito a taxa de atendimento e impede o plantonista de salvar como contato prioritário |
| Habilitação | Voz e número local exigem documentação regulatória. **Iniciar esse processo antes do desenvolvimento** — é o caminho crítico do cronograma, não o código |
| Webhooks | Validar assinatura em `verificarAssinatura`. Nunca confiar no corpo |
| Idempotência | Webhooks são reenviados. Deduplicar por `providerMessageId` + tipo de evento |
| Homologação | Testar com números reais do time, celular bloqueado e em modo Foco, de madrugada, antes de anunciar data |

### O que o adaptador NÃO faz

O adaptador traduz e chama a API. Ele não decide escalar, não grava no banco, não monta texto de negócio e não sabe o que é um turno. Toda decisão fica no `EscalonamentoService`, que só conhece as portas.

Isso é o que permite testar o escalonamento inteiro sem rede nenhuma, com um `VoiceProvider` falso devolvendo os eventos na ordem que o teste quiser.

### Contato prioritário no celular

Requisito operacional, não de código: cada plantonista precisa salvar o número de origem como contato e ativar **Ignorar Não Perturbe** no iPhone, ou marcar como favorito e liberar favoritos no Não Perturbe no Android.

Sem isso a ligação chega silenciosa e todo o resto do sistema não serve para nada. Entra no checklist pré-turno como item obrigatório.

## 8. Slack

O Slack **não é porta de entrada** — o chamado nasce no formulário ou na API. Aqui ele é canal de acompanhamento e de ack.

### Uma mensagem só, que se atualiza

Quando o chamado nasce, `chat.postMessage` no canal configurado e o `ts` da mensagem é guardado em `slackMessageTs`. Cada mudança de estado faz `chat.update` na **mesma** mensagem. O canal mostra o estado atual em vez de uma pilha de avisos.

`ABERTO`:

```
🔴 Sobreaviso acionado · P1
Fila de webhooks parada

Aberto por  eduardo.tonel@appmax.com.br  às 02:14
Contexto    AppHook · vários lojistas · perda financeira: sim
Acionando   Carlos Henrique (primário)
Status      aguardando ack · SLA 10 min

[ Assumir ]  [ Escalar agora ]  [ Abrir chamado ↗ ]
```

`RECONHECIDO`:

```
🟡 Em atendimento · P1
Fila de webhooks parada

Aberto por  eduardo.tonel@appmax.com.br  às 02:14
Assumido    Carlos Henrique às 02:19 (ack em 5 min)

[ Encerrar ]  [ Abrir chamado ↗ ]
```

`NAO_ATENDIDO` usa 🔴 com texto explícito de que ninguém respondeu e menciona o canal de liderança. Esse é o estado que precisa incomodar.

### Timeline na thread

Cada evento vira uma resposta curta na thread da mensagem:

```
02:14  Chamado aberto por eduardo.tonel@appmax.com.br
02:14  Nível 1 — ligando para Carlos Henrique (tentativa 1)
02:16  Não atendida
02:16  Nível 1 — ligando para Carlos Henrique (tentativa 2)
02:19  Atendida · tecla 1 · assumido
02:47  Encerrado por Carlos Henrique · 33 min
```

O canal fica legível e quem quiser detalhe abre a thread. A thread também vira o lugar onde o time conversa durante o incidente, sem ninguém precisar combinar isso.

### Botões

Block Kit com ações no `ABERTO`: **Assumir** e **Escalar agora**. No `RECONHECIDO`: **Encerrar**.

O clique vai para o endpoint de interatividade, que resolve o usuário do Slack para a `Pessoa` pelo e-mail e aplica a **mesma transição de estado** que a voz aplicaria. É o mesmo serviço de domínio — o canal muda, a regra não.

Isso faz do Slack o canal de ack mais usado durante o dia, e o telefone só toca quando o Slack não resolveu.

**Quem pode clicar:** qualquer pessoa do canal pode Assumir. Não restrinja ao plantonista — se alguém que já está acordado e com contexto quer pegar, deixa pegar. O sistema grava quem assumiu de fato, e é essa pessoa que recebe as horas acionadas.

### Requisitos técnicos

- Verificação de assinatura com o signing secret em todo request do Slack.
- Resposta em até **3 segundos**: faça `ack()` imediato e processe async.
- Tratar reenvio (`X-Slack-Retry-Num`) com chave de idempotência. Sem isso, um clique vira três transições.
- Escopos: `chat:write`, `chat:write.public`, `users:read`, `users:read.email`.
- O bot precisa estar no canal.

> **Slack nunca é caminho crítico.** Se `chat.postMessage` falhar, o acionamento continua: registra a falha como `TentativaNotificacao` com status `FALHOU` e segue para a ligação. Slack indisponível não pode impedir que o telefone toque.

## 9. API, webhooks e regras de borda

### Rotas

```
POST /api/acionamentos                       [autenticado + podeAcionar]
{ severidade, titulo, descricao, desdeQuando?, clienteAfetado?,
  contexto?, alcance?, perdaFinanceira?, comoReproduzir?, jaTentou? }
201 → { id, status: "ABERTO", nivelAtual: 1, notificando: [...] }
409 → { "erro": "sem_cobertura" }   ← ninguém de sobreaviso agora
423 → { "erro": "mes_fechado" }

POST /api/acionamentos/ingest                [X-Api-Key]
Mesmo corpo, para o monitoramento.
Aceita dedupKey para não abrir 50 chamados do mesmo alerta.

POST /api/acionamentos/:id/ack               [autenticado]
POST /api/acionamentos/:id/escalar           [autenticado]
POST /api/acionamentos/:id/encerrar          [autenticado]
GET  /api/acionamentos/:id                   [autenticado]
GET  /api/acionamentos?mes=2026-12           [ADMIN]
```

### Webhooks

Públicos, com verificação de assinatura obrigatória.

```
POST /api/webhooks/voz/:provider/resposta    ← tecla do DTMF
POST /api/webhooks/voz/:provider/status      ← atendida, não atendida, caixa postal
POST /api/webhooks/slack/interatividade      ← clique nos botões
```

O `:provider` na rota permite rodar dois fornecedores em paralelo durante uma migração. Cada rota delega ao `verificarAssinatura` e ao `traduzirWebhook` do adaptador correspondente, e entrega um `EventoChamada` ao domínio.

### Cron

```
GET /api/cron/escalonamento                  [header do Vercel Cron]
```

A cada minuto: `SELECT ... FOR UPDATE SKIP LOCKED` em acionamentos com `proximaEscalacaoEm <= now()`.

Vercel é serverless — não existe processo vivo esperando 10 minutos. O cron com trava é o que substitui o timer, e `SKIP LOCKED` é o que impede escalonamento duplicado quando duas execuções se cruzam.

### Regras de borda

| # | Situação | Comportamento |
| --- | --- | --- |
| B1 | Ninguém de sobreaviso no momento | `409 sem_cobertura`. A tela explica a janela descoberta e oferece acionar a liderança. **Não inventar um plantonista** |
| B2 | Dois cliques de Assumir ao mesmo tempo | O primeiro vence. O segundo recebe quem já assumiu, sem erro |
| B3 | Ack chega depois de ter escalado | Aceito. Quem deu o ack assume, o relógio para |
| B4 | Ack chega depois de `NAO_ATENDIDO` | Aceito, volta para `RECONHECIDO`. O chamado continua contando como não atendido na métrica |
| B5 | Substituição ativa no momento do acionamento | Liga para quem **entrou**, nunca para quem saiu |
| B6 | Turno vira durante o chamado aberto | O chamado continua com quem foi acionado. Não transfere sozinho |
| B7 | Plantonista sem telefone cadastrado | Pula o canal de voz, registra `FALHOU`, notifica os outros canais e escala no prazo normal |
| B8 | Mês fechado | Acionamento recusado com `423` |
| B9 | Provedor de voz fora do ar | Registra `FALHOU`, segue para os demais canais e **escala imediatamente** em vez de esperar |
| B10 | Webhook duplicado | Deduplicar por `providerMessageId` + tipo. Reenvio é normal |
| B11 | Slack fora do ar | O acionamento prossegue. A falha é registrada, a ligação acontece |

## 10. Testes

| # | Teste | O que verifica |
| --- | --- | --- |
| T1 | Contrato de providers | Toda implementação registrada traduz os webhooks para o mesmo `EventoChamada`. Roda contra Infobip, Twilio e o fake |
| T2 | Escalonamento sem ack | Nível 1 → espera → nível 2 → nível 3, nos tempos da política |
| T3 | Ack por DTMF no nível 1 | Para o relógio, `proximaEscalacaoEm` fica nulo, nível 2 não é notificado |
| T4 | Ack por botão do Slack | Mesmo efeito do DTMF, pelo mesmo serviço de domínio |
| T5 | Não atendida acelera | `NAO_ATENDIDA` nas duas tentativas escala sem esperar `esperaMinutos` |
| T6 | Caixa postal | Tratada como não atendida, nunca como ack |
| T7 | Corrida de ack | Dois acks simultâneos: um vence, o outro recebe quem assumiu |
| T8 | Substituição ativa | Liga para quem entrou, não para quem saiu |
| T9 | Sem cobertura | `409 sem_cobertura`, nenhuma ligação disparada |
| T10 | Esgotamento | Todos os níveis e repetições sem ack → `NAO_ATENDIDO`, não `ENCERRADO` |
| T11 | Slack fora do ar | Acionamento prossegue, falha registrada, ligação acontece |
| T12 | Horas acionadas | De `abertoEm` a `encerradoEm`, atribuídas a quem deu o ack; `NAO_ATENDIDO` não gera hora |
| T13 | Dedup de ingest | Mesmo `dedupKey` em 5 minutos não abre chamado novo |
| T14 | Cron concorrente | Duas execuções simultâneas não escalam o mesmo chamado duas vezes |

**T1** é o que garante a promessa da seção 6. **T6** e **T11** cobrem as duas formas mais prováveis de o sistema falhar silenciosamente: achar que alguém atendeu quando foi a secretária eletrônica, e deixar de ligar porque o Slack caiu.

### Simulado obrigatório antes do go-live

Teste de mesa não substitui. Fazer um sábado de madrugada, com o time avisado:

1. Abrir um P1 pelo formulário.
2. O primário **não atende de propósito**, com o celular bloqueado e em modo Foco.
3. Confirmar que a ligação realmente toca e fura o Foco.
4. Aos 10 minutos, o secundário recebe a ligação.
5. O secundário aperta 1.
6. Conferir a timeline completa na thread do Slack e os timestamps gravados.

O passo 3 é o que valida o projeto inteiro. Se a ligação não furar o Foco, nada mais importa.

## 11. Ordem de implementação

### Caminho crítico — começa antes do código

**Iniciar a habilitação de voz e do número brasileiro na Infobip agora.** Documentação regulatória leva semanas e não depende de nenhuma linha de código. É o item que vai determinar a data de go-live, não o desenvolvimento.

### Sequência

| # | Etapa | Depende de |
| --- | --- | --- |
| 1 | Portas e eventos (`lib/domain/ports`) + `VoiceProvider` fake | — |
| 2 | `EscalonamentoService` e máquina de estados, com T2 a T10 passando sem rede | 1 |
| 3 | Cron de escalonamento | 2 |
| 4 | Formulário de abertura e `POST /api/acionamentos` | 2 |
| 5 | Adaptador Infobip + teste de contrato T1 | 1, habilitação |
| 6 | Webhooks de voz | 5 |
| 7 | Slack: mensagem, thread e botões | 2 |
| 8 | Endpoint de ingest com chave de API | 4 |
| 9 | `horasAcionado` automático, aposentando o registro manual da Fase 1 | 6 |
| 10 | Simulado de madrugada | tudo |

As etapas 1 a 3 não tocam em nenhum fornecedor e carregam todo o risco do projeto. Só depois disso vale gastar tempo com a Infobip.

### Entregáveis

- Migrations das tabelas e campos novos
- Seed da política de escalonamento padrão do time
- Os 14 testes da seção 10, passando
- Adaptador Infobip e adaptador fake, ambos passando o teste de contrato
- README com variáveis de ambiente, configuração do app do Slack e do cron
- Registro do simulado: horários, quem atendeu, o que falhou

## 12. Prompt para o agente

Colar no agente de implementação junto com o link deste PRD e do PRD da Fase 1.

```
Você vai implementar a Fase 2 do Sistema de Sobreaviso da Appmax:
acionamento, notificação por telefone e escalonamento automático.

Dois PRDs estão anexados. Leia os dois antes de escrever código.
A Fase 1 já está implementada e é pré-requisito.
Onde este prompt e o PRD divergirem, vale o PRD.

## Stack
A mesma da Fase 1: Next.js (App Router) + TypeScript, Postgres com Prisma,
Tailwind, NextAuth com Google, Vitest, Vercel.
Provedor de voz inicial: Infobip. Datas sempre com Luxon ou date-fns-tz.

## Ordem de trabalho — siga nesta sequência
1. Portas e eventos em /lib/domain/ports + um VoiceProvider fake
2. EscalonamentoService e máquina de estados, com os testes T2 a T10
   passando SEM REDE, usando o fake
3. Cron de escalonamento (/api/cron/escalonamento)
4. Formulário de abertura e POST /api/acionamentos
5. Adaptador Infobip + teste de contrato T1
6. Webhooks de voz
7. Slack: mensagem que se atualiza, thread e botões
8. Endpoint de ingest com chave de API
9. horasAcionado automático, aposentando o registro manual da Fase 1

As etapas 1 a 3 carregam todo o risco e não tocam em fornecedor nenhum.
Não comece pela Infobip.

## As oito regras que não podem ser violadas

1. O domínio NUNCA conhece um fornecedor. traduzirWebhook é o único lugar
   do código que entende o formato da Infobip ou do Twilio. Nenhum campo
   cru atravessa essa fronteira.

2. Trocar de fornecedor é mudar a variável VOICE_PROVIDER. Adicionar um é
   escrever uma classe e registrar no registry — nenhum arquivo existente
   pode mudar.

3. Caixa postal é NÃO ATENDIDA, nunca ack. Sem detecção de secretária
   eletrônica, a gravação ouve o TTS, o sistema acha que alguém atendeu
   e o plantonista continua dormindo. Detecção é obrigatória.

4. NAO_ATENDIDA, OCUPADO, FALHOU e CAIXA_POSTAL escalam imediatamente,
   sem esperar esperaMinutos. Ninguém vai atender daqui a oito minutos um
   telefone que está desligado agora.

5. PRIMARIO e SECUNDARIO são resolvidos em tempo de execução contra o
   turno vigente, JÁ COM AS SUBSTITUIÇÕES APLICADAS. Nunca grave a pessoa
   no nível de escalonamento.

6. NAO_ATENDIDO é um estado próprio, não ENCERRADO. É a métrica que
   motivou o projeto inteiro. Se virar ENCERRADO, a falha some do
   relatório.

7. Slack nunca é caminho crítico. Se o Slack falhar, registre a falha e
   siga com a ligação. Slack indisponível não pode impedir o telefone de
   tocar.

8. Sem cobertura no momento do acionamento devolve 409 sem_cobertura.
   Nunca escolha um plantonista mais próximo. A janela descoberta entre
   23:00 e 07:00 em dias de semana é uma decisão do negócio.

## Permissões
Quem pode abrir chamado é controlado pelo campo podeAcionar na Pessoa,
não por um papel novo. Login Google restrito ao domínio da empresa.
O e-mail de quem abriu fica registrado em todo chamado e aparece no Slack.

## Escalonamento em serverless
Vercel não tem processo vivo esperando 10 minutos. Use Vercel Cron a cada
minuto varrendo proximaEscalacaoEm <= now() com SELECT ... FOR UPDATE
SKIP LOCKED. Duas execuções simultâneas não podem escalar o mesmo chamado
duas vezes (teste T14).

## Idempotência
Webhooks de voz e do Slack são reenviados. Deduplique por
providerMessageId + tipo de evento. Trate X-Slack-Retry-Num. Um clique
não pode virar três transições de estado.

## Visual
Mesmos tokens da Fase 1: tema escuro sobre #000, Inter, bordas 0.5px,
raio 16px, roxo #9b6afa só como acento e nunca em botão, ícones Lucide,
nunca emoji.

## Entregáveis
- Migrations das tabelas e campos novos
- Seed da política de escalonamento padrão
- Os 14 testes da seção 10 do PRD, passando
- Adaptador Infobip e adaptador fake, ambos passando o teste de contrato
- README com variáveis de ambiente, app do Slack e configuração do cron

## Como trabalhar
Pare ao fim de cada uma das 9 etapas para eu revisar. Não avance sem meu
ok. Se encontrar ambiguidade no PRD, pergunte em vez de decidir sozinho —
exceto nas oito regras acima, que não admitem interpretação.
Você deve registrar esse PRD na pasta tarefas e o que está sendo implementado.
```
