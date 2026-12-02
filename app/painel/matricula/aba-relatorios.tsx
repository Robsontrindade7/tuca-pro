import type { createClient } from "@/lib/supabase/server";
import { dataBR, hojeSP } from "@/lib/format";
import { alterarPublicacao, apagarRelatorio, salvarRelatorio } from "./acoes";

type Supa = Awaited<ReturnType<typeof createClient>>;

type Relatorio = {
  id: string;
  title: string;
  period: string | null;
  body: string;
  report_date: string;
  status: string;
  author_role: string;
};

export async function AbaRelatorios({
  supabase,
  alunoId,
}: {
  supabase: Supa;
  alunoId: string;
}) {
  const { data } = await supabase
    .from("student_reports")
    .select("id, title, period, body, report_date, status, author_role")
    .eq("student_id", alunoId)
    .order("report_date", { ascending: false })
    .order("created_at", { ascending: false });

  const relatorios = (data ?? []) as Relatorio[];

  return (
    <div className="space-y-6">
      <details className="card">
        <summary className="resumo">
          <span>Novo relatório</span>
          <span className="btn btn-secondary btn-sm">Abrir</span>
        </summary>

        <form action={salvarRelatorio} className="mt-6 space-y-4">
          <input type="hidden" name="aluno" value={alunoId} />

          <label className="block">
            <span className="label">Título</span>
            <input name="titulo" required minLength={2} maxLength={120} className="field" />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="label">Período (opcional)</span>
              <input name="periodo" maxLength={60} placeholder="Ex.: 1º bimestre" className="field" />
            </label>
            <label className="block">
              <span className="label">Data</span>
              <input name="data" type="date" defaultValue={hojeSP()} className="field" />
            </label>
          </div>

          <label className="block">
            <span className="label">Texto</span>
            <textarea name="corpo" required minLength={2} maxLength={8000} rows={8} className="field" />
          </label>

          <div className="flex flex-wrap gap-3">
            <button type="submit" name="acao" value="rascunho" className="btn btn-secondary">
              Salvar rascunho
            </button>
            <button type="submit" name="acao" value="publicar" className="btn btn-primary">
              Salvar e publicar
            </button>
          </div>
          <p className="text-xs text-muted">
            Rascunhos aparecem só para a equipe. Os pais veem o relatório depois de publicado.
          </p>
        </form>
      </details>

      {relatorios.length === 0 ? (
        <p className="vazio">Nenhum relatório ainda. Abra “Novo relatório” para começar.</p>
      ) : (
        <ul className="lista">
          {relatorios.map((r) => {
            const publicado = r.status === "published";
            return (
              <li key={r.id} className="space-y-3 px-4 py-4 md:px-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold">{r.title}</p>
                    {r.author_role === "teacher" && (
                      <p className="text-xs font-bold text-ink-soft">Escrito pelo professor</p>
                    )}
                    <p className="text-xs text-muted">
                      {dataBR(r.report_date)}
                      {r.period ? ` · ${r.period}` : ""}
                    </p>
                  </div>
                  <span className={`badge ${publicado ? "badge-ok" : "badge-neutral"}`}>
                    {publicado ? "Publicado" : "Rascunho"}
                  </span>
                </div>

                <details>
                  <summary className="cursor-pointer text-sm font-bold text-ink-soft">
                    Ver texto
                  </summary>
                  <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{r.body}</p>
                </details>

                <div className="flex flex-wrap items-center gap-2">
                  <form action={alterarPublicacao}>
                    <input type="hidden" name="aluno" value={alunoId} />
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="publicar" value={publicado ? "0" : "1"} />
                    <button
                      type="submit"
                      className={`btn btn-sm ${publicado ? "btn-secondary" : "btn-primary"}`}
                    >
                      {publicado ? "Voltar para rascunho" : "Publicar"}
                    </button>
                  </form>

                  <details className="w-full">
                    <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                      Editar
                    </summary>
                    <form action={salvarRelatorio} className="mt-3 space-y-4 rounded-xl border border-line p-4">
                      <input type="hidden" name="aluno" value={alunoId} />
                      <input type="hidden" name="id" value={r.id} />

                      <label className="block">
                        <span className="label">Título</span>
                        <input
                          name="titulo"
                          required
                          minLength={2}
                          maxLength={120}
                          defaultValue={r.title}
                          className="field"
                        />
                      </label>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block">
                          <span className="label">Período</span>
                          <input name="periodo" maxLength={60} defaultValue={r.period ?? ""} className="field" />
                        </label>
                        <label className="block">
                          <span className="label">Data</span>
                          <input name="data" type="date" defaultValue={r.report_date} className="field" />
                        </label>
                      </div>
                      <label className="block">
                        <span className="label">Texto</span>
                        <textarea
                          name="corpo"
                          required
                          minLength={2}
                          maxLength={8000}
                          rows={8}
                          defaultValue={r.body}
                          className="field"
                        />
                      </label>
                      <button type="submit" name="acao" value="salvar" className="btn btn-primary btn-sm">
                        Salvar alterações
                      </button>
                    </form>
                  </details>

                  <details className="w-full">
                    <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                      Excluir
                    </summary>
                    <form action={apagarRelatorio} className="mt-3 flex flex-wrap items-center gap-3">
                      <input type="hidden" name="aluno" value={alunoId} />
                      <input type="hidden" name="id" value={r.id} />
                      <p className="text-sm font-semibold text-bad">
                        Excluir este relatório de forma definitiva?
                      </p>
                      <button type="submit" className="btn btn-sm bg-bad text-white hover:opacity-90">
                        Confirmar exclusão
                      </button>
                    </form>
                  </details>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
