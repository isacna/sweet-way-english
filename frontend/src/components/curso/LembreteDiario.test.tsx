import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ConfigNotificacoes, SuporteNotificacoes } from "@/lib/notificacoes";
import { LembreteDiario } from "./LembreteDiario";

const mock = {
  lerConfigNotificacoes: jest.fn<Promise<ConfigNotificacoes | null>, []>(),
  inscricaoDesteAparelho: jest.fn<Promise<object | null>, []>(),
  suporteNotificacoes: jest.fn<SuporteNotificacoes, []>(),
  ativarNesteAparelho: jest.fn(),
  desativarNesteAparelho: jest.fn(),
  salvarHoraLembrete: jest.fn(),
  enviarNotificacaoTeste: jest.fn(),
};
jest.mock("@/lib/notificacoes", () => ({
  lerConfigNotificacoes: () => mock.lerConfigNotificacoes(),
  inscricaoDesteAparelho: () => mock.inscricaoDesteAparelho(),
  suporteNotificacoes: () => mock.suporteNotificacoes(),
  ativarNesteAparelho: (c: string) => mock.ativarNesteAparelho(c),
  desativarNesteAparelho: () => mock.desativarNesteAparelho(),
  salvarHoraLembrete: (h: number | null) => mock.salvarHoraLembrete(h),
  enviarNotificacaoTeste: () => mock.enviarNotificacaoTeste(),
}));

const cfg = (o: Partial<ConfigNotificacoes> = {}): ConfigNotificacoes => ({
  disponivel: true,
  chavePublica: "chave",
  hora: null,
  aparelhos: 0,
  ...o,
});

function preparar(c: ConfigNotificacoes | null, suporte: SuporteNotificacoes = "ok", inscrito = false) {
  mock.lerConfigNotificacoes.mockResolvedValue(c);
  mock.inscricaoDesteAparelho.mockResolvedValue(inscrito ? { endpoint: "x" } : null);
  mock.suporteNotificacoes.mockReturnValue(suporte);
}

beforeEach(() => jest.clearAllMocks());

describe("LembreteDiario", () => {
  it("renders nothing when the server has no push keys", async () => {
    preparar(cfg({ disponivel: false }));
    const { container } = render(<LembreteDiario />);
    await waitFor(() => expect(mock.suporteNotificacoes).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("offers to turn it on, with the hour in Brasília time (19h by default)", async () => {
    preparar(cfg());
    render(<LembreteDiario />);
    expect(await screen.findByRole("button", { name: /Ativar lembrete/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Horário (Brasília)")).toHaveValue("19");
    expect(screen.queryByText(/outro aparelho/)).not.toBeInTheDocument();
  });

  it("turns it on: permission + subscription, then saves the hour", async () => {
    preparar(cfg());
    mock.ativarNesteAparelho.mockResolvedValue("ok");
    mock.salvarHoraLembrete.mockResolvedValue(true);
    render(<LembreteDiario />);
    fireEvent.change(await screen.findByLabelText("Horário (Brasília)"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: /Ativar lembrete/ }));
    expect(await screen.findByText(/Todo dia às 8h/)).toBeInTheDocument();
    expect(mock.ativarNesteAparelho).toHaveBeenCalledWith("chave");
    expect(mock.salvarHoraLembrete).toHaveBeenCalledWith(8);
    expect(screen.getByRole("button", { name: /Enviar teste/ })).toBeInTheDocument();
  });

  it("explains when the permission is refused", async () => {
    preparar(cfg());
    mock.ativarNesteAparelho.mockResolvedValue("negado");
    render(<LembreteDiario />);
    fireEvent.click(await screen.findByRole("button", { name: /Ativar lembrete/ }));
    expect(await screen.findByText(/Sem a permissão/)).toBeInTheDocument();
    expect(mock.salvarHoraLembrete).not.toHaveBeenCalled();
  });

  it("shows it on, with test and off buttons, when this device is subscribed", async () => {
    preparar(cfg({ hora: 20, aparelhos: 1 }), "ok", true);
    render(<LembreteDiario />);
    expect(await screen.findByText(/Ligado: todo dia às 20h/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desligar" })).toBeInTheDocument();
  });

  it("says it is on in another device only when there is one", async () => {
    preparar(cfg({ hora: 20, aparelhos: 1 }));
    render(<LembreteDiario />);
    expect(await screen.findByText(/ligado às 20h em outro aparelho/)).toBeInTheDocument();
  });

  it("after logging out on this phone (hour saved, no device) it just offers to turn it on again", async () => {
    preparar(cfg({ hora: 20, aparelhos: 0 }));
    render(<LembreteDiario />);
    expect(await screen.findByRole("button", { name: /Ativar lembrete/ })).toBeInTheDocument();
    expect(screen.queryByText(/outro aparelho/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Horário (Brasília)")).toHaveValue("20");
  });

  it("teaches iPhone users to add the site to the home screen first", async () => {
    preparar(cfg(), "ios-sem-app");
    render(<LembreteDiario />);
    expect(await screen.findByText(/Adicionar à Tela de Início/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ativar lembrete/ })).not.toBeInTheDocument();
  });

  it("explains how to unblock notifications", async () => {
    preparar(cfg(), "bloqueado");
    render(<LembreteDiario />);
    expect(await screen.findByText(/bloqueadas para este site/)).toBeInTheDocument();
  });
});
