import { describe, expect, it } from "vitest";
import { listLibrary } from "../functions/_lib/db";
import type { ActorAccess } from "../src/lib/chemvault-files/types";

const externalAccess: ActorAccess = {
  actorEmail: "visitor@example.com",
  roleId: "role_external",
  roleName: "Common_Out",
  permission: "read",
  canManageRoles: false,
};

const ownerAccess: ActorAccess = {
  actorEmail: "owner@chemvault.science",
  roleId: "role_super",
  roleName: "Super",
  permission: "write",
  canManageRoles: true,
};

const internalWriteAccess: ActorAccess = {
  actorEmail: "scientist@chemvault.science",
  roleId: "role_internal",
  roleName: "Common_In",
  permission: "write",
  canManageRoles: false,
};

const uploaderAccess: ActorAccess = {
  actorEmail: "uploader@chemvault.science",
  roleId: "role_internal",
  roleName: "Common_In",
  permission: "write",
  canManageRoles: false,
};

class VisibilityStatement {
  constructor(private readonly sql: string) {}

  bind(): VisibilityStatement {
    return this;
  }

  async all(): Promise<{ results: Record<string, unknown>[] }> {
    if (this.sql.includes("FROM projects")) {
      return { results: [{ id: "project_spectra", name: "Spectra", slug: "spectra", description: null, sort_order: 1, created_at: now, updated_at: now }] };
    }
    if (this.sql.includes("FROM folders") || this.sql.includes("FROM tags") || this.sql.includes("FROM file_tags")) {
      return { results: [] };
    }
    if (this.sql.includes("FROM file_role_access")) {
      return {
        results: [
          { file_id: "file_internal", role_id: "role_internal" },
          { file_id: "file_external", role_id: "role_external" },
        ],
      };
    }
    if (this.sql.includes("FROM files")) {
      return {
        results: [
          file("file_public", "public.pdf", "public"),
          file("file_private", "private.pdf", "private", "uploader@chemvault.science"),
          file("file_internal", "internal.pdf", "roles"),
          file("file_external", "external.pdf", "roles"),
        ],
      };
    }
    return { results: [] };
  }
}

class VisibilityD1 {
  prepare(sql: string): VisibilityStatement {
    return new VisibilityStatement(sql);
  }
}

const now = "2026-06-18T00:00:00.000Z";

function file(id: string, name: string, visibility: string, actorEmail = "owner@chemvault.science"): Record<string, unknown> {
  return {
    id,
    project_id: "project_spectra",
    folder_id: null,
    display_name: name,
    original_name: name,
    r2_key: `files/${name}`,
    mime_type: "application/pdf",
    size_bytes: 7,
    status: "ready",
    checksum: null,
    upload_session_id: null,
    actor_email: actorEmail,
    download_count: 0,
    visibility,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

describe("file visibility", () => {
  it("shows public files and files assigned to the actor role", async () => {
    const library = await listLibrary(new VisibilityD1() as unknown as D1Database, externalAccess);

    expect(library.files.map((entry) => entry.displayName)).toEqual(["public.pdf", "external.pdf"]);
    expect(library.files.find((entry) => entry.displayName === "external.pdf")?.roleIds).toEqual(["role_external"]);
  });

  it("lets administrators see every file regardless of file role assignment", async () => {
    const library = await listLibrary(new VisibilityD1() as unknown as D1Database, ownerAccess);

    expect(library.files.map((entry) => entry.displayName)).toEqual(["public.pdf", "private.pdf", "internal.pdf", "external.pdf"]);
  });

  it("keeps write-capable role users limited to public files and files assigned to their role", async () => {
    const library = await listLibrary(new VisibilityD1() as unknown as D1Database, internalWriteAccess);

    expect(library.files.map((entry) => entry.displayName)).toEqual(["public.pdf", "internal.pdf"]);
  });

  it("shows private files only to the uploader or administrators", async () => {
    const library = await listLibrary(new VisibilityD1() as unknown as D1Database, uploaderAccess);

    expect(library.files.map((entry) => entry.displayName)).toEqual(["public.pdf", "private.pdf", "internal.pdf"]);
  });
});

describe("D1 library batches", () => {
  function fixture(size: number, failSecondRoleBatch?: string) {
    const rows = Array.from({ length: size }, (_, i) => {
      const id = String(i);
      const owner = i % 6 === 0 ? externalAccess.actorEmail! : "other@example.invalid";
      const visibility = ["private", "public", "private", "roles", "roles", "roles"][i % 6];
      return file(id, id + ".txt", visibility, owner);
    });
    const batches = { tags: [] as number[], roles: [] as number[] };
    const db = {
      prepare(sql: string) {
        const ids: string[] = [];
        return {
          bind(...values: string[]) {
            expect((sql.match(/\?/g) ?? []).length).toBe(values.length);
            if (values.length > 100) throw new Error("D1_ERROR: too many SQL variables");
            ids.push(...values);
            return this;
          },
          async all() {
            if (sql.includes("FROM files ")) {
              expect(sql).toContain("WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 500");
              return { results: rows };
            }
            if (sql.includes("FROM file_tags ")) {
              batches.tags.push(ids.length);
              return { results: ids.map(id => ({ file_id: id, id: "tag-" + id, name: id })) };
            }
            if (sql.includes("FROM file_role_access ")) {
              batches.roles.push(ids.length);
              if (batches.roles.length === 2 && failSecondRoleBatch) throw new Error(failSecondRoleBatch);
              return { results: ids.flatMap(id => {
                const roleIds = [[], [], [], ["role_internal"], ["role_external"], ["role_external", "role_internal"]][Number(id) % 6];
                return roleIds.map(role_id => ({ file_id: id, role_id }));
              }) };
            }
            return { results: [] };
          },
        };
      },
    } as unknown as D1Database;
    return { db, rows, batches };
  }

  it.each([0, 100, 101, 201, 500])("preserves file order, tags and access for %i rows", async (size) => {
    for (const actor of [externalAccess, internalWriteAccess]) {
      const { db, rows, batches } = fixture(size);
      const { files } = await listLibrary(db, actor);
      const visible = actor === externalAccess ? [0, 1, 4, 5] : [1, 3, 5];
      expect(files.map(entry => entry.id)).toEqual(rows.filter((_, i) => visible.includes(i % 6)).map(row => row.id));
      expect(files.map(entry => entry.tags.map(tag => tag.id))).toEqual(files.map(entry => ["tag-" + entry.id]));
      expect(files.filter(entry => Number(entry.id) % 6 === 5).every(entry =>
        entry.roleIds.join(",") === "role_external,role_internal")).toBe(true);
      const lengths = Array.from({ length: Math.ceil(size / 100) }, (_, i) => Math.min(size - 100 * i, 100));
      expect(batches).toEqual({ tags: lengths, roles: lengths });
    }
  });

  it("discards partial role grants on a missing table and propagates other errors", async () => {
    const { db } = fixture(101, "no such table: file_role_access");
    const { files } = await listLibrary(db, externalAccess);
    expect(files.some(entry => entry.visibility === "roles")).toBe(false);
    await expect(listLibrary(fixture(101, "D1 unavailable").db, externalAccess)).rejects.toThrow("D1 unavailable");
  });
});
