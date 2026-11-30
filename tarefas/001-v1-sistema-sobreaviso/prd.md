# PRD — Sistema de Sobreaviso Appmax

Nov 3, 2026 · @Lucas · Time Jornada Inicial e Integração

## 1. Contexto e problema

O time de Engenharia da Appmax (subadquirente / gateway de pagamento) mantém sobreaviso fora do horário comercial. Hoje a escala vive em uma planilha do Google Sheets e o acionamento acontece por Slack e WhatsApp.

### O que existe hoje

- Duas jornadas distintas: **Semana** (segunda a quinta, 19:00 às 23:00) e **Fim de semana** (sexta 19:00 até segunda 07:00).
- Cinco duplas em rodízio, cada dupla com um primário e um secundário.
- A janela entre 23:00 e 07:00 em dias de semana fica descoberta por decisão consciente da liderança.
- Substituições por férias ou troca são anotadas em texto livre numa coluna da planilha.
- Há uma coluna "Acionamentos" na planilha que nunca foi preenchida.

### O que quebra

1. **Acionamento não acorda ninguém.** Slack e WhatsApp não furam modo silencioso, não escalam automaticamente para o secundário e não deixam registro de quem foi chamado e quando. Já houve caso de 30 minutos sem resposta.
2. **Não existe dado.** Sem timestamp de acionamento e de confirmação, não há como provar se o SLA foi cumprido nem como dimensionar a carga real do plantão.
3. **Horas não são contabilizadas.** Parte do time é cooperado e parte é PJ. As horas de sobreaviso precisam ser reportadas mensalmente e hoje isso é feito na mão, a partir da planilha.
4. **Substituição corrompe a escala.** Trocar alguém na planilha apaga quem era o titular, o que impede qualquer apuração posterior.
5. **Rodízio defasado é manual.** As duas jornadas precisam estar deslocadas entre si, senão a mesma dupla pega as noites de semana e o fim de semana seguinte, emendando sete dias corridos.

### Por que não usar GoAlert

O GoAlert foi avaliado e testado. Ele resolve escala e escalonamento, mas:

- O modelo de dados (rotation → schedule → assignment rule → escalation policy) exige quatro objetos encadeados para expressar uma jornada simples, o que gerou erro de configuração repetido.
- Não tem aplicativo móvel; depende de Twilio para voz e SMS.
- **Não contabiliza horas por pessoa nem por regime de contratação**, que é a necessidade administrativa central aqui.

O sistema próprio existe por causa do item 3 e do último ponto. Escala e escalonamento são commodity; apuração de horas por regime não é.

## 2. Objetivos e não-objetivos

### Objetivos da v1

| # | Objetivo | Como se mede |
| --- | --- | --- |
| O1 | Substituir a planilha como fonte de verdade da escala | A planilha é desativada após um ciclo completo |
| O2 | Gerar a grade automaticamente a partir de jornadas e rodízio | Gerar um mês leva menos de 1 minuto, sem edição manual |
| O3 | Registrar substituição sem destruir o histórico | É possível responder "quem era o titular" para qualquer data passada |
| O4 | Produzir o relatório mensal de horas por pessoa e por regime | Exportação em CSV aceita pelo processo administrativo, sem retrabalho |
| O5 | Tornar óbvio quem está de sobreaviso agora | Uma pergunta, uma tela, sem consultar tabela de horários |

### Não-objetivos da v1

- Notificação por telefone, SMS ou push.
- Confirmação de acionamento (ack) e escalonamento automático entre níveis.
- Integração com Slack.
- Cálculo de valores em reais. O sistema entrega **horas**; a conversão em valor é feita fora.
- Gestão de incidentes, postmortem ou severidade.
- Multi-time com isolamento de dados. A estrutura prevê `Time`, mas a v1 opera com um time só.

### Critérios de sucesso

- Um ciclo de cinco semanas gerado, publicado e seguido sem correção manual.
- O relatório de horas de um mês fechado bate com a conferência manual da planilha.
- Nenhum período da grade fica sem dupla sem que a tela o sinalize.

## 3. Usuários e permissões

### Papéis

| Papel | Quem | O que faz |
| --- | --- | --- |
| `ADMIN` | Engineering Manager e Tech Manager | Gerencia pessoas, jornadas, times, duplas, gera ciclos, registra substituições, acessa o relatório de horas |
| `MEMBER` | Demais engenheiros do time | Consulta a escala e vê quem está de sobreaviso |

### Autenticação

NextAuth com provider Google, restrito ao domínio corporativo. Primeiro acesso cria a pessoa como `MEMBER` e inativa — um `ADMIN` ativa e completa o cadastro. Não há cadastro por senha.

### Matriz de visibilidade de campos

Essa parte importa: telefone é dado pessoal e regime é informação contratual. Nenhum dos dois deve vazar para a listagem geral.

| Campo | `ADMIN` | `MEMBER` | Observação |
| --- | --- | --- | --- |
| nome | ✓ | ✓ |  |
| email | ✓ | ✓ |  |
| telefone | ✓ | ✗ | Nem na API. O serializer de `MEMBER` não inclui o campo |
| regime | ✓ | ✗ | Idem |
| papel | ✓ | ✗ |  |
| ativo | ✓ | ✗ |  |
| horas (relatório) | ✓ | ✗ | A rota inteira é bloqueada para `MEMBER` |

A restrição é aplicada **na camada de serviço**, não só na UI. Uma requisição direta de `MEMBER` em `GET /api/pessoas` devolve apenas `id`, `nome`, `email`.

### Auditoria

Toda substituição e toda geração de ciclo gravam `criadoPorId` e `criadoEm`. Não é necessário log de auditoria genérico na v1.

## 4. Stack e infraestrutura

### Stack

| Camada | Escolha | Nota |
| --- | --- | --- |
| Framework | Next.js (App Router) + TypeScript | Mesma base do painel de Jira e do controle de férias do time |
| Banco | Postgres (Neon ou Vercel Postgres) |  |
| ORM | Prisma | Migrations versionadas no repositório |
| Estilo | Tailwind CSS | Tokens do design system expostos como CSS variables |
| Auth | NextAuth + Google provider | Restrito ao domínio corporativo |
| Datas | Luxon ou date-fns-tz | Obrigatório. Nunca aritmética manual de offset |
| Hospedagem | Vercel |  |
| Testes | Vitest |  |

