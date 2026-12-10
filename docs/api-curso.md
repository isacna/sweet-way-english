# API do curso autoguiado (Fase 1)

Contrato entre backend e frontend. Tipos TypeScript equivalentes em `frontend/src/lib/curso.ts`.
Tudo sob `/api`, JSON, com `Authorization: Bearer <token>`. Erros: `{ error: string }` (mensagem em PT).
Corpo validado com zod; 400 em corpo inválido.

Regras de negócio em `backend/src/domain/progresso.ts` (limiares, XP, Leitner, ofensiva) e correção em
`backend/src/domain/correcao.ts`. **O gabarito, a `explicacao` e `tagsErro` nunca vão ao aluno antes da resposta**
(use `versaoPublica`).

## Aluno — `requireRole('aluno')`

Só conteúdo com `status = publicado` (módulo **e** lição) aparece para o aluno.

### Desbloqueio
- Módulo 1 do nível A1: liberado. Módulo N: liberado quando o teste do módulo N−1 (publicado) foi aprovado.
- Lição 1 de um módulo liberado: liberada. Lição N: liberada quando a lição N−1 está concluída.
- Teste do módulo: disponível quando todas as lições publicadas do módulo estão concluídas, e não está em espera
  (24 h após uma reprovação: `bloqueadoAte`). Tentativas ilimitadas, cada uma com uma forma diferente da anterior
  quando houver.

### `GET /curso`
Trilha completa com progresso.
```ts
{
  perfil: {
    xp: number; ofensivaAtual: number; ofensivaMaxima: number; metodologia: string; revisoesPendentes: number;
    metaDiariaXp: number;        // 10 | 30 | 60 (padrão 30)
    xpHoje: number;              // XP ganho hoje, no fuso de Brasília
    estudouHoje: boolean;        // estudou hoje, mesmo sem XP (prática, resposta errada): a ofensiva do dia está garantida
    onboardingPendente: boolean; // ainda não passou pelas boas-vindas
    lembretesEmail: boolean;     // aceitou lembretes de estudo por e-mail (padrão false)
  },
  niveis: [{
    id, codigo, nome, descricao,
    modulos: [{
      id, slug, ordem, titulo, tema, descricao, canDos: string[], gramatica, vocabulario, funcao,
      desbloqueado: boolean,
      licoesConcluidas: number, totalLicoes: number,
      teste: { disponivel: boolean; aprovado: boolean; melhorPercentual: number | null; tentativas: number; bloqueadoAte: string | null },
      licoes: [{ id, ordem, titulo, objetivo, minutosEstimados, desbloqueada: boolean, concluida: boolean, melhorPercentual: number }]
    }]
  }]
}
```
`ofensivaAtual` é a ofensiva **vigente** (`ofensivaVigente`). `revisoesPendentes` = itens de revisão com `proximaEm <= agora`.
Cria o `PerfilAprendiz` na primeira chamada se não existir.

### `GET /curso/licoes/:id`
404 se não publicada; 403 `{ error }` se bloqueada.
```ts
{
  id, slug, ordem, titulo, objetivo, minutosEstimados,
  modulo: { id, slug, titulo, ordem },
  apresentacao: Apresentacao,
  exercicios: ExercicioPublico[],   // ordenados por `ordem`; inclui as 4 etapas
  progresso: { concluida: boolean; melhorPercentual: number; tentativas: number },
  proximaLicaoId: number | null,      // próxima lição publicada do mesmo módulo
  nota: { texto: string; atualizadoEm: string } | null   // anotações do próprio aluno
}
ExercicioPublico = { id, ordem, etapa, tipo, enunciado, conteudo }
```

### `PUT /curso/licoes/:id/nota` — `{ texto }`
Salva as anotações do aluno na lição (até 5000 caracteres; 400 acima disso). Mesmas regras de 404/403 da lição.
Texto vazio (ou só espaços) apaga a nota. Resposta: `{ nota: { texto, atualizadoEm } | null }`.

### `POST /curso/exercicios/:id/verificar` — `{ resposta }`
Para etapas `controlada | semicontrolada | producao` (400 se for `quiz`). Lição precisa estar liberada.
Resposta: `Resultado` (`{ correto, pontuacao, respostaEsperada, explicacao }`).
Se errou, o exercício entra (ou volta) na revisão: `novaRevisao()` se ainda não existe; se já existe, caixa 1.
Sem XP (evita farmar). Atualiza a ofensiva.

