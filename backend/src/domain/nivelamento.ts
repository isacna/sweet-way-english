// Teste de nível (docs/plano-modalidades.md §3.1). Funções puras, sem banco.
// O teste tem blocos em ordem crescente de dificuldade; cada bloco cobre um par de módulos da trilha e tem a
// chave do primeiro deles (ex.: "a1-m03"). O ponto de partida é o primeiro bloco que o aluno não dominou.

/** Acertos (somando crédito parcial) para dominar um bloco de 3 itens. */
export const ACERTOS_MINIMOS_BLOCO = 2;

export interface ResultadoBloco {
  chave: string;
  /** Soma das pontuações (0..1 cada) dos itens do bloco */
  pontuacao: number;
  total: number;
}

export interface Nivelamento {
  /** Slug do módulo onde começar */
  pontoPartida: string;
  /** Código do nível do ponto de partida (A1, A2…) */
  nivel: string;
  blocosDominados: number;
  totalBlocos: number;
  /** Dominou todos os blocos: começa pelo último, que fecha o nível mais alto */
  todosDominados: boolean;
}

export function blocoDominado(b: ResultadoBloco): boolean {
  return b.pontuacao + 1e-9 >= Math.min(ACERTOS_MINIMOS_BLOCO, b.total);
}

export function nivelDoModulo(slug: string): string {
  return slug.split('-')[0].toUpperCase();
}

/** Blocos na ordem do teste (não vazio). */
export function calcularNivelamento(blocos: ResultadoBloco[]): Nivelamento {
  if (!blocos.length) throw new Error('teste de nível sem blocos');
  const primeiroFraco = blocos.findIndex((b) => !blocoDominado(b));
  const todosDominados = primeiroFraco === -1;
  const partida = blocos[todosDominados ? blocos.length - 1 : primeiroFraco];
  return {
    pontoPartida: partida.chave,
    nivel: nivelDoModulo(partida.chave),
    blocosDominados: todosDominados ? blocos.length : primeiroFraco,
    totalBlocos: blocos.length,
    todosDominados,
  };
}
