import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { verifyJWT, verifyRole } from "../middleware/auth.js";
import { escapeRegex, isValidId } from "../utils/helpers.js";

const router = Router();

router.use(verifyJWT, verifyRole("admin"));

router.get("/", async (req, res) => {
  try {
    const search = String(req.query.search || "").trim();
    const filter = { role: { $ne: "admin" } };
    if (search) {
      const pattern = { $regex: escapeRegex(search), $options: "i" };
      filter.$or = [{ name: pattern }, { email: pattern }];
    }

    const db = await getDb();
    const users = await db
      .collection("users")
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: "Failed to load users" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const db = await getDb();
    const user = await db.collection("users").findOne({ _id: new ObjectId(id) });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const appointmentCount = await db
      .collection("appointments")
      .countDocuments({ customerId: id });
    res.json({ ...user, appointmentCount });
  } catch (error) {
    res.status(500).json({ message: "Failed to load user" });
  }
});

async function setBlocked(req, res, blocked) {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const db = await getDb();
    const user = await db.collection("users").findOne({ _id: new ObjectId(id) });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    if (user.role === "admin") {
      return res.status(400).json({ message: "Admin accounts cannot be blocked" });
    }

    await db
      .collection("users")
      .updateOne({ _id: user._id }, { $set: { isBlocked: blocked } });

    if (blocked) {
      await db
        .collection("session")
        .deleteMany({ userId: { $in: [id, new ObjectId(id)] } });
    }

    res.json({ message: blocked ? "User blocked" : "User unblocked" });
  } catch (error) {
    res.status(500).json({ message: "Failed to update user" });
  }
}

router.patch("/:id/block", (req, res) => setBlocked(req, res, true));
router.patch("/:id/unblock", (req, res) => setBlocked(req, res, false));

export default router;