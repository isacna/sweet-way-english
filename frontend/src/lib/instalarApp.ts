// Regras do convite para instalar o site como app (components/InstalarApp.tsx), separadas da tela para ter teste.

/** Quem tocou em "Agora não" não vê o convite de novo por este tempo. */
export const DIAS_SEM_CONVITE = 30;
export const CHAVE_DISPENSADO = "sw-instalar-app-dispensado-em";

/**
 * iPhone/iPad: o iOS não tem `beforeinstallprompt`; a instalação é sempre manual, pelo menu Compartilhar.
 * O iPadOS se apresenta como Mac, então um "Macintosh" com tela de toque também conta.
 */
export function ehIOS(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

/** O convite foi dispensado há menos de DIAS_SEM_CONVITE dias? Valor ausente ou estranho = não. */
export function dispensadoRecentemente(valorGuardado: string | null, agora: number): boolean {
  const em = Number(valorGuardado);
  if (!valorGuardado || !Number.isFinite(em) || em <= 0) return false;
  return agora - em < DIAS_SEM_CONVITE * 24 * 60 * 60 * 1000;
}

/** Que convite mostrar: o botão do navegador (Android), o passo a passo (iPhone) ou nenhum. */
export function tipoConvite(c: {
  instalado: boolean;
  dispensado: boolean;
  ios: boolean;
  eventoInstalacao: boolean;
}): "android" | "ios" | null {
  if (c.instalado || c.dispensado) return null;
  if (c.eventoInstalacao) return "android";
  if (c.ios) return "ios";
  return null;
}