### Variáveis de ambiente

```
DATABASE_URL=
NEXTAUTH_URL=
NEXTAUTH_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
ALLOWED_EMAIL_DOMAIN=
DEFAULT_TIMEZONE=America/Sao_Paulo
```

### Estrutura de pastas sugerida

```
/app
  /(auth)/login
  /escala
  /jornadas
  /times
  /pessoas
  /substituicoes
  /horas
  /api/...
/lib
  /db           → cliente Prisma
  /domain       → regras puras, sem I/O (geração de ciclo, horas, plantão agora)
  /auth         → guards de papel e serializers por permissão
/prisma
  schema.prisma
  seed.ts
/tests
```

A pasta `/lib/domain` concentra a lógica testável sem banco: expansão de regras em turnos, aplicação de substituições e soma de horas são funções puras que recebem dados e devolvem dados.

### Deploy

Projeto na Vercel conectado ao repositório. `prisma migrate deploy` no build. Seed roda uma vez, manualmente, após a primeira migration.

## 5. Modelo de dados

Todos os timestamps em `timestamptz`, gravados em UTC. Todos os ids em `cuid`.

### Pessoa

| Campo | Tipo | Regra |
| --- | --- | --- |
| `id` | String | PK |
| `nome` | String | Obrigatório |
| `email` | String | Único, obrigatório |
| `telefone` | String? | Formato E.164 (`+5551999998888`). Validar na entrada |
| `regime` | Enum | `CLT` \| `PJ` \| `COOPERADO` |
| `papel` | Enum | `ADMIN` \| `MEMBER`, default `MEMBER` |
| `ativo` | Boolean | default `false` |
| `criadoEm` | DateTime |  |

Pessoa inativa não entra em rodízio novo, mas continua aparecendo em turnos passados e no relatório de horas do período em que esteve ativa. **Nunca deletar pessoa** — desativar.

### Time / TimeMembro

`Time`: `id`, `nome`, `ativo`. `TimeMembro`: `timeId`, `pessoaId`, único composto.

### Jornada

| Campo | Tipo | Exemplo |
| --- | --- | --- |
| `id` | String |  |
| `nome` | String | `Semana`, `Fim de semana` |
| `timezone` | String | `America/Sao_Paulo` |
| `handoffDiaSemana` | Int | 0=domingo … 6=sábado. Semana=1, FDS=5 |
| `handoffHora` | String | `HH:mm`. Semana=`09:00`, FDS=`12:00` |
| `ativo` | Boolean |  |

### RegraCobertura

| Campo | Tipo | Nota |
| --- | --- | --- |
| `id` | String |  |
| `jornadaId` | String | FK |
| `diasSemana` | Int\[\] | 0=domingo … 6=sábado |
| `horaInicio` | String | `HH:mm` |
| `horaFim` | String | `HH:mm` |

Uma jornada tem N regras. Uma janela que atravessa dias vira várias regras.

**Semana** — uma regra: `[1,2,3,4]` das `19:00` às `23:00`.

**Fim de semana** — três regras: `[5]` `19:00`–`23:59`; `[6,0]` `00:00`–`23:59`; `[1]` `00:00`–`07:00`.

### Dupla

`id`, `timeId`, `ordem` (Int), `primarioId`, `secundarioId`, `ativo`.

Constraint: `primarioId != secundarioId`.

### JornadaRodizio

`id`, `jornadaId`, `timeId`, `offset` (Int, default 0).

O `offset` desloca a posição inicial do rodízio desta jornada em relação às outras. Com 5 duplas, `offset=2` na jornada de fim de semana impede que a mesma dupla pegue as noites de semana e o fim de semana colado. **Esse campo é a correção de um bug real do processo anterior** e precisa estar exposto na UI com explicação.

### Turno

A grade materializada. Uma linha por bloco **contínuo** de cobertura.

| Campo | Tipo | Nota |
| --- | --- | --- |
| `id` | String |  |
| `jornadaId` | String | FK |
| `duplaId` | String | FK |
| `primarioId` | String | Snapshot no momento da geração |
| `secundarioId` | String | Snapshot |
| `inicio` | DateTime | timestamptz |
| `fim` | DateTime | timestamptz |
| `cicloId` | String | Agrupa turnos gerados na mesma execução |
| `status` | Enum | `PLANEJADO` \| `EM_ANDAMENTO` \| `CONCLUIDO` |

Índice em `(inicio, fim)` e em `(jornadaId, inicio)`.

Constraint de exclusão: **não podem existir dois turnos da mesma jornada com interseção de intervalo**. Em Postgres, `EXCLUDE USING gist (jornadaId WITH =, tstzrange(inicio, fim) WITH &&)`.

`primarioId` e `secundarioId` são snapshot proposital: se a composição da dupla mudar depois, os turnos já gerados preservam quem estava escalado.

### Substituicao

| Campo | Tipo | Nota |
| --- | --- | --- |
| `id` | String |  |
| `turnoId` | String | FK |
| `papel` | Enum | `PRIMARIO` \| `SECUNDARIO` |
| `pessoaSaiuId` | String |  |
| `pessoaEntrouId` | String |  |
| `inicio` | DateTime | Pode cobrir parte do turno |
| `fim` | DateTime |  |
| `motivo` | Enum | `FERIAS` \| `TROCA` \| `FOLGA` \| `ATESTADO` \| `OUTRO` |
| `observacao` | String? |  |
| `criadoPorId` | String |  |
| `criadoEm` | DateTime |  |

**Regra central do sistema:** a substituição **nunca** altera o turno. É um registro sobreposto. Quem está de sobreaviso num instante é sempre `turno + substituições aplicadas`, resolvido em tempo de leitura.

### Feriado

`id`, `data` (Date), `nome`, `estendeTurnoAnterior` (Boolean).

Quando `estendeTurnoAnterior` é verdadeiro e o feriado cai no dia em que um turno termina, a geração estende o turno até o mesmo horário do próximo dia útil. Caso real: 12/10, segunda-feira, em que o turno de fim de semana terminaria às 07:00 sem ninguém no expediente para assumir.

