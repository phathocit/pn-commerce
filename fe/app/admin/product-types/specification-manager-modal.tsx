"use client";

import { useCallback, useState, useEffect, FormEvent } from "react";
import { confirmAdminModalClose } from "@/lib/confirm-admin-modal-close";
import { AdminLoadingPanel } from "@/components/shared/route-skeletons";
import {
  X,
  Plus,
  Trash2,
  Check,
  Filter,
  Layers,
  Settings,
  AlertCircle,
} from "lucide-react";
import {
  AdminProductType,
  AdminSpecificationGroup,
  AdminSpecificationDefinition,
  getProductTypeSpecifications,
  createSpecificationGroup,
  deleteSpecificationGroup,
  createSpecificationDefinition,
  updateSpecificationDefinition,
  deleteSpecificationDefinition,
  createSpecificationOption,
  deleteSpecificationOption,
} from "@/lib/api/admin";

interface Props {
  productType: AdminProductType;
  onClose: () => void;
}

export function SpecificationManagerModal({ productType, onClose }: Props) {
  const [groups, setGroups] = useState<AdminSpecificationGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Group creation state
  const [newGroupName, setNewGroupName] = useState("");
  const [isAddingGroup, setIsAddingGroup] = useState(false);

  // Definition creation state
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [defKey, setDefKey] = useState("");
  const [defLabel, setDefLabel] = useState("");
  const [defDataType, setDefDataType] = useState<"TEXT" | "NUMBER" | "BOOLEAN" | "SELECT">("SELECT");
  const [defUnit, setDefUnit] = useState("");
  const [defIsRequired, setDefIsRequired] = useState(false);
  const [defIsFilterable, setDefIsFilterable] = useState(true);
  const [defOptionsString, setDefOptionsString] = useState(""); // e.g. "8GB, 16GB, 32GB"

  // Option creation state for existing definition
  const [activeDefForOption, setActiveDefForOption] = useState<string | null>(null);
  const [newOptValue, setNewOptValue] = useState("");
  const [newOptLabel, setNewOptLabel] = useState("");

  const loadSpecs = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getProductTypeSpecifications(productType.id);
      setGroups(data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Không thể tải thông số kỹ thuật");
    } finally {
      setLoading(false);
    }
  }, [productType.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadSpecs(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSpecs]);

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      await createSpecificationGroup({
        productTypeId: productType.id,
        name: newGroupName.trim(),
        sortOrder: groups.length,
      });
      setNewGroupName("");
      setIsAddingGroup(false);
      await loadSpecs();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Lỗi tạo nhóm");
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!confirm("Bạn có chắc chắn muốn xóa nhóm này?")) return;
    try {
      await deleteSpecificationGroup(groupId);
      await loadSpecs();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Không thể xóa nhóm (có thể nhóm đang chứa thông số)");
    }
  };

  const handleCreateDefinition = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedGroupId || !defKey.trim() || !defLabel.trim()) return;

    try {
      const options =
        defDataType === "SELECT" && defOptionsString.trim()
          ? defOptionsString
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
              .map((val, idx) => ({
                value: val,
                label: val,
                sortOrder: idx,
              }))
          : undefined;

      await createSpecificationDefinition({
        groupId: selectedGroupId,
        key: defKey.trim().toLowerCase(),
        label: defLabel.trim(),
        dataType: defDataType,
        unit: defUnit.trim() || undefined,
        isRequired: defIsRequired,
        isFilterable: defIsFilterable,
        options,
      });

      // Reset form
      setSelectedGroupId(null);
      setDefKey("");
      setDefLabel("");
      setDefUnit("");
      setDefOptionsString("");
      setDefIsFilterable(true);
      setDefIsRequired(false);
      await loadSpecs();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Lỗi tạo thông số kỹ thuật");
    }
  };

  const handleDeleteDefinition = async (defId: string) => {
    if (!confirm("Bạn có chắc chắn muốn xóa thông số này?")) return;
    try {
      await deleteSpecificationDefinition(defId);
      await loadSpecs();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Không thể xóa thông số (có thể đang được sản phẩm sử dụng)");
    }
  };

  const handleToggleFilterable = async (def: AdminSpecificationDefinition) => {
    try {
      await updateSpecificationDefinition(def.id, {
        isFilterable: !def.isFilterable,
      });
      await loadSpecs();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Lỗi cập nhật trạng thái lọc");
    }
  };

  const handleAddOptionToDef = async (defId: string) => {
    if (!newOptValue.trim()) return;
    try {
      await createSpecificationOption({
        specificationDefinitionId: defId,
        value: newOptValue.trim(),
        label: newOptLabel.trim() || newOptValue.trim(),
      });
      setNewOptValue("");
      setNewOptLabel("");
      setActiveDefForOption(null);
      await loadSpecs();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Lỗi thêm tùy chọn");
    }
  };

  const handleDeleteOption = async (optId: string) => {
    if (!confirm("Xóa tùy chọn này?")) return;
    try {
      await deleteSpecificationOption(optId);
      await loadSpecs();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Không thể xóa tùy chọn đang dùng");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-in fade-in">
      <div className="flex h-[90vh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-100 text-vnx-primary">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-800">
                Quản lý thông số kỹ thuật: {productType.name}
              </h3>
              <p className="text-xs text-slate-500 font-mono">Slug: {productType.slug}</p>
            </div>
          </div>
          <button
            onClick={() => confirmAdminModalClose(onClose)}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-4 text-sm text-red-700 border border-red-200">
              <AlertCircle className="h-5 w-5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? <AdminLoadingPanel rows={4} /> : (
            <div className="space-y-6">
              {/* Add Group Bar */}
              <div className="flex items-center justify-between bg-slate-50 p-4 rounded-lg border border-slate-200">
                <span className="font-semibold text-sm text-slate-700">
                  Nhóm thông số kỹ thuật ({groups.length})
                </span>
                {!isAddingGroup ? (
                  <button
                    onClick={() => setIsAddingGroup(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-vnx-primary rounded hover:bg-vnx-primary-hover transition"
                  >
                    <Plus className="h-3.5 w-3.5" /> Thêm nhóm mới
                  </button>
                ) : (
                  <form onSubmit={handleCreateGroup} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Tên nhóm (VD: Bộ nhớ, Hiển thị)"
                      className="px-3 py-1 text-sm border rounded focus:ring-1 focus:ring-vnx-primary"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="px-3 py-1 text-xs font-bold text-white bg-green-600 rounded hover:bg-green-700"
                    >
                      Lưu
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingGroup(false)}
                      className="px-3 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded"
                    >
                      Hủy
                    </button>
                  </form>
                )}
              </div>

              {/* Group list */}
              {groups.length === 0 ? (
                <div className="text-center py-12 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                  <Layers className="h-10 w-10 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">Chưa có nhóm thông số nào</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Hãy bấm &quot;Thêm nhóm mới&quot; để bắt đầu định nghĩa các trường kỹ thuật cho loại sản phẩm này.
                  </p>
                </div>
              ) : (
                groups.map((group) => (
                  <div
                    key={group.id}
                    className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-sm"
                  >
                    {/* Group Header */}
                    <div className="flex items-center justify-between px-4 py-3 bg-slate-100/70 border-b border-slate-200">
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-vnx-primary" />
                        <span className="font-bold text-slate-800 text-sm">{group.name}</span>
                        <span className="text-xs text-slate-500">
                          ({group.definitions?.length || 0} thông số)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedGroupId(group.id)}
                          className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-vnx-primary bg-blue-50 hover:bg-[#e4f2cd] rounded transition"
                        >
                          <Plus className="h-3.5 w-3.5" /> Thêm thông số
                        </button>
                        <button
                          onClick={() => handleDeleteGroup(group.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded transition"
                          title="Xóa nhóm"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* New Definition Form for this Group */}
                    {selectedGroupId === group.id && (
                      <form
                        onSubmit={handleCreateDefinition}
                        className="p-4 bg-blue-50/50 border-b border-blue-200 space-y-3"
                      >
                        <div className="font-semibold text-xs text-blue-800 uppercase tracking-wider">
                          Thêm thông số vào nhóm &quot;{group.name}&quot;
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              Key (mã lọc URL) *
                            </label>
                            <input
                              required
                              type="text"
                              placeholder="dung_luong"
                              className="w-full text-xs p-2 border rounded font-mono"
                              value={defKey}
                              onChange={(e) => setDefKey(e.target.value)}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              Tên hiển thị *
                            </label>
                            <input
                              required
                              type="text"
                              placeholder="Dung lượng"
                              className="w-full text-xs p-2 border rounded"
                              value={defLabel}
                              onChange={(e) => setDefLabel(e.target.value)}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              Kiểu dữ liệu
                            </label>
                            <select
                              className="w-full text-xs p-2 border rounded bg-white"
                              value={defDataType}
                              onChange={(e) => setDefDataType(e.target.value as typeof defDataType)}
                            >
                              <option value="SELECT">Tùy chọn (SELECT / Enum)</option>
                              <option value="TEXT">Văn bản (TEXT)</option>
                              <option value="NUMBER">Số (NUMBER)</option>
                              <option value="BOOLEAN">Đúng/Sai (BOOLEAN)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              Đơn vị (tùy chọn)
                            </label>
                            <input
                              type="text"
                              placeholder="GB, Hz, inch..."
                              className="w-full text-xs p-2 border rounded"
                              value={defUnit}
                              onChange={(e) => setDefUnit(e.target.value)}
                            />
                          </div>
                        </div>

                        {defDataType === "SELECT" && (
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              Các tùy chọn khởi tạo (ngăn cách bởi dấu phẩy)
                            </label>
                            <input
                              type="text"
                              placeholder="8GB, 16GB, 32GB, 64GB"
                              className="w-full text-xs p-2 border rounded"
                              value={defOptionsString}
                              onChange={(e) => setDefOptionsString(e.target.value)}
                            />
                            <p className="text-xs text-slate-500 mt-0.5">
                              Hệ thống sẽ tự động tạo danh sách tùy chọn để lọc và chọn trên sản phẩm/biến thể.
                            </p>
                          </div>
                        )}

                        <div className="flex items-center gap-6 pt-1">
                          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={defIsFilterable}
                              onChange={(e) => setDefIsFilterable(e.target.checked)}
                              className="rounded text-vnx-primary"
                            />
                            <Filter className="h-3 w-3 text-vnx-primary" /> Cho phép lọc trên Storefront
                          </label>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={defIsRequired}
                              onChange={(e) => setDefIsRequired(e.target.checked)}
                              className="rounded text-vnx-primary"
                            />
                            Bắt buộc nhập
                          </label>
                        </div>

                        <div className="flex items-center gap-2 pt-2">
                          <button
                            type="submit"
                            className="px-4 py-1.5 text-xs font-bold text-white bg-vnx-primary rounded hover:bg-vnx-primary-hover"
                          >
                            Tạo thông số
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedGroupId(null)}
                            className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200 rounded"
                          >
                            Hủy
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Definitions List */}
                    <div className="divide-y divide-slate-100">
                      {group.definitions?.length === 0 ? (
                        <div className="p-4 text-xs text-slate-400 italic text-center">
                          Chưa có thông số nào trong nhóm này
                        </div>
                      ) : (
                        group.definitions.map((def) => (
                          <div key={def.id} className="p-4 hover:bg-slate-50/50 transition">
                            <div className="flex items-start justify-between">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-sm text-slate-800">
                                    {def.label}
                                  </span>
                                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                                    spec_{def.key}
                                  </span>
                                  <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-vnx-primary font-semibold">
                                    {def.dataType}
                                  </span>
                                  {def.unit && (
                                    <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                      Đơn vị: {def.unit}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFilterable(def)}
                                    className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded font-semibold transition ${
                                      def.isFilterable
                                        ? "bg-green-100 text-green-800 hover:bg-green-200"
                                        : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                                    }`}
                                    title="Click để bật/tắt bộ lọc trên Storefront"
                                  >
                                    <Filter className="h-3 w-3" />
                                    {def.isFilterable ? "Có lọc" : "Không lọc"}
                                  </button>
                                </div>

                                {/* Options for SELECT */}
                                {def.dataType === "SELECT" && (
                                  <div className="pt-2 flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs text-slate-500 mr-1">Tùy chọn:</span>
                                    {def.options && def.options.length > 0 ? (
                                      def.options.map((opt) => (
                                        <span
                                          key={opt.id}
                                          className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 group"
                                        >
                                          {opt.label || opt.value}
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteOption(opt.id)}
                                            className="text-slate-400 hover:text-red-600 transition"
                                            title="Xóa tùy chọn"
                                          >
                                            <X className="h-3 w-3" />
                                          </button>
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-xs text-amber-600 italic">
                                        (Chưa có tùy chọn nào)
                                      </span>
                                    )}

                                    {/* Add option button / form */}
                                    {activeDefForOption === def.id ? (
                                      <div className="inline-flex items-center gap-1 ml-2">
                                        <input
                                          type="text"
                                          placeholder="Giá trị (VD: 8GB)"
                                          className="text-xs px-2 py-0.5 border rounded w-28"
                                          value={newOptValue}
                                          onChange={(e) => setNewOptValue(e.target.value)}
                                          autoFocus
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleAddOptionToDef(def.id)}
                                          className="p-1 bg-green-600 text-white rounded hover:bg-green-700"
                                        >
                                          <Check className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setActiveDefForOption(null)}
                                          className="p-1 text-slate-500 hover:bg-slate-200 rounded"
                                        >
                                          <X className="h-3 w-3" />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveDefForOption(def.id);
                                          setNewOptValue("");
                                          setNewOptLabel("");
                                        }}
                                        className="text-xs text-vnx-primary hover:text-vnx-primary ml-1 inline-flex items-center gap-0.5 font-medium"
                                      >
                                        <Plus className="h-3 w-3" /> Thêm tùy chọn
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>

                              <button
                                onClick={() => handleDeleteDefinition(def.id)}
                                className="p-1 text-slate-400 hover:text-red-600 rounded transition"
                                title="Xóa thông số"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-slate-200 px-6 py-3 bg-slate-50">
          <button
            onClick={() => confirmAdminModalClose(onClose)}
            className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
