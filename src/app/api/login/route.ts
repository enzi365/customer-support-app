import { NextResponse } from "next/server";
import { getUserByEmail, type Role } from "@/lib/db";
import { setCurrentUser } from "@/lib/auth";

const ROLE_REDIRECT: Record<Role, string> = {
  customer: "/customer",
  agent: "/agent",
  admin: "/admin",
};

export async function POST(request: Request) {
  let body: { role?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const role = body.role as Role | undefined;
  if (!role || !(role in ROLE_REDIRECT)) {
    return NextResponse.json({ error: "Unknown role" }, { status: 400 });
  }

  const emailByRole: Record<Role, string> = {
    customer: "sam@acme.com",
    agent: "alex@stripesupport.com",
    admin: "morgan@stripesupport.com",
  };

  const user = getUserByEmail(emailByRole[role]);
  if (!user) {
    return NextResponse.json({ error: "Seed user missing" }, { status: 500 });
  }

  await setCurrentUser(user.id);
  return NextResponse.json({ redirect: ROLE_REDIRECT[role] });
}
