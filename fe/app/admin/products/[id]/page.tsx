import { ProductForm } from "../components/product-form";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="h-full w-full min-w-0 overflow-y-auto">
      <div className="space-y-6 pb-8">
      <h2 className="text-xl font-bold text-slate-800">Chỉnh sửa sản phẩm</h2>
      <ProductForm productId={id} />
      </div>
    </div>
  );
}
