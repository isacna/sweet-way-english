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