### Acionamento e AcionamentoEvento

Na v1 o acionamento é **registrado manualmente** por um `ADMIN`, a partir de um botão no turno. Não há notificação, escalonamento nem ack automático — esses entram na Fase 2 e as tabelas já comportam.

`Acionamento`: `id`, `turnoId`, `origem` (Enum `MANUAL` | `API` | `SLACK`), `severidade` (Enum `P0` | `P1` | `P2` | `P3`), `titulo`, `descricao`, `abertoEm`, `reconhecidoEm` (DateTime?), `reconhecidoPorId` (String?), `encerradoEm` (DateTime?), `status` (Enum `ABERTO` | `RECONHECIDO` | `ENCERRADO`).

`AcionamentoEvento`: `id`, `acionamentoId`, `tipo` (Enum `CRIADO` | `NOTIFICADO` | `ACK` | `ESCALADO` | `ENCERRADO`), `pessoaId?`, `nivel` (Int?), `canal` (String?), `ocorridoEm`, `payload` (Json?).

O par `abertoEm` / `reconhecidoEm` é o que vai alimentar o SLA de ack e as horas acionadas na v2.

Na v1, o `ADMIN` preenche `titulo`, `severidade`, `abertoEm`, `encerradoEm` e a pessoa responsável; `origem` é sempre `MANUAL` e `status` é sempre `ENCERRADO`. `reconhecidoEm` fica nulo até a Fase 2.

### FechamentoMes

| Campo | Tipo | Nota |
| --- | --- | --- |
| `id` | String |  |
| `mes` | String | `YYYY-MM`, único |
| `status` | Enum | `ABERTO` \| `FECHADO` |
| `fechadoEm` | DateTime? |  |
| `fechadoPorId` | String? |  |

Um mês sem registro é considerado `ABERTO`. Fechar o mês trava escrita naquele período (6.9).

## 6. Regras de domínio

### 6.1 Geração da grade

A grade é **materializada**, não calculada sob demanda. Cada turno é uma linha no banco. Sem isso, a substituição não tem onde se prender e o relatório de horas não fecha.

A unidade de geração é o **mês do calendário**, acionada por um botão na tela de escala. Não há cron.

Algoritmo de `gerarEscalaDoMes(jornadaId, mes)`:

1. Buscar as duplas ativas do time ligado à jornada, ordenadas por `ordem`.
2. **Determinar a posição do rodízio a partir do último turno já gravado daquela jornada**, não do zero. O ponteiro do rodízio é persistente e atravessa meses. Se não houver turno anterior, começar na posição 0.
3. Calcular todos os handoffs cujo horário cai dentro do mês, usando `handoffDiaSemana` e `handoffHora` no timezone da jornada.
4. Para cada handoff `i`, selecionar a dupla pelo índice `(posicaoAtual + i + offset) % totalDeDuplasAtivas`, onde `offset` vem de `JornadaRodizio`.
5. Expandir as `RegraCobertura` da jornada dentro da semana que começa naquele handoff.
6. **Unir regras contíguas num único turno.** Sexta 19:00 → sábado → domingo → segunda 07:00 é **um** turno, não três. Duas regras são contíguas quando o fim de uma encosta no início da outra (`23:59` seguido de `00:00` do dia seguinte conta como contínuo).
7. Aplicar extensão por feriado (6.5).
8. Gravar os turnos com `cicloId = "<jornadaId>:<mes>"`.

### Regra de borda do mês

**Um turno pertence ao mês em que COMEÇA.** Um turno de fim de semana que começa sexta 28/11 às 19:00 e termina segunda 01/12 às 07:00 é gerado junto com novembro e simplesmente se estende para dezembro. A geração de dezembro começa no handoff seguinte.

Isso mantém a geração simples e sem turno órfão. O relatório de horas resolve o atravessamento recortando proporcionalmente (6.8) — por isso a grade pode ignorar a borda e o relatório não.

**Idempotência:** gerar o mesmo mês duas vezes não duplica. Se já existir turno sobreposto da mesma jornada no período, a operação retorna `409` com a lista de conflitos e **não grava nada**. Nunca sobrescrever.

**Mês fechado:** se o mês já foi fechado (6.9), a geração é recusada com `423`.

### 6.2 Fuso horário

Gravar sempre em `timestamptz` (UTC). Converter para o timezone da jornada apenas nas bordas de entrada e saída.

O Brasil não tem horário de verão hoje, mas **não assuma offset fixo de -03:00**. Usar Luxon ou `date-fns-tz` para toda conversão. Aritmética manual de horas é proibida — é o erro clássico que só aparece se a regra mudar.

`23:59` como fim de regra é intencional para fechar o dia. Ao unir regras contíguas, tratar `23:59` seguido de `00:00` do dia seguinte como contínuo.

### 6.3 Quem está de sobreaviso agora

```
resolverCobertura(instante, jornadaId?) → { primario, secundario, turno } | null
```

1. Buscar o turno cujo intervalo contém o instante.
2. Aplicar as substituições daquele turno cujo intervalo também contém o instante, trocando `primario` ou `secundario` conforme o `papel`.
3. Devolver o resultado.

Se nenhum turno cobrir o instante, devolver `{ cobertura: null }` **explicitamente**. Nunca devolver o turno mais próximo — a janela descoberta entre 23:00 e 07:00 em dias de semana é uma decisão do negócio e precisa aparecer como tal.

### 6.4 Substituição

- A substituição precisa estar contida no intervalo do turno.
- Pode cobrir o turno inteiro ou apenas parte dele.
- Várias substituições podem existir no mesmo turno, desde que não se sobreponham **para o mesmo papel**.
- `pessoaSaiuId` deve ser quem está efetivamente escalado naquele papel e naquele intervalo, considerando substituições anteriores.
- `pessoaEntrouId` não pode já estar escalada em outro turno sobreposto.

### 6.5 Feriados

Na geração, se o turno termina em uma data marcada como feriado com `estendeTurnoAnterior = true`, estender o `fim` até o mesmo horário do próximo dia não feriado.

