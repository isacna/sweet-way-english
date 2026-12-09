"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Aviso, Carregando, classeBotao } from "@/components/curso/ui";
import { ResultadoSimulado } from "@/components/modalidades/ResultadoSimulado";
import { CabecalhoModalidade } from "@/components/modalidades/ui";
import { apiFetch } from "@/lib/api";
import { lerErroApi } from "@/lib/curso";
import type { RevisaoSimulado } from "@/lib/modalidades";

const voltarParaLista = (
  <Link href="/aluno/simulados" className={classeBotao("primario")}>
    Ver simulados
  </Link>
);

function Tentativa({ id }: { id: string }) {
  const [revisao, setRevisao] = useState<RevisaoSimulado | null>(null);
  const [erro, setErro] = useState<{ titulo: string; texto: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/curso/simulados/tentativas/${encodeURIComponent(id)}`);
        if (cancelled) return;
        if (!res.ok) {
          setErro(
            res.status === 404
              ? { titulo: "Tentativa não encontrada", texto: "Confira o histórico na lista de simulados." }
              : res.status === 409
                ? { titulo: "Simulado em andamento", texto: "Esta tentativa ainda não foi entregue. Volte à lista para continuar." }
                : { titulo: "Algo deu errado", texto: await lerErroApi(res, "Não foi possível carregar a revisão.") }
          );
          return;
        }
        const data: RevisaoSimulado = await res.json();
        // A revisão do histórico não mostra XP (ele só vale na entrega)
        if (!cancelled) setRevisao({ ...data, xpGanho: undefined });
      } catch {
        if (!cancelled) setErro({ titulo: "Sem conexão", texto: "Não foi possível conectar ao servidor." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (erro) return <Aviso titulo={erro.titulo} texto={erro.texto} acao={voltarParaLista} />;
  if (!revisao) return <Carregando texto="Carregando revisão…" />;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <CabecalhoModalidade voltar="/aluno/simulados" voltarRotulo="Simulados" eyebrow="Revisão" titulo={revisao.titulo} />
      <ResultadoSimulado revisao={revisao} historico />
    </div>
  );
}

export default function TentativaSimuladoPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  return <Tentativa key={id} id={id} />;
}
