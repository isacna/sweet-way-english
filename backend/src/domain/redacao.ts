// Redação corrigida pela professora (docs/plano-modalidades.md §3.4). Funções puras, sem banco.

/** Nota de 0 a REDACAO_NOTA_MAXIMA em cada critério da rubrica. */
export const REDACAO_NOTA_MAXIMA = 5;
export const CRITERIOS_REDACAO = ['notaConteudo', 'notaOrganizacao', 'notaLinguagem'] as const;
/** Teto de caracteres do texto (o maior limite de palavras das propostas A1/A2 cabe com folga). */
export const REDACAO_MAX_CARACTERES = 5000;
/** Passar do máximo de palavras é aceito até esta proporção (o aluno é avisado na tela antes). */
export const REDACAO_FOLGA_MAXIMO = 1.5;

/** Palavras do texto: sequências de letras/dígitos, com apóstrofo e hífen internos (don't, well-known). */
export function contarPalavras(texto: string): number {
  return texto.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

export type ProblemaTamanho = 'curto' | 'longo' | null;

/** null = pode enviar. Abaixo do mínimo não envia; acima do máximo envia até a folga. */
export function problemaTamanho(palavras: number, minPalavras: number, maxPalavras: number): ProblemaTamanho {
  if (palavras < minPalavras) return 'curto';
  if (palavras > Math.ceil(maxPalavras * REDACAO_FOLGA_MAXIMO)) return 'longo';
  return null;
}

/** Percentual da nota (soma dos critérios sobre o máximo possível). */
export function percentualRedacao(notas: { notaConteudo: number; notaOrganizacao: number; notaLinguagem: number }): number {
  const soma = notas.notaConteudo + notas.notaOrganizacao + notas.notaLinguagem;
  return Math.round((soma / (CRITERIOS_REDACAO.length * REDACAO_NOTA_MAXIMA)) * 100);
}
