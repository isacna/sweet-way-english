"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "./api";

export type ConfiguracaoPublica = {
  logoUrl: string | null;
  cadastroAberto: boolean;
  /** Chave pública do captcha (Turnstile); null = captcha desligado no servidor. */
  captchaSiteKey?: string | null;
};

// Uma busca por carregamento de página: login, cadastro e a home leem o mesmo valor.
let pendente: Promise<ConfiguracaoPublica | null> | null = null;

export function buscarConfiguracao(): Promise<ConfiguracaoPublica | null> {
  pendente ??= apiFetch("/configuracoes")
    .then((r) => (r.ok ? (r.json() as Promise<ConfiguracaoPublica>) : null))
    .catch(() => null)
    .then((c) => {
      // Falhou: deixa tentar de novo na próxima tela
      if (!c) pendente = null;
      return c;
    });
  return pendente;
}

/** Depois de o admin mudar a configuração, a próxima leitura vai ao servidor. */
export function esquecerConfiguracao() {
  pendente = null;
}

/**
 * O cadastro público está aberto? `null` enquanto carrega (ou se a API não respondeu): cada tela decide o que mostrar
 * nesse meio-tempo. Quem garante a regra é o backend, que recusa o cadastro com 403 quando está fechado.
 */
export function useCadastroAberto(): boolean | null {
  const [aberto, setAberto] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelado = false;
    buscarConfiguracao().then((c) => {
      if (!cancelado && c) setAberto(c.cadastroAberto !== false);
    });
    return () => {
      cancelado = true;
    };
  }, []);
  return aberto;
}

/**
 * Chave pública do captcha: `undefined` enquanto carrega, `null` se o servidor não usa captcha (ou não respondeu).
 */
export function useCaptchaSiteKey(): string | null | undefined {
  const [chave, setChave] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelado = false;
    buscarConfiguracao().then((c) => {
      if (!cancelado) setChave(c?.captchaSiteKey ?? null);
    });
    return () => {
      cancelado = true;
    };
  }, []);
  return chave;
}