Caso real: 12/10/2026 é segunda-feira e feriado. O turno de fim de semana terminaria às 07:00 sem ninguém no expediente para assumir, e passa a terminar terça 13/10 às 07:00.

### 6.6 Validações que bloqueiam o salvamento

| # | Regra | Erro |
| --- | --- | --- |
| V1 | Pessoa não pode ser primário e secundário da mesma dupla | `422` |
| V2 | Pessoa não pode estar em dois turnos sobrepostos, nem via substituição | `409` |
| V3 | Substituição precisa estar dentro do intervalo do turno | `422` |
| V4 | Duas substituições do mesmo papel no mesmo turno não podem se sobrepor | `409` |
| V5 | Turno não pode se sobrepor a outro da mesma jornada | `409` (constraint no banco) |
| V6 | `horaFim` posterior a `horaInicio` na mesma regra | `422` |

### 6.7 Avisos que não bloqueiam

- Ao gerar ciclo, avisar quando a mesma dupla aparecer em turnos de **jornadas diferentes** a menos de 24h de distância. É o bug dos sete dias corridos: deve ser visível, mas o gestor pode querer assim.
- Avisar quando um período do mês não tiver nenhum turno cobrindo, na tela de escala.

### 6.8 Cálculo de horas

Para uma pessoa e um mês:

```
horasEspera = Σ (intervalos em que a pessoa esteve efetivamente escalada)

  = Σ turnos em que é primário ou secundário
  − Σ períodos substituídos para fora (ela saiu)
  + Σ períodos substituídos para dentro (ela entrou)
```

Recortar os intervalos nas bordas do mês: um turno que começa 30/11 e termina 02/12 contribui apenas com a parte dentro de cada mês.

`horasAcionado` é **0 na v1**, mas o campo existe no retorno.

`horasAcionado` na v1 vem dos acionamentos registrados manualmente: soma de `encerradoEm − abertoEm` dos acionamentos atribuídos àquela pessoa no mês. Também recortado nas bordas do mês.

> **Regra inegociável:** `horasEspera` e `horasAcionado` são campos separados e **nunca somados num total único**. Hora de espera e hora efetivamente trabalhada têm tratamento contratual diferente — se o sistema entregar um número só, o relatório que vai para o cooperado e para o PJ sai errado.

### 6.9 Fechamento do mês

Um `ADMIN` fecha o mês na tela de horas. Enquanto `FECHADO`:

- Substituição que toque o período é recusada com `423` (criar, editar ou excluir).
- Acionamento com `abertoEm` dentro do período é recusado com `423`.
- Geração de escala para aquele mês é recusada com `423`.
- A exportação continua funcionando normalmente.

Reabrir também é só do `ADMIN`, e grava quem reabriu. Fechar um mês **não** congela os números numa tabela — o relatório segue sendo calculado; o que o fechamento faz é impedir que os insumos mudem.

Um turno que atravessa a virada (28/11 a 01/12) tem a parte de novembro travada e a de dezembro livre, porque o recorte é por mês.

## 7. Contrato da API

Todas as rotas sob `/api`. Autenticação por sessão NextAuth. Rotas marcadas `ADMIN` devolvem `403` para `MEMBER`.

### Pessoas

| Método | Rota | Papel | Nota |
| --- | --- | --- | --- |
| GET | `/api/pessoas` | ambos | `MEMBER` recebe só `id`, `nome`, `email` |
| POST | `/api/pessoas` | ADMIN |  |
| PATCH | `/api/pessoas/:id` | ADMIN |  |
| DELETE | — | — | Não existe. Desativar via PATCH |

### Jornadas, times, duplas

CRUD padrão em `/api/jornadas`, `/api/jornadas/:id/regras`, `/api/times`, `/api/times/:id/membros`, `/api/duplas`, `/api/jornadas/:id/rodizio`. Todos `ADMIN` para escrita, ambos para leitura.

### Ciclos

```
POST /api/escala/gerar                              [ADMIN]
{ "jornadaId": "...", "mes": "2026-12" }

201 → { "cicloId": "...", "turnos": [...], "avisos": [...] }
409 → { "erro": "conflito_de_turnos", "conflitos": [
         { "turnoExistenteId": "...", "inicio": "...", "fim": "..." } ] }
423 → { "erro": "mes_fechado", "mes": "2026-12" }
```

O corpo do `409` precisa listar os conflitos — é o que permite ao gestor entender o que já existe sem abrir o banco.

```
GET /api/escala/preview?jornadaId=&mes=2026-12      [ADMIN]
200 → os turnos que SERIAM criados, sem gravar nada
```

O preview é importante na UI: o gestor confere o rodízio antes de materializar. A resposta precisa incluir a dupla de cada turno e um aviso quando a mesma dupla aparecer em jornadas diferentes a menos de 24h.

### Escala

```
GET /api/escala?de=2026-11-01&ate=2026-11-30&jornadaId=   [ambos]
200 → [ { id, jornada: {id, nome}, inicio, fim,
          primario: {id, nome}, secundario: {id, nome},
          substituicoes: [...], status } ]
```

A resposta já entrega os turnos **com as substituições aplicadas** nos campos `primario` e `secundario`, e a lista bruta em `substituicoes` para quem quiser ver o histórico.

```
GET /api/plantao/agora?jornadaId=            [ambos]
200 → { cobertura: { primario, secundario, turno } }
200 → { cobertura: null }      ← fora de janela de sobreaviso
```

### Substituições

```
POST /api/substituicoes                      [ADMIN]
{ turnoId, papel, pessoaSaiuId, pessoaEntrouId,
  inicio, fim, motivo, observacao? }

201 → a substituição criada
409 → { "erro": "pessoa_ja_escalada", "turnoConflitanteId": "..." }
422 → { "erro": "fora_do_intervalo_do_turno" }

GET  /api/substituicoes?mes=2026-11           [ADMIN]
DELETE /api/substituicoes/:id                 [ADMIN]
```

```
GET /api/substituicoes/impacto?turnoId=&papel=&pessoaSaiuId=
    &pessoaEntrouId=&inicio=&fim=             [ADMIN]
200 → { saiu:   { pessoaId, horasAntes, horasDepois },
        entrou: { pessoaId, horasAntes, horasDepois } }
```

