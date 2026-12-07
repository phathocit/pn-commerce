import { PostEditorForm } from '@/features/posts/components/post-editor-form';

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <div className="w-full min-w-0 space-y-5"><div><h1 className="text-2xl font-black text-slate-900">Chỉnh sửa bài viết</h1><p className="mt-1 text-sm text-slate-500">Lưu nháp hoặc cập nhật nội dung đã xuất bản.</p></div><PostEditorForm postId={id} /></div>;
}
