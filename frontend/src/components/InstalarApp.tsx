"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Share, Smartphone, X } from "lucide-react";
import { CHAVE_DISPENSADO, dispensadoRecentemente, ehIOS, tipoConvite } from "@/lib/instalarApp";

// Convite para instalar o site na tela inicial do celular (o manifesto está em app/manifest.ts).
// - Android (Chrome/Edge): o navegador dispara `beforeinstallprompt` e o botão "Instalar" abre a instalação dele.
// - iPhone/iPad: o iOS não deixa instalar por botão; o convite ensina o caminho Compartilhar → Adicionar à Tela de Início.
// Não aparece com o site já instalado (aberto como app) nem por 30 dias depois de "Agora não".
// Só em telas de celular/tablet: a partir de lg fica escondido por CSS.

/** Evento do Chrome que ainda não está nos tipos do DOM. */
type EventoInstalacao = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** Na home o convite espera um pouco, para não cobrir a abertura logo de cara. */
const ATRASO_HOME_MS = 2500;

function lerDispensado(): boolean {
  try {
    return dispensadoRecentemente(localStorage.getItem(CHAVE_DISPENSADO), Date.now());
  } catch {
    return false;
  }
}

function abertoComoApp(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
}

/**
 * `cartao`: no topo do painel do aluno (`/aluno`), dentro da página.
 * `flutuante`: na home, fixo no rodapé da tela.
 */
export function InstalarApp({ variante = "cartao" }: { variante?: "cartao" | "flutuante" }) {
  const pathname = usePathname();
  const [evento, setEvento] = useState<EventoInstalacao | null>(null);
  const [ios, setIos] = useState(false);
  // Instalado ou dispensado: só se sabe no navegador, então começa escondido (o HTML do servidor não tem convite)
  const [bloqueado, setBloqueado] = useState(true);
  const [liberado, setLiberado] = useState(variante === "cartao");

  useEffect(() => {
    const instalado = abertoComoApp();
    const t = setTimeout(() => {
      setIos(ehIOS(navigator.userAgent, navigator.maxTouchPoints ?? 0));
      setBloqueado(instalado || lerDispensado());
    }, 0);

    const aoOferecer = (e: Event) => {
      if (instalado || lerDispensado()) return; // deixa o navegador seguir com o comportamento padrão dele
      e.preventDefault();
      setEvento(e as EventoInstalacao);
    };
    const aoInstalar = () => {
      setEvento(null);
      setBloqueado(true);
    };
    window.addEventListener("beforeinstallprompt", aoOferecer);
    window.addEventListener("appinstalled", aoInstalar);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", aoOferecer);
      window.removeEventListener("appinstalled", aoInstalar);
    };
  }, []);

  useEffect(() => {
    if (variante !== "flutuante") return;
    const t = setTimeout(() => setLiberado(true), ATRASO_HOME_MS);
    return () => clearTimeout(t);
  }, [variante]);

  const tipo = tipoConvite({ instalado: false, dispensado: bloqueado, ios, eventoInstalacao: evento !== null });
  if (!tipo || !liberado) return null;
  if (variante === "cartao" && pathname !== "/aluno") return null;

  const dispensar = () => {
    try {
      localStorage.setItem(CHAVE_DISPENSADO, String(Date.now()));
    } catch {
      // sem armazenamento (modo privado): some só nesta visita
    }
    setEvento(null);
    setBloqueado(true);
  };

  const instalar = async () => {
    if (!evento) return;
    try {
      await evento.prompt();
      await evento.userChoice;
    } catch {
      // o evento só pode ser usado uma vez; se falhar, apenas some
    }
    // Aceitando ou não, o evento já foi gasto: o navegador dispara outro se a pessoa puder instalar depois
    setEvento(null);
  };

  const titulo = tipo === "ios" ? "Use o Sweet Way como app" : "Instalar o Sweet Way";
  const texto =
    tipo === "ios" ? "Adicione o site à tela de início do iPhone." : "Abra o curso direto da tela inicial, como um app.";

  if (variante === "flutuante") {
    return (
      <section
        aria-label={titulo}
        className="fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden"
      >
        <div className="mx-auto max-w-md rounded-[20px] bg-[rgba(24,24,28,0.95)] p-3.5 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1),0_20px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7448f0] text-white shadow-md"
            >
              <Smartphone className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">{titulo}</p>
              <p className="text-[13px] leading-snug text-white/70">{texto}</p>
            </div>
          </div>
          {tipo === "ios" && <PassosIOS claro />}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={dispensar}
              className="min-h-[44px] flex-1 rounded-[14px] bg-[rgba(41,41,43,0.9)] text-[14.5px] font-semibold text-white shadow-[inset_0_0_0_1px_rgba(214,228,255,0.14)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f8b285]"
            >
              {tipo === "ios" ? "Entendi" : "Agora não"}
            </button>
            {tipo === "android" && (
              <button
                type="button"
                onClick={instalar}
                className="min-h-[44px] flex-1 rounded-[14px] bg-[linear-gradient(163deg,#8a63f6,#7448f0_50%,#6236dc)] text-[14.5px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f8b285]"
              >
                Instalar
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label={titulo} className="card mb-5 p-3 pl-4 lg:hidden">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-grape-soft text-grape"
        >
          <Smartphone className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{titulo}</p>
          <p className="text-sm text-ink-soft">{texto}</p>
        </div>
        {tipo === "android" && (
          <button
            type="button"
            onClick={instalar}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl bg-grape px-4 text-sm font-semibold text-white transition-colors hover:bg-grape-strong focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-grape-bright"
          >
            Instalar
          </button>
        )}
        <button
          type="button"
          onClick={dispensar}
          aria-label="Agora não"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-soft transition-colors hover:text-ink focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-grape-bright"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {tipo === "ios" && <PassosIOS />}
    </section>
  );
}

/** Passo a passo do iOS (Safari e os outros navegadores do iPhone têm o mesmo menu Compartilhar). */
function PassosIOS({ claro = false }: { claro?: boolean }) {
  const cor = claro ? "text-white/75" : "text-ink-soft";
  const forte = claro ? "text-white" : "text-ink";
  const numero = claro ? "bg-[rgba(116,72,240,0.5)] text-white" : "bg-grape-soft text-grape";
  return (
    <ol className={`mt-3 grid gap-2 text-sm ${cor}`}>
      <li className="flex items-center gap-2.5">
        <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${numero}`}>
          1
        </span>
        <span>
          Toque em <Share aria-hidden className="inline h-4 w-4 align-[-3px] text-[#4ea1ff]" />{" "}
          <b className={`font-semibold ${forte}`}>Compartilhar</b>
        </span>
      </li>
      <li className="flex items-center gap-2.5">
        <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${numero}`}>
          2
        </span>
        <span>
          Escolha <b className={`font-semibold ${forte}`}>Adicionar à Tela de Início</b>
        </span>
      </li>
    </ol>
  );
}
