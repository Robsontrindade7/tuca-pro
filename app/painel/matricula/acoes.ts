"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DATA, UUID } from "@/lib/format";

type Aba = "dados" | "relatorios" | "documentos";

function destino(aluno: string, aba: Aba, extra?: string) {
  return `/painel/matricula?aluno=${aluno}&aba=${aba}${extra ? `&${extra}` : ""}`;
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

function alunoDoForm(formData: FormData) {
  const id = texto(formData, "aluno");
  if (!UUID.test(id)) redirect("/painel/alunos");
  return id;
}

// Cria um relatório novo (rascunho ou já publicado) ou atualiza um existente.
export async function salvarRelatorio(formData: FormData) {
  const { supabase, reforcoId } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const id = texto(formData, "id");
  const titulo = texto(formData, "titulo");
  const periodo = texto(formData, "periodo").slice(0, 60);
  const data = texto(formData, "data");
  const corpo = texto(formData, "corpo");
  const publicar = texto(formData, "acao") === "publicar";

  if (titulo.length < 2 || titulo.length > 120) {
    redirect(destino(aluno, "relatorios", "erro=titulo"));
  }
  if (corpo.length < 2 || corpo.length > 8000) {
    redirect(destino(aluno, "relatorios", "erro=texto"));
  }
  if (data && !DATA.test(data)) {
    redirect(destino(aluno, "relatorios", "erro=data"));
  }

  const agora = new Date().toISOString();
  const campos = {
    title: titulo,
    period: periodo || null,
    body: corpo,
    ...(data ? { report_date: data } : {}),
    updated_at: agora,
  };

  let erro = false;

  if (id) {
    if (!UUID.test(id)) redirect(destino(aluno, "relatorios", "erro=salvar"));
    const { error } = await supabase
      .from("student_reports")
      .update(campos)
      .eq("id", id)
      .eq("student_id", aluno);
    erro = Boolean(error);
  } else {
    const { error } = await supabase.from("student_reports").insert({
      organization_id: reforcoId,
      student_id: aluno,
      ...campos,
      status: publicar ? "published" : "draft",
      published_at: publicar ? agora : null,
    });
    erro = Boolean(error);
  }

  redirect(destino(aluno, "relatorios", erro ? "erro=salvar" : "ok=1"));
}

// Publica um rascunho ou volta um relatório publicado para rascunho.
export async function alterarPublicacao(formData: FormData) {
  const { supabase } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const id = texto(formData, "id");
  if (!UUID.test(id)) redirect(destino(aluno, "relatorios", "erro=salvar"));

  const publicar = texto(formData, "publicar") === "1";
  const agora = new Date().toISOString();

  const { error } = await supabase
    .from("student_reports")
    .update(
      publicar
        ? { status: "published", published_at: agora, updated_at: agora }
        : { status: "draft", published_at: null, updated_at: agora }
    )
    .eq("id", id)
    .eq("student_id", aluno);

  redirect(destino(aluno, "relatorios", error ? "erro=salvar" : "ok=1"));
}

export async function apagarRelatorio(formData: FormData) {
  const { supabase } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const id = texto(formData, "id");
  if (!UUID.test(id)) redirect(destino(aluno, "relatorios", "erro=salvar"));

  const { error } = await supabase
    .from("student_reports")
    .delete()
    .eq("id", id)
    .eq("student_id", aluno);

  redirect(destino(aluno, "relatorios", error ? "erro=salvar" : "ok=1"));
}

// Apaga o arquivo do armazenamento e o registro do documento.
export async function apagarDocumento(formData: FormData) {
  const { supabase } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const id = texto(formData, "id");
  if (!UUID.test(id)) redirect(destino(aluno, "documentos", "erro=salvar"));

  const { data: documento } = await supabase
    .from("student_documents")
    .select("id, storage_path")
    .eq("id", id)
    .eq("student_id", aluno)
    .maybeSingle();
  if (!documento) redirect(destino(aluno, "documentos", "erro=salvar"));

  await supabase.storage.from("student-documents").remove([documento.storage_path]);

  const { error } = await supabase
    .from("student_documents")
    .delete()
    .eq("id", documento.id);

  redirect(destino(aluno, "documentos", error ? "erro=salvar" : "ok=1"));
}

// Gera o link de convite de um responsável. O link só é mostrado logo depois,
// guardado por 5 minutos num cookie privado; no banco fica apenas o carimbo (hash).
export async function gerarConvite(formData: FormData) {
  const { supabase } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const responsavel = texto(formData, "responsavel");
  if (!UUID.test(responsavel)) redirect(destino(aluno, "dados", "erro=salvar"));

  const { data: token, error } = await supabase.rpc("create_guardian_invite", {
    p_guardian: responsavel,
  });
  if (error || typeof token !== "string") redirect(destino(aluno, "dados", "erro=salvar"));

  const cabecalhos = await headers();
  const host = cabecalhos.get("x-forwarded-host") ?? cabecalhos.get("host") ?? "localhost:3000";
  const protocolo =
    cabecalhos.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const link = `${protocolo}://${host}/convite/${token}`;

  (await cookies()).set("convite_novo", JSON.stringify({ g: responsavel, l: link }), {
    httpOnly: true,
    sameSite: "lax",
    secure: protocolo === "https",
    path: "/painel",
    maxAge: 300,
  });

  redirect(destino(aluno, "dados"));
}

// Remove o acesso do responsável (e de outros cadastros com o mesmo CPF).
export async function removerAcesso(formData: FormData) {
  const { supabase } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const responsavel = texto(formData, "responsavel");
  if (!UUID.test(responsavel)) redirect(destino(aluno, "dados", "erro=salvar"));

  const { error } = await supabase.rpc("revoke_guardian_access", {
    p_guardian: responsavel,
  });

  redirect(destino(aluno, "dados", error ? "erro=salvar" : "ok=1"));
}
