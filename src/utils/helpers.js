import { CATEGORIES } from "./constants.js";

export const escapeRegex = (text = "") =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const isValidId = (id) => /^[a-f\d]{24}$/i.test(String(id));

export function validateService(body = {}) {
  const serviceName = String(body.serviceName || "").trim();
  const category = String(body.category || "").trim();
  const description = String(body.description || "").trim();
  const image = String(body.image || "").trim();
  const price = Number(body.price);
  const duration = Number(body.duration);
  const status = body.status === "inactive" ? "inactive" : "active";

  if (!serviceName) return { error: "Service name is required" };
  if (!CATEGORIES.includes(category))
    return { error: "Please choose a valid category" };
  if (!description) return { error: "Description is required" };
  if (!Number.isFinite(price) || price <= 0)
    return { error: "Price must be a positive number" };
  if (!Number.isFinite(duration) || duration <= 0)
    return { error: "Duration must be a positive number" };
  if (!/^https?:\/\//i.test(image))
    return { error: "A valid service image is required" };

  return {
    data: { serviceName, category, description, price, duration, image, status },
  };
}