Esse endpoint alimenta a prévia de impacto na tela de substituição, antes de confirmar.

### Horas

```
GET /api/horas?mes=2026-11                   [ADMIN]
200 → { mes: "2026-11",
        porRegime: {
          COOPERADO: [ { pessoaId, nome, email, regime,
                         horasEspera: 76.5, horasAcionado: 0 } ],
          PJ: [...], CLT: [...] },
        totais: { COOPERADO: { horasEspera, horasAcionado }, ... } }

GET /api/horas/export?mes=2026-11&formato=csv   [ADMIN]
200 → text/csv
```

Colunas do CSV: `nome,email,regime,mes,horas_espera,horas_acionado`. Decimal com ponto, duas casas.

### Feriados

CRUD em `/api/feriados`, `ADMIN`.

### Acionamentos (registro manual na v1)

```
POST /api/acionamentos                       [ADMIN]
{ turnoId, pessoaId, severidade, titulo, descricao?,
  abertoEm, encerradoEm }

201 → o acionamento criado, com origem MANUAL e status ENCERRADO
422 → { "erro": "fora_do_intervalo_do_turno" }
423 → { "erro": "mes_fechado" }

GET    /api/acionamentos?mes=2026-11          [ADMIN]
PATCH  /api/acionamentos/:id                  [ADMIN]
DELETE /api/acionamentos/:id                  [ADMIN]
```

`pessoaId` precisa ser o primário ou o secundário efetivo do turno no instante de `abertoEm`, já com as substituições aplicadas.

### Fechamento de mês

```
GET  /api/fechamentos/:mes                   [ADMIN]
200 → { mes, status, fechadoEm, fechadoPor }

POST /api/fechamentos/:mes/fechar            [ADMIN]
POST /api/fechamentos/:mes/reabrir           [ADMIN]
```

Enquanto `FECHADO`, as rotas de substituição, acionamento e geração de escala que tocam o período devolvem `423`.

### Erros

Formato uniforme: `{ "erro": "<slug_em_snake_case>", ...contexto }`. Nunca devolver stack trace. Códigos usados: `400`, `401`, `403`, `404`, `409`, `422`, `500`.

## 8. Telas

As telas foram prototipadas em um canvas de design que acompanha este PRD. O agente deve seguir o comportamento descrito aqui e o visual da seção 9.

Todas as telas compartilham um menu lateral fixo com dois grupos: **Operação** (Escala, Substituições, Fechamento de horas) e **Configuração** (Jornadas, Times e duplas, Pessoas). Itens de `ADMIN` ficam ocultos para `MEMBER`.

### 8.1 `/escala` — calendário

Tela inicial. Calendário mensal com navegação de mês.

- Cada turno aparece como um bloco colorido no dia, com a faixa de horário e o nome da dupla. Cores diferentes por jornada (ver 9.3).
- Um turno que atravessa vários dias aparece em cada dia que ocupa, com o rótulo do recorte daquele dia (`a partir das 19h`, `dia inteiro`, `até 7h`).
- Card **de sobreaviso agora**: primário, secundário, jornada e quando termina. Se `cobertura` for `null`, mostrar "fora de janela de sobreaviso" em vez de esconder o card.
- Dia sem turno dentro de um período esperado aparece destacado como pendência (borda tracejada vermelha, texto "sem dupla").
- Dois indicadores: acionamentos no mês contra a meta de ≤ 2 por turno, e percentual de cobertura.
- Botão **Gerar escala do mês**: abre o preview do mês visível, com a lista de turnos que serão criados e os avisos de colisão entre jornadas. Confirmar grava. Se o mês já tiver turnos, o preview mostra o conflito e o botão de confirmar fica desabilitado.
- Botão **Substituir alguém**.
- Clicar num turno abre um painel lateral com os detalhes, o histórico de substituições e o botão **Registrar acionamento**.
- Se o mês estiver fechado, uma faixa no topo informa e os botões de ação ficam desabilitados.
- Para `MEMBER`: calendário e card de plantão, sem botões de ação e sem painel de acionamento.

### 8.2 `/jornadas` — cadastro

Lista as jornadas e permite criar e editar.

Formulário: nome, timezone, handoff (dia da semana + hora), e uma lista editável de regras de cobertura. Cada regra é uma linha com seleção múltipla de dias e dois campos de hora.

**Calcular e exibir em tempo real** o total de horas por turno a partir das regras. É a validação visual mais rápida de que a jornada está certa: Semana dá 16h, Fim de semana dá 60h.

Mostrar também uma prévia textual da cobertura resultante ("seg, ter, qua, qui das 19:00 às 23:00").

### 8.3 `/times` — times e duplas

- CRUD de time e de membros.
- Duplas com primário e secundário, em lista reordenável por arrastar. A ordem é o rodízio.
- Por jornada, um campo de `offset` com texto explicando o efeito: *"desloca a posição inicial do rodízio. Com 5 duplas, offset 2 impede que a mesma dupla pegue as noites de semana e o fim de semana seguinte."*
- Ao salvar, mostrar uma prévia das próximas 5 rodadas de cada jornada lado a lado, para o gestor conferir que não há colisão.

### 8.4 `/pessoas` — cadastro

Somente `ADMIN`. Tabela com nome, email, telefone, regime, papel e status.

- Telefone com máscara e validação E.164.
- Regime como select dos três valores.
- Botão de ativar e desativar em vez de excluir.
- Pessoa que já aparece em algum turno não pode ser excluída — o botão nem existe.

### 8.5 `/substituicoes`

Formulário em etapas na mesma tela:

1. Escolher o turno (busca por data ou seleção a partir do calendário).
2. Escolher o papel: primário ou secundário.
3. O sistema mostra quem está escalado naquele papel.
4. Escolher quem entra, o intervalo e o motivo.
5. **Antes de confirmar**, mostrar o impacto em horas nos dois lados: quantas horas cada um tinha no mês e quantas passa a ter.

Abaixo, a lista do histórico de substituições do mês, com quem registrou e quando.

### 8.6 `/horas` — fechamento

Somente `ADMIN`. Seletor de mês.

