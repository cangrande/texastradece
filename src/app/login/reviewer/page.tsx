import { ReviewerLoginForm } from "@/components/ReviewerLoginForm";

export const metadata = { title: "TDLR reviewer sign in | TexasTradeCE", robots: { index: false } };

export default function ReviewerLogin() {
  return (
    <>
      <h1>TDLR course reviewer sign in</h1>
      <p>
        For Texas Department of Licensing and Regulation course evaluators. All 8 lessons are unlocked for inspection. Students sign in{" "}
        <a href="/login">here</a> with an emailed code.
      </p>
      <ReviewerLoginForm />
    </>
  );
}
