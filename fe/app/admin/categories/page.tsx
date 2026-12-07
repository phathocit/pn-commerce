import { redirect } from "next/navigation";

export default function CategoriesPageAlias() {
  redirect("/admin/catalog?tab=categories");
}
