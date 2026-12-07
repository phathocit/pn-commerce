import { redirect } from "next/navigation";

export default function BrandsPageAlias() {
  redirect("/admin/catalog?tab=brands");
}
