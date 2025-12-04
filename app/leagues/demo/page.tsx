import { redirect } from "next/navigation";
import { ensureDemoLeague } from "@/lib/db/leagues";
import { requireRequestUser } from "@/lib/current-user";

export default async function DemoLeagueRedirectPage() {
  const user = await requireRequestUser();
  const league = await ensureDemoLeague(user.id);

  if (!league) {
    redirect("/leagues/new");
  }

  redirect(`/leagues/${league.id}`);
}
