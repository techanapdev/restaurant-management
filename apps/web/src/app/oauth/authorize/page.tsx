import { Suspense } from "react";
import type { Metadata } from "next";
import { grantScopes, isLoopback } from "@rm/platform/oauth";
import { owns } from "@rm/platform/rbac";
import { Skeleton } from "@/components/ui";
import { signOut } from "@/app/login/actions";
import { getAccess, getReachableTenants, getUser } from "@/lib/dal";
import { rateLimitWait } from "@/lib/api/rate-limit";
import { AllowAppScreen } from "@/modules/connections/allow-app-screen";
import { AppRequest } from "@/modules/connections/schema";
import { backTo, findClient, requestProblem } from "@/modules/connections/server/oauth-service";
import { AppRequestProblem } from "@/modules/connections/ui/app-request-problem";

export const metadata: Metadata = { title: "เชื่อมแอป AI กับร้าน", robots: { index: false } };

type Props = PageProps<"/oauth/authorize">;

/** An AI app sent the owner here to be let in. */
export default function AuthorizePage({ searchParams }: Props) {
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-10 sm:py-16">
      <Suspense fallback={<Skeleton className="h-[32rem]" />}>
        <Ask searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Ask({ searchParams }: { searchParams: Props["searchParams"] }) {
  const user = await getUser();
  const parsed = AppRequest.safeParse(await searchParams);
  if (!parsed.success) return <AppRequestProblem />;
  if ((await rateLimitWait([{ bucket: "oauth_consent_user", key: user.id }])) > 0) return <AppRequestProblem busy />;
  const request = parsed.data;
  const [client, { scopes }, tenants] = await Promise.all([findClient(request.client_id, request.redirect_uri), getAccess(), getReachableTenants()]);
  if (!client) return <AppRequestProblem />;
  // Never sent back by itself: a link could use that to bounce people to any site from our address.
  const problem = requestProblem(request);
  if (problem) return <AppRequestProblem back={{ name: client.name, href: backTo(request.redirect_uri, { error: problem, state: request.state }) }} />;

  return (
    <AllowAppScreen
      app={{ name: client.name, site: new URL(client.id).hostname, returnsTo: new URL(request.redirect_uri).hostname, onThisComputer: isLoopback(request.redirect_uri) }}
      shops={tenants.filter((t) => owns(scopes, t.id)).map(({ id, name, branches }) => ({ id, name, branches }))}
      asked={grantScopes(request.scope) ?? []}
      request={request}
      declineHref={backTo(request.redirect_uri, { error: "access_denied", state: request.state })}
      email={user.email}
      signOut={signOut}
    />
  );
}
