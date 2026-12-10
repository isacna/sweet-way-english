"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { rotuloStatus } from "@/lib/curso";
import { GabaritoView } from "@/components/conteudo/GabaritoView";
import { rotuloHabilidadePratica, rotuloTipoConjunto, type ConjuntoCompleto } from "@/components/conteudo/modalidades";

export default function ConjuntoConteudoPage() {
  const { id } = useParams<{ id: string }>();
  return <Conjunto key={id} id={id} />;
}

function Conjunto({ id }: { id: string }) {
  const router = useRouter();
  const [conjunto, setConjunto] = useState<ConjuntoCompleto | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const res = await apiFetch(`/conteudo/conjuntos/${id}`).catch(() => null);
      if (cancelado) return;
      if (!res) return setErro("Sem conexão com o servidor.");
      if (res.status === 401 || res.status === 403) return router.replace("/login");
      if (!res.ok) return setErro(res.status === 404 ? "Conjunto não encontrado." : "Não foi possível carregar o conjunto.");
      setConjunto((await res.json()) as ConjuntoCompleto);
    })();
    return () => {
      cancelado = true;
    };
  }, [id, router]);

  let numero = 0;
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <Link
          href={
            conjunto?.tipo === "pratica"
              ? "/professor/conteudo/pratica"
              : conjunto?.tipo === "simulado"
                ? "/professor/conteudo/simulados"
                : "/professor/conteudo/teste-de-nivel"
          }
          className="inline-flex items-center gap-2 text-sm text-ink-soft hover:text-ink mb-2"
        >
          ← Voltar
        </Link>
        {conjunto && (
          <>
            <p className="eyebrow text-grape">
              {rotuloTipoConjunto[conjunto.tipo]}
              {conjunto.nivel ? ` · ${conjunto.nivel}` : ""}
              {conjunto.habilidade ? ` · ${rotuloHabilidadePratica[conjunto.habilidade] ?? conjunto.habilidade}` : ""} ·{" "}
              {rotuloStatus[conjunto.status]}
            </p>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">{conjunto.titulo}</h1>
            <p className="text-ink-soft mt-1">{conjunto.descricao}</p>
            {conjunto.tipo === "nivelamento" && (
              <p className="mt-3 text-sm text-ink-soft">
                Cada bloco cobre dois módulos. O ponto de partida é o primeiro bloco em que o aluno acerta menos de 2 de 3.
              </p>
            )}
          </>
        )}
      </div>

      {erro && <p className="text-sm text-danger-ink bg-danger-soft px-4 py-3 rounded-2xl font-medium">{erro}</p>}
      {!conjunto && !erro && <p className="p-8 rounded-xl bg-card border border-line text-ink-soft">Carregando…</p>}

      {conjunto?.secoes.map((s) => (
        <section key={s.chave} className="space-y-3" aria-label={s.titulo}>
          <h2 className="text-lg font-semibold text-ink">{s.titulo}</h2>
          <ol className="space-y-3">
            {s.itens.map((item) => {
              numero++;
              return (
                <li key={item.id} className="card p-4">
                  <p className="mb-2 text-xs font-semibold text-ink-faint">Item {numero}</p>
                  <GabaritoView item={item} />
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
