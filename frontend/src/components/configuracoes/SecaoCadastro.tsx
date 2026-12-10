"use client";

import { useEffect, useState } from "react";
import { CaixaMarcar, erroDaApi, RegiaoAoVivo, Secao } from "@/components/painel/ui";
import { apiFetch } from "@/lib/api";
import { esquecerConfiguracao } from "@/lib/configuracao";

type Msg = { tom: "erro" | "sucesso"; texto: string } | null;

/** Cadastro público de alunos (admin): aberto, qualquer pessoa cria a conta em /cadastro; fechado, só a escola cria. */
export function SecaoCadastro() {
  const [aberto, setAberto] = useState<boolean | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const res = await apiFetch("/configuracoes").catch(() => null);
      if (cancelado || !res?.ok) return;
      const d = await res.json();
      setAberto(d.cadastroAberto !== false);
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  async function trocar(novo: boolean) {
    const anterior = aberto;
    setAberto(novo);
    setMsg(null);
    setSalvando(true);
    const res = await apiFetch("/configuracoes", {
      method: "PATCH",
      body: JSON.stringify({ cadastroAberto: novo }),
    }).catch(() => null);
    setSalvando(false);
    if (!res?.ok) {
      setAberto(anterior);
      setMsg({ tom: "erro", texto: await erroDaApi(res, "Não foi possível salvar.") });
      return;
    }
    esquecerConfiguracao();
    setMsg({
      tom: "sucesso",
      texto: novo
        ? "Cadastro aberto: o botão “Criar conta” voltou ao site."
        : "Cadastro fechado: o site não mostra mais “Criar conta”. Quem já tem conta continua entrando.",
    });
  }

  return (
    <Secao
      id="cadastro"
      titulo="Cadastro de alunos"
      descricao="Decide se qualquer pessoa pode criar uma conta de aluno pelo site."
    >
      {aberto === null ? (
        <p className="text-sm text-ink-soft">Carregando…</p>
      ) : (
        <div className="space-y-3">
          <fieldset disabled={salvando}>
            <CaixaMarcar id="cfg-cadastro-aberto" checked={aberto} onChange={trocar}>
              <span className="font-medium">Permitir “Criar conta” no site</span>
              <span className="mt-0.5 block text-ink-soft">
                Desmarcado, a página de cadastro e os botões “Criar conta” somem. Os professores continuam cadastrando
                alunos pela tela Alunos.
              </span>
            </CaixaMarcar>
          </fieldset>
          <RegiaoAoVivo mensagem={msg} />
        </div>
      )}
    </Secao>
  );
}
