export class ErrorCode {
  // ── SYSTEM ──────────────────────────────────────────────────────────────
  public static readonly SYS_VALIDATION_ERROR = new ErrorCode(
    'SYS_VALIDATION_ERROR',
    'Dữ liệu đầu vào không hợp lệ',
  );
  public static readonly SYS_INTERNAL_ERROR = new ErrorCode(
    'SYS_INTERNAL_ERROR',
    'Lỗi máy chủ nội bộ',
  );
  public static readonly SYS_TOO_MANY_REQUESTS = new ErrorCode(
    'SYS_TOO_MANY_REQUESTS',
    'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.',
  );

  // ── DATABASE ─────────────────────────────────────────────────────────────
  public static readonly DB_CONFLICT = new ErrorCode(
    'DB_CONFLICT',
    'Xung đột dữ liệu hệ thống',
  );
  public static readonly DB_NOT_FOUND = new ErrorCode(
    'DB_NOT_FOUND',
    'Không tìm thấy bản ghi trong cơ sở dữ liệu',
  );

  // ── AUTH ─────────────────────────────────────────────────────────────────
  public static readonly AUTH_UNAUTHORIZED = new ErrorCode(
    'AUTH_UNAUTHORIZED',
    'Vui lòng đăng nhập để tiếp tục',
  );
  public static readonly AUTH_ACCOUNT_LINK_REQUIRED = new ErrorCode(
    'AUTH_ACCOUNT_LINK_REQUIRED',
    'Tài khoản đã tồn tại, vui lòng đăng nhập',
  );
  public static readonly AUTH_USE_LOCAL_LOGIN = new ErrorCode(
    'AUTH_USE_LOCAL_LOGIN',
    'Email này đã được đăng ký bằng mật khẩu. Vui lòng đăng nhập bằng email và mật khẩu.',
  );
  public static readonly AUTH_USE_GOOGLE_LOGIN = new ErrorCode(
    'AUTH_USE_GOOGLE_LOGIN',
    'Email này đã được đăng ký bằng Google. Vui lòng đăng nhập bằng Google.',
  );
  public static readonly AUTH_GOOGLE_TOKEN_INVALID = new ErrorCode(
    'AUTH_GOOGLE_TOKEN_INVALID',
    'Token Google không hợp lệ',
  );
  public static readonly AUTH_PASSWORD_LOGIN_NOT_AVAILABLE = new ErrorCode(
    'AUTH_PASSWORD_LOGIN_NOT_AVAILABLE',
    'Tài khoản không được hỗ trợ đăng nhập bằng mật khẩu',
  );
  public static readonly AUTH_FORBIDDEN = new ErrorCode(
    'AUTH_FORBIDDEN',
    'Bạn không có quyền thực hiện hành động này',
  );
  public static readonly AUTH_INVALID_CREDENTIALS = new ErrorCode(
    'AUTH_INVALID_CREDENTIALS',
    'Thông tin đăng nhập không chính xác',
  );
  public static readonly AUTH_REFRESH_INVALID = new ErrorCode(
    'AUTH_REFRESH_INVALID',
    'Token không hợp lệ',
  );
  public static readonly AUTH_RESET_TOKEN_INVALID = new ErrorCode(
    'AUTH_RESET_TOKEN_INVALID',
    'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
  );
  public static readonly AUTH_RESET_INVALID =
    ErrorCode.AUTH_RESET_TOKEN_INVALID;
  public static readonly AUTH_CURRENT_PASSWORD_INVALID = new ErrorCode(
    'AUTH_CURRENT_PASSWORD_INVALID',
    'Mật khẩu hiện tại không chính xác',
  );
  public static readonly AUTH_NEW_PASSWORD_SAME_AS_CURRENT = new ErrorCode(
    'AUTH_NEW_PASSWORD_SAME_AS_CURRENT',
    'Mật khẩu mới phải khác mật khẩu hiện tại',
  );
  public static readonly AUTH_PASSWORD_CHANGE_NOT_AVAILABLE = new ErrorCode(
    'AUTH_PASSWORD_CHANGE_NOT_AVAILABLE',
    'Tài khoản này đăng nhập bằng Google và không sử dụng mật khẩu PNTECH.',
  );
  public static readonly PROFILE_PHONE_ALREADY_IN_USE = new ErrorCode(
    'PROFILE_PHONE_ALREADY_IN_USE',
    'Số điện thoại đã được sử dụng bởi tài khoản khác',
  );

