// Modalidades fora da trilha: prática livre, simulados e redação. Contrato em docs/api-curso.md.
import type { ItemRenderizavel, Resposta, Resultado } from "@/lib/curso";
import { respostaParaEnvio, respostaPreenchida } from "@/lib/curso";

export type Nivel = "A1" | "A2";
export type HabilidadePratica = "gramatica" | "vocabulario" | "leitura" | "escrita" | "escuta";

/** Item de um conjunto (prática ou simulado), sem gabarito. */
export type ItemConjunto = ItemRenderizavel & { ordem: number; secao: string };
export type ResultadoItem = { itemId: number; secao: string } & Resultado;
export type Secao = { chave: string; titulo: string };

// ─── Prática livre ───────────────────────────────────────────────────────────

export type PraticaResumo = {
  id: number;
  slug: string;
  titulo: string;
  descricao: string;
  nivel: Nivel;
  habilidade: HabilidadePratica;
  minutos: number;
  totalItens: number;
  melhorPercentual: number | null;
  concluida: boolean;
};

export type PraticaDetalhe = {
  id: number;
  titulo: string;
  descricao: string;
  nivel: Nivel;
  habilidade: HabilidadePratica;
  minutos: number;
  itens: ItemConjunto[];
};

export type ResultadoPratica = {
  percentual: number;
  concluida: boolean;
  xpGanho: number;
  resultados: ResultadoItem[];
};

export const rotuloHabilidadePratica: Record<HabilidadePratica, string> = {
  gramatica: "Gramática",
  vocabulario: "Vocabulário",
  leitura: "Leitura",
  escrita: "Escrita",
  escuta: "Escuta",
};

export const ordemHabilidadesPratica: HabilidadePratica[] = ["gramatica", "vocabulario", "leitura", "escrita", "escuta"];

export function rotuloHabilidadeDe(h: string): string {
  return rotuloHabilidadePratica[h as HabilidadePratica] ?? h;
}

/** Faixas de tempo do filtro da biblioteca. */
export type FaixaTempo = "ate5" | "5a10" | "mais10";
export const rotuloFaixaTempo: Record<FaixaTempo, string> = {
  ate5: "Até 5 min",
  "5a10": "5–10 min",
  mais10: "10+ min",
};

export function naFaixa(minutos: number, faixa: FaixaTempo): boolean {
  if (faixa === "ate5") return minutos <= 5;
  if (faixa === "5a10") return minutos > 5 && minutos <= 10;
  return minutos > 10;
}

// ─── Simulados ───────────────────────────────────────────────────────────────

export type TentativaSimuladoResumo = {
  id: number;
  /** null = tentativa abandonada (encerrada sem nota quando o prazo venceu). */
  percentual: number | null;
  noTempo: boolean | null;
  finalizadaEm: string;
};

export type SimuladoResumo = {
  id: number;
  slug: string;
  titulo: string;
  descricao: string;
  nivel: Nivel;
  tempoLimiteMin: number | null;
  totalItens: number;
  secoes: Secao[];
  melhorPercentual: number | null;
  tentativas: TentativaSimuladoResumo[];
  emAndamento: { tentativaId: number; prazoEm: string } | null;
};

export type ProvaSimulado = {
  tentativaId: number;
  titulo: string;
  tempoLimiteMin: number | null;
  prazoEm: string | null;
  secoes: Secao[];
  itens: ItemConjunto[];
};

export type RevisaoSimulado = {
  tentativaId: number;
  titulo: string;
  noTempo: boolean | null;
  /** Só na entrega (a revisão do histórico não repete o XP). */
  xpGanho?: number;
  respostas: Record<string, Resposta>;
  percentual: number;
  porSecao: Record<string, number>;
  secoes: (Secao & { percentual: number })[];
  itens: ItemConjunto[];
  resultados: ResultadoItem[];
};

/** Rascunho das respostas de um simulado em andamento (sobrevive a um recarregamento). */
export function chaveRascunhoSimulado(tentativaId: number) {
  return `sw-simulado:${tentativaId}`;
}

export function lerRascunhoSimulado(tentativaId: number): Record<number, Resposta> {
  try {
    const bruto = localStorage.getItem(chaveRascunhoSimulado(tentativaId));
    if (!bruto) return {};
    const dados = JSON.parse(bruto);
    return dados && typeof dados === "object" && !Array.isArray(dados) ? (dados as Record<number, Resposta>) : {};
  } catch {
    return {};
  }
}

export function salvarRascunhoSimulado(tentativaId: number, respostas: Record<number, Resposta>) {
  try {
    localStorage.setItem(chaveRascunhoSimulado(tentativaId), JSON.stringify(respostas));
  } catch {
    // localStorage indisponível: a prova segue, só não retoma depois de recarregar
  }
}

export function limparRascunhoSimulado(tentativaId: number) {
  try {
    localStorage.removeItem(chaveRascunhoSimulado(tentativaId));
  } catch {
    // nada a limpar
  }
}

// ─── Redação ─────────────────────────────────────────────────────────────────

export type SituacaoRedacao = "rascunho" | "enviada" | "corrigida";

export type Proposta = {
  id: number;
  slug: string;
  nivel: Nivel;
  titulo: string;
  enunciado: string;
  instrucoes: string[];
  minPalavras: number;
  maxPalavras: number;
};

export type PropostaResumo = Proposta & { situacao: SituacaoRedacao | null; ultimaNota: number | null };

export type CorrecaoRedacao = {
  notaConteudo: number;
  notaOrganizacao: number;
  notaLinguagem: number;
  percentual: number;
  comentario: string;
  corrigidaEm: string | null;
  corretora: string | null;
};

export type Redacao = {
  id: number;
  texto: string;
  palavras: number;
  status: SituacaoRedacao;
  enviadaEm: string | null;
  atualizadoEm: string;
  correcao: CorrecaoRedacao | null;
};

export type PropostaDetalhe = { proposta: Proposta; redacoes: Redacao[] };

export const REDACAO_NOTA_MAXIMA = 5;
export const REDACAO_MAX_CARACTERES = 5000;
/** Acima do máximo, o servidor aceita até esta proporção (o aluno é avisado). */
export const REDACAO_FOLGA_MAXIMO = 1.5;

/** Mesma regra do backend (`domain/redacao.ts`). */
export function contarPalavras(texto: string): number {
  return texto.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

export function limiteDuro(maxPalavras: number) {
  return Math.ceil(maxPalavras * REDACAO_FOLGA_MAXIMO);
}

// ─── Comum ───────────────────────────────────────────────────────────────────

/** Só as respostas preenchidas (as que faltam são corrigidas como erradas no servidor). */
export function respostasParaEnvio(itens: ItemConjunto[], respostas: Record<number, Resposta>): Record<string, Resposta> {
  const corpo: Record<string, Resposta> = {};
  for (const it of itens)
    if (respostaPreenchida(it, respostas[it.id])) corpo[String(it.id)] = respostaParaEnvio(it, respostas[it.id]);
  return corpo;
}

export function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}
