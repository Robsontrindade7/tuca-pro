import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { Aviso, Cabecalho, Sucesso } from "../ui";
import { AcessoProfessor } from "./acesso-professor";
import { alternarProfessor, apagarTurma, salvarProfessor, salvarTurma } from "./acoes";

export const instant = false;

const DIAS = [
  { n: 1, r: "Seg" },
  { n: 2, r: "Ter" },
  { n: 3, r: "Qua" },
  { n: 4, r: "Qui" },
  { n: 5, r: "Sex" },
  { n: 6, r: "Sáb" },
  { n: 7, r: "Dom" },
];

const ERROS: Record<string, string> = {
  nome: "Informe um nome com pelo menos 2 letras.",
  professor: "Escolha o professor da turma.",
  dias: "Marque pelo menos um dia da semana.",
  horario: "Informe o horário de início e de fim, e o fim deve ser depois do início.",
  turma_com_alunos: "Esta turma ainda tem alunos. Mova os alunos para outra turma antes de excluir.",
  salvar: "Não foi possível salvar. Confira os dados e tente de novo.",
};

const PILULA =
  "inline-flex min-w-14 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink-soft transition peer-checked:border-brand-strong peer-checked:bg-brand peer-checked:text-ink peer-focus-visible:ring-4 peer-focus-visible:ring-brand/40";

type Professor = { id: string; full_name: string; phone: string | null; active: boolean };
type Turma = {
  id: string;
  name: string;
  teacher_id: string;
  weekdays: number[] | null;
  start_time: string | null;
  end_time: string | null;
};