### `POST /curso/licoes/:id/quiz` — `{ respostas: { [exercicioId]: resposta } }`
Corrige todos os exercícios `quiz` da lição (resposta ausente = errada).
```ts
{
  percentual: number, aprovado: boolean,          // aprovado = percentual >= 80
  resultados: [{ exercicioId, ...Resultado }],
  xpGanho: number, licaoConcluida: boolean,       // licaoConcluida = concluída agora ou antes
  proximaLicaoId: number | null
}
```
Atualiza `ProgressoLicao` (tentativas+1, melhorPercentual, concluida/concluidaEm na 1ª aprovação), XP
(`licaoConcluida` na 1ª aprovação; `licaoMelhorada` se aprovou de novo superando a melhor nota), ofensiva,
e põe os itens errados na revisão.

### `GET /curso/revisao`
Até 20 itens com `proximaEm <= agora`, mais antigos primeiro: `{ itens: (ExercicioPublico & { caixa: number; licaoTitulo: string })[], total: number }`.

### `POST /curso/revisao/:exercicioId` — `{ resposta }`
404 se o item não está na revisão do aluno. Corrige, aplica `proximaRevisao()`, soma `XP.revisaoCorreta` se acertou,
atualiza a ofensiva. Resposta: `Resultado & { caixa: number; proximaEm: string; xpGanho: number }`.

### `POST /curso/revisao/:exercicioId/pular`
Só para itens `dictation` (400 nos outros tipos; 404 se o item não está na revisão do aluno). Para quem não tem
voz em inglês no navegador: adia o item para daqui a 1 dia, sem mudar de caixa, sem XP e sem contar como estudo.
Se o item já não está vencido, nada muda. Resposta: `{ proximaEm: string }`.

### `POST /curso/modulos/:id/teste`
Inicia uma tentativa. 409 se lições incompletas; 423 `{ error, bloqueadoAte }` se em espera; 403 se módulo bloqueado.
Escolhe a forma (diferente da última tentativa, quando houver mais de uma). Se já há tentativa não finalizada do
mesmo módulo, devolve essa.
```ts
{ tentativaId: number, forma: number, itens: (ItemTestePublico)[] }
ItemTestePublico = { id, ordem, habilidade, tipo, enunciado, conteudo }
```

### `POST /curso/tentativas/:id` — `{ respostas: { [itemId]: resposta } }`
Finaliza (409 se já finalizada; 404 se não é do aluno). Usa `avaliarTeste()`.
```ts
{
  percentual, porHabilidade: Record<string, number>, aprovado: boolean,
  resultados: [{ itemId, habilidade, ...Resultado }],
  xpGanho: number,                    // XP.testeAprovado só na 1ª aprovação do módulo
  bloqueadoAte: string | null,        // agora + 24 h se reprovou
  proximoModuloId: number | null      // se aprovou
}
```

### `PATCH /curso/perfil` — `{ metodologia?, metaDiariaXp?, onboardingConcluido?, lembretesEmail? }`
Pelo menos um campo (400 se o corpo vier vazio). Devolve o perfil.
- `metodologia`: só `"gramatica"` é aceita na v1 (400 para as outras, com mensagem "em breve").
- `metaDiariaXp`: `10`, `30` ou `60` (400 para outro valor).
- `onboardingConcluido: true`: encerra as boas-vindas (a data só é gravada na primeira vez). Ganhar XP pela primeira
  vez (lição, revisão ou teste) também encerra.
- `lembretesEmail`: `true` liga e `false` desliga os lembretes de estudo por e-mail (opt-in; 400 se não for booleano).

### Lembrete diário por notificação (Web Push)

O aluno escolhe uma hora (6–23, fuso de Brasília) e recebe uma notificação por dia, a partir dessa hora, só se ainda
não estudou no dia (até 3 h de atraso se o servidor estava fora do ar). Precisa de `VAPID_PUBLIC_KEY` e
`VAPID_PRIVATE_KEY` no backend; sem elas, `disponivel: false` e o painel não mostra o cartão. O servidor confere a
cada 5 min (`LEMBRETES_PUSH_AGENDADOR=0` desliga; `npm run lembretes:push` roda uma vez). Separado do lembrete por
e-mail (`lembretesEmail`).

