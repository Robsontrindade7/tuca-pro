import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { connection } from "next/server";

async function sair() {
  "use server";
  await connection();
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

async function criarReforco(formData: FormData) {
  "use server";
  const nome = String(formData.get("nome") ?? "").trim();
  if (nome.length < 2) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_organization", { org_name: nome });
  if (error) throw new Error(error.message);

  redirect("/painel");
}

export default async function Painel() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // O banco só devolve os reforços dos quais este usuário faz parte.
  const { data: reforco } = await supabase
    .from("organizations")
    .select("id, name")
    .limit(1)
    .maybeSingle();

  return (
    <main className="mx-auto max-w-xl p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">
          {reforco ? reforco.name : "Bem-vindo"}
        </h1>
        <form action={sair}>
          <button type="submit" className="rounded border px-3 py-1">
            Sair
          </button>
        </form>
      </div>
      <p className="mt-1 text-sm text-gray-600">Logado como {user.email}</p>

      {!reforco ? (
        <form action={criarReforco} className="mt-8 flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Cadastre o seu reforço escolar</h2>
          <input
            name="nome"
            required
            minLength={2}
            placeholder="Nome do reforço"
            className="rounded border p-2"
          />
          <button type="submit" className="rounded bg-black p-2 text-white">
            Criar reforço
          </button>
        </form>
      ) : (
        <p className="mt-8">
          <Link href="/painel/alunos" className="mt-8 inline-block rounded bg-black px-4 py-2 text-white">
  Alunos
</Link>
        </p>
      )}
    </main>
  );
}