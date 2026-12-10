"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, Clock, PenLine, Send } from "lucide-react";
import { Aviso, BarraAcao, Carregando, classeBotao } from "@/components/curso/ui";
import { CorrecaoView, RedacoesAnteriores, TextoEnviado } from "@/components/modalidades/Redacao";
import { CabecalhoModalidade, Erro, Etiqueta } from "@/components/modalidades/ui";
import { apiFetch } from "@/lib/api";
import { formatarDataHora, lerErroApi } from "@/lib/curso";
import {
  REDACAO_MAX_CARACTERES,
  contarPalavras,
  limiteDuro,
  type Proposta,
  type PropostaDetalhe,
  type Redacao,
} from "@/lib/modalidades";

const voltarParaLista = (
  <Link href="/aluno/redacao" className={classeBotao("primario")}>
    Ver propostas
  </Link>
);

const ESPERA_AUTOSAVE_MS = 1500;

type EstadoSalvo = "ocioso" | "salvando" | "salvo" | "erro";

// ─── Editor ─────────────────────────────────────────────────────────────────

function Editor({
  proposta,
  rascunho,
  onEnviada,
}: {
  proposta: Proposta;
  rascunho: Redacao | null;
  onEnviada: (r: Redacao) => void;
}) {
  const [texto, setTexto] = useState(rascunho?.texto ?? "");
  const [estado, setEstado] = useState<EstadoSalvo>("ocioso");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  const textoRef = useRef(texto);
  const ultimoSalvo = useRef(rascunho?.texto ?? "");
  const temRascunho = useRef(!!rascunho);
  const emVoo = useRef(false);
  const pendente = useRef(false);
  const enviada = useRef(false);
  const timer = useRef<number | null>(null);
  const idCampo = `redacao-${proposta.id}`;

  /** Salva o rascunho. Um PUT de cada vez (dois em paralelo sem rascunho criariam duas linhas). */
  async function salvar() {
    if (enviada.current) return;
    const atual = textoRef.current;
    if (atual === ultimoSalvo.current || (!temRascunho.current && atual.trim() === "")) return;
    if (emVoo.current) {
      pendente.current = true;
      return;
    }
    emVoo.current = true;
    setEstado("salvando");
    try {
      const res = await apiFetch(`/curso/redacoes/${proposta.id}/rascunho`, {
        method: "PUT",
        body: JSON.stringify({ texto: atual }),
      });
      if (enviada.current) return;
      if (res.ok) {
        ultimoSalvo.current = atual;
        temRascunho.current = true;
        setEstado("salvo");
      } else {
        setEstado("erro");
        if (res.status === 409) setErro(await lerErroApi(res, "Sua redação já foi enviada. Recarregue a página."));
      }
    } catch {
      if (!enviada.current) setEstado("erro");
    } finally {
      emVoo.current = false;
      if (pendente.current) {
        pendente.current = false;
        void salvarRef.current();
      }
    }
  }

  const salvarRef = useRef(salvar);
  useEffect(() => {
    salvarRef.current = salvar;
  });

  // Ao sair da página, salva o que ainda não foi salvo
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      void salvarRef.current();
    },
    []
  );

  function mudar(valor: string) {
    setTexto(valor);
    textoRef.current = valor;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void salvarRef.current();
    }, ESPERA_AUTOSAVE_MS);
  }

  const palavras = contarPalavras(texto);
  const { minPalavras, maxPalavras } = proposta;
  const teto = limiteDuro(maxPalavras);
  const curto = palavras < minPalavras;
  const longoDemais = palavras > teto;
  const acimaDoMax = palavras > maxPalavras;

  async function enviar() {
    if (enviando || curto || longoDemais) return;
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setEnviando(true);
    setErro("");
    enviada.current = true;
    try {
      const res = await apiFetch(`/curso/redacoes/${proposta.id}/enviar`, {
        method: "POST",
        body: JSON.stringify({ texto }),
      });
      if (!res.ok) {
        enviada.current = false;
        setErro(await lerErroApi(res, "Não foi possível enviar a redação."));
        return;
      }
      onEnviada(await res.json());
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      enviada.current = false;
      setErro("Não foi possível conectar ao servidor.");
    } finally {
      setEnviando(false);
    }
  }

  const corContador = longoDemais ? "text-danger-ink" : acimaDoMax ? "text-sun-ink" : curto ? "text-ink-soft" : "text-success-ink";
  const dicaContador = longoDemais
    ? `Passou muito do limite: corte até ${teto} palavras para poder enviar.`
    : acimaDoMax
      ? `Acima das ${maxPalavras} palavras sugeridas. Tente enxugar o texto.`
      : curto
        ? `Faltam ${minPalavras - palavras} ${minPalavras - palavras === 1 ? "palavra" : "palavras"} para poder enviar.`
        : "Tamanho certo.";

  return (
    <div className="space-y-3">
      <label htmlFor={idCampo} className="block font-semibold text-ink">
        Seu texto (em inglês)
      </label>
      <textarea
        id={idCampo}
        lang="en"
        spellCheck={false}
        value={texto}
        maxLength={REDACAO_MAX_CARACTERES}
        onChange={(e) => mudar(e.target.value)}
        onBlur={() => void salvar()}
        disabled={enviando}
        rows={12}
        aria-describedby={`${idCampo}-contador`}
        placeholder="Write your text here…"
        className="block min-h-[16rem] w-full resize-y rounded-2xl border-2 border-line bg-card p-4 text-base leading-relaxed text-ink placeholder:text-ink-faint focus:border-grape focus:outline-none focus:ring-4 focus:ring-grape/20"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p id={`${idCampo}-contador`} className={`font-medium ${corContador}`} aria-live="polite">
          <span className="font-semibold tabular-nums">{palavras}</span> / {minPalavras}–{maxPalavras} palavras · {dicaContador}
        </p>
        <p className="flex items-center gap-1.5 text-ink-faint" aria-live="polite">
          {estado === "salvando" && "Salvando…"}
          {estado === "salvo" && (
            <>
              <Check className="h-4 w-4 text-success-ink" aria-hidden /> Salvo
            </>
          )}
          {estado === "erro" && <span className="text-danger-ink">Não foi possível salvar o rascunho</span>}
        </p>
      </div>

      <Erro texto={erro} />

      <BarraAcao>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
          <p className="flex-1 text-sm text-ink-soft">Depois de enviar, você não pode editar até a correção.</p>
          <button
            type="button"
            onClick={() => void enviar()}
            disabled={enviando || curto || longoDemais}
            className={`${classeBotao("primario")} sm:min-w-56`}
          >
            <Send className="h-[18px] w-[18px]" aria-hidden />
            {enviando ? "Enviando…" : "Enviar para correção"}
          </button>
        </div>
      </BarraAcao>
    </div>
  );
}

