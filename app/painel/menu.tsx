"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

function Icone({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

type Item = {
  href: string;
  rotulo: string;
  // Outras rotas que também deixam este item marcado como ativo.
  tambem: string[];
  icone: ReactNode;
};

const ITENS: Item[] = [
  {
    href: "/painel",
    rotulo: "Início",
    tambem: [],
    icone: (
      <Icone>
        <path d="M3 11.5 12 4l9 7.5" />
        <path d="M5.5 10.5V20h13v-9.5" />
        <path d="M10 20v-5h4v5" />
      </Icone>
    ),
  },
  {
    href: "/painel/alunos",
    rotulo: "Alunos",
    tambem: ["/painel/matricula"],
    icone: (
      <Icone>
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
        <circle cx="17" cy="9" r="2.4" />
        <path d="M16.5 14.2c2.6.3 4.5 2.6 4.5 5.3" />
      </Icone>
    ),
  },
  {
    href: "/painel/planos",
    rotulo: "Planos",
    tambem: [],
    icone: (
      <Icone>
        <rect x="5" y="3.5" width="14" height="17" rx="2" />
        <path d="M9 8.5h6M9 12.5h6M9 16.5h3.5" />
      </Icone>
    ),
  },
  {
    href: "/painel/cobrancas",
    rotulo: "Cobranças",
    tambem: [],
    icone: (
      <Icone>
        <rect x="3" y="6" width="18" height="13" rx="2.5" />
        <path d="M3 10h18" />
        <path d="M7 15h3" />
      </Icone>
    ),
  },
  {
    href: "/painel/equipe",
    rotulo: "Equipe",
    tambem: [],
    icone: (
      <Icone>
        <circle cx="12" cy="8" r="3.2" />
        <path d="M5.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5" />
      </Icone>
    ),
  },
];

function estaAtivo(pathname: string, item: Item) {
  if (item.href === "/painel") return pathname === "/painel";
  return [item.href, ...item.tambem].some(
    (rota) => pathname === rota || pathname.startsWith(`${rota}/`)
  );
}

export function MenuLateral() {
  const pathname = usePathname();
  return (
    <nav aria-label="Principal" className="flex flex-col gap-1 px-3">
      {ITENS.map((item) => {
        const ativo = estaAtivo(pathname, item);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={ativo ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] font-bold transition ${
              ativo
                ? "bg-brand-soft text-ink shadow-[inset_4px_0_0_var(--color-brand)]"
                : "text-ink-soft hover:bg-paper"
            }`}
          >
            {item.icone}
            {item.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}

export function MenuInferior() {
  const pathname = usePathname();
  return (
    <ul className="grid grid-cols-5">
      {ITENS.map((item) => {
        const ativo = estaAtivo(pathname, item);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={ativo ? "page" : undefined}
              className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-bold ${
                ativo ? "text-ink" : "text-muted"
              }`}
            >
              <span
                className={`rounded-full px-4 py-1 transition ${
                  ativo ? "bg-brand" : ""
                }`}
              >
                {item.icone}
              </span>
              {item.rotulo}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
