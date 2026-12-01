import { jwtVerify, SignJWT } from "jose";
import { NextResponse, type NextRequest } from "next/server";

const COOKIE = "mundial_session";
const MAX_AGE = 60 * 60 * 24 * 365;
const RENEW_AFTER = 60 * 60 * 24; // se renueva como mucho una vez por día

function secret() {
  const value = process.env.SESSION_SECRET;
  return new TextEncoder().encode(value && value.length >= 16 ? value : "dev-secret-solo-para-desarrollo-local");
}

/**
 * Sesión "eterna": si la cookie es válida y tiene más de un día, se re-firma por un año más.
 * La validación real (persona activa, versión de sesión) la hace el servidor en cada pedido.
 */
export async function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return response;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    const age = Math.floor(Date.now() / 1000) - (payload.iat ?? 0);
    if (age > RENEW_AFTER && typeof payload.uid === "number" && typeof payload.ver === "number") {
      const fresh = await new SignJWT({ uid: payload.uid, ver: payload.ver })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime(`${MAX_AGE}s`)
        .sign(secret());
      response.cookies.set(COOKIE, fresh, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: MAX_AGE,
      });
    }
  } catch {
    // Cookie inválida o vencida: la ignora el servidor.
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/files|api/live|favicon.ico|icon|.*\.(?:png|jpg|webp|svg|gif)$).*)"],
};
