import { DIAS_SEM_CONVITE, dispensadoRecentemente, ehIOS, tipoConvite } from "./instalarApp";

const DIA = 24 * 60 * 60 * 1000;

describe("ehIOS", () => {
  it("recognises iPhone and iPad user agents", () => {
    expect(ehIOS("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1", 5)).toBe(true);
    expect(ehIOS("Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)", 5)).toBe(true);
  });

  it("treats a touch Mac as an iPad, but not a desktop Mac", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15";
    expect(ehIOS(mac, 5)).toBe(true);
    expect(ehIOS(mac, 0)).toBe(false);
  });

  it("is false on Android", () => {
    expect(ehIOS("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120.0 Mobile Safari/537.36", 5)).toBe(false);
  });
});

describe("dispensadoRecentemente", () => {
  const agora = Date.UTC(2026, 11, 10);

  it(`hides the invitation for ${DIAS_SEM_CONVITE} days after "Agora não"`, () => {
    expect(dispensadoRecentemente(String(agora - 29 * DIA), agora)).toBe(true);
    expect(dispensadoRecentemente(String(agora - 31 * DIA), agora)).toBe(false);
  });

  it("ignores a missing or broken value", () => {
    expect(dispensadoRecentemente(null, agora)).toBe(false);
    expect(dispensadoRecentemente("1", agora)).toBe(false);
    expect(dispensadoRecentemente("abc", agora)).toBe(false);
  });
});

describe("tipoConvite", () => {
  const base = { instalado: false, dispensado: false, ios: false, eventoInstalacao: false };

  it("offers the browser install on Android when the browser allows it", () => {
    expect(tipoConvite({ ...base, eventoInstalacao: true })).toBe("android");
  });

  it("shows the Share → Add to Home Screen steps on iPhone", () => {
    expect(tipoConvite({ ...base, ios: true })).toBe("ios");
  });

  it("shows nothing when already installed, recently dismissed, or the browser cannot install", () => {
    expect(tipoConvite({ ...base, ios: true, instalado: true })).toBeNull();
    expect(tipoConvite({ ...base, eventoInstalacao: true, dispensado: true })).toBeNull();
    expect(tipoConvite(base)).toBeNull();
  });
});
