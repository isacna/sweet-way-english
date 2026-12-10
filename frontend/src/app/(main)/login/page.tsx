"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { AuthShell } from "@/components/AuthShell";
import {
  classeAvisoErro,
  classeAvisoSucesso,
  classeBotaoAcao,
  classeCampo,
  classeLinkSuave,
  classeRotulo,
} from "@/components/formStyles";
import { apiFetch, limparUsuario, salvarUsuario } from "@/lib/api";
import { useCadastroAberto } from "@/lib/configuracao";
import { Captcha, useCaptcha } from "@/components/Captcha";

function LoginPageContent() {
  const searchParams = useSearchParams();
  const cadastroOk = searchParams.get("cadastro") === "ok";

  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  // Um só login para alunos e professores: o backend diz o papel e a tela leva cada um para a sua área.
  const cadastroAberto = useCadastroAberto() === true;
  // Anti-robô (Turnstile), quando o servidor tem as chaves
  const captcha = useCaptcha();

  // Quem chega ao login vai entrar de novo (ou foi mandado para cá pelo proxy.ts por estar sem sessão):
  // o usuário em cache é descartado para nenhuma tela mostrar um nome antigo.
  useEffect(() => {
    limparUsuario();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setCarregando(true);

    try {
      // O backend grava a sessão num cookie httpOnly; aqui só guardamos o usuário para a interface
      const res = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, senha, ...captcha.corpo }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErro(data.error || "Erro ao fazer login");
        setCarregando(false);
        captcha.renovar(); // o token já foi usado: o próximo envio precisa de outro
        return;
      }

      salvarUsuario(data.user);

      window.location.href = data.user.role === "professor" ? "/professor" : "/aluno";
    } catch {
      setErro("Não foi possível conectar ao servidor.");
      setCarregando(false);
    }
  }

  return (
    <AuthShell link={cadastroAberto ? { href: "/cadastro", rotulo: "Criar conta" } : { href: "/", rotulo: "Início" }}>
      <h1 className="text-[1.9rem] font-semibold leading-tight tracking-[-0.015em] text-white">Entrar</h1>
      <p className="mt-1.5 mb-6 text-ink-soft">Acesse sua conta com seu e-mail e senha.</p>

      {cadastroOk && (
        <p
          role="status"
          className={`mb-6 ${classeAvisoSucesso}`}
        >
          Conta criada com sucesso! Entre com seu e-mail e senha.
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className={classeRotulo}>
            E-mail
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="seu@email.com"
            required
            className={classeCampo}
            autoComplete="email"
          />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="senha" className={classeRotulo}>
              Senha
            </label>
            <Link
              href="/esqueci-senha"
              className="mb-1.5 text-sm font-medium text-white/80 underline decoration-white/30 underline-offset-4 transition-colors hover:text-white hover:decoration-white"
            >
              Esqueci minha senha
            </Link>
          </div>
          <input
            id="senha"
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder="••••••••"
            required
            className={classeCampo}
            autoComplete="current-password"
          />
        </div>

        {captcha.siteKey && (
          <Captcha key={captcha.chave} siteKey={captcha.siteKey} onToken={captcha.setToken} onErro={setErro} />
        )}

        {erro && (
          <p className={classeAvisoErro} role="alert">
            {erro}
          </p>
        )}

        <button
          type="submit"
          disabled={carregando || !captcha.pronto}
          className={`${classeBotaoAcao} mt-2 w-full`}
        >
          {carregando ? "Entrando..." : "Entrar"}
        </button>
      </form>

      {cadastroAberto && (
        <p className="mt-6 text-center text-sm text-ink-soft">
          Ainda não tem conta?{" "}
          <Link href="/cadastro" className={classeLinkSuave}>
            Criar conta
          </Link>
        </p>
      )}
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0d12]" />}>
      <LoginPageContent />
    </Suspense>
  );
}
