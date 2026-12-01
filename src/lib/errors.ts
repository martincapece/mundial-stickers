/** Error de negocio con mensaje para mostrar al usuario. */
export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string; code?: string };

/** Ejecuta un caso de uso y convierte los errores de negocio en un resultado para la UI. */
export async function runAction<T>(fn: () => Promise<T>, message?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data, message };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message, code: err.code };
    // Los redirect() y notFound() de Next se propagan.
    if (err && typeof err === "object" && "digest" in err) throw err;
    console.error(err);
    return { ok: false, error: "Algo salió mal. Probá de nuevo." };
  }
}
