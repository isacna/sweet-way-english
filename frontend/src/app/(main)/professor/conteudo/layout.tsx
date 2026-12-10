import { SubmenuConteudo } from "@/components/conteudo/SubmenuConteudo";

export default function ConteudoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl">
      <SubmenuConteudo />
      {children}
    </div>
  );
}
