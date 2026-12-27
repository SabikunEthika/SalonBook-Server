import { MongoClient } from "mongodb";

let dbPromise;

export function getDb() {
  if (!dbPromise) {
    const client = new MongoClient(process.env.MONGODB_URI);
    dbPromise = client
      .connect()
      .then((connected) => connected.db())
      .catch((error) => {
        dbPromise = null;
        throw error;
      });
  }
  return dbPromise;
}