import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { IntegrationSettingsService } from '../integrations/integration-settings.service';

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

function currency(value: number) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
}

function messageId(localPart: string) {
  let domain = 'localhost';
  try {
    domain = new URL(process.env.PUBLIC_SITE_URL ?? process.env.FRONTEND_URL ?? 'http://localhost:3000').hostname;
  } catch {}
  return `<${localPart}@${domain}>`;
}

@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;
  private transporterVersion = 0;

  constructor(
    private readonly integrationSettings: IntegrationSettingsService,
  ) {}

  private async getTransporter(): Promise<Transporter> {
    const settings = await this.integrationSettings.smtpSettings();
    const version = settings.updatedAt.getTime();
    if (!this.transporter || version !== this.transporterVersion) {
      this.transporter?.close();
      this.transporter = nodemailer.createTransport({
        host: settings.host,
        port: settings.port,
        secure: settings.secure,
        auth: { user: settings.user, pass: settings.password },
      });
      this.transporterVersion = version;
    }
    return this.transporter;
  }

  private async getFrom(): Promise<string> {
    return (await this.integrationSettings.smtpSettings()).from;
  }
  async onModuleInit(): Promise<void> {
    try {
      await (await this.getTransporter()).verify();

      this.logger.log('SMTP connection verified');
    } catch {
      this.logger.error('SMTP connection verification failed');
    }
  }

  async sendPasswordReset(params: {
    email: string;
    resetUrl: string;
  }): Promise<void> {
    const from = await this.getFrom();

    await (
      await this.getTransporter()
    ).sendMail({
      from,
      to: params.email,
      subject: 'Đặt lại mật khẩu',
      text: [
        'Bạn đã yêu cầu đặt lại mật khẩu.',
        '',
        `Mở liên kết sau để đặt lại mật khẩu:`,
        params.resetUrl,
        '',
        'Liên kết này sẽ hết hạn sau 15 phút.',
        '',
        'Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email.',
      ].join('\n'),
      html: `
        <div>
          <h2>Đặt lại mật khẩu</h2>

          <p>Bạn đã yêu cầu đặt lại mật khẩu.</p>

          <p>
            <a href="${params.resetUrl}">
              Đặt lại mật khẩu
            </a>
          </p>

          <p>
            Liên kết này sẽ hết hạn sau 15 phút.
          </p>

          <p>
            Nếu bạn không thực hiện yêu cầu này,
            hãy bỏ qua email.
          </p>
        </div>
      `,
    });
    this.logger.log('Password reset email sent');
  }

  async sendConsultationRequest(params: {
    name: string;
    email: string;
    phone: string;
    company?: string;
    serviceName: string;
    needs: string;
  }): Promise<void> {
    const from = await this.getFrom();
    const escapeHtml = (value: string) =>
      value.replace(/[&<>"']/g, (character) => {
        const entities: Record<string, string> = {
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        };
        return entities[character];
      });

    const name = escapeHtml(params.name);
    const email = escapeHtml(params.email);
    const phone = escapeHtml(params.phone);
    const company = escapeHtml(params.company || 'Không cung cấp');
    const serviceName = escapeHtml(params.serviceName);
    const needs = escapeHtml(params.needs).replace(/\r?\n/g, '<br>');

    const notificationEmail = process.env.ORDER_NOTIFICATION_EMAIL?.trim();
    if (!notificationEmail) throw new Error('Thiếu ORDER_NOTIFICATION_EMAIL để nhận yêu cầu tư vấn.');

    await (
      await this.getTransporter()
    ).sendMail({
      from,
      to: notificationEmail,
      replyTo: params.email,
      subject: `[Yêu cầu tư vấn] ${params.serviceName} - ${params.name}`,
      text: [
        `Dịch vụ: ${params.serviceName}`,
        `Họ tên: ${params.name}`,
        `Email: ${params.email}`,
        `Điện thoại: ${params.phone}`,
        `Công ty: ${params.company || 'Không cung cấp'}`,
        '',
        'Nội dung cần tư vấn:',
        params.needs,
      ].join('\n'),
      html: `
        <h2>Yêu cầu tư vấn dịch vụ</h2>
        <p><strong>Dịch vụ:</strong> ${serviceName}</p>
        <p><strong>Họ tên:</strong> ${name}</p>
        <p><strong>Email:</strong> ${email}</p>
        <p><strong>Điện thoại:</strong> ${phone}</p>
        <p><strong>Công ty:</strong> ${company}</p>
        <p><strong>Nội dung cần tư vấn:</strong></p>
        <p>${needs}</p>
      `,
    });

    this.logger.log(`Consultation request sent for ${params.serviceName}`);
  }

  async sendOrderConfirmation(params: {
    orderId: string;
    orderCode: string;
    receiverName: string;
    receiverEmail: string;
    receiverPhone: string;
    shippingAddress: string;
    createdAt: Date;
    paymentMethod: 'COD' | 'VNPAY';
    items: Array<{ name: string; quantity: number; unitPrice: number; subtotal: number }>;
    subtotal: number;
    vatAmount: number;
    shippingFee: number;
    totalAmount: number;
    shippingFeePending?: boolean;
    invoiceRequested?: boolean;
    orderUrl: string;
  }): Promise<void> {
    const paymentText = params.paymentMethod === 'VNPAY'
      ? 'Đã thanh toán qua VNPay'
      : 'Thanh toán khi nhận hàng (COD)';
    const createdAt = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short',
    }).format(params.createdAt);
    const itemLines = params.items.map((item) =>
      `${item.name} × ${item.quantity} — ${currency(item.subtotal)}`,
    );
    const text = [
      `Xin chào ${params.receiverName},`,
      '',
      `PNTECH đã tiếp nhận đơn hàng ${params.orderCode} lúc ${createdAt}.`,
      `Phương thức thanh toán: ${paymentText}.`,
      '',
      'Sản phẩm:',
      ...itemLines,
      '',
      `Tạm tính: ${currency(params.subtotal)}`,
      `VAT sản phẩm: ${currency(params.vatAmount)}`,
      ...(params.shippingFeePending ? ['Phí giao hàng: Nhân viên PNTECH sẽ xác nhận qua điện thoại.', `Tiền hàng + VAT: ${currency(params.subtotal + params.vatAmount)}`]
        : [`Phí giao hàng: ${currency(params.shippingFee)}`, `Tổng cộng: ${currency(params.totalAmount)}`]),
      '',
      `Người nhận: ${params.receiverName} — ${params.receiverPhone}`,
      `Địa chỉ: ${params.shippingAddress}`,
      ...(params.invoiceRequested ? ['', 'Yêu cầu xuất hóa đơn đã được ghi nhận; PNTECH sẽ kiểm tra thông tin trước khi xử lý.'] : []),
      '',
      `Theo dõi đơn hàng: ${params.orderUrl}`,
      '',
      params.shippingFeePending
        ? 'Nhân viên PNTECH sẽ gọi để xác nhận phí giao hàng và tổng tiền COD trước khi giao.'
        : 'PNTECH sẽ cập nhật khi đơn hàng được xử lý.',
    ].join('\n');
    const rows = params.items.map((item) => `
      <tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0">${escapeHtml(item.name)}<br><span style="color:#64748b">${currency(item.unitPrice)} × ${item.quantity}</span></td>
      <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap">${currency(item.subtotal)}</td></tr>
    `).join('');
    const html = `
      <div style="background:#f8fafc;padding:24px;font-family:Arial,sans-serif;color:#0f172a">
        <div style="max-width:620px;margin:auto;background:white;border:1px solid #e2e8f0;padding:28px">
          <p style="font-size:20px;font-weight:700;color:#1355a0;margin:0 0 16px">PNTECH</p>
          <h1 style="font-size:22px;margin:0 0 12px">Đã tiếp nhận đơn hàng ${escapeHtml(params.orderCode)}</h1>
          <p>Xin chào ${escapeHtml(params.receiverName)}, đơn hàng của bạn đã được ghi nhận lúc ${escapeHtml(createdAt)}.</p>
          <p><strong>Thanh toán:</strong> ${paymentText}</p>
          <table style="width:100%;border-collapse:collapse;margin:20px 0"><tbody>${rows}</tbody></table>
          <p style="text-align:right">Tạm tính: ${currency(params.subtotal)}<br>VAT sản phẩm: ${currency(params.vatAmount)}${params.shippingFeePending
            ? `<br>Phí giao hàng: Nhân viên PNTECH sẽ xác nhận qua điện thoại.<br><strong>Tiền hàng + VAT: ${currency(params.subtotal + params.vatAmount)}</strong>`
            : `<br>Phí giao hàng: ${currency(params.shippingFee)}<br><strong>Tổng cộng: ${currency(params.totalAmount)}</strong>`}</p>
          <p><strong>Người nhận:</strong> ${escapeHtml(params.receiverName)} · ${escapeHtml(params.receiverPhone)}<br><strong>Địa chỉ:</strong> ${escapeHtml(params.shippingAddress)}</p>
          ${params.invoiceRequested ? '<p>Yêu cầu xuất hóa đơn đã được ghi nhận; PNTECH sẽ kiểm tra thông tin trước khi xử lý.</p>' : ''}
          <p><a href="${escapeHtml(params.orderUrl)}" style="display:inline-block;background:#1355a0;color:white;text-decoration:none;padding:12px 18px">Xem đơn hàng của tôi</a></p>
          <p style="color:#64748b;font-size:13px">${params.shippingFeePending
            ? 'Nhân viên PNTECH sẽ gọi để xác nhận phí giao hàng và tổng tiền COD trước khi giao.'
            : 'PNTECH sẽ cập nhật khi đơn hàng được xử lý.'}</p>
        </div>
      </div>`;
    await (await this.getTransporter()).sendMail({
      from: await this.getFrom(),
      to: params.receiverEmail,
      messageId: messageId(`order-confirmation-${params.orderId}`),
      subject: `[PNTECH] Xác nhận đơn hàng ${params.orderCode}`,
      text,
      html,
    });
  }

  async sendOrderCancellation(params: {
    orderCode: string;
    receiverName: string;
    receiverEmail: string;
    cancelledAt: Date;
    cancelNote?: string | null;
    orderUrl: string;
  }): Promise<void> {
    const cancelledAt = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short',
    }).format(params.cancelledAt);
    const reason = params.cancelNote?.trim() || '';
    await (await this.getTransporter()).sendMail({
      from: await this.getFrom(),
      to: params.receiverEmail,
      messageId: messageId(`order-cancelled-${params.orderCode}`),
      subject: `[PNTECH] Thông báo hủy đơn hàng ${params.orderCode}`,
      text: [
        `Xin chào ${params.receiverName},`,
        '',
        `Đơn hàng ${params.orderCode} đã được hủy lúc ${cancelledAt}.`,
        ...(reason ? [`Lý do: ${reason}`] : []),
        '',
        `Xem thông tin đơn hàng: ${params.orderUrl}`,
        '',
        'Nếu bạn cần hỗ trợ, vui lòng liên hệ PNTECH.',
      ].join('\n'),
      html: `<div style="font-family:Arial,sans-serif;color:#0f172a"><h2>Thông báo hủy đơn hàng</h2><p>Xin chào ${escapeHtml(params.receiverName)},</p><p>Đơn hàng <strong>${escapeHtml(params.orderCode)}</strong> đã được hủy lúc ${escapeHtml(cancelledAt)}.</p>${reason ? `<p><strong>Lý do:</strong> ${escapeHtml(reason)}</p>` : ''}<p><a href="${escapeHtml(params.orderUrl)}">Xem thông tin đơn hàng</a></p><p>Nếu bạn cần hỗ trợ, vui lòng liên hệ PNTECH.</p></div>`,
    });
  }

  async sendGuestOrderLookupCode(params: { email: string; name: string; orderCode: string; code: string }): Promise<void> {
    await (await this.getTransporter()).sendMail({
      from: await this.getFrom(),
      to: params.email,
      subject: `[PNTECH] Mã tra cứu đơn hàng ${params.orderCode}`,
      text: `Xin chào ${params.name},\n\nMã xác minh để tra cứu đơn hàng ${params.orderCode} là: ${params.code}\nMã có hiệu lực trong 10 phút và chỉ sử dụng một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.`,
      html: `<div style="font-family:Arial,sans-serif;color:#0f172a"><h2>Tra cứu đơn hàng PNTECH</h2><p>Xin chào ${escapeHtml(params.name)},</p><p>Mã xác minh cho đơn <strong>${escapeHtml(params.orderCode)}</strong>:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${params.code}</p><p>Mã có hiệu lực trong 10 phút và chỉ sử dụng một lần.</p><p>Nếu bạn không yêu cầu mã này, hãy bỏ qua email.</p></div>`,
    });
  }

  async sendGuestProductReviewInvitation(params: { email: string; name: string; orderCode: string; items: Array<{ name: string; url: string }> }): Promise<void> {
    const rows = params.items.map((item) => `<li style="margin:12px 0"><strong>${escapeHtml(item.name)}</strong><br><a href="${escapeHtml(item.url)}">Đánh giá sản phẩm</a></li>`).join('');
    await (await this.getTransporter()).sendMail({
      from: await this.getFrom(),
      to: params.email,
      messageId: messageId(`product-review-${params.orderCode}`),
      subject: `[PNTECH] Mời đánh giá sản phẩm trong đơn ${params.orderCode}`,
      text: [
        `Xin chào ${params.name},`,
        '',
        `Đơn hàng ${params.orderCode} đã hoàn tất. PNTECH mời bạn chia sẻ trải nghiệm về sản phẩm:`,
        ...params.items.flatMap((item) => [`- ${item.name}: ${item.url}`]),
        '',
        'Mỗi liên kết chỉ dùng để đánh giá đúng sản phẩm trong đơn hàng của bạn. Liên kết có hiệu lực trong 90 ngày.',
      ].join('\n'),
      html: `<div style="font-family:Arial,sans-serif;color:#0f172a"><h2>Cảm ơn bạn đã mua hàng tại PNTECH</h2><p>Xin chào ${escapeHtml(params.name)}, đơn <strong>${escapeHtml(params.orderCode)}</strong> đã hoàn tất.</p><p>Bạn có thể đánh giá các sản phẩm đã mua:</p><ul>${rows}</ul><p style="color:#64748b;font-size:13px">Mỗi liên kết chỉ dùng để đánh giá đúng sản phẩm trong đơn hàng của bạn và có hiệu lực trong 90 ngày.</p></div>`,
    });
  }
}
