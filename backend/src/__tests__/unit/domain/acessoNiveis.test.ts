import { describe, it, expect } from 'vitest';
import { lerNiveis, niveisVisiveis } from '../../../domain/acessoNiveis.js';

describe('niveisVisiveis', () => {
  const casos: [string, { doAluno: unknown; dasTurmas: unknown[] }, ReturnType<typeof niveisVisiveis>][] = [
    ['no class and no rule: everything (self-study)', { doAluno: null, dasTurmas: [] }, { niveis: null, origem: 'todos' }],
    ['class limited to A1', { doAluno: null, dasTurmas: [['A1']] }, { niveis: ['A1'], origem: 'turma' }],
    ['class without a rule opens everything', { doAluno: null, dasTurmas: [null] }, { niveis: null, origem: 'todos' }],
    ['two classes add up', { doAluno: null, dasTurmas: [['A1'], ['A2']] }, { niveis: ['A1', 'A2'], origem: 'turma' }],
    ['one class without a rule wins over a limited one', { doAluno: null, dasTurmas: [['A1'], null] }, { niveis: null, origem: 'todos' }],
    ['student rule overrides the class (opens more)', { doAluno: ['A1', 'A2'], dasTurmas: [['A1']] }, { niveis: ['A1', 'A2'], origem: 'aluno' }],
    ['student rule overrides the class (restricts)', { doAluno: ['A2'], dasTurmas: [null] }, { niveis: ['A2'], origem: 'aluno' }],
    ['student rule without a class', { doAluno: ['A2'], dasTurmas: [] }, { niveis: ['A2'], origem: 'aluno' }],
  ];
  it.each(casos)('%s', (_nome, regras, esperado) => {
    expect(niveisVisiveis(regras)).toEqual(esperado);
  });
});

describe('lerNiveis', () => {
  it('reads a list of codes and treats anything else as "no rule"', () => {
    expect(lerNiveis(['A1', ' A2 ', 'A1'])).toEqual(['A1', 'A2']);
    expect(lerNiveis(null)).toBeNull();
    expect(lerNiveis([])).toBeNull();
    expect(lerNiveis('A1')).toBeNull();
    expect(lerNiveis([1, null, ''])).toBeNull();
  });
});
