import { config } from "dotenv";

// Igual que Next: .env.local (p. ej. el de `vercel env pull`) tiene prioridad sobre .env.
config({ path: [".env.local", ".env"], quiet: true });
