import { describe, it, expect } from 'vitest';
import {
  endpointPushPermitido,
  horaLocal,
  horaValida,
  lembretePushDevido,
  mensagemLembretePush,
  type PerfilLembretePush,
} from '../../../domain/lembretePush.js';

// Brasília é UTC-3 (sem horário de verão): 22:00Z = 19:00 em Brasília
const brasilia = (dia: string, hora: number, min = 0) =>
  new Date(Date.parse(`${dia}T00:00:00Z`) + ((hora + 3) * 60 + min) * 60 * 1000);

const perfil = (o: Partial<PerfilLembretePush> = {}): PerfilLembretePush => ({
  papel: 'aluno',
  lembretePushHora: 19,
  ultimoLembretePushEm: null,
  ultimoEstudoEm: brasilia('2026-12-09', 20),
  ofensivaAtual: 1,
  ...o,
});

describe('horaLocal', () => {
  it('reads the hour in Brasília', () => {
    expect(horaLocal(new Date('2026-12-10T22:30:00Z'))).toBe(19);
    expect(horaLocal(new Date('2026-12-11T02:59:00Z'))).toBe(23);
    expect(horaLocal(new Date('2026-12-11T03:00:00Z'))).toBe(0);
  });
});

describe('horaValida', () => {
  it('accepts whole hours from 6 to 23', () => {
    expect([6, 19, 23].map(horaValida)).toEqual([true, true, true]);
    expect([5, 24, 19.5, -1].map(horaValida)).toEqual([false, false, false, false]);
  });
});

describe('lembretePushDevido', () => {
  it('sends at the chosen hour when the student has not studied today', () => {
    expect(lembretePushDevido(perfil(), brasilia('2026-12-10', 19, 2))).toBe(true);
  });

  it('waits until the chosen hour', () => {
    expect(lembretePushDevido(perfil(), brasilia('2026-12-10', 18, 55))).toBe(false);
  });

  it('still sends a little late (server restarted at that hour), but not hours later', () => {
    expect(lembretePushDevido(perfil({ lembretePushHora: 8 }), brasilia('2026-12-10', 11, 30))).toBe(true);
    expect(lembretePushDevido(perfil({ lembretePushHora: 8 }), brasilia('2026-12-10', 12, 0))).toBe(false);
  });

  it('skips a student who already studied today', () => {
    expect(lembretePushDevido(perfil({ ultimoEstudoEm: brasilia('2026-12-10', 7) }), brasilia('2026-12-10', 19))).toBe(false);
  });

  it('sends at most once a day (Brasília calendar)', () => {
    expect(
      lembretePushDevido(perfil({ ultimoLembretePushEm: brasilia('2026-12-10', 19) }), brasilia('2026-12-10', 20)),
    ).toBe(false);
    expect(
      lembretePushDevido(perfil({ ultimoLembretePushEm: brasilia('2026-12-09', 19) }), brasilia('2026-12-10', 19)),
    ).toBe(true);
  });

  it('only for students with the reminder on', () => {
    expect(lembretePushDevido(perfil({ lembretePushHora: null }), brasilia('2026-12-10', 19))).toBe(false);
    expect(lembretePushDevido(perfil({ papel: 'professor' }), brasilia('2026-12-10', 19))).toBe(false);
  });
});

describe('mensagemLembretePush', () => {
  const agora = brasilia('2026-12-10', 19);

  it('invites a student who never studied to the first lesson', () => {
    expect(mensagemLembretePush({ ultimoEstudoEm: null, ofensivaAtual: 0 }, agora).titulo).toMatch(/primeira lição/);
  });

  it('talks about the streak when it is at stake', () => {
    const m = mensagemLembretePush({ ultimoEstudoEm: brasilia('2026-12-09', 20), ofensivaAtual: 5 }, agora);
    expect(m.titulo).toContain('5 dias seguidos');
    expect(m.url).toBe('/aluno/curso');
  });

  it('uses a generic nudge when the streak is already lost', () => {
    const m = mensagemLembretePush({ ultimoEstudoEm: brasilia('2026-12-05', 20), ofensivaAtual: 5 }, agora);
    expect(m.titulo).toBe('Hora do inglês');
  });
});

describe('endpointPushPermitido', () => {
  it('accepts the browsers push services over https', () => {
    for (const url of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QGx',
      'https://wns2-bn3p.notify.windows.com/w/?token=abc',
    ]) {
      expect(endpointPushPermitido(url), url).toBe(true);
    }
  });

  it('refuses any other address (the server would POST to it)', () => {
    for (const url of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com.evil.com/x',
      'https://localhost/x',
      'https://169.254.169.254/latest',
      'https://fcm.googleapis.com:8443/x',
      'nao-e-url',
    ]) {
      expect(endpointPushPermitido(url), url).toBe(false);
    }
  });
});
