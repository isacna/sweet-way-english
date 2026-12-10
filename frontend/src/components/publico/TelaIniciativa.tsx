"use client";

import Link from "next/link";
import { useCadastroAberto } from "@/lib/configuracao";
import { MarcaInicio } from "./TelaIncentivo";
import s from "./TelasInicio.module.css";

// Texto da escola sobre a iniciativa. Rascunho aprovado para publicar em 10/12/2026: revise e ajuste à vontade.
const PILARES = [
  {
    icone: "PT",
    titulo: "Explicação em português",
    texto: "Gramática explicada passo a passo, com exemplos e prática logo em seguida.",
  },
  {
    icone: "♪",
    titulo: "Inglês americano com áudio",
    texto: "Frases para ouvir, repetir e escrever, do primeiro “hello” ao intermediário.",
  },
  {
    icone: "✓",
    titulo: "Uma professora acompanhando",
    texto: "Ela vê o seu progresso e corrige as suas redações.",
  },
];

/** Tela 3 da home: sobre a iniciativa. */
export function TelaIniciativa() {
  const cadastroAberto = useCadastroAberto() !== false;
  return (
    <div className={`${s.fundo} ${s.fundoIniciativa}`}>
      <div className={s.miolo}>
        <MarcaInicio />
        <div className={s.corpoIniciativa}>
          <div className={s.texto}>
            <p className={s.eyebrow}>Sobre a iniciativa</p>
            <h2 className={s.titulo}>Por que criamos o Sweet Way</h2>
            <p>
              Muita gente começa a estudar inglês e para no meio: o material é todo em inglês, ninguém corrige e fica difícil
              saber se está melhorando.
            </p>
            <p>
              No Sweet Way você estuda no seu horário, com explicações em português, e tem uma professora de verdade
              acompanhando o seu progresso e corrigindo o que você escreve.
            </p>
          </div>
          <div className={s.colunaPilares}>
            <ul className={s.pilares}>
              {PILARES.map((p) => (
                <li key={p.titulo}>
                  <span className={s.icone} aria-hidden>
                    {p.icone}
                  </span>
                  <div>
                    <strong>{p.titulo}</strong>
                    <span>{p.texto}</span>
                  </div>
                </li>
              ))}
            </ul>
            <p className={s.oferta}>
              <b>Também no site:</b> teste de nível grátis, práticas curtas, simulados A1 e A2 e certificado ao concluir cada
              nível.
            </p>
            <div className={s.acoes}>
              {cadastroAberto ? (
                <Link href="/cadastro" className={s.primario}>
                  Começar o curso A1
                </Link>
              ) : (
                <Link href="/login" className={s.primario}>
                  Entrar
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
