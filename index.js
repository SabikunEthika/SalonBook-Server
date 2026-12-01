import "dotenv/config";
import express from "express";
import cors from "cors";
import publicRoutes from "./src/routes/publicRoutes.js";
import serviceRoutes from "./src/routes/serviceRoutes.js";
import adminServiceRoutes from "./src/routes/adminServiceRoutes.js";
import userRoutes from "./src/routes/userRoutes.js";

const app = express();

const allowedOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ message: "SalonBook API is running" });
});

app.use("/api", publicRoutes);
app.use("/api", userRoutes);
app.use("/api", serviceRoutes);
app.use("/api/admin/services", adminServiceRoutes);

app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON body" });
  }
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
});

const PORT = process.env.PORT || 5000;

if (process.env.VERCEL !== "1") {
  app.listen(PORT, () => {
    console.log(`SalonBook server running on port ${PORT}`);
  });
}

export default app;