- Tabela agrupada por regime (Cooperado, PJ, CLT), com subtotal por grupo.
- Colunas: nome, email, turnos, horas de espera, horas acionadas.
- **As duas colunas de horas nunca são somadas numa terceira.** Se o agente adicionar uma coluna "total", está errado.
- Botão de exportar CSV.
- Estado do mês: **Aberto** ou **Fechado**, com data e quem fechou.
- Botão **Fechar mês**, com confirmação explicando o que trava: substituições, acionamentos e geração de escala do período. Mês fechado mostra **Reabrir mês**.
- Exportação continua disponível com o mês fechado.

### 8.6.1 Registro de acionamento

Painel aberto a partir de um turno, no calendário ou na tela de horas.

Campos: severidade (P0 a P3), título, descrição opcional, início, fim e a pessoa responsável — o seletor traz o primário e o secundário efetivos daquele turno, já com substituições aplicadas, com o primário pré-selecionado.

Ao salvar, mostrar as horas calculadas (`fim − início`) para conferência. Listar os acionamentos já registrados no turno, com opção de editar e excluir enquanto o mês estiver aberto.

### 8.7 Estados vazios e de erro

- Sem jornada cadastrada: a tela de escala orienta a criar uma jornada primeiro, com link.
- Sem dupla ativa: o botão de gerar ciclo fica desabilitado com explicação.
- Conflito ao gerar ciclo: listar os turnos conflitantes com data e hora, não só uma mensagem genérica.
- Erro de rede: manter o que o usuário digitou.

## 9. Design system

Baseado no design system da Appmax: tema escuro, sóbrio, cor semântica só quando carrega significado.

### 9.1 Tokens

```css
:root {
  /* base */
  --c-black: #000000;
  --c-white: #ffffff;
  --c-deep-navy: #0a0320;   /* texto sobre botão branco */

  /* acento de marca — NUNCA em botão */
  --c-purple: #9b6afa;
  --c-purple-soft: #c8afff;

  /* semântico */
  --c-green: #2eb376;   /* sucesso, ativo */
  --c-red: #ef4444;     /* erro, pendência crítica */
  --c-amber: #f59e0b;   /* atenção, jornada de fim de semana */
  --c-info: #60a5fa;    /* jornada de semana */

  /* superfícies — branco transparente sobre #000 */
  --surface-04: rgba(255,255,255,.04);   /* card padrão */
  --surface-06: rgba(255,255,255,.06);
  --surface-08: rgba(255,255,255,.08);   /* item ativo */

  /* bordas — SEMPRE 0.5px solid */
  --border-08: rgba(255,255,255,.08);
  --border-12: rgba(255,255,255,.12);
  --border-20: rgba(255,255,255,.20);    /* botão secundário */

  /* texto */
  --text-primary: #ffffff;
  --text-secondary: rgba(255,255,255,.65);
  --text-tertiary: rgba(255,255,255,.45);

  /* raios */
  --r-sm: 8px;    --r-md: 16px;    --r-lg: 24px;    --r-pill: 9999px;

  /* espaçamento — escala de 8 */
  --sp-1: 8px; --sp-2: 16px; --sp-3: 24px; --sp-4: 32px; --sp-5: 40px;
}
```

### 9.2 Tipografia

Inter, família única. Escala restrita: **12 / 14 / 16 / 24 / 32**. Pesos 300 (display), 400, 500, 600.

- 32px peso 300, letter-spacing -1px → números grandes (indicadores)
- 24px peso 600 → título de tela
- 16px peso 600 → título de seção
- 16px peso 400/500 → corpo
- 14px peso 400 → listas densas, tabelas
- 12px peso 500, uppercase, letter-spacing .5px → rótulos de seção

### 9.3 Cor por jornada

| Jornada | Cor | Uso |
| --- | --- | --- |
| Semana | `--c-info` #60a5fa | Fundo `rgba(96,165,250,.14)`, borda esquerda 2px sólida |
| Fim de semana | `--c-amber` #f59e0b | Fundo `rgba(245,158,11,.14)`, borda esquerda 2px sólida |
| Sem dupla | `--c-red` #ef4444 | Fundo `rgba(239,68,68,.12)`, borda tracejada |

As jornadas precisam se distinguir **por luminosidade além do matiz**, não só pela cor. Azul e âmbar atendem; evitar par vermelho/verde.

### 9.4 Componentes

- **Card**: `--surface-04`, borda `0.5px solid --border-08`, raio 16px, padding 20px.
- **Botão primário**: fundo branco, texto `--c-deep-navy`, peso 600, altura 40px, raio 16px.
- **Botão secundário**: fundo transparente, borda `0.5px solid --border-20`, texto branco.
- **Roxo nunca em botão.** Só como acento: item de menu ativo, marcador de "hoje", glow `0 0 20px rgba(155,106,250,.25)`.
- **Ícones**: Lucide, stroke 1.5–1.8, `currentColor`, cantos arredondados, 16–20px. **Nunca emoji.**
- **Tabela**: linhas separadas por `0.5px solid rgba(255,255,255,.05)`, sem zebra.

### 9.5 Conteúdo

- Português do Brasil, direto e sem exclamação.
- Sentence case em títulos e corpo. UPPERCASE só em rótulos de 12px.
- Horas no formato `76,5 h` na UI (vírgula decimal) e `76.50` no CSV (ponto).
- Datas em `dd/MM`, com ano quando sair do mês corrente.

### 9.6 Acessibilidade

- Contraste mínimo 4.5:1 em texto. `rgba(255,255,255,.45)` sobre preto passa; não descer disso em texto pequeno.
- Elementos clicáveis são `<button>` ou `<a href>` reais. Nunca `onClick` em `div` ou `span`.
- `aria-label` em botão só de ícone. SVG decorativo com `aria-hidden="true"`.
- Alvo de toque mínimo 44px.
- Foco visível em todos os controles.
- Nenhuma informação transmitida só por cor: o bloco da jornada também carrega texto de horário.

## 10. Fases de entrega

### Fase 1 — grade e horas (este PRD)

Ordem sugerida de implementação:

Cadastros, geração da grade por mês, substituições, registro manual de acionamento, fechamento de mês e relatório de horas.

Ordem sugerida de implementação:

