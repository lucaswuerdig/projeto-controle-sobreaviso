import { describe, expect, it } from "vitest";
import { serializarPessoa, serializarPessoas, telefoneE164Valido } from "@/lib/auth/serializers";

const pessoa = {
  id: "p1",
  nome: "Eduardo Tonel",
  email: "eduardo.tonel@appmax.com.br",
  telefone: "+5551999998888",
  regime: "COOPERADO",
  papel: "MEMBER",
  ativo: true,
};

describe("T13 — serializer de MEMBER", () => {
  it("GET /api/pessoas para MEMBER não retorna telefone nem regime", () => {
    const resultado = serializarPessoa(pessoa, "MEMBER");
    expect(resultado).toEqual({
      id: "p1",
      nome: "Eduardo Tonel",
      email: "eduardo.tonel@appmax.com.br",
    });
    expect("telefone" in resultado).toBe(false);
    expect("regime" in resultado).toBe(false);
    expect("papel" in resultado).toBe(false);
    expect("ativo" in resultado).toBe(false);
  });

  it("ADMIN recebe todos os campos", () => {
    const resultado = serializarPessoa(pessoa, "ADMIN") as typeof pessoa;
    expect(resultado.telefone).toBe("+5551999998888");
    expect(resultado.regime).toBe("COOPERADO");
  });

  it("lista inteira segue a mesma regra", () => {
    const lista = serializarPessoas([pessoa], "MEMBER");
    expect(lista.every((p) => !("telefone" in p) && !("regime" in p))).toBe(true);
  });
});

describe("telefone E.164", () => {
  it("valida o formato", () => {
    expect(telefoneE164Valido("+5551999998888")).toBe(true);
    expect(telefoneE164Valido("51999998888")).toBe(false);
    expect(telefoneE164Valido("+0551999998888")).toBe(false);
    expect(telefoneE164Valido("+55 51 99999-8888")).toBe(false);
  });
});
