'use client';

import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import { FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import { TableKit } from '@tiptap/extension-table';
import { ImageCropDialog } from './image-crop-dialog';
import { Bold, Crop, ImagePlus, Italic, Link2, List, ListOrdered, Loader2, Quote, Redo2, Strikethrough, Table2, Underline as UnderlineIcon, Undo2, AlignLeft, AlignCenter, AlignRight, Minus } from 'lucide-react';
import { uploadStorageImage } from '@/lib/api/admin';
import { getMediaUrl } from '@/lib/api/products';

const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };
const FONTS = ['Roboto', 'Arial', 'Georgia', 'Verdana', 'Tahoma'];
const SIZES = ['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px', '40px'];
const MEDIA_URL_BASE = (process.env.NEXT_PUBLIC_MEDIA_URL ?? '/media/pntech').replace(/\/+$/, '');

function mapImageSources(content: JSONContent | null, mapSource: (source: string) => string): JSONContent | null {
  if (!content) return content;
  return {
    ...content,
    ...(content.type === 'image' && typeof content.attrs?.src === 'string'
      ? { attrs: { ...content.attrs, src: mapSource(content.attrs.src) } }
      : {}),
    ...(content.content ? { content: content.content.map((child) => mapImageSources(child, mapSource) as JSONContent) } : {}),
  };
}

function editorImageSource(source: string) {
  return source.startsWith('http') || source.startsWith('/media/') ? source : getMediaUrl(source);
}

function storedImageSource(source: string) {
  const mediaPrefix = `${MEDIA_URL_BASE}/`;
  if (source.startsWith(mediaPrefix)) return source.slice(mediaPrefix.length);
  if (source.startsWith('/media/')) return source.slice('/media/'.length);
  return source;
}

