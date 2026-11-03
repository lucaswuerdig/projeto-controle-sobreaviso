// Serializers por permissão — a restrição é aplicada na camada de serviço,
// não só na UI. Telefone é dado pessoal e regime é informação contratual:
// nenhum dos dois pode vazar para MEMBER, nem na API.

export interface PessoaCompleta {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  regime: string;
  papel: string;
  ativo: boolean;
  criadoEm?: Date;
}

export interface PessoaPublica {
  id: string;
  nome: string;
  email: string;
}

export function serializarPessoa(
  pessoa: PessoaCompleta,
  papelDoSolicitante: "ADMIN" | "MEMBER"
): PessoaCompleta | PessoaPublica {
  if (papelDoSolicitante === "ADMIN") {
    return {
      id: pessoa.id,
      nome: pessoa.nome,
      email: pessoa.email,
      telefone: pessoa.telefone,
      regime: pessoa.regime,
      papel: pessoa.papel,
      ativo: pessoa.ativo,
      criadoEm: pessoa.criadoEm,
    };
  }
  return { id: pessoa.id, nome: pessoa.nome, email: pessoa.email };
}

export function serializarPessoas(
  pessoas: PessoaCompleta[],
  papelDoSolicitante: "ADMIN" | "MEMBER"
): Array<PessoaCompleta | PessoaPublica> {
  return pessoas.map((p) => serializarPessoa(p, papelDoSolicitante));
}

/** Valida telefone no formato E.164 (+5551999998888). */
export function telefoneE164Valido(telefone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(telefone);
}
