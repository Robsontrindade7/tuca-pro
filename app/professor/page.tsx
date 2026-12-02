import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { Avatar } from "@/app/painel/ui";

export const instant = false;

const DIAS = [
  { n: 1, r: "Seg" },
  { n: 2, r: "Ter" },
  { n: 3, r: "Qua" },
  { n: 4, r: "Qui" },
  { n: 5, r: "Sex" },
  { n: 6, r: "Sáb" },
  { n: 7, r: "Dom" },
];

type Turma = {
  id: string;
  name: string;
  weekdays: number[] | null;
  start_time: string | null;
  end_time: string | null;
};
type Aluno = { id: string; full_name: string; grade: string | null; class_id: string | null };

export default async function InicioProfessor() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: cadastros } = await supabase
    .from("teachers")
    .select("full_name")
    .order("created_at")
    .limit(1);
  const primeiroNome = String(cadastros?.[0]?.full_name ?? "").split(" ")[0];

  const { data: dadosTurmas } = await supabase
    .from("classes")
    .select("id, name, weekdays, start_time, end_time")
    .order("name");
  const turmas = (dadosTurmas ?? []) as Turma[];

  const { data: dadosAlunos } = await supabase
    .from("students")
    .select("id, full_name, grade, class_id")
    .order("full_name");
  const alunos = (dadosAlunos ?? []) as Aluno[];

  return (
    <>
      <h1 className="page-title">Olá{primeiroNome ? `, ${primeiroNome}` : ""}!</h1>
      <p className="page-lead mb-6">Suas turmas e seus alunos.</p>

      {turmas.length === 0 ? (
        <p className="vazio">
          Você ainda não tem turmas. Peça ao gestor para criar a sua turma.
        </p>
      ) : (
        <div className="space-y-6">
          {turmas.map((t) => {
            const daTurma = alunos.filter((a) => a.class_id === t.id);
            const dias = DIAS.filter((d) => (t.weekdays ?? []).includes(d.n));
            return (
              <section key={t.id} className="card space-y-4">
                <div>
                  <h2 className="text-lg font-extrabold">{t.name}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {dias.map((d) => (
                      <span key={d.n} className="badge bg-brand text-ink">
                        {d.r}
                      </span>
                    ))}
                    {t.start_time && t.end_time && (
                      <span className="text-sm font-bold">
                        {String(t.start_time).slice(0, 5)} às {String(t.end_time).slice(0, 5)}
                      </span>
                    )}
                  </div>
                </div>

                {daTurma.length === 0 ? (
                  <p className="text-sm text-muted">Nenhum aluno nesta turma ainda.</p>
                ) : (
                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {daTurma.map((a) => (
                      <li key={a.id}>
                        <Link
                          href={`/professor/aluno/${a.id}`}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-paper"
                        >
                          <Avatar nome={a.full_name} tamanho={40} />
                          <div className="min-w-0">
                            <p className="truncate font-bold">{a.full_name}</p>
                            <p className="text-xs text-muted">{a.grade ?? "Série não informada"}</p>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