// ─── Página ─────────────────────────────────────────────────────────────────

function PaginaRedacao({ id }: { id: string }) {
  const [dados, setDados] = useState<PropostaDetalhe | null>(null);
  const [erro, setErro] = useState<{ titulo: string; texto: string } | null>(null);
  const [recomecando, setRecomecando] = useState(false);
  const [erroRecomecar, setErroRecomecar] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/curso/redacoes/${encodeURIComponent(id)}`);
        if (cancelled) return;
        if (!res.ok) {
          setErro(
            res.status === 404
              ? { titulo: "Proposta não encontrada", texto: "Ela pode ter sido retirada. Escolha outra na lista." }
              : { titulo: "Algo deu errado", texto: await lerErroApi(res, "Não foi possível carregar a proposta.") }
          );
          return;
        }
        const data: PropostaDetalhe = await res.json();
        if (!cancelled) setDados(data);
      } catch {
        if (!cancelled) setErro({ titulo: "Sem conexão", texto: "Não foi possível conectar ao servidor." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (erro) return <Aviso titulo={erro.titulo} texto={erro.texto} acao={voltarParaLista} />;
  if (!dados) return <Carregando texto="Carregando proposta…" />;

  const { proposta, redacoes } = dados;
  const atual = redacoes[0] ?? null;
  const anteriores = redacoes.slice(1);

  /** Nova versão a partir do texto corrigido. */
  async function escreverDeNovo(base: Redacao) {
    if (recomecando) return;
    setRecomecando(true);
    setErroRecomecar("");
    try {
      const res = await apiFetch(`/curso/redacoes/${proposta.id}/rascunho`, {
        method: "PUT",
        body: JSON.stringify({ texto: base.texto }),
      });
      if (!res.ok) {
        setErroRecomecar(await lerErroApi(res, "Não foi possível começar uma nova versão."));
        return;
      }
      const nova: Redacao = await res.json();
      setDados((d) => (d ? { ...d, redacoes: [nova, ...d.redacoes.filter((r) => r.id !== nova.id)] } : d));
    } catch {
      setErroRecomecar("Não foi possível conectar ao servidor.");
    } finally {
      setRecomecando(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <CabecalhoModalidade voltar="/aluno/redacao" voltarRotulo="Redação" eyebrow={`Redação ${proposta.nivel}`} titulo={proposta.titulo}>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Etiqueta tom="grape">
            {proposta.minPalavras}–{proposta.maxPalavras} palavras
          </Etiqueta>
        </div>
      </CabecalhoModalidade>

      <section aria-label="Proposta" className="card space-y-4 p-5 sm:p-6">
        <p className="whitespace-pre-line text-lg leading-relaxed text-ink">{proposta.enunciado}</p>
        {proposta.instrucoes.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-semibold text-ink-soft">No seu texto:</p>
            <ul className="space-y-2">
              {proposta.instrucoes.map((inst, i) => (
                <li key={i} className="flex items-start gap-2.5 text-ink">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-grape" aria-hidden />
                  <span>{inst}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {atual?.status === "enviada" ? (
        <section aria-labelledby="redacao-enviada" className="card space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="redacao-enviada" className="text-lg font-semibold text-ink">
              Sua redação
            </h2>
            <Etiqueta tom="sol">
              <Clock className="h-3.5 w-3.5" aria-hidden /> Aguardando correção
            </Etiqueta>
          </div>
          <TextoEnviado texto={atual.texto} />
          <p className="text-sm text-ink-soft">
            {atual.palavras} palavras · enviada em {formatarDataHora(atual.enviadaEm ?? atual.atualizadoEm)}. A professora vai
            corrigir e a nota aparece aqui.
          </p>
        </section>
      ) : atual?.status === "corrigida" ? (
        <section aria-labelledby="redacao-corrigida" className="card space-y-5 p-5 sm:p-6">
          <h2 id="redacao-corrigida" className="text-lg font-semibold text-ink">
            Correção
          </h2>
          {atual.correcao && <CorrecaoView correcao={atual.correcao} />}
          <div>
            <p className="mb-2 text-sm font-semibold text-ink-soft">Seu texto ({atual.palavras} palavras)</p>
            <TextoEnviado texto={atual.texto} />
          </div>
          <Erro texto={erroRecomecar} />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void escreverDeNovo(atual)}
              disabled={recomecando}
              className={`${classeBotao("primario")} w-full sm:w-auto`}
            >
              <PenLine className="h-[18px] w-[18px]" aria-hidden />
              {recomecando ? "Preparando…" : "Escrever de novo"}
            </button>
          </div>
        </section>
      ) : (
        <Editor
          key={atual?.id ?? "nova"}
          proposta={proposta}
          rascunho={atual}
          onEnviada={(r) => setDados((d) => (d ? { ...d, redacoes: [r, ...d.redacoes.filter((x) => x.id !== r.id)] } : d))}
        />
      )}

      <RedacoesAnteriores redacoes={anteriores} />
    </div>
  );
}

export default function RedacaoPropostaPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  return <PaginaRedacao key={id} id={id} />;
}
