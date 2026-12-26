import { describe, expect, it } from "vitest";
import { open, seal } from "../utils/secretBox";

describe("secretBox", () => {
  it("opens what it sealed, and seals differently each time", () => {
    const [a, b] = [seal("key", "secret", "me"), seal("key", "secret", "me")];
    expect(a).not.toBe(b);
    expect(open(a, "secret", "me")).toBe("key");
    expect(open(seal("", "secret", "me"), "secret", "me")).toBe("");
  });
  it("gives null for the wrong secret, the wrong owner, or a changed value", () => {
    const sealed = seal("key", "secret", "me");
    const [version, iv, tag, text] = sealed.split(".");
    expect(open(sealed, "other", "me")).toBeNull();
    expect(open(sealed, "secret", "you")).toBeNull();
    for (const changed of [`v2.${iv}.${tag}.${text}`, `${version}.${iv}.${tag}.AAAA`, `${version}.${iv}.${tag.slice(0, 6)}.${text}`, "", "nonsense"])
      expect(open(changed, "secret", "me")).toBeNull();
  });
});
