import { describe, expect, it } from "vitest";
import { onRequestGet } from "../functions/api/internal/lab-import/[id]";

const actor = "owner@example.invalid";
const name = "环己烷 ¹H ('A'); 50%.csv";
const bytes = "x,y\n0,1\n1,3\n";
const handoff = "isolated-test";

function request(email: string, provided = handoff) {
  const db = {
    prepare: (query: string) => ({
      async run() { return { success: true }; },
      async all() { return { results: [] }; },
      bind(id: string) {
        return {
          async first() {
            if (!query.includes("FROM files WHERE") || id !== "sample") return null;
            return {
              id, actor_email: actor, visibility: "private", status: "ready", scan_status: "clean",
              display_name: name, r2_key: "sample.csv", mime_type: "text/csv", size_bytes: bytes.length,
            };
          },
          async all() { return { results: [] }; },
        };
      },
    }),
  };
  return onRequestGet({
    request: new Request("https://file.chemvault.science/api/internal/lab-import/sample", {
      headers: { "x-chemvault-lab-handoff-key": provided, "x-chemvault-user-email": email },
    }),
    params: { id: "sample" },
    env: {
      LAB_HANDOFF_SECRET: handoff, FILES_DB: db,
      FILES_BUCKET: { get: async (key: string) => key === "sample.csv" ? { body: bytes } : null },
    },
  } as unknown as Parameters<typeof onRequestGet>[0]);
}

describe("Lab file handoff", () => {
  it("keeps content and its display name behind the same access checks", async () => {
    expect((await request(actor, "")).status).toBe(401);
    const denied = await request("other@example.invalid");
    expect(denied.status).toBe(403);
    expect(denied.headers.has("content-disposition")).toBe(false);

    const result = await request(actor);
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(result.headers.get("x-content-type-options")).toBe("nosniff");
    expect(result.headers.get("content-type")).toBe("text/csv");
    const disposition = result.headers.get("content-disposition");
    expect(decodeURIComponent(disposition?.split("filename*=UTF-8''")[1] ?? "")).toBe(name);
    expect(await result.text()).toBe(bytes);
  });
});
