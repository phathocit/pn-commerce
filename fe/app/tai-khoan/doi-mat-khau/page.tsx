import { redirect } from "next/navigation";

export default function LegacyChangePasswordPage() {
  redirect("/tai-khoan/?tab=security");
}
