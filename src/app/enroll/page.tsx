import { EnrollForm } from "@/components/EnrollForm";
import { paymentMode } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Enroll | TexasTradeCE" };

export default function Enroll() {
  return (
    <>
      <h1>Enroll</h1>
      <p>Enter your name exactly as it appears on your TDLR license. We check that this license number has not already taken this TDLR course before you are charged.</p>
      <EnrollForm mock={paymentMode() === "mock"} />
    </>
  );
}
