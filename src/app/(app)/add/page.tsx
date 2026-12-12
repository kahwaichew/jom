import { redirect } from "next/navigation";

/** Share target and Add button. Link import lands next; until then, start a trip. */
export default function AddPage() {
  redirect("/trips/new");
}
