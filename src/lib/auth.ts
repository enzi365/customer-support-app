import "server-only";
import { cookies } from "next/headers";
import { getUserById, type User } from "./db";

const COOKIE_NAME = "user_id";

export async function getCurrentUser(): Promise<User | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  if (!raw) return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) return null;
  return getUserById(id);
}

export async function setCurrentUser(userId: number): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, String(userId), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearCurrentUser(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
