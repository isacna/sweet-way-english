// Teste de nível (docs/plano-modalidades.md §3.1). Contrato em docs/api-curso.md ("Teste de nível").
import type { ItemRenderizavel, Resposta } from "@/lib/curso";

export type ItemNivel = ItemRenderizavel & { ordem: number; secao: string };

export type TesteNivel = {
  titulo: string;
  descricao: string;
  minutos: number;
  secoes: { chave: string; titulo: string }[];
  itens: ItemNivel[];
};

export type ModuloIndicado = { id: number; slug: string; titulo: string; nivel: string; nomeNivel: string };

export type ResultadoNivel = {
  /** Só quando o aluno logado enviou o teste (a tentativa fica gravada) */
  tentativaId?: number;
  percentual: number;
  pontoPartida: string;
  nivel: string;
  blocosDominados: number;
  totalBlocos: number;
  todosDominados: boolean;
  blocos: { chave: string; titulo: string; dominado: boolean }[];
  modulo: ModuloIndicado | null;
};

export type MeuTesteNivel = {
  ultima: {
    tentativaId: number;
    percentual: number | null;
    finalizadaEm: string;
    modulo: { id: number; slug: string; titulo: string } | null;
  } | null;
  pontoPartida: { id: number; slug: string; titulo: string } | null;
};

// ─── Respostas do visitante ──────────────────────────────────────────────────
// Quem faz o teste sem conta guarda as respostas neste navegador. Depois do cadastro/login, o painel do aluno
// as reenvia para POST /curso/nivelamento, que corrige de novo no servidor (o resultado nunca vem do navegador).

const CHAVE = "sw-teste-nivel";
const VALIDADE_MS = 14 * 24 * 60 * 60 * 1000;

type Guardado = { respostas: Record<string, Resposta>; salvoEm: string };

export function guardarRespostasNivel(respostas: Record<string, Resposta>) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ respostas, salvoEm: new Date().toISOString() } satisfies Guardado));
  } catch {
    // modo privado ou armazenamento cheio: o aluno pode refazer o teste depois de entrar
  }
}

export function lerRespostasNivel(): Record<string, Resposta> | null {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return null;
    const g = JSON.parse(bruto) as Partial<Guardado>;
    if (!g.respostas || typeof g.respostas !== "object" || !g.salvoEm) return null;
    if (Date.now() - Date.parse(g.salvoEm) > VALIDADE_MS) {
      localStorage.removeItem(CHAVE);
      return null;
    }
    return g.respostas;
  } catch {
    return null;
  }
}

export function limparRespostasNivel() {
  try {
    localStorage.removeItem(CHAVE);
  } catch {
    // nada a fazer
  }
}