- `GET /curso/notificacoes` → `{ disponivel, chavePublica: string | null, hora: number | null, aparelhos }`
- `PATCH /curso/notificacoes` — `{ hora: 6..23 | null }` (`null` desliga). 409 sem as chaves VAPID.
- `PUT /curso/notificacoes/inscricao` — `{ inscricao: PushSubscription.toJSON() }`. O `endpoint` precisa ser de um
  serviço de push conhecido (FCM, Mozilla, Apple, WNS; https), senão 400. Se o navegador já estava inscrito para
  outro usuário, a inscrição passa para quem pediu. 204.
- `DELETE /curso/notificacoes/inscricao` — `{ endpoint }`: apaga a inscrição deste navegador (desligar ou sair). 204.
- `POST /curso/notificacoes/teste` → `{ entregues, falhas }`; 409 sem aparelho inscrito; até 5 por 10 min.

Inscrições que o serviço de push responde com 404/410 são apagadas no envio.

### `GET /curso/conquistas`
Conquistas derivadas do progresso (nada é gravado; regras em `backend/src/domain/conquistas.ts`). Só conteúdo publicado conta.
`{ conquistas: [{ id, titulo, descricao, obtida: boolean, progresso?: { atual: number; alvo: number } }] }`
- Lista fixa, na ordem: `primeira-licao`, `dez-licoes`, `quiz-perfeito` (uma lição com melhor quiz 100%), `primeiro-modulo`,
  `ofensiva-3`, `ofensiva-7`, `ofensiva-30` (pela `ofensivaMaxima`), `xp-500`, `xp-2000` e uma `nivel-<codigo>` por nível
  com módulos publicados. O alvo da `nivel-<codigo>` é o nível inteiro (módulos publicados ou não): com o nível
  publicado só em parte, ela não é obtida.
- `progresso` só vem nas conquistas de contagem (alvo > 1); `atual` nunca passa de `alvo`. Não há data de obtenção.

### `GET /curso/certificados`
Um item por nível com módulos publicados:
`{ niveis: [{ nivel: { id, codigo, nome }, concluido: boolean, modulosAprovados: number, totalModulos: number, certificado: { codigo, emitidoEm, nomeAluno } | null }] }`
- Nível concluído = **todos** os módulos do nível com teste aprovado (o teste do A2-M10 é a prova do nível).
  `totalModulos` conta o nível inteiro, publicado ou não: enquanto faltar publicar algum módulo, o nível não é
  concluído e nenhum certificado é emitido. Nível sem módulo publicado não aparece.
- O certificado é emitido na primeira chamada depois da conclusão: código de 12 caracteres aleatórios (sem 0/O/1/I/L),
  com o nome do aluno naquele momento. Um por aluno e nível; chamadas simultâneas não duplicam.
- Um certificado já emitido continua sendo devolvido mesmo que um módulo novo seja publicado depois no nível
  (`concluido` volta a `false`, `certificado` permanece).

### Teste do módulo sem concluir as lições (nivelamento)
Em um módulo liberado, ainda não aprovado, com lições faltando e fora da espera (`teste.podeAdiantar` em `GET /curso`),
o aluno pode fazer o teste sem concluir as lições, enviando `{ adiantar: true }` em `POST /curso/modulos/:id/teste`
(400 se `adiantar` não for booleano). Aprovado: o módulo conta como aprovado e o próximo é liberado; as lições continuam
`concluida: false`, mas todas ficam `desbloqueada: true` (vale para qualquer módulo liberado com teste aprovado).
Reprovado: mesma espera de 24 h. Só o XP do teste é dado. Sem as lições concluídas o POST responde 409, exceto com
`adiantar: true` ou quando o teste do módulo já foi aprovado (refazer para treinar). `adiantar` não muda o 403
(módulo bloqueado) nem o 423 (espera).

