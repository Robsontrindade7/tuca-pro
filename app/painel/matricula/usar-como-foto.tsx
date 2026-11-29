"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { reduzirImagem } from "@/lib/imagem";

// Pega uma foto já enviada (endereço temporário e privado), reduz e grava como
// foto de perfil do aluno, no mesmo lugar da foto enviada pela aba Dados.
export function UsarComoFoto({
  reforcoId,
  alunoId,
  url,
}: {
  reforcoId: string;
  alunoId: string;
  url: string;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");

  async function usar() {
    setOcupado(true);
    setMensagem("");
    try {
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      const foto = await reduzirImagem(await resposta.blob(), 600, 0.82);

      const supabase = createClient();
      const caminho = `${reforcoId}/${alunoId}.jpg`;

      const { error } = await supabase.storage
        .from("student-photos")
        .upload(caminho, foto, {
          upsert: true,
          contentType: "image/jpeg",
          cacheControl: "0",
        });
      if (error) throw error;

      const { error: erroAluno } = await supabase
        .from("students")
        .update({ photo_path: caminho })
        .eq("id", alunoId);
      if (erroAluno) throw erroAluno;

      router.refresh();
    } catch (erro) {
      console.error("Falha ao definir a foto de perfil:", erro);
      setMensagem("Não foi possível usar esta foto.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={usar}
        disabled={ocupado}
        className="btn btn-secondary btn-sm"
      >
        {ocupado ? "Aguarde..." : "Usar como foto de perfil"}
      </button>
      {mensagem && (
        <span role="alert" className="text-xs font-semibold text-bad">
          {mensagem}
        </span>
      )}
    </span>
  );
}
