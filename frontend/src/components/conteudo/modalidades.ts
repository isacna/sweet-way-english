// Tipos e rótulos das modalidades além da trilha, lado da professora (docs/plano-modalidades.md).
import type { StatusConteudo } from "@/lib/curso";

export type TipoConjunto = "nivelamento" | "pratica" | "simulado";

export type ConjuntoResumo = {
  id: number;
  tipo: TipoConjunto;
  slug: string;
  titulo: string;
  descricao: string;
  nivel: string | null;
  habilidade: string | null;
  minutos: number;
  tempoLimiteMin: number | null;
  status: StatusConteudo;
  totalItens: number;
  totalTentativas: number;
};

export type ConjuntoCompleto = Omit<ConjuntoResumo, "totalItens" | "totalTentativas"> & {
  secoes: {
    chave: string;
    titulo: string;
    itens: { id: number; ordem: number; tipo: string; enunciado: string; conteudo: unknown; gabarito: unknown; explicacao: string }[];
  }[];
};

export const rotuloTipoConjunto: Record<TipoConjunto, string> = {
  nivelamento: "Teste de nível",
  pratica: "Prática livre",
  simulado: "Simulado",
};

export const ordemTiposConjunto: TipoConjunto[] = ["nivelamento", "pratica", "simulado"];

export const rotuloHabilidadePratica: Record<string, string> = {
  gramatica: "Gramática",
  vocabulario: "Vocabulário",
  leitura: "Leitura",
  escrita: "Escrita",
  escuta: "Escuta",
};

// ─── Redação (corrigida pela professora) ─────────────────────────────────────

/** Proposta de redação na lista de conteúdo (`GET /conteudo/redacoes`). */
export type PropostaRedacaoResumo = {
  id: number;
  slug: string;
  nivel: string;
  titulo: string;
  enunciado: string;
  instrucoes: string[];
  minPalavras: number;
  maxPalavras: number;
  status: StatusConteudo;
  totalRedacoes: number;
};

export type StatusRedacao = "enviada" | "corrigida";

/** Linha da fila de correção (`GET /professor/redacoes?status=`). */
export type RedacaoFila = {
  id: number;
  status: StatusRedacao;
  palavras: number;
  enviadaEm: string;
  corrigidaEm: string | null;
  aluno: { id: number; nome: string };
  proposta: { id: number; titulo: string; nivel: string };
  corretora: string | null;
};

export type NotasRedacao = { notaConteudo: number; notaOrganizacao: number; notaLinguagem: number };

/** Redação completa para corrigir (`GET /professor/redacoes/:id`, também a resposta do POST da correção). */
export type RedacaoDetalhe = {
  id: number;
  texto: string;
  palavras: number;
  status: StatusRedacao;
  enviadaEm: string;
  atualizadoEm: string;
  correcao:
    | (NotasRedacao & { percentual: number; comentario: string; corrigidaEm: string; corretora: string | null })
    | null;
  aluno: { id: number; nome: string };
  proposta: {
    id: number;
    slug: string;
    nivel: string;
    titulo: string;
    enunciado: string;
    instrucoes: string[];
    minPalavras: number;
    maxPalavras: number;
  };
};

/** Nota de 0 a 5 em cada critério (o mesmo teto do backend, `REDACAO_NOTA_MAXIMA`). */
export const REDACAO_NOTA_MAXIMA = 5;
/** Tamanho máximo do comentário da correção. */
export const REDACAO_MAX_COMENTARIO = 5000;

export const CRITERIOS_REDACAO: { chave: keyof NotasRedacao; rotulo: string; descricao: string }[] = [
  { chave: "notaConteudo", rotulo: "Conteúdo", descricao: "Cumpre a tarefa e as instruções." },
  { chave: "notaOrganizacao", rotulo: "Organização", descricao: "Texto claro, ligado, com começo e fim." },
  { chave: "notaLinguagem", rotulo: "Linguagem", descricao: "Gramática e vocabulário do nível." },
];

/** Percentual da nota: soma dos critérios sobre o máximo (igual a `percentualRedacao` do backend). */
export function percentualRedacao(n: NotasRedacao): number {
  const soma = n.notaConteudo + n.notaOrganizacao + n.notaLinguagem;
  return Math.round((soma / (CRITERIOS_REDACAO.length * REDACAO_NOTA_MAXIMA)) * 100);
}
