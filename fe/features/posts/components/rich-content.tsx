import { createElement, Fragment, type CSSProperties, type ReactNode } from 'react';
import type { JSONContent } from '@tiptap/core';
import { getMediaUrl } from '@/lib/api/products';

function safeHref(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const href = value.trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(href) || href.startsWith('#')) return href;
  if (href.startsWith('/') && !/^\/[\\/]/.test(href)) return href;
  return undefined;
}

function safeStyle(attrs: Record<string, unknown> = {}): CSSProperties {
  const style: CSSProperties = {};
  const family = attrs.fontFamily;
  if (typeof family === 'string' && ['Roboto', 'Arial', 'Georgia', 'Verdana', 'Tahoma'].includes(family)) style.fontFamily = family;
  const size = typeof attrs.fontSize === 'string' ? Number.parseInt(attrs.fontSize, 10) : NaN;
  if (Number.isFinite(size) && size >= 12 && size <= 48) {
    style.fontSize = `${size}px`;
    Object.assign(style, { "--rich-content-font-size": `${size}px` });
  }
  const color = attrs.color;
  if (typeof color === 'string' && /^(#[0-9a-f]{3,8}|rgb\([\d\s,%.]+\))$/i.test(color)) style.color = color;
  return style;
}

function renderNode(node: JSONContent, key: string): ReactNode {
  if (node.type === 'text') {
    let content: ReactNode = node.text ?? '';
    for (const mark of node.marks ?? []) {
      const attrs = (mark.attrs ?? {}) as Record<string, unknown>;
      if (mark.type === 'bold') content = <strong key={`${key}-bold`}>{content}</strong>;
      else if (mark.type === 'italic') content = <em key={`${key}-italic`}>{content}</em>;
      else if (mark.type === 'underline') content = <u key={`${key}-underline`}>{content}</u>;
      else if (mark.type === 'strike') content = <s key={`${key}-strike`}>{content}</s>;
      else if (mark.type === 'code') content = <code key={`${key}-code`} className="rounded bg-slate-100 px-1.5 py-0.5 text-[0.92em]">{content}</code>;
      else if (mark.type === 'textStyle') content = <span key={`${key}-style`} style={safeStyle(attrs)}>{content}</span>;
      else if (mark.type === 'link') {
        const href = safeHref(attrs.href);
        const external = href ? /^https?:\/\//i.test(href) : false;
        if (href) content = <a key={`${key}-link`} href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined} className="text-vnx-primary underline underline-offset-2">{content}</a>;
      }
    }
    return <Fragment key={key}>{content}</Fragment>;
  }

  const children = (node.content ?? []).map((child, index) => renderNode(child, `${key}-${index}`));
  const attrs = (node.attrs ?? {}) as Record<string, unknown>;
  switch (node.type) {
    case 'doc': return <Fragment key={key}>{children}</Fragment>;
    case 'paragraph': return <p key={key} style={{ textAlign: ['left', 'center', 'right', 'justify'].includes(String(attrs.textAlign)) ? attrs.textAlign as CSSProperties['textAlign'] : undefined }}>{children}</p>;
    case 'heading': {
      const level = Number(attrs.level);
      const tag = (`h${Math.min(4, Math.max(2, level || 2))}`) as 'h2' | 'h3' | 'h4';
      return createElement(tag, { key, className: 'font-bold text-slate-900' }, children);
    }
    case 'bulletList': return <ul key={key}>{children}</ul>;
    case 'orderedList': return <ol key={key} start={Number(attrs.start) || 1}>{children}</ol>;
    case 'listItem': return <li key={key}>{children}</li>;
    case 'blockquote': return <blockquote key={key}>{children}</blockquote>;
    case 'horizontalRule': return <hr key={key} />;
    case 'hardBreak': return <br key={key} />;
    case 'codeBlock': return <pre key={key} className="overflow-x-auto rounded-lg bg-slate-950 p-4 text-slate-100"><code>{children}</code></pre>;
    case 'image': {
      const rawSource = typeof attrs.src === 'string' ? attrs.src : '';
      const source = safeHref(rawSource) ?? (/^[a-z0-9_-]+\/[a-z0-9_./-]+$/i.test(rawSource) && !rawSource.includes('..') ? rawSource : undefined);
      if (!source) return null;
      const src = source.startsWith('http') || source.startsWith('/media/') ? source : getMediaUrl(source.replace(/^\/+/, ''));
      // Rich-text body images retain their editor-defined intrinsic dimensions and are lazy loaded.
      // eslint-disable-next-line @next/next/no-img-element
      return <figure key={key} className="my-8"><img src={src} alt={typeof attrs.alt === 'string' ? attrs.alt : ''} title={typeof attrs.title === 'string' ? attrs.title : undefined} width={Number(attrs.width) || undefined} className="mx-auto h-auto max-w-full rounded-lg" loading="lazy" />{typeof attrs.title === 'string' && <figcaption className="mt-2 text-center text-sm text-slate-500">{attrs.title}</figcaption>}</figure>;
    }
    case 'table': return <div key={key} className="my-6 overflow-x-auto"><table className="w-full border-collapse">{children}</table></div>;
    case 'tableRow': return <tr key={key}>{children}</tr>;
    case 'tableHeader': return <th key={key} className="border border-slate-300 bg-slate-50 px-3 py-2 text-left">{children}</th>;
    case 'tableCell': return <td key={key} className="border border-slate-300 px-3 py-2">{children}</td>;
    default: return <Fragment key={key}>{children}</Fragment>;
  }
}

export function RichContent({ content, className = '' }: { content: JSONContent | null | undefined; className?: string }) {
  if (!content) return null;
  return <div className={`post-content prose prose-slate max-w-none break-words leading-8 prose-headings:mt-8 prose-headings:mb-3 prose-p:my-4 prose-li:my-1 prose-img:my-0 prose-a:font-medium ${className}`}>{renderNode(content, 'root')}</div>;
}
