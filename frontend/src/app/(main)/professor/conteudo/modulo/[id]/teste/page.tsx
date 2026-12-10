"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { rotuloHabilidade, type Habilidade, type TipoExercicio } from "@/lib/curso";
import { EditorExercicio } from "@/components/conteudo/EditorExercicio";
import { rotuloTipo } from "@/components/conteudo/formulario";
import {
  HABILIDADES_TESTE,
  ITENS_MINIMOS_POR_FORMA,
  TIPOS_TESTE,
  duplicarItens,
  itemTesteVazio,
  ordenarItens,
  problemasDoTeste,
  testeParaForm,
  testeParaPayload,
  type ItemTesteForm,
  type TesteEdicao,
  type TesteForm,
} from "@/components/conteudo/testeEditor";
import {
  Campo,
  ConfirmDialog,
  StatusBadge,
  classeBotaoPrimario,
  classeBotaoSecundario,
  classeInput,
} from "@/components/conteudo/ui";

const MENSAGEM_SAIR = "Há alterações não salvas neste teste. Sair mesmo assim?";

const descricaoHabilidade: Record<Habilidade, string> = {
  gramatica_vocabulario: "Itens sobre a gramática e o vocabulário do módulo.",
  leitura: "Compreensão de um texto curto (use o texto de apoio da múltipla escolha).",
  escrita: "O aluno escreve (tradução, correção, ordenar palavras).",
};

type Dialogo = { tipo: "remover"; forma: number } | { tipo: "descartar" } | null;

function instantaneo(f: TesteForm | null): string {
  return f ? JSON.stringify(testeParaPayload(f)) : "";
}

function formasComItens(itens: ItemTesteForm[]): number[] {
  const formas = [...new Set(itens.map((i) => i.forma))].sort((a, b) => a - b);
  return formas.length ? formas : [1];
}

