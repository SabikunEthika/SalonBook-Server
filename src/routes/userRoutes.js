import { Router } from "express";
import { verifyJWT } from "../middleware/auth.js";

const router = Router();

router.get("/me", verifyJWT, (req, res) => {
  res.json(req.user);
});

export default router;