"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import {
  Cabecalho,
  Campo,
  Carregando,
  classeBotao,
  classeCampo,
  erroDaApi,
  Mensagem,
  RegiaoAoVivo,
  Selo,
} from "@/components/painel/ui";
import {
  CRITERIOS_REDACAO,
  percentualRedacao,
  REDACAO_MAX_COMENTARIO,
  REDACAO_NOTA_MAXIMA,
  type NotasRedacao,
  type RedacaoDetalhe,
  type RedacaoFila,
} from "@/components/conteudo/modalidades";
import { apiFetch } from "@/lib/api";
import { tempoRelativoPt } from "@/lib/timePt";

const NOTAS = Array.from({ length: REDACAO_NOTA_MAXIMA + 1 }, (_, i) => i);

export default function CorrigirRedacaoPage() {
  const { id } = useParams<{ id: string }>();
  // A chave zera o estado ao ir para a próxima redação
  return <CorrecaoRedacao key={id} id={id} />;
}

type Notas = Record<keyof NotasRedacao, number | null>;

function CorrecaoRedacao({ id }: { id: string }) {
  const router = useRouter();
  const [redacao, setRedacao] = useState<RedacaoDetalhe | null>(null);
  const [erroCarregar, setErroCarregar] = useState("");
  const [notas, setNotas] = useState<Notas>({ notaConteudo: null, notaOrganizacao: null, notaLinguagem: null });
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState<{ tom: "sucesso" | "erro"; texto: string } | null>(null);
  /** Depois de salvar: id da próxima redação da fila (null = fila vazia; undefined = ainda não salvou). */
  const [proxima, setProxima] = useState<number | null | undefined>(undefined);

  const preencher = useCallback((r: RedacaoDetalhe) => {
    setRedacao(r);
    if (r.correcao) {
      setNotas({
        notaConteudo: r.correcao.notaConteudo,
        notaOrganizacao: r.correcao.notaOrganizacao,
        notaLinguagem: r.correcao.notaLinguagem,
      });
      setComentario(r.correcao.comentario);
    }
  }, []);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const res = await apiFetch(`/professor/redacoes/${id}`).catch(() => null);
      if (cancelado) return;
      if (res?.status === 401 || res?.status === 403) return router.replace("/login?tipo=professor");
      if (res?.status === 404) return setErroCarregar("Redação não encontrada.");
      if (!res?.ok) return setErroCarregar(await erroDaApi(res, "Não foi possível carregar a redação."));
      const dados = (await res.json()) as RedacaoDetalhe;
      if (!cancelado) preencher(dados);
    })();
    return () => {
      cancelado = true;
    };
  }, [id, router, preencher]);

  const completas = CRITERIOS_REDACAO.every((c) => notas[c.chave] !== null);
  const percentual = completas
    ? percentualRedacao({
        notaConteudo: notas.notaConteudo ?? 0,
        notaOrganizacao: notas.notaOrganizacao ?? 0,
        notaLinguagem: notas.notaLinguagem ?? 0,
      })
    : null;
  const soma = CRITERIOS_REDACAO.reduce((acc, c) => acc + (notas[c.chave] ?? 0), 0);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!redacao || enviando) return;
    setErro("");
    if (!completas) return setErro("Dê uma nota de 0 a 5 em cada critério.");
    const texto = comentario.trim();
    if (!texto) return setErro("Escreva um comentário para o aluno.");

    setEnviando(true);
    setAviso(null);
    const res = await apiFetch(`/professor/redacoes/${redacao.id}/correcao`, {
      method: "POST",
      body: JSON.stringify({ ...notas, comentario: texto }),
    }).catch(() => null);
    if (res?.status === 401 || res?.status === 403) {
      setEnviando(false);
      return router.replace("/login?tipo=professor");
    }
    if (!res?.ok) {
      setEnviando(false);
      return setErro(await erroDaApi(res, "Não foi possível salvar a correção."));
    }
    const atualizada = (await res.json()) as RedacaoDetalhe;
    const jaCorrigida = redacao.status === "corrigida";
    preencher(atualizada);

    // Próxima da fila, se houver (a fila vem das mais antigas para as mais novas)
    const resFila = await apiFetch("/professor/redacoes?status=enviada").catch(() => null);
    const fila: RedacaoFila[] = resFila?.ok ? await resFila.json().catch(() => []) : [];
    setProxima(fila.find((r) => r.id !== atualizada.id)?.id ?? null);
    setEnviando(false);
    setAviso({
      tom: "sucesso",
      texto: jaCorrigida ? "Correção atualizada. O aluno já vê a nova nota." : "Correção enviada. O aluno já pode ver a nota.",
    });
  }

  if (erroCarregar) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <Cabecalho voltar={{ href: "/professor/redacoes", rotulo: "Redações" }} titulo="Corrigir redação" />
        <Mensagem tom="erro">{erroCarregar}</Mensagem>
      </div>
    );
  }
  if (!redacao) {
    return (
      <div className="mx-auto max-w-6xl">
        <Carregando texto="Carregando a redação…" />
      </div>
    );
  }

  const { proposta } = redacao;
  const foraDoTamanho = redacao.palavras < proposta.minPalavras || redacao.palavras > proposta.maxPalavras;
  const corrigida = redacao.status === "corrigida";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Cabecalho
        voltar={{ href: "/professor/redacoes", rotulo: "Redações" }}
        eyebrow={`Redação · ${proposta.nivel}`}
        titulo={redacao.aluno.nome}
        descricao={
          <>
            Enviada {tempoRelativoPt(redacao.enviadaEm).toLowerCase()}
            {redacao.correcao && (
              <>
                {" "}
                · corrigida {tempoRelativoPt(redacao.correcao.corrigidaEm).toLowerCase()}
                {redacao.correcao.corretora ? ` por ${redacao.correcao.corretora}` : ""}
              </>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        {/* Texto do aluno */}
        <section aria-labelledby="titulo-proposta" className="card space-y-4 p-4 sm:p-6">
          <div>
            <p className="eyebrow mb-1 text-accent">Proposta</p>
            <h2 id="titulo-proposta" className="text-lg font-semibold tracking-[-0.01em] text-ink">
              {proposta.titulo}
            </h2>
          </div>

          <details className="group rounded-xl border border-line bg-gray-50">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-3.5 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
              Enunciado e instruções
              <ChevronDown aria-hidden className="h-4 w-4 text-ink-soft transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-3 border-t border-line px-3.5 py-3 text-sm text-ink">
              <p className="whitespace-pre-wrap">{proposta.enunciado}</p>
              {proposta.instrucoes.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-ink-soft">
                  {proposta.instrucoes.map((inst, i) => (
                    <li key={i}>{inst}</li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-ink-soft">
                Tamanho pedido: {proposta.minPalavras} a {proposta.maxPalavras} palavras.
              </p>
            </div>
          </details>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Texto do aluno</h3>
              <Selo tom={foraDoTamanho ? "sol" : "neutro"}>
                {redacao.palavras} {redacao.palavras === 1 ? "palavra" : "palavras"} · pedido {proposta.minPalavras}–
                {proposta.maxPalavras}
              </Selo>
            </div>
            <div
              lang="en"
              className="whitespace-pre-wrap break-words rounded-xl border border-line bg-canvas px-4 py-4 text-base leading-relaxed text-ink sm:px-5"
            >
              {redacao.texto}
            </div>
            {foraDoTamanho && (
              <p className="mt-2 text-xs text-ink-soft">
                {redacao.palavras < proposta.minPalavras
                  ? "O texto ficou abaixo do mínimo pedido."
                  : "O texto passou do máximo pedido."}
              </p>
            )}
          </div>
        </section>

        {/* Rubrica */}
        <form
          onSubmit={enviar}
          noValidate
          aria-labelledby="titulo-rubrica"
          className="card space-y-5 p-4 sm:p-6 lg:sticky lg:top-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="titulo-rubrica" className="text-lg font-semibold tracking-[-0.01em] text-ink">
                Correção
              </h2>
              <p className="mt-0.5 text-sm text-ink-soft">
                De 0 a {REDACAO_NOTA_MAXIMA} em cada critério.
              </p>
            </div>
            <div className="text-right" aria-live="polite">
              <p className="text-[1.7rem] font-semibold leading-none tabular-nums tracking-[-0.03em] text-ink">
                {percentual === null ? "–" : `${percentual}%`}
              </p>
              <p className="mt-1 text-xs text-ink-soft tabular-nums">
                {soma} de {CRITERIOS_REDACAO.length * REDACAO_NOTA_MAXIMA} pontos
              </p>
            </div>
          </div>

          {CRITERIOS_REDACAO.map((c) => (
            <fieldset key={c.chave} disabled={enviando} aria-describedby={`${c.chave}-dica`}>
              <legend className="text-sm font-semibold text-ink">{c.rotulo}</legend>
              <p id={`${c.chave}-dica`} className="mb-2 text-xs text-ink-soft">
                {c.descricao}
              </p>
              <div className="grid grid-cols-6 gap-1.5">
                {NOTAS.map((n) => {
                  const marcada = notas[c.chave] === n;
                  return (
                    <label
                      key={n}
                      className={`relative flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border text-sm font-semibold tabular-nums transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent/25 ${
                        marcada
                          ? "border-accent bg-accent text-white shadow-sm"
                          : "border-line-strong bg-card text-ink hover:border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name={c.chave}
                        value={n}
                        checked={marcada}
                        onChange={() => setNotas((atual) => ({ ...atual, [c.chave]: n }))}
                        className="sr-only"
                      />
                      {n}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}

          <Campo
            id="comentario"
            rotulo="Comentário para o aluno"
            obrigatorio
            dica={`O que ficou bom e o que melhorar. ${comentario.length}/${REDACAO_MAX_COMENTARIO} caracteres.`}
          >
            <textarea
              id="comentario"
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              maxLength={REDACAO_MAX_COMENTARIO}
              required
              rows={7}
              disabled={enviando}
              aria-describedby="comentario-dica"
              className={`${classeCampo} min-h-[10rem] resize-y`}
            />
          </Campo>

          {erro && <Mensagem tom="erro">{erro}</Mensagem>}

          <button type="submit" className={classeBotao("primario", "w-full")} disabled={enviando}>
            {enviando ? "Salvando…" : corrigida ? "Atualizar correção" : "Enviar correção"}
          </button>

          <RegiaoAoVivo mensagem={aviso} />

          {proxima !== undefined && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {proxima !== null ? (
                <Link href={`/professor/redacoes/${proxima}`} className={classeBotao("primario", "flex-1")}>
                  Próxima redação
                  <ArrowRight aria-hidden className="h-4 w-4" />
                </Link>
              ) : null}
              <Link
                href="/professor/redacoes"
                className={classeBotao(proxima !== null ? "secundario" : "primario", "flex-1")}
              >
                {proxima !== null ? "Voltar à fila" : "Voltar às redações"}
              </Link>
            </div>
          )}
          {proxima === null && <p className="text-sm text-ink-soft">Não há mais redações esperando correção.</p>}
        </form>
      </div>
    </div>
  );
}
