// Regras do teste de módulo editado pela professora (funções puras). São as mesmas dos arquivos de conteúdo
// (moduloSchema em domain/conteudo/schema.ts): o teste libera o módulo seguinte e conta para o certificado,
// então só pode ser publicado completo. Salvar um teste incompleto é permitido (trabalho em andamento).
import { HABILIDADES_TESTE } from './conteudo/schema.js';

export const FORMAS_MINIMAS_TESTE = 2;
export const ITENS_MINIMOS_POR_FORMA = 15;
/** Teto de itens por teste (o exame do A2 tem 2 × 30). */
export const ITENS_MAXIMOS_TESTE = 200;

const ROTULO_HABILIDADE: Record<string, string> = {
  gramatica_vocabulario: 'gramática e vocabulário',
  leitura: 'leitura',
  escrita: 'escrita',
};

/** O que falta para o teste poder ser publicado (vazio = completo). */
export function problemasDoTeste(itens: { forma: number; habilidade: string }[]): string[] {
  const formas = new Map<number, string[]>();
  for (const i of itens) formas.set(i.forma, [...(formas.get(i.forma) ?? []), i.habilidade]);
  const problemas: string[] = [];
  if (formas.size < FORMAS_MINIMAS_TESTE)
    problemas.push(`O teste precisa de pelo menos ${FORMAS_MINIMAS_TESTE} formas (versões paralelas); tem ${formas.size}.`);
  for (const [forma, habilidades] of [...formas].sort((a, b) => a[0] - b[0])) {
    if (habilidades.length < ITENS_MINIMOS_POR_FORMA)
      problemas.push(`Forma ${forma}: ${habilidades.length} itens (mínimo ${ITENS_MINIMOS_POR_FORMA}).`);
    const faltam = HABILIDADES_TESTE.filter((h) => !habilidades.includes(h));
    if (faltam.length) problemas.push(`Forma ${forma}: falta ${faltam.map((h) => ROTULO_HABILIDADE[h]).join(', ')}.`);
  }
  return problemas;
}
