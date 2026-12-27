import { ObjectId } from "mongodb";

const toObjectIds = (ids) =>
  [...new Set(ids)].filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));

export async function attachServices(db, appointments) {
  const ids = toObjectIds(appointments.map((a) => a.serviceId));
  const services = ids.length
    ? await db.collection("services").find({ _id: { $in: ids } }).toArray()
    : [];
  const map = new Map(services.map((s) => [String(s._id), s]));

  return appointments.map((appointment) => {
    const s = map.get(appointment.serviceId);
    return {
      ...appointment,
      service: s
        ? {
            _id: s._id,
            serviceName: s.serviceName,
            category: s.category,
            image: s.image,
            duration: s.duration,
            price: s.price,
          }
        : null,
    };
  });
}

export async function attachCustomers(db, items) {
  const ids = toObjectIds(items.map((i) => i.customerId));
  const users = ids.length
    ? await db.collection("users").find({ _id: { $in: ids } }).toArray()
    : [];
  const map = new Map(users.map((u) => [String(u._id), u]));

  return items.map((item) => {
    const u = map.get(item.customerId);
    return {
      ...item,
      customer: u
        ? {
            _id: u._id,
            name: u.name,
            email: u.email,
            image: u.image || "",
            phone: u.phone || "",
          }
        : null,
    };
  });
}