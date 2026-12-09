# Plano — Novas modalidades de estudo (inspiradas no Cambridge English Learners)

Data: 09/12/2026. Estado: **aprovado pelo dono** ("todas as modalidades"). Vale junto com as decisões de
`docs/plano-plataforma-cursos.md` §1.3.1 (sem IA na v1, PPP, inglês americano, correção determinística).

## 1. O que existe e o que muda

Hoje o aluno só estuda pela **trilha** (níveis → módulos → lições PPP → teste de módulo), no estilo
Duolingo. A Cambridge organiza a oferta de outro jeito: um **teste de nível** rápido e gratuito,
**atividades avulsas** de 5–10 min filtradas por habilidade/nível/tempo, **simulados** por nível e
**escrita com feedback**. Vamos oferecer as quatro, aproveitando o que já temos:

| Modalidade | Quem | Efeito no curso | Correção |
|---|---|---|---|
| Teste de nível | Público (sem login) e aluno | Sugere o ponto de partida; o aluno pode aplicá-lo à trilha | Automática |
| Prática livre | Aluno | XP; não mexe na trilha | Automática, item a item |
| Simulados A1/A2 | Aluno | Nenhum (treino com tempo) | Automática, revisão completa no fim |
| Redação | Aluno → professora | Nenhum | Professora, com rubrica |

Fora do escopo: fala/pronúncia e correção automática de redação (dependem de IA, v2); simulado **B1**
(não há conteúdo B1 ainda — entra quando o B1 for escrito); área de pais e crianças.

## 2. Decisões de desenho

1. **Banco de itens próprio.** Teste de nível, prática e simulados **não** reutilizam `ItemTeste`: as
   2 formas de cada teste de módulo liberam módulos e o certificado (a A2-M10 é o exame do nível);
   expor esses itens num teste público ou num simulado refazível vazaria a prova. Os itens novos usam o
   mesmo `itemSchema` e o mesmo `corrigir()`.
2. **Um modelo para os três conjuntos automáticos.** `Conjunto` (`tipo: nivelamento | pratica |
   simulado`, `status` como lições) → `ItemConjunto` → `TentativaConjunto`. Redação tem modelos próprios
   (`PropostaRedacao`, `Redacao`), porque `Atividade`/`Submissao` exigem turma e prazo e o aluno
   autoguiado não está em turma.
3. **Teste de nível não aprova módulo.** `PerfilAprendiz.pontoPartidaModuloId` (anulável) libera os
   módulos até o ponto de partida, com as lições abertas. `aprovado` continua significando "passou no
   teste do módulo", então o certificado continua exigindo todos os testes do nível.
4. **Público sem confiar no navegador.** O visitante faz o teste em `/teste-de-nivel`; o backend corrige
   e devolve só o resultado por bloco e a recomendação (sem gabarito). As respostas ficam no
   `localStorage`; depois do cadastro/login o aluno as reenvia para uma rota autenticada, que corrige de
   novo e grava a tentativa. Rota pública com limite por IP.
5. **Publicação igual ao curso.** Conteúdo em `backend/prisma/conteudo/modalidades/`, validado por
   `conteudo:validar`, importado por `conteudo:importar`/seed como `revisao` (ou `publicado` com
   `--publicar`/`SEED_PUBLICAR_CONTEUDO=1`). A professora publica em `/professor/conteudo/modalidades`
   (lista, visualização com gabarito, publicar/despublicar). Edição na v1: pelos arquivos JSON.
6. **Escuta.** A prática pode usar `midia` com `modo: "voz"` (voz do navegador + transcrição) e
   `dictation`, como as lições. Simulados e teste de nível não usam `dictation` (a frase vai ao
   navegador).
7. **Migrações aditivas.** Só tabelas novas e colunas anuláveis (o deploy roda `migrate deploy`).

## 3. Modalidades

### 3.1 Teste de nível (`nivelamento`)
- Um conjunto `nivelamento-geral` com **blocos** em ordem crescente, um bloco por par de módulos
  (A1-M01/02 … A2-M09/10), 3 itens por bloco (30 itens, ~15 min).
