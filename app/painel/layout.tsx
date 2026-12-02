import Image from "next/image";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { MenuInferior, MenuLateral } from "./menu";

export const instant = false;

async function sair() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default async function PainelLayout({
  children,
}: {
  children: ReactNode;
}) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Responsáveis usam a área dos pais, não o painel da equipe.
  const { data: papel } = await supabase.rpc("my_role");
  if (papel === "guardian") redirect("/pais");
  if (papel === "teacher") redirect("/professor");

  const { data: reforco } = await supabase
    .from("organizations")
    .select("name")
    .limit(1)
    .maybeSingle();

  return (
    <div className="min-h-screen">
      {/* Computador: menu lateral fixo */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-line bg-surface md:flex">
        <div className="flex items-center gap-3 px-6 pb-5 pt-6">
          <Image
            src="/tucano-logo-sm.png"
            alt=""
            width={44}
            height={44}
            unoptimized
            className="h-11 w-11"
          />
          <span className="text-xl font-extrabold tracking-tight">Tucano</span>
        </div>

        <MenuLateral />

        <div className="mt-auto border-t border-line p-4">
          <p className="truncate text-sm font-bold">
            {reforco?.name ?? "Seu reforço"}
          </p>
          <p className="truncate text-xs text-muted">{user.email}</p>
          <form action={sair} className="mt-3">
            <button type="submit" className="btn btn-secondary btn-sm w-full">
              Sair
            </button>
          </form>
        </div>
      </aside>

      {/* Celular: barra superior simples */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur md:hidden">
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
        </div>
        <form action={sair}>
          <button type="submit" className="btn btn-quiet btn-sm">
            Sair
          </button>
        </form>
      </header>

      <main className="md:pl-64">
        <div className="mx-auto w-full max-w-5xl px-4 pb-28 pt-6 md:px-10 md:pb-12 md:pt-10">
          {children}
        </div>
      </main>

      {/* Celular: barra inferior com os 4 atalhos */}
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <MenuInferior />
      </nav>
    </div>
  );
}
