"use client";

export class ApiError extends Error {
  status: number;
  erro: string;
  contexto: Record<string, unknown>;

  constructor(status: number, erro: string, contexto: Record<string, unknown>) {
    super(erro);
    this.status = status;
    this.erro = erro;
    this.contexto = contexto;
  }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    let corpo: Record<string, unknown> = {};
    try {
      corpo = await res.json();
    } catch {
      // corpo não-JSON
    }
    const { erro, ...contexto } = corpo as { erro?: string };
    throw new ApiError(res.status, erro ?? `http_${res.status}`, contexto);
  }
  return (await res.json()) as T;
}

export function mensagemDeErro(e: unknown): string {
  if (e instanceof ApiError) {
    const mapa: Record<string, string> = {
      mes_fechado: "O mês está fechado — reabra antes de alterar.",
      conflito_de_turnos: "Já existem turnos no período.",
      pessoa_ja_escalada: "A pessoa já está escalada em outro turno sobreposto.",
      fora_do_intervalo_do_turno: "O intervalo precisa estar dentro do turno.",
      substituicoes_sobrepostas: "Já existe substituição do mesmo papel nesse intervalo.",
      pessoa_nao_escalada: "A pessoa que sai não é quem está escalada nesse papel e intervalo.",
      pessoa_fora_do_turno: "A pessoa precisa ser o primário ou o secundário efetivo do turno.",
      mesma_pessoa: "Quem entra precisa ser diferente de quem sai.",
      intervalo_invalido: "O fim precisa ser depois do início.",
      campos_obrigatorios: "Preencha todos os campos obrigatórios.",
      telefone_invalido: "Telefone deve estar no formato E.164, ex.: +5551999998888.",
      email_ja_cadastrado: "Já existe pessoa com esse email.",
      primario_igual_secundario: "Primário e secundário precisam ser pessoas diferentes.",
      sem_duplas_ativas: "Não há duplas ativas para gerar a escala.",
      mes_ja_fechado: "O mês já está fechado.",
      mes_nao_fechado: "O mês não está fechado.",
      acesso_negado: "Você não tem permissão para esta ação.",
      nao_autenticado: "Sessão expirada — entre novamente.",
      sem_cobertura: "Ninguém está de sobreaviso agora. Acione a liderança pelo canal do Slack.",
      sem_permissao_para_acionar: "Sua permissão de abrir chamados foi desligada por um administrador.",
      sem_politica_de_escalonamento: "Não há política de escalonamento ativa — avise um administrador.",
      titulo_longo: "O título passa de 120 caracteres.",
      severidade_invalida: "Severidade inválida.",
      acionamento_encerrado: "O chamado já está encerrado.",
      estado_invalido: "A ação não é válida no estado atual do chamado.",
    };
    return mapa[e.erro] ?? `Erro: ${e.erro.replaceAll("_", " ")}`;
  }
  return "Erro de rede. O que você digitou foi mantido — tente de novo.";
}
