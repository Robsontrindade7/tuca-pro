import type { ReactNode } from "react";

export function Cabecalho({
  titulo,
  descricao,
  acao,
}: {
  titulo: string;
  descricao?: string;
  acao?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3 md:mb-8">
      <div>
        <h1 className="page-title">{titulo}</h1>
        {descricao && <p className="page-lead">{descricao}</p>}
      </div>
      {acao}
    </header>
  );
}

export function Aviso({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="alert-error mb-5">
      {children}
    </p>
  );
}

const SITUACOES: Record<string, { rotulo: string; classe: string }> = {
  pending: { rotulo: "Pendente", classe: "badge-neutral" },
  overdue: { rotulo: "Atrasada", classe: "badge-bad" },
  paid: { rotulo: "Paga", classe: "badge-ok" },
  canceled: { rotulo: "Cancelada", classe: "badge-neutral" },
};

export function Situacao({ valor }: { valor: string }) {
  const s = SITUACOES[valor] ?? { rotulo: valor, classe: "badge-neutral" };
  return <span className={`badge ${s.classe}`}>{s.rotulo}</span>;
}

export function Indicador({
  rotulo,
  valor,
  tom,
}: {
  rotulo: string;
  valor: string;
  tom?: "ok" | "bad";
}) {
  const cor = tom === "ok" ? "text-ok" : tom === "bad" ? "text-bad" : "text-ink";
  return (
    <div className="card !p-4 md:!p-5">
      <p className="text-sm font-semibold text-muted">{rotulo}</p>
      <p className={`mt-1 text-xl font-extrabold md:text-2xl ${cor}`}>{valor}</p>
    </div>
  );
}
