import type { Metadata } from "next";

// A página é um componente de cliente e não pode exportar metadata: ela fica aqui.
// Fora da busca: a tela não tem conteúdo para quem procura. Alunos e professores entram pela mesma tela.
export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false, follow: true },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
