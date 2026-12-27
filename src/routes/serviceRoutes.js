import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { verifyJWT } from "../middleware/auth.js";
import { isValidId } from "../utils/helpers.js";

const router = Router();

router.get("/services/:id", verifyJWT, async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid service ID" });
    }

    const db = await getDb();
    const service = await db
      .collection("services")
      .findOne({ _id: new ObjectId(id) });

    if (!service) {
      return res.status(404).json({ message: "Service not found" });
    }
    if (service.status !== "active" && req.user.role !== "admin") {
      return res
        .status(404)
        .json({ message: "This service is currently unavailable" });
    }

    res.json(service);
  } catch (error) {
    res.status(500).json({ message: "Failed to load service" });
  }
});

export default router;