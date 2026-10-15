import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { captureBackup } from "@/lib/saas/backup";
import type { SaasDb } from "@/lib/saas/db";

describe("GEO additive upgrade and restricted application role", () => {
  it("upgrades populated 0005 without retroactive assessments or changed data, inheriting DML privileges only", async () => {
    const folder = mkdtempSync(join(tmpdir(), "geo-migration-")); mkdirSync(join(folder, "meta"));
    const journal = JSON.parse(readFileSync("drizzle-saas/meta/_journal.json", "utf8"));
    journal.entries = journal.entries.filter((e: { idx: number }) => e.idx <= 5);
    writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify(journal));
    for (const entry of journal.entries) copyFileSync(`drizzle-saas/${entry.tag}.sql`, join(folder, `${entry.tag}.sql`));
    const client = new PGlite(); const db = drizzle(client) as unknown as SaasDb;
    try {
      await migrate(drizzle(client), { migrationsFolder: folder });
      await client.exec("insert into auth_user(id,name,email,email_verified) values ('u','Upgrade fixture','upgrade@example.com',true); insert into tenants(id,name,personal_user_id) values ('t','Fixture','u'); insert into memberships values ('t','u','owner'); insert into sites(tenant_id,host,display_url) values ('t','example.com','https://example.com'); insert into audits(tenant_id,site_id,input_url,start_url,status) values ('t',1,'https://example.com','https://example.com','completed'); create role geo_app_test; grant usage on schema public to geo_app_test; alter default privileges in schema public grant select,insert,update,delete on tables to geo_app_test; alter default privileges in schema public grant usage,select on sequences to geo_app_test;");
      const before = await captureBackup(db);
      await migrate(drizzle(client), { migrationsFolder: "drizzle-saas" });
      const after = await captureBackup(db);
      for (const table of before.tables.filter(t => t.schema === "public")) expect(after.tables.find(t => t.name === table.name)).toEqual(table);
      expect(after.tables.find(t => t.name === "geo_assessments")?.rows).toHaveLength(0);
      expect(after.tables.find(t => t.name === "geo_profiles")?.rows).toHaveLength(0);
      const migration = readFileSync("drizzle-saas/0006_geo_readiness.sql", "utf8");
      expect(migration).not.toMatch(/\b(drop|truncate|rename|delete|update)\b(?! cascade| no action)/i);
      await client.exec("set role geo_app_test");
      expect((await client.query("select count(*) from geo_assessments")).rows).toHaveLength(1);
      await client.exec("insert into geo_profiles(tenant_id,site_id,confirmed_by,fields) values ('t',1,'u','{\"name\":\"Fixture\"}');");
      await expect(client.exec("create table geo_forbidden(id int)")).rejects.toThrow();
      await expect(client.exec("alter table geo_profiles add column forbidden text")).rejects.toThrow();
      await client.exec("reset role");
    } finally { await client.close(); }
  }, 30_000);
});