  // ── USER ─────────────────────────────────────────────────────────────────
  public static readonly USER_NOT_FOUND = new ErrorCode(
    'USER_NOT_FOUND',
    'Không tìm thấy người dùng',
  );
  public static readonly USER_ACCOUNT_INACTIVE = new ErrorCode(
    'USER_ACCOUNT_INACTIVE',
    'Tài khoản hiện không hoạt động',
  );
  public static readonly USER_EMAIL_EXISTS = new ErrorCode(
    'USER_EMAIL_EXISTS',
    'Email đã tồn tại trong hệ thống',
  );
  public static readonly USER_PHONE_EXISTS = new ErrorCode(
    'USER_PHONE_EXISTS',
    'Số điện thoại đã tồn tại',
  );
  public static readonly AUTH_ROLE_NOT_FOUND = new ErrorCode(
    'AUTH_ROLE_NOT_FOUND',
    'Không tìm thấy quyền truy cập',
  );

  // ── PRODUCT ──────────────────────────────────────────────────────────────
  public static readonly PRODUCT_NOT_FOUND = new ErrorCode(
    'PRODUCT_NOT_FOUND',
    'Không tìm thấy sản phẩm',
  );
  public static readonly PRODUCT_OUT_OF_STOCK = new ErrorCode(
    'PRODUCT_OUT_OF_STOCK',
    'Sản phẩm đã hết hàng',
  );
  public static readonly PRODUCT_COMPARE_PRICE_INVALID = new ErrorCode(
    'PRODUCT_COMPARE_PRICE_INVALID',
    'Giá so sánh phải lớn hơn giá bán',
  );
  public static readonly PRODUCT_SERIAL_NOT_ENOUGH = new ErrorCode(
    'PRODUCT_SERIAL_NOT_ENOUGH',
    'Không đủ serial khả dụng cho sản phẩm',
  );
  public static readonly PRODUCT_HAS_STOCK = new ErrorCode(
    'PRODUCT_HAS_STOCK',
    'Sản phẩm đang có tồn kho, không thể xóa',
  );
  public static readonly PRODUCT_HAS_SERIAL_STOCK = new ErrorCode(
    'PRODUCT_HAS_SERIAL_STOCK',
    'Sản phẩm đang có serial, không thể xóa',
  );
  public static readonly PRODUCT_SPEC_FILTER_NOT_SUPPORTED = new ErrorCode(
    'PRODUCT_SPEC_FILTER_NOT_SUPPORTED',
    'Sản phẩm không hỗ trợ bộ lọc thông số kỹ thuật',
  );
  public static readonly PRODUCT_SPEC_FILTER_TYPE_REQUIRED = new ErrorCode(
    'PRODUCT_SPEC_FILTER_TYPE_REQUIRED',
    'Vui lòng chọn loại sản phẩm',
  );

  // ── CART ─────────────────────────────────────────────────────────────────
  public static readonly CART_EMPTY = new ErrorCode(
    'CART_EMPTY',
    'Giỏ hàng đang trống',
  );
  public static readonly CART_ITEM_NOT_FOUND = new ErrorCode(
    'CART_ITEM_NOT_FOUND',
    'Không tìm thấy sản phẩm trong giỏ hàng',
  );
  public static readonly CART_INSUFFICIENT_STOCK = new ErrorCode(
    'CART_INSUFFICIENT_STOCK',
    'Số lượng sản phẩm không đủ',
  );
  public static readonly CART_INVALID_QUANTITY = new ErrorCode(
    'CART_INVALID_QUANTITY',
    'Số lượng sản phẩm không hợp lệ',
  );

