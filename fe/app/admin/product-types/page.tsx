import { redirect } from "next/navigation";

export default function ProductTypesPageAlias() {
  redirect("/admin/catalog?tab=product-types");
}
