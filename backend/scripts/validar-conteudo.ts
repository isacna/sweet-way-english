// Valida os arquivos de conteúdo do curso sem tocar no banco.
// Uso: npm run conteudo:validar            (todos)
//      npm run conteudo:validar -- m03     (só prisma/conteudo/*/m03.json)
import path from 'path';
import { auditarDiversidade } from '../src/domain/conteudo/pilotos.js';
import { lerModulos } from '../src/domain/conteudo/arquivos.js';
import { DIRETORIO_MODALIDADES, lerConjuntos } from '../src/domain/conteudo/modalidades.js';
import { arquivoPropostas, lerPropostas } from '../src/domain/conteudo/redacoes.js';

const diversidade = process.argv.includes("--diversidade");
const somente = process.argv.slice(2).filter((arg) => arg !== "--diversidade");
const arquivos = lerModulos(undefined, somente.length ? somente : undefined);
let falhas = 0;

for (const a of arquivos) {
  const nome = path.relative(process.cwd(), a.arquivo);
  if (a.erros.length) {
    falhas++;
    console.log(`✗ ${nome}`);
    for (const e of a.erros) console.log(`    ${e}`);
    continue;
  }
  const m = a.modulo!;
  const exercicios = m.licoes.reduce((s, l) => s + l.exercicios.length, 0);
  const formas = new Set(m.teste.itens.map((i) => i.forma)).size;
  console.log(`✓ ${nome} — ${m.licoes.length} lições, ${exercicios} exercícios, teste: ${m.teste.itens.length} itens em ${formas} formas`);
}

if (diversidade) {
  for (const aviso of auditarDiversidade(arquivos.flatMap((a) => a.modulo?.licoes ?? []))) console.log(`Aviso editorial: ${aviso}`);
}

// Teste de nível, prática livre e simulados (prisma/conteudo/modalidades), sempre que nenhum filtro foi passado
if (!somente.length) {
  const todosModulos = new Set(lerModulos().flatMap((a) => (a.modulo ? [a.modulo.slug] : [])));
  for (const c of lerConjuntos(undefined, todosModulos)) {
    const nome = path.relative(process.cwd(), c.arquivo);
    if (c.erros.length) {
      falhas++;
      console.log(`✗ ${nome}`);
      for (const e of c.erros) console.log(`    ${e}`);
      continue;
    }
    const itens = c.conjunto!.secoes.reduce((s, sec) => s + sec.itens.length, 0);
    console.log(`✓ ${nome} — ${c.conjunto!.tipo}, ${c.conjunto!.secoes.length} seção(ões), ${itens} itens`);
  }
  const arquivoRedacoes = arquivoPropostas(DIRETORIO_MODALIDADES);
  const { propostas, erros } = lerPropostas(arquivoRedacoes);
  const nomeRedacoes = path.relative(process.cwd(), arquivoRedacoes);
  if (erros.length) {
    falhas++;
    console.log(`✗ ${nomeRedacoes}`);
    for (const e of erros) console.log(`    ${e}`);
  } else if (propostas.length) console.log(`✓ ${nomeRedacoes} — ${propostas.length} propostas de redação`);
}

if (!arquivos.length) console.log('Nenhum arquivo encontrado.');
process.exit(falhas || !arquivos.length ? 1 : 0);
