import { RedeemForm } from "@/components/RedeemForm";

export const metadata = { title: "Redeem a voucher | TexasTradeCE" };

export default function Redeem() {
  return (
    <>
      <h1>Redeem a voucher</h1>
      <p>Your employer bought a seat for you. Enter the voucher code and your own license details.</p>
      <RedeemForm />
    </>
  );
}
