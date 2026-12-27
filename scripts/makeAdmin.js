import "dotenv/config";
import { MongoClient } from "mongodb";

const email = (process.argv[2] || "").trim().toLowerCase();

if (!email) {
  console.error("Usage: npm run make-admin -- admin@example.com");
  process.exit(1);
}

const client = new MongoClient(process.env.MONGODB_URI);

try {
  await client.connect();
  const result = await client
    .db()
    .collection("users")
    .updateOne({ email }, { $set: { role: "admin" } });

  if (result.matchedCount === 0) {
    console.error("No user found with that email. Sign up on the website first.");
  } else {
    console.log(`${email} is now an admin.`);
  }
} finally {
  await client.close();
}