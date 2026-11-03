# Changelog

## v1 (Fase 1) — 2026-11-03

### Implementado

- **Schema Prisma + migration inicial**: Pessoa, Time, TimeMembro, Jornada, RegraCobertura, Dupla, JornadaRodizio, Turno, Substituicao, Feriado, Acionamento, AcionamentoEvento, FechamentoMes. Timestamps em `timestamptz` (UTC), ids em `cuid`, constraint de exclusão GiST contra turnos sobrepostos da mesma jornada.
- **Seed** com o cenário real do time (PRD 11.1): duas jornadas (Semana e Fim de semana), cinco duplas, `offset = 2` no rodízio de fim de semana, feriado de 12/10/2026 com extensão de turno.
- **Auth**: NextAuth + Google restrito ao domínio corporativo. Primeiro acesso cria `MEMBER` inativa. Guards de papel e serializers por permissão na camada de serviço — `MEMBER` nunca recebe telefone nem regime, nem na API.
- **`/lib/domain`** (funções puras, sem I/O): expansão de regras de cobertura em turnos, união de blocos contíguos, geração do mês com rodízio persistente e offset, extensão por feriado, resolução de cobertura com substituições aplicadas, soma de horas com recorte nas bordas do mês, validações de substituição e trava de mês fechado.
- **API completa** (PRD seção 7): CRUD de pessoas, jornadas, regras, times, membros, duplas, rodízio e feriados; `POST /api/escala/gerar` (idempotente, `409` com lista de conflitos, `423` com mês fechado) e `GET /api/escala/preview`; `GET /api/escala` com substituições aplicadas; `GET /api/plantao/agora` com `cobertura: null` explícito; substituições com endpoint de impacto em horas; acionamentos manuais; horas por regime com exportação CSV; fechamento e reabertura de mês.
- **Telas** (PRD seções 8 e 9): `/escala` (calendário mensal, card de plantão agora, preview e geração do mês, painel de turno com substituições e registro de acionamento), `/jornadas` (total de horas por turno em tempo real), `/times` (duplas reordenáveis, offset com explicação, prévia das próximas 5 rodadas), `/pessoas`, `/substituicoes` (fluxo em etapas com prévia de impacto), `/horas` (agrupado por regime, sem coluna de total, fechar/reabrir mês, exportar CSV). Tema escuro conforme o design system da seção 9.
- **Testes**: os 18 casos obrigatórios (T1–T18) mais validações V2–V4 — 32 testes passando, sem dependência de banco.

### Fora de escopo (Fase 2+)

- Notificação por telefone, SMS ou push.
- Confirmação de acionamento (ack) e escalonamento automático — as tabelas `Acionamento` e `AcionamentoEvento` já nascem no formato final para comportar isso.
- Integração com Slack.
- Cálculo de valores em reais (o sistema entrega horas).
- Multi-time com isolamento de dados (a estrutura prevê `Time`, mas a v1 opera com um time só).
