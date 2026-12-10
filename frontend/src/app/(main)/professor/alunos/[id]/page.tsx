"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { DialogoEditarAluno } from "@/components/alunos/DialogosAluno";
import { DialogoPontoPartida, rotuloModulo } from "@/components/conteudo/DialogoPontoPartida";
import type { ProgressoTurma } from "@/components/conteudo/tipos";
import { Avatar, Cabecalho, Carregando, classeBotao, Mensagem, Selo, type TomSelo } from "@/components/painel/ui";
import { apiFetch } from "@/lib/api";
import { tempoRelativoPt } from "@/lib/timePt";

// Ficha do aluno (GET /professor/progresso/alunos/:id/ficha): tudo o que o sistema sabe sobre ele, em abas.

type Modulo = {
  id: number;
  slug: string;
  ordem: number;
  titulo: string;
  totalLicoes: number;
  licoesConcluidas: number;
  teste: { aprovado: boolean; melhor: number | null; tentativas: number };
  liberadoPeloPontoDePartida: boolean;
};
type Ficha = {
  aluno: {
    id: number;
    nome: string;
    email: string;
    criadoEm: string;
    dataNascimento: string | null;
    responsavelNome: string | null;
    responsavelEmail: string | null;
    consentimentoResponsavelEm: string | null;
  };
  resumo: {
    xp: number;
    ofensivaAtual: number;
    ofensivaMaxima: number;
    metaDiariaXp: number;
    xpHoje: number;
    estudouHoje: boolean;
    revisoesPendentes: number;
    ultimoEstudoEm: string | null;
    licoesConcluidas: number;
    licoesTotal: number;
    lembretePushHora: number | null;
    aparelhosPush: number;
  };
  trilha: {
    niveisLiberados: string[] | null;
    niveisVisiveis: string[] | null;
    origemNiveis: "aluno" | "turma" | "todos";
    pontoPartidaModuloId: number | null;
    testeDeNivel: { feitoEm: string; nivel: string | null; pontoPartida: string | null } | null;
    niveis: {
      codigo: string;
      nome: string;
      visivel: boolean;
      totalModulos: number;
      modulosAprovados: number;
      certificado: { codigo: string; emitidoEm: string } | null;
      modulos: Modulo[];
    }[];
  };
  turmas: {
    id: number;
    nome: string;
    professor: string;
    atividades: {
      id: number;
      titulo: string;
      prazo: string;
      situacao: string;
      enviadaEm: string | null;
      nota: number | null;
      comentario: string | null;
    }[];
  }[];
  praticas: { titulo: string; nivel: string | null; melhor: number; vezes: number }[];
  simulados: { titulo: string; data: string; percentual: number | null; noTempo: boolean | null }[];
  redacoes: {
    proposta: string;
    nivel: string;
    status: string;
    enviadaEm: string | null;
    notas: { conteudo: number | null; organizacao: number | null; linguagem: number | null } | null;
    comentario: string | null;
  }[];
  recentes: { quando: string; oQue: string; resultado: string; tom: "ok" | "alerta" | "erro" | "neutro" }[];
};

type Aba = "geral" | "curso" | "turmas" | "pratica";
const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "geral", rotulo: "Visão geral" },
  { id: "curso", rotulo: "Curso" },
  { id: "turmas", rotulo: "Turmas e entregas" },
  { id: "pratica", rotulo: "Prática, simulados e redações" },
];

const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");
const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
function idade(iso: string | null) {
  if (!iso) return null;
  const n = new Date(iso);
  const h = new Date();
  let a = h.getFullYear() - n.getUTCFullYear();
  if (h.getMonth() < n.getUTCMonth() || (h.getMonth() === n.getUTCMonth() && h.getDate() < n.getUTCDate())) a--;
  return a;
}
const tomPara = (t: Ficha["recentes"][number]["tom"]): TomSelo =>
  t === "ok" ? "sucesso" : t === "erro" ? "perigo" : t === "alerta" ? "sol" : "neutro";
