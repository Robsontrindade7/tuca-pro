import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { connection } from "next/server";

export const instant = false;

async function cadastrarAluno(formData: FormData) {
  "use server";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: reforco } = await supabase
    .from("organizations")
    .select("id")
    .limit(1)
    .maybeSingle();
  if (!reforco) redirect("/painel");

  const texto = (campo: string) => String(formData.get(campo) ?? "").trim();
  const cpf = texto("cpf").replace(/\D/g, "");
  if (cpf.length !== 11) redirect("/painel/alunos?erro=cpf");

  const { error } = await supabase.rpc("create_student_with_guardian", {
    org: reforco.id,
    student_name: texto("aluno"),
    student_birth: texto("nascimento") || null,
    student_grade: texto("serie") || null,
    guardian_name: texto("responsavel"),
    guardian_cpf: cpf,
    guardian_phone: texto("telefone") || null,
    guardian_email: texto("email") || null,
  });
  if (error) redirect("/painel/alunos?erro=cadastro");

  redirect("/painel/alunos");
}

export default async function Alunos({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  await connection();
  const { erro } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: reforco } = await supabase
    .from("organizations")
    .select("id, name")
    .limit(1)
    .maybeSingle();
  if (!reforco) redirect("/painel");

  const { data: alunos } = await supabase
    .from("student_overview")
    .select("id, full_name, grade, status, guardian_name, guardian_phone")
    .order("full_name");

  return (
    <main className="mx-auto max-w-3xl p-8">
      <Link href="/painel" className="text-sm underline">
        ← Painel
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Alunos de {reforco.name}</h1>
      {erro && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {erro === "cpf"
            ? "O CPF deve ter 11 números."
            : "Não foi possível cadastrar. Confira os dados e tente de novo."}
        </p>
      )}
      <form action={cadastrarAluno} className="mt-6 grid gap-3 rounded border p-4">
        <h2 className="font-semibold">Novo aluno</h2>
        <input name="aluno" required minLength={2} placeholder="Nome do aluno" className="rounded border p-2" />
        <div className="grid grid-cols-2 gap-3">
          <input name="nascimento" type="date" className="rounded border p-2" />
          <input name="serie" placeholder="Série (ex.: 3º ano)" className="rounded border p-2" />
        </div>
        <h2 className="mt-2 font-semibold">Responsável financeiro (quem paga)</h2>
        <input name="responsavel" required minLength={2} placeholder="Nome do responsável" className="rounded border p-2" />
        <div className="grid grid-cols-2 gap-3">
          <input name="cpf" required placeholder="CPF (só números)" inputMode="numeric" className="rounded border p-2" />
          <input name="telefone" placeholder="WhatsApp com DDD" className="rounded border p-2" />
        </div>
        <input name="email" type="email" placeholder="E-mail" className="rounded border p-2" />
        <button type="submit" className="rounded bg-black p-2 text-white">
          Cadastrar aluno
        </button>
      </form>

      <h2 className="mt-8 font-semibold">Cadastrados ({alunos?.length ?? 0})</h2>
      {alunos && alunos.length > 0 ? (
        <ul className="mt-2 divide-y rounded border">
          {alunos.map((a) => (
            <li key={a.id} className="p-3">
              <p className="font-medium">{a.full_name}</p>
              <p className="text-sm text-gray-600">
                {a.grade ?? "Série não informada"} · Responsável: {a.guardian_name ?? "—"}
                {a.guardian_phone ? ` · ${a.guardian_phone}` : ""}
              </p>
             <Link href={`/painel/matricula?aluno=${a.id}`} className="mt-1 inline-block text-sm underline">
  Matricular / ver parcelas
</Link> 
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-gray-600">Nenhum aluno cadastrado ainda.</p>
      )}
    </main>
  );
}