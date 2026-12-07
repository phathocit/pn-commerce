import { redirect } from "next/navigation";
import { getSafeReturnUrl } from "@/features/auth/utils/url.util";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const rawReturnUrl = typeof params.returnUrl === "string" ? params.returnUrl : undefined;
  const safeReturn = rawReturnUrl ? getSafeReturnUrl(rawReturnUrl) : undefined;

  const target =
    safeReturn && safeReturn !== "/"
      ? `/?auth=login&returnUrl=${encodeURIComponent(safeReturn)}`
      : "/?auth=login";

  redirect(target);
}