1. Schema Prisma + migrations + seed
2. Auth e guards de papel
3. `/lib/domain`: expansão de regras, união de contíguos, geração do mês, resolução de cobertura e soma de horas — com testes, antes de qualquer UI
4. CRUD de pessoas, jornadas, times e duplas
5. `POST /api/escala/gerar` e `GET /api/escala/preview`
6. Tela `/escala` com o botão Gerar escala do mês
7. Substituições e resolução de cobertura
8. Registro manual de acionamento
9. Relatório de horas, fechamento de mês e exportação

O item 3 antes do 4 é proposital: a lógica de expansão é onde está o risco, e ela não depende de UI nem de banco.

### Fase 2 — acionamento e ack

Não implementar agora. O modelo de dados já comporta.

Escopo previsto:

- Abertura de acionamento (manual na UI, por API e, depois, a partir de um canal de Slack)
- Linha de escalonamento configurável: nível, alvo, tempo de espera
- Notificação por ligação e SMS via provedor externo
- Ack pelo teclado da ligação ou por link
- Escalonamento automático quando o nível não confirma no prazo
- `horasAcionado` passa a ser calculado a partir de `abertoEm` e `encerradoEm`

O registro manual de acionamento da Fase 1 é a ponte: ele alimenta `horasAcionado` enquanto a notificação automática não existe. Na Fase 2, a mesma tabela passa a ser preenchida pelo fluxo de alerta, e o registro manual vira exceção em vez de regra.

### Fase 3 — possibilidades

- Múltiplos times com escalas independentes e secundário cruzado entre times
- Métricas de saúde da escala: acionamentos por turno, taxa de ack no SLA, percentual escalado para o nível 2
- Integração com o controle de férias para bloquear escalação automática de quem está fora

## 11. Testes, seed e critérios de aceite

### 11.1 Seed obrigatório

O seed carrega o cenário real do time, que é o melhor caso de teste disponível.

**Jornadas**

| Nome | Handoff | Regras |
| --- | --- | --- |
| Semana | segunda 09:00 | `[1,2,3,4]` 19:00–23:00 |
| Fim de semana | sexta 12:00 | `[5]` 19:00–23:59; `[6,0]` 00:00–23:59; `[1]` 00:00–07:00 |

**Duplas** (ordem do rodízio)

| # | Primário | Secundário |
| --- | --- | --- |
| 1 | Eduardo Tonel | Eduardo Raghi |
| 2 | Steve | Gustavo |
| 3 | Lucas Eichner | Denyson |
| 4 | Vinícius | Otávio |
| 5 | Carlos Henrique | Rafael |

**Rodízio:** `offset = 0` na jornada Semana, `offset = 2` na jornada Fim de semana.

**Feriado:** 12/10/2026, Nossa Senhora Aparecida, `estendeTurnoAnterior = true`.

Os regimes no seed podem ser fictícios e distribuídos entre os três valores — o que importa é exercitar o agrupamento.

### 11.2 Testes obrigatórios

| # | Teste | O que verifica |
| --- | --- | --- |
| T1 | Expansão da jornada Semana | 4 turnos de 4h por ciclo, nos dias certos |
| T2 | Expansão da jornada Fim de semana | **1 turno** de 60h, não 3. Sexta 19:00 até segunda 07:00 contínuo |
| T3 | Geração de 5 ciclos | Cada dupla aparece exatamente uma vez por jornada |
| T4 | Defasagem com `offset = 2` | Nenhuma dupla pega noites de semana e o fim de semana da mesma semana ou da seguinte |
| T5 | Idempotência | Gerar o mesmo mês duas vezes devolve 409 e não cria turno |
| T6 | `plantao/agora` em janela coberta | Devolve a dupla correta |
| T7 | `plantao/agora` às 03:00 de uma quarta | Devolve `cobertura: null` |
| T8 | `plantao/agora` com substituição ativa | Devolve quem entrou, não quem saiu |
| T9 | Substituição parcial | Turno de 60h com substituição de 12h: quem saiu perde 12h, quem entrou ganha 12h |
| T10 | Horas com turno atravessando o mês | Turno de 30/11 a 02/12 contribui proporcionalmente para cada mês |
| T11 | Feriado com extensão | Turno que termina em 12/10 passa a terminar em 13/10 às 07:00 |
| T12 | V2 — pessoa em dois turnos sobrepostos | Bloqueia com 409 |
| T13 | Serializer de `MEMBER` | `GET /api/pessoas` não retorna `telefone` nem `regime` |
| T14 | Soma de horas do mês | Bate com a soma manual dos turnos do seed |
| T15 | Gerar dezembro depois de novembro | O rodízio continua de onde parou, não reinicia na dupla 1 |
| T16 | Turno de 28/11 a 01/12 | Gerado com novembro; dezembro começa no handoff seguinte, sem turno órfão nem duplicado |
| T17 | Mês fechado | Substituição, acionamento e geração no período devolvem 423; exportação segue funcionando |
| T18 | Acionamento manual | Entra em `horasAcionado` da pessoa certa e não contamina `horasEspera` |

T2, T4, T9 e T15 são os que cobrem os erros que de fato aconteceram no processo manual. Se algum falhar, o sistema não resolve o problema que motivou sua existência.

### 11.3 Critérios de aceite

- `npm run test` verde com os 14 testes.
- `npm run seed` popula o cenário acima sem erro.
- Gerar 5 ciclos de cada jornada a partir de 07/12/2026 produz uma grade sem sobreposição e sem dupla repetida em semanas coladas.
- `/escala` mostra dezembro corretamente, com as duas jornadas distinguíveis.
- `/horas?mes=2026-12` agrupa por regime e exporta CSV legível.
- Um usuário `MEMBER` logado não consegue abrir `/pessoas` nem `/horas`, e a API devolve 403.

## 12. Prompt para o agente

Colar no agente de implementação junto com o link deste PRD.

