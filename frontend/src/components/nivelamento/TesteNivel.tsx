"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Clock, ListChecks } from "lucide-react";
import { Exercicio } from "@/components/curso/Exercicio";
import { BarraAcao, BarraProgresso, Carregando, classeBotao } from "@/components/curso/ui";
import { apiFetch, getStoredUser } from "@/lib/api";
import { lerErroApi, respostaParaEnvio, respostaPreenchida, type Resposta } from "@/lib/curso";
import { guardarRespostasNivel, type ResultadoNivel as Resultado, type TesteNivel as Teste } from "@/lib/nivelamento";
import { ResultadoNivel } from "./ResultadoNivel";

type Fase =
  | { tipo: "carregando" }
  | { tipo: "erro"; mensagem: string }
  | { tipo: "intro"; teste: Teste }
  | { tipo: "prova"; teste: Teste; indice: number }
  | { tipo: "resultado"; teste: Teste; resultado: Resultado };

/**
 * Teste de nível, uma pergunta por tela. Visitante: corrige na rota pública e guarda as respostas no navegador.
 * Aluno logado: envia para /curso/nivelamento (a tentativa fica gravada e pode virar o ponto de partida).
 */
export function TesteNivel() {
  const [fase, setFase] = useState<Fase>({ tipo: "carregando" });
  const [respostas, setRespostas] = useState<Record<number, Resposta>>({});
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState("");

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const res = await apiFetch("/nivelamento");
        if (cancelado) return;
        if (!res.ok) {
          setFase({
            tipo: "erro",
            mensagem: res.status === 404 ? "O teste de nível ainda não está disponível. Volte em breve!" : await lerErroApi(res, "Não foi possível carregar o teste."),
          });
          return;
        }
        const teste = (await res.json()) as Teste;
        if (!cancelado) setFase({ tipo: "intro", teste });
      } catch {
        if (!cancelado) setFase({ tipo: "erro", mensagem: "Não foi possível conectar ao servidor." });
      }
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  async function enviar(teste: Teste) {
    if (enviando) return;
    setEnviando(true);
    setErroEnvio("");
    const corpo: Record<string, Resposta> = {};
    for (const it of teste.itens)
      if (respostaPreenchida(it, respostas[it.id])) corpo[String(it.id)] = respostaParaEnvio(it, respostas[it.id]);
    const aluno = getStoredUser()?.role === "aluno";
    try {
      let res = await apiFetch(aluno ? "/curso/nivelamento" : "/nivelamento/corrigir", {
        method: "POST",
        body: JSON.stringify({ respostas: corpo }),
      });
      // Sessão expirada: corrige como visitante
      if (aluno && res.status === 401) {
        res = await apiFetch("/nivelamento/corrigir", { method: "POST", body: JSON.stringify({ respostas: corpo }) });
      }
      if (!res.ok) {
        setErroEnvio(await lerErroApi(res, "Não foi possível corrigir o teste."));
        return;
      }
      const resultado = (await res.json()) as Resultado;
      if (!resultado.tentativaId) guardarRespostasNivel(corpo);
      setFase({ tipo: "resultado", teste, resultado });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErroEnvio("Não foi possível conectar ao servidor.");
    } finally {
      setEnviando(false);
    }
  }

  if (fase.tipo === "carregando") return <Carregando texto="Carregando o teste…" />;

  if (fase.tipo === "erro")
    return (
      <div className="card p-6 text-center" role="alert">
        <p className="font-semibold text-ink">{fase.mensagem}</p>
      </div>
    );

  if (fase.tipo === "intro") {
    const { teste } = fase;
    return (
      <section className="card animate-rise p-6 sm:p-8" aria-labelledby="titulo-teste-nivel">
        <p className="eyebrow text-grape">Grátis · sem cadastro</p>
        <h1 id="titulo-teste-nivel" className="mt-2 text-3xl font-semibold tracking-[-0.02em] text-ink sm:text-4xl">
          Descubra seu nível de inglês
        </h1>
        <p className="mt-3 max-w-xl text-lg text-ink-soft">{teste.descricao}</p>
        <ul className="mt-5 flex flex-wrap gap-3 text-sm font-medium text-ink-soft">
          <li className="inline-flex items-center gap-2 rounded-full bg-gray-100 px-3.5 py-1.5">
            <ListChecks className="h-4 w-4" aria-hidden /> {teste.itens.length} perguntas
          </li>
          <li className="inline-flex items-center gap-2 rounded-full bg-gray-100 px-3.5 py-1.5">
            <Clock className="h-4 w-4" aria-hidden /> cerca de {teste.minutos} minutos
          </li>
        </ul>
        <p className="mt-5 text-sm text-ink-soft">
          Se não souber uma resposta, toque em <strong>Não sei</strong>: chutar atrapalha o resultado.
        </p>
        <button type="button" className={`${classeBotao("primario")} mt-6 w-full sm:w-auto`} onClick={() => setFase({ tipo: "prova", teste, indice: 0 })}>
          Começar o teste
        </button>
      </section>
    );
  }

  if (fase.tipo === "resultado")
    return (
      <ResultadoNivel
        resultado={fase.resultado}
        onRefazer={() => {
          setRespostas({});
          setFase({ tipo: "prova", teste: fase.teste, indice: 0 });
        }}
      />
    );

  const { teste, indice } = fase;
  const item = teste.itens[indice];
  const ultimo = indice === teste.itens.length - 1;
  const respondido = respostaPreenchida(item, respostas[item.id]);
  const secao = teste.secoes.find((s) => s.chave === item.secao);

  function avancar(limpar: boolean) {
    if (limpar)
      setRespostas((r) => {
        const resto = { ...r };
        delete resto[item.id];
        return resto;
      });
    if (ultimo) void enviar(teste);
    else setFase({ tipo: "prova", teste, indice: indice + 1 });
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3 text-sm font-medium text-ink-soft">
          <span>
            Pergunta {indice + 1} de {teste.itens.length}
          </span>
          {secao && <span className="hidden truncate sm:inline">{secao.titulo.split(":")[0]}</span>}
        </div>
        <BarraProgresso valor={(indice / teste.itens.length) * 100} rotulo="Progresso do teste de nível" grossa />
      </div>

      <div key={item.id} className="card animate-rise p-5 sm:p-7">
        <Exercicio
          item={item}
          value={respostas[item.id]}
          onChange={(v) => setRespostas((r) => ({ ...r, [item.id]: v }))}
          disabled={enviando}
          onSubmit={() => respondido && avancar(false)}
        />
      </div>

      {erroEnvio && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-ink">
          {erroEnvio}
        </p>
      )}

      <BarraAcao>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className={classeBotao("fantasma")}
            disabled={indice === 0 || enviando}
            onClick={() => setFase({ tipo: "prova", teste, indice: indice - 1 })}
            aria-label="Pergunta anterior"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
          <button type="button" className={`${classeBotao("secundario")} flex-1 sm:flex-none`} disabled={enviando} onClick={() => avancar(true)}>
            Não sei
          </button>
          <button
            type="button"
            className={`${classeBotao("primario")} flex-1`}
            disabled={!respondido || enviando}
            onClick={() => avancar(false)}
          >
            {enviando ? "Corrigindo…" : ultimo ? "Ver meu resultado" : "Próxima"}
          </button>
        </div>
      </BarraAcao>
    </div>
  );
}