### Tipo de exercício `dictation` (ditado)
`conteudo: { frase: string, dica?: string }` e `gabarito: { aceitas: string[] }`. O aluno ouve `frase` na voz do navegador
(speechSynthesis, en-US) e escreve o que ouviu; a resposta é um texto, corrigido como `translate`. `respostaEsperada` é a
frase ditada. Como a voz é gerada no navegador, `frase` vai no payload público do exercício: por isso o tipo só é aceito
na prática da lição (etapas `controlada`, `semicontrolada`, `producao`) e na revisão, e é recusado no mini-quiz e em
itens de teste de módulo. A tela nunca mostra a frase antes da resposta. Travas do conteúdo: a frase precisa ser aceita
pelo próprio gabarito, ter no máximo 12 palavras e 120 caracteres, não ter algarismos (variações como "18" vão em
`aceitas`), não aparecer no enunciado nem na dica, e o item não aceita `midia`. Sem voz em inglês no navegador, o aluno
vê um aviso e pula o item (na revisão ele continua pendente).

## Público

### `GET /certificados/:codigo`
Conferência de certificado, sem login. Limite de 60 consultas / 15 min por IP.
`{ nomeAluno, nivel: { codigo, nome }, emitidoEm }`, ou 404 `{ error: "Certificado não encontrado" }`.
Aceita o código em minúsculas e com hífens ou espaços (`abcd-efgh-jkmn`). Nenhum outro dado do aluno é devolvido.

### `POST /lembretes/cancelar` — `{ token }`
Desliga os lembretes de estudo de quem é dono do token (o link "parar de receber" de cada lembrete:
`${FRONTEND_URL}/lembretes/cancelar?token=…`). O token é um JWT de propósito único
(`{ tipo: 'cancelar-lembretes', id }`, 365 dias) e não vale como sessão. Também aceita o token na query
(`?token=`), para o POST de um clique do cabeçalho `List-Unsubscribe`.
- 200 `{ message }`: sempre a mesma resposta para um token válido (mesmo se já estava desligado).

`GET /lembretes/cancelar?token=…` (cliente de e-mail que abre o endereço do `List-Unsubscribe` no navegador)
não altera nada: redireciona (302) para `${FRONTEND_URL}/lembretes/cancelar?token=…`, a página que faz o POST.
- 400 `{ error }`: token ausente, inválido ou vencido.
- Limite: 20 requisições / 15 min por IP.

## Professora — `requireRole('professor')`

O conteúdo é global (não é por turma): qualquer professor pode revisar e publicar.

### `GET /conteudo`
```ts
{ niveis: [{ id, codigo, nome, modulos: [{ id, slug, ordem, titulo, tema, status, totalItensTeste: number,
  licoes: [{ id, ordem, slug, titulo, status, totalExercicios: number, atualizadoEm, revisadoEm: string | null }] }] }] }
```

### `GET /conteudo/licoes/:id`
Lição completa **com** gabarito/explicação/tagsErro:
`{ id, slug, ordem, titulo, objetivo, minutosEstimados, status, apresentacao, modulo: { id, slug, titulo }, exercicios: [{ id, ordem, etapa, tipo, enunciado, conteudo, gabarito, explicacao, tagsErro }] }`

### `PUT /conteudo/licoes/:id` — corpo validado por `licaoEdicaoSchema`
Exercícios com `id` são atualizados; sem `id`, criados; os que sumiram, apagados (a ordem segue o array).
Não muda o status. Devolve a lição como no GET.

### `PATCH /conteudo/licoes/:id/status` — `{ status: 'rascunho' | 'revisao' | 'publicado' }`
Ao publicar, grava `revisadoPorId` e `revisadoEm`.

### `PATCH /conteudo/modulos/:id/status` — `{ status, incluirLicoes?: boolean }`
Publica/despublica o módulo; com `incluirLicoes`, aplica o mesmo status (e revisor) a todas as lições.

### `GET /conteudo/modulos/:id/teste`
`{ modulo: { id, slug, titulo }, formas: [{ forma: number, itens: ItemTeste completo[] }] }` (só leitura na v1).

