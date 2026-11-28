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

export function Sucesso({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="mb-5 rounded-xl border border-ok/30 bg-ok-soft px-4 py-3 text-sm font-semibold text-ok"
    >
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

// Foto do aluno (ou as iniciais, quando não há foto).
export function Avatar({
  nome,
  url,
  tamanho = 44,
}: {
  nome: string;
  url?: string | null;
  tamanho?: number;
}) {
  const iniciais = nome
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0])
    .join("")
    .toUpperCase();

  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={tamanho}
        height={tamanho}
        className="shrink-0 rounded-full bg-paper object-cover"
        style={{ width: tamanho, height: tamanho }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-extrabold text-ink"
      style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.38) }}
    >
      {iniciais}
    </span>
  );
}