  // ── ORDER ─────────────────────────────────────────────────────────────────
  public static readonly ORDER_NOT_FOUND = new ErrorCode(
    'ORDER_NOT_FOUND',
    'Không tìm thấy đơn hàng',
  );
  public static readonly CUSTOMER_ADDRESS_NOT_FOUND = new ErrorCode(
    'CUSTOMER_ADDRESS_NOT_FOUND',
    'Không tìm thấy địa chỉ đã lưu',
  );
  public static readonly ORDER_CANNOT_SHIP = new ErrorCode(
    'ORDER_CANNOT_SHIP',
    'Không thể giao đơn hàng',
  );
  public static readonly ORDER_CANNOT_COMPLETE = new ErrorCode(
    'ORDER_CANNOT_COMPLETE',
    'Chỉ đơn hàng đang giao mới có thể hoàn tất',
  );
  public static readonly ORDER_CANNOT_CANCEL = new ErrorCode(
    'ORDER_CANNOT_CANCEL',
    'Không thể hủy đơn hàng',
  );
  public static readonly ORDER_CANNOT_CONFIRM = new ErrorCode(
    'ORDER_CANNOT_CONFIRM',
    'Chỉ đơn hàng đang chờ mới có thể xác nhận',
  );
  public static readonly ORDER_NO_PAYMENT_INFO = new ErrorCode(
    'ORDER_NO_PAYMENT_INFO',
    'Đơn hàng chưa có thông tin thanh toán',
  );
  public static readonly ORDER_PAYMENT_UNPAID = new ErrorCode(
    'ORDER_PAYMENT_UNPAID',
    'Đơn hàng chưa được thanh toán',
  );
  public static readonly ORDER_INVALID_STATUS = new ErrorCode(
    'ORDER_INVALID_STATUS',
    'Trạng thái đơn hàng không hợp lệ',
  );
  public static readonly ORDER_CREATE_FAILED = new ErrorCode(
    'ORDER_CREATE_FAILED',
    'Không thể tạo đơn hàng. Vui lòng thử lại',
  );
  public static readonly ORDER_PRICE_CHANGED = new ErrorCode(
    'ORDER_PRICE_CHANGED',
    'Ưu đãi đã kết thúc hoặc giá sản phẩm vừa thay đổi. Vui lòng kiểm tra giá mới trước khi tiếp tục.',
  );
  public static readonly ORDER_IDEMPOTENCY_CONFLICT = new ErrorCode(
    'ORDER_IDEMPOTENCY_CONFLICT',
    'Mã yêu cầu đặt hàng đã được sử dụng cho tài khoản khác.',
  );
  public static readonly ORDER_EXPIRED = new ErrorCode(
    'ORDER_EXPIRED',
    'Đơn hàng đã hết hạn thanh toán',
  );

  // ── PAYMENT ──────────────────────────────────────────────────────────────
  public static readonly PAYMENT_NOT_FOUND = new ErrorCode(
    'PAYMENT_NOT_FOUND',
    'Không tìm thấy thanh toán',
  );
  public static readonly PAYMENT_INVALID_STATUS = new ErrorCode(
    'PAYMENT_INVALID_STATUS',
    'Trạng thái thanh toán không hợp lệ',
  );
  public static readonly PAYMENT_NOT_CONFIGURED = new ErrorCode(
    'PAYMENT_NOT_CONFIGURED',
    'Thanh toán VNPay chưa được cấu hình. Vui lòng chọn COD hoặc liên hệ quản trị viên.',
  );
  public static readonly ORDER_REFUND_REQUIRED = new ErrorCode(
    'ORDER_REFUND_REQUIRED',
    'Đơn VNPay đã thanh toán. Cần đối soát và hoàn tiền trước khi hủy đơn.',
  );

  // ── COUPON ────────────────────────────────────────────────────────────────
  public static readonly COUPON_NOT_FOUND = new ErrorCode(
    'COUPON_NOT_FOUND',
    'Không tìm thấy mã giảm giá',
  );
  public static readonly COUPON_INVALID = new ErrorCode(
    'COUPON_INVALID',
    'Mã giảm giá không hợp lệ',
  );
  public static readonly COUPON_EXPIRED = new ErrorCode(
    'COUPON_EXPIRED',
    'Mã giảm giá đã hết hạn',
  );
  public static readonly COUPON_USAGE_LIMIT = new ErrorCode(
    'COUPON_USAGE_LIMIT',
    'Mã giảm giá đã hết lượt sử dụng',
  );
  public static readonly COUPON_MIN_ORDER_AMOUNT = new ErrorCode(
    'COUPON_MIN_ORDER_AMOUNT',
    'Giá trị đơn hàng chưa đạt mức tối thiểu để áp dụng mã giảm giá',
  );
  public static readonly COUPON_CODE_EXISTS = new ErrorCode(
    'COUPON_CODE_EXISTS',
    'Mã voucher đã được sử dụng',
  );
  public static readonly COUPON_TERMS_LOCKED = new ErrorCode(
    'COUPON_TERMS_LOCKED',
    'Voucher đã phát sinh lượt dùng; hãy tạo voucher mới để thay đổi chính sách giảm.',
  );
  public static readonly PRODUCT_DISCOUNT_OVERLAP = new ErrorCode(
    'PRODUCT_DISCOUNT_OVERLAP',
    'Phiên bản đã có chương trình giảm giá trùng thời gian',
  );
  public static readonly PRODUCT_DISCOUNT_CAMPAIGN_MANAGED = new ErrorCode(
    'PRODUCT_DISCOUNT_CAMPAIGN_MANAGED',
    'Mức giảm này thuộc một đợt hàng loạt. Hãy quản lý trong mục Đợt hàng loạt.',
  );

