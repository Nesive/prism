import { describe, expect, test } from "bun:test";
import { getConfig } from "../src/worker/lib/config";
import { d1, migratedDatabase } from "./setup/d1";

describe("safe-by-default feature switches", () => {
  test("SAML, public profiles and user team creation are off on a fresh install", async () => {
    const config = await getConfig(d1(migratedDatabase()));
    expect(config.saml_enabled).toBe(false);
    expect(config.enable_public_profiles).toBe(false);
    expect(config.disable_user_create_team).toBe(true);
    expect(config.enable_sub_teams).toBe(false);
  });

  test("an explicit admin choice is preserved over the safe default", async () => {
    const sqlite = migratedDatabase();
    sqlite.run(
      "INSERT OR REPLACE INTO site_config (key, value, updated_at) VALUES ('saml_enabled', 'true', 0)",
    );
    const config = await getConfig(d1(sqlite));
    expect(config.saml_enabled).toBe(true);
  });

  test("no social login sources are seeded", () => {
    const sqlite = migratedDatabase();
    expect(
      sqlite.query("SELECT COUNT(*) AS n FROM oauth_sources").get(),
    ).toEqual({ n: 0 });
  });
});
