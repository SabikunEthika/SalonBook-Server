import { Router } from "express";
import { getDb } from "../config/db.js";
import { CATEGORIES } from "../utils/constants.js";
import { escapeRegex } from "../utils/helpers.js";

const router = Router();

router.get("/categories", async (req, res) => {
  try {
    const db = await getDb();
    const counts = await db
      .collection("services")
      .aggregate([
        { $match: { status: "active" } },
        { $group: { _id: "$category", count: { $sum: 1 } } },
      ])
      .toArray();
    const map = Object.fromEntries(counts.map((c) => [c._id, c.count]));
    res.json(CATEGORIES.map((name) => ({ name, count: map[name] || 0 })));
  } catch (error) {
    res.status(500).json({ message: "Failed to load categories" });
  }
});

router.get("/services", async (req, res) => {
  try {
    const search = String(req.query.search || "").trim();
    const category = String(req.query.category || "").trim();
    const sort = String(req.query.sort || "");
    const limit = Number(req.query.limit);

    const filter = { status: "active" };
    if (search) {
      filter.serviceName = { $regex: escapeRegex(search), $options: "i" };
    }
    if (category) filter.category = category;

    let sortOption = { createdAt: -1 };
    if (sort === "price_asc") sortOption = { price: 1 };
    if (sort === "price_desc") sortOption = { price: -1 };

    const db = await getDb();
    let cursor = db.collection("services").find(filter).sort(sortOption);
    if (Number.isInteger(limit) && limit > 0) {
      cursor = cursor.limit(Math.min(limit, 100));
    }

    res.json(await cursor.toArray());
  } catch (error) {
    res.status(500).json({ message: "Failed to load services" });
  }
});

export default router;