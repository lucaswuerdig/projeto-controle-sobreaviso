"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Repeat,
  Clock,
  Route,
  Siren,
  Users,
  UserCog,
  LogOut,
} from "lucide-react";

interface Props {
  papel: "ADMIN" | "MEMBER";
  nome: string;
}

const OPERACAO = [
  { href: "/abrir", rotulo: "Abrir chamado", Icone: Siren, admin: false },
  { href: "/escala", rotulo: "Escala", Icone: CalendarDays, admin: false },
  { href: "/substituicoes", rotulo: "Substituições", Icone: Repeat, admin: true },
  { href: "/horas", rotulo: "Fechamento de horas", Icone: Clock, admin: true },
];

const CONFIGURACAO = [
  { href: "/jornadas", rotulo: "Jornadas", Icone: Route, admin: true },
  { href: "/times", rotulo: "Times e duplas", Icone: Users, admin: true },
  { href: "/pessoas", rotulo: "Pessoas", Icone: UserCog, admin: true },
];

export default function Sidebar({ papel, nome }: Props) {
  const pathname = usePathname();
  const admin = papel === "ADMIN";

  const grupo = (titulo: string, itens: typeof OPERACAO) => {
    const visiveis = itens.filter((i) => admin || !i.admin);
    if (visiveis.length === 0) return null;
    return (
      <div className="flex flex-col gap-1">
        <span className="rotulo px-3 pb-2">{titulo}</span>
        {visiveis.map(({ href, rotulo, Icone }) => (
          <Link
            key={href}
            href={href}
            className={`menu-item ${pathname?.startsWith(href) ? "ativo" : ""}`}
          >
            <Icone size={18} aria-hidden="true" />
            {rotulo}
          </Link>
        ))}
      </div>
    );
  };

  return (
    <aside
      className="w-64 shrink-0 min-h-screen flex flex-col gap-6 p-4"
      style={{ borderRight: "0.5px solid var(--border-08)" }}
    >
      <div className="px-3 pt-2">
        <span className="titulo-secao">Sobreaviso</span>
        <span className="block texto-terciario text-xs mt-1">Appmax · Engenharia</span>
      </div>

      {grupo("Operação", OPERACAO)}
      {grupo("Configuração", CONFIGURACAO)}

      <div className="mt-auto px-1 flex flex-col gap-2">
        <div className="px-2">
          <span className="block text-sm">{nome}</span>
          <span className="block texto-terciario text-xs">
            {papel === "ADMIN" ? "Administrador" : "Membro"}
          </span>
        </div>
        <a href="/api/auth/signout" className="menu-item">
          <LogOut size={18} aria-hidden="true" />
          Sair
        </a>
      </div>
    </aside>
  );
}
