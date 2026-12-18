import { LoginForm } from "@/components/LoginForm";

export const metadata = { title: "Sign in | TexasTradeCE" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safe = next && /^\/[a-zA-Z0-9/_-]*$/.test(next) ? next : "/course";
  return (
    <>
      <h1>Sign in</h1>
      <p>We email you a one-time code. No password needed.</p>
      <LoginForm next={safe} />
      <p className="muted">TDLR course reviewer? <a href="/login/reviewer">Sign in with username and password</a>.</p>
    </>
  );
}
