import { chaveParaBytes } from "./notificacoes";

describe("chaveParaBytes", () => {
  it("decodes a base64url VAPID key without padding", () => {
    // "hello?" em base64url, sem "=": aGVsbG8_
    expect(Array.from(chaveParaBytes("aGVsbG8_"))).toEqual([104, 101, 108, 108, 111, 63]);
  });

  it("restores the padding the browser needs", () => {
    expect(Array.from(chaveParaBytes("YQ"))).toEqual([97]);
  });
});