function CamposTurma({
  turma,
  professores,
}: {
  turma?: Turma;
  professores: Professor[];
}) {
  const marcados = new Set<number>(turma?.weekdays ?? []);
  return (
    <>
      <label className="block">
        <span className="label">Nome da turma</span>
        <input
          name="nome"
          required
          minLength={2}
          maxLength={80}
          defaultValue={turma?.name ?? ""}
          placeholder="Ex.: Turma da manhã"
          className="field"
        />
      </label>

      <label className="block">
        <span className="label">Professor</span>
        <select name="professor" required defaultValue={turma?.teacher_id ?? ""} className="field">
          <option value="" disabled>
            Escolha
          </option>
          {professores.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name}
              {p.active ? "" : " (inativo)"}
            </option>
          ))}
        </select>
      </label>

      <fieldset>
        <legend className="label">Dias da semana</legend>
        <div className="flex flex-wrap gap-2">
          {DIAS.map((d) => (
            <label key={d.n}>
              <input
                type="checkbox"
                name="dias"
                value={d.n}
                defaultChecked={marcados.has(d.n)}
                className="peer sr-only"
              />
              <span className={PILULA}>{d.r}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Horário de início</span>
          <input
            name="inicio"
            type="time"
            required
            defaultValue={turma?.start_time?.slice(0, 5) ?? ""}
            className="field"
          />
        </label>
        <label className="block">
          <span className="label">Horário de fim</span>
          <input
            name="fim"
            type="time"
            required
            defaultValue={turma?.end_time?.slice(0, 5) ?? ""}
            className="field"
          />
        </label>
      </div>
    </>
  );
}

export default async function Equipe({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; erro?: string; ok?: string }>;
}) {
  await connection();
  const { aba: abaParam, erro, ok } = await searchParams;
  const aba = abaParam === "professores" ? "professores" : "turmas";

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

  const { data: dadosProfessores } = await supabase
    .from("teachers")
    .select("id, full_name, phone, active")
    .order("full_name");
  const professores = (dadosProfessores ?? []) as Professor[];

  const { data: dadosTurmas } = await supabase
    .from("classes")
    .select("id, name, teacher_id, weekdays, start_time, end_time")
    .order("name");
  const turmas = (dadosTurmas ?? []) as Turma[];

  const { data: dadosAlunos } = await supabase
    .from("students")
    .select("id, full_name, class_id")
    .order("full_name");
  const alunos = (dadosAlunos ?? []) as { id: string; full_name: string; class_id: string | null }[];

  const nomeDoProfessor = new Map(professores.map((p) => [p.id, p.full_name]));
  const ativos = professores.filter((p) => p.active);

  const abas = [
    { id: "turmas", rotulo: "Turmas" },
    { id: "professores", rotulo: "Professores" },
  ];

  return (
    <>
      <Cabecalho
        titulo="Equipe"
        descricao="Professores, turmas e os dias e horários de cada uma."
      />

      <nav aria-label="Seções" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {abas.map((a) => (
          <Link
            key={a.id}
            href={`/painel/equipe?aba=${a.id}`}
            aria-current={a.id === aba ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-3 text-sm font-bold transition ${
              a.id === aba
                ? "border-brand-strong text-ink"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {a.rotulo}
          </Link>
        ))}
      </nav>

      {erro && <Aviso>{ERROS[erro] ?? ERROS.salvar}</Aviso>}
      {ok && <Sucesso>Salvo com sucesso.</Sucesso>}

      {/* ----------------------------- TURMAS ----------------------------- */}
      {aba === "turmas" && (
        <div className="space-y-6">
          {ativos.length === 0 ? (
            <p className="vazio">
              Cadastre um professor primeiro, na aba{" "}
              <Link
                href="/painel/equipe?aba=professores"
                className="font-bold text-ink underline underline-offset-4"
              >
                Professores
              </Link>
              .
            </p>
          ) : (
            <details className="card" open={Boolean(erro)}>
              <summary className="resumo">
                <span>Nova turma</span>
                <span className="btn btn-secondary btn-sm">Abrir</span>
              </summary>
              <form action={salvarTurma} className="mt-6 space-y-4">
                <CamposTurma professores={ativos} />
                <button type="submit" className="btn btn-primary">
                  Criar turma
                </button>
              </form>
            </details>
          )}

          {turmas.length === 0 ? (
            <p className="vazio">Nenhuma turma ainda.</p>
          ) : (
            <ul className="lista">
              {turmas.map((t) => {
                const alunosDaTurma = alunos.filter((a) => a.class_id === t.id);
                const dias = DIAS.filter((d) => (t.weekdays ?? []).includes(d.n));
                return (
                  <li key={t.id} className="space-y-3 px-4 py-4 md:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold">{t.name}</p>
                        <p className="text-sm text-muted">
                          Professor(a): {nomeDoProfessor.get(t.teacher_id) ?? "—"}
                        </p>
                      </div>
                      <span className="badge badge-neutral">
                        {alunosDaTurma.length} {alunosDaTurma.length === 1 ? "aluno" : "alunos"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {dias.map((d) => (
                        <span key={d.n} className="badge bg-brand text-ink">
                          {d.r}
                        </span>
                      ))}
                      {t.start_time && t.end_time && (
                        <span className="text-sm font-bold">
                          {String(t.start_time).slice(0, 5)} às {String(t.end_time).slice(0, 5)}
                        </span>
                      )}
                    </div>

                    {alunosDaTurma.length > 0 && (
                      <details>
                        <summary className="cursor-pointer text-sm font-bold text-ink-soft">
                          Ver alunos
                        </summary>
                        <ul className="mt-2 space-y-1 text-sm">
                          {alunosDaTurma.map((a) => (
                            <li key={a.id}>
                              <Link
                                href={`/painel/matricula?aluno=${a.id}&aba=aulas`}
                                className="underline underline-offset-4"
                              >
                                {a.full_name}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}

                    <details>
                      <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                        Editar
                      </summary>
                      <form
                        action={salvarTurma}
                        className="mt-3 space-y-4 rounded-xl border border-line p-4"
                      >
                        <input type="hidden" name="id" value={t.id} />
                        <CamposTurma turma={t} professores={professores} />
                        <button type="submit" className="btn btn-primary btn-sm">
                          Salvar alterações
                        </button>
                      </form>
                    </details>

                    <details>
                      <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                        Excluir
                      </summary>
                      <form action={apagarTurma} className="mt-2 flex flex-wrap items-center gap-3">
                        <input type="hidden" name="id" value={t.id} />
                        <p className="text-sm font-semibold text-bad">
                          Excluir esta turma? Só é possível se ela não tiver alunos.
                        </p>
                        <button type="submit" className="btn btn-sm bg-bad text-white hover:opacity-90">
                          Confirmar exclusão
                        </button>
                      </form>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* --------------------------- PROFESSORES --------------------------- */}
      {aba === "professores" && (
        <div className="space-y-6">
          <details className="card" open={Boolean(erro)}>
            <summary className="resumo">
              <span>Novo professor</span>
              <span className="btn btn-secondary btn-sm">Abrir</span>
            </summary>
            <form action={salvarProfessor} className="mt-6 space-y-4">
              <label className="block">
                <span className="label">Nome completo</span>
                <input name="nome" required minLength={2} className="field" />
              </label>
              <label className="block">
                <span className="label">WhatsApp com DDD</span>
                <input name="telefone" inputMode="tel" className="field" />
              </label>
              <button type="submit" className="btn btn-primary">
                Cadastrar professor
              </button>
            </form>
          </details>

          {professores.length === 0 ? (
            <p className="vazio">Nenhum professor cadastrado ainda.</p>
          ) : (
            <ul className="lista">
              {professores.map((p) => {
                const minhasTurmas = turmas.filter((t) => t.teacher_id === p.id);
                return (
                  <li key={p.id} className="space-y-3 px-4 py-4 md:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold">{p.full_name}</p>
                        <p className="text-sm text-muted">
                          {p.phone ?? "Sem WhatsApp"} · {minhasTurmas.length}{" "}
                          {minhasTurmas.length === 1 ? "turma" : "turmas"}
                        </p>
                      </div>
                      <span className={`badge ${p.active ? "badge-ok" : "badge-neutral"}`}>
                        {p.active ? "Ativo" : "Inativo"}
                      </span>
                    </div>

                    <AcessoProfessor supabase={supabase} professor={p} />

                    <div className="flex flex-wrap items-start gap-2">
                      <details>
                        <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                          Editar
                        </summary>
                        <form
                          action={salvarProfessor}
                          className="mt-3 space-y-4 rounded-xl border border-line p-4"
                        >
                          <input type="hidden" name="id" value={p.id} />
                          <label className="block">
                            <span className="label">Nome completo</span>
                            <input name="nome" required minLength={2} defaultValue={p.full_name} className="field" />
                          </label>
                          <label className="block">
                            <span className="label">WhatsApp com DDD</span>
                            <input name="telefone" inputMode="tel" defaultValue={p.phone ?? ""} className="field" />
                          </label>
                          <button type="submit" className="btn btn-primary btn-sm">
                            Salvar alterações
                          </button>
                        </form>
                      </details>

                      <form action={alternarProfessor}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="ativar" value={p.active ? "0" : "1"} />
                        <button type="submit" className="btn btn-quiet btn-sm">
                          {p.active ? "Desativar (remove o acesso)" : "Reativar"}
                        </button>
                      </form>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
