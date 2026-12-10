"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Compass, Minus } from "lucide-react";
import { classeBotao } from "@/components/curso/ui";
import { apiFetch } from "@/lib/api";
import { useCadastroAberto } from "@/lib/configuracao";
import { lerErroApi } from "@/lib/curso";
import { limparRespostasNivel, type ResultadoNivel as Resultado } from "@/lib/nivelamento";

function rotuloModulo(slug: string) {
  const [nivel, modulo] = slug.split("-");
  return `${nivel.toUpperCase()} · Módulo ${Number(modulo.slice(1))}`;
}

/**
 * Resultado do teste de nível. Com `tentativaId` (aluno logado), oferece usar o resultado como ponto de partida;
 * sem ele (visitante), convida a criar a conta.
 */
export function ResultadoNivel({ resultado, onRefazer }: { resultado: Resultado; onRefazer?: () => void }) {
  const router = useRouter();
  const [aplicando, setAplicando] = useState(false);
  // Cadastro fechado pelo admin: o visitante só pode entrar com uma conta que a escola criou
  const cadastroAberto = useCadastroAberto() !== false;
  const [erro, setErro] = useState("");
  const inicio = resultado.pontoPartida.endsWith("-m01") && resultado.blocosDominados === 0;

  async function aplicar() {
    if (!resultado.tentativaId || aplicando) return;
    setAplicando(true);
    setErro("");
    try {
      const res = await apiFetch("/curso/nivelamento/aplicar", {
        method: "POST",
        body: JSON.stringify({ tentativaId: resultado.tentativaId }),
      });
      if (!res.ok) {
        setErro(await lerErroApi(res, "Não foi possível salvar o ponto de partida."));
        return;
      }
      limparRespostasNivel();
      router.push(resultado.modulo ? `/aluno/curso#modulo-${resultado.modulo.id}` : "/aluno/curso");
    } catch {
      setErro("Não foi possível conectar ao servidor.");
    } finally {
      setAplicando(false);
    }
  }

  return (
    <section className="card animate-rise overflow-hidden" aria-labelledby="titulo-resultado-nivel">
      <div className="h-1.5 bg-gradient-to-r from-candy-bright via-grape-bright to-sky-bright" aria-hidden />
      <div className="p-6 sm:p-8">
        <p className="eyebrow text-grape">Resultado do teste de nível</p>
        <h2 id="titulo-resultado-nivel" className="mt-2 text-3xl font-semibold tracking-[-0.02em] text-ink">
          {resultado.todosDominados
            ? "Você foi muito bem!"
            : inicio
              ? "Comece do começo"
              : `Seu ponto de partida: ${resultado.nivel}`}
        </h2>
        <p className="mt-2 max-w-xl text-ink-soft">
          {resultado.todosDominados
            ? "Você acertou os blocos de todos os módulos. Sugerimos começar pela revisão final do A2 e fazer os testes de módulo para ganhar os certificados."
            : inicio
              ? "Os primeiros módulos ainda vão ajudar você. Começar pelo A1 · Módulo 1 é o caminho mais seguro."
              : `Você já domina o que vem antes. Sugerimos começar em ${rotuloModulo(resultado.pontoPartida)}.`}
        </p>

        {resultado.modulo && (
          <div className="mt-5 flex items-center gap-4 rounded-2xl border-2 border-grape-soft bg-grape-soft/40 p-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-grape text-white" aria-hidden>
              <Compass className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-grape">{rotuloModulo(resultado.modulo.slug)}</p>
              <p className="break-words text-lg font-semibold text-ink">{resultado.modulo.titulo}</p>
            </div>
          </div>
        )}

        <h3 className="mt-6 text-sm font-semibold text-ink">Como você foi em cada parte</h3>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {resultado.blocos.map((b) => (
            <li key={b.chave} className="flex items-start gap-2 text-sm">
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                  b.dominado ? "bg-success-soft text-success-ink" : "bg-gray-100 text-ink-faint"
                }`}
              >
                {b.dominado ? <Check className="h-3.5 w-3.5" aria-label="dominado" /> : <Minus className="h-3.5 w-3.5" aria-label="a estudar" />}
              </span>
              <span className={b.dominado ? "text-ink" : "text-ink-soft"}>{b.titulo}</span>
            </li>
          ))}
        </ul>

        <p className="mt-5 text-sm text-ink-soft">
          O ponto de partida libera os módulos anteriores para você revisar quando quiser. Ele não conta como aprovação:
          para ganhar o certificado de um nível, faça o teste de cada módulo dele.
        </p>

        {erro && (
          <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-ink">
            {erro}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {resultado.tentativaId ? (
            <>
              {!inicio && resultado.modulo && (
                <button type="button" onClick={aplicar} disabled={aplicando} className={classeBotao("primario")}>
                  {aplicando ? "Salvando…" : "Começar deste módulo"}
                </button>
              )}
              <Link href="/aluno/curso" className={classeBotao(inicio ? "primario" : "secundario")}>
                {inicio ? "Ir para a trilha" : "Prefiro começar do início"}
              </Link>
            </>
          ) : (
            <>
              {cadastroAberto && (
                <Link href="/cadastro?origem=teste-de-nivel" className={classeBotao("primario")}>
                  Criar conta grátis
                </Link>
              )}
              <Link href="/login" className={classeBotao(cadastroAberto ? "secundario" : "primario")}>
                {cadastroAberto ? "Já tenho conta" : "Entrar"}
              </Link>
            </>
          )}
          {onRefazer && (
            <button type="button" onClick={onRefazer} className={classeBotao("fantasma")}>
              Refazer o teste
            </button>
          )}
        </div>
        {!resultado.tentativaId && (
          <p className="mt-3 text-sm text-ink-faint">
            Suas respostas ficam guardadas neste navegador. Quando você entrar, confirmamos o ponto de partida.
          </p>
        )}
      </div>
    </section>
  );
}
