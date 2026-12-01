import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { verifyJWT, verifyRole } from "../middleware/auth.js";
import { isValidId } from "../utils/helpers.js";
import { attachCustomers, attachServices } from "../utils/joins.js";

const router = Router();

router.use(verifyJWT, verifyRole("admin"));

async function withDetails(db, appointments) {
  const withServices = await attachServices(db, appointments);
  return attachCustomers(db, withServices);
}

router.get("/", async (req, res) => {
  try {
    const status = String(req.query.status || "");
    const filter = ["pending", "confirmed", "cancelled"].includes(status)
      ? { status }
      : {};

    const db = await getDb();
    const appointments = await db
      .collection("appointments")
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
    res.json(await withDetails(db, appointments));
  } catch (error) {
    res.status(500).json({ message: "Failed to load appointments" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid appointment ID" });
    }

    const db = await getDb();
    const appointment = await db
      .collection("appointments")
      .findOne({ _id: new ObjectId(id) });
    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const [full] = await withDetails(db, [appointment]);
    res.json(full);
  } catch (error) {
    res.status(500).json({ message: "Failed to load appointment" });
  }
});

router.patch("/:id/confirm", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid appointment ID" });
    }

    const db = await getDb();
    const appointment = await db
      .collection("appointments")
      .findOne({ _id: new ObjectId(id) });
    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }
    if (appointment.status !== "pending") {
      return res
        .status(400)
        .json({ message: "Only pending appointments can be confirmed" });
    }

    const result = await db
      .collection("appointments")
      .updateOne(
        { _id: appointment._id, status: "pending" },
        { $set: { status: "confirmed" } }
      );
    if (result.matchedCount === 0) {
      return res
        .status(409)
        .json({ message: "Appointment status has changed. Please refresh." });
    }
    res.json({ message: "Appointment confirmed" });
  } catch (error) {
    res.status(500).json({ message: "Failed to confirm appointment" });
  }
});

router.patch("/:id/cancel", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid appointment ID" });
    }

    const db = await getDb();
    const appointment = await db
      .collection("appointments")
      .findOne({ _id: new ObjectId(id) });
    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }
    if (!["pending", "confirmed"].includes(appointment.status)) {
      return res
        .status(400)
        .json({ message: "Only pending or confirmed appointments can be cancelled" });
    }
    if (appointment.paymentStatus === "paid") {
      return res.status(409).json({
        message: "This appointment is already paid and cannot be cancelled here",
      });
    }

    const result = await db.collection("appointments").updateOne(
      { _id: appointment._id, status: { $in: ["pending", "confirmed"] }, paymentStatus: "unpaid" },
      { $set: { status: "cancelled" } }
    );
    if (result.matchedCount === 0) {
      return res
        .status(409)
        .json({ message: "Appointment status has changed. Please refresh." });
    }
    res.json({ message: "Appointment cancelled" });
  } catch (error) {
    res.status(500).json({ message: "Failed to cancel appointment" });
  }
});

export default router;