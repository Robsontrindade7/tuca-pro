"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { UUID } from "@/lib/format";

type Aba = "turmas" | "professores";

function destino(aba: Aba, extra?: string) {
  return `/painel/equipe?aba=${aba}${extra ? `&${extra}` : ""}`;
}

async function exigirReforco() {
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

  return { supabase, reforcoId: reforco.id as string };
}

function texto(formData: FormData, campo: string) {
  return String(formData.get(campo) ?? "").trim();
}

// ----------------------------- PROFESSORES -----------------------------

export async function salvarProfessor(formData: FormData) {
  const { supabase, reforcoId } = await exigirReforco();

  const id = texto(formData, "id");
  const nome = texto(formData, "nome");
  const telefone = texto(formData, "telefone");
  if (nome.length < 2) redirect(destino("professores", "erro=nome"));

  let erro = false;
  if (id) {
    if (!UUID.test(id)) redirect(destino("professores", "erro=salvar"));
    const { error } = await supabase
      .from("teachers")
      .update({ full_name: nome, phone: telefone || null })
      .eq("id", id);
    erro = Boolean(error);
  } else {
    const { error } = await supabase.from("teachers").insert({
      organization_id: reforcoId,
      full_name: nome,
      phone: telefone || null,
    });
    erro = Boolean(error);
  }

  redirect(destino("professores", erro ? "erro=salvar" : "ok=1"));
}

// Desativar tira o acesso do professor; as turmas dele continuam cadastradas.
export async function alternarProfessor(formData: FormData) {
  const { supabase } = await exigirReforco();

  const id = texto(formData, "id");
  if (!UUID.test(id)) redirect(destino("professores", "erro=salvar"));
  const ativar = texto(formData, "ativar") === "1";

  const { error } = await supabase.from("teachers").update({ active: ativar }).eq("id", id);
  if (!error && !ativar) {
    await supabase.rpc("revoke_teacher_access", { p_teacher: id });
  }

  redirect(destino("professores", error ? "erro=salvar" : "ok=1"));
}

export async function gerarConviteProfessor(formData: FormData) {
  const { supabase } = await exigirReforco();

  const professor = texto(formData, "professor");
  if (!UUID.test(professor)) redirect(destino("professores", "erro=salvar"));

  const { data: token, error } = await supabase.rpc("create_teacher_invite", {
    p_teacher: professor,
  });
  if (error || typeof token !== "string") redirect(destino("professores", "erro=salvar"));

  const cabecalhos = await headers();
  const host = cabecalhos.get("x-forwarded-host") ?? cabecalhos.get("host") ?? "localhost:3000";
  const protocolo =
    cabecalhos.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const link = `${protocolo}://${host}/convite-professor/${token}`;

  (await cookies()).set("convite_professor_novo", JSON.stringify({ t: professor, l: link }), {
    httpOnly: true,
    sameSite: "lax",
    secure: protocolo === "https",
    path: "/painel",
    maxAge: 300,
  });

  redirect(destino("professores"));
}

export async function removerAcessoProfessor(formData: FormData) {
  const { supabase } = await exigirReforco();

  const professor = texto(formData, "professor");
  if (!UUID.test(professor)) redirect(destino("professores", "erro=salvar"));

  const { error } = await supabase.rpc("revoke_teacher_access", { p_teacher: professor });
  redirect(destino("professores", error ? "erro=salvar" : "ok=1"));
}

// ------------------------------- TURMAS -------------------------------

export async function salvarTurma(formData: FormData) {
  const { supabase, reforcoId } = await exigirReforco();

  const id = texto(formData, "id");
  const nome = texto(formData, "nome");
  const professor = texto(formData, "professor");
  const inicio = texto(formData, "inicio");
  const fim = texto(formData, "fim");

  const dias = [
    ...new Set(
      formData
        .getAll("dias")
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
    ),
  ].sort((a, b) => a - b);

  if (nome.length < 2 || nome.length > 80) redirect(destino("turmas", "erro=nome"));
  if (!UUID.test(professor)) redirect(destino("turmas", "erro=professor"));
  if (dias.length === 0) redirect(destino("turmas", "erro=dias"));

  const hora = /^\d{2}:\d{2}$/;
  if (!hora.test(inicio) || !hora.test(fim) || fim <= inicio) {
    redirect(destino("turmas", "erro=horario"));
  }

  const campos = {
    name: nome,
    teacher_id: professor,
    weekdays: dias,
    start_time: inicio,
    end_time: fim,
  };

  let erro = false;
  if (id) {
    if (!UUID.test(id)) redirect(destino("turmas", "erro=salvar"));
    const { error } = await supabase.from("classes").update(campos).eq("id", id);
    erro = Boolean(error);
  } else {
    const { error } = await supabase
      .from("classes")
      .insert({ organization_id: reforcoId, ...campos });
    erro = Boolean(error);
  }

  redirect(destino("turmas", erro ? "erro=salvar" : "ok=1"));
}

// Só apaga turmas sem alunos (o banco recusa se ainda houver alunos nela).
export async function apagarTurma(formData: FormData) {
  const { supabase } = await exigirReforco();

  const id = texto(formData, "id");
  if (!UUID.test(id)) redirect(destino("turmas", "erro=salvar"));

  const { error } = await supabase.from("classes").delete().eq("id", id);
  redirect(destino("turmas", error ? "erro=turma_com_alunos" : "ok=1"));
}
