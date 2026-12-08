"use client";

// Botão de teste da tarefa 003: roda a rotina de escalonamento sob demanda,
// enquanto o cron da Vercel (plano Hobby) só roda uma vez por dia.

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { api, mensagemDeErro } from "@/lib/ui/api";

export default function RodarEscalonamento() {
  const [rodando, setRodando] = useState(false);
  const [resultado, setResultado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const rodar = async () => {
    setRodando(true);
    setErro(null);
    setResultado(null);
    try {
      const r = await api<{ processados: number }>("/api/escalonamento/rodar", { method: "POST" });
      setResultado(
        r.processados === 0
          ? "Nenhum chamado com escalonamento vencido."
          : `${r.processados} chamado(s) escalado(s) para o próximo nível.`,
      );
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setRodando(false);
    }
  };

  return (
    <section className="card flex flex-col gap-3 max-w-2xl">
      <h2 className="font-semibold">Escalonamento manual (teste)</h2>
      <p className="texto-terciario text-sm">
        Enquanto o projeto está no plano Hobby, o cron de escalonamento roda só uma vez por dia. Este
        botão faz a mesma rotina agora: escala os chamados que passaram do prazo de ack. Chamados
        dentro do prazo não são afetados.
      </p>
      <button
        type="button"
        className="btn-secondary self-start flex items-center gap-2"
        disabled={rodando}
        onClick={() => void rodar()}
      >
        <RefreshCw size={16} aria-hidden="true" />
        {rodando ? "Rodando…" : "Rodar escalonamento agora"}
      </button>
      {resultado && <p className="text-sm">{resultado}</p>}
      {erro && <p className="faixa-erro">{erro}</p>}
    </section>
  );
}
