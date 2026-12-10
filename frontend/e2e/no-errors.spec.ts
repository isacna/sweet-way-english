import { test, expect, type Page } from "@playwright/test";

// Public pages that load without authentication
const PUBLIC_PAGES = [
  { path: "/", name: "Home" },
  { path: "/cadastro", name: "Cadastro" },
  { path: "/login", name: "Login" },
  { path: "/esqueci-senha", name: "Esqueci minha senha" },
  { path: "/redefinir-senha?token=abc", name: "Redefinir senha" },
];

// Only capture actual errors — warnings are common in Next.js dev mode
const CONSOLE_ERROR_TYPES = ["error"];

// Network responses that indicate a broken page
const FAILING_STATUS_CODES = [500, 502, 503, 504];

// Este spec sobe só o frontend, sem backend. Home, login e cadastro leem `GET /api/configuracoes` (logo e cadastro
// aberto): a rota é simulada aqui para o teste olhar só os erros da própria página.
async function simularConfiguracao(page: Page, cadastroAberto = true) {
  await page.route("**/api/configuracoes", (route) => route.fulfill({ json: { logoUrl: null, cadastroAberto } }));
}

test.beforeEach(async ({ page }) => {
  await simularConfiguracao(page);
});

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const networkErrors: string[] = [];

  page.on("console", (msg) => {
    if (CONSOLE_ERROR_TYPES.includes(msg.type())) {
      // Ignore expected Next.js dev overlay noise
      const text = msg.text();
      if (text.includes("Download the React DevTools")) return;
      if (text.includes("ReactDOM.render is no longer supported")) return;
      consoleErrors.push(`[${msg.type()}] ${text}`);
    }
  });

  page.on("response", (response) => {
    if (
      FAILING_STATUS_CODES.includes(response.status()) &&
      !response.url().includes("/_next/")
    ) {
      networkErrors.push(`${response.status()} ${response.url()}`);
    }
  });

  page.on("pageerror", (err) => {
    consoleErrors.push(`[pageerror] ${err.message}`);
  });

  return { consoleErrors, networkErrors };
}

for (const { path, name } of PUBLIC_PAGES) {
  test(`"${name}" loads without console errors`, async ({ page }) => {
    const { consoleErrors } = collectErrors(page);

    await page.goto(path);
    await page.waitForLoadState("networkidle");

    expect(consoleErrors, `Console errors on ${path}:\n${consoleErrors.join("\n")}`).toHaveLength(0);
  });

  test(`"${name}" loads without failed network requests`, async ({ page }) => {
    const { networkErrors } = collectErrors(page);

    await page.goto(path);
    await page.waitForLoadState("networkidle");

    expect(networkErrors, `Network errors on ${path}:\n${networkErrors.join("\n")}`).toHaveLength(0);
  });

  test(`"${name}" returns HTTP 200`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
  });

  test(`"${name}" has no broken images`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");

    const brokenImages = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll("img"));
      return imgs
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.src);
    });

    expect(
      brokenImages,
      `Broken images on ${path}:\n${brokenImages.join("\n")}`
    ).toHaveLength(0);
  });
}

test("old /home redirects permanently to /", async ({ page, request }) => {
  const resposta = await request.get("/home", { maxRedirects: 0 });
  expect(resposta.status()).toBe(308);
  expect(resposta.headers()["location"]).toBe("/");

  const { consoleErrors } = collectErrors(page);
  await page.goto("/home");
  expect(new URL(page.url()).pathname).toBe("/");
  expect(consoleErrors).toHaveLength(0);
});

test("home has one h1, a canonical URL, a share image and structured data", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("h1")).toHaveCount(1);
  // O título não se repete no HTML: só o texto para leitor de tela e o visível
  const h1 = (await page.locator("h1").textContent()) ?? "";
  expect(h1.split("Inglês do básico ao intermediário").length - 1).toBeLessThanOrEqual(2);

  expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toMatch(/^https?:\/\/[^/]+\/?$/);
  expect(await page.locator('meta[property="og:image"]').getAttribute("content")).toContain("/video/fundo-poster.jpg");

  await expect(page.locator('link[rel="preload"][as="image"][href="/video/fundo-poster.jpg"]')).toHaveCount(1);

  const jsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
  expect(jsonLd["@graph"].map((n: { "@type": string }) => n["@type"])).toEqual(["EducationalOrganization", "Course"]);
});

test("robots.txt and sitemap.xml are served", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  const texto = await robots.text();
  expect(texto).toContain("Disallow: /aluno");
  expect(texto).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("/cadastro</loc>");
});

test("login is kept out of search results", async ({ page }) => {
  await page.goto("/login");
  expect(await page.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");
  await expect(page).toHaveTitle("Entrar | Sweet Way English");
});

// proxy.ts: sem o cookie de sessão, as áreas logadas redirecionam no servidor (a página nem chega a renderizar)
for (const path of ["/aluno/curso", "/aluno", "/professor/progresso"]) {
  test(`"${path}" without a session redirects to the login before rendering`, async ({ page }) => {
    const response = await page.goto(path);
    expect(new URL(page.url()).pathname).toBe("/login");
    // Um só login para alunos e professores: o endereço não diz o tipo de conta
    expect(new URL(page.url()).search).toBe("");
    // O documento recebido já é o login: o redirecionamento veio do servidor, não do JS da página
    expect(response?.request().redirectedFrom()?.url()).toContain(path);
  });
}

// Cadastro fechado pelo admin (Configurações → "Cadastro de alunos"): somem os "Criar conta" e /cadastro avisa
test("closed signup hides every \"Criar conta\" and /cadastro shows a notice", async ({ page }) => {
  await page.unrouteAll();
  await simularConfiguracao(page, false);

  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Início" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Criar conta" })).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByRole("link", { name: "Fazer o teste de nível" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Criar conta|Começar o curso A1/ })).toHaveCount(0);

  await page.goto("/cadastro");
  await expect(page.getByRole("heading", { name: "Cadastro fechado" })).toBeVisible();
  await expect(page.locator("form")).toHaveCount(0);
});

// Home em três telas, uma embaixo da outra: os pontos à direita levam a cada uma e o texto de todas está na página
test("home has three screens and the dots scroll between them", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Sua primeira frase em inglês vira uma conversa.",
    "Por que criamos o Sweet Way",
  ]);
  const iniciativa = page.getByRole("heading", { name: "Por que criamos o Sweet Way" });
  await expect(iniciativa).not.toBeInViewport();
  await page.getByRole("navigation", { name: "Telas do início" }).getByRole("button", { name: "Sobre a iniciativa" }).click();
  await expect(iniciativa).toBeInViewport();
  await expect(page.getByRole("button", { name: "Próxima tela" })).toHaveCount(0);
});