### `POST /conteudo/niveis` — `{ codigo, nome, descricao? }` · `PUT /conteudo/niveis/:id` — `{ nome, descricao? }` · `DELETE /conteudo/niveis/:id`
Níveis (seções) da trilha, ex.: A3 · Intermediário. O código (letras e números, até 6, gravado em maiúsculas) é único
(409 se repetido) e não muda depois: vira o prefixo dos slugs (`a3-m01`) e aparece nas regras de níveis de turma/aluno.
Um nível novo entra no fim da trilha (`ordem` = maior + 1) e só aparece ao aluno com módulo publicado. `DELETE` só apaga
um nível sem módulos nem certificados (409). `GET /conteudo` devolve também `descricao` de cada nível.

### `POST /conteudo/exercicios/verificar` — `{ item, resposta }`
Pré-visualização no editor: valida `item` com `itemSchema` e devolve `corrigir(item, resposta)`.

### `GET /professor/progresso?turmaId=`
Alunos das turmas do professor (ou só da turma indicada; 404 se a turma não é dele).
`?turmaId=sem-turma` lista os alunos **sem nenhuma matrícula** (cadastro público em `/cadastro`), com `turmas: []`.
No piloto qualquer professor (admin ou não) vê esse grupo, porque esses alunos ainda não pertencem a ninguém.
```ts
{
  modulos: [{ id, slug, ordem, titulo, totalLicoes }],   // módulos publicados, em ordem
  alunos: [{
    id, nome, email, xp, ofensivaAtual, ultimoEstudoEm: string | null, revisoesPendentes,
    turmas: [{ id, nome }],
    modulos: [{ moduloId, licoesConcluidas, testeAprovado: boolean, melhorPercentualTeste: number | null, tentativasTeste: number }]
  }]
}
```

## Notas de implementação (detalhes não previstos acima)


### Níveis do curso por turma e por aluno
O que cada aluno vê na trilha (`domain/acessoNiveis.ts`): a regra do próprio aluno, se houver (sobrepõe a turma);
senão a soma das turmas dele (uma turma sem regra libera tudo); sem turma e sem regra, todos os níveis publicados.
`carregarTrilha` filtra os níveis antes do desbloqueio, então o nível escondido some da trilha e das rotas de lição,
exercício, quiz, nota e teste (404/403), e quem só vê o A2 começa no A2-M01. A revisão também é filtrada. Conquistas
e certificados usam a trilha completa: esconder um nível não apaga progresso, XP nem certificado.
- `PUT /turmas/:id/niveis` — `{ niveis: ['A1'] | null }` (dona da turma ou admin; `null` = todos; lista vazia ou
  código inexistente → 400).
- `PUT /professor/progresso/alunos/:id/niveis` — `{ niveis: [...] | null }` (`null` = volta a seguir a turma; mesma
  regra de acesso do ponto de partida).
- `GET /professor/progresso/niveis` → níveis com módulo publicado `[{ codigo, nome }]`.
- `GET /professor/progresso` devolve por aluno `niveisLiberados` (a regra dele), `niveisVisiveis` (o resultado,
  `null` = todos) e `origemNiveis` (`aluno` | `turma` | `todos`).

### `PUT /professor/progresso/alunos/:id/ponto-partida` — `{ moduloId: number | null }`
A professora coloca o aluno direto num módulo publicado, com o mesmo efeito do teste de nível
(`PerfilAprendiz.pontoPartidaModuloId`: os módulos anteriores ficam liberados, sem contar como aprovados). `null` volta
ao início. Vale para alunos das turmas da professora e para os sem turma (a regra da lista de progresso); outro aluno →
404; módulo não publicado → 400. O `GET` acima passa a devolver `pontoPartidaModuloId` de cada aluno. Na trilha
(`/aluno/curso`), os módulos antes do ponto de partida aparecem recolhidos num grupo por nível.
### Pilotos multimídia (A1 M04, A1 M06, A2 M02)

As 18 lições desses módulos incluem 36 atividades adicionais (18 de escuta, 9 de decisão e 9 de ordenação) e 18 missões pessoais. Os exercícios e quizzes anteriores são preservados. A escuta original usa a voz do navegador, identificada no player; não é uma gravação humana. A música do Super Simple é uma extensão infantil opcional. O áudio de café e o vídeo explicativo de passado do British Council abrem na fonte, com suas legendas/transcrições. Nenhum quiz depende da disponibilidade desses serviços.

