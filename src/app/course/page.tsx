import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { loadCourseState } from "@/lib/course";
import { tdlrApproved } from "@/lib/env";
import { CoursePlayer } from "@/components/CoursePlayer";

export const dynamic = "force-dynamic";
export const metadata = { title: "My course | TexasTradeCE" };

export default async function Course() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/course");
  const state = await loadCourseState(user);
  if (!state) {
    return (
      <>
        <h1>No enrollment yet</h1>
        <p>We could not find an enrollment for {user.email}. <a href="/enroll">Enroll</a> or <a href="/redeem">redeem a voucher</a>.</p>
      </>
    );
  }
  return <CoursePlayer initial={state} approved={tdlrApproved()} name={`${user.legal_first_name} ${user.legal_last_name}`} />;
}
