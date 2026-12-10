"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Dumbbell, NotebookPen, Timer } from "lucide-react";
import { Etiqueta } from "@/components/modalidades/ui";
import { Carregando } from "@/components/curso/ui";
import { apiFetch } from "@/lib/api";
import { lerErroApi } from "@/lib/curso";
import {
  naFaixa,
  ordemHabilidadesPratica,
  rotuloFaixaTempo,
  rotuloHabilidadeDe,
  type FaixaTempo,
  type HabilidadePratica,
  type Nivel,
  type PraticaResumo,
} from "@/lib/modalidades";

const entradas = [
  {
    href: "#biblioteca",
    titulo: "Prática livre",
    texto: "Atividades curtas por habilidade, com correção na hora.",
    Icone: Dumbbell,
    cor: "bg-grape-soft text-grape",
  },
  {
    href: "/aluno/simulados",
    titulo: "Simulados",
    texto: "Provas com tempo no formato de exame, para medir seu nível.",
    Icone: Timer,
    cor: "bg-candy-soft text-candy",
  },
  {
    href: "/aluno/redacao",
    titulo: "Redação",
    texto: "Escreva um texto e receba a correção da professora.",
    Icone: NotebookPen,
    cor: "bg-sky-soft text-sky",
  },
];

function Chip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={`min-h-[40px] shrink-0 rounded-full border-2 px-3.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-grape/30 ${
        ativo ? "border-grape bg-grape-soft text-grape" : "border-line bg-card text-ink-soft hover:border-line-strong hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function GrupoFiltro({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap items-center gap-2">
      <span className="mr-1 w-full text-xs font-semibold uppercase tracking-wide text-ink-faint sm:w-auto">{rotulo}</span>
      {children}
    </div>
  );
}

function CartaoPratica({ p }: { p: PraticaResumo }) {
  return (
    <li>
      <Link
        href={`/aluno/praticar/${p.id}`}
        className="card flex h-full flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-4 focus-visible:ring-grape/30"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Etiqueta tom="grape">{rotuloHabilidadeDe(p.habilidade)}</Etiqueta>
          <Etiqueta>{p.nivel}</Etiqueta>
          <Etiqueta>
            <Clock className="h-3.5 w-3.5" aria-hidden /> {p.minutos} min
          </Etiqueta>
        </div>
        <div className="flex-1">
          <h3 className="font-display text-lg font-semibold leading-snug text-ink">{p.titulo}</h3>
          <p className="mt-1 text-sm text-ink-soft">{p.descricao}</p>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-ink-faint">{p.totalItens} {p.totalItens === 1 ? "questão" : "questões"}</span>
          {p.concluida ? (
            <Etiqueta tom="sucesso">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Concluída · {Math.round(p.melhorPercentual ?? 0)}%
            </Etiqueta>
          ) : p.melhorPercentual !== null ? (
            <Etiqueta tom="sol">Melhor: {Math.round(p.melhorPercentual)}%</Etiqueta>
          ) : null}
        </div>
      </Link>
    </li>
  );
}

export default function PraticarPage() {
  const [praticas, setPraticas] = useState<PraticaResumo[] | null>(null);
  const [erro, setErro] = useState("");
  const [habilidade, setHabilidade] = useState<HabilidadePratica | null>(null);
  const [nivel, setNivel] = useState<Nivel | null>(null);
  const [tempo, setTempo] = useState<FaixaTempo | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/curso/pratica");
        if (cancelled) return;
        if (!res.ok) {
          setErro(await lerErroApi(res, "Não foi possível carregar as atividades."));
          return;
        }
        const data: PraticaResumo[] = await res.json();
        if (!cancelled) setPraticas(data);
      } catch {
        if (!cancelled) setErro("Não foi possível conectar ao servidor.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const habilidadesDisponiveis = useMemo(() => {
    const presentes = new Set((praticas ?? []).map((p) => p.habilidade));
    return ordemHabilidadesPratica.filter((h) => presentes.has(h));
  }, [praticas]);

  const filtradas = (praticas ?? []).filter(
    (p) =>
      (!habilidade || p.habilidade === habilidade) && (!nivel || p.nivel === nivel) && (!tempo || naFaixa(p.minutos, tempo))
  );
  const temFiltro = habilidade || nivel || tempo;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <p className="eyebrow text-grape">Além da trilha</p>
        <h1 className="mt-1 text-[1.75rem] font-semibold leading-tight text-ink sm:text-3xl">Praticar</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          Treine o que quiser, no seu ritmo. Nada aqui muda o seu progresso na trilha do curso.
        </p>
      </div>

      <ul className="grid gap-3 sm:grid-cols-3">
        {entradas.map(({ href, titulo, texto, Icone, cor }) => (
          <li key={titulo}>
            <Link
              href={href}
              className="card flex h-full items-start gap-3 p-5 transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-4 focus-visible:ring-grape/30 sm:flex-col"
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${cor}`} aria-hidden>
                <Icone className="h-6 w-6" />
              </span>
              <span>
                <span className="block font-display text-lg font-semibold text-ink">{titulo}</span>
                <span className="mt-0.5 block text-sm text-ink-soft">{texto}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <section id="biblioteca" aria-labelledby="titulo-biblioteca" className="scroll-mt-24 space-y-4">
        <h2 id="titulo-biblioteca" className="text-xl font-semibold text-ink">
          Prática livre
        </h2>

        {erro ? (
          <p className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-ink" role="alert">
            {erro}
          </p>
        ) : praticas === null ? (
          <Carregando texto="Carregando atividades…" />
        ) : praticas.length === 0 ? (
          <div className="card p-6 text-center text-ink-soft">Ainda não há atividades de prática. Volte em breve!</div>
        ) : (
          <>
            <div className="card space-y-3 p-4">
              <GrupoFiltro rotulo="Habilidade">
                <Chip ativo={habilidade === null} onClick={() => setHabilidade(null)}>
                  Todas
                </Chip>
                {habilidadesDisponiveis.map((h) => (
                  <Chip key={h} ativo={habilidade === h} onClick={() => setHabilidade(habilidade === h ? null : h)}>
                    {rotuloHabilidadeDe(h)}
                  </Chip>
                ))}
              </GrupoFiltro>
              <GrupoFiltro rotulo="Nível">
                <Chip ativo={nivel === null} onClick={() => setNivel(null)}>
                  Todos
                </Chip>
                {(["A1", "A2"] as Nivel[]).map((n) => (
                  <Chip key={n} ativo={nivel === n} onClick={() => setNivel(nivel === n ? null : n)}>
                    {n}
                  </Chip>
                ))}
              </GrupoFiltro>
              <GrupoFiltro rotulo="Tempo">
                <Chip ativo={tempo === null} onClick={() => setTempo(null)}>
                  Qualquer
                </Chip>
                {(Object.keys(rotuloFaixaTempo) as FaixaTempo[]).map((f) => (
                  <Chip key={f} ativo={tempo === f} onClick={() => setTempo(tempo === f ? null : f)}>
                    {rotuloFaixaTempo[f]}
                  </Chip>
                ))}
              </GrupoFiltro>
            </div>

            <p className="text-sm text-ink-soft" aria-live="polite">
              {filtradas.length} {filtradas.length === 1 ? "atividade" : "atividades"}
            </p>

            {filtradas.length === 0 ? (
              <div className="card space-y-3 p-6 text-center">
                <p className="text-ink-soft">Nenhuma atividade com esses filtros.</p>
                {temFiltro && (
                  <button
                    type="button"
                    className="font-semibold text-grape hover:underline"
                    onClick={() => {
                      setHabilidade(null);
                      setNivel(null);
                      setTempo(null);
                    }}
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filtradas.map((p) => (
                  <CartaoPratica key={p.id} p={p} />
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}
