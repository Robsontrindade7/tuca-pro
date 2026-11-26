import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

async function matricular(formData: FormData) {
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
  const aluno = texto("aluno");
  const plano = texto("plano");
  const inicio = texto("inicio");
  const parcelas = Number(texto("parcelas"));

  if (!UUID.test(aluno)) redirect("/painel/alunos");
  const base = `/painel/matricula?aluno=${aluno}`;
  if (!UUID.test(plano)) redirect(`${base}&erro=plano`);
  if (!DATA.test(inicio)) redirect(`${base}&erro=data`);
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 36)
    redirect(`${base}&erro=parcelas`);

  const { error } = await supabase.rpc("enroll_student", {
    org: reforco.id,
    p_student: aluno,
    p_plan: plano,
    p_start: inicio,
    p_installments: parcelas,
  });
  if (error) redirect(`${base}&erro=cadastro`);

  redirect(base);
}

const MENSAGENS: Record<string, string> = {
  plano: "Escolha um plano.",
  data: "Informe a data de início.",
  parcelas: "A quantidade de cobranças deve ser de 1 a 36.",
  cadastro: "Não foi possível matricular. Confira os dados e tente de novo.",
};

const STATUS: Record<string, string> = {
  pending: "Pendente",
  paid: "Paga",
  canceled: "Cancelada",
};

function brl(centavos: number) {
  return (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function dataBR(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export default async function Matricula({
  searchParams,
}: {
  searchParams: Promise<{ aluno?: string; erro?: string }>;
}) {
  await connection();
  const { aluno, erro } = await searchParams;
  if (!aluno || !UUID.test(aluno)) redirect("/painel/alunos");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Se o aluno for de outro reforço, o banco não o devolve.
  const { data: estudante } = await supabase
    .from("students")
    .select("id, full_name")
    .eq("id", aluno)
    .maybeSingle();
  if (!estudante) redirect("/painel/alunos");

  const { data: assinatura } = await supabase
    .from("subscriptions")
    .select("id, installments, amount_cents, start_date")
    .eq("student_id", aluno)
    .eq("status", "active")
    .maybeSingle();

  const parcelasAluno = assinatura
    ? (
        await supabase
          .from("charges")
          .select("id, installment_number, due_date, amount_cents, status")
          .eq("subscription_id", assinatura.id)
          .order("installment_number")
      ).data ?? []
    : [];

  const { data: planos } = await supabase
    .from("plans")
    .select("id, name, amount_cents, due_day, period_months")
    .eq("active", true)
    .order("name");

  return (
    <main className="mx-auto max-w-3xl p-8">
      <Link href="/painel/alunos" className="text-sm underline">
        ← Alunos
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Matrícula: {estudante.full_name}</h1>

      {erro && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {MENSAGENS[erro] ?? MENSAGENS.cadastro}
        </p>
      )}

      {assinatura ? (
        <section className="mt-6">
          <p className="text-sm text-gray-600">
            Matriculado desde {dataBR(assinatura.start_date)} · {assinatura.installments} cobranças de{" "}
            {brl(assinatura.amount_cents)}
          </p>
          <ul className="mt-3 divide-y rounded border">
            {parcelasAluno.map((p) => (
              <li key={p.id} className="flex justify-between p-3 text-sm">
                <span>
                  Parcela {p.installment_number} · vence {dataBR(p.due_date)}
                </span>
                <span>
                  {brl(p.amount_cents)} · {STATUS[p.status] ?? p.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : planos && planos.length > 0 ? (
        <form action={matricular} className="mt-6 grid gap-3 rounded border p-4">
          <input type="hidden" name="aluno" value={aluno} />
          <h2 className="font-semibold">Escolher plano</h2>
          <select name="plano" required defaultValue="" className="rounded border p-2">
            <option value="" disabled>
              Selecione um plano
            </option>
            {planos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {brl(p.amount_cents)} · vence dia {p.due_day}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">
              Data de início
              <input name="inicio" type="date" required className="rounded border p-2" />
            </label>
            <label className="grid gap-1 text-sm">
              Quantidade de cobranças
              <input
                name="parcelas"
                type="number"
                min={1}
                max={36}
                defaultValue={12}
                required
                className="rounded border p-2"
              />
            </label>
          </div>
          <p className="text-xs text-gray-600">
            Plano mensal: 12 cobranças = um ano. Plano semestral: 2 cobranças = um ano.
          </p>
          <button type="submit" className="rounded bg-black p-2 text-white">
            Matricular e gerar cobranças
          </button>
        </form>
      ) : (
        <p className="mt-6 text-sm">
          Nenhum plano ativo.{" "}
          <Link href="/painel/planos" className="underline">
            Crie um plano
          </Link>{" "}
          primeiro.
        </p>
      )}
    </main>
  );
}