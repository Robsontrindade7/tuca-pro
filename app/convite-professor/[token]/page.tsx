import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { FormularioConvite } from "@/app/convite/[token]/formulario-convite";

export const instant = false;

type Convite = { teacher_name: string; organization_name: string };

export default async function ConviteProfessorPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;

  let convite: Convite | null = null;
  if (/^[0-9a-f]{64}$/.test(token)) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("teacher_invite_info", { p_token: token });
    if (Array.isArray(data) && data.length > 0) convite = data[0] as Convite;
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image
            src="/tucano-logo.png"
            alt="Tucano"
            width={112}
            height={112}
            priority
            unoptimized
            className="h-28 w-28"
          />
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight">Tucano</h1>
        </div>

        {convite ? (
          <>
            <div className="mb-5 text-center">
              <p className="text-lg font-bold">
                Olá, {convite.teacher_name.split(" ")[0]}!
              </p>
              <p className="mt-1 text-sm text-muted">
                {convite.organization_name} convidou você para acessar o Tucano como
                professor(a). Crie seu acesso abaixo.
              </p>
            </div>
            <FormularioConvite
              token={token}
              funcao="accept_teacher_invite"
              destino="/professor"
            />
          </>
        ) : (
          <div className="card text-center">
            <h2 className="section-title">Convite inválido ou já usado</h2>
            <p className="mt-2 text-sm text-muted">
              Este link expirou ou já foi utilizado. Se você já criou o seu acesso, entre
              com seu e-mail e senha. Se não, peça um novo link ao gestor.
            </p>
            <Link href="/login" className="btn btn-primary mt-5 w-full">
              Entrar
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
