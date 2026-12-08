# 003 — Escalonamento manual enquanto o projeto está no plano Hobby

Data: 08/12/2026 · Referência: [002 — Fase 2](../002-fase2-acionamento-escalonamento/prd.md)

## Pedido

Subir a Fase 2 para testes com menos crons e ter um botão na aplicação para rodar a rotina de escalonamento por enquanto.

## Motivo

O deploy da Fase 2 falhou na Vercel: o plano Hobby só aceita cron diário, e o escalonamento estava agendado a cada minuto (`* * * * *`). A migração para o Pro ainda não foi decidida.

## O que muda

- `vercel.json`: o cron `/api/cron/escalonamento` passa a rodar uma vez por dia (`0 12 * * *`, 9h em Brasília), só para o build ser aceito.
- `POST /api/escalonamento/rodar`: rota nova, só para ADMIN, que roda o mesmo `tick()` do cron.
- Tela `/abrir`: para ADMIN, um bloco "Escalonamento manual (teste)" com o botão que chama essa rota e mostra quantos chamados foram escalados.

## Limite conhecido

Sem o cron por minuto, a regra "sem ack em 10 minutos, aciona o próximo nível" não é automática: alguém precisa apertar o botão. Isso serve para teste e **não atende o go-live**. Antes de usar em plantão real, voltar o cron para `* * * * *` (plano Pro) ou usar um agendador externo, e decidir se o botão continua.
