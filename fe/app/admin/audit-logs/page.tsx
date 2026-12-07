'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
	Activity,
	ChevronDown,
	RefreshCw,
	Search,
	ShieldCheck,
} from 'lucide-react';
import {
	getAdminAuditLogs,
	type AdminAuditResponse,
} from '@/lib/api/admin-audit';
import {
	AdminPagination,
	AdminPageHeading,
} from '../components/admin-list-controls';
import { AdminAnimatedCount } from '../components/admin-animated-count';
import { AdminLoadingPanel } from '@/components/shared/route-skeletons';

const actionLabels: Record<string, string> = {
	ADMIN_ACCOUNT_CREATED: 'Tạo tài khoản Admin',
	USER_STATUS_UPDATED: 'Cập nhật trạng thái tài khoản',
	INVENTORY_STOCK_MOVEMENT_CREATED: 'Cập nhật tồn kho',
	ORDER_STOCK_RECEIVED: 'Nhập và giữ hàng cho đơn',
	ORDER_STATUS_UPDATED: 'Cập nhật trạng thái đơn hàng',
	ORDER_SHIPPING_ADDRESS_UPDATED: 'Cập nhật địa chỉ giao hàng',
	ORDER_CANCELLED: 'Hủy đơn hàng',
	CONSULTATION_UPDATED: 'Cập nhật yêu cầu tư vấn',
	PRODUCT_CREATED: 'Tạo sản phẩm',
	PRODUCT_UPDATED: 'Cập nhật sản phẩm',
	PRODUCT_DELETED: 'Xóa sản phẩm',
	PRODUCT_REVIEW_VISIBILITY_UPDATED: 'Ẩn/khôi phục đánh giá sản phẩm',
	POST_CREATED: 'Tạo bài viết',
	POST_UPDATED: 'Cập nhật bài viết',
	POST_PUBLISHED: 'Xuất bản bài viết',
	POST_UNPUBLISHED: 'Gỡ bài viết khỏi xuất bản',
	POST_DELETED: 'Xóa bài viết',
	POST_CATEGORY_CREATED: 'Tạo danh mục bài viết',
	POST_CATEGORY_UPDATED: 'Cập nhật danh mục bài viết',
	POST_CATEGORY_DELETED: 'Xóa danh mục bài viết',
	POST_TAG_CREATED: 'Tạo thẻ bài viết',
	POST_TAG_UPDATED: 'Cập nhật thẻ bài viết',
	POST_TAG_DELETED: 'Xóa thẻ bài viết',
	PAYMENT_RECONCILIATION_ATTEMPTED: 'Đối soát VNPay',
};
const resourceLabels: Record<string, string> = {
	USER: 'Tài khoản',
	ORDER: 'Đơn hàng',
	SHIPMENT: 'Vận đơn',
	PRODUCT: 'Sản phẩm',
	PRODUCT_REVIEW: 'Đánh giá sản phẩm',
	POST: 'Bài viết',
	POST_CATEGORY: 'Danh mục bài viết',
	POST_TAG: 'Thẻ bài viết',
	CATEGORY: 'Danh mục',
	BRAND: 'Thương hiệu',
	PRODUCT_TYPE: 'Loại sản phẩm',
	SPECIFICATION: 'Thông số kỹ thuật',
	CONSULTATION: 'Yêu cầu tư vấn',
	CHAT: 'Hội thoại',
	NOTIFICATION: 'Thông báo',
	INVENTORY: 'Kho hàng',
	SETTINGS: 'Cấu hình',
	OTHER: 'Khác',
};
const auditTabGroups = [
	{ label: 'Tất cả', tabs: [{ label: 'Toàn bộ hoạt động', value: '' }] },
	{
		label: 'Bán hàng',
		tabs: [
			{ label: 'Đơn hàng', value: 'ORDER' },
			{ label: 'Vận đơn', value: 'SHIPMENT' },
		],
	},
	{
		label: 'Nội dung',
		tabs: [
			{ label: 'Bài viết', value: 'POST' },
			{ label: 'Danh mục bài viết', value: 'POST_CATEGORY' },
			{ label: 'Thẻ bài viết', value: 'POST_TAG' },
		],
	},
	{
		label: 'Danh mục & sản phẩm',
		tabs: [
			{ label: 'Sản phẩm', value: 'PRODUCT' },
			{ label: 'Đánh giá', value: 'PRODUCT_REVIEW' },
			{ label: 'Danh mục', value: 'CATEGORY' },
			{ label: 'Thương hiệu', value: 'BRAND' },
			{ label: 'Loại sản phẩm', value: 'PRODUCT_TYPE' },
			{ label: 'Thông số', value: 'SPECIFICATION' },
		],
	},
	{
		label: 'Vận hành',
		tabs: [
			{ label: 'Kho hàng', value: 'INVENTORY' },
			{ label: 'Tài khoản', value: 'USER' },
			{ label: 'Tư vấn', value: 'CONSULTATION' },
			{ label: 'Hội thoại', value: 'CHAT' },
			{ label: 'Thông báo', value: 'NOTIFICATION' },
			{ label: 'Cấu hình', value: 'SETTINGS' },
			{ label: 'Khác', value: 'OTHER' },
		],
	},
];
const statusLabels: Record<string, string> = {
	ACTIVE: 'Đang hoạt động',
	INACTIVE: 'Ngừng hoạt động',
	LOCKED: 'Đã khóa',
	ADMIN: 'Admin',
	CUSTOMER: 'Khách hàng',
	PENDING: 'Chờ xử lý',
	CONFIRMED: 'Đã xác nhận',
	SHIPPING: 'Đang giao',
	COMPLETED: 'Hoàn tất',
	CANCELLED: 'Đã hủy',
	FAILED: 'Thất bại',
	SENT: 'Đã gửi',
	NEW: 'Mới',
	IN_PROGRESS: 'Đang xử lý',
	CONTACTED: 'Đã liên hệ',
	NOT_QUALIFIED: 'Không phù hợp',
	DRAFT: 'Bản nháp',
	PUBLISHED: 'Đã xuất bản',
	ARCHIVED: 'Đã lưu trữ',
	ARTICLE: 'Bài kiến thức',
	PRODUCT_INTRO: 'Bài giới thiệu sản phẩm',
};
const snapshotLabels: Record<string, string> = {
	operation: 'Thao tác',
	product: 'Sản phẩm',
	sku: 'SKU',
	warehouse: 'Kho',
	direction: 'Chiều thay đổi',
	quantity: 'Số lượng',
	reserved: 'Đang giữ',
	available: 'Có thể bán',
	changedBy: 'Số lượng thay đổi',
	reason: 'Lý do',
	stockMovementId: 'Mã biến động kho',
	orderCode: 'Mã đơn',
	paymentMethod: 'Phương thức thanh toán',
	paymentStatus: 'Trạng thái thanh toán',
	shipmentStatus: 'Trạng thái vận chuyển',
	shipmentTrackingCode: 'Mã vận đơn',
	inventoryReservations: 'Hàng đang được giữ',
	inventoryAction: 'Tác động kho',
	inventoryReservationsConsumed: 'Số lượt giữ đã xuất kho',
	inventoryReservationsReleased: 'Số lượt giữ đã hoàn kho',
	service: 'Dịch vụ',
	emailStatus: 'Trạng thái email',
	internalNotePresent: 'Có ghi chú nội bộ',
	internalNoteUpdated: 'Đã cập nhật ghi chú nội bộ',
	name: 'Tên',
	slug: 'Đường dẫn',
	brand: 'Thương hiệu',
	productType: 'Loại sản phẩm',
	categories: 'Danh mục',
	tags: 'Thẻ',
	relatedPosts: 'Bài liên quan',
	images: 'Ảnh sản phẩm',
	featuredImage: 'Ảnh đại diện',
	variants: 'Các phiên bản',
	items: 'Sản phẩm trong đơn',
	deleted: 'Đã xóa',
	cancelReason: 'Lý do hủy',
	method: 'Phương thức HTTP',
	endpoint: 'Điểm cuối API',
	result: 'Kết quả thao tác',
	changedFields: 'Trường dữ liệu được gửi (chưa chắc đã thay đổi)',
	transactionStatus: 'Mã trạng thái giao dịch',
	reconciled: 'Đã đối soát',
	requiresManualRefund: 'Cần xử lý hoàn tiền',
	variantId: 'Mã phiên bản',
	variantName: 'Tên phiên bản',
	productName: 'Tên sản phẩm',
	variantOptions: 'Phân loại',
	status: 'Trạng thái',
	kind: 'Loại bài viết',
	author: 'Người viết',
	price: 'Giá',
	unitPrice: 'Đơn giá',
	subtotal: 'Tiền hàng',
	totalAmount: 'Tổng thanh toán',
	shippingFee: 'Phí vận chuyển',
	excerpt: 'Tóm tắt',
	seoTitle: 'Tiêu đề SEO',
	seoDescription: 'Mô tả SEO',
	contentChanged: 'Nội dung bài viết',
	contentLength: 'Dung lượng nội dung',
	publishedAt: 'Thời điểm xuất bản',
	mainProduct: 'Sản phẩm liên kết',
	featuredImageAlt: 'Mô tả ảnh đại diện',
	image: 'Hình ảnh',
	alt: 'Mô tả ảnh',
	key: 'Mã ảnh',
	options: 'Thuộc tính',
	stock: 'Tồn kho',
	reservedQuantity: 'Đang giữ',
	availableQuantity: 'Có thể bán',
	description: 'Tác động',
	type: 'Loại tác động',
	addedForOrder: 'Nhập và giữ cho đơn',
	receivedAndReserved: 'Đã nhận và giữ',
	orderedQuantity: 'Số lượng đặt',
	inventoryQuantity: 'Tồn sau thao tác',
	inventoryReserved: 'Số lượng đang giữ',
	inventoryMode: 'Chế độ kho',
};
const snapshotValues: Record<string, string> = {
	IMPORT: 'Nhập hàng',
	RETURN: 'Nhận hàng hoàn',
	SALE: 'Xuất thủ công',
	ADJUSTMENT: 'Điều chỉnh kiểm kê',
	IN: 'Tăng tồn',
	OUT: 'Giảm tồn',
	COD: 'Thanh toán khi nhận hàng',
	VNPAY: 'VNPay',
	SUCCEEDED: 'Thành công',
	FAILED: 'Thất bại',
};
const dateTime = (value: string) =>
	new Date(value).toLocaleString('vi-VN', {
		dateStyle: 'medium',
		timeStyle: 'medium',
	});
