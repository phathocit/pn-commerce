import { NextResponse } from "next/server";
import { getCachedProducts } from "@/lib/api/public-cache";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const productType = params.get("productType")?.trim();
  const query = params.get("q")?.trim().slice(0, 100) ?? "";
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  if (!productType || productType.length > 120) {
    return NextResponse.json({ message: "Loại sản phẩm không hợp lệ." }, { status: 400 });
  }

  try {
    const result = await getCachedProducts({ page, limit: 20, productType, q: query });
    return NextResponse.json({ data: result.data, meta: result.meta });
  } catch {
    return NextResponse.json({ message: "Không tải được danh sách sản phẩm." }, { status: 502 });
  }
}
