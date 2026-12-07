"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Camera, Trash2, UserRound, Loader2, Crop } from "lucide-react";

import { ApiError } from "@/lib/http/api-error";
import { authApi } from "../api/auth.api";
import { useAuthStore } from "../stores/auth.store";
import { getAvatarSource, UserAvatar } from "./user-avatar";
import { ImageCropDialog } from "@/features/posts/components/image-crop-dialog";

type ProfileAvatarCardProps = {
  avatar: string | null;
  fullName: string;
  onAvatarUpdated: (avatar: string | null) => void;
};

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MiB
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function ProfileAvatarCard({
  avatar,
  fullName,
  onAvatarUpdated,
}: ProfileAvatarCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [imageToCrop, setImageToCrop] = useState<File | null>(null);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    // Reset input value so user can select the same file again if desired
    event.target.value = "";

    setErrorMessage(null);
    setSuccessMessage(null);

    // Client-side validations
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setErrorMessage(
        "Chỉ chấp nhận file ảnh định dạng JPEG, PNG hoặc WebP.",
      );
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrorMessage("Dung lượng ảnh không được vượt quá 5MB.");
      return;
    }

    setImageToCrop(file);
  }

  async function editAvatar() {
    if (!avatar) return;
    try {
      const response = await fetch(getAvatarSource(avatar));
      if (!response.ok) throw new Error("Không tải được ảnh đại diện hiện tại.");
      const blob = await response.blob();
      const type = blob.type.startsWith("image/") ? blob.type : "image/jpeg";
      setImageToCrop(new File([blob], "avatar.jpg", { type }));
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Không thể mở ảnh đại diện để chỉnh sửa.");
    }
  }

  async function uploadAvatar(file: File) {
    if (!ALLOWED_MIME_TYPES.includes(file.type) || file.size > MAX_FILE_SIZE_BYTES) {
      throw new Error("Ảnh sau khi chỉnh sửa phải là JPEG, PNG hoặc WebP và không vượt quá 5MB.");
    }
    setIsUploading(true);
    try {
      const response = await authApi.uploadAvatar(file);
      // Sync Header subset immediately
      useAuthStore.getState().updateUserSubset({ avatar: response.avatar });
      onAvatarUpdated(response.avatar);
      setSuccessMessage("Cập nhật ảnh đại diện thành công.");
      setImageToCrop(null);
    } catch (error) {
      let message = "Không thể kết nối đến máy chủ. Vui lòng thử lại sau.";
      if (error instanceof ApiError) {
        if (error.statusCode === 429) {
          message = "Bạn đã vượt quá số lần đổi ảnh đại diện (tối đa 10 lần/giờ). Vui lòng thử lại sau.";
        } else if (error.statusCode === 413) {
          message = "Dung lượng ảnh vượt quá giới hạn 5MB cho phép.";
        } else {
          message = error.message || "Tải ảnh lên thất bại. Vui lòng thử lại.";
        }
      }
      setErrorMessage(message);
      throw new Error(message);
    } finally {
      setIsUploading(false);
    }
  }

  async function handleDeleteAvatar() {
    if (isDeleting || isUploading) return;

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsDeleting(true);

    try {
      const response = await authApi.deleteAvatar();
      // Sync Header subset immediately
      useAuthStore.getState().updateUserSubset({ avatar: null });
      onAvatarUpdated(response.avatar ?? null);
      setSuccessMessage("Đã xóa ảnh đại diện.");
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message || "Xóa ảnh đại diện thất bại.");
        return;
      }
      setErrorMessage("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6 border-b border-slate-100 pb-8">
      {/* Avatar display: if avatar != null render real image; if null render default icon. NO initials! */}
      <div className="relative group shrink-0">
        <div className="h-28 w-28 overflow-hidden rounded-full border-2 border-slate-200 bg-slate-100 shadow-sm flex items-center justify-center">
          {avatar ? (
            <UserAvatar
              src={avatar}
              alt={fullName}
              size={112}
              className="h-full w-full object-cover"
            />
          ) : (
            <UserRound className="h-14 w-14 text-slate-400" />
          )}
        </div>

        {isUploading || isDeleting ? (
          <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 text-white">
            <Loader2 className="h-7 w-7 animate-spin" />
          </div>
        ) : null}
      </div>

      <div className="flex flex-col items-center sm:items-start gap-3 flex-1">
        <div>
          <h2 className="text-lg font-bold text-vnx-navy text-center sm:text-left">
            Ảnh đại diện
          </h2>
          <p className="text-xs text-slate-500 text-center sm:text-left">
            Hỗ trợ định dạng JPEG, PNG, WebP. Tối đa 5MB. Ảnh sẽ được tự động căn chỉnh và xử lý tối ưu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />

          <button
            type="button"
            disabled={isUploading || isDeleting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3.5 text-xs font-bold text-white transition hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Đang tải lên...</span>
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" />
                <span>{avatar ? "Đổi ảnh đại diện" : "Tải ảnh lên"}</span>
              </>
            )}
          </button>

          {avatar && <button type="button" disabled={isUploading || isDeleting} onClick={() => void editAvatar()} className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"><Crop className="h-3.5 w-3.5" /> Chỉnh ảnh</button>}

          {avatar ? (
            <button
              type="button"
              disabled={isUploading || isDeleting}
              onClick={handleDeleteAvatar}
              className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-red-200 bg-white px-3.5 text-xs font-bold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang xóa...</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa ảnh đại diện</span>
                </>
              )}
            </button>
          ) : null}
        </div>

        {errorMessage ? (
          <p className="text-xs font-medium text-red-600" role="alert">
            {errorMessage}
          </p>
        ) : null}

        {successMessage ? (
          <p className="text-xs font-medium text-emerald-600" role="status">
            {successMessage}
          </p>
        ) : null}
      </div>
      {imageToCrop && <ImageCropDialog file={imageToCrop} title="Chỉnh sửa ảnh đại diện" initialAspect="1:1" onCancel={() => setImageToCrop(null)} onConfirm={uploadAvatar} />}
    </div>
  );
}
