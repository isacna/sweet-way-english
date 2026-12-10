import { modulosAntesDoPontoPartida, type ModuloTrilha, type Trilha } from "./curso";

const modulo = (id: number) => ({ id }) as ModuloTrilha;
const trilha = (pontoPartidaModuloId: number | null | undefined): Trilha =>
  ({
    perfil: {} as Trilha["perfil"],
    niveis: [
      { id: 1, codigo: "A1", nome: "A1", descricao: null, modulos: [modulo(1), modulo(2), modulo(3)] },
      { id: 2, codigo: "A2", nome: "A2", descricao: null, modulos: [modulo(11), modulo(12)] },
    ],
    pontoPartidaModuloId,
  }) as Trilha;

describe("modulosAntesDoPontoPartida", () => {
  it("takes every module before the starting point, across levels", () => {
    expect([...modulosAntesDoPontoPartida(trilha(12))]).toEqual([1, 2, 3, 11]);
  });

  it("is empty without a starting point, at the first module, or with an unknown one", () => {
    expect(modulosAntesDoPontoPartida(trilha(null)).size).toBe(0);
    expect(modulosAntesDoPontoPartida(trilha(undefined)).size).toBe(0);
    expect(modulosAntesDoPontoPartida(trilha(1)).size).toBe(0);
    expect(modulosAntesDoPontoPartida(trilha(99)).size).toBe(0);
  });
});
