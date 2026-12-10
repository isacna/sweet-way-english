"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BarChart3, Hourglass, PauseCircle, Send, Timer } from "lucide-react";
import { Exercicio } from "@/components/curso/Exercicio";
import { Aviso, BarraAcao, Carregando, classeBotao } from "@/components/curso/ui";
import { ResultadoSimulado, agruparPorSecao, numerarItens } from "@/components/modalidades/ResultadoSimulado";
import { CabecalhoModalidade, Erro } from "@/components/modalidades/ui";
import { apiFetch } from "@/lib/api";
import { lerErroApi, respostaPreenchida, type Resposta } from "@/lib/curso";
import {
  lerRascunhoSimulado,
  limparRascunhoSimulado,
  respostasParaEnvio,
  salvarRascunhoSimulado,
  type ProvaSimulado,
  type RevisaoSimulado,
  type SimuladoResumo,
} from "@/lib/modalidades";

const voltarParaLista = (
  <Link href="/aluno/simulados" className={classeBotao("primario")}>
    Ver simulados
  </Link>
);

type Fase =
  | { tipo: "carregando" }
  | { tipo: "erro"; titulo: string; texto: string }
  | { tipo: "intro"; simulado: SimuladoResumo }
  | { tipo: "prova"; prova: ProvaSimulado }
  | { tipo: "resultado"; revisao: RevisaoSimulado };

