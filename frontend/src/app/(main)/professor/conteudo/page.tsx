"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { rotuloStatus, type StatusConteudo } from "@/lib/curso";
import { tempoRelativoPt } from "@/lib/timePt";
import type { LicaoPainel, ModuloPainel, PainelConteudo } from "@/components/conteudo/tipos";
import {
  ConfirmDialog,
  StatusBadge,
  classeBotaoPrimario,
  classeBotaoSecundario,
  formatarData,
} from "@/components/conteudo/ui";
import { DialogoModulo, DialogoNovaLicao } from "@/components/conteudo/DialogosModulo";
import { DialogoNivel } from "@/components/conteudo/DialogoNivel";
import { ConfirmarDialogo } from "@/components/painel/Dialogo";
import { classeCampo, classeLinkAcao, erroDaApi } from "@/components/painel/ui";

type AcaoModulo = { modulo: ModuloPainel; status: StatusConteudo };
type Nivel = PainelConteudo["niveis"][number];
type FiltroStatus = "todos" | StatusConteudo | "pendente";
type Exclusao =
  | { tipo: "modulo"; modulo: ModuloPainel }
  | { tipo: "licao"; licao: LicaoPainel; modulo: ModuloPainel }
  | { tipo: "nivel"; nivel: Nivel };
type DialogoAberto =
  | { tipo: "novoNivel" }
  | { tipo: "editarNivel"; nivel: Nivel }
  | { tipo: "novoModulo"; nivel: Nivel }
  | { tipo: "editarModulo"; moduloId: number }
  | { tipo: "novaLicao"; modulo: ModuloPainel };

const STATUS: StatusConteudo[] = ["rascunho", "revisao", "publicado"];
const CHAVE_ABERTOS = "sw-conteudo-abertos";

/** Botões do cabeçalho do módulo com alvo de toque de 44px (as classes de conteúdo/ui têm 40px). */
const classeBotaoSec44 = `${classeBotaoSecundario} !min-h-[44px]`;
const classeBotaoPri44 = `${classeBotaoPrimario} !min-h-[44px]`;
const classeDespublicar =
  "inline-flex min-h-[44px] items-center justify-center font-semibold rounded-xl border border-danger-bright/50 bg-card text-danger-ink px-4 py-2 text-sm hover:bg-danger-soft";
const classeAcaoPerigo =
  "inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 -mx-2 text-sm font-semibold text-danger-ink hover:bg-danger-soft disabled:pointer-events-none disabled:opacity-50";

/** Minúsculas e sem acento, para a busca. */
function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function lerAbertos(): Set<number> {
  try {
    const bruto = window.localStorage.getItem(CHAVE_ABERTOS);
    const lista: unknown = bruto ? JSON.parse(bruto) : [];
    return new Set(Array.isArray(lista) ? lista.filter((x): x is number => typeof x === "number") : []);
  } catch {
    return new Set();
  }
}

function gravarAbertos(abertos: Set<number>) {
  try {
    window.localStorage.setItem(CHAVE_ABERTOS, JSON.stringify([...abertos]));
  } catch {
    // Sem armazenamento (aba privada etc.): só não lembra o que estava aberto.
  }
}

