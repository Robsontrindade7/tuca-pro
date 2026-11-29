// Reduz uma imagem no próprio navegador e devolve um JPEG leve.
// Só deve ser chamada em componentes de cliente (usa canvas).
export async function reduzirImagem(
  origem: Blob,
  maior = 1600,
  qualidade = 0.85
): Promise<Blob> {
  const imagem = await createImageBitmap(origem);
  const escala = Math.min(1, maior / Math.max(imagem.width, imagem.height));
  const largura = Math.max(1, Math.round(imagem.width * escala));
  const altura = Math.max(1, Math.round(imagem.height * escala));

  const quadro = document.createElement("canvas");
  quadro.width = largura;
  quadro.height = altura;
  const contexto = quadro.getContext("2d");
  if (!contexto) throw new Error("canvas indisponível");

  // Fundo branco: PNGs transparentes não ficam pretos no JPEG.
  contexto.fillStyle = "#ffffff";
  contexto.fillRect(0, 0, largura, altura);
  contexto.drawImage(imagem, 0, 0, largura, altura);
  imagem.close();

  return await new Promise<Blob>((resolve, reject) => {
    quadro.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("falha ao gerar imagem"))),
      "image/jpeg",
      qualidade
    );
  });
}