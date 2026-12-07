import "server-only";
import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { ObjectId } from "mongodb";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { collections } from "@/lib/db/mongo";

/**
 * Sesión del admin: cookie httpOnly firmada con HMAC (SESSION_SECRET).
 * Contenido: { uid, exp }. Cada lectura vuelve a comprobar que el usuario
 * exista y esté activo, así desactivarlo en la base corta su sesión.
 */
export const SESSION_COOKIE = "n3d_admin";
const SESSION_DAYS = 7;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET debe tener al menos 32 caracteres");
  return s;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

function encode(data: { uid: string; exp: number }) {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decode(token: string | undefined): { uid: string; exp: number } | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof data.uid === "string" && data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

/** Verifica una contraseña contra "scrypt$<salt>$<hash>" (ver scripts/create-admin.mjs) */
export function verifyPassword(password: string, stored: string) {
  const [algo, saltHex, hashHex] = stored.split("$");
  if (algo !== "scrypt" || !saltHex || !hashHex) return false;
  const hash = Buffer.from(hashHex, "hex");
  const test = scryptSync(password, Buffer.from(saltHex, "hex"), hash.length);
  return timingSafeEqual(hash, test);
}

export async function createSession(uid: string) {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  (await cookies()).set(SESSION_COOKIE, encode({ uid, exp }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(exp),
  });
}

export async function deleteSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export interface Admin {
  id: string;
  email: string;
  name: string;
}

/** Admin logueado, o null */
export async function getAdmin(): Promise<Admin | null> {
  // La sesión se valida siempre al momento del request (vence con Date.now()):
  // sin esto, el prerender del shell del admin falla con "blocking-prerender-current-time"
  await connection();
  const data = decode((await cookies()).get(SESSION_COOKIE)?.value);
  if (!data || !ObjectId.isValid(data.uid)) return null;
  const { users } = await collections();
  const user = await users.findOne({ _id: new ObjectId(data.uid), active: true });
  return user ? { id: String(user._id), email: user.email, name: user.name } : null;
}

/** Para páginas y acciones del admin: corta si no hay sesión */
export async function requireAdmin(): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}
