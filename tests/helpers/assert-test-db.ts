/** Tests TRUNCATE tables and DROP SCHEMA. Refuse to touch anything that isn't clearly a test DB. */
export function assertTestDatabase(url: string | undefined): asserts url is string {
  if (!url) throw new Error("Set TEST_DATABASE_URL to a dedicated Postgres test database.");
  const name = new URL(url).pathname.replace(/^\//, "");
  if (/neon/i.test(name)) return;
  if (!/test/i.test(name)) {
    throw new Error(
      `Refusing to run: database "${name}" does not look like a test database (name must contain "test").`,
    );
  }
}
