import { describe, expect, it } from "vitest";
import { nameFromFile } from "./shrink";

describe("nombre del sticker a partir del archivo", () => {
  it("cambia los guiones bajos por espacios y saca la extensión", () => {
    expect(nameFromFile("Mono_LINYERA.png")).toBe("Mono LINYERA");
    expect(nameFromFile("Juarez_en_CULO.webp")).toBe("Juarez en CULO");
    expect(nameFromFile("MK3.gif")).toBe("MK3");
  });

  it("una sola palabra queda igual", () => {
    expect(nameFromFile("PUCHO.webp")).toBe("PUCHO");
    expect(nameFromFile("LINYERA.png")).toBe("LINYERA");
    expect(nameFromFile("¿QUÉ?.gif")).toBe("¿QUÉ?");
  });

  it("respeta mayúsculas, guiones y signos", () => {
    expect(nameFromFile("Stefa_LENGUETAZO-VACA.png")).toBe("Stefa LENGUETAZO-VACA");
    expect(nameFromFile("¿PUEDO_CAER_ASI?_II.jpg")).toBe("¿PUEDO CAER ASI? II");
    expect(nameFromFile("chicho_feo.png")).toBe("chicho feo");
  });

  it("junta guiones bajos repetidos y saca espacios de más", () => {
    expect(nameFromFile("__Mono__ABATIDO_.png")).toBe("Mono ABATIDO");
  });
});
