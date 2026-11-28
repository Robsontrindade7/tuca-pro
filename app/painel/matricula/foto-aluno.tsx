"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "../ui";

// Reduz a foto no próprio navegador (até 600 px, JPEG): envio rápido e arquivo leve.
async function reduzir(arquivo: File, maior = 600): Promise<Blob> {
  const imagem = await createImageBitmap(arquivo);
  const escala = Math.min(1, maior / Math.max(imagem.width, imagem.height));
  const largura = Math.max(1, Math.round(imagem.width * escala));
  const altura = Math.max(1, Math.round(imagem.height * escala));

  const quadro = document.createElement("canvas");
  quadro.width = largura;
  quadro.height = altura;
  const contexto = quadro.getContext("2d");
  if (!contexto) throw new Error("canvas indisponível");

  contexto.fillStyle = "#ffffff";
  contexto.fillRect(0, 0, largura, altura);
  contexto.drawImage(imagem, 0, 0, largura, altura);
  imagem.close();

  return await new Promise<Blob>((resolve, reject) => {
    quadro.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("falha ao gerar imagem"))),
      "image/jpeg",
      0.82
    );
  });
}

export function FotoAluno({
  reforcoId,
  alunoId,
  nome,
  urlAtual,
  temFoto,
}: {
  reforcoId: string;
  alunoId: string;
  nome: string;
  urlAtual: string | null;
  temFoto: boolean;
}) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");

  const caminho = `${reforcoId}/${alunoId}.jpg`;

  async function enviar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    if (!arquivo.type.startsWith("image/")) {
      setMensagem("Escolha um arquivo de imagem (JPG ou PNG).");
      return;
    }

    setOcupado(true);
    setMensagem("");
    try {
      const supabase = createClient();
      const imagem = await reduzir(arquivo);

      const { error } = await supabase.storage
        .from("student-photos")
        .upload(caminho, imagem, {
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
      console.error("Falha ao enviar a foto:", erro);
      setMensagem("Não foi possível enviar a foto. Tente outra imagem.");
    } finally {
      setOcupado(false);
    }
  }

  async function remover() {
    setOcupado(true);
    setMensagem("");
    try {
      const supabase = createClient();
      const { error } = await supabase.storage
        .from("student-photos")
        .remove([caminho]);
      if (error) throw error;

      const { error: erroAluno } = await supabase
        .from("students")
        .update({ photo_path: null })
        .eq("id", alunoId);
      if (erroAluno) throw erroAluno;

      router.refresh();
    } catch (erro) {
      console.error("Falha ao remover a foto:", erro);
      setMensagem("Não foi possível remover a foto.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-5">
      <Avatar nome={nome} url={urlAtual} tamanho={96} />

      <div className="min-w-0">
        <p className="text-sm font-bold text-ink">Foto do aluno</p>
        <p className="mt-0.5 text-xs text-muted">
          Fica privada: só a equipe do reforço vê.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => entrada.current?.click()}
            disabled={ocupado}
            className="btn btn-secondary btn-sm"
          >
            {ocupado ? "Aguarde..." : temFoto ? "Trocar foto" : "Enviar foto"}
          </button>
          {temFoto && (
            <button
              type="button"
              onClick={remover}
              disabled={ocupado}
              className="btn btn-quiet btn-sm"
            >
              Remover
            </button>
          )}
        </div>

        <input
          ref={entrada}
          type="file"
          accept="image/*"
          onChange={enviar}
          className="hidden"
        />

        {mensagem && (
          <p role="alert" className="mt-2 text-sm font-semibold text-bad">
            {mensagem}
          </p>
        )}
      </div>
    </div>
  );
}