- Regra (`domain/nivelamento.ts`): percorre os blocos; o primeiro bloco com menos de 2 acertos define
  o ponto de partida = primeiro módulo desse bloco. Todos os blocos bons → último módulo do A2.
- API: `GET /api/nivelamento` (itens públicos), `POST /api/nivelamento/corrigir` (público, limitado),
  `POST /api/curso/nivelamento` (aluno: grava a tentativa), `POST /api/curso/nivelamento/aplicar`
  (`{ tentativaId }` ou `{ reiniciar: true }`).
- Telas: `/teste-de-nivel` (pública, indexada, no sitemap) e cartão no painel do aluno.

### 3.2 Prática livre (`pratica`)
- Conjuntos curtos (4–10 itens) com `nivel`, `habilidade` (`gramatica`, `vocabulario`, `leitura`,
  `escrita`, `escuta`) e `minutos`.
- Itens verificados um a um (`POST /api/curso/pratica/itens/:id/verificar`); ao terminar,
  `POST /api/curso/pratica/:id/concluir` grava a tentativa e dá XP (primeira conclusão ≥ 80%).
- Tela `/aluno/praticar` com filtros (habilidade, nível, tempo), como a Cambridge.

### 3.3 Simulados (`simulado`)
- Por nível (A1 e A2), com seções (`leitura`, `gramatica_vocabulario`, `escrita`) e `tempoLimiteMin`.
- Iniciar cria a tentativa com prazo; finalizar corrige tudo, marca se foi entregue no tempo e devolve
  a revisão completa (resposta esperada + explicação). Sem efeito na trilha. Refazível.
- Tela `/aluno/simulados` (lista + histórico) e a prova com cronômetro.

### 3.4 Redação
- `PropostaRedacao` (nível, título, enunciado, instruções, mín./máx. de palavras), do JSON.
- Aluno escreve (rascunho salvo), envia; uma redação pendente por proposta. Pode reescrever depois de
  corrigida (nova redação).
- Professora (qualquer uma, como os "alunos sem turma" do piloto): fila em `/professor/redacoes`,
  nota de 0 a 5 em **conteúdo**, **organização** e **linguagem** + comentário.
- Aluno vê a correção em `/aluno/redacao`.

## 4. Entregas (um branch, `feat/modalidades`, com um commit por etapa, nesta ordem)

1. Base (`Conjunto`/`ItemConjunto`/`TentativaConjunto`, `pontoPartidaModuloId`, importação, tela da
   professora) + **teste de nível**.
2. **Prática livre** (+ primeiras atividades A1/A2).
3. **Simulados** A1 e A2.
4. **Redação** (modelos, aluno e professora).

Cada PR: migração aditiva, testes de unidade (domínio + controllers), `conteudo:validar` passando,
docs (`docs/api-curso.md`, `CLAUDE.md`s) atualizadas.

## 5. Também entregue no mesmo branch (pedidos do dono em 09/12/2026)

- **Conteúdo da trilha pela tela da professora** (`/professor/conteudo`): busca, filtros por nível e status, módulos
  recolhíveis, criar/editar/excluir módulos e criar/excluir lições. Excluir só o que não está publicado e não tem
  histórico de aluno. Publicar recusa lição sem mini-quiz e módulo com teste incompleto.
- **Editor do teste de módulo** (`/professor/conteudo/modulo/:id/teste`): formas, itens por habilidade, mesma regra de
  completude dos arquivos (2 formas × 15 itens × 3 habilidades).
- Ainda não: criar/editar pela tela os conjuntos das modalidades e as propostas de redação (hoje só publicar; o texto
  vem dos arquivos JSON).

## 6. Para pôr no ar

1. Rodar as migrações (o deploy roda `prisma migrate deploy`).
2. `npm run conteudo:importar` (entra como `revisao`) e a professora revisa e publica em
   `/professor/conteudo/modalidades`. Os gabaritos foram escritos com ajuda de IA: revisar antes de publicar.
3. Conferir `TRUST_PROXY` em produção: o limite por IP de `POST /api/nivelamento/corrigir` (20/15 min) precisa do IP
   real do visitante; sem isso todos dividem o mesmo limite.