function Button({ title, active, disabled, onClick, children }: { title: string; active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" title={title} aria-label={title} disabled={disabled} onClick={onClick} className={`inline-flex h-9 min-w-9 items-center justify-center rounded-md px-2 transition ${active ? 'bg-blue-100 text-blue-800' : 'text-slate-700 hover:bg-slate-100'} disabled:opacity-40`}>{children}</button>;
}

export function PostRichEditor({ value, onChange }: { value: JSONContent | null; onChange: (content: JSONContent) => void }) {
  const imageInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [imageToCrop, setImageToCrop] = useState<File | null>(null);
  const [editingImagePosition, setEditingImagePosition] = useState<number | null>(null);
  const [selectedImage, setSelectedImage] = useState<{ position: number; src: string } | null>(null);
  const contentForEditor = mapImageSources(value, editorImageSource);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: false, underline: false, heading: { levels: [2, 3, 4] } }),
      Link.configure({ openOnClick: false, autolink: true, defaultProtocol: 'https', HTMLAttributes: { rel: 'noopener noreferrer nofollow' } }),
      Underline,
      Image.configure({ allowBase64: false, resize: { enabled: true, alwaysPreserveAspectRatio: true, minWidth: 120, minHeight: 80 } }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyle,
      FontFamily,
      FontSize,
      TableKit.configure({ table: { resizable: true } }),
    ],
    content: contentForEditor ?? EMPTY_DOC,
    onUpdate: ({ editor: current }) => onChange(mapImageSources(current.getJSON(), storedImageSource) ?? EMPTY_DOC),
    editorProps: {
      attributes: {
        class: 'post-editor-content prose prose-slate max-w-none min-h-[460px] px-6 py-5 outline-none focus:outline-none',
        'aria-label': 'Nội dung bài viết',
      },
      handleClickOn: (view, _position, node, nodePosition) => {
        if (node.type.name !== 'image') return false;
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePosition)));
        return true;
      },
    },
  });

  useEffect(() => {
    if (!editor) return;
    const syncSelectedImage = () => {
      const { selection } = editor.state;
      const node = selection instanceof NodeSelection ? selection.node : editor.state.doc.nodeAt(selection.from);
      if (node?.type.name === 'image' && typeof node.attrs.src === 'string') {
        setSelectedImage({ position: selection.from, src: node.attrs.src });
      } else {
        setSelectedImage(null);
      }
    };
    editor.on('selectionUpdate', syncSelectedImage);
    syncSelectedImage();
    return () => { editor.off('selectionUpdate', syncSelectedImage); };
  }, [editor]);

  useEffect(() => {
    if (editor && contentForEditor && JSON.stringify(editor.getJSON()) !== JSON.stringify(contentForEditor)) {
      editor.commands.setContent(contentForEditor, { emitUpdate: false });
    }
  }, [editor, value]);

  const insertImage = async (file?: File) => {
    if (!file || !editor) return;
    if (!file.type.startsWith('image/')) { setUploadError('Vui lòng chọn file ảnh.'); return; }
    setUploadError('');
    setEditingImagePosition(null);
    setImageToCrop(file);
    if (imageInput.current) imageInput.current.value = '';
  };

  const editSelectedImage = async () => {
    if (!editor || !selectedImage) return;
    try {
      const imageUrl = selectedImage.src.startsWith('/media/') ? selectedImage.src : getMediaUrl(selectedImage.src);
      const response = await fetch(imageUrl);
      if (!response.ok) throw new Error('Không tải được ảnh hiện tại để chỉnh sửa.');
      const blob = await response.blob();
      const type = blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
      const filename = selectedImage.src.split('/').pop()?.split('?')[0] || 'article-image.jpg';
      setEditingImagePosition(selectedImage.position);
      setImageToCrop(new File([blob], filename, { type }));
      setUploadError('');
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : 'Không thể mở ảnh để chỉnh sửa.');
    }
  };

  const uploadAndInsertImage = async (file: File) => {
    if (!editor) throw new Error('Trình soạn thảo chưa sẵn sàng.');
    setUploading(true);
    try {
      const uploaded = await uploadStorageImage(file, 'posts');
      const src = getMediaUrl(uploaded.objectKey);
      if (editingImagePosition !== null) {
        const existing = editor.state.doc.nodeAt(editingImagePosition);
        const alt = typeof existing?.attrs.alt === 'string' ? existing.attrs.alt : '';
        editor.chain().focus().setNodeSelection(editingImagePosition).updateAttributes('image', { src, alt }).run();
      } else {
        const alt = window.prompt('Mô tả ảnh (alt text) để hỗ trợ SEO và người dùng đọc màn hình:', file.name.replace(/\.[^.]+$/, '')) ?? '';
        editor.chain().focus().setImage({ src, alt }).run();
      }
      setEditingImagePosition(null);
      setImageToCrop(null);
    } catch (cause) {
      throw new Error(cause instanceof Error ? cause.message : 'Không tải được ảnh lên.');
    } finally {
      setUploading(false);
    }
  };

  const insertLink = () => {
    if (!editor) return;
    const previous = editor.getAttributes('link').href as string | undefined;
    const href = window.prompt('Nhập đường dẫn liên kết:', previous ?? 'https://');
    if (href === null) return;
    if (!href.trim()) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: href.trim() }).run();
  };

  if (!editor) return <div className="flex min-h-[520px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Đang tải trình soạn thảo...</div>;

  return <>
  <div className="rounded-lg border border-slate-300 bg-white shadow-sm">
    <div className="sticky top-0 z-20 flex flex-wrap items-center gap-1 rounded-t-lg border-b border-slate-200 bg-slate-50 p-2 shadow-sm">
      <select aria-label="Kiểu tiêu đề" className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" value={editor.isActive('heading') ? String(editor.getAttributes('heading').level) : 'p'} onChange={(e) => e.target.value === 'p' ? editor.chain().focus().setParagraph().run() : editor.chain().focus().toggleHeading({ level: Number(e.target.value) as 2 | 3 | 4 }).run()}>
        <option value="p">Đoạn văn</option><option value="2">Tiêu đề 2</option><option value="3">Tiêu đề 3</option><option value="4">Tiêu đề 4</option>
      </select>
      <select aria-label="Phông chữ" className="h-9 max-w-32 rounded-md border border-slate-200 bg-white px-2 text-sm" defaultValue="Roboto" onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}>{FONTS.map((font) => <option key={font}>{font}</option>)}</select>
      <select aria-label="Cỡ chữ" className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" defaultValue="16px" onChange={(e) => editor.chain().focus().setFontSize(e.target.value).run()}>{SIZES.map((size) => <option key={size} value={size}>{size.replace('px', '')}</option>)}</select>
      <input aria-label="Màu chữ" title="Màu chữ" type="color" className="h-9 w-9 cursor-pointer rounded-md border border-slate-200 bg-white p-1" onChange={(e) => editor.chain().focus().setColor(e.target.value).run()} />
      <span className="mx-1 h-6 border-l border-slate-300" />
      <Button title="In đậm" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={17} /></Button>
      <Button title="In nghiêng" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={17} /></Button>
      <Button title="Gạch chân" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon size={17} /></Button>
      <Button title="Gạch ngang" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={17} /></Button>
      <span className="mx-1 h-6 border-l border-slate-300" />
      <Button title="Căn trái" onClick={() => editor.chain().focus().setTextAlign('left').run()}><AlignLeft size={17} /></Button><Button title="Căn giữa" onClick={() => editor.chain().focus().setTextAlign('center').run()}><AlignCenter size={17} /></Button><Button title="Căn phải" onClick={() => editor.chain().focus().setTextAlign('right').run()}><AlignRight size={17} /></Button>
      <Button title="Danh sách" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={17} /></Button><Button title="Danh sách đánh số" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={17} /></Button>
      <Button title="Trích dẫn" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote size={17} /></Button>
      <Button title="Liên kết" active={editor.isActive('link')} onClick={insertLink}><Link2 size={17} /></Button>
      <Button title="Chèn ảnh" disabled={uploading} onClick={() => imageInput.current?.click()}>{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus size={17} />}</Button>
      <Button title="Chỉnh sửa ảnh đang chọn" active={Boolean(selectedImage)} disabled={uploading || !selectedImage} onClick={() => void editSelectedImage()}><Crop size={17} /></Button>
      <Button title="Chèn bảng" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 size={17} /></Button>
      <Button title="Đường kẻ ngang" onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus size={17} /></Button>
      <span className="mx-1 h-6 border-l border-slate-300" />
      <Button title="Hoàn tác" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo2 size={17} /></Button><Button title="Làm lại" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo2 size={17} /></Button>
      <input ref={imageInput} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void insertImage(e.target.files?.[0])} />
    </div>
    {uploadError && <p role="alert" className="border-b border-red-100 bg-red-50 px-4 py-2 text-sm text-red-700">{uploadError}</p>}
    <EditorContent editor={editor} />
    <div className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-500">Nhấn “Lưu nháp” hoặc “Xuất bản” để lưu nội dung. Ảnh được lưu riêng trong Media/MinIO.</div>
  </div>
  {imageToCrop && <ImageCropDialog file={imageToCrop} title={editingImagePosition === null ? 'Chỉnh sửa ảnh chèn vào bài' : 'Chỉnh sửa ảnh đang chọn'} onCancel={() => { setImageToCrop(null); setEditingImagePosition(null); }} onConfirm={uploadAndInsertImage} />}
  </>;
}
