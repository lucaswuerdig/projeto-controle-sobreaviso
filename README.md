# Sistema de Sobreaviso — Appmax

Controle de escala de sobreaviso do time de Engenharia: geração automática da grade por mês, substituições sem perda de histórico, registro manual de acionamentos, fechamento de mês e relatório de horas por pessoa e por regime de contratação.

Fase 1 do PRD. Fora de escopo nesta versão: notificação por telefone/SMS/push, ack e escalonamento automático, integração com Slack.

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

Os testes cobrem os 18 casos obrigatórios do PRD (seção 11.2) com funções puras de `/lib/domain` — não precisam de banco.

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
