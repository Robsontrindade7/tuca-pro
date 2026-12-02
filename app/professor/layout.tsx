import Image from "next/image";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

async function sair() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default async function ProfessorLayout({ children }: { children: ReactNode }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: papel } = await supabase.rpc("my_role");
  if (papel === "staff") redirect("/painel");
  if (papel === "guardian") redirect("/pais");

  if (papel !== "teacher") {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="card w-full max-w-sm text-center">
          <h1 className="section-title">Sem acesso por enquanto</h1>
          <p className="mt-2 text-sm text-muted">
            Esta conta não está ligada a nenhum professor ativo. Peça ao gestor o link de
            convite e abra-o neste aparelho.
          </p>
          <form action={sair} className="mt-5">
            <button type="submit" className="btn btn-secondary w-full">
              Sair
            </button>
          </form>
        </div>
      </main>
    );
  }

  const { data: reforco } = await supabase
    .from("organizations")
    .select("name")
    .limit(1)
    .maybeSingle();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Image
              src="/tucano-logo-sm.png"
              alt=""
              width={36}
              height={36}
              unoptimized
              className="h-9 w-9"
            />
            <span className="truncate text-base font-extrabold">
              {reforco?.name ?? "Tucano"}
            </span>
            <span className="badge badge-neutral">Professor</span>
          </div>
          <form action={sair}>
            <button type="submit" className="btn btn-quiet btn-sm">
              Sair
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 md:pt-10">{children}</main>
    </div>
  );
}
