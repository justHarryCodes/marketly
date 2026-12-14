import { hash, verify } from "@node-rs/argon2";

// Argon2id with OWASP-recommended parameters (the library default algorithm is Argon2id).
const options = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, options);

export async function verifyPassword(stored: string, password: string) {
  try { return await verify(stored, password); } catch { return false; }
}

// Used when no account matches, so response time does not reveal whether an email exists.
let dummy: Promise<string> | undefined;
export const dummyVerify = async (password: string) => {
  dummy ??= hashPassword("timing-equaliser-not-a-real-password");
  await verifyPassword(await dummy, password);
};