const actionLabel = (action: string) => {
	if (actionLabels[action]) return actionLabels[action];
	const match = action.match(/^ADMIN_(.+)_(POST|PUT|PATCH|DELETE)$/);
	if (!match) return action;
	const verb: Record<string, string> = {
		POST: 'Tạo/cập nhật',
		PUT: 'Cập nhật',
		PATCH: 'Cập nhật',
		DELETE: 'Xóa/ngắt',
	};
	return `${verb[match[2]]} ${resourceLabels[match[1]] ?? match[1]}`;
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
	Boolean(value) && typeof value === 'object' && !Array.isArray(value);
function entryOperation(entry: AdminAuditResponse['data'][number]) {
	const after = isRecord(entry.after) ? entry.after : {};
	if (typeof after.operation === 'string' && after.operation)
		return after.operation;
	const endpoint = typeof after.endpoint === 'string' ? after.endpoint : '';
	const method = typeof after.method === 'string' ? after.method : '';
	if (/\/admin\/orders\/[^/]+\/shipment\/sync$/.test(endpoint))
		return 'Đồng bộ trạng thái vận đơn từ hãng';
	if (/\/admin\/orders\/[^/]+\/shipment\/retry-ahamove$/.test(endpoint))
		return 'Tạo chuyến AhaMove thay thế';
	const shipmentAction = endpoint.match(
		/\/admin\/orders\/[^/]+\/shipment\/(cancel|return|redeliver|cod)$/,
	)?.[1];
	if (shipmentAction)
		return (
			{
				cancel: 'Hủy vận đơn',
				return: 'Yêu cầu hoàn hàng',
				redeliver: 'Yêu cầu giao lại',
				cod: 'Cập nhật tiền thu hộ COD',
			} as const
		)[shipmentAction];
	if (/\/admin\/orders\/[^/]+\/shipment$/.test(endpoint)) return 'Tạo vận đơn';
	if (/\/admin\/orders\/[^/]+\/shipping-provider$/.test(endpoint))
		return 'Chọn đơn vị vận chuyển';
	if (/\/admin\/orders\/[^/]+\/shipping-address$/.test(endpoint))
		return 'Cập nhật địa chỉ vận chuyển nội bộ';
	if (/\/logistics\/admin\/shipping-fallback-fees$/.test(endpoint))
		return 'Cập nhật phí giao hàng dự phòng theo tỉnh';
	const integration = endpoint.match(
		/\/logistics\/admin\/(ahamove|ghn|vietmap)(?:\/(webhook-secret))?$/,
	);
	if (integration) {
		const name =
			integration[1] === 'ahamove'
				? 'AhaMove'
				: integration[1] === 'ghn'
					? 'GHN'
					: 'VietMap';
		return integration[2]
			? `Tạo secret webhook ${name}`
			: method === 'DELETE'
				? `Ngắt kết nối ${name}`
				: `Cập nhật cấu hình ${name}`;
	}
	return actionLabel(entry.action);
}
function entryResourceType(entry: AdminAuditResponse['data'][number]) {
	const endpoint =
		isRecord(entry.after) && typeof entry.after.endpoint === 'string'
			? entry.after.endpoint
			: '';
	if (
		/\/logistics\/admin\/(?:settings|shipping-fallback-fees|ahamove|ghn|vietmap)(?:\/|$)/.test(
			endpoint,
		)
	)
		return 'SETTINGS';
	return entry.resourceType;
}
const sameValue = (left: unknown, right: unknown) => {
	try {
		return JSON.stringify(left) === JSON.stringify(right);
	} catch {
		return left === right;
	}
};
function prettyValue(value: unknown, name?: string): string {
	if (value == null || value === '') return '—';
	if (typeof value === 'boolean') return value ? 'Có' : 'Không';
	if (typeof value === 'number')
		return `${new Intl.NumberFormat('vi-VN').format(value)}${['subtotal', 'shippingFee', 'totalAmount', 'unitPrice', 'price'].includes(name ?? '') ? ' ₫' : ''}`;
	if (typeof value === 'string')
		return statusLabels[value] ?? snapshotValues[value] ?? value;
	return '—';
}
function SnapshotValue({ name, value }: { name: string; value: unknown }) {
	if (name === 'changedFields' && Array.isArray(value)) {
		return value.length ? (
			<div className='flex flex-wrap gap-1'>
				{value.map((field, index) => (
					<span
						key={`${String(field)}-${index}`}
						className='rounded-[2px] bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-800'
					>
						{snapshotLabels[String(field)] ?? String(field)}
					</span>
				))}
			</div>
		) : (
			<span className='text-slate-400'>Không có trường nghiệp vụ</span>
		);
	}
	if (Array.isArray(value)) {
		if (!value.length) return <span className='text-slate-400'>Không có</span>;
		if (value.every((item) => !isRecord(item)))
			return (
				<div className='flex flex-wrap gap-1'>
					{value.map((item, index) => (
						<span
							key={`${String(item)}-${index}`}
							className='rounded-[2px] bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700'
						>
							{prettyValue(item)}
						</span>
					))}
				</div>
			);
		return (
			<div className='space-y-1.5'>
				{value.map((item, index) => (
					<div
						key={index}
						className='rounded-[2px] border border-slate-200 bg-white px-2 py-1.5'
					>
						{isRecord(item) ? (
							<div className='grid gap-x-3 gap-y-1 sm:grid-cols-2'>
								{Object.entries(item).map(([key, nested]) => (
									<div key={key} className='min-w-0 text-xs leading-4'>
										<span className='text-slate-500'>
											{snapshotLabels[key] ?? key}:{' '}
										</span>
										<span className='break-words font-medium text-slate-800'>
											<SnapshotValue name={key} value={nested} />
										</span>
									</div>
								))}
							</div>
						) : (
							prettyValue(item)
						)}
					</div>
				))}
			</div>
		);
	}
	if (isRecord(value)) {
		const entries = Object.entries(value);
		if (!entries.length)
			return <span className='text-slate-400'>Không có thông tin</span>;
		return (
			<dl className='grid gap-x-3 gap-y-1 sm:grid-cols-2'>
				{entries.map(([key, nested]) => (
					<div key={key} className='min-w-0 text-xs leading-4'>
						<dt className='inline text-slate-500'>
							{snapshotLabels[key] ?? key}:{' '}
						</dt>
						<dd className='inline break-words font-medium text-slate-800'>
							<SnapshotValue name={key} value={nested} />
						</dd>
					</div>
				))}
			</dl>
		);
	}
	return <span className='break-words'>{prettyValue(value, name)}</span>;
}
function OrderAuditSummary({
	before,
	after,
}: {
	before: unknown;
	after: unknown;
}) {
	const oldValue = isRecord(before) ? before : {};
	const newValue = isRecord(after) ? after : {};
	const code = String(newValue.orderCode ?? oldValue.orderCode ?? '');
	const oldStatus = String(oldValue.status ?? '');
	const newStatus = String(newValue.status ?? '');
	const payment = newValue.paymentMethod ?? oldValue.paymentMethod;
	const total = newValue.totalAmount ?? oldValue.totalAmount;
	if (!code && !oldStatus && !newStatus) return null;
	return (
		<div className='mt-2 ml-12 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[2px] border border-slate-200 bg-white px-3 py-2 text-xs'>
			{code && <span className='font-bold text-slate-800'>Đơn {code}</span>}
			{oldStatus && newStatus && oldStatus !== newStatus && (
				<span className='font-medium text-slate-700'>
					<span className='text-slate-500'>
						{statusLabels[oldStatus] ?? oldStatus}
					</span>
					<span className='mx-1.5 text-slate-400'>→</span>
					<span className='text-vnx-primary'>
						{statusLabels[newStatus] ?? newStatus}
					</span>
				</span>
			)}
			{payment != null && (
				<span className='text-slate-600'>
					{snapshotValues[String(payment)] ?? String(payment)}
				</span>
			)}
			{typeof total === 'number' && (
				<span className='font-semibold text-slate-800'>
					{new Intl.NumberFormat('vi-VN').format(total)} ₫
				</span>
			)}
		</div>
	);
}
function PostAuditSummary({
	before,
	after,
}: {
	before: unknown;
	after: unknown;
}) {
	const oldValue = isRecord(before) ? before : {};
	const newValue = isRecord(after) ? after : {};
	const title = String(newValue.title ?? oldValue.title ?? 'Bài viết');
	const oldStatus = String(oldValue.status ?? '');
	const newStatus = String(newValue.status ?? '');
	const kind = String(newValue.kind ?? oldValue.kind ?? '');
	const changedKeys = Object.keys(newValue).filter(
		(key) =>
			!Object.prototype.hasOwnProperty.call(oldValue, key) ||
			!sameValue(oldValue[key], newValue[key]),
	);
	const inputFields = Array.isArray(newValue.changedFields)
		? newValue.changedFields.filter(
				(field): field is string => typeof field === 'string',
			)
		: [];
	const visibleFields = (inputFields.length ? inputFields : changedKeys)
		.filter(
			(key) =>
				![
					'title',
					'kind',
					'status',
					'slug',
					'publishedAt',
					'contentLength',
				].includes(key),
		)
		.slice(0, 4);
	return (
		<div className='mt-2 ml-12 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[2px] border border-slate-200 bg-white px-3 py-2 text-xs'>
			<span className='font-bold text-slate-800'>{title}</span>
			{kind && (
				<span className='text-slate-500'>{statusLabels[kind] ?? kind}</span>
			)}
			{oldStatus && newStatus && oldStatus !== newStatus && (
				<span className='font-medium'>
					<span className='text-slate-500'>
						{statusLabels[oldStatus] ?? oldStatus}
					</span>
					<span className='mx-1.5 text-slate-400'>→</span>
					<span className='text-vnx-primary'>
						{statusLabels[newStatus] ?? newStatus}
					</span>
				</span>
			)}
			{!oldStatus && newStatus && (
				<span className='text-vnx-primary'>
					{statusLabels[newStatus] ?? newStatus}
				</span>
			)}
			{visibleFields.length > 0 && (
				<span className='text-slate-500'>
					Thay đổi:{' '}
					{visibleFields
						.map((field) => snapshotLabels[field] ?? field)
						.join(' · ')}
				</span>
			)}
		</div>
	);
}
function PostTaxonomyAuditSummary({
	before,
	after,
}: {
	before: unknown;
	after: unknown;
}) {
	const oldValue = isRecord(before) ? before : {};
	const newValue = isRecord(after) ? after : {};
	const name = String(newValue.name ?? oldValue.name ?? '');
	const oldStatus = String(oldValue.status ?? '');
	const newStatus = String(newValue.status ?? '');
	const changedKeys = Object.keys(newValue).filter(
		(key) =>
			!Object.prototype.hasOwnProperty.call(oldValue, key) ||
			!sameValue(oldValue[key], newValue[key]),
	);
	return (
		<div className='mt-2 ml-12 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[2px] border border-slate-200 bg-white px-3 py-2 text-xs'>
			{name && <span className='font-bold text-slate-800'>{name}</span>}
			{newValue.slug != null && (
				<span className='text-slate-500'>/{String(newValue.slug)}</span>
			)}
			{oldStatus && newStatus && oldStatus !== newStatus && (
				<span className='font-medium'>
					<span className='text-slate-500'>
						{statusLabels[oldStatus] ?? oldStatus}
					</span>
					<span className='mx-1.5 text-slate-400'>→</span>
					<span className='text-vnx-primary'>
						{statusLabels[newStatus] ?? newStatus}
					</span>
				</span>
			)}
			{!oldStatus && newStatus && (
				<span className='text-vnx-primary'>
					{statusLabels[newStatus] ?? newStatus}
				</span>
			)}
			{changedKeys.includes('sortOrder') && (
				<span className='text-slate-500'>
					Thứ tự: {String(oldValue.sortOrder ?? '—')} →{' '}
					{String(newValue.sortOrder ?? '—')}
				</span>
			)}
		</div>
	);
}
function SnapshotComparison({
	before,
	after,
}: {
	before: unknown;
	after: unknown;
}) {
	const beforeRecord = isRecord(before) ? before : {};
	const afterRecord = isRecord(after) ? after : {};
	const keys = [
		...new Set([...Object.keys(beforeRecord), ...Object.keys(afterRecord)]),
	].filter((key) => {
		const hasBefore = Object.prototype.hasOwnProperty.call(beforeRecord, key);
		const hasAfter = Object.prototype.hasOwnProperty.call(afterRecord, key);
		return (
			!hasBefore || !hasAfter || !sameValue(beforeRecord[key], afterRecord[key])
		);
	});
	if (!keys.length)
		return (
			<p className='rounded-[2px] bg-slate-50 px-3 py-2 text-xs text-slate-500'>
				Không có chi tiết thay đổi.
			</p>
		);
	const created = before == null;
	const deleted = afterRecord.deleted === true;
	return (
		<div className='overflow-x-auto rounded-[2px] border border-slate-200'>
			<div className='min-w-[680px]'>
				<div className='grid grid-cols-[minmax(150px,0.8fr)_minmax(220px,1fr)_minmax(220px,1fr)] border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500'>
					<div className='px-3 py-2'>Thông tin</div>
					<div className='border-l border-slate-200 px-3 py-2'>
						{created ? 'Trước · Chưa có' : 'Trước thay đổi'}
					</div>
					<div className='border-l border-slate-200 px-3 py-2'>
						{deleted ? 'Sau · Đã xóa' : 'Sau thay đổi / kết quả'}
					</div>
				</div>
				{keys.map((key) => {
					const hasBefore = Object.prototype.hasOwnProperty.call(
						beforeRecord,
						key,
					);
					const hasAfter = Object.prototype.hasOwnProperty.call(
						afterRecord,
						key,
					);
					const changed =
						!hasBefore ||
						!hasAfter ||
						!sameValue(beforeRecord[key], afterRecord[key]);
					return (
						<div
							key={key}
							className={`grid grid-cols-[minmax(150px,0.8fr)_minmax(220px,1fr)_minmax(220px,1fr)] border-b border-slate-100 last:border-b-0 ${changed ? 'bg-blue-50/40' : 'bg-white'}`}
						>
							<div className='flex items-start gap-2 px-3 py-2.5 text-xs font-semibold text-slate-700'>
								<span
									className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${changed ? 'bg-vnx-primary' : 'bg-slate-300'}`}
								/>
								<span>{snapshotLabels[key] ?? key}</span>
							</div>
							<div className='min-w-0 border-l border-slate-100 px-3 py-2.5 text-xs text-slate-600'>
								{hasBefore ? (
									<SnapshotValue name={key} value={beforeRecord[key]} />
								) : (
									<span className='text-slate-400'>Chưa có</span>
								)}
							</div>
							<div className='min-w-0 border-l border-slate-100 px-3 py-2.5 text-xs font-medium text-slate-800'>
								{hasAfter ? (
									<SnapshotValue name={key} value={afterRecord[key]} />
								) : (
									<span className='text-slate-400'>Đã xóa</span>
								)}
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}

function GenericAuditSummary({
	entry,
}: {
	entry: AdminAuditResponse['data'][number];
}) {
	if (!isRecord(entry.after) || typeof entry.after.endpoint !== 'string')
		return null;
	const fields = Array.isArray(entry.after.changedFields)
		? entry.after.changedFields.filter(
				(field): field is string => typeof field === 'string',
			)
		: [];
	return (
		<div className='mt-2 ml-12 flex flex-wrap items-center gap-1.5 text-xs'>
			<span className='font-medium text-slate-500'>
				{entry.after.result === 'SUCCEEDED'
					? 'Thao tác thành công'
					: 'Thao tác đã ghi nhận'}
			</span>
			{fields.length > 0 && (
				<>
					<span className='text-slate-300'>·</span>
					<span className='text-slate-500'>Trường gửi lên:</span>
					{fields.map((field) => (
						<span
							key={field}
							className='rounded-[2px] bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700'
						>
							{snapshotLabels[field] ?? field}
						</span>
					))}
				</>
			)}
		</div>
	);
}

export default function AdminAuditLogsPage() {
	const [result, setResult] = useState<AdminAuditResponse | null>(null);
	const [queryInput, setQueryInput] = useState('');
	const [query, setQuery] = useState('');
	const [action, setAction] = useState('');
	const [resourceType, setResourceType] = useState('');
	const [fromDate, setFromDate] = useState('');
	const [toDate, setToDate] = useState('');
	const [page, setPage] = useState(1);
	const [refresh, setRefresh] = useState(0);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const activeTabGroup =
		auditTabGroups.find((group) =>
			group.tabs.some((tab) => tab.value === resourceType),
		) ?? auditTabGroups[0];
	const changeAuditTab = (value: string) => {
		setResourceType(value);
		setAction('');
		setPage(1);
	};
	const load = useCallback(async () => {
		setLoading(true);
		setError('');
		try {
			setResult(
				await getAdminAuditLogs({
					page,
					q: query,
					action,
					resourceType,
					fromDate,
					toDate,
				}),
			);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: 'Không tải được nhật ký hoạt động.',
			);
		} finally {
			setLoading(false);
		}
	}, [page, query, action, resourceType, fromDate, toDate]);
	useEffect(() => {
		const timer = window.setTimeout(() => {
			void load();
		}, 0);
		return () => window.clearTimeout(timer);
	}, [load, refresh]);
	function search(event: FormEvent) {
		event.preventDefault();
		setPage(1);
		setQuery(queryInput.trim());
	}

	return (
		<section className='flex h-full min-h-0 w-full flex-col gap-4'>
			<AdminPageHeading
				title='Nhật ký hoạt động'
				description='Tra cứu các thay đổi quản trị, người thực hiện và giá trị trước/sau.'
				action={
					<span className='inline-flex items-center gap-2 rounded-[2px] border border-violet-100 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800'>
						<ShieldCheck className='h-4 w-4' /> Chỉ Admin được xem
					</span>
				}
			/>
			<div className='grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3'>
				<div className='rounded-[2px] border border-blue-200 bg-blue-50 p-3 text-blue-900'>
					<p className='text-xs font-medium opacity-75'>Tổng bản ghi</p>
					<p className='mt-1 text-xl font-bold tabular-nums'>
						{loading ? (
							'—'
						) : (
							<AdminAnimatedCount value={result?.meta.total ?? 0} />
						)}
					</p>
				</div>
				<div className='rounded-[2px] border border-violet-200 bg-violet-50 p-3 text-violet-900'>
					<p className='text-xs font-medium opacity-75'>Loại thao tác</p>
					<p className='mt-1 text-xl font-bold tabular-nums'>
						{loading ? (
							'—'
						) : (
							<AdminAnimatedCount value={result?.meta.actions.length ?? 0} />
						)}
					</p>
				</div>
				<div className='hidden rounded-[2px] border border-emerald-200 bg-emerald-50 p-3 text-emerald-900 sm:block'>
					<p className='text-xs font-medium opacity-75'>Nguồn dữ liệu</p>
					<p className='mt-1 flex items-center gap-2 text-sm font-semibold'>
						<Activity className='h-4 w-4' /> Hoạt động Admin
					</p>
				</div>
			</div>
			<div className='shrink-0 rounded-[2px] border border-slate-200 bg-white p-2'>
				<p className='mb-1.5 px-1 text-xs text-slate-500'>
					Chọn nhóm để mở các loại nhật ký bên trong.
				</p>
				<div className='grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5'>
					{auditTabGroups.map((group) => {
						const selected = activeTabGroup.label === group.label;
						return (
							<button
								key={group.label}
								type='button'
								aria-pressed={selected}
								aria-expanded={group.tabs.length > 1 ? selected : undefined}
								onClick={() => changeAuditTab(group.tabs[0].value)}
								className={`flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-[2px] px-3 py-2 text-xs font-semibold transition-colors ${selected ? 'bg-blue-50 text-vnx-primary ring-1 ring-blue-100' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
							>
								<span>{group.label}</span>
								{group.tabs.length > 1 && (
									<span className='inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-400'>
										<span>{group.tabs.length}</span>
										<ChevronDown
											className={`h-3.5 w-3.5 transition-transform ${selected ? 'rotate-180 text-vnx-primary' : ''}`}
										/>
									</span>
								)}
							</button>
						);
					})}
				</div>
				{activeTabGroup.tabs.length > 1 && (
					<div
						role='tablist'
						aria-label={`Nhóm ${activeTabGroup.label}`}
						className='mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2'
					>
						{activeTabGroup.tabs.map((tab) => (
							<button
								key={tab.value}
								type='button'
								role='tab'
								aria-selected={resourceType === tab.value}
								onClick={() => changeAuditTab(tab.value)}
								className={`cursor-pointer rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors ${resourceType === tab.value ? 'bg-vnx-primary text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
							>
								{tab.label}
							</button>
						))}
					</div>
				)}
			</div>
			<form
				onSubmit={search}
				className='flex shrink-0 flex-wrap items-center gap-2 rounded-[2px] border border-slate-200 bg-white p-3'
			>
				<label className='relative min-w-[220px] flex-1'>
					<Search className='absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
					<input
						value={queryInput}
						onChange={(e) => setQueryInput(e.target.value)}
						placeholder='Tìm người thực hiện, email, mã…'
						className='h-10 w-full rounded-[2px] border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]'
					/>
				</label>
				<select
					value={action}
					onChange={(e) => {
						setAction(e.target.value);
						setPage(1);
					}}
					className='h-10 max-w-[230px] cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm'
				>
					<option value=''>Mọi thao tác</option>
					{result?.meta.actions.map((item) => (
						<option key={item.action} value={item.action}>
							{actionLabel(item.action)} ({item.count})
						</option>
					))}
				</select>
				<label className='flex items-center gap-2 text-xs font-medium text-slate-600'>
					Từ ngày
					<input
						type='date'
						value={fromDate}
						max={toDate || undefined}
						onChange={(event) => {
							setFromDate(event.target.value);
							setPage(1);
						}}
						className='h-10 w-[150px] cursor-pointer rounded-[2px] border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800 outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]'
					/>
				</label>
				<label className='flex items-center gap-2 text-xs font-medium text-slate-600'>
					Đến ngày
					<input
						type='date'
						value={toDate}
						min={fromDate || undefined}
						onChange={(event) => {
							setToDate(event.target.value);
							setPage(1);
						}}
						className='h-10 w-[150px] cursor-pointer rounded-[2px] border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800 outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]'
					/>
				</label>
				<button className='h-10 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover'>
					Tìm kiếm
				</button>
				<button
					type='button'
					onClick={() => setRefresh((v) => v + 1)}
					disabled={loading}
					title='Làm mới'
					aria-label='Làm mới'
					className='inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:opacity-50'
				>
					<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
				</button>
				{(fromDate || toDate) && (
					<button
						type='button'
						onClick={() => {
							setFromDate('');
							setToDate('');
							setPage(1);
						}}
						className='h-10 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50'
					>
						Xóa ngày lọc
					</button>
				)}
			</form>
			{error && (
				<p
					role='alert'
					className='shrink-0 rounded-[2px] border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700'
				>
					{error}
				</p>
			)}
			<div className='min-h-0 flex-1 overflow-auto rounded-[2px] border border-slate-200 bg-white'>
				<div className='divide-y divide-slate-100'>
					{result?.data.map((entry) => (
						<article key={entry.id} className='p-4 hover:bg-slate-50/60'>
							<div className='flex flex-wrap items-start justify-between gap-3'>
								<div className='flex min-w-0 items-start gap-3'>
									<span className='mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] bg-blue-50 text-vnx-primary'>
										<Activity className='h-4 w-4' />
									</span>
									<div className='min-w-0'>
										<h2 className='font-semibold text-slate-900'>
											{entryOperation(entry)}
										</h2>
										<p className='mt-1 text-sm text-slate-600'>
											{entry.user ? (
												<>
													<span className='font-medium text-slate-800'>
														{entry.user.fullName}
													</span>{' '}
													· {entry.user.email}
												</>
											) : (
												'Tài khoản đã bị xóa hoặc không xác định'
											)}
											<span className='mx-1.5 text-slate-300'>·</span>
											{resourceLabels[entryResourceType(entry)] ??
												entryResourceType(entry)}
											{entry.resourceId ? ` · ${entry.resourceId}` : ''}
										</p>
									</div>
								</div>
								<time className='shrink-0 text-xs text-slate-500'>
									{dateTime(entry.createdAt)}
								</time>
							</div>
							<GenericAuditSummary entry={entry} />
							{entry.resourceType === 'ORDER' && (
								<OrderAuditSummary before={entry.before} after={entry.after} />
							)}
							{entry.resourceType === 'POST' &&
								(entry.action.startsWith('POST_') ||
									(isRecord(entry.after) &&
										('changedFields' in entry.after ||
											'title' in entry.after))) && (
									<PostAuditSummary before={entry.before} after={entry.after} />
								)}
							{(entry.resourceType === 'POST_CATEGORY' ||
								entry.resourceType === 'POST_TAG') && (
								<PostTaxonomyAuditSummary
									before={entry.before}
									after={entry.after}
								/>
							)}
							{(entry.before || entry.after || entry.ip) && (
								<details className='group mt-3 ml-12'>
									<summary className='inline-flex cursor-pointer list-none items-center gap-1 text-xs font-semibold text-vnx-primary'>
										<ChevronDown className='h-3.5 w-3.5 transition-transform group-open:rotate-180' />{' '}
										Xem chi tiết tác động
									</summary>
									<div className='mt-2'>
										<SnapshotComparison
											before={entry.before}
											after={entry.after}
										/>
									</div>
									{entry.ip && (
										<p className='mt-2 text-xs text-slate-500'>
											IP thực hiện: {entry.ip}
										</p>
									)}
								</details>
							)}
						</article>
					))}
					{!loading && !result?.data.length && (
						<div className='px-4 py-16 text-center'>
							<Activity className='mx-auto h-8 w-8 text-slate-300' />
							<p className='mt-3 text-sm font-semibold text-slate-700'>
								Chưa có nhật ký phù hợp
							</p>
							<p className='mt-1 text-xs text-slate-500'>
								Các thao tác Admin có ghi nhận sẽ xuất hiện tại đây.
							</p>
						</div>
					)}
					{loading && <AdminLoadingPanel rows={5} />}
				</div>
			</div>
			{result && (
				<AdminPagination
					page={page}
					pages={Math.max(1, result.meta.totalPages)}
					total={result.meta.total}
					label='hoạt động'
					onPageChange={setPage}
				/>
			)}
		</section>
	);
}
