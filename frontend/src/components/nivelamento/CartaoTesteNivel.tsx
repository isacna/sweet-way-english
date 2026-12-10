"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Compass } from "lucide-react";
import { classeBotao } from "@/components/curso/ui";
import { apiFetch } from "@/lib/api";
import { lerErroApi, type Trilha } from "@/lib/curso";
import { recarregarTrilha } from "@/lib/trilha";
import { lerRespostasNivel, limparRespostasNivel, type MeuTesteNivel, type ResultadoNivel as Resultado } from "@/lib/nivelamento";
import { ResultadoNivel } from "./ResultadoNivel";

/**
 * Painel do aluno:
 *  - fez o teste de nível como visitante (respostas neste navegador) → corrige de novo no servidor e mostra o resultado;
 *  - já tem ponto de partida → lembra qual é e permite voltar ao início;
 *  - aluno novo, sem teste → convida a fazer o teste.
 */
export function CartaoTesteNivel({ trilha }: { trilha: Trilha | null }) {
  const [meu, setMeu] = useState<MeuTesteNivel | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState("");
  const [reiniciando, setReiniciando] = useState(false);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const pendentes = lerRespostasNivel();
        if (pendentes) {
          const res = await apiFetch("/curso/nivelamento", { method: "POST", body: JSON.stringify({ respostas: pendentes }) });
          if (cancelado) return;
          // 404 = teste despublicado; 400 = respostas de uma versão antiga do teste: descarta e segue
          if (res.ok || res.status === 400 || res.status === 404) limparRespostasNivel();
          if (res.ok) {
            setResultado((await res.json()) as Resultado);
            return;
          }
        }
        const res = await apiFetch("/curso/nivelamento");
        if (!cancelado && res.ok) setMeu((await res.json()) as MeuTesteNivel);
      } catch {
        // sem conexão: o cartão simplesmente não aparece
      }
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  async function reiniciar() {
    setReiniciando(true);
    setErro("");
    try {
      const res = await apiFetch("/curso/nivelamento/aplicar", { method: "POST", body: JSON.stringify({ reiniciar: true }) });
      if (!res.ok) {
        setErro(await lerErroApi(res, "Não foi possível voltar ao início."));
        return;
      }
      setMeu((m) => (m ? { ...m, pontoPartida: null } : m));
      recarregarTrilha();
    } catch {
      setErro("Não foi possível conectar ao servidor.");
    } finally {
      setReiniciando(false);
    }
  }

  if (resultado) return <ResultadoNivel resultado={resultado} />;
  if (!meu) return null;

  if (meu.pontoPartida)
    return (
      <section className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center" aria-label="Ponto de partida do teste de nível">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-grape-soft text-grape" aria-hidden>
          <Compass className="h-5 w-5" />
        </span>
        <p className="min-w-0 flex-1 text-sm text-ink-soft">
          Pelo teste de nível, você começa em <strong className="text-ink">{meu.pontoPartida.titulo}</strong>. Os módulos
          anteriores ficam abertos para revisar.
        </p>
        <button type="button" onClick={reiniciar} disabled={reiniciando} className={classeBotao("fantasma")}>
          {reiniciando ? "Voltando…" : "Começar do início"}
        </button>
        {erro && (
          <p role="alert" className="text-sm font-medium text-danger-ink sm:basis-full">
            {erro}
          </p>
        )}
      </section>
    );

  // Convite só para quem ainda não estudou nada e nunca fez o teste
  const novo = trilha && trilha.perfil.xp === 0;
  if (meu.ultima || !novo) return null;
  return (
    <section className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center" aria-labelledby="titulo-convite-nivel">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-grape-soft text-grape" aria-hidden>
        <Compass className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="titulo-convite-nivel" className="font-semibold text-ink">
          Já sabe um pouco de inglês?
        </h2>
        <p className="text-sm text-ink-soft">Faça o teste de nível (uns 15 minutos) e comece do módulo certo para você.</p>
      </div>
      <Link href="/teste-de-nivel" className={classeBotao("secundario")}>
        Fazer o teste
      </Link>
    </section>
  );
}
