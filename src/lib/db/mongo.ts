import "server-only";
import { MongoClient, type Db } from "mongodb";
import type {
  CategoryDoc,
  FilamentDoc,
  OrderDoc,
  ProductDoc,
  StockMovementDoc,
  UserDoc,
} from "@/lib/db/schema";

const uri = process.env.MONGO_URI;
if (!uri) throw new Error("Falta MONGO_URI en las variables de entorno");

// En desarrollo el hot reload vuelve a evaluar el módulo: se reutiliza el
// cliente guardado en globalThis para no abrir una conexión por recarga.
const globalForMongo = globalThis as unknown as { _mongoClient?: Promise<MongoClient> };
const clientPromise = (globalForMongo._mongoClient ??= new MongoClient(uri).connect());

/** Base de datos: la indicada en la URI, o "nalita3d" si la URI no trae una */
export async function getDb(): Promise<Db> {
  const client = await clientPromise;
  return client.db(process.env.MONGO_DB || undefined);
}

export async function collections() {
  const db = await getDb();
  return {
    categories: db.collection<CategoryDoc>("categories"),
    products: db.collection<ProductDoc>("products"),
    filaments: db.collection<FilamentDoc>("filaments"),
    orders: db.collection<OrderDoc>("orders"),
    stockMovements: db.collection<StockMovementDoc>("stock_movements"),
    users: db.collection<UserDoc>("users"),
  };
}

export { clientPromise };
