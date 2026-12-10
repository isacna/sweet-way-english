import { redirect } from "next/navigation";

// Endereço antigo: as modalidades agora são itens do submenu Conteúdo
export default function Page() {
  redirect("/professor/conteudo/teste-de-nivel");
}
