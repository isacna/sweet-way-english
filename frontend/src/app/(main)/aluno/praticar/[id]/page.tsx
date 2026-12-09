"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Clock, RotateCcw } from "lucide-react";
import { Exercicio } from "@/components/curso/Exercicio";
import { FeedbackResultado } from "@/components/curso/FeedbackResultado";
import { Aviso, BarraAcao, BarraProgresso, Carregando, classeBotao } from "@/components/curso/ui";
import { CabecalhoModalidade, Erro, Etiqueta, SeloXp } from "@/components/modalidades/ui";
import { apiFetch } from "@/lib/api";
import { formatarResposta, lerErroApi, respostaEmIngles, respostaPreenchida, type Resposta, type Resultado } from "@/lib/curso";
import {
  respostasParaEnvio,
  rotuloHabilidadeDe,
  type PraticaDetalhe,
  type ResultadoPratica,
} from "@/lib/modalidades";

const voltarParaLista = (
  <Link href="/aluno/praticar" className={classeBotao("primario")}>
    Outras atividades
  </Link>
);

type Fase =
  | { tipo: "pratica"; indice: number }
  | { tipo: "resultado"; resultado: ResultadoPratica };

function PlayerPratica({ pratica }: { pratica: PraticaDetalhe }) {
  const [fase, setFase] = useState<Fase>({ tipo: "pratica", indice: 0 });
  const [respostas, setRespostas] = useState<Record<number, Resposta>>({});
  const [puladas, setPuladas] = useState<Set<number>>(new Set());
  const [feedback, setFeedback] = useState<Resultado | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [concluindo, setConcluindo] = useState(false);
  const [erro, setErro] = useState("");

  const total = pratica.itens.length;

  async function concluir(resps: Record<number, Resposta>) {
    if (concluindo) return;
    setConcluindo(true);
    setErro("");
    try {
      const res = await apiFetch(`/curso/pratica/${pratica.id}/concluir`, {
        method: "POST",
        body: JSON.stringify({ respostas: respostasParaEnvio(pratica.itens, resps) }),
      });
      if (!res.ok) {
        setErro(await lerErroApi(res, "Não foi possível concluir a atividade."));
        return;
      }
      const resultado: ResultadoPratica = await res.json();
      setFase({ tipo: "resultado", resultado });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErro("Não foi possível conectar ao servidor.");
    } finally {
      setConcluindo(false);
    }
  }

  function refazer() {
    setRespostas({});
    setPuladas(new Set());
    setFeedback(null);
    setErro("");
    setFase({ tipo: "pratica", indice: 0 });
    window.scrollTo({ top: 0 });
  }

  if (fase.tipo === "resultado") {
    const { resultado } = fase;
    const porId = new Map(pratica.itens.map((it) => [it.id, it]));
    const erradas = resultado.resultados.filter((r) => !r.correto);
    const ok = resultado.concluida;
    return (
      <div className="space-y-6">
        <div
          className={`animate-pop-in rounded-[1.75rem] border-2 p-6 text-center sm:p-8 ${
            ok ? "border-success-bright/30 bg-gradient-to-b from-success-soft to-card" : "border-sun/40 bg-gradient-to-b from-sun-soft to-card"
          }`}
        >
          <p className="mb-2 text-5xl" aria-hidden>
            {ok ? "🎉" : "💪"}
          </p>
          <p className={`font-display text-5xl font-semibold ${ok ? "text-success-ink" : "text-sun-ink"}`}>
            {Math.round(resultado.percentual)}%
          </p>
          <p className="mt-2 font-display text-2xl font-semibold text-ink">
            {ok ? "Atividade concluída!" : "Continue praticando"}
          </p>
          <p className="text-sm text-ink-soft">
            {erradas.length === 0
              ? "Você acertou tudo."
              : `${total - erradas.length} de ${total} certas. Veja abaixo o que errou.`}
          </p>
          <SeloXp xp={resultado.xpGanho} />
          <div className="mx-auto mt-6 flex max-w-sm flex-col justify-center gap-2.5 sm:max-w-none sm:flex-row sm:gap-3">
            <button type="button" onClick={refazer} className={classeBotao("secundario")}>
              <RotateCcw className="h-[18px] w-[18px]" aria-hidden />
              Refazer
            </button>
            {voltarParaLista}
          </div>
        </div>

        {erradas.length > 0 && (
          <section aria-labelledby="pratica-erros" className="space-y-3">
            <h2 id="pratica-erros" className="text-xl font-semibold text-ink">
              Para revisar
            </h2>
            <ol className="space-y-3">
              {erradas.map((r) => {
                const it = porId.get(r.itemId);
                if (!it) return null;
                const pulada = puladas.has(it.id) && !respostaPreenchida(it, respostas[it.id]);
                return (
                  <li key={r.itemId} className="card space-y-3 p-4">
                    <p className="break-words font-semibold text-ink">
                      <span className="mr-1 text-grape">{pratica.itens.indexOf(it) + 1}.</span>
                      {it.enunciado}
                    </p>
                    <FeedbackResultado
                      resultado={r}
                      suaResposta={pulada ? "(pulada)" : formatarResposta(it, respostas[it.id])}
                      compacto
                      ouvir={respostaEmIngles(it)}
                    />
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>
    );
  }

  const { indice } = fase;
  const item = pratica.itens[indice];
  const ultimo = indice === total - 1;
  const preenchida = respostaPreenchida(item, respostas[item.id]);

  async function verificar() {
    if (!preenchida || verificando) return;
    setVerificando(true);
    setErro("");
    try {
      const res = await apiFetch(`/curso/pratica/itens/${item.id}/verificar`, {
        method: "POST",
        body: JSON.stringify({ resposta: respostas[item.id] }),
      });
      if (!res.ok) {
        setErro(await lerErroApi(res, "Não foi possível verificar a resposta."));
        return;
      }
      setFeedback(await res.json());
    } catch {
      setErro("Não foi possível conectar ao servidor.");
    } finally {
      setVerificando(false);
    }
  }

  function avancar(pular: boolean) {
    let resps = respostas;
    if (pular) {
      resps = { ...respostas };
      delete resps[item.id];
      setRespostas(resps);
      setPuladas((p) => new Set(p).add(item.id));
    }
    setFeedback(null);
    setErro("");
    if (ultimo) void concluir(resps);
    else {
      setFase({ tipo: "pratica", indice: indice + 1 });
      window.scrollTo({ top: 0 });
    }
  }

  function tentarDeNovo() {
    setFeedback(null);
    setRespostas((r) => {
      const resto = { ...r };
      delete resto[item.id];
      return resto;
    });
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm font-medium text-ink-soft">
          Questão {indice + 1} de {total}
        </p>
        <BarraProgresso valor={((indice + (feedback ? 1 : 0)) / total) * 100} rotulo="Progresso da atividade" grossa />
      </div>

      <div key={item.id} className="card animate-rise p-5 sm:p-7">
        <Exercicio
          item={item}
          value={respostas[item.id]}
          onChange={(v) => setRespostas((r) => ({ ...r, [item.id]: v }))}
          disabled={verificando || concluindo || !!feedback}
          feedback={feedback}
          onSubmit={() => void verificar()}
          onPular={() => avancar(true)}
        />
        {feedback && (
          <div className="mt-5">
            <FeedbackResultado resultado={feedback} ouvir={respostaEmIngles(item)} />
          </div>
        )}
      </div>

      <Erro texto={erro} />

      <BarraAcao tom={feedback ? (feedback.correto ? "certo" : "errado") : "neutro"}>
        <div className="flex gap-2.5 sm:justify-end sm:gap-3">
          {feedback ? (
            <>
              {!feedback.correto && (
                <button type="button" onClick={tentarDeNovo} disabled={concluindo} className={`${classeBotao("secundario")} px-4`}>
                  <RotateCcw className="h-[18px] w-[18px]" aria-hidden />
                  Tentar de novo
                </button>
              )}
              <button
                type="button"
                onClick={() => avancar(false)}
                disabled={concluindo}
                className={`${classeBotao(feedback.correto ? "sucesso" : "erro")} flex-1 sm:flex-none sm:min-w-48`}
                autoFocus
              >
                {concluindo ? "Corrigindo…" : ultimo ? "Ver resultado" : "Continuar →"}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => avancar(true)} disabled={verificando || concluindo} className={classeBotao("fantasma")}>
                {concluindo ? "Corrigindo…" : "Pular"}
              </button>
              <button
                type="button"
                onClick={() => void verificar()}
                disabled={!preenchida || verificando || concluindo}
                className={`${classeBotao("primario")} flex-1 sm:flex-none sm:min-w-48`}
              >
                {verificando ? "Verificando…" : "Verificar"}
              </button>
            </>
          )}
        </div>
      </BarraAcao>
    </div>
  );
}

function Pratica({ id }: { id: string }) {
  const [pratica, setPratica] = useState<PraticaDetalhe | null>(null);
  const [erro, setErro] = useState<{ titulo: string; texto: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/curso/pratica/${encodeURIComponent(id)}`);
        if (cancelled) return;
        if (!res.ok) {
          setErro(
            res.status === 404
              ? { titulo: "Atividade não encontrada", texto: "Ela pode ter sido retirada. Escolha outra na lista." }
              : { titulo: "Algo deu errado", texto: await lerErroApi(res, "Não foi possível carregar a atividade.") }
          );
          return;
        }
        const data: PraticaDetalhe = await res.json();
        if (!cancelled) setPratica(data);
      } catch {
        if (!cancelled) setErro({ titulo: "Sem conexão", texto: "Não foi possível conectar ao servidor." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (erro) return <Aviso titulo={erro.titulo} texto={erro.texto} acao={voltarParaLista} />;
  if (!pratica) return <Carregando texto="Carregando atividade…" />;
  if (pratica.itens.length === 0)
    return <Aviso titulo="Atividade vazia" texto="Esta atividade ainda não tem questões." acao={voltarParaLista} />;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <CabecalhoModalidade voltar="/aluno/praticar" voltarRotulo="Praticar" titulo={pratica.titulo}>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Etiqueta tom="grape">{rotuloHabilidadeDe(pratica.habilidade)}</Etiqueta>
          <Etiqueta>{pratica.nivel}</Etiqueta>
          <Etiqueta>
            <Clock className="h-3.5 w-3.5" aria-hidden /> {pratica.minutos} min
          </Etiqueta>
        </div>
      </CabecalhoModalidade>
      <PlayerPratica pratica={pratica} />
    </div>
  );
}

export default function PraticaPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  return <Pratica key={id} id={id} />;
}
