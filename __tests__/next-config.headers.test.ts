/**
 * @jest-environment node
 */
import nextConfig from "../next.config";

describe("next.config security headers", () => {
  async function getGlobalHeaders(): Promise<Record<string, string>> {
    if (typeof nextConfig.headers !== "function") {
      throw new Error("next.config.ts debe exportar una función headers()");
    }
    const rules = await nextConfig.headers();
    const global = rules.find((rule) => rule.source === "/:path*");
    if (!global) throw new Error("falta la regla de headers para /:path*");
    return Object.fromEntries(global.headers.map(({ key, value }) => [key, value]));
  }

  it("bloquea que la app se embeba en iframes (clickjacking)", async () => {
    const headers = await getGlobalHeaders();
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });

  it("manda los headers de endurecimiento básicos", async () => {
    const headers = await getGlobalHeaders();
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
    expect(headers["Permissions-Policy"]).toBeDefined();
  });

  it("no restringe la carga de scripts/estilos (la CSP completa con nonces es un paso aparte)", async () => {
    const headers = await getGlobalHeaders();
    expect(headers["Content-Security-Policy"]).not.toMatch(/script-src|style-src|default-src/);
  });
});
