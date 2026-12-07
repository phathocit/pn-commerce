import type { Metadata } from 'next';
import { PcBuilder } from './builder';

export const metadata: Metadata = {
  title: 'Tự lắp PC theo linh kiện | PNTECH',
  description: 'Tự chọn linh kiện máy tính, xem giá và kiểm tra các thông số tương thích trước khi thêm cấu hình vào giỏ hàng.',
};

export default function PcBuilderPage() {
  return <PcBuilder />;
}