export default function TesteModuloPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();

  const [teste, setTeste] = useState<TesteEdicao | null>(null);
  const [form, setForm] = useState<TesteForm | null>(null);
  const [salvo, setSalvo] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erroCarregar, setErroCarregar] = useState("");
  const [erroSalvar, setErroSalvar] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [formaAtiva, setFormaAtiva] = useState(1);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [novoTipo, setNovoTipo] = useState<Record<Habilidade, TipoExercicio>>({
    gramatica_vocabulario: "mcq",
    leitura: "mcq",
    escrita: "translate",
  });

  const aplicarTeste = useCallback((data: TesteEdicao) => {
    const f = testeParaForm(data);
    setTeste(data);
    setForm(f);
    setSalvo(instantaneo(f));
    setFormaAtiva((atual) => (f.formas.includes(atual) ? atual : f.formas[0]));
  }, []);

  const carregar = useCallback(async () => {
    setErroCarregar("");
    const res = await apiFetch(`/conteudo/modulos/${id}/teste`).catch(() => null);
    if (!res) {
      setErroCarregar("Sem conexão com o servidor.");
      setCarregando(false);
      return;
    }
    if (res.status === 401 || res.status === 403) {
      router.replace("/login?tipo=professor");
      return;
    }
    if (!res.ok) {
      setErroCarregar(res.status === 404 ? "Módulo não encontrado." : "Não foi possível carregar o teste.");
      setCarregando(false);
      return;
    }
    const data = (await res.json()) as TesteEdicao;
    setFormaAtiva(data.formas[0]?.forma ?? 1);
    aplicarTeste(data);
    setCarregando(false);
  }, [id, router, aplicarTeste]);

  useEffect(() => {
    queueMicrotask(() => {
      void carregar();
    });
  }, [carregar]);

  const atual = useMemo(() => instantaneo(form), [form]);
  const alterado = !!form && atual !== salvo;
  // Mesma regra do backend, calculada sobre o formulário (inclui o que ainda não foi salvo)
  const problemas = useMemo(() => (form ? problemasDoTeste(form.itens) : []), [form]);

  // Aviso de alterações não salvas: fechar/recarregar a aba e clicar em links da página
  useEffect(() => {
    if (!alterado) return;
    const antesDeSair = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const aoClicar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.getAttribute("href") || a.target === "_blank" || a.hasAttribute("download")) return;
      if (!window.confirm(MENSAGEM_SAIR)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", antesDeSair);
    document.addEventListener("click", aoClicar, true);
    return () => {
      window.removeEventListener("beforeunload", antesDeSair);
      document.removeEventListener("click", aoClicar, true);
    };
  }, [alterado]);

  const atualizarForm = (fn: (f: TesteForm) => TesteForm) => {
    setMensagem("");
    setForm((f) => (f ? fn(f) : f));
  };

  const atualizarItens = (fn: (lista: ItemTesteForm[]) => ItemTesteForm[]) =>
    atualizarForm((f) => ({ ...f, itens: fn(f.itens) }));

  /** Troca o item de lugar com o vizinho da mesma forma e habilidade. */
  function mover(chave: string, direcao: -1 | 1) {
    atualizarItens((lista) => {
      const i = lista.findIndex((e) => e.chave === chave);
      if (i < 0) return lista;
      const { forma, habilidade } = lista[i];
      let j = i + direcao;
      while (j >= 0 && j < lista.length && (lista[j].forma !== forma || lista[j].habilidade !== habilidade))
        j += direcao;
      if (j < 0 || j >= lista.length) return lista;
      const nova = [...lista];
      [nova[i], nova[j]] = [nova[j], nova[i]];
      return nova;
    });
  }

  function proximaForma(f: TesteForm): number {
    return Math.max(0, ...f.formas, ...f.itens.map((i) => i.forma)) + 1;
  }

  function novaForma() {
    if (!form) return;
    const n = proximaForma(form);
    atualizarForm((f) => ({ ...f, formas: [...f.formas, n] }));
    setFormaAtiva(n);
  }

  function duplicarForma(de: number) {
    if (!form) return;
    const n = proximaForma(form);
    atualizarForm((f) => ({ formas: [...f.formas, n], itens: [...f.itens, ...duplicarItens(f.itens, de, n)] }));
    setFormaAtiva(n);
  }

  function removerForma(forma: number) {
    if (!form) return;
    const restantes = form.formas.filter((n) => n !== forma);
    const formas = restantes.length ? restantes : [1];
    atualizarForm((f) => ({ formas, itens: f.itens.filter((i) => i.forma !== forma) }));
    setFormaAtiva(formas[0]);
    setDialogo(null);
  }

  async function salvar() {
    if (!form) return;
    setErroSalvar("");
    setMensagem("");
    setSalvando(true);
    const ordenado: TesteForm = { ...form, itens: ordenarItens(form.itens) };
    const res = await apiFetch(`/conteudo/modulos/${id}/teste`, {
      method: "PUT",
      body: JSON.stringify(testeParaPayload(ordenado)),
    }).catch(() => null);
    setSalvando(false);
    if (!res) {
      setErroSalvar("Sem conexão com o servidor. Suas alterações continuam aqui; tente de novo.");
      return;
    }
    if (res.status === 401 || res.status === 403) {
      router.replace("/login?tipo=professor");
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErroSalvar(data.error ?? "Não foi possível salvar o teste.");
      return;
    }
    const resposta = data as TesteEdicao;
    // A resposta vem na mesma ordem do envio (forma, ordem): mantém o editor (itens abertos) e só recebe os
    // ids dos itens novos. Formas sem itens não existem no servidor e somem.
    const recebidos = resposta.formas.flatMap((f) => [...f.itens].sort((a, b) => a.ordem - b.ordem));
    if (recebidos.length === ordenado.itens.length) {
      const f: TesteForm = {
        formas: formasComItens(ordenado.itens),
        itens: ordenado.itens.map((e, i) => ({ ...e, id: recebidos[i].id ?? e.id })),
      };
      setTeste(resposta);
      setForm(f);
      setSalvo(instantaneo(f));
      setFormaAtiva((a) => (f.formas.includes(a) ? a : f.formas[0]));
    } else {
      aplicarTeste(resposta);
    }
    setMensagem("Teste salvo.");
  }

  if (carregando) {
    return <p className="max-w-5xl mx-auto p-8 rounded-xl bg-card border border-line text-ink-soft">Carregando teste…</p>;
  }

  if (!form || !teste) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <Link href="/professor/conteudo" className="text-sm text-ink-soft hover:text-ink">
          ← Voltar ao conteúdo
        </Link>
        <p className="text-sm text-danger-ink bg-danger-soft px-4 py-3 rounded-2xl font-medium">
          {erroCarregar || "Teste indisponível."}
        </p>
      </div>
    );
  }

  const publicado = teste.modulo.status === "publicado";
  const contagem = (forma: number) => form.itens.filter((i) => i.forma === forma).length;
  const daForma = ordenarItens(form.itens.filter((i) => i.forma === formaAtiva));
  const numero = new Map(daForma.map((e, i) => [e.chave, i + 1]));
  const formaRemover = dialogo?.tipo === "remover" ? dialogo.forma : null;

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-28">
      <div className="space-y-2">
        <Link
          href="/professor/conteudo"
          className="inline-flex items-center gap-2 text-sm text-ink-soft hover:text-ink"
        >
          ← Voltar ao conteúdo
        </Link>
        <div className="min-w-0">
          <p className="text-sm text-ink-soft">Teste do módulo</p>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink break-words">{teste.modulo.titulo}</h1>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <StatusBadge status={teste.modulo.status} />
            <span className="text-xs text-ink-soft">{teste.modulo.slug}</span>
          </div>
          <p className="text-sm text-ink-soft mt-3 max-w-3xl">
            O aluno faz o teste depois de concluir todas as lições do módulo e precisa de 80% para liberar o
            próximo. Cada nova tentativa usa uma forma (versão paralela) diferente da anterior.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-sun/40 bg-sun-soft px-4 py-3 text-sm text-sun-ink">
        Esta página mostra o <strong>gabarito</strong> (destacado em verde). Ele nunca é enviado aos alunos antes
        de eles responderem.
      </div>

      {teste.tentativasAbertas > 0 && (
        <div className="rounded-xl border border-danger-bright/40 bg-danger-soft px-4 py-3 text-sm text-danger-ink">
          <strong>
            {teste.tentativasAbertas === 1
              ? "1 aluno está fazendo este teste agora."
              : `${teste.tentativasAbertas} alunos estão fazendo este teste agora.`}
          </strong>{" "}
          Itens removidos deixam de contar para eles.
        </div>
      )}

      <section
        aria-labelledby="teste-situacao"
        className={`rounded-xl border px-4 py-3 text-sm ${
          problemas.length
            ? "border-sun/40 bg-card text-ink"
            : "border-success-bright/40 bg-success-soft text-success-ink"
        }`}
      >
        <h2 id="teste-situacao" className="font-semibold">
          {problemas.length ? "Para publicar o módulo falta:" : "Teste completo"}
        </h2>
        {problemas.length > 0 && (
          <ul className="mt-1 list-disc list-inside text-ink-soft">
            {problemas.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <p className={`mt-2 text-xs ${problemas.length ? "text-ink-soft" : ""}`}>
          Para publicar: pelo menos 2 formas, cada uma com {ITENS_MINIMOS_POR_FORMA} itens ou mais e as três
          habilidades ({HABILIDADES_TESTE.map((h) => rotuloHabilidade[h].toLowerCase()).join(", ")}).
          {alterado && " Já considera as alterações não salvas."}
        </p>
        {publicado && (
          <p className={`mt-2 text-xs font-medium ${problemas.length ? "text-danger-ink" : ""}`}>
            O módulo está publicado: o teste precisa continuar completo para ser salvo.
            {problemas.length > 0 && " Do jeito que está, o servidor vai recusar o salvamento."}
          </p>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Formas do teste">
            {form.formas.map((n) => (
              <button
                key={n}
                type="button"
                role="tab"
                aria-selected={n === formaAtiva}
                onClick={() => setFormaAtiva(n)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
                  n === formaAtiva
                    ? "bg-accent text-white shadow-sm"
                    : "bg-card border border-line-strong text-ink hover:bg-gray-50"
                }`}
              >
                Forma {n} ({contagem(n)} {contagem(n) === 1 ? "item" : "itens"})
              </button>
            ))}
          </div>
          <button type="button" onClick={novaForma} className={classeBotaoSecundario}>
            + Nova forma
          </button>
        </div>

        <div className="rounded-xl bg-gray-50 border border-line p-4 space-y-5" role="tabpanel" aria-label={`Forma ${formaAtiva}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-xs">
              {HABILIDADES_TESTE.map((h) => (
                <span key={h} className="px-2.5 py-1 rounded-full bg-card border border-gray-200 text-ink-soft">
                  {rotuloHabilidade[h]}: {daForma.filter((i) => i.habilidade === h).length}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={daForma.length === 0}
                onClick={() => duplicarForma(formaAtiva)}
                className={classeBotaoSecundario}
                title="Cria uma nova forma com uma cópia destes itens"
              >
                Duplicar forma
              </button>
              <button
                type="button"
                disabled={form.formas.length <= 1 && daForma.length === 0}
                onClick={() => setDialogo({ tipo: "remover", forma: formaAtiva })}
                className={`${classeBotaoSecundario} text-danger-ink`}
              >
                Remover forma
              </button>
            </div>
          </div>
          {daForma.length === 0 && (
            <p className="text-sm text-ink-soft">
              Forma vazia. Adicione itens abaixo ou use &quot;Duplicar forma&quot; em outra forma para partir de uma
              cópia. Uma forma sem itens não é salva.
            </p>
          )}

          {HABILIDADES_TESTE.map((h) => {
            const daHabilidade = daForma.filter((i) => i.habilidade === h);
            return (
              <div key={h} className="space-y-3">
                <div>
                  <h3 className="font-semibold text-ink">
                    {rotuloHabilidade[h]}{" "}
                    <span className="text-sm font-normal text-ink-soft">({daHabilidade.length})</span>
                  </h3>
                  <p className="text-xs text-ink-soft">{descricaoHabilidade[h]}</p>
                </div>
                {daHabilidade.map((item, i) => (
                  <EditorExercicio
                    key={item.chave}
                    numero={numero.get(item.chave) ?? 0}
                    valor={item}
                    ocultarEtapa
                    ocultarTags
                    tiposPermitidos={TIPOS_TESTE}
                    salvarOQue="o teste"
                    camposExtras={
                      <CamposItemTeste
                        item={item}
                        formas={form.formas}
                        onChange={(parcial) =>
                          atualizarItens((lista) =>
                            lista.map((e) => (e.chave === item.chave ? { ...e, ...parcial } : e))
                          )
                        }
                      />
                    }
                    onChange={(v) =>
                      atualizarItens((lista) =>
                        lista.map((e) =>
                          e.chave === item.chave
                            ? { ...v, etapa: "quiz", forma: e.forma, habilidade: e.habilidade }
                            : e
                        )
                      )
                    }
                    onRemover={() => atualizarItens((lista) => lista.filter((e) => e.chave !== item.chave))}
                    onSubir={i > 0 ? () => mover(item.chave, -1) : undefined}
                    onDescer={i < daHabilidade.length - 1 ? () => mover(item.chave, 1) : undefined}
                  />
                ))}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Tipo do novo item (${rotuloHabilidade[h]})`}
                    value={novoTipo[h]}
                    onChange={(e) => setNovoTipo((t) => ({ ...t, [h]: e.target.value as TipoExercicio }))}
                    className="px-3 py-2 rounded-xl border border-line-strong bg-card text-sm text-ink focus:outline-none focus:ring-4 focus:ring-accent/15 focus:border-accent"
                  >
                    {TIPOS_TESTE.map((t) => (
                      <option key={t} value={t}>
                        {rotuloTipo[t]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => atualizarItens((lista) => [...lista, itemTesteVazio(formaAtiva, h, novoTipo[h])])}
                    className={classeBotaoSecundario}
                  >
                    + Adicionar item
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="fixed bottom-0 inset-x-0 z-40 border-t border-line bg-card/90 backdrop-blur-md shadow-[0_-8px_24px_-16px_rgb(34_27_58/0.25)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0 text-sm" aria-live="polite">
            {erroSalvar ? (
              <p className="text-danger-ink bg-danger-soft border border-danger-bright/40 rounded-lg px-3 py-2 whitespace-pre-line break-words max-h-32 overflow-y-auto">
                <strong>Não foi salvo: </strong>
                {erroSalvar}
              </p>
            ) : alterado ? (
              <p className="text-sun-ink">Há alterações não salvas.</p>
            ) : mensagem ? (
              <p className="text-success-ink">{mensagem}</p>
            ) : (
              <p className="text-ink-soft">Tudo salvo.</p>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            {alterado && (
              <button type="button" onClick={() => setDialogo({ tipo: "descartar" })} className={classeBotaoSecundario}>
                Descartar
              </button>
            )}
            <button
              type="button"
              disabled={!alterado || salvando}
              onClick={() => void salvar()}
              className={classeBotaoPrimario}
            >
              {salvando ? "Salvando…" : "Salvar teste"}
            </button>
          </div>
        </div>
      </div>

      {formaRemover !== null && (
        <ConfirmDialog
          titulo={`Remover a forma ${formaRemover}?`}
          rotuloConfirmar="Remover forma"
          perigo
          onConfirmar={() => removerForma(formaRemover)}
          onCancelar={() => setDialogo(null)}
        >
          {contagem(formaRemover) > 0 ? (
            <p>
              {contagem(formaRemover) === 1
                ? "O item desta forma será removido."
                : `Os ${contagem(formaRemover)} itens desta forma serão removidos.`}{" "}
              A remoção só vale quando você salvar o teste.
            </p>
          ) : (
            <p>A forma não tem itens.</p>
          )}
        </ConfirmDialog>
      )}

      {dialogo?.tipo === "descartar" && (
        <ConfirmDialog
          titulo="Descartar alterações?"
          rotuloConfirmar="Descartar"
          perigo
          onConfirmar={() => {
            setErroSalvar("");
            setDialogo(null);
            aplicarTeste(teste);
          }}
          onCancelar={() => setDialogo(null)}
        >
          <p>Todas as alterações não salvas deste teste serão perdidas.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function CamposItemTeste({
  item,
  formas,
  onChange,
}: {
  item: ItemTesteForm;
  formas: number[];
  onChange: (parcial: Partial<Pick<ItemTesteForm, "forma" | "habilidade">>) => void;
}) {
  const idBase = `item-${item.chave}`;
  return (
    <>
      <Campo rotulo="Habilidade" htmlFor={`${idBase}-habilidade`}>
        <select
          id={`${idBase}-habilidade`}
          value={item.habilidade}
          onChange={(e) => onChange({ habilidade: e.target.value as Habilidade })}
          className={classeInput}
        >
          {HABILIDADES_TESTE.map((h) => (
            <option key={h} value={h}>
              {rotuloHabilidade[h]}
            </option>
          ))}
        </select>
      </Campo>
      {formas.length > 1 && (
        <Campo rotulo="Forma" htmlFor={`${idBase}-forma`}>
          <select
            id={`${idBase}-forma`}
            value={item.forma}
            onChange={(e) => onChange({ forma: Number(e.target.value) })}
            className={classeInput}
          >
            {formas.map((n) => (
              <option key={n} value={n}>
                Forma {n}
              </option>
            ))}
          </select>
        </Campo>
      )}
    </>
  );
}
