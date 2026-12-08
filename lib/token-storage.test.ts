import { afterEach, expect, it, vi } from "vitest";
import { encryptToken, decryptToken } from "./token-storage";

vi.mock("server-only", () => ({}));
const owner = { userId: "customer", id: "my-server", panel: "https://panel.example", identifier: "abc123" };
afterEach(() => vi.unstubAllEnvs());

it("encrypts tokens with a fresh nonce and authenticates their destination", () => {
  vi.stubEnv("PTERO_TOKEN_SECRET", "k".repeat(32));
  const encrypted = encryptToken("ptlc_example", owner);
  expect(encrypted).not.toContain("ptlc_example");
  expect(encryptToken("ptlc_example", owner)).not.toBe(encrypted);
  expect(decryptToken(encrypted, owner)).toBe("ptlc_example");
  expect(() => decryptToken(encrypted, { ...owner, panel: "https://other.example" })).toThrow();
  expect(() => decryptToken(encrypted, { ...owner, userId: "other" })).toThrow();
  vi.stubEnv("PTERO_TOKEN_SECRET", "z".repeat(32));
  expect(() => decryptToken(encrypted, owner)).toThrow();
});

it("rejects plaintext credentials and refuses new plaintext writes without a storage key", () => {
  vi.stubEnv("PTERO_TOKEN_SECRET", "");
  for (const token of ["ptlc_example", "ptla_example"]) {
    expect(() => decryptToken(token, owner)).toThrow("Invalid stored token");
  }
  expect(() => encryptToken("ptlc_example", owner)).toThrow("Token encryption key unavailable");
  expect(() => decryptToken("v1.invalid", owner)).toThrow();
});
