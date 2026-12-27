import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { getStripe } from "../config/stripe.js";
import { verifyJWT, verifyRole } from "../middleware/auth.js";
import { isValidId } from "../utils/helpers.js";

const router = Router();

const clientUrl = () => (process.env.CLIENT_URL || "").split(",")[0].trim();
const currency = () => (process.env.STRIPE_CURRENCY || "usd").trim().toLowerCase();

router.post("/checkout", verifyJWT, verifyRole("customer"), async (req, res) => {
  try {
    const appointmentId = String(req.body.appointmentId || "");
    if (!isValidId(appointmentId)) {
      return res.status(400).json({ message: "Invalid appointment ID" });
    }

    const db = await getDb();
    const appointment = await db
      .collection("appointments")
      .findOne({ _id: new ObjectId(appointmentId) });

    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }
    if (appointment.customerId !== req.user.id) {
      return res
        .status(403)
        .json({ message: "You can only pay for your own appointments" });
    }
    if (appointment.status !== "confirmed") {
      return res
        .status(400)
        .json({ message: "Only confirmed appointments can be paid" });
    }
    if (appointment.paymentStatus === "paid") {
      return res.status(400).json({ message: "This appointment is already paid" });
    }

    const service = await db
      .collection("services")
      .findOne({ _id: new ObjectId(appointment.serviceId) });
    if (!service) {
      return res
        .status(404)
        .json({ message: "The service for this appointment no longer exists" });
    }

    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      customer_email: req.user.email,
      client_reference_id: appointmentId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: currency(),
            unit_amount: Math.round(appointment.servicePrice * 100),
            product_data: {
              name: service.serviceName,
              description: `Appointment on ${appointment.appointmentDate} at ${appointment.timeSlot}`,
            },
          },
        },
      ],
      metadata: { appointmentId, customerId: req.user.id },
      success_url: `${clientUrl()}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl()}/payment/cancel`,
    });

    res.json({ url: session.url });
  } catch (error) {
    console.error("Checkout error:", error.message);
    res.status(500).json({ message: "Could not start the payment. Please try again." });
  }
});

router.get("/status", verifyJWT, verifyRole("customer"), async (req, res) => {
  try {
    const sessionId = String(req.query.session_id || "");
    if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      return res.status(400).json({ message: "Invalid payment session" });
    }

    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    if (session.metadata?.customerId !== req.user.id) {
      return res
        .status(403)
        .json({ message: "This payment does not belong to your account" });
    }

    const db = await getDb();
    const appointmentId = session.metadata.appointmentId;
    const appointment = ObjectId.isValid(appointmentId)
      ? await db.collection("appointments").findOne({ _id: new ObjectId(appointmentId) })
      : null;

    res.json({
      stripePaid: session.payment_status === "paid",
      paymentStatus: appointment?.paymentStatus || "unpaid",
      amount: (session.amount_total || 0) / 100,
      currency: session.currency,
    });
  } catch (error) {
    if (error.statusCode === 404) {
      return res.status(404).json({ message: "Payment session not found" });
    }
    console.error("Payment status error:", error.message);
    res.status(500).json({ message: "Could not check the payment status" });
  }
});

async function recordPayment(db, session, status) {
  const { appointmentId, customerId } = session.metadata || {};
  if (!appointmentId || !customerId) return;

  const now = new Date();
  await db.collection("transactions").updateOne(
    { stripeSessionId: session.id },
    {
      // Keep the record synchronized when Stripe retries an event or when an
      // asynchronous payment changes from failed to paid.
      $set: {
        appointmentId,
        customerId,
        amount: (session.amount_total || 0) / 100,
        currency: session.currency || currency(),
        stripeSessionId: session.id,
        status,
        updatedAt: now,
      },
      $setOnInsert: {
        createdAt: now,
      },
    },
    { upsert: true }
  );

  if (status === "paid" && ObjectId.isValid(appointmentId)) {
    await db
      .collection("appointments")
      .updateOne({ _id: new ObjectId(appointmentId) }, { $set: { paymentStatus: "paid" } });
  }
}

export async function webhookHandler(req, res) {
  let event;
  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.error("Webhook signature verification failed:", error.message);
    return res.status(400).send("Webhook signature verification failed");
  }

  try {
    const session = event.data.object;
    const db = await getDb();

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        if (session.payment_status === "paid") {
          await recordPayment(db, session, "paid");
        }
        break;
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired":
        await recordPayment(db, session, "failed");
        break;
      default:
        break;
    }

    res.json({ received: true });
  } catch (error) {
    console.error("Webhook handling failed:", error.message);
    res.status(500).send("Webhook handler failed");
  }
}

export default router;
