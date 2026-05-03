import { SignInForm } from "../../../components/sign-in-form";

/**
 * Server component shell for the sign-in route. The form itself is a
 * client component because submission requires `fetch` + `useRouter`.
 *
 * The `next` query param is handed straight to the form so the user is
 * bounced back to the page that triggered the redirect after sign-in.
 */
export default function SignInPage({
  searchParams,
}: {
  readonly searchParams?: Record<string, string | string[] | undefined>;
}) {
  const rawNext = searchParams?.["next"];
  const next = typeof rawNext === "string" ? rawNext : null;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-mono text-base font-semibold text-ink-800">Sign in</h1>
        <p className="text-xs text-ink-500">
          Use the credentials your operator created via the orcs CLI.
        </p>
      </div>
      <SignInForm next={next} />
    </div>
  );
}