- Todo `conteudo` de exercício pode incluir `midia`. A apresentação aceita `recursos` (até quatro mídias) e `missao`.
- Mídia: `{ tipo: "audio" | "video" | "musica", modo: "voz" | "arquivo" | "youtube" | "link", titulo, fonte, orientacao, url?, transcricao?, inicio?, fim? }`. URLs devem usar HTTPS. `youtube` recebe `https://www.youtube.com/watch?v=ID`; o player monta uma URL de incorporação e só a carrega após um clique. Arquivos exigem transcrição; voz exige texto e não aceita URL. `inicio` e `fim` são segundos inteiros, somente para arquivo/YouTube, com fim maior que início. Não há autoplay.
- Novo tipo `sequence`: `conteudo: { trechos: string[], midia? }`, com 3–8 trechos distintos, e `gabarito: { ordem: number[] }`, uma permutação dos índices. A resposta do aluno é a lista de índices selecionados na ordem; só a sequência completa correta recebe um ponto. O gabarito continua exclusivo do servidor.
- Missão: `{ titulo, enunciado, criterios: string[], exemplo }`, com 2–6 critérios. É uma produção livre com autoavaliação, sem nota, XP ou bloqueio de progressão. O aluno pode guardar a resposta no caderno existente (limite total de 5.000 caracteres). O editor da professora preserva e permite editar todos esses campos.
- `npm run conteudo:validar -- --diversidade` acrescenta avisos de sequências repetidas, falta de mídia, falta de missão e pouca variedade de formatos. Os avisos editoriais não invalidam o acervo legado.

Para disponibilizar em um ambiente existente, após revisar o conteúdo, executar no diretório `backend`:

```sh
npx prisma migrate deploy
npx prisma generate
npx tsx scripts/atualizar-pilotos.ts
# Após conferir a simulação:
npx tsx scripts/atualizar-pilotos.ts --aplicar
```

O atualizador só acrescenta exercícios marcados com `piloto_multimidia_v1` e uma chave `piloto:<slug>:<atividade>`. Reexecuções não duplicam esses itens; edições da professora nesses itens são preservadas. Não remova as tags de identificação. A apresentação atual é mantida; a missão só é incluída se ainda não existir, e os recursos são acrescentados por URL até o limite de quatro. IDs existentes, tentativas, revisões, quizzes e status de publicação não são alterados. Em lições já publicadas, aplicar torna as adições visíveis imediatamente. Não usar `conteudo:importar -- --sobrescrever` para essa atualização, pois esse fluxo substitui exercícios.

Validação de interface: `BASE_URL=http://localhost:3000 npx playwright test e2e/multimidia.spec.ts --project=chromium` usa API simulada e não grava no banco. Cobre apresentação, ordenação, notas e largura de 390 px; reprodução real de mídia externa e comportamento em aparelho físico exigem verificação separada.

- `POST /curso/revisao/:exercicioId`: **409** `{ error, proximaEm }` se o item ainda não venceu (`proximaEm > agora`).
  Sem isso, daria para responder o mesmo item várias vezes seguidas e somar `XP.revisaoCorreta` sem limite.
- `POST /curso/licoes/:id/quiz`: 409 se a lição não tem nenhum item `quiz`. Resposta em formato errado para o tipo → 400
  (nada é gravado). Percentual = média das pontuações (crédito parcial em cloze/match), arredondada.
- `POST /curso/exercicios/:id/verificar`: item errado que já está na revisão volta à caixa 1 sem adiar a data já marcada.
- `POST /curso/modulos/:id/teste`: 201 ao criar a tentativa, 200 ao devolver uma aberta; 409 também se o módulo ainda não
  tem itens de teste. A forma segue um rodízio (próxima forma depois da última usada).
- `POST /curso/tentativas/:id`: `xpGanho`/`bloqueadoAte` como acima; a finalização é atômica (duas chamadas simultâneas → uma recebe 409).
- `PUT /conteudo/licoes/:id`: 400 se algum `id` de exercício não for da lição, se houver `id` repetido ou se não houver
  nenhum item `quiz` (sem quiz a lição nunca poderia ser concluída). Aceita `tagsErro: null` (como o GET devolve) e limpa as tags.
- `PATCH /conteudo/licoes/:id/status` devolve `{ id, status, revisadoPorId, revisadoEm }`;
  `PATCH /conteudo/modulos/:id/status` devolve `{ id, slug, status, licoesAtualizadas }`.