const SITUACAO: Record<string, { texto: string; tom: TomSelo }> = {
  pendente: { texto: "entregue · aguardando correção", tom: "sol" },
  corrigido: { texto: "corrigida", tom: "sucesso" },
  aprovado: { texto: "aprovada", tom: "sucesso" },
  reprovado: { texto: "reprovada · reenviar", tom: "perigo" },
  atrasada: { texto: "não entregue · atrasada", tom: "perigo" },
  a_fazer: { texto: "a fazer", tom: "neutro" },
};

function Cartao({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="card min-w-0 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}

function Lista({ itens }: { itens: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {itens.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-soft">{k}</dt>
          <dd className="break-words font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Tabela({ cabecalho, linhas, vazio }: { cabecalho: string[]; linhas: ReactNode[][]; vazio: string }) {
  if (linhas.length === 0) return <p className="text-sm text-ink-faint">{vazio}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line">
            {cabecalho.map((c) => (
              <th key={c} className="whitespace-nowrap px-2.5 py-2 text-xs font-semibold text-ink-soft">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {linhas.map((l, i) => (
            <tr key={i}>
              {l.map((c, j) => (
                <td key={j} className="px-2.5 py-2.5 align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function FichaAlunoPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState<Aba>("geral");
  const [editando, setEditando] = useState(false);
  const [trilhaAberta, setTrilhaAberta] = useState(false);

  const carregar = useCallback(async () => {
    const res = await apiFetch(`/professor/progresso/alunos/${id}/ficha`).catch(() => null);
    if (res?.status === 401) return router.replace("/login");
    if (!res?.ok) {
      setErro(
        res?.status === 404 ? "Aluno não encontrado (ou não está nas suas turmas)." : "Não foi possível carregar a ficha.",
      );
      return;
    }
    setFicha((await res.json()) as Ficha);
  }, [id, router]);

  useEffect(() => {
    queueMicrotask(() => void carregar());
  }, [carregar]);

  if (erro) return <Mensagem tom="erro">{erro}</Mensagem>;
  if (!ficha) return <Carregando texto="Carregando a ficha do aluno…" />;

  const { aluno, resumo, trilha } = ficha;
  const anos = idade(aluno.dataNascimento);
  const menor = anos !== null && anos < 18;
  const modulos = trilha.niveis.flatMap((n) => n.modulos);
  const inicio = modulos.find((m) => m.id === trilha.pontoPartidaModuloId);
  const pct = resumo.licoesTotal ? Math.round((resumo.licoesConcluidas / resumo.licoesTotal) * 100) : 0;
  const origem =
    trilha.origemNiveis === "aluno" ? " (só dele)" : trilha.origemNiveis === "turma" ? " (da turma)" : " (sem restrição)";

  // O diálogo "Trilha de …" usa o formato da tela de Progresso
  const alunoProgresso = {
    id: aluno.id,
    nome: aluno.nome,
    turmas: ficha.turmas.map((t) => ({ id: t.id, nome: t.nome })),
    pontoPartidaModuloId: trilha.pontoPartidaModuloId,
    niveisLiberados: trilha.niveisLiberados,
    niveisVisiveis: trilha.niveisVisiveis,
    origemNiveis: trilha.origemNiveis,
  } as ProgressoTurma["alunos"][number];

  const numeros: [string, string][] = [
    [`${resumo.xp.toLocaleString("pt-BR")} XP`, `Meta diária ${resumo.metaDiariaXp} XP · hoje ${resumo.xpHoje}`],
    [
      `${resumo.ofensivaAtual} ${resumo.ofensivaAtual === 1 ? "dia" : "dias"}`,
      `Ofensiva · recorde ${resumo.ofensivaMaxima}`,
    ],
    [`${pct}%`, `do curso · ${resumo.licoesConcluidas} de ${resumo.licoesTotal} lições`],
    [String(resumo.revisoesPendentes), "revisões pendentes"],
    [resumo.ultimoEstudoEm ? tempoRelativoPt(resumo.ultimoEstudoEm) : "nunca", "último estudo"],
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Cabecalho
        voltar={{ href: "/professor/alunos", rotulo: "Alunos" }}
        titulo={
          <span className="flex items-center gap-3">
            <Avatar nome={aluno.nome} />
            {aluno.nome}
          </span>
        }
        descricao={
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1">{aluno.email}</span>
            {ficha.turmas.length ? (
              ficha.turmas.map((t) => (
                <Selo key={t.id} tom="accent">
                  {t.nome}
                </Selo>
              ))
            ) : (
              <Selo>Sem turma</Selo>
            )}
            {menor && <Selo tom="sol">Menor de idade · {anos} anos</Selo>}
            {resumo.estudouHoje && <Selo tom="sucesso">Estudou hoje</Selo>}
          </span>
        }
        acoes={
          <>
            <button type="button" onClick={() => setEditando(true)} className={classeBotao("secundario")}>
              Editar dados
            </button>
            <button type="button" onClick={() => setTrilhaAberta(true)} className={classeBotao("secundario")}>
              Trilha e níveis
            </button>
          </>
        }
      />

      <div role="tablist" aria-label="Seções da ficha" className="flex gap-1 overflow-x-auto border-b border-line">
        {ABAS.map((a) => (
          <button
            key={a.id}
            role="tab"
            type="button"
            aria-selected={aba === a.id}
            onClick={() => setAba(a.id)}
            className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold ${
              aba === a.id ? "border-accent text-accent" : "border-transparent text-ink-soft hover:text-ink"
            }`}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      {aba === "geral" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {numeros.map(([v, r]) => (
              <div key={r} className="card p-3.5">
                <p className="text-xl font-semibold tabular-nums tracking-tight text-ink">{v}</p>
                <p className="mt-0.5 text-xs text-ink-soft">{r}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Cartao
              titulo="Dados do aluno"
              acao={
                <button type="button" onClick={() => setEditando(true)} className="text-sm font-semibold text-accent">
                  Editar
                </button>
              }
            >
              <Lista
                itens={[
                  ["Nome", aluno.nome],
                  ["E-mail", aluno.email],
                  [
                    "Nascimento",
                    // Data de nascimento é só a data (gravada à meia-noite UTC): sem fuso, para não voltar um dia
                    aluno.dataNascimento
                      ? `${new Date(aluno.dataNascimento).toLocaleDateString("pt-BR", { timeZone: "UTC" })}${
                          anos !== null ? ` (${anos} anos)` : ""
                        }`
                      : "—",
                  ],
                  ["Conta criada", data(aluno.criadoEm)],
                  [
                    "Turmas",
                    ficha.turmas.length ? ficha.turmas.map((t) => `${t.nome} (${t.professor})`).join(", ") : "Sem turma",
                  ],
                  [
                    "Lembrete diário",
                    resumo.lembretePushHora !== null
                      ? `Ligado, às ${resumo.lembretePushHora}h (${resumo.aparelhosPush} ${resumo.aparelhosPush === 1 ? "aparelho" : "aparelhos"})`
                      : "Desligado",
                  ],
                ]}
              />
            </Cartao>
            <Cartao titulo="Responsável (LGPD)">
              {aluno.responsavelNome || aluno.responsavelEmail ? (
                <Lista
                  itens={[
                    ["Nome", aluno.responsavelNome ?? "—"],
                    ["E-mail", aluno.responsavelEmail ?? "—"],
                    [
                      "Consentimento",
                      aluno.consentimentoResponsavelEm ? `dado em ${dataHora(aluno.consentimentoResponsavelEm)}` : "—",
                    ],
                  ]}
                />
              ) : (
                <p className="text-sm text-ink-faint">
                  {menor ? "Nenhum responsável registrado." : "Não se aplica (maior de idade ou sem data de nascimento)."}
                </p>
              )}
            </Cartao>
          </div>
          <Cartao titulo="Últimas atividades">
            <Tabela
              cabecalho={["Quando", "O quê", "Resultado"]}
              vazio="Ainda sem atividade."
              linhas={ficha.recentes.map((r) => [
                <span key="q" className="whitespace-nowrap text-ink-soft">
                  {tempoRelativoPt(r.quando)}
                </span>,
                r.oQue,
                <Selo key="s" tom={tomPara(r.tom)}>
                  {r.resultado}
                </Selo>,
              ])}
            />
          </Cartao>
        </div>
      )}

      {aba === "curso" && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Cartao
              titulo="Trilha"
              acao={
                <button type="button" onClick={() => setTrilhaAberta(true)} className="text-sm font-semibold text-accent">
                  Mudar níveis e ponto de partida
                </button>
              }
            >
              <Lista
                itens={[
                  [
                    "Níveis que vê",
                    `${trilha.niveisVisiveis ? trilha.niveisVisiveis.join(", ") : "todos os publicados"}${origem}`,
                  ],
                  ["Começa em", inicio ? `${rotuloModulo(inicio)}: ${inicio.titulo}` : "do início"],
                  [
                    "Teste de nível",
                    trilha.testeDeNivel
                      ? `feito em ${data(trilha.testeDeNivel.feitoEm)}${
                          trilha.testeDeNivel.pontoPartida
                            ? ` · indicou ${trilha.testeDeNivel.pontoPartida.toUpperCase()}`
                            : ""
                        }`
                      : "não fez",
                  ],
                ]}
              />
            </Cartao>
            <Cartao titulo="Certificados">
              <Lista
                itens={trilha.niveis.map((n) => [
                  n.codigo,
                  n.certificado
                    ? `Certificado emitido em ${data(n.certificado.emitidoEm)} (código ${n.certificado.codigo})`
                    : `${n.modulosAprovados} de ${n.totalModulos} testes aprovados`,
                ])}
              />
            </Cartao>
          </div>
          <Cartao titulo="Progresso por módulo">
            <p className="mb-3 flex flex-wrap gap-3 text-xs text-ink-soft">
              <span>Verde: teste aprovado</span>
              <span>Tracejado: liberado pelo ponto de partida</span>
              <span>Contorno amarelo: ponto de partida</span>
            </p>
            <div className="space-y-4">
              {trilha.niveis.map((n) => (
                <div key={n.codigo}>
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-soft">
                    {n.codigo} · {n.nome}
                    {!n.visivel && <Selo tom="perigo">escondido para o aluno</Selo>}
                  </h3>
                  <div className={`grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 ${n.visivel ? "" : "opacity-60"}`}>
                    {n.modulos.map((m) => {
                      const p = m.totalLicoes ? Math.round((m.licoesConcluidas / m.totalLicoes) * 100) : 0;
                      const classeTeste = m.teste.aprovado
                        ? "font-semibold text-success-ink"
                        : m.teste.tentativas
                          ? "font-semibold text-danger-ink"
                          : "text-ink-soft";
                      return (
                        <div
                          key={m.id}
                          title={m.titulo}
                          className={`rounded-xl border p-2.5 text-xs ${m.liberadoPeloPontoDePartida ? "border-dashed" : ""} ${
                            m.id === trilha.pontoPartidaModuloId ? "border-sun ring-2 ring-sun" : "border-line"
                          }`}
                        >
                          <p className="font-semibold text-ink">{rotuloModulo(m)}</p>
                          <div className="my-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
                            <div
                              className={`h-full ${m.teste.aprovado ? "bg-success-bright" : "bg-accent"}`}
                              style={{ width: `${p}%` }}
                            />
                          </div>
                          <p className="text-ink-soft">
                            {m.licoesConcluidas}/{m.totalLicoes} lições
                          </p>
                          <p className={classeTeste}>
                            {m.teste.aprovado
                              ? `Teste ✓ ${m.teste.melhor ?? 0}%`
                              : m.teste.tentativas
                                ? `Teste ✗ ${m.teste.melhor ?? 0}% (${m.teste.tentativas}x)`
                                : "Teste —"}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Cartao>
        </div>
      )}

      {aba === "turmas" && (
        <div className="space-y-4">
          {ficha.turmas.length === 0 && (
            <p className="text-sm text-ink-faint">Este aluno não está em nenhuma das suas turmas.</p>
          )}
          {ficha.turmas.map((t) => (
            <Cartao
              key={t.id}
              titulo={`${t.nome} · Prof. ${t.professor}`}
              acao={
                <Link href={`/professor/turmas/${t.id}`} className="text-sm font-semibold text-accent">
                  Abrir turma →
                </Link>
              }
            >
              <Tabela
                cabecalho={["Atividade", "Prazo", "Situação", "Nota"]}
                vazio="Nenhuma atividade nesta turma."
                linhas={t.atividades.map((a) => {
                  const s = SITUACAO[a.situacao] ?? { texto: a.situacao, tom: "neutro" as TomSelo };
                  return [
                    <div key="t">
                      {a.titulo}
                      {a.comentario && <p className="mt-0.5 text-xs text-ink-soft">“{a.comentario}”</p>}
                    </div>,
                    <span key="p" className="whitespace-nowrap">
                      {data(a.prazo)}
                    </span>,
                    <Selo key="s" tom={s.tom}>
                      {s.texto}
                    </Selo>,
                    a.nota !== null ? a.nota.toLocaleString("pt-BR") : "—",
                  ];
                })}
              />
            </Cartao>
          ))}
        </div>
      )}

      {aba === "pratica" && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Cartao titulo="Prática livre">
              <Tabela
                cabecalho={["Atividade", "Melhor", "Vezes"]}
                vazio="Ainda não fez atividades de prática."
                linhas={ficha.praticas.map((p) => [
                  `${p.nivel ? `${p.nivel} · ` : ""}${p.titulo}`,
                  <Selo key="m" tom={p.melhor >= 80 ? "sucesso" : "sol"}>
                    {p.melhor}%
                  </Selo>,
                  p.vezes,
                ])}
              />
            </Cartao>
            <Cartao titulo="Simulados">
              <Tabela
                cabecalho={["Simulado", "Data", "Nota"]}
                vazio="Ainda não fez simulados."
                linhas={ficha.simulados.map((s) => [
                  s.titulo,
                  data(s.data),
                  <Selo key="n" tom={(s.percentual ?? 0) >= 70 ? "sucesso" : "sol"}>
                    {s.percentual ?? 0}%{s.noTempo === false ? " · fora do tempo" : s.noTempo ? " · no tempo" : ""}
                  </Selo>,
                ])}
              />
            </Cartao>
          </div>
          <Cartao titulo="Redações">
            <Tabela
              cabecalho={["Proposta", "Enviada", "Situação", "Rubrica (0 a 5)"]}
              vazio="Nenhuma redação enviada."
              linhas={ficha.redacoes.map((r) => [
                <div key="p">
                  {r.nivel} · {r.proposta}
                  {r.comentario && <p className="mt-0.5 text-xs text-ink-soft">“{r.comentario}”</p>}
                </div>,
                data(r.enviadaEm),
                <Selo key="s" tom={r.status === "corrigida" ? "sucesso" : "sol"}>
                  {r.status === "corrigida" ? "corrigida" : "aguardando correção"}
                </Selo>,
                r.notas
                  ? `Conteúdo ${r.notas.conteudo} · Organização ${r.notas.organizacao} · Linguagem ${r.notas.linguagem}`
                  : "—",
              ])}
            />
          </Cartao>
        </div>
      )}

      {editando && (
        <DialogoEditarAluno
          aluno={{
            id: aluno.id,
            nome: aluno.nome,
            email: aluno.email,
            criadoEm: aluno.criadoEm,
            turmas: ficha.turmas.map((t) => ({ id: t.id, nome: t.nome })),
          }}
          onFechar={() => setEditando(false)}
          onSalvo={() => {
            setEditando(false);
            void carregar();
          }}
        />
      )}
      {trilhaAberta && (
        <DialogoPontoPartida
          aluno={alunoProgresso}
          modulos={modulos.map((m) => ({ id: m.id, slug: m.slug, ordem: m.ordem, titulo: m.titulo, totalLicoes: m.totalLicoes }))}
          onFechar={() => setTrilhaAberta(false)}
          onSalvo={() => {
            setTrilhaAberta(false);
            void carregar();
          }}
        />
      )}
    </div>
  );
}
