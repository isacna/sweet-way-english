"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Send, Share } from "lucide-react";
import { classeBotao, classeCampo, Mensagem } from "@/components/painel/ui";
import {
  ativarNesteAparelho,
  desativarNesteAparelho,
  enviarNotificacaoTeste,
  inscricaoDesteAparelho,
  lerConfigNotificacoes,
  salvarHoraLembrete,
  suporteNotificacoes,
  type ConfigNotificacoes,
  type SuporteNotificacoes,
} from "@/lib/notificacoes";

// Horas oferecidas (o backend aceita de 6 a 23, no fuso de Brasília)
const HORAS = Array.from({ length: 18 }, (_, i) => i + 6);
const HORA_PADRAO = 19;

type Aviso = { tom: "sucesso" | "erro" | "info"; texto: string } | null;

/**
 * Cartão "Lembrete diário" do painel do aluno: liga a notificação neste aparelho e escolhe a hora. O lembrete só
 * chega nos dias em que o aluno ainda não estudou. Some quando a escola não configurou as notificações.
 */
export function LembreteDiario() {
  const [cfg, setCfg] = useState<ConfigNotificacoes | null>(null);
  const [suporte, setSuporte] = useState<SuporteNotificacoes | null>(null);
  const [nesteAparelho, setNesteAparelho] = useState(false);
  const [hora, setHora] = useState(HORA_PADRAO);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const [c, inscricao] = await Promise.all([lerConfigNotificacoes(), inscricaoDesteAparelho()]);
      if (cancelado) return;
      setSuporte(suporteNotificacoes());
      setNesteAparelho(inscricao !== null);
      if (c) {
        setCfg(c);
        setHora(c.hora ?? HORA_PADRAO);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  if (!cfg?.disponivel || !suporte) return null;

  const ligado = cfg.hora !== null && nesteAparelho;

  async function ativar() {
    if (!cfg?.chavePublica) return;
    setOcupado(true);
    setAviso(null);
    const r = await ativarNesteAparelho(cfg.chavePublica);
    if (r === "negado") {
      setSuporte(suporteNotificacoes());
      setAviso({ tom: "erro", texto: "Sem a permissão de notificações não dá para mandar o lembrete." });
    } else if (r === "erro" || !(await salvarHoraLembrete(hora))) {
      setAviso({ tom: "erro", texto: "Não foi possível ativar agora. Tente de novo em instantes." });
    } else {
      setNesteAparelho(true);
      setCfg({ ...cfg, hora });
      setAviso({ tom: "sucesso", texto: `Pronto! Todo dia às ${hora}h, se você ainda não tiver estudado.` });
    }
    setOcupado(false);
  }

  async function trocarHora(nova: number) {
    setHora(nova);
    if (!ligado || !cfg) return;
    setAviso(null);
    if (await salvarHoraLembrete(nova)) {
      setCfg({ ...cfg, hora: nova });
      setAviso({ tom: "sucesso", texto: `Lembrete mudado para as ${nova}h.` });
    } else {
      setHora(cfg.hora ?? HORA_PADRAO);
      setAviso({ tom: "erro", texto: "Não foi possível mudar a hora. Tente de novo." });
    }
  }

  async function testar() {
    setOcupado(true);
    setAviso(null);
    const r = await enviarNotificacaoTeste();
    setAviso(
      r.ok
        ? { tom: "info", texto: "Teste enviado. A notificação deve aparecer em alguns segundos." }
        : { tom: "erro", texto: r.erro ?? "Não foi possível enviar o teste." },
    );
    setOcupado(false);
  }

  async function desligar() {
    if (!cfg) return;
    setOcupado(true);
    setAviso(null);
    const ok = await salvarHoraLembrete(null);
    await desativarNesteAparelho();
    setNesteAparelho(false);
    if (ok) {
      setCfg({ ...cfg, hora: null });
      setAviso({ tom: "info", texto: "Lembrete desligado." });
    } else {
      setAviso({ tom: "erro", texto: "Não foi possível desligar. Tente de novo." });
    }
    setOcupado(false);
  }

  const seletorHora = (
    <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
      <span className="font-medium">Horário (Brasília)</span>
      <select
        id="lembrete-hora"
        value={hora}
        disabled={ocupado}
        onChange={(e) => void trocarHora(Number(e.target.value))}
        className={`${classeCampo} w-auto min-w-[6.5rem]`}
      >
        {HORAS.map((h) => (
          <option key={h} value={h}>
            {h}:00
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section aria-labelledby="lembrete-titulo" className="card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ligado ? "bg-grape-soft text-grape" : "bg-gray-100 text-ink-soft"}`}
        >
          {ligado ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="lembrete-titulo" className="text-base font-semibold text-ink">
            Lembrete diário
          </h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            {ligado
              ? `Ligado: todo dia às ${cfg.hora}h, só se você ainda não tiver estudado.`
              : "Uma notificação no horário que você escolher, nos dias em que ainda não estudou."}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {suporte === "ios-sem-app" ? (
          <div className="text-sm text-ink-soft">
            <p>No iPhone, o lembrete chega quando o Sweet Way está na tela de início:</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>
                Toque em <Share aria-hidden className="inline h-4 w-4 align-[-3px] text-[#4ea1ff]" />{" "}
                <b className="font-semibold text-ink">Compartilhar</b> no Safari
              </li>
              <li>
                Escolha <b className="font-semibold text-ink">Adicionar à Tela de Início</b>
              </li>
              <li>Abra o Sweet Way pelo ícone novo e ative o lembrete aqui</li>
            </ol>
          </div>
        ) : suporte === "sem-suporte" ? (
          <p className="text-sm text-ink-soft">
            Este navegador não recebe notificações. No celular, use o Chrome no Android ou o site instalado no iPhone.
          </p>
        ) : suporte === "bloqueado" ? (
          <p className="text-sm text-ink-soft">
            As notificações estão bloqueadas para este site. Libere nas configurações do navegador (no ícone ao lado do
            endereço → Notificações → Permitir) e recarregue a página.
          </p>
        ) : ligado ? (
          <div className="flex flex-wrap items-center gap-3">
            {seletorHora}
            <button type="button" onClick={testar} disabled={ocupado} className={classeBotao("secundario")}>
              <Send aria-hidden className="h-4 w-4" />
              Enviar teste
            </button>
            <button type="button" onClick={desligar} disabled={ocupado} className={classeBotao("fantasma")}>
              Desligar
            </button>
          </div>
        ) : (
          <>
            {/* Hora salva mas nenhum aparelho inscrito (ex.: saiu da conta neste celular): é só ativar de novo */}
            {cfg.hora !== null && cfg.aparelhos > 0 && (
              <p className="text-sm text-ink-soft">
                Seu lembrete está ligado às {cfg.hora}h em outro aparelho. Ative também neste para receber aqui.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {seletorHora}
              <button type="button" onClick={ativar} disabled={ocupado} className={classeBotao("primario")}>
                <Bell aria-hidden className="h-4 w-4" />
                {ocupado ? "Ativando…" : "Ativar lembrete"}
              </button>
            </div>
          </>
        )}

        {aviso && <Mensagem tom={aviso.tom}>{aviso.texto}</Mensagem>}
      </div>
    </section>
  );
}
