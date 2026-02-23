import { redirect } from "next/navigation";
import { ensureDemoLeague } from "@/lib/db/leagues";
import { isAuthError, requireRequestUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";

export default async function DemoLeagueRedirectPage() {
  let user: Awaited<ReturnType<typeof requireRequestUser>>;
  try {
    user = await requireRequestUser();
  } catch (error) {
    if (isAuthError(error)) {
      redirect(`/login?callbackUrl=${encodeURIComponent("/leagues/demo")}`);
    }
    throw error;
  }

  const league = await ensureDemoLeague(user.id);

  if (!league) {
    redirect("/leagues/new");
  }

  redirect(`/leagues/${league.id}`);
}