function formatarRelogio(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mmss = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

// ─── Prova ──────────────────────────────────────────────────────────────────

function Prova({ prova, onResultado }: { prova: ProvaSimulado; onResultado: (r: RevisaoSimulado) => void }) {
  const { tentativaId } = prova;
  // Lido no inicializador (não num efeito): uma retomada já vencida entrega o que estava salvo
  const [respostas, setRespostas] = useState<Record<number, Resposta>>(() => lerRascunhoSimulado(tentativaId));
  const respostasRef = useRef(respostas);
  const prazo = prova.prazoEm ? new Date(prova.prazoEm).getTime() : null;
  const [restante, setRestante] = useState<number | null>(() => (prazo === null ? null : prazo - Date.now()));
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const autoEnviado = useRef(false);
  const enviandoRef = useRef(false);

  const grupos = agruparPorSecao(prova.itens, prova.secoes);
  const numeros = numerarItens(grupos);
  const faltando = prova.itens.filter((it) => !respostaPreenchida(it, respostas[it.id])).length;

  async function enviar(automatico: boolean) {
    if (enviandoRef.current) return;
    if (!automatico && faltando > 0 && !confirmar) {
      setConfirmar(true);
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    setErro("");
    try {
      const corpo = respostasParaEnvio(prova.itens, respostasRef.current);
      let res = await apiFetch(`/curso/simulados/tentativas/${tentativaId}`, {
        method: "POST",
        body: JSON.stringify({ respostas: corpo }),
      });
      // Já entregue (outra aba, ou o envio anterior chegou): mostra a correção gravada
      if (res.status === 409) res = await apiFetch(`/curso/simulados/tentativas/${tentativaId}`);
      if (!res.ok) {
        setErro(await lerErroApi(res, "Não foi possível entregar o simulado. Tente de novo."));
        return;
      }
      const revisao: RevisaoSimulado = await res.json();
      limparRascunhoSimulado(tentativaId);
      onResultado(revisao);
    } catch {
      setErro("Não foi possível conectar ao servidor. Suas respostas continuam salvas neste aparelho; tente entregar de novo.");
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  // O intervalo sempre chama a versão mais recente de `enviar`
  const enviarRef = useRef(enviar);
  useEffect(() => {
    enviarRef.current = enviar;
  });

  useEffect(() => {
    if (prazo === null) return;
    const tick = () => {
      const r = prazo - Date.now();
      setRestante(r);
      if (r <= 5 * 60_000 && r > 4 * 60_000 + 58_000) setAviso("Faltam 5 minutos.");
      if (r <= 60_000 && r > 58_000) setAviso("Falta 1 minuto.");
      if (r <= 0 && !autoEnviado.current) {
        autoEnviado.current = true;
        setAviso("O tempo acabou. Entregando suas respostas…");
        void enviarRef.current(true);
      }
    };
    // Primeiro tique em 1 s (o estado inicial já tem o tempo certo)
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [prazo]);

  function responder(itemId: number, v: Resposta) {
    setConfirmar(false);
    const novas = { ...respostasRef.current, [itemId]: v };
    respostasRef.current = novas;
    setRespostas(novas);
    salvarRascunhoSimulado(tentativaId, novas);
  }

  const acabou = restante !== null && restante <= 0;
  const pouco = restante !== null && restante <= 5 * 60_000;
  const respondidas = prova.itens.length - faltando;

  return (
    <div className="space-y-6">
      <div
        className={`sticky top-[4.5rem] z-20 flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-2.5 backdrop-blur-xl lg:top-4 ${
          pouco ? "border-danger-bright/50 bg-danger-soft/95" : "border-line bg-card/90"
        }`}
      >
        <p className="text-sm font-medium text-ink-soft">
          {respondidas} de {prova.itens.length} respondidas
        </p>
        {restante !== null && (
          <p
            className={`flex items-center gap-1.5 font-display text-xl font-semibold tabular-nums ${pouco ? "text-danger-ink" : "text-ink"}`}
            aria-label={`Tempo restante: ${formatarRelogio(restante)}`}
          >
            <Timer className="h-5 w-5" aria-hidden />
            {formatarRelogio(restante)}
          </p>
        )}
        <span className="sr-only" aria-live="assertive">
          {aviso}
        </span>
      </div>

      {grupos.map(({ secao, itens }) => (
        <section key={secao.chave} aria-labelledby={`secao-${secao.chave}`} className="space-y-3">
          <h2 id={`secao-${secao.chave}`} className="flex items-center gap-2 text-xl font-semibold text-ink">
            <span className="h-6 w-1.5 rounded-full bg-grape" aria-hidden />
            {secao.titulo}
          </h2>
          <ol className="space-y-4">
            {itens.map((it) => (
              <li key={it.id} className="card p-5 sm:p-6">
                <Exercicio
                  item={it}
                  numero={`${numeros.get(it.id)}.`}
                  value={respostas[it.id]}
                  onChange={(v) => responder(it.id, v)}
                  disabled={enviando || acabou}
                />
              </li>
            ))}
          </ol>
        </section>
      ))}

      <Erro texto={erro} />

      <BarraAcao>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
          <p className={`flex-1 text-sm font-medium ${confirmar ? "text-danger-ink" : "text-ink-soft"}`} aria-live="polite">
            {acabou
              ? "O tempo acabou."
              : confirmar
                ? `Ainda faltam ${faltando} ${faltando === 1 ? "questão" : "questões"}: elas contam como erradas. Entregar mesmo assim?`
                : `${respondidas} de ${prova.itens.length} respondidas`}
          </p>
          <button type="button" onClick={() => void enviar(acabou)} disabled={enviando} className={`${classeBotao("primario")} sm:min-w-48`}>
            <Send className="h-[18px] w-[18px]" aria-hidden />
            {enviando ? "Entregando…" : confirmar ? "Entregar mesmo assim" : "Entregar"}
          </button>
        </div>
      </BarraAcao>
    </div>
  );
}

// ─── Página ─────────────────────────────────────────────────────────────────

function Simulado({ id }: { id: string }) {
  const [fase, setFase] = useState<Fase>({ tipo: "carregando" });
  const [iniciando, setIniciando] = useState(false);
  const [erro, setErro] = useState("");

  async function iniciar(): Promise<{ ok: true; prova: ProvaSimulado } | { ok: false; erro: string }> {
    try {
      const res = await apiFetch(`/curso/simulados/${encodeURIComponent(id)}/iniciar`, { method: "POST" });
      if (!res.ok) {
        return {
          ok: false,
          erro: res.status === 404 ? "Simulado não encontrado." : await lerErroApi(res, "Não foi possível começar o simulado."),
        };
      }
      return { ok: true, prova: await res.json() };
    } catch {
      return { ok: false, erro: "Não foi possível conectar ao servidor." };
    }
  }

  const iniciarRef = useRef(iniciar);
  useEffect(() => {
    iniciarRef.current = iniciar;
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/curso/simulados");
        if (cancelled) return;
        if (!res.ok) {
          setFase({ tipo: "erro", titulo: "Algo deu errado", texto: await lerErroApi(res, "Não foi possível carregar o simulado.") });
          return;
        }
        const lista: SimuladoResumo[] = await res.json();
        if (cancelled) return;
        const simulado = lista.find((s) => String(s.id) === id);
        if (!simulado) {
          setFase({ tipo: "erro", titulo: "Simulado não encontrado", texto: "Ele pode ter sido retirado. Escolha outro na lista." });
          return;
        }
        // Prova em andamento (recarregou a página ou voltou depois): retoma direto, o relógio não para
        if (simulado.emAndamento) {
          const r = await iniciarRef.current();
          if (cancelled) return;
          if (r.ok) {
            setFase({ tipo: "prova", prova: r.prova });
            return;
          }
          setErro(r.erro);
        }
        setFase({ tipo: "intro", simulado });
      } catch {
        if (!cancelled) setFase({ tipo: "erro", titulo: "Sem conexão", texto: "Não foi possível conectar ao servidor." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function comecar() {
    if (iniciando) return;
    setIniciando(true);
    setErro("");
    const r = await iniciar();
    setIniciando(false);
    if (!r.ok) {
      setErro(r.erro);
      return;
    }
    setFase({ tipo: "prova", prova: r.prova });
    window.scrollTo({ top: 0 });
  }

  if (fase.tipo === "carregando") return <Carregando texto="Carregando simulado…" />;
  if (fase.tipo === "erro") return <Aviso titulo={fase.titulo} texto={fase.texto} acao={voltarParaLista} />;

  if (fase.tipo === "resultado")
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <CabecalhoModalidade voltar="/aluno/simulados" voltarRotulo="Simulados" titulo={fase.revisao.titulo} />
        <ResultadoSimulado revisao={fase.revisao} />
      </div>
    );

  if (fase.tipo === "prova")
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <CabecalhoModalidade voltar="/aluno/simulados" voltarRotulo="Simulados" eyebrow="Simulado" titulo={fase.prova.titulo} />
        <Prova
          key={fase.prova.tentativaId}
          prova={fase.prova}
          onResultado={(revisao) => {
            setFase({ tipo: "resultado", revisao });
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </div>
    );

  const { simulado } = fase;
  const regras = [
    {
      Icone: Timer,
      cor: "bg-grape-soft text-grape",
      texto:
        simulado.tempoLimiteMin !== null ? (
          <>
            Você tem <strong>{simulado.tempoLimiteMin} minutos</strong> para {simulado.totalItens} questões. Quando o tempo
            acabar, suas respostas são entregues automaticamente.
          </>
        ) : (
          <>{simulado.totalItens} questões, sem limite de tempo.</>
        ),
    },
    {
      Icone: PauseCircle,
      cor: "bg-candy-soft text-candy",
      texto: (
        <>
          <strong>Não dá para pausar.</strong> Se sair da página, o relógio continua correndo; ao voltar, você continua de
          onde parou.
        </>
      ),
    },
    {
      Icone: Send,
      cor: "bg-sun-soft text-sun-ink",
      texto: <>As respostas só são corrigidas quando você entregar. A correção completa aparece no final.</>,
    },
    {
      Icone: BarChart3,
      cor: "bg-grape-soft text-grape",
      texto: <>O resultado serve para você se medir: ele não muda o seu progresso na trilha.</>,
    },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <CabecalhoModalidade voltar="/aluno/simulados" voltarRotulo="Simulados" eyebrow={`Simulado ${simulado.nivel}`} titulo={simulado.titulo} />
      <div className="card space-y-5 p-5 sm:p-7">
        {simulado.descricao && <p className="text-ink-soft">{simulado.descricao}</p>}
        <div>
          <h2 className="mb-3 text-xl font-semibold text-ink">Antes de começar</h2>
          <ul className="space-y-3 text-ink">
            {regras.map(({ Icone, cor, texto }, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${cor}`} aria-hidden>
                  <Icone className="h-[18px] w-[18px]" />
                </span>
                <span>{texto}</span>
              </li>
            ))}
          </ul>
        </div>
        {simulado.secoes.length > 0 && (
          <p className="text-sm text-ink-soft">Seções: {simulado.secoes.map((s) => s.titulo).join(" · ")}</p>
        )}
        {simulado.melhorPercentual !== null && (
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            <Hourglass className="h-4 w-4" aria-hidden />
            Tentativas: {simulado.tentativas.length} · melhor nota {Math.round(simulado.melhorPercentual)}%
          </p>
        )}
        <Erro texto={erro} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link href="/aluno/simulados" className={classeBotao("secundario")}>
            Voltar
          </Link>
          <button type="button" onClick={() => void comecar()} disabled={iniciando} className={classeBotao("primario")}>
            {iniciando ? "Preparando…" : "Começar o simulado"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SimuladoPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  return <Simulado key={id} id={id} />;
}
