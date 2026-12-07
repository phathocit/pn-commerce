"use client";

import { useEffect, useState, useRef, FormEvent } from "react";
import Image from "next/image";
import {
  getAdminCategories,
  createCategory,
  updateCategory,
  uploadStorageImage,
  AdminCategory,
} from "@/lib/api/admin";
import { getMediaUrl } from "@/lib/api/products";
import {
  Upload,
  Trash2,
  RotateCcw,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Folder,
  Search,
  Crop,
} from "lucide-react";
import { AdminPagination } from "../components/admin-list-controls";
import { AdminScrollArea } from "../components/admin-scroll-area";
import { ImageCropDialog } from "@/features/posts/components/image-crop-dialog";

type ImageState = {
  storageKey: string | null;
  alt: string;
  previewUrl: string | null;
  status: "idle" | "uploading" | "success" | "error";
  errorMessage?: string;
  file?: File | null;
};

const EMPTY_IMAGE_STATE: ImageState = {
  storageKey: null,
  alt: "",
  previewUrl: null,
  status: "idle",
  file: null,
};

function buildCategoryTree(categories: AdminCategory[], excludeId?: string) {
  const options: { id: string; name: string; level: number }[] = [];
  const map = new Map<string, AdminCategory[]>();

  categories.forEach((c) => {
    const pId = c.parentId || "root";
    if (!map.has(pId)) map.set(pId, []);
    map.get(pId)!.push(c);
  });

  function traverse(parentId: string, level: number) {
    const children = map.get(parentId) || [];
    children.forEach((child) => {
      if (child.id === excludeId) return; // Skip self and all its descendants
      options.push({ id: child.id, name: child.name, level });
      traverse(child.id, level + 1);
    });
  }

  traverse("root", 0);
  return options;
}

