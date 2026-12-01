import { createRemoteJWKSet, jwtVerify } from "jose";
import { getDb } from "../config/db.js";
import { ObjectId } from "mongodb";

let jwks;

function getJwks() {
  if (!jwks) {
    jwks = createRemoteJWKSet(
      new URL(`${process.env.AUTH_URL}/api/auth/jwks`)
    );
  }
  return jwks;
}

export async function verifyJWT(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Unauthorized: token missing" });
    }

    const token = header.slice(7);
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: process.env.AUTH_URL,
    });

    const db = await getDb();
    const filters = [{ id: payload.sub }];
    if (ObjectId.isValid(payload.sub)) {
      filters.push({ _id: new ObjectId(payload.sub) });
    }

    const user = await db.collection("users").findOne({ $or: filters });
    if (!user) {
      return res.status(401).json({ message: "Unauthorized: user not found" });
    }
    if (user.isBlocked) {
      return res
        .status(403)
        .json({ message: "Your account has been blocked", code: "BLOCKED" });
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      image: user.image || "",
      role: user.role || "customer",
    };
    next();
  } catch (error) {
    console.error("JWT verification failed:", error.message);
    res.status(401).json({ message: "Unauthorized: invalid or expired token" });
  }
}

export function verifyRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return res
        .status(403)
        .json({ message: "Forbidden: you do not have access to this resource" });
    }
    next();
  };
}