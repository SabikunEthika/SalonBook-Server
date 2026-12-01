import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { verifyJWT, verifyRole } from "../middleware/auth.js";
import { TIME_SLOTS } from "../utils/constants.js";
import { isPastDate, isValidDateString, isValidId } from "../utils/helpers.js";
import { attachServices } from "../utils/joins.js";

const router = Router();
const ACTIVE = ["pending", "confirmed"];
let indexReady = false;

async function ensureIndexes(db) {
  if (indexReady) return;
  try {
    await db.collection("appointments").createIndex(
      { appointmentDate: 1, timeSlot: 1 },
      {
        unique: true,
        name: "unique_active_slot",
        partialFilterExpression: { status: { $in: ACTIVE } },
      }
    );
    indexReady = true;
  } catch (error) {
    console.error("Could not create appointment index:", error.message);
  }
}

router.post("/", verifyJWT, async (req, res) => {
  try {
    if (req.user.role === "admin") {
      return res
        .status(403)
        .json({ message: "Admins cannot submit customer appointment requests" });
    }
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Only customers can book appointments" });
    }

    const serviceId = String(req.body.serviceId || "");
    const appointmentDate = String(req.body.appointmentDate || "");
    const timeSlot = String(req.body.timeSlot || "");
    const message = String(req.body.message || "").trim().slice(0, 500);

    if (!isValidId(serviceId)) {
      return res.status(400).json({ message: "Invalid service ID" });
    }
    if (!isValidDateString(appointmentDate)) {
      return res.status(400).json({ message: "Please select a valid appointment date" });
    }
    if (isPastDate(appointmentDate)) {
      return res.status(400).json({ message: "Appointment date cannot be in the past" });
    }
    if (!TIME_SLOTS.includes(timeSlot)) {
      return res.status(400).json({ message: "Please select a valid time slot" });
    }

    const db = await getDb();
    const service = await db
      .collection("services")
      .findOne({ _id: new ObjectId(serviceId) });

    if (!service) {
      return res.status(404).json({ message: "Service not found" });
    }
    if (service.status !== "active") {
      return res
        .status(400)
        .json({ message: "This service is currently unavailable for booking" });
    }

    await ensureIndexes(db);

    const conflict = await db
      .collection("appointments")
      .findOne({ appointmentDate, timeSlot, status: { $in: ACTIVE } });
    if (conflict) {
      return res.status(409).json({
        message: "This time slot is already booked. Please choose another slot.",
      });
    }

    const doc = {
      serviceId,
      customerId: req.user.id,
      appointmentDate,
      timeSlot,
      message,
      servicePrice: service.price,
      paymentStatus: "unpaid",
      status: "pending",
      createdAt: new Date(),
    };

    try {
      const result = await db.collection("appointments").insertOne(doc);
      return res.status(201).json({
        message: "Appointment request submitted successfully",
        appointment: { _id: result.insertedId, ...doc },
      });
    } catch (insertError) {
      if (insertError.code === 11000) {
        return res.status(409).json({
          message: "This time slot is already booked. Please choose another slot.",
        });
      }
      throw insertError;
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to submit appointment request" });
  }
});

router.get("/availability", verifyJWT, async (req, res) => {
  try {
    const date = String(req.query.date || "");
    if (!isValidDateString(date)) {
      return res.status(400).json({ message: "Please provide a valid date" });
    }

    const db = await getDb();
    const booked = await db
      .collection("appointments")
      .find({ appointmentDate: date, status: { $in: ACTIVE } })
      .project({ timeSlot: 1 })
      .toArray();
    const taken = new Set(booked.map((b) => b.timeSlot));

    res.json({
      date,
      slots: TIME_SLOTS.map((slot) => ({ slot, available: !taken.has(slot) })),
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to load availability" });
  }
});

router.get("/my", verifyJWT, verifyRole("customer"), async (req, res) => {
  try {
    const db = await getDb();
    const appointments = await db
      .collection("appointments")
      .find({ customerId: req.user.id })
      .sort({ createdAt: -1 })
      .toArray();
    res.json(await attachServices(db, appointments));
  } catch (error) {
    res.status(500).json({ message: "Failed to load your appointments" });
  }
});

router.get("/my/stats", verifyJWT, verifyRole("customer"), async (req, res) => {
  try {
    const db = await getDb();
    const rows = await db
      .collection("appointments")
      .aggregate([
        { $match: { customerId: req.user.id } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray();
    const by = Object.fromEntries(rows.map((r) => [r._id, r.count]));
    res.json({
      total: rows.reduce((sum, r) => sum + r.count, 0),
      pending: by.pending || 0,
      confirmed: by.confirmed || 0,
      cancelled: by.cancelled || 0,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to load statistics" });
  }
});

router.get("/:id", verifyJWT, async (req, res) => {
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
    if (req.user.role !== "admin" && appointment.customerId !== req.user.id) {
      return res
        .status(403)
        .json({ message: "You can only view your own appointments" });
    }

    const [full] = await attachServices(db, [appointment]);
    res.json(full);
  } catch (error) {
    res.status(500).json({ message: "Failed to load appointment" });
  }
});

router.patch("/:id/cancel", verifyJWT, verifyRole("customer"), async (req, res) => {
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
    if (appointment.customerId !== req.user.id) {
      return res
        .status(403)
        .json({ message: "You can only cancel your own appointments" });
    }
    if (appointment.status !== "pending") {
      return res
        .status(400)
        .json({ message: "Only pending appointment requests can be cancelled" });
    }

    const result = await db
      .collection("appointments")
      .updateOne(
        { _id: appointment._id, customerId: req.user.id, status: "pending" },
        { $set: { status: "cancelled" } }
      );

    if (result.matchedCount === 0) {
      return res
        .status(409)
        .json({ message: "Appointment status has changed. Please refresh." });
    }
    res.json({ message: "Appointment request cancelled" });
  } catch (error) {
    res.status(500).json({ message: "Failed to cancel appointment" });
  }
});

export default router;