  // ── CATALOG (Brand / Category / Type / Model) ─────────────────────────────
  public static readonly BRAND_NOT_FOUND = new ErrorCode(
    'BRAND_NOT_FOUND',
    'Không tìm thấy thương hiệu',
  );
  public static readonly BRAND_INACTIVE = new ErrorCode(
    'BRAND_INACTIVE',
    'Thương hiệu không hoạt động',
  );
  public static readonly BRAND_IN_USE = new ErrorCode(
    'BRAND_IN_USE',
    'Thương hiệu đang được sử dụng',
  );
  public static readonly BRAND_UPDATE_FAILED = new ErrorCode(
    'BRAND_UPDATE_FAILED',
    'Cập nhật thương hiệu thất bại',
  );

  public static readonly CATEGORY_NOT_FOUND = new ErrorCode(
    'CATEGORY_NOT_FOUND',
    'Không tìm thấy danh mục',
  );
  public static readonly CATEGORY_INACTIVE = new ErrorCode(
    'CATEGORY_INACTIVE',
    'Danh mục không hoạt động',
  );
  public static readonly CATEGORY_HAS_TYPES = new ErrorCode(
    'CATEGORY_HAS_TYPES',
    'Không thể xóa danh mục đang chứa loại sản phẩm',
  );
  public static readonly CATEGORY_UPDATE_FAILED = new ErrorCode(
    'CATEGORY_UPDATE_FAILED',
    'Cập nhật danh mục thất bại',
  );

  public static readonly TYPE_NOT_FOUND = new ErrorCode(
    'TYPE_NOT_FOUND',
    'Không tìm thấy loại sản phẩm',
  );
  public static readonly TYPE_INACTIVE = new ErrorCode(
    'TYPE_INACTIVE',
    'Loại sản phẩm không hoạt động',
  );
  public static readonly TYPE_HAS_SPECIFICATIONS = new ErrorCode(
    'TYPE_HAS_SPECIFICATIONS',
    'Loại sản phẩm có thông số kỹ thuật',
  );
  public static readonly TYPE_HAS_PRODUCTS = new ErrorCode(
    'TYPE_HAS_PRODUCTS',
    'Loại sản phẩm có sản phẩm',
  );
  public static readonly TYPE_SPEC_DISABLED = new ErrorCode(
    'TYPE_SPEC_DISABLED',
    'Loại sản phẩm chưa bật theo dõi thông số kỹ thuật',
  );
  public static readonly TYPE_UPDATE_FAILED = new ErrorCode(
    'TYPE_UPDATE_FAILED',
    'Cập nhật loại sản phẩm thất bại',
  );

  public static readonly MODEL_NOT_FOUND = new ErrorCode(
    'MODEL_NOT_FOUND',
    'Không tìm thấy model',
  );
  public static readonly MODEL_INACTIVE = new ErrorCode(
    'MODEL_INACTIVE',
    'Model không hoạt động',
  );
  public static readonly MODEL_IN_USE = new ErrorCode(
    'MODEL_IN_USE',
    'Model đang được sử dụng',
  );

  public static readonly SLUG_EXISTS = new ErrorCode(
    'SLUG_EXISTS',
    'Đường dẫn (slug) đã tồn tại',
  );

