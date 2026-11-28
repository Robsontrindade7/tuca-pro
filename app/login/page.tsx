"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function traduzir(mensagem: string) {
  const texto = mensagem.toLowerCase();
  if (texto.includes("invalid login credentials")) {
    return "E-mail ou senha incorretos.";
  }
  if (texto.includes("signups not allowed")) {
    return "O cadastro está fechado. Peça um convite ao responsável pelo sistema.";
  }
  if (texto.includes("already registered")) {
    return "Este e-mail já tem cadastro. Use a opção Entrar.";
  }
  if (texto.includes("email not confirmed")) {
    return "Confirme seu e-mail antes de entrar. Procure a mensagem na sua caixa de entrada.";
  }
  if (texto.includes("password should be at least")) {
    return "A senha precisa ter pelo menos 6 caracteres.";
  }
  return "Não foi possível concluir. Confira os dados e tente de novo.";
}

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    setMensagem("");

    const { error } =
      modo === "entrar"
        ? await supabase.auth.signInWithPassword({ email, password: senha })
        : await supabase.auth.signUp({ email, password: senha });

    setCarregando(false);
    if (error) {
      setMensagem(traduzir(error.message));
      return;
    }
    router.push("/painel");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image
            src="/tucano-logo.png"
            alt="Tucano"
            width={144}
            height={144}
            priority
            unoptimized
            className="h-36 w-36"
          />
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight">Tucano</h1>
          <p className="mt-1 text-sm text-muted">
            Gestão e cobrança para reforço escolar
          </p>
        </div>

        <div className="card">
          <h2 className="section-title mb-5">
            {modo === "entrar" ? "Entrar" : "Criar conta"}
          </h2>

          <form onSubmit={enviar} className="space-y-4">
            <div>
              <label htmlFor="email" className="label">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field"
              />
            </div>
            <div>
              <label htmlFor="senha" className="label">
                Senha
              </label>
              <input
                id="senha"
                type="password"
                required
                minLength={6}
                autoComplete={modo === "entrar" ? "current-password" : "new-password"}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="field"
              />
              {modo === "criar" && (
                <p className="mt-1.5 text-xs text-muted">Mínimo de 6 caracteres.</p>
              )}
            </div>

            {mensagem && (
              <p role="alert" className="alert-error">
                {mensagem}
              </p>
            )}

            <button
              type="submit"
              disabled={carregando}
              className="btn btn-primary w-full !py-3"
            >
              {carregando
                ? "Aguarde..."
                : modo === "entrar"
                  ? "Entrar"
                  : "Criar conta"}
            </button>
          </form>
        </div>

        <button
          type="button"
          onClick={() => {
            setModo(modo === "entrar" ? "criar" : "entrar");
            setMensagem("");
          }}
          className="mt-5 w-full text-center text-sm font-semibold text-ink-soft underline underline-offset-4"
        >
          {modo === "entrar" ? "Ainda não tenho conta" : "Já tenho conta"}
        </button>
      </div>
    </main>
  );
}