- `GET /curso`: níveis sem nenhum módulo publicado não aparecem. Um módulo publicado sem lições publicadas tem o teste
  disponível direto (todas as 0 lições estão concluídas).

## Modalidades além da trilha (docs/plano-modalidades.md)

Teste de nível, prática livre e simulados usam um banco de itens próprio (`Conjunto` → `ItemConjunto`, tentativas em
`TentativaConjunto`), com o mesmo formato de item e a mesma correção das lições. Nunca usam `ItemTeste`. Conteúdo em
`backend/prisma/conteudo/modalidades/` (formato em `src/domain/conteudo/modalidades.ts` e `redacoes.ts`); só o que está
`publicado` aparece. Itens nunca vão ao navegador com `gabarito`/`explicacao` antes da resposta.

### Teste de nível — público (`/nivelamento`) e aluno (`/curso/nivelamento`)
- `GET /nivelamento` (sem login) → `{ titulo, descricao, minutos, secoes: [{ chave, titulo }], itens: [{ id, ordem, secao, tipo, enunciado, conteudo }] }`; 404 sem teste publicado.
- `POST /nivelamento/corrigir` (sem login, 20 req/15 min por IP) — `{ respostas }` → `{ percentual, blocos: [{ chave, titulo, dominado }], pontoPartida, nivel, blocosDominados, totalBlocos, todosDominados, modulo: { id, slug, titulo, nivel, nomeNivel } | null }`. Sem gabarito nem resultado por item.
- `POST /curso/nivelamento` — `{ respostas }` → 201, o mesmo resultado + `tentativaId` (corrige de novo no servidor e grava a tentativa). O frontend reenvia aqui as respostas que o visitante guardou no navegador.
- `GET /curso/nivelamento` → `{ ultima: { tentativaId, percentual, finalizadaEm, modulo } | null, pontoPartida: { id, slug, titulo } | null }`.
- `POST /curso/nivelamento/aplicar` — `{ tentativaId }` (tentativa de nível do próprio aluno; 404 caso contrário, 409 se o módulo indicado não existe) ou `{ reiniciar: true }` → `{ pontoPartida }`.

Regra (`domain/nivelamento.ts`): blocos em ordem crescente, um por par de módulos, 3 itens cada, chave = slug do primeiro
módulo do bloco. O ponto de partida é o primeiro bloco com menos de 2 acertos (crédito parcial somado); todos dominados →
o último bloco. `PerfilAprendiz.pontoPartidaModuloId` libera os módulos até ele (`calcularTrilha`): os anteriores ficam
`dispensado: true` (lições abertas), nada conta como aprovado, e o certificado continua exigindo todos os testes.
`GET /curso` devolve `dispensado` em cada módulo e `pontoPartidaModuloId`.

### Prática livre — `/curso/pratica`
- `GET /curso/pratica` → `[{ id, slug, titulo, descricao, nivel, habilidade, minutos, totalItens, melhorPercentual, concluida }]`. Habilidades: `gramatica`, `vocabulario`, `leitura`, `escrita`, `escuta`.
- `GET /curso/pratica/:id` → `{ id, titulo, descricao, nivel, habilidade, minutos, itens }` (404 se não publicada).
- `POST /curso/pratica/itens/:id/verificar` — `{ resposta }` → `{ correto, pontuacao, respostaEsperada, explicacao }`. Sem XP; conta como estudo do dia. 404 para itens de simulado ou de teste de nível.
- `POST /curso/pratica/:id/concluir` — `{ respostas }` → `{ percentual, concluida, xpGanho, resultados }`. `XP.praticaConcluida` (10) só na primeira tentativa com ≥ 80%.

