import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { brl, dataBR, hojeSP } from "@/lib/format";
import { Avatar } from "@/app/painel/ui";

export const instant = false;

type Aluno = { id: string; full_name: string; grade: string | null };
type Parcela = {
  subscription_id: string;
  due_date: string;
  amount_cents: number;
  installment_number: number;
};

const ATALHOS = [
  { aba: "relatorios", rotulo: "Relatórios" },
  { aba: "aulas", rotulo: "Aulas" },
  { aba: "dificuldades", rotulo: "Dificuldades" },
  { aba: "documentos", rotulo: "Documentos" },
];

export default async function InicioPais() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: cadastros } = await supabase
    .from("guardians")
    .select("full_name")
    .order("created_at")
    .limit(1);
  const primeiroNome = String(cadastros?.[0]?.full_name ?? "").split(" ")[0];

  const { data: dadosAlunos } = await supabase
    .from("students")
    .select("id, full_name, grade")
    .order("full_name");
  const alunos = (dadosAlunos ?? []) as Aluno[];
  const ids = alunos.map((a) => a.id);

  // Em quais alunos esta pessoa é a responsável financeira?
  const { data: vinculos } = await supabase
    .from("student_guardians")
    .select("student_id, role");
  const financeiros = new Set<string>(
    (vinculos ?? [])
      .filter((v) => v.role === "financial")
      .map((v) => v.student_id as string)
  );
  const idsFinanceiros = ids.filter((id) => financeiros.has(id));

  // Próxima parcela em aberto de cada aluno (só para quem paga).
  const proximas = new Map<string, Parcela>();
  if (idsFinanceiros.length > 0) {
    const { data: matriculas } = await supabase
      .from("subscriptions")
      .select("id, student_id")
      .in("student_id", idsFinanceiros)
      .eq("status", "active");

    const alunoDaMatricula = new Map<string, string>(
      (matriculas ?? []).map((m) => [m.id as string, m.student_id as string])
    );

    if (alunoDaMatricula.size > 0) {
      const { data: parcelas } = await supabase
        .from("charges")
        .select("subscription_id, due_date, amount_cents, installment_number")
        .in("subscription_id", [...alunoDaMatricula.keys()])
        .eq("status", "pending")
        .order("due_date");

      for (const p of (parcelas ?? []) as Parcela[]) {
        const aluno = alunoDaMatricula.get(p.subscription_id);
        if (aluno && !proximas.has(aluno)) proximas.set(aluno, p);
      }
    }
  }

  // Último relatório publicado de cada aluno.
  const ultimos = new Map<string, { title: string; report_date: string }>();
  if (ids.length > 0) {
    const { data: relatorios } = await supabase
      .from("student_reports")
      .select("student_id, title, report_date")
      .in("student_id", ids)
      .order("report_date", { ascending: false });
    for (const r of relatorios ?? []) {
      const aluno = r.student_id as string;
      if (!ultimos.has(aluno)) {
        ultimos.set(aluno, { title: r.title as string, report_date: r.report_date as string });
      }
    }
  }

  return (
    <>
      <h1 className="page-title">Olá{primeiroNome ? `, ${primeiroNome}` : ""}!</h1>
      <p className="page-lead mb-6">
        {alunos.length === 1 ? "Acompanhe o seu filho." : "Acompanhe os seus filhos."}
      </p>

      {alunos.length === 0 ? (
        <p className="vazio">Nenhum aluno encontrado para esta conta.</p>
      ) : (
        <div className="space-y-6">
          {alunos.map((aluno) => {
            const proxima = proximas.get(aluno.id);
            const ultimo = ultimos.get(aluno.id);
            const paga = financeiros.has(aluno.id);
            const atrasada = proxima ? proxima.due_date < hojeSP() : false;

            return (
              <section key={aluno.id} className="card space-y-5">
                <div className="flex items-center gap-3">
                  <Avatar nome={aluno.full_name} tamanho={52} />
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-extrabold">{aluno.full_name}</h2>
                    <p className="text-sm text-muted">{aluno.grade ?? "Série não informada"}</p>
                  </div>
                </div>

                {ultimo && (
                  <Link
                    href={`/pais/aluno/${aluno.id}?aba=relatorios`}
                    className="block rounded-xl bg-brand-soft px-4 py-3"
                  >
                    <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">
                      Último relatório
                    </p>
                    <p className="mt-0.5 font-bold">{ultimo.title}</p>
                    <p className="text-xs text-muted">{dataBR(ultimo.report_date)}</p>
                  </Link>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {ATALHOS.map((a) => (
                    <Link
                      key={a.aba}
                      href={`/pais/aluno/${aluno.id}?aba=${a.aba}`}
                      className="btn btn-secondary !py-4 text-center"
                    >
                      {a.rotulo}
                    </Link>
                  ))}
                </div>

                {paga && (
                  <div className="space-y-3 border-t border-line pt-5">
                    {proxima ? (
                      <p className="text-sm text-ink-soft">
                        <span className="font-bold">
                          {atrasada ? "Parcela em atraso" : "Próxima parcela"}:
                        </span>{" "}
                        {brl(proxima.amount_cents)} · vence em {dataBR(proxima.due_date)}
                        {atrasada && <span className="badge badge-bad ml-2">Atrasada</span>}
                      </p>
                    ) : (
                      <p className="text-sm text-muted">Nenhuma parcela em aberto.</p>
                    )}
                    <Link
                      href={`/pais/aluno/${aluno.id}?aba=pagamentos`}
                      className="btn btn-primary w-full !py-3"
                    >
                      Ver pagamentos
                    </Link>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
