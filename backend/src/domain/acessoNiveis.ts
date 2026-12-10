// Quais níveis do curso (A1, A2…) um aluno vê na trilha. Regra decidida pelo dono em 10/12/2026:
//   1. a regra do próprio aluno, se a professora definiu uma (sobrepõe a turma);
//   2. senão, a soma das turmas dele (uma turma sem regra libera tudo);
//   3. sem turma e sem regra: tudo o que está publicado (o curso aberto de quem estuda sozinho).
// `null` = todos os níveis. Esconder um nível nunca apaga progresso, XP ou certificado: só tira da trilha.

/** Lê o JSON guardado no banco: lista de códigos ou `null` (sem regra). Qualquer outra coisa conta como sem regra. */
export function lerNiveis(valor: unknown): string[] | null {
  if (!Array.isArray(valor)) return null;
  const codigos = valor.filter((v): v is string => typeof v === 'string' && v.trim() !== '').map((v) => v.trim());
  return codigos.length ? [...new Set(codigos)] : null;
}

export type OrigemNiveis = 'aluno' | 'turma' | 'todos';

export function niveisVisiveis(regras: { doAluno: unknown; dasTurmas: unknown[] }): {
  niveis: string[] | null;
  origem: OrigemNiveis;
} {
  const doAluno = lerNiveis(regras.doAluno);
  if (doAluno) return { niveis: doAluno, origem: 'aluno' };
  if (regras.dasTurmas.length === 0) return { niveis: null, origem: 'todos' };
  const dasTurmas = regras.dasTurmas.map(lerNiveis);
  if (dasTurmas.some((n) => n === null)) return { niveis: null, origem: 'todos' };
  return { niveis: [...new Set(dasTurmas.flat() as string[])], origem: 'turma' };
}