export default function ProfessorConteudoPage() {
  const router = useRouter();
  const [painel, setPainel] = useState<PainelConteudo | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const erroRef = useRef<HTMLDivElement>(null);
  const [confirmando, setConfirmando] = useState<AcaoModulo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [publicandoLicao, setPublicandoLicao] = useState<number | null>(null);

  // Filtros
  const [busca, setBusca] = useState("");
  const [nivelFiltro, setNivelFiltro] = useState<number | "todos">("todos");
  const [statusFiltro, setStatusFiltro] = useState<FiltroStatus>("todos");

  // Módulos abertos (lembrados no navegador) e os recolhidos à mão enquanto um filtro os abria sozinho
  const [abertos, setAbertos] = useState<Set<number>>(() => new Set());
  const [recolhidos, setRecolhidos] = useState<{ chave: string; ids: Set<number> }>({ chave: "", ids: new Set() });

  // Criar / editar / excluir
  const [dialogo, setDialogo] = useState<DialogoAberto | null>(null);
  const [excluindo, setExcluindo] = useState<Exclusao | null>(null);
  const [erroExclusao, setErroExclusao] = useState("");

  const carregar = useCallback(async () => {
    setErro("");
    const res = await apiFetch("/conteudo").catch(() => null);
    if (!res) {
      setErro("Sem conexão com o servidor.");
      setCarregando(false);
      return;
    }
    if (res.status === 401 || res.status === 403) {
      router.replace("/login");
      return;
    }
    if (!res.ok) {
      setErro("Não foi possível carregar o conteúdo do curso.");
      setCarregando(false);
      return;
    }
    setPainel((await res.json()) as PainelConteudo);
    setCarregando(false);
  }, [router]);

  useEffect(() => {
    queueMicrotask(() => {
      setAbertos(lerAbertos());
      void carregar();
    });
  }, [carregar]);

  // Um erro novo (ex.: 409 ao publicar) aparece no topo: rola até ele para não passar despercebido
  useEffect(() => {
    if (erro) erroRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [erro]);

  const termo = normalizar(busca.trim());
  const filtroConteudoAtivo = termo !== "" || statusFiltro !== "todos";
  const filtrosAtivos = filtroConteudoAtivo || nivelFiltro !== "todos";
  const chaveFiltro = `${termo}|${statusFiltro}`;

  const niveisVisiveis = useMemo(() => {
    if (!painel) return [];
    const statusOk = (s: StatusConteudo) =>
      statusFiltro === "todos" ? true : statusFiltro === "pendente" ? s !== "publicado" : s === statusFiltro;
    return painel.niveis
      .filter((n) => nivelFiltro === "todos" || n.id === nivelFiltro)
      .map((n) => ({
        ...n,
        modulos: n.modulos
          .map((m) => {
            const moduloCasaTexto = termo === "" || normalizar(`${m.titulo} ${m.tema}`).includes(termo);
            const licoes = m.licoes.filter(
              (l) => statusOk(l.status) && (moduloCasaTexto || normalizar(l.titulo).includes(termo)),
            );
            const visivel = licoes.length > 0 || (moduloCasaTexto && statusOk(m.status));
            return visivel ? { ...m, licoes } : null;
          })
          .filter((m): m is ModuloPainel => m !== null),
      }))
      // Sem busca/status, um nível vazio continua visível para dar para criar o primeiro módulo
      .filter((n) => n.modulos.length > 0 || !filtroConteudoAtivo);
  }, [painel, termo, nivelFiltro, statusFiltro, filtroConteudoAtivo]);

  const resultado = useMemo(() => {
    let modulos = 0;
    let licoes = 0;
    niveisVisiveis.forEach((n) =>
      n.modulos.forEach((m) => {
        modulos += 1;
        licoes += m.licoes.length;
      }),
    );
    return { modulos, licoes };
  }, [niveisVisiveis]);

  const totais = useMemo(() => {
    const t: Record<StatusConteudo, number> = { rascunho: 0, revisao: 0, publicado: 0 };
    painel?.niveis.forEach((n) => n.modulos.forEach((m) => m.licoes.forEach((l) => (t[l.status] += 1))));
    return t;
  }, [painel]);

  const recolhidosAgora = recolhidos.chave === chaveFiltro ? recolhidos.ids : null;

  function estaAberto(m: ModuloPainel): boolean {
    if (abertos.has(m.id)) return true;
    return filtroConteudoAtivo && m.licoes.length > 0 && !recolhidosAgora?.has(m.id);
  }

  function mudarAbertos(fn: (s: Set<number>) => void) {
    setAbertos((atual) => {
      const novo = new Set(atual);
      fn(novo);
      gravarAbertos(novo);
      return novo;
    });
  }

  function alternar(m: ModuloPainel) {
    const aberto = estaAberto(m);
    mudarAbertos((s) => (aberto ? s.delete(m.id) : s.add(m.id)));
    const ids = new Set(recolhidosAgora ?? []);
    if (aberto) ids.add(m.id);
    else ids.delete(m.id);
    setRecolhidos({ chave: chaveFiltro, ids });
  }

  function expandirTudo() {
    const ids = niveisVisiveis.flatMap((n) => n.modulos.map((m) => m.id));
    mudarAbertos((s) => ids.forEach((id) => s.add(id)));
    setRecolhidos({ chave: chaveFiltro, ids: new Set() });
  }

  function recolherTudo() {
    const ids = niveisVisiveis.flatMap((n) => n.modulos.map((m) => m.id));
    mudarAbertos((s) => ids.forEach((id) => s.delete(id)));
    setRecolhidos({ chave: chaveFiltro, ids: new Set(ids) });
  }

  function limparFiltros() {
    setBusca("");
    setNivelFiltro("todos");
    setStatusFiltro("todos");
  }

  async function mudarStatusModulo() {
    if (!confirmando) return;
    setErro("");
    setOcupado(true);
    const publicar = confirmando.status === "publicado";
    const res = await apiFetch(`/conteudo/modulos/${confirmando.modulo.id}/status`, {
      method: "PATCH",
      body: JSON.stringify(publicar ? { status: "publicado", incluirLicoes: true } : { status: confirmando.status }),
    }).catch(() => null);
    setOcupado(false);
    setConfirmando(null);
    if (!res || !res.ok) {
      setErro(await erroDaApi(res, "Não foi possível alterar o status do módulo."));
      return;
    }
    void carregar();
  }

  async function publicarLicao(id: number) {
    setErro("");
    setPublicandoLicao(id);
    const res = await apiFetch(`/conteudo/licoes/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "publicado" }),
    }).catch(() => null);
    setPublicandoLicao(null);
    if (!res || !res.ok) {
      setErro(await erroDaApi(res, "Não foi possível publicar a lição."));
      return;
    }
    void carregar();
  }

  async function excluir() {
    if (!excluindo) return;
    setErroExclusao("");
    setOcupado(true);
    const caminho =
      excluindo.tipo === "nivel"
        ? `/conteudo/niveis/${excluindo.nivel.id}`
        : excluindo.tipo === "modulo"
          ? `/conteudo/modulos/${excluindo.modulo.id}`
          : `/conteudo/licoes/${excluindo.licao.id}`;
    const res = await apiFetch(caminho, { method: "DELETE" }).catch(() => null);
    setOcupado(false);
    if (!res || !res.ok) {
      setErroExclusao(
        await erroDaApi(
          res,
          excluindo.tipo === "nivel"
            ? "Não foi possível excluir o nível."
            : excluindo.tipo === "modulo"
              ? "Não foi possível excluir o módulo."
              : "Não foi possível excluir a lição.",
        ),
      );
      return;
    }
    if (excluindo.tipo === "modulo") {
      const id = excluindo.modulo.id;
      mudarAbertos((s) => s.delete(id));
    }
    setExcluindo(null);
    void carregar();
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div>
        <Link
          href="/professor"
          className="inline-flex items-center gap-2 text-sm text-ink-soft hover:text-ink mb-2"
        >
          ← Voltar ao painel
        </Link>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Conteúdo do curso</h1>
        <p className="text-ink-soft mt-1">
          Crie, revise e publique os módulos e as lições do curso autoguiado. O conteúdo é o mesmo para todas as turmas.
        </p>
        <button type="button" onClick={() => setDialogo({ tipo: "novoNivel" })} className={`${classeBotaoSec44} mt-3`}>
          <Plus aria-hidden className="h-4 w-4" />
          Novo nível
        </button>
      </div>

      <div className="rounded-[var(--radius-card)] border border-grape-soft bg-grape-mist px-5 py-4 text-sm text-ink space-y-1">
        <p className="font-semibold">Nada aparece para os alunos antes de ser publicado.</p>
        <p className="text-ink-soft">
          Um aluno só vê uma lição quando ela <strong>e</strong> o módulo dela estão com o status
          &quot;Publicado&quot;. Abra cada lição, confira a explicação e o gabarito dos exercícios e publique quando
          estiver tudo certo. Uma lição só pode ser publicada com mini-quiz, e um módulo só com teste.
        </p>
      </div>

      <div ref={erroRef} aria-live="assertive" className={erro ? "scroll-mt-24" : undefined}>
        {erro && (
          <p role="alert" className="text-sm text-danger-ink bg-danger-soft px-4 py-3 rounded-2xl font-medium">
            {erro}
          </p>
        )}
      </div>

      {painel && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-sm">
            {STATUS.map((s) => (
              <span key={s} className="inline-flex items-center gap-2 rounded-xl bg-card border border-line px-3 py-1.5 shadow-sm">
                <StatusBadge status={s} />
                <span className="font-semibold text-ink">{totais[s]}</span>
                <span className="text-ink-soft">{totais[s] === 1 ? "lição" : "lições"}</span>
              </span>
            ))}
          </div>

          <div role="search" aria-label="Filtrar conteúdo" className="card p-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <div>
                <label htmlFor="conteudo-busca" className="mb-1.5 block text-sm font-semibold text-ink">
                  Buscar
                </label>
                <div className="relative">
                  <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
                  <input
                    id="conteudo-busca"
                    type="search"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Título do módulo, tema ou lição"
                    className={`${classeCampo} pl-9`}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="conteudo-nivel" className="mb-1.5 block text-sm font-semibold text-ink">
                  Nível
                </label>
                <select
                  id="conteudo-nivel"
                  value={nivelFiltro}
                  onChange={(e) => setNivelFiltro(e.target.value === "todos" ? "todos" : Number(e.target.value))}
                  className={classeCampo}
                >
                  <option value="todos">Todos</option>
                  {painel.niveis.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.codigo} · {n.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="conteudo-status" className="mb-1.5 block text-sm font-semibold text-ink">
                  Status
                </label>
                <select
                  id="conteudo-status"
                  value={statusFiltro}
                  onChange={(e) => setStatusFiltro(e.target.value as FiltroStatus)}
                  className={classeCampo}
                >
                  <option value="todos">Todos</option>
                  {STATUS.map((s) => (
                    <option key={s} value={s}>
                      {rotuloStatus[s]}
                    </option>
                  ))}
                  <option value="pendente">Falta revisar (não publicado)</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-sm text-ink-soft" aria-live="polite">
                {resultado.modulos} {resultado.modulos === 1 ? "módulo" : "módulos"} · {resultado.licoes}{" "}
                {resultado.licoes === 1 ? "lição" : "lições"}
                {filtrosAtivos && " encontradas"}
              </p>
              <div className="flex flex-wrap items-center gap-x-4">
                {filtrosAtivos && (
                  <button type="button" onClick={limparFiltros} className={classeLinkAcao}>
                    Limpar filtros
                  </button>
                )}
                <button type="button" onClick={expandirTudo} className={classeLinkAcao}>
                  Expandir tudo
                </button>
                <button type="button" onClick={recolherTudo} className={classeLinkAcao}>
                  Recolher tudo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {carregando ? (
        <p className="p-8 rounded-xl bg-card border border-line text-ink-soft">Carregando conteúdo…</p>
      ) : painel && painel.niveis.length === 0 ? (
        <p className="p-8 rounded-xl bg-card border border-line text-ink-soft">
          Nenhum conteúdo importado ainda. Rode <code>npm run conteudo:importar</code> no backend.
        </p>
      ) : painel && resultado.modulos === 0 && filtroConteudoAtivo ? (
        <div className="p-8 rounded-xl bg-card border border-line text-center space-y-3">
          <p className="text-ink-soft">
            {statusFiltro === "pendente" && termo === ""
              ? "Tudo revisado e publicado."
              : "Nenhum módulo ou lição encontrado com estes filtros."}
          </p>
          <button type="button" onClick={limparFiltros} className={classeBotaoSec44}>
            Limpar filtros
          </button>
        </div>
      ) : (
        niveisVisiveis.map((nivel) => {
          const nivelOriginal = painel?.niveis.find((n) => n.id === nivel.id) ?? nivel;
          return (
            <section key={nivel.id} className="space-y-4" aria-labelledby={`nivel-${nivel.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-1">
                  <h2 id={`nivel-${nivel.id}`} className="text-lg font-semibold tracking-[-0.01em] text-ink">
                    {nivel.codigo} · {nivel.nome}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setDialogo({ tipo: "editarNivel", nivel: nivelOriginal })}
                    aria-label={`Editar o nível ${nivel.codigo}`}
                    title="Editar nível"
                    className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-gray-100 hover:text-ink"
                  >
                    <Pencil aria-hidden className="h-4 w-4" />
                  </button>
                  {nivelOriginal.modulos.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setErroExclusao("");
                        setExcluindo({ tipo: "nivel", nivel: nivelOriginal });
                      }}
                      aria-label={`Excluir o nível ${nivel.codigo}`}
                      title="Excluir nível (vazio)"
                      className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-danger-soft hover:text-danger-ink"
                    >
                      <Trash2 aria-hidden className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDialogo({ tipo: "novoModulo", nivel: nivelOriginal })}
                  className={classeBotaoSec44}
                >
                  <Plus aria-hidden className="h-4 w-4" />
                  Novo módulo
                </button>
              </div>
              {nivel.modulos.length === 0 && (
                <p className="p-6 rounded-xl border border-dashed border-line-strong bg-card text-sm text-ink-soft">
                  Nenhum módulo neste nível ainda. Use &quot;Novo módulo&quot; para criar o primeiro.
                </p>
              )}
              {nivel.modulos.map((m) => {
                const original = nivelOriginal.modulos.find((x) => x.id === m.id) ?? m;
                const contagem: Record<StatusConteudo, number> = { rascunho: 0, revisao: 0, publicado: 0 };
                original.licoes.forEach((l) => (contagem[l.status] += 1));
                const tudoPublicado = m.status === "publicado" && contagem.publicado === original.licoes.length;
                const aberto = estaAberto(m);
                const idLista = `modulo-${m.id}-licoes`;
                const idTitulo = `modulo-${m.id}-titulo`;
                const filtrado = m.licoes.length !== original.licoes.length;
                return (
                  <div key={m.id} className="card overflow-hidden">
                    <div
                      className={`flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 px-5 py-4 ${
                        aberto ? "border-b border-line" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-2">
                        <button
                          type="button"
                          onClick={() => alternar(m)}
                          aria-expanded={aberto}
                          aria-controls={idLista}
                          aria-label={`Lições de ${m.titulo}`}
                          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-soft hover:bg-gray-100 hover:text-ink"
                        >
                          <ChevronDown
                            aria-hidden
                            className={`h-5 w-5 transition-transform ${aberto ? "rotate-180" : ""}`}
                          />
                        </button>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-ink-soft">Módulo {m.ordem}</span>
                            <StatusBadge status={m.status} />
                          </div>
                          <h3 id={idTitulo} className="text-base font-semibold text-ink mt-1">
                            {m.titulo}
                          </h3>
                          <p className="text-sm text-ink-soft">{m.tema}</p>
                          <p className="text-xs text-ink-soft mt-2">
                            {original.licoes.length} {original.licoes.length === 1 ? "lição" : "lições"}
                            {original.licoes.length > 0 &&
                              `: ${STATUS.map((s) => `${contagem[s]} ${rotuloStatus[s].toLowerCase()}`).join(" · ")}`}
                          </p>
                          {m.totalItensTeste === 0 && (
                            <p className="text-xs text-sun-ink mt-1">Sem teste: não pode ser publicado.</p>
                          )}
                          {m.status !== "publicado" && contagem.publicado > 0 && (
                            <p className="text-xs text-sun-ink mt-1">
                              O módulo não está publicado: os alunos ainda não veem nenhuma lição dele.
                            </p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-x-5">
                            <button
                              type="button"
                              onClick={() => setDialogo({ tipo: "novaLicao", modulo: original })}
                              className={classeLinkAcao}
                            >
                              <Plus aria-hidden className="h-4 w-4" />
                              Nova lição
                            </button>
                            <button
                              type="button"
                              onClick={() => setDialogo({ tipo: "editarModulo", moduloId: m.id })}
                              className={classeLinkAcao}
                            >
                              <Pencil aria-hidden className="h-4 w-4" />
                              Editar dados
                            </button>
                            <button
                              type="button"
                              disabled={m.status === "publicado"}
                              onClick={() => {
                                setErroExclusao("");
                                setExcluindo({ tipo: "modulo", modulo: original });
                              }}
                              aria-describedby={m.status === "publicado" ? `modulo-${m.id}-excluir-dica` : undefined}
                              className={classeAcaoPerigo}
                            >
                              <Trash2 aria-hidden className="h-4 w-4" />
                              Excluir módulo
                            </button>
                            {m.status === "publicado" && (
                              <span id={`modulo-${m.id}-excluir-dica`} className="text-xs text-ink-soft">
                                Despublique para poder excluir.
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Link href={`/professor/conteudo/modulo/${m.id}/teste`} className={classeBotaoSec44}>
                          Ver teste ({m.totalItensTeste} itens)
                        </Link>
                        {!tudoPublicado && (
                          <button
                            type="button"
                            onClick={() => setConfirmando({ modulo: original, status: "publicado" })}
                            className={classeBotaoPri44}
                          >
                            Publicar módulo inteiro
                          </button>
                        )}
                        {m.status === "publicado" && (
                          <button
                            type="button"
                            onClick={() => setConfirmando({ modulo: original, status: "rascunho" })}
                            className={classeDespublicar}
                          >
                            Despublicar
                          </button>
                        )}
                      </div>
                    </div>
                    <div id={idLista} role="region" aria-labelledby={idTitulo} hidden={!aberto}>
                      {original.licoes.length === 0 ? (
                        <p className="px-5 py-4 text-sm text-ink-soft">
                          Nenhuma lição ainda. Use &quot;Nova lição&quot; para criar a primeira.
                        </p>
                      ) : (
                        <>
                          {filtrado && (
                            <p className="px-5 pt-3 text-xs text-ink-soft">
                              Mostrando {m.licoes.length} de {original.licoes.length} lições (filtro ativo).
                            </p>
                          )}
                          <ul className="divide-y divide-line">
                            {m.licoes.map((l) => (
                              <li
                                key={l.id}
                                className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-5 py-3 hover:bg-gray-50/80"
                              >
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium text-ink">
                                    {l.ordem}. {l.titulo}
                                  </p>
                                  <p className="text-xs text-ink-soft">
                                    {l.totalExercicios} exercícios · atualizada{" "}
                                    {tempoRelativoPt(l.atualizadoEm).toLowerCase()}
                                    {l.revisadoEm && ` · revisada em ${formatarData(l.revisadoEm)}`}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 shrink-0">
                                  <StatusBadge status={l.status} />
                                  <Link href={`/professor/conteudo/licao/${l.id}`} className={classeLinkAcao}>
                                    {l.status === "publicado" ? "Editar" : "Revisar e editar"}
                                  </Link>
                                  {l.status !== "publicado" && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={publicandoLicao === l.id}
                                        onClick={() => void publicarLicao(l.id)}
                                        className={classeLinkAcao}
                                      >
                                        {publicandoLicao === l.id ? "Publicando…" : "Publicar"}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setErroExclusao("");
                                          setExcluindo({ tipo: "licao", licao: l, modulo: original });
                                        }}
                                        aria-label={`Excluir a lição ${l.titulo}`}
                                        className={classeAcaoPerigo}
                                      >
                                        <Trash2 aria-hidden className="h-4 w-4" />
                                        Excluir
                                      </button>
                                    </>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          );
        })
      )}

      {confirmando && (
        <ConfirmDialog
          titulo={confirmando.status === "publicado" ? "Publicar módulo inteiro" : "Despublicar módulo"}
          rotuloConfirmar={confirmando.status === "publicado" ? "Publicar módulo e lições" : "Despublicar"}
          perigo={confirmando.status !== "publicado"}
          ocupado={ocupado}
          onConfirmar={() => void mudarStatusModulo()}
          onCancelar={() => setConfirmando(null)}
        >
          {confirmando.status === "publicado" ? (
            <>
              <p>
                O módulo <strong>{confirmando.modulo.titulo}</strong> e todas as suas{" "}
                {confirmando.modulo.licoes.length} lições ficarão visíveis para os alunos, e você ficará registrada
                como revisora.
              </p>
              {confirmando.modulo.licoes.some((l) => l.status !== "revisao" && l.status !== "publicado") && (
                <p className="text-sun-ink">
                  Atenção: há lições ainda em rascunho neste módulo. Confirme apenas se já revisou todas.
                </p>
              )}
            </>
          ) : (
            <p>
              O módulo <strong>{confirmando.modulo.titulo}</strong> deixará de aparecer para os alunos. O progresso
              deles é mantido e as lições continuam com o status atual.
            </p>
          )}
        </ConfirmDialog>
      )}

      {excluindo && (
        <ConfirmarDialogo
          titulo={excluindo.tipo === "nivel" ? "Excluir nível" : excluindo.tipo === "modulo" ? "Excluir módulo" : "Excluir lição"}
          rotuloConfirmar={
            excluindo.tipo === "nivel" ? "Excluir nível" : excluindo.tipo === "modulo" ? "Excluir módulo" : "Excluir lição"
          }
          ocupado={ocupado}
          erro={erroExclusao}
          onConfirmar={() => void excluir()}
          onFechar={() => setExcluindo(null)}
        >
          {excluindo.tipo === "nivel" ? (
            <p>
              O nível <strong>
                {excluindo.nivel.codigo} · {excluindo.nivel.nome}
              </strong>{" "}
              será apagado. Só é possível excluir um nível sem módulos.
            </p>
          ) : excluindo.tipo === "modulo" ? (
            <p>
              O módulo <strong>{excluindo.modulo.titulo}</strong>, suas {excluindo.modulo.licoes.length}{" "}
              {excluindo.modulo.licoes.length === 1 ? "lição" : "lições"} e o teste serão apagados de vez. Só é
              possível excluir o que nenhum aluno estudou ainda.
            </p>
          ) : (
            <p>
              A lição <strong>{excluindo.licao.titulo}</strong> do módulo {excluindo.modulo.titulo} será apagada de vez,
              com os exercícios. Só é possível excluir uma lição que nenhum aluno usou ainda.
            </p>
          )}
        </ConfirmarDialogo>
      )}

      {(dialogo?.tipo === "novoNivel" || dialogo?.tipo === "editarNivel") && (
        <DialogoNivel
          nivel={dialogo.tipo === "editarNivel" ? dialogo.nivel : undefined}
          onFechar={() => setDialogo(null)}
          onSalvo={() => {
            setDialogo(null);
            // Sem filtros, para o nível novo (ainda vazio) aparecer no fim da lista
            setBusca("");
            setStatusFiltro("todos");
            setNivelFiltro("todos");
            void carregar();
          }}
        />
      )}
      {dialogo?.tipo === "novoModulo" && (
        <DialogoModulo
          nivel={dialogo.nivel}
          onFechar={() => setDialogo(null)}
          onSalvo={(m) => {
            setDialogo(null);
            // Sem filtros, para o módulo novo (rascunho, no fim do nível) aparecer; já aberto
            setBusca("");
            setStatusFiltro("todos");
            if (nivelFiltro !== "todos" && nivelFiltro !== m.nivelId) setNivelFiltro("todos");
            mudarAbertos((s) => s.add(m.id));
            void carregar();
          }}
        />
      )}
      {dialogo?.tipo === "editarModulo" && (
        <DialogoModulo
          key={dialogo.moduloId}
          moduloId={dialogo.moduloId}
          onFechar={() => setDialogo(null)}
          onSalvo={() => {
            setDialogo(null);
            void carregar();
          }}
        />
      )}
      {dialogo?.tipo === "novaLicao" && (
        <DialogoNovaLicao
          modulo={dialogo.modulo}
          onFechar={() => setDialogo(null)}
          onCriada={(id) => {
            mudarAbertos((s) => s.add(dialogo.modulo.id));
            router.push(`/professor/conteudo/licao/${id}`);
          }}
        />
      )}
    </div>
  );
}