  // ── SPECIFICATION ─────────────────────────────────────────────────────────
  public static readonly SPEC_GROUP_NOT_FOUND = new ErrorCode(
    'SPEC_GROUP_NOT_FOUND',
    'Không tìm thấy nhóm thông số kỹ thuật',
  );
  public static readonly SPEC_GROUP_HAS_DEFS = new ErrorCode(
    'SPEC_GROUP_HAS_DEFS',
    'Nhóm thông số kỹ thuật đã có định nghĩa',
  );
  public static readonly SPEC_DEF_NOT_FOUND = new ErrorCode(
    'SPEC_DEF_NOT_FOUND',
    'Không tìm thấy định nghĩa thông số kỹ thuật',
  );
  public static readonly SPEC_DEF_IN_USE = new ErrorCode(
    'SPEC_DEF_IN_USE',
    'Không thể xóa định nghĩa thông số kỹ thuật đang được sử dụng',
  );
  public static readonly SPEC_DEF_KEY_LOCKED = new ErrorCode(
    'SPEC_DEF_KEY_LOCKED',
    'Không thể thay đổi key của định nghĩa thông số kỹ thuật đang được sử dụng',
  );
  public static readonly SPEC_DEF_NOT_SELECT = new ErrorCode(
    'SPEC_DEF_NOT_SELECT',
    'Không thể thêm option cho định nghĩa thông số kỹ thuật không phải là select',
  );
  public static readonly SPEC_DEF_NOT_FILTERABLE = new ErrorCode(
    'SPEC_DEF_NOT_FILTERABLE',
    'Vui lòng chọn thông số kỹ thuật có thể lọc',
  );
  public static readonly SPEC_OPT_NOT_FOUND = new ErrorCode(
    'SPEC_OPT_NOT_FOUND',
    'Không tìm thấy option thông số kỹ thuật',
  );
  public static readonly SPEC_OPT_VALUE_LOCKED = new ErrorCode(
    'SPEC_OPT_VALUE_LOCKED',
    'Không thể thay đổi value của option thông số kỹ thuật đang được sử dụng',
  );
  public static readonly SPEC_OPT_IN_USE = new ErrorCode(
    'SPEC_OPT_IN_USE',
    'Không thể xóa option thông số kỹ thuật đang được sử dụng',
  );
  public static readonly SPEC_OPT_INACTIVE = new ErrorCode(
    'SPEC_OPT_INACTIVE',
    'Option thông số kỹ thuật không hoạt động',
  );
  public static readonly SPEC_OPT_DEF_MISMATCH = new ErrorCode(
    'SPEC_OPT_DEF_MISMATCH',
    'Option thông số kỹ thuật không thuộc định nghĩa thông số kỹ thuật',
  );
  public static readonly SPEC_INVALID_VALUE = new ErrorCode(
    'SPEC_INVALID_VALUE',
    'Thông số kỹ thuật không hợp lệ',
  );
  public static readonly SPEC_INVALID_UNIT = new ErrorCode(
    'SPEC_INVALID_UNIT',
    'Không tìm thấy đơn vị thông số kỹ thuật',
  );
  public static readonly SPEC_INVALID_RULE = new ErrorCode(
    'SPEC_INVALID_RULE',
    'Ràng buộc của định nghĩa thông số kỹ thuật không hợp lệ',
  );
  public static readonly SPEC_INVALID_FILTER_CFG = new ErrorCode(
    'SPEC_INVALID_FILTER_CFG',
    'Cấu hình bộ lọc cho thông số kỹ thuật không hợp lệ',
  );
  public static readonly SPEC_FILTER_TYPE_MISMATCH = new ErrorCode(
    'SPEC_FILTER_TYPE_MISMATCH',
    'Loại dữ liệu thông số kỹ thuật không hợp lệ',
  );
  public static readonly SPEC_DEF_TYPE_MISMATCH = new ErrorCode(
    'SPEC_DEF_TYPE_MISMATCH',
    'Định nghĩa thông số kỹ thuật không hợp lệ',
  );

  // ── STORAGE ───────────────────────────────────────────────────────────────
  public static readonly STORAGE_UPLOAD_FAILED = new ErrorCode(
    'STORAGE_UPLOAD_FAILED',
    'Không thể tải file lên MinIO',
  );
  public static readonly STORAGE_DELETE_FAILED = new ErrorCode(
    'STORAGE_DELETE_FAILED',
    'Không thể xóa file trong MinIO',
  );
  public static readonly STORAGE_FILE_REQUIRED = new ErrorCode(
    'STORAGE_FILE_REQUIRED',
    'File không được để trống',
  );
  public static readonly STORAGE_INVALID_TYPE = new ErrorCode(
    'STORAGE_INVALID_TYPE',
    'Định dạng file không được hỗ trợ',
  );
  public static readonly STORAGE_FILE_TOO_LARGE = new ErrorCode(
    'STORAGE_FILE_TOO_LARGE',
    'Dung lượng file quá lớn',
  );

  // ── ADDRESS ───────────────────────────────────────────────────────────────
  public static readonly ADDR_PROVINCE_INVALID = new ErrorCode(
    'ADDR_PROVINCE_INVALID',
    'Tỉnh/Thành phố không hợp lệ',
  );
  public static readonly ADDR_WARD_INVALID = new ErrorCode(
    'ADDR_WARD_INVALID',
    'Phường/Xã không hợp lệ',
  );
  public static readonly ADDR_WARD_PROVINCE_MISMATCH = new ErrorCode(
    'ADDR_WARD_PROVINCE_MISMATCH',
    'Phường/Xã không thuộc Tỉnh/Thành phố đã chọn',
  );

  // Private constructor (Java-style Enum pattern)
  private constructor(
    public readonly code: string,
    public readonly message: string,
  ) {}
}
