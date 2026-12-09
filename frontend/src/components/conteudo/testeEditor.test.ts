import fs from "node:fs";
import path from "node:path";
import type { Habilidade } from "@/lib/curso";
import {
  duplicarItens,
  itemTesteVazio,
  problemasDoTeste,
  testeParaForm,
  testeParaPayload,
  type TesteEdicao,
} from "./testeEditor";
import type { ItemTesteCompleto } from "./tipos";

type ItemArquivo = Omit<ItemTesteCompleto, "id" | "ordem">;

function testeDoArquivo(): TesteEdicao {
  const arquivo = path.join(__dirname, "../../../../backend/prisma/conteudo/a1/m01.json");
  const json = JSON.parse(fs.readFileSync(arquivo, "utf8")) as { teste: { itens: ItemArquivo[] } };
  const formas = new Map<number, ItemTesteCompleto[]>();
  json.teste.itens.forEach((item, i) => {
    const lista = formas.get(item.forma) ?? [];
    lista.push({ ...item, id: i + 1, ordem: lista.length + 1 });
    formas.set(item.forma, lista);
  });
  return {
    modulo: { id: 1, slug: "a1-m01", titulo: "M01", status: "publicado" },
    formas: [...formas].map(([forma, itens]) => ({ forma, itens })),
    problemas: [],
    tentativasAbertas: 0,
  };
}

describe("editor do teste de módulo", () => {
  it("ida e volta: o payload mantém ids, ordem, forma, habilidade e gabarito, sem etapa nem tags", () => {
    const teste = testeDoArquivo();
    const originais = teste.formas.flatMap((f) => f.itens);
    const { itens } = testeParaPayload(testeParaForm(teste));
    expect(itens).toHaveLength(originais.length);
    itens.forEach((p, i) => {
      const o = originais[i];
      expect(p).not.toHaveProperty("etapa");
      expect(p).not.toHaveProperty("tagsErro");
      expect(p).toMatchObject({ id: o.id, forma: o.forma, habilidade: o.habilidade, tipo: o.tipo, enunciado: o.enunciado });
      // match e sequence são embaralhados de forma estável pelo editor; os demais voltam iguais
      if (o.tipo !== "match" && o.tipo !== "sequence") {
        expect(p.conteudo).toEqual(o.conteudo);
        expect(p.gabarito).toEqual(o.gabarito);
      }
    });
    expect(problemasDoTeste(testeParaForm(teste).itens)).toEqual([]);
  });

  it("aponta o que falta para publicar, com as mesmas mensagens do backend", () => {
    expect(problemasDoTeste([])).toEqual(["O teste precisa de pelo menos 2 formas (versões paralelas); tem 0."]);
    const habilidades: Habilidade[] = ["gramatica_vocabulario", "leitura"];
    const itens = habilidades.map((h) => itemTesteVazio(1, h, "mcq"));
    expect(problemasDoTeste(itens)).toEqual([
      "O teste precisa de pelo menos 2 formas (versões paralelas); tem 1.",
      "Forma 1: 2 itens (mínimo 15).",
      "Forma 1: falta escrita.",
    ]);
  });

  it("duplicar forma copia os itens sem id", () => {
    const form = testeParaForm(testeDoArquivo());
    const copia = duplicarItens(form.itens, 1, 3);
    expect(copia.length).toBe(form.itens.filter((i) => i.forma === 1).length);
    expect(copia.every((i) => i.forma === 3 && i.id === undefined)).toBe(true);
    expect(new Set(copia.map((i) => i.chave)).size).toBe(copia.length);
  });
});
