import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { verifyJWT, verifyRole } from "../middleware/auth.js";
import { attachCustomers, attachServices } from "../utils/joins.js";

const router = Router();

router.get("/stats", verifyJWT, verifyRole("admin"), async (req, res) => {
  try {
    const db = await getDb();
    const [
      totalCustomers,
      totalActiveServices,
      totalAppointments,
      pendingAppointments,
      confirmedAppointments,
      totalSuccessfulPayments,
      revenueRows,
    ] = await Promise.all([
      db.collection("users").countDocuments({ role: { $ne: "admin" } }),
      db.collection("services").countDocuments({ status: "active" }),
      db.collection("appointments").countDocuments(),
      db.collection("appointments").countDocuments({ status: "pending" }),
      db.collection("appointments").countDocuments({ status: "confirmed" }),
      db.collection("transactions").countDocuments({ status: "paid" }),
      db
        .collection("transactions")
        .aggregate([
          { $match: { status: "paid" } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ])
        .toArray(),
    ]);

    res.json({
      totalCustomers,
      totalActiveServices,
      totalAppointments,
      pendingAppointments,
      confirmedAppointments,
      totalSuccessfulPayments,
      totalRevenue: revenueRows[0]?.total || 0,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to load dashboard statistics" });
  }
});

router.get("/transactions", verifyJWT, verifyRole("admin"), async (req, res) => {
  try {
    const db = await getDb();
    const transactions = await db
      .collection("transactions")
      .find()
      .sort({ createdAt: -1 })
      .toArray();

    const appointmentIds = [...new Set(transactions.map((t) => t.appointmentId))]
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    const appointments = appointmentIds.length
      ? await db
          .collection("appointments")
          .find({ _id: { $in: appointmentIds } })
          .toArray()
      : [];
    const withServices = await attachServices(db, appointments);
    const appointmentMap = new Map(withServices.map((a) => [String(a._id), a]));

    const withCustomers = await attachCustomers(db, transactions);
    res.json(
      withCustomers.map((t) => {
        const a = appointmentMap.get(t.appointmentId);
        return {
          ...t,
          service: a?.service || null,
          appointmentDate: a?.appointmentDate || null,
          timeSlot: a?.timeSlot || null,
        };
      })
    );
  } catch (error) {
    res.status(500).json({ message: "Failed to load transactions" });
  }
});

export default router;