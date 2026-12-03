export interface CreateBookingInput {
  sessionType: "individual" | "couples";
  format: "video" | "chat" | "async";
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  name: string;
  email: string;
  phone: string;
  note: string;
  consent: boolean;
  locale: string;
}

// Goes through an API route so RLS on bookings and patients stays closed to the public.
export async function createBooking(input: CreateBookingInput) {
  const res = await fetch("/api/bookings/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  const json = await res.json();

  if (!res.ok) {
    if (["SLOT_TAKEN", "TOO_MANY", "TOO_MANY_UPCOMING"].includes(json.error)) throw new Error(json.error);
    throw new Error(json.error || "Failed to create booking");
  }

  return json.booking;
}
