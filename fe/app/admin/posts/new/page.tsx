import { PostEditorForm } from '@/features/posts/components/post-editor-form';

export default function NewPostPage() {
  return <div className="w-full min-w-0 space-y-5"><div><h1 className="text-2xl font-black text-slate-900">Tạo bài viết</h1><p className="mt-1 text-sm text-slate-500">Soạn bài kiến thức hoặc bài giới thiệu sản phẩm.</p></div><PostEditorForm /></div>;
}
