import type { createClient } from "@/lib/supabase/server";
import { apagarDocumento } from "./acoes";
import { UsarComoFoto } from "./usar-como-foto";

type Supa = Awaited<ReturnType<typeof createClient>>;

type Documento = {
  id: string;
  category: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_role: string;
  created_at: string;
};

const CATEGORIAS: Record<string, string> = {
  photo: "Foto do aluno",
  school_report: "Boletim ou relatório escolar",
  other: "Outro",
};

function tamanho(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function dataEnvio(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
}

export async function AbaDocumentos({
  supabase,
  reforcoId,
  alunoId,
}: {
  supabase: Supa;
  reforcoId: string;
  alunoId: string;
}) {
  const { data } = await supabase
    .from("student_documents")
    .select(
      "id, category, file_name, storage_path, mime_type, size_bytes, uploaded_by_role, created_at"
    )
    .eq("student_id", alunoId)
    .order("created_at", { ascending: false });

  // Os arquivos são privados: gera um endereço temporário (1 hora) para cada um.
  const itens = await Promise.all(
    ((data ?? []) as Documento[]).map(async (d) => {
      const ehImagem = d.mime_type.startsWith("image/");
      const { data: assinado } = await supabase.storage
        .from("student-documents")
        .createSignedUrl(
          d.storage_path,
          3600,
          ehImagem ? undefined : { download: d.file_name }
        );
      return { ...d, ehImagem, url: assinado?.signedUrl ?? null };
    })
  );

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Arquivos enviados pelos responsáveis deste aluno. Aqui você pode abrir, baixar e,
        nas fotos, usar como foto de perfil.
      </p>

      {itens.length === 0 ? (
        <p className="vazio">Nenhum documento enviado pelos responsáveis ainda.</p>
      ) : (
        <ul className="lista">
          {itens.map((d) => (
            <li key={d.id} className="flex flex-wrap items-start gap-4 px-4 py-4 md:px-5">
              {d.ehImagem && d.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={d.url}
                  alt=""
                  width={72}
                  height={72}
                  className="h-[72px] w-[72px] shrink-0 rounded-xl bg-paper object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="inline-flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-xl bg-brand-soft text-sm font-extrabold uppercase text-ink"
                >
                  {d.file_name.split(".").pop()?.slice(0, 4) ?? "arq"}
                </span>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <p className="truncate font-bold">{d.file_name}</p>
                  <p className="text-xs text-muted">
                    {CATEGORIAS[d.category] ?? "Outro"} · {tamanho(d.size_bytes)} · enviado em{" "}
                    {dataEnvio(d.created_at)} ·{" "}
                    {d.uploaded_by_role === "guardian" ? "pelo responsável" : "pela equipe"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {d.url && (
                    <a
                      href={d.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      {d.ehImagem ? "Abrir" : "Baixar"}
                    </a>
                  )}

                  {d.ehImagem && d.url && (
                    <UsarComoFoto reforcoId={reforcoId} alunoId={alunoId} url={d.url} />
                  )}

                  <details>
                    <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                      Excluir
                    </summary>
                    <form action={apagarDocumento} className="mt-2 flex flex-wrap items-center gap-3">
                      <input type="hidden" name="aluno" value={alunoId} />
                      <input type="hidden" name="id" value={d.id} />
                      <p className="text-sm font-semibold text-bad">
                        Excluir este arquivo de forma definitiva?
                      </p>
                      <button type="submit" className="btn btn-sm bg-bad text-white hover:opacity-90">
                        Confirmar exclusão
                      </button>
                    </form>
                  </details>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
