"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useCadastroAberto } from "@/lib/configuracao";
import s from "./TelasInicio.module.css";

/** Logo pequeno das telas 2 e 3 (o mesmo recorte do redemoinho da abertura). */
export function MarcaInicio() {
  return (
    <Link href="/" className={s.marca} aria-label="Sweet Way English, página inicial">
      <span className={s.marcaCirculo} aria-hidden>
        <Image src="/logo-sweet.png" alt="" width={512} height={512} sizes="96px" className={s.marcaImg} />
      </span>
      <span>Sweet Way English</span>
    </Link>
  );
}

// Uma frase que cresce com o curso. Troque à vontade: `en` é o que aparece digitando, `pt` a tradução embaixo e
// `marco` a bolinha acesa na linha (0 = Dia 1, 1 = A1, 2 = A2, 3 = B1).
const FRASES = [
  { etiqueta: "Dia 1", marco: 0, en: "Hello! My name is Ana.", pt: "Olá! Meu nome é Ana." },
  { etiqueta: "A1 · Módulo 6", marco: 1, en: "I work at a bakery near my house.", pt: "Eu trabalho numa padaria perto da minha casa." },
  {
    etiqueta: "A2 · Módulo 8",
    marco: 2,
    en: "Last year I traveled to Chile with my family.",
    pt: "No ano passado eu viajei para o Chile com a minha família.",
  },
  {
    etiqueta: "B1",
    marco: 3,
    en: "I've been studying English for a year, and now I talk to clients.",
    pt: "Estudo inglês há um ano e agora converso com clientes.",
  },
] as const;
const MARCOS = ["Dia 1", "A1", "A2", "B1"];
const PALAVRAS = ["hello", "thank you", "I can", "let's go", "good morning", "see you", "I'm ready", "nice to meet you", "why not?", "I did it"];

const ATRASO_LETRA_MS = 45;
const PAUSA_MS = 2400;
const PAUSA_FINAL_MS = 3600;

const consultaMovimento = "(prefers-reduced-motion: reduce)";
function assinarMovimento(cb: () => void) {
  const mq = window.matchMedia(consultaMovimento);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** Frase que se escreve sozinha e avança Dia 1 → A1 → A2 → B1. Com movimento reduzido, fica a última, inteira. */
function FraseQueCresce() {
  const reduzido = useSyncExternalStore(assinarMovimento, () => window.matchMedia(consultaMovimento).matches, () => false);
  // Começa com a primeira frase inteira: a tela nunca aparece vazia (nem no HTML do servidor)
  const [indice, setIndice] = useState(0);
  const [letras, setLetras] = useState<number>(FRASES[0].en.length);

  useEffect(() => {
    if (reduzido) return;
    const frase = FRASES[indice];
    if (letras < frase.en.length) {
      const t = setTimeout(() => setLetras((n) => n + 1), ATRASO_LETRA_MS);
      return () => clearTimeout(t);
    }
    const t = setTimeout(
      () => {
        setIndice((i) => (i + 1) % FRASES.length);
        setLetras(0);
      },
      indice === FRASES.length - 1 ? PAUSA_FINAL_MS : PAUSA_MS,
    );
    return () => clearTimeout(t);
  }, [indice, letras, reduzido]);

  const i = reduzido ? FRASES.length - 1 : indice;
  const frase = FRASES[i];
  const completa = reduzido || letras >= frase.en.length;
  const texto = reduzido ? frase.en : frase.en.slice(0, letras);

  return (
    <div className={s.cena}>
      <div className={s.trilha} aria-hidden>
        <span className={s.barra} style={{ width: `${(frase.marco / 3) * 75}%` }} />
        {MARCOS.map((m, j) => (
          <span key={m} className={`${s.marco} ${j < frase.marco ? s.feito : ""} ${j === frase.marco ? s.agora : ""}`}>
            <b />
            {m}
          </span>
        ))}
      </div>
      {/* Para leitor de tela, a frase muda sem ser anunciada letra por letra: ela só lê o que estiver completo */}
      <div className={s.balao}>
        <span className={s.etiqueta}>{frase.etiqueta}</span>
        <p className={s.en} lang="en">
          {texto}
          {!completa && <span className={s.cursor} aria-hidden />}
        </p>
        <p className={s.pt} style={{ opacity: completa ? 1 : 0 }}>
          {frase.pt}
        </p>
      </div>
      <div className={s.rodapeCena}>
        <span>
          Frase {i + 1} de {FRASES.length}
        </span>
        <span>inglês americano</span>
      </div>
    </div>
  );
}

/** Tela 2 da home: incentivo animado. */
export function TelaIncentivo() {
  const cadastroAberto = useCadastroAberto() !== false;
  return (
    <div className={`${s.fundo} ${s.fundoIncentivo}`}>
      <div className={s.palavras} aria-hidden>
        {PALAVRAS.map((p, i) => (
          <span
            key={p}
            lang="en"
            style={{
              left: `${(i * 37) % 80}%`,
              top: `${35 + ((i * 53) % 60)}%`,
              animationDelay: `${-i * 1.9}s`,
              fontSize: `${13 + (i % 4) * 3}px`,
            }}
          >
            {p}
          </span>
        ))}
      </div>
      <div className={s.miolo}>
        <MarcaInicio />
        <div className={s.corpoIncentivo}>
          <div>
            <p className={s.eyebrow}>Um passo de cada vez</p>
            <h2 className={s.titulo}>Sua primeira frase em inglês vira uma conversa.</h2>
            <p className={s.sub}>Dez minutos por dia já fazem diferença. Veja como as frases crescem ao longo do curso.</p>
          </div>
          <FraseQueCresce />
          <div className={s.acoes}>
            {cadastroAberto && (
              <Link href="/cadastro" className={s.primario}>
                Começar agora
              </Link>
            )}
            <Link href="/teste-de-nivel" className={cadastroAberto ? s.secundario : s.primario}>
              Descobrir meu nível
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