### Simulados — `/curso/simulados`
- `GET /curso/simulados` → `[{ id, slug, titulo, descricao, nivel, tempoLimiteMin, totalItens, secoes, melhorPercentual, tentativas: [{ id, percentual, noTempo, finalizadaEm }], emAndamento: { tentativaId, prazoEm } | null }]`.
- `POST /curso/simulados/:id/iniciar` → 201 (nova) ou 200 (retoma a aberta dentro do prazo) `{ tentativaId, titulo, tempoLimiteMin, prazoEm, secoes, itens }`. Uma tentativa aberta com o prazo vencido é fechada sem nota.
- `POST /curso/simulados/tentativas/:id` — `{ respostas }` → `{ tentativaId, titulo, noTempo, xpGanho, respostas, percentual, porSecao, secoes: [{ chave, titulo, percentual }], itens, resultados }`. Entrega até 2 min depois do prazo conta como no tempo; depois disso é corrigida com `noTempo: false` e sem XP. `XP.simuladoConcluido` (20) só na primeira vez no tempo com ≥ 80%. Finalização atômica (a segunda chamada → 409). 404 para tentativa de outro aluno.
- `GET /curso/simulados/tentativas/:id` → a mesma revisão de uma tentativa finalizada (409 se ainda aberta).
- Sem efeito na trilha. Seções = `HABILIDADES_TESTE`. `dictation` não é aceito em simulado nem no teste de nível.

### Redação — aluno (`/curso/redacoes`), professora (`/professor/redacoes`)
- `GET /curso/redacoes` → `[{ id, slug, nivel, titulo, enunciado, instrucoes, minPalavras, maxPalavras, situacao: 'rascunho'|'enviada'|'corrigida'|null, ultimaNota }]`.
- `GET /curso/redacoes/:propostaId` → `{ proposta, redacoes: [{ id, texto, palavras, status, enviadaEm, atualizadoEm, correcao: { notaConteudo, notaOrganizacao, notaLinguagem, percentual, comentario, corrigidaEm, corretora } | null }] }`.
- `PUT /curso/redacoes/:propostaId/rascunho` — `{ texto }` (até 5000 caracteres). 409 se há uma enviada aguardando correção.
- `POST /curso/redacoes/:propostaId/enviar` — `{ texto }` → 201. 400 abaixo de `minPalavras` ou acima de `ceil(maxPalavras × 1,5)`; 409 se já há uma aguardando. Palavras contadas por `contarPalavras` (`domain/redacao.ts`).
- `GET /professor/redacoes?status=enviada|corrigida` (padrão `enviada`, mais antigas primeiro; até 200) → `[{ id, status, palavras, enviadaEm, corrigidaEm, aluno, proposta, corretora }]`. Qualquer professora vê todas.
- `GET /professor/redacoes/:id` → redação + `aluno` + `proposta` (rascunho → 404).
- `POST /professor/redacoes/:id/correcao` — `{ notaConteudo, notaOrganizacao, notaLinguagem (0–5), comentario }` → status `corrigida`; pode ser repetido para ajustar a nota.

### Conteúdo das modalidades — professora (`/conteudo`)
- `GET /conteudo/conjuntos`, `GET /conteudo/conjuntos/:id` (com gabarito), `PATCH /conteudo/conjuntos/:id/status`.
- `GET /conteudo/redacoes`, `PATCH /conteudo/redacoes/:id/status`.

### Edição do conteúdo da trilha — professora (`/conteudo`)
- `POST /conteudo/modulos` `{ nivelId, titulo, tema, descricao, canDos[1–10], gramatica, vocabulario, funcao, pronuncia? }` → 201 (rascunho, no fim do nível). `GET`/`PUT`/`DELETE /conteudo/modulos/:id` (o PUT não muda status nem ordem).
- `POST /conteudo/modulos/:id/licoes` `{ titulo, objetivo, minutosEstimados }` → 201 lição em rascunho, sem exercícios. `DELETE /conteudo/licoes/:id`.
- Excluir: 409 se publicado ou se algum aluno tem progresso, nota, revisão ou tentativa de teste ligada a ele.
- `GET /conteudo/modulos/:id/teste` agora traz `modulo.status`, `problemas` (o que falta para publicar) e `tentativasAbertas`. `PUT /conteudo/modulos/:id/teste` `{ itens }` salva o teste inteiro (com `id` atualiza, sem cria, o que faltar apaga; sem `dictation`); 409 se o módulo está publicado e o teste ficaria incompleto.
- Publicar (`PATCH .../status`): 409 para lição sem item de mini-quiz e para módulo com teste incompleto (2 formas × 15 itens × 3 habilidades) ou, com `incluirLicoes`, lições sem mini-quiz.
