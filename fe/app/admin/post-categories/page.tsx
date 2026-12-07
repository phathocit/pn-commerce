import { redirect } from "next/navigation";

export default function PostCategoriesPageAlias() {
  redirect("/admin/content?tab=taxonomy");
}
