import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function sair() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default async function Painel() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  return (
    <main className="p-8">
      <h1 className="text-2xl font-bold">Painel do gestor</h1>
      <p className="mt-2">Logado como {user.email}</p>
      <form action={sair} className="mt-4">
        <button type="submit" className="rounded border px-3 py-1">
          Sair
        </button>
      </form>
    </main>
  );
}