```
Você vai implementar a Fase 1 do Sistema de Sobreaviso da Appmax.

O PRD completo está anexado. Leia-o inteiro antes de escrever código.
Ele é a fonte de verdade: onde este prompt e o PRD divergirem, vale o PRD.

## Stack
Next.js (App Router) + TypeScript, Postgres com Prisma, Tailwind,
NextAuth com Google, Vitest, deploy na Vercel.
Datas sempre com Luxon ou date-fns-tz — nunca aritmética manual de offset.

## Escopo
Cadastros, geração da grade por mês, substituições, registro manual de
acionamento, fechamento de mês e relatório de horas.
FICA DE FORA: notificação por telefone/SMS, ack e escalonamento automático.
As tabelas Acionamento e AcionamentoEvento já nascem no formato final.

## Ordem de trabalho — siga nesta sequência
1. Schema Prisma completo (PRD seção 5) + migrations + seed (seção 11.1)
2. Auth, guards de papel e serializers por permissão (seção 3)
3. /lib/domain: funções PURAS, sem I/O, para expansão de regras em turnos,
   união de blocos contíguos, geração do mês, resolução de cobertura e
   soma de horas. Escreva os testes T1 a T11 e T15/T16 AQUI, antes da UI.
4. CRUD de pessoas, jornadas, regras, times, duplas, rodízio
5. POST /api/escala/gerar e GET /api/escala/preview
6. Tela /escala com o botão Gerar escala do mês
7. Substituições (API + tela), incluindo o endpoint de impacto em horas
8. Registro manual de acionamento
9. Relatório de horas, fechamento de mês e exportação CSV

Não pule o passo 3. A expansão de regras é onde está todo o risco do
projeto e ela não depende de UI nem de banco.

## As sete regras que não podem ser violadas

1. A grade é MATERIALIZADA. Cada turno é uma linha no banco, não um
   cálculo em tempo de leitura.

2. Regras contíguas viram UM turno. A jornada de fim de semana tem três
   RegraCobertura (sexta 19:00-23:59, sáb/dom 00:00-23:59, segunda
   00:00-07:00) e precisa gerar UM único turno de 60h, de sexta 19:00 a
   segunda 07:00. Se gerar três turnos, está errado.

3. A unidade de geração é o MÊS DO CALENDÁRIO, acionada por botão.
   Não existe cron. Um turno pertence ao mês em que COMEÇA: um turno que
   começa 28/11 e termina 01/12 é gerado com novembro e se estende.

4. O ponteiro do rodízio é PERSISTENTE e atravessa meses. Ao gerar
   dezembro, continue de onde novembro parou. Nunca reinicie na dupla 1.

5. Substituição NUNCA altera o turno. É um registro sobreposto. Quem está
   de sobreaviso num instante é sempre turno + substituições aplicadas,
   resolvido na leitura. Isso preserva o histórico e é o que faz o
   relatório de horas fechar.

6. horasEspera e horasAcionado são campos SEPARADOS e nunca somados num
   total único. Hora de espera e hora trabalhada têm tratamento contratual
   diferente. Não crie coluna total.

7. Quando nenhum turno cobre o instante consultado, devolva
   { cobertura: null } explicitamente. Nunca devolva o turno mais próximo.
   A janela descoberta entre 23:00 e 07:00 em dias de semana é uma decisão
   do negócio e precisa aparecer como tal.

## Permissões
Dois papéis: ADMIN e MEMBER, editáveis no cadastro de pessoas.
MEMBER só enxerga a escala e quem está de sobreaviso. Telefone e regime
não aparecem para MEMBER nem na UI nem na API — a restrição é aplicada na
camada de serviço, não só no componente.

## Fechamento de mês
ADMIN fecha e reabre. Com o mês FECHADO, substituição, acionamento e
geração de escala que toquem o período devolvem 423. A exportação continua
funcionando. Fechar não congela números numa tabela: impede que os insumos
mudem.

## Visual
Siga a seção 9 do PRD. Tema escuro sobre #000, Inter, bordas de 0.5px,
raio 16px, roxo #9b6afa só como acento e nunca em botão, ícones Lucide,
nunca emoji. Jornada Semana em azul #60a5fa, Fim de semana em âmbar
#f59e0b, período sem dupla em vermelho tracejado.

## Entregáveis
- Schema Prisma + migrations
- Seed com o cenário real do time (PRD 11.1)
- Os 18 testes da seção 11.2, passando
- README com variáveis de ambiente e passo de deploy na Vercel
- Um CHANGELOG curto do que foi implementado e do que ficou de fora

## Como trabalhar
Trabalhe em etapas e pare ao fim de cada uma das 9 da ordem de trabalho
para eu revisar. Não avance sem meu ok. Se encontrar ambiguidade no PRD,
pergunte em vez de decidir sozinho — exceto nas sete regras acima, que
não admitem interpretação.
```

## 13. Decisões em aberto

Decisões tomadas em 03/11/2026. As seções 5 a 12 já refletem todas elas.

| # | Questão | Decisão |
| --- | --- | --- |
| D1 | Cron ou sob demanda? | **Sob demanda, por mês fechado.** Botão "Gerar escala do mês" na tela de escala. A unidade de geração é o mês do calendário, não um número de ciclos |
| D2 | `MEMBER` registra a própria troca? | **Não.** Toda substituição passa por `ADMIN` na v1 |
| D3 | Mês de horas pode ser fechado e travado? | **Sim.** Fechar o mês trava substituições e acionamentos daquele período. Só `ADMIN` fecha e só `ADMIN` reabre |
| D4 | Horas acionadas entram manualmente na v1? | **Sim.** Botão "Registrar acionamento" no turno, com início, fim e severidade. Entra no escopo da Fase 1 |
| D5 | Integra com o controle de férias? | **Não.** Fora de escopo |
| D6 | Quem são os `ADMIN`? | Apenas Lucas Wuerdig no início. O papel é editável no cadastro de pessoas, então a lista cresce sem deploy |

### Pendências fora do sistema

Esses itens não são de engenharia, mas determinam se o sistema serve ao propósito:

- **Modelo de contrapartida do sobreaviso** precisa estar definido com People e Jurídico. O sistema entrega horas; alguém precisa dizer como elas viram pagamento ou compensação.
- **A janela descoberta entre 23:00 e 07:00 em dias de semana** é risco aceito. Vale estar escrito no aditivo, com o nome de quem aceitou.
- **Quem recebe o relatório mensal** e em que formato — confirmar com a área administrativa antes de fechar o CSV.
