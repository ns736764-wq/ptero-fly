import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  ["modrinth", { source_url: "file:///example", discord_url: "https://example.org/chat" }],
  ["hangar", { settings: { links: [{ links: [
    { name: "Source", url: "javascript:void(0)" }, { name: "Discord", url: "https://example.org/chat" },
  ] }] } }],
  ["curseforge", { data: { links: { sourceUrl: "data:text/html,example", wikiUrl: "https://example.org/chat" } } }],
])("filters external links in %s details", async (source, payload) => {
  vi.stubEnv("CURSEFORGE_API_KEY", "test");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(payload)));
  const response = await GET(new Request("https://app.example/api/plugins/catalog?action=details&projectId=x&source=" + source));
  expect(response.status).toBe(200);
  const { details } = await response.json();
  expect(details.links).toEqual([{ label: expect.any(String), url: "https://example.org/chat" }]);
});

it("uses the CurseForge project page when the supplied website is invalid", async () => {
  vi.stubEnv("CURSEFORGE_API_KEY", "test");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    data: [{ slug: "sample", links: { websiteUrl: "javascript:void(0)" } }],
  })));
  const response = await GET(new Request("https://app.example/api/plugins/catalog?source=curseforge"));
  expect((await response.json()).plugins[0].pageUrl).toBe("https://www.curseforge.com/minecraft/bukkit-plugins/sample");
});
