import { customType } from "drizzle-orm/pg-core";

/**
 * A file's bytes, kept in the row: PostgreSQL's `bytea`, which Drizzle 0.45 has no column for. node-postgres reads it as a
 * `Buffer` and PGlite as a `Uint8Array`; every reader here gets a `Buffer` either way. Shared by the tables that keep a file
 * the media bucket must not hold, because the bucket's reads are public: a volunteer's signed agreement (§998) and the
 * «PR Kit»'s private logo (§1097).
 */
export const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array | string }>({
  dataType() {
    return "bytea";
  },
  fromDriver(value) {
    if (Buffer.isBuffer(value)) return value;
    if (typeof value === "string") return Buffer.from(value.startsWith("\\x") ? value.slice(2) : value, "hex");
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  },
});