export function CategoriesManager() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [loadingCategories, setLoadingCategories] = useState(true);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [parentId, setParentId] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  // Image state
  const [imageState, setImageState] = useState<ImageState>(EMPTY_IMAGE_STATE);
  const [savedInitialImage, setSavedInitialImage] = useState<ImageState>(EMPTY_IMAGE_STATE);
  const [imageToCrop, setImageToCrop] = useState<File | null>(null);
  const previewUrls = useRef(new Set<string>());
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => previewUrls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const fetchCategories = async () => {
    setLoadingCategories(true);
    setFetchError(null);
    try {
      const data = await getAdminCategories();
      setCategories(data);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Không thể tải danh sách danh mục");
    } finally {
      setLoadingCategories(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input value so re-selecting same file triggers change
    if (fileInputRef.current) fileInputRef.current.value = "";
    setImageToCrop(file);
  };

  const editCategoryImage = async () => {
    if (!imageState.previewUrl) return;
    try {
      if (imageState.file) { setImageToCrop(imageState.file); return; }
      const response = await fetch(getMediaUrl(imageState.storageKey || ""));
      if (!response.ok) throw new Error("Không tải được ảnh danh mục hiện tại.");
      const blob = await response.blob();
      const type = blob.type.startsWith("image/") ? blob.type : "image/jpeg";
      setImageToCrop(new File([blob], "category-image.jpg", { type }));
    } catch (cause) {
      setImageState((current) => ({ ...current, errorMessage: cause instanceof Error ? cause.message : "Không thể mở ảnh để chỉnh sửa." }));
    }
  };

  const uploadCroppedCategoryImage = async (file: File) => {
    const previewUrl = URL.createObjectURL(file);
    previewUrls.current.add(previewUrl);
    setImageState({ ...imageState, alt: imageState.alt || file.name.replace(/-edited\.[^.]+$/, "").replace(/\.[^.]+$/, ""), previewUrl, status: "uploading", file });
    await uploadFile(file, previewUrl);
    setImageToCrop(null);
  };

  const uploadFile = async (file: File, previewUrl: string) => {
    try {
      const uploaded = await uploadStorageImage(file, "categories");
      setImageState((prev) => ({
        ...prev,
        storageKey: uploaded.objectKey,
        previewUrl,
        status: "success",
        errorMessage: undefined,
      }));
    } catch (err) {
      setImageState((prev) => ({
        ...prev,
        status: "error",
        errorMessage: err instanceof Error ? err.message : "Lỗi tải ảnh lên",
      }));
    }
  };

  const handleRetryUpload = () => {
    if (imageState.file && imageState.previewUrl) {
      setImageState((prev) => ({ ...prev, status: "uploading", errorMessage: undefined }));
      uploadFile(imageState.file, imageState.previewUrl);
    }
  };

  const handleRemoveImage = () => {
    setImageState({
      storageKey: null,
      alt: "",
      previewUrl: null,
      status: "idle",
      file: null,
    });
  };

  const handleUndoImage = () => {
    setImageState(savedInitialImage);
  };

  const isImageModified =
    imageState.storageKey !== savedInitialImage.storageKey ||
    imageState.alt !== savedInitialImage.alt ||
    imageState.status !== savedInitialImage.status;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (imageState.status === "uploading") {
      alert("Vui lòng đợi ảnh tải lên hoàn tất trước khi lưu!");
      return;
    }
    if (imageState.status === "error") {
      alert("Ảnh tải lên đang bị lỗi. Vui lòng thử lại hoặc gỡ ảnh trước khi lưu!");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name,
        slug,
        parentId: parentId ? parentId : null,
        imageStorageKey: imageState.storageKey || null,
        imageAlt: imageState.storageKey ? imageState.alt || null : null,
      };

      if (editingId) {
        await updateCategory(editingId, payload);
      } else {
        await createCategory(payload);
      }
      resetForm();
      fetchCategories();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Thao tác thất bại");
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (cat: AdminCategory) => {
    setEditingId(cat.id);
    setName(cat.name);
    setSlug(cat.slug);
    setParentId(cat.parentId || "");

    const initialImg: ImageState = {
      storageKey: cat.imageStorageKey || null,
      alt: cat.imageAlt || "",
      previewUrl: cat.imageStorageKey ? getMediaUrl(cat.imageStorageKey) : null,
      status: cat.imageStorageKey ? "success" : "idle",
      file: null,
    };
    setImageState(initialImg);
    setSavedInitialImage(initialImg);
  };

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setSlug("");
    setParentId("");
    setImageState(EMPTY_IMAGE_STATE);
    setSavedInitialImage(EMPTY_IMAGE_STATE);
  };

  const categoryOptions = buildCategoryTree(categories, editingId || undefined);
  const displayTree = buildCategoryTree(categories);
  const filteredTree = displayTree.filter((item) => {
    const record = categories.find((category) => category.id === item.id);
    return `${item.name} ${record?.slug ?? ""}`.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi"));
  });
  const categoryPages = Math.max(1, Math.ceil(filteredTree.length / 20));
  const pagedTree = filteredTree.slice((page - 1) * 20, page * 20);

  return (
    <>
    <div className="flex h-full min-h-0 w-full flex-col gap-4">
      <div className="flex shrink-0 items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Quản lý Danh mục</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Quản lý cấu trúc danh mục, ảnh đại diện và liên kết sản phẩm
          </p>
        </div>
      </div>

      {fetchError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h4 className="font-bold">Lỗi tải dữ liệu danh mục</h4>
            <p className="mt-1 text-xs">{fetchError}</p>
            <button
              onClick={fetchCategories}
              className="mt-2 inline-flex items-center gap-1.5 rounded bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-200"
            >
              <RefreshCw className="w-3 h-3" /> Thử lại
            </button>
          </div>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-[minmax(300px,1fr)_minmax(0,2fr)]">
        {/* Form Tạo/Sửa Danh mục */}
        <div className="col-span-1 overflow-auto bg-white p-5 rounded-[2px] shadow-xs border border-slate-200">
          <h3 className="font-bold text-lg mb-4 text-slate-800">
            {editingId ? "Sửa danh mục" : "Thêm danh mục mới"}
          </h3>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1 text-slate-700">
                Tên danh mục <span className="text-red-500">*</span>
              </label>
              <input
                required
                disabled={Boolean(fetchError) || loading}
                className="w-full p-2 border border-slate-300 rounded text-sm focus:outline-hidden focus:border-vnx-primary disabled:bg-slate-100 disabled:cursor-not-allowed"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editingId && !slug) {
                    setSlug(
                      e.target.value
                        .toLowerCase()
                        .normalize("NFD")
                        .replace(/[\u0300-\u036f]/g, "")
                        .replace(/[đĐ]/g, "d")
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-+|-+$/g, "")
                    );
                  }
                }}
                placeholder="VD: Bo mạch chủ"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1 text-slate-700">
                Đường dẫn (Slug) <span className="text-red-500">*</span>
              </label>
              <input
                required
                disabled={Boolean(fetchError) || loading}
                className="w-full p-2 border border-slate-300 rounded text-sm focus:outline-hidden focus:border-vnx-primary disabled:bg-slate-100 disabled:cursor-not-allowed font-mono"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="VD: bo-mach-chu"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1 text-slate-700">
                Danh mục cha
              </label>
              <select
                disabled={Boolean(fetchError) || loading}
                className="w-full p-2 border border-slate-300 rounded text-sm focus:outline-hidden focus:border-vnx-primary disabled:bg-slate-100 disabled:cursor-not-allowed"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">-- Không có (Danh mục gốc) --</option>
                {categoryOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {"—".repeat(opt.level)} {opt.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Mục Ảnh đại diện Category */}
            <div className="pt-2 border-t border-slate-200">
              <label className="block text-sm font-bold text-slate-800 mb-2">
                Ảnh đại diện danh mục
              </label>

              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                disabled={Boolean(fetchError) || loading}
              />

              {imageState.previewUrl ? (
                <div className="space-y-3">
                  <div className="relative flex items-center gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50">
                    <div className="relative w-20 h-20 bg-white rounded border border-slate-200 overflow-hidden shrink-0">
                      <Image
                        src={imageState.previewUrl}
                        alt={imageState.alt || "Category preview"}
                        fill
                        className="object-contain p-1"
                        unoptimized
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1.5">
                        {imageState.status === "uploading" && (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-600 font-medium">
                            <RefreshCw className="w-3 h-3 animate-spin" /> Đang tải ảnh...
                          </span>
                        )}
                        {imageState.status === "success" && (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Sẵn sàng lưu
                          </span>
                        )}
                        {imageState.status === "error" && (
                          <span className="inline-flex items-center gap-1 text-xs text-red-600 font-medium">
                            <AlertCircle className="w-3.5 h-3.5" /> Lỗi tải lên
                          </span>
                        )}
                      </div>

                      {imageState.errorMessage && (
                        <p className="text-xs text-red-500 mb-2 truncate">
                          {imageState.errorMessage}
                        </p>
                      )}

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={imageState.status === "uploading" || loading}
                          className="px-2.5 py-1 text-xs font-semibold rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          Thay ảnh
                        </button>
                        <button type="button" onClick={() => void editCategoryImage()} disabled={imageState.status === "uploading" || loading} className="px-2.5 py-1 text-xs font-semibold rounded border border-blue-200 bg-white text-vnx-primary hover:bg-[#edf7dc] disabled:opacity-50"><Crop className="mr-1 inline h-3 w-3" /> Chỉnh ảnh</button>
                        <button
                          type="button"
                          onClick={handleRemoveImage}
                          disabled={imageState.status === "uploading" || loading}
                          className="px-2.5 py-1 text-xs font-semibold rounded border border-red-200 bg-white text-red-600 hover:bg-red-50 inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" /> Gỡ ảnh
                        </button>
                        {isImageModified && (
                          <button
                            type="button"
                            onClick={handleUndoImage}
                            disabled={imageState.status === "uploading" || loading}
                            className="px-2.5 py-1 text-xs font-semibold rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1 disabled:opacity-50"
                            title="Hoàn tác về ảnh ban đầu"
                          >
                            <RotateCcw className="w-3 h-3" /> Hoàn tác
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {imageState.status === "error" && (
                    <button
                      type="button"
                      onClick={handleRetryUpload}
                      className="w-full py-1.5 text-xs font-semibold rounded bg-red-100 text-red-700 hover:bg-red-200 flex items-center justify-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" /> Thử tải lại ảnh
                    </button>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Mô tả ảnh (Alt text)
                    </label>
                    <input
                      type="text"
                      className="w-full p-1.5 border border-slate-300 rounded text-xs focus:outline-hidden focus:border-vnx-primary"
                      value={imageState.alt}
                      onChange={(e) =>
                        setImageState((prev) => ({ ...prev, alt: e.target.value }))
                      }
                      placeholder="VD: Danh mục bo mạch chủ chính hãng"
                    />
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => {
                    if (!fetchError && !loading) fileInputRef.current?.click();
                  }}
                  className={`border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-colors ${
                    fetchError || loading
                      ? "border-slate-200 bg-slate-50 cursor-not-allowed text-slate-400"
                      : "border-slate-300 hover:border-vnx-primary hover:bg-[#edf7dc]/30 text-slate-600"
                  }`}
                >
                  <Upload className="w-6 h-6 mx-auto mb-1.5 text-slate-400" />
                  <p className="text-xs font-semibold">Bấm để chọn 1 ảnh đại diện</p>
                  <p className="text-xs text-slate-400 mt-0.5">PNG, JPG, WebP hoặc SVG</p>
                  {isImageModified && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUndoImage();
                      }}
                      className="mt-2.5 px-2 py-0.5 text-xs font-medium rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> Hoàn tác ảnh cũ
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={
                  Boolean(fetchError) ||
                  loading ||
                  imageState.status === "uploading" ||
                  imageState.status === "error"
                }
                className="flex-1 bg-vnx-primary text-white p-2.5 rounded font-bold hover:bg-vnx-primary-hover disabled:bg-blue-300 disabled:cursor-not-allowed text-sm"
              >
                {loading
                  ? "Đang lưu..."
                  : imageState.status === "uploading"
                  ? "Đang tải ảnh..."
                  : "Lưu danh mục"}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  disabled={loading}
                  className="px-4 bg-slate-200 text-slate-800 p-2.5 rounded font-semibold hover:bg-slate-300 text-sm"
                >
                  Hủy
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Danh sách Danh mục */}
        <div className="flex min-h-0 flex-col col-span-1 bg-white rounded-[2px] shadow-xs border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-700">
              Cây danh mục hệ thống ({categories.length})
            </h3>
            <div className="flex items-center gap-2">
            <label className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400"/><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Tìm tên hoặc slug" className="h-9 w-52 rounded-[2px] border border-slate-300 bg-white pl-8 pr-2 text-xs"/></label>
            <button type="button" aria-label="Làm mới danh mục" title="Làm mới" onClick={() => void fetchCategories()} className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 bg-white hover:bg-slate-100"><RefreshCw className={`h-4 w-4 ${loadingCategories ? "animate-spin" : ""}`}/></button>
            {loadingCategories && (
              <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                <RefreshCw className="w-3 h-3 animate-spin" /> Đang cập nhật...
              </span>
            )}
            </div>
          </div>

          <AdminScrollArea><table className="w-full text-sm text-left">
            <thead className="sticky top-0 z-[1] bg-slate-50/50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 w-16 text-center">Ảnh</th>
                <th className="px-6 py-3">Cấu trúc danh mục</th>
                <th className="px-6 py-3">Slug</th>
                <th className="px-6 py-3 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedTree.map((c) => {
                const originalCat = categories.find((cat) => cat.id === c.id)!;
                const hasImage = Boolean(originalCat?.imageStorageKey);
                const imageUrl = hasImage
                  ? getMediaUrl(originalCat.imageStorageKey!)
                  : null;

                return (
                  <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* Cột Ảnh đại diện: Có ảnh thì hiện ảnh, không thì dùng placeholder trung tính */}
                    <td className="px-4 py-3 text-center">
                      <div className="w-10 h-10 rounded border border-slate-200 bg-slate-50 flex items-center justify-center mx-auto overflow-hidden relative">
                        {imageUrl ? (
                          <Image
                            src={imageUrl}
                            alt={originalCat.imageAlt || originalCat.name}
                            fill
                            className="object-contain p-0.5"
                            unoptimized
                          />
                        ) : (
                          <Folder className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                    </td>

                    <td className="px-6 py-3 font-medium text-slate-800">
                      <div className="flex items-center gap-1.5">
                        {c.level > 0 && (
                          <span className="text-slate-300 font-mono">
                            {"—".repeat(c.level)}
                          </span>
                        )}
                        <span>{c.name}</span>
                      </div>
                    </td>

                    <td className="px-6 py-3 font-mono text-xs text-slate-500">
                      {originalCat.slug}
                    </td>

                    <td className="px-6 py-3 text-right">
                      <button
                        onClick={() => handleEdit(originalCat)}
                        className="text-vnx-primary hover:text-vnx-primary hover:underline font-semibold text-xs px-2.5 py-1 rounded hover:bg-[#edf7dc] transition-colors"
                      >
                        Sửa
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredTree.length === 0 && !loadingCategories && (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-slate-500">
                    <Folder className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    Chưa có danh mục nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table></AdminScrollArea><AdminPagination page={page} pages={categoryPages} total={filteredTree.length} label="danh mục" onPageChange={setPage}/>
        </div>
      </div>
    </div>
    {imageToCrop && <ImageCropDialog file={imageToCrop} title="Chỉnh sửa ảnh danh mục" onCancel={() => setImageToCrop(null)} onConfirm={uploadCroppedCategoryImage} />}
    </>
  );
}
