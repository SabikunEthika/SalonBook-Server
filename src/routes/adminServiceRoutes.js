import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { verifyJWT, verifyRole } from "../middleware/auth.js";
import { escapeRegex, isValidId, validateService } from "../utils/helpers.js";

const router = Router();

router.use(verifyJWT, verifyRole("admin"));

router.get("/", async (req, res) => {
  try {
    const search = String(req.query.search || "").trim();
    const filter = {};
    if (search) {
      filter.serviceName = { $regex: escapeRegex(search), $options: "i" };
    }
    const db = await getDb();
    const services = await db
      .collection("services")
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
    res.json(services);
  } catch (error) {
    res.status(500).json({ message: "Failed to load services" });
  }
});

router.post("/", async (req, res) => {
  try {
    const { error, data } = validateService(req.body);
    if (error) return res.status(400).json({ message: error });

    const db = await getDb();
    const doc = { ...data, createdAt: new Date() };
    const result = await db.collection("services").insertOne(doc);
    res.status(201).json({
      message: "Service created successfully",
      service: { _id: result.insertedId, ...doc },
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to create service" });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid service ID" });
    }
    const { error, data } = validateService(req.body);
    if (error) return res.status(400).json({ message: error });

    const db = await getDb();
    const result = await db
      .collection("services")
      .updateOne({ _id: new ObjectId(id) }, { $set: data });

    if (result.matchedCount === 0) {
      return res.status(404).json({ message: "Service not found" });
    }
    res.json({ message: "Service updated successfully" });
  } catch (error) {
    res.status(500).json({ message: "Failed to update service" });
  }
});

router.patch("/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid service ID" });
    }
    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({ message: "Status must be active or inactive" });
    }

    const db = await getDb();
    const result = await db
      .collection("services")
      .updateOne({ _id: new ObjectId(id) }, { $set: { status } });

    if (result.matchedCount === 0) {
      return res.status(404).json({ message: "Service not found" });
    }
    res.json({ message: `Service is now ${status}` });
  } catch (error) {
    res.status(500).json({ message: "Failed to update service status" });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid service ID" });
    }

    const db = await getDb();
    const activeBookings = await db.collection("appointments").countDocuments({
      serviceId: id,
      status: { $in: ["pending", "confirmed"] },
    });
    if (activeBookings > 0) {
      return res.status(409).json({
        message:
          "This service has pending or confirmed appointments. Deactivate it instead.",
      });
    }

    const result = await db
      .collection("services")
      .deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "Service not found" });
    }
    res.json({ message: "Service deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete service" });
  }
});

export default router;