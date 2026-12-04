// Crea un usuario admin (o le cambia la contraseña si ya existe).
//
// Uso:  pnpm db:create-admin <email> "<nombre>"
//       (la contraseña se pide por consola y no queda en el historial)
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";
import { MongoClient } from "mongodb";

const [email, name = "Admin"] = process.argv.slice(2);
if (!email || !process.env.MONGO_URI) {
  console.error('Uso: pnpm db:create-admin <email> "<nombre>"  (requiere MONGO_URI)');
  process.exit(1);
}

function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  // Oculta lo que se escribe
  rl._writeToOutput = (s) => rl.output.write(s.startsWith(question) ? s : "");
  return new Promise((res) => rl.question(question, (a) => (rl.close(), process.stdout.write("\n"), res(a))));
}

const password = await ask("Contraseña: ");
if (password.length < 10) {
  console.error("La contraseña debe tener al menos 10 caracteres");
  process.exit(1);
}
if ((await ask("Repetir contraseña: ")) !== password) {
  console.error("Las contraseñas no coinciden");
  process.exit(1);
}

/** Mismo formato que verifica la app: scrypt$<salt>$<hash> */
const salt = randomBytes(16);
const passwordHash = `scrypt$${salt.toString("hex")}$${scryptSync(password, salt, 64).toString("hex")}`;

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();
try {
  const now = new Date();
  const r = await client
    .db(process.env.MONGO_DB || undefined)
    .collection("users")
    .updateOne(
      { email: email.toLowerCase() },
      {
        $set: { name, passwordHash, active: true, updatedAt: now },
        $setOnInsert: { email: email.toLowerCase(), role: "admin", createdAt: now },
      },
      { upsert: true },
    );
  console.log(r.upsertedCount ? `Admin ${email} creado` : `Contraseña de ${email} actualizada`);
} finally {
  await client.close();
}
