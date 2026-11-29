"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { reduzirImagem } from "@/lib/imagem";

const LIMITE = 10 * 1024 * 1024; // 10 MB

const POR_EXTENSAO: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const EXTENSAO_FINAL: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "image/jpeg": "jpg",
};

function tipoDoArquivo(arquivo: File): string | null {
  if (arquivo.type && (arquivo.type.startsWith("image/") || arquivo.type in EXTENSAO_FINAL)) {
    return arquivo.type;
  }
  const extensao = arquivo.name.split(".").pop()?.toLowerCase() ?? "";
  return POR_EXTENSAO[extensao] ?? null;
}

function novoId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function EnviarDocumento({
  reforcoId,
  alunoId,
  papel,
}: {
  reforcoId: string;
  alunoId: string;
  papel: "staff" | "guardian";
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    const arquivo = dados.get("arquivo");
    const categoria = String(dados.get("categoria") ?? "other");

    if (!(arquivo instanceof File) || arquivo.size === 0) {
      setMensagem("Escolha um arquivo.");
      return;
    }
    if (arquivo.size > LIMITE) {
      setMensagem("O arquivo passa de 10 MB. Escolha um menor.");
      return;
    }
    const tipo = tipoDoArquivo(arquivo);
    if (!tipo) {
      setMensagem("Tipo não aceito. Envie foto, PDF ou documento do Word.");
      return;
    }

    setOcupado(true);
    setMensagem("");
    try {
      let conteudo: Blob = arquivo;
      let mime = tipo;
      let nome = arquivo.name.slice(0, 200);

      // Fotos são reduzidas e convertidas para JPEG: envio rápido e arquivo leve.
      if (tipo.startsWith("image/")) {
        conteudo = await reduzirImagem(arquivo, 1600, 0.85);
        mime = "image/jpeg";
        nome = `${nome.replace(/\.[^.]+$/, "").slice(0, 190)}.jpg`;
      }
      if (conteudo.size > LIMITE) {
        setMensagem("O arquivo passa de 10 MB. Escolha um menor.");
        return;
      }

      const id = novoId();
      const caminho = `${reforcoId}/${alunoId}/${id}.${EXTENSAO_FINAL[mime]}`;
      const supabase = createClient();

      const { error } = await supabase.storage
        .from("student-documents")
        .upload(caminho, conteudo, { contentType: mime, upsert: false });
      if (error) throw error;

      const { error: erroLinha } = await supabase.from("student_documents").insert({
        id,
        organization_id: reforcoId,
        student_id: alunoId,
        category: categoria,
        file_name: nome,
        storage_path: caminho,
        mime_type: mime,
        size_bytes: conteudo.size,
        uploaded_by_role: papel,
      });
      if (erroLinha) {
        await supabase.storage.from("student-documents").remove([caminho]);
        throw erroLinha;
      }

      formulario.current?.reset();
      router.refresh();
    } catch (erro) {
      console.error("Falha ao enviar o documento:", erro);
      setMensagem("Não foi possível enviar o arquivo. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form ref={formulario} onSubmit={enviar} className="card space-y-4">
      <h2 className="section-title">Enviar documento</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Tipo</span>
          <select name="categoria" defaultValue="photo" className="field">
            <option value="photo">Foto do aluno</option>
            <option value="school_report">Boletim ou relatório escolar</option>
            <option value="other">Outro</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Arquivo</span>
          <input
            name="arquivo"
            type="file"
            required
            accept="image/*,.pdf,.doc,.docx"
            className="field !py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-3 file:py-1.5 file:text-sm file:font-bold file:text-ink"
          />
        </label>
      </div>

      <p className="text-xs text-muted">
        Fotos, PDF e Word, até 10 MB cada. Os arquivos ficam privados: só a equipe e os
        responsáveis deste aluno veem.
      </p>

      {mensagem && (
        <p role="alert" className="alert-error">
          {mensagem}
        </p>
      )}

      <button type="submit" disabled={ocupado} className="btn btn-primary">
        {ocupado ? "Enviando..." : "Enviar"}
      </button>
    </form>
  );
}
