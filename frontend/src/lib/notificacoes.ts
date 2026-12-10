"use client";

// Lembrete diário por notificação (Web Push), do lado do navegador: suporte, permissão, service worker
// (public/sw.js, só notificações) e a inscrição deste aparelho no backend. Contrato em docs/api-curso.md.

import { apiFetch } from "./api";
import { ehIOS } from "./instalarApp";

export type ConfigNotificacoes = {
  disponivel: boolean;
  chavePublica: string | null;
  hora: number | null;
  aparelhos: number;
};

/** O que este navegador permite. `ios-sem-app`: iPhone/iPad no navegador; só recebe com o site na tela de início. */
export type SuporteNotificacoes = "ok" | "sem-suporte" | "ios-sem-app" | "bloqueado";

export function suporteNotificacoes(): SuporteNotificacoes {
  if (typeof window === "undefined") return "sem-suporte";
  const nav = navigator as Navigator & { standalone?: boolean };
  const instalado = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
  const temApi = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (ehIOS(navigator.userAgent, navigator.maxTouchPoints ?? 0) && !instalado) return "ios-sem-app";
  if (!temApi) return "sem-suporte";
  if (Notification.permission === "denied") return "bloqueado";
  return "ok";
}

/** Chave VAPID (base64url) no formato que o PushManager pede. */
export function chaveParaBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const preenchido = base64url + "=".repeat((4 - (base64url.length % 4)) % 4);
  const bin = atob(preenchido.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function lerConfigNotificacoes(): Promise<ConfigNotificacoes | null> {
  const res = await apiFetch("/curso/notificacoes").catch(() => null);
  return res?.ok ? ((await res.json()) as ConfigNotificacoes) : null;
}

/** A inscrição deste navegador, se houver (sem registrar o service worker à toa). */
export async function inscricaoDesteAparelho(): Promise<PushSubscription | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
  return (await reg?.pushManager.getSubscription().catch(() => null)) ?? null;
}

function mesmaChave(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Liga as notificações neste aparelho: pede a permissão (precisa ser chamado num clique: o iOS exige), registra o
 * service worker, inscreve no serviço de push do navegador e manda a inscrição ao backend.
 */
export async function ativarNesteAparelho(chavePublica: string): Promise<"ok" | "negado" | "erro"> {
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") return "negado";
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    const chave = chaveParaBytes(chavePublica);
    let inscricao = await reg.pushManager.getSubscription();
    // Inscrição feita com outra chave (as chaves do servidor mudaram): refaz
    const chaveAtual = inscricao?.options.applicationServerKey;
    if (inscricao && chaveAtual && !mesmaChave(new Uint8Array(chaveAtual), chave)) {
      await inscricao.unsubscribe();
      inscricao = null;
    }
    inscricao ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
    const res = await apiFetch("/curso/notificacoes/inscricao", {
      method: "PUT",
      body: JSON.stringify({ inscricao: inscricao.toJSON() }),
    });
    return res.ok ? "ok" : "erro";
  } catch {
    return "erro";
  }
}

/** Este aparelho deixa de receber: apaga no backend e cancela no navegador. Nunca lança erro. */
export async function desativarNesteAparelho(): Promise<void> {
  const inscricao = await inscricaoDesteAparelho();
  if (!inscricao) return;
  await apiFetch("/curso/notificacoes/inscricao", {
    method: "DELETE",
    body: JSON.stringify({ endpoint: inscricao.endpoint }),
  }).catch(() => null);
  await inscricao.unsubscribe().catch(() => false);
}

export async function salvarHoraLembrete(hora: number | null): Promise<boolean> {
  const res = await apiFetch("/curso/notificacoes", { method: "PATCH", body: JSON.stringify({ hora }) }).catch(
    () => null,
  );
  return Boolean(res?.ok);
}

export async function enviarNotificacaoTeste(): Promise<{ ok: boolean; erro?: string }> {
  const res = await apiFetch("/curso/notificacoes/teste", { method: "POST" }).catch(() => null);
  if (res?.ok) return { ok: true };
  const dados = await res?.json().catch(() => ({}));
  return { ok: false, erro: typeof dados?.error === "string" ? dados.error : "Não foi possível enviar o teste." };
}
