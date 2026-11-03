"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api, mensagemDeErro } from "@/lib/ui/api";

interface PessoaDto {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  regime: "CLT" | "PJ" | "COOPERADO";
  papel: "ADMIN" | "MEMBER";
  ativo: boolean;
}

const E164 = /^\+[1-9]\d{7,14}$/;

export default function PessoasClient() {
  const [pessoas, setPessoas] = useState<PessoaDto[]>([]);
  const [editando, setEditando] = useState<PessoaDto | "nova" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setPessoas(await api<PessoaDto[]>("/api/pessoas"));
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const alternarAtivo = async (p: PessoaDto) => {
    setErro(null);
    try {
      await api(`/api/pessoas/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ativo: !p.ativo }),
      });
      void carregar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <h1 className="titulo-tela">Pessoas</h1>
        {!editando ? (
          <button type="button" className="btn-primary" onClick={() => setEditando("nova")}>
            <Plus size={16} aria-hidden="true" />
            Nova pessoa
          </button>
        ) : null}
      </header>

      {erro ? <p className="faixa-erro">{erro}</p> : null}

      {editando ? (
        <FormPessoa
          existente={editando === "nova" ? null : editando}
          aoCancelar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null);
            void carregar();
          }}
        />
      ) : null}

      <div className="card !p-0 overflow-x-auto">
        <table className="tabela">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Email</th>
              <th>Telefone</th>
              <th>Regime</th>
              <th>Papel</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pessoas.map((p) => (
              <tr key={p.id}>
                <td>{p.nome}</td>
                <td className="texto-secundario">{p.email}</td>
                <td className="texto-secundario">{p.telefone ?? "—"}</td>
                <td>{p.regime}</td>
                <td>{p.papel === "ADMIN" ? "Administrador" : "Membro"}</td>
                <td>
                  <span className={`badge ${p.ativo ? "badge-verde" : ""}`}>
                    {p.ativo ? "ativa" : "inativa"}
                  </span>
                </td>
                <td>
                  <span className="flex gap-2 justify-end">
                    <button type="button" className="btn-secondary !h-8 text-xs" onClick={() => setEditando(p)}>
                      Editar
                    </button>
                    <button
                      type="button"
                      className="btn-secondary !h-8 text-xs"
                      onClick={() => void alternarAtivo(p)}
                    >
                      {p.ativo ? "Desativar" : "Ativar"}
                    </button>
                  </span>
                </td>
              </tr>
            ))}
            {pessoas.length === 0 ? (
              <tr>
                <td colSpan={7} className="texto-terciario text-center py-6">
                  Nenhuma pessoa cadastrada.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="texto-terciario text-sm">
        Pessoa nunca é excluída — quem já aparece em turnos passados precisa continuar no histórico
        e no relatório de horas. Use ativar e desativar.
      </p>
    </div>
  );
}

function FormPessoa({
  existente,
  aoCancelar,
  aoSalvar,
}: {
  existente: PessoaDto | null;
  aoCancelar: () => void;
  aoSalvar: () => void;
}) {
  const [nome, setNome] = useState(existente?.nome ?? "");
  const [email, setEmail] = useState(existente?.email ?? "");
  const [telefone, setTelefone] = useState(existente?.telefone ?? "");
  const [regime, setRegime] = useState(existente?.regime ?? "CLT");
  const [papel, setPapel] = useState(existente?.papel ?? "MEMBER");
  const [ativo, setAtivo] = useState(existente?.ativo ?? true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const telefoneInvalido = telefone !== "" && !E164.test(telefone);

  const salvar = async () => {
    setErro(null);
    if (!nome || (!existente && !email)) {
      setErro("Nome e email são obrigatórios.");
      return;
    }
    if (telefoneInvalido) {
      setErro("Telefone deve estar no formato E.164, ex.: +5551999998888.");
      return;
    }
    setSalvando(true);
    try {
      const corpo = {
        nome,
        telefone: telefone || null,
        regime,
        papel,
        ativo,
        ...(existente ? {} : { email }),
      };
      if (existente) {
        await api(`/api/pessoas/${existente.id}`, { method: "PATCH", body: JSON.stringify(corpo) });
      } else {
        await api("/api/pessoas", { method: "POST", body: JSON.stringify(corpo) });
      }
      aoSalvar();
    } catch (e) {
      setErro(mensagemDeErro(e));
      setSalvando(false);
    }
  };

  return (
    <div className="card flex flex-col gap-4">
      <span className="titulo-secao">{existente ? `Editar ${existente.nome}` : "Nova pessoa"}</span>
      {erro ? <p className="faixa-erro">{erro}</p> : null}
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label className="label" htmlFor="p-nome">
            Nome
          </label>
          <input id="p-nome" className="input" value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="p-email">
            Email
          </label>
          <input
            id="p-email"
            type="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={Boolean(existente)}
          />
        </div>
        <div>
          <label className="label" htmlFor="p-tel">
            Telefone (E.164)
          </label>
          <input
            id="p-tel"
            className="input"
            value={telefone}
            onChange={(e) => setTelefone(e.target.value.replace(/[^\d+]/g, ""))}
            placeholder="+5551999998888"
            aria-invalid={telefoneInvalido}
            style={telefoneInvalido ? { borderColor: "var(--c-red)" } : undefined}
          />
        </div>
        <div>
          <label className="label" htmlFor="p-regime">
            Regime
          </label>
          <select id="p-regime" className="select" value={regime} onChange={(e) => setRegime(e.target.value as PessoaDto["regime"])}>
            <option value="CLT">CLT</option>
            <option value="PJ">PJ</option>
            <option value="COOPERADO">Cooperado</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="p-papel">
            Papel
          </label>
          <select id="p-papel" className="select" value={papel} onChange={(e) => setPapel(e.target.value as PessoaDto["papel"])}>
            <option value="MEMBER">Membro</option>
            <option value="ADMIN">Administrador</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="p-ativo">
            Status
          </label>
          <select
            id="p-ativo"
            className="select"
            value={ativo ? "1" : "0"}
            onChange={(e) => setAtivo(e.target.value === "1")}
          >
            <option value="1">Ativa</option>
            <option value="0">Inativa</option>
          </select>
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-primary" onClick={() => void salvar()} disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
        <button type="button" className="btn-secondary" onClick={aoCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
