import { redirect } from "next/navigation";

export default function PostsPageAlias() {
  redirect("/admin/content?tab=posts");
}
