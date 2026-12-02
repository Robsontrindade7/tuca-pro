"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function traduzir(mensagem: string) {
  const texto = mensagem.toLowerCase();
  if (texto.includes("already registered") || texto.includes("already been registered")) {
    return "Este e-mail já tem cadastro. Use a opção “Já tenho conta”.";
  }
  if (texto.includes("invalid login credentials")) {
    return "E-mail ou senha incorretos.";
  }
  if (texto.includes("password should be at least")) {
    return "A senha precisa ter pelo menos 8 caracteres.";
  }
  if (texto.includes("signups not allowed")) {
    return "O cadastro está desativado. Peça ajuda ao reforço.";
  }
  if (texto.includes("email not confirmed")) {
    return "Seu e-mail ainda não foi confirmado. Peça ajuda ao reforço.";
  }
  return "Não foi possível concluir. Confira os dados e tente de novo.";
}

export function FormularioConvite({
  token,
  funcao = "accept_invite",
  destino = "/pais",
}: {
  token: string;
  funcao?: string;
  destino?: string;
}) {
  const router = useRouter();
  const supabase = createClient();
  const [modo, setModo] = useState<"criar" | "entrar">("criar");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setMensagem("");

    if (modo === "criar" && senha !== confirmar) {
      setMensagem("As senhas não são iguais.");
      return;
    }

    setCarregando(true);
    try {
      if (modo === "criar") {
        const { data, error } = await supabase.auth.signUp({ email, password: senha });
        if (error) {
          setMensagem(traduzir(error.message));
          return;
        }
        if (!data.session) {
          setMensagem(
            "Não foi possível entrar automaticamente. Use “Já tenho conta” para entrar com seu e-mail e senha."
          );
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password: senha,
        });
        if (error) {
          setMensagem(traduzir(error.message));
          return;
        }
      }

      const { error: erroConvite } = await supabase.rpc(funcao, {
        p_token: token,
      });
      if (erroConvite) {
        setMensagem("Este convite não é mais válido. Peça um novo link ao reforço.");
        return;
      }

      router.push(destino);
      router.refresh();
    } finally {
      setCarregando(false);
    }
  }

  return (
    <>
      <div className="card">
        <h2 className="section-title mb-5">
          {modo === "criar" ? "Criar meu acesso" : "Entrar com minha conta"}
        </h2>

        <form onSubmit={enviar} className="space-y-4">
          <label className="block">
            <span className="label">E-mail</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
            />
          </label>

          <label className="block">
            <span className="label">Senha</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete={modo === "criar" ? "new-password" : "current-password"}
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className="field"
            />
            {modo === "criar" && (
              <span className="mt-1.5 block text-xs text-muted">Mínimo de 8 caracteres.</span>
            )}
          </label>

          {modo === "criar" && (
            <label className="block">
              <span className="label">Repita a senha</span>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmar}
                onChange={(e) => setConfirmar(e.target.value)}
                className="field"
              />
            </label>
          )}

          {mensagem && (
            <p role="alert" className="alert-error">
              {mensagem}
            </p>
          )}

          <button type="submit" disabled={carregando} className="btn btn-primary w-full !py-3">
            {carregando ? "Aguarde..." : modo === "criar" ? "Criar acesso" : "Entrar"}
          </button>
        </form>
      </div>

      <button
        type="button"
        onClick={() => {
          setModo(modo === "criar" ? "entrar" : "criar");
          setMensagem("");
        }}
        className="mt-5 w-full text-center text-sm font-semibold text-ink-soft underline underline-offset-4"
      >
        {modo === "criar" ? "Já tenho conta" : "Ainda não tenho conta"}
      </button>

      <p className="mt-4 text-center text-xs text-muted">
        Anote bem o e-mail que usar aqui: é com ele que você vai entrar nas próximas vezes.
      </p>
    </>
  );
}
