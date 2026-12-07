import { ProductForm } from "../components/product-form";

export default function NewProductPage() {
  return (
    <div className="h-full w-full min-w-0 overflow-y-auto">
      <div className="space-y-6 pb-8">
      <h2 className="text-xl font-bold text-slate-800">Tạo sản phẩm mới</h2>
      <ProductForm />
      </div>
    </div>
  );
}
