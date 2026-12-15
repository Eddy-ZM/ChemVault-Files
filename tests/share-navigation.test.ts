import { describe, expect, it } from "vitest";
import { readShareLink, rememberShare } from "../src/lib/chemvault-files/share-navigation";
import { getUserLoginUrl } from "../functions/_lib/user-auth";

const target = new URL("https://file.chemvault.science/share/");
const path = target.pathname;

function tempTab() {
  const entries = new Map<string, string>();
  return () => ({
    getItem: (key: string) => entries.get(key) ?? null,
    removeItem: (key: string) => { entries.delete(key); },
    setItem: (key: string, value: string) => { entries.set(key, value); },
  });
}

describe("share sign-in", () => {
  it("never includes a share token in login URLs, including old query links", () => {
    for (const link of ["/share?token=sh_test", "/share/#token=sh_test", "/share-public/?token=sh_test"]) {
      const url = new URL("/api/shares/sh_test", target);
      url.searchParams.set("returnTo", link);
      const login = new URL(getUserLoginUrl(new Request(url), {}));
      expect(login.searchParams.get("returnTo")).toBe(target.origin + new URL(link, target).pathname);
      expect(login.href).not.toContain("sh_test");
    }
  });

  it("resumes once, only on the same path, within ten minutes", () => {
    const tab = tempTab();
    expect(rememberShare(tab, path, "sh_first", 100)).toBe(true);
    expect(readShareLink(target, tab, 150)).toEqual({ token: "sh_first", resumed: true });
    expect(readShareLink(target, tab, 151).token).toBe("");
    rememberShare(tab, path, "sh_second", 100);
    expect(readShareLink(target, tab, 600100).token).toBe("");
    expect(readShareLink(target, tab, 120).token).toBe("");
    rememberShare(tab, path, "sh_third", 100);
    expect(readShareLink(new URL("/share-public/", target), tab, 150).token).toBe("");
    expect(readShareLink(target, tab, 160).token).toBe("");
  });

  it("uses the link that was opened, even when storage is blocked", () => {
    const blocked = () => { throw new Error("security policy"); };
    expect(rememberShare(blocked, path, "sh_private")).toBe(false);
    const tab = tempTab();
    rememberShare(tab, path, "sh_old");
    for (const prefix of ["?", "#"]) {
      const fresh = new URL(prefix + "token=sh_new", target);
      expect(readShareLink(fresh, blocked)).toEqual({ token: "sh_new", resumed: false });
      expect(readShareLink(fresh, tab).token).toBe("sh_new");
      expect(readShareLink(target, tab).token).toBe("");
    }
    expect(readShareLink(new URL("?token=sh_old#token=sh_new", target), tab).token).toBe("");
    expect(readShareLink(new URL("#token=../../other", target), tab).token).toBe("");
  });
});
