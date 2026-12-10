"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCaptchaSiteKey } from "@/lib/configuracao";

// Captcha Cloudflare Turnstile (login, cadastro, "esqueci a senha"). Quase sempre invisível: a Cloudflare decide se
// precisa de interação. O token vai no corpo da requisição em `captcha` e o backend confere (middlewares/captcha.ts).
// Cada token vale uma vez só: depois de uma resposta de erro, troque a `key` do componente para gerar outro.

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
  render: (el: HTMLElement, opcoes: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

let carregando: Promise<Turnstile> | null = null;

function carregarTurnstile(): Promise<Turnstile> {
  const w = window as Window & { turnstile?: Turnstile };
  if (w.turnstile) return Promise.resolve(w.turnstile);
  carregando ??= new Promise<Turnstile>((ok, erro) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (w.turnstile ? ok(w.turnstile) : erro(new Error("Turnstile indisponível")));
    s.onerror = () => {
      carregando = null;
      erro(new Error("Não foi possível carregar o captcha"));
    };
    document.head.appendChild(s);
  });
  return carregando;
}

export function Captcha({
  siteKey,
  onToken,
  onErro,
}: {
  siteKey: string;
  /** Token novo (ou "" quando venceu e precisa resolver de novo). */
  onToken: (token: string) => void;
  onErro?: (mensagem: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const tokenRef = useRef(onToken);
  const erroRef = useRef(onErro);
  useEffect(() => {
    tokenRef.current = onToken;
    erroRef.current = onErro;
  });

  useEffect(() => {
    let id: string | null = null;
    let cancelado = false;
    carregarTurnstile()
      .then((t) => {
        if (cancelado || !ref.current) return;
        id = t.render(ref.current, {
          sitekey: siteKey,
          theme: "dark",
          language: "pt-br",
          callback: (token: string) => tokenRef.current(token),
          "expired-callback": () => tokenRef.current(""),
          "error-callback": () => {
            tokenRef.current("");
            erroRef.current?.("Não foi possível verificar que você não é um robô. Recarregue a página.");
          },
        });
      })
      .catch(() => erroRef.current?.("Não foi possível carregar a verificação anti-robô. Confira a conexão."));
    return () => {
      cancelado = true;
      const w = window as Window & { turnstile?: Turnstile };
      if (id && w.turnstile) w.turnstile.remove(id);
    };
  }, [siteKey]);

  return <div ref={ref} className="min-h-[65px]" />;
}

/**
 * Estado do captcha num formulário: `pronto` libera o envio (sem captcha no servidor, sempre pronto);
 * `corpo` vai junto no JSON; `renovar()` depois de uma resposta de erro (o token já foi gasto).
 */
export function useCaptcha() {
  const siteKey = useCaptchaSiteKey();
  const [token, setToken] = useState("");
  const [chave, setChave] = useState(0);
  const renovar = useCallback(() => {
    setToken("");
    setChave((c) => c + 1);
  }, []);
  const ativo = typeof siteKey === "string" && siteKey.length > 0;
  return {
    siteKey: ativo ? siteKey : null,
    carregando: siteKey === undefined,
    pronto: siteKey === null || (ativo && token !== ""),
    corpo: ativo ? { captcha: token } : {},
    chave,
    setToken,
    renovar,
  };
}
