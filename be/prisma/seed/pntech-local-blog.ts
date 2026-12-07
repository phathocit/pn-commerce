import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../../generated/prisma/client';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is not set.');

const target = new URL(databaseUrl);
if (target.pathname !== '/pntech' || !['127.0.0.1', 'localhost'].includes(target.hostname)) {
  throw new Error('Refusing to write: sample blog content is restricted to the local pntech database.');
}

type ContentNode = {
  type: string;
  attrs?: Record<string, string | number | boolean | null>;
  text?: string;
  content?: ContentNode[];
};

type ArticleSection = { heading: string; paragraphs?: string[]; bullets?: string[] };
type SampleArticle = {
  title: string;
  slug: string;
  excerpt: string;
  seoDescription: string;
  category: string;
  tags: string[];
  publishedAt: string;
  introduction: string;
  sections: ArticleSection[];
  conclusion: string;
};

const articleNote = 'Bài viết mẫu PNTECH dùng để hoàn thiện và kiểm tra website. Hãy đối chiếu nhu cầu thực tế, thông số từ nhà sản xuất và chính sách hiện hành trước khi quyết định mua.';

const articles: SampleArticle[] = [
  {
    title: 'Cách chọn laptop học tập và làm việc văn phòng',
    slug: 'pntech-mau-chon-laptop-hoc-tap-van-phong',
    excerpt: 'Một checklist dễ áp dụng để chọn laptop theo công việc, tính di động, màn hình, bộ nhớ và khả năng nâng cấp.',
    seoDescription: 'Hướng dẫn chọn laptop học tập, làm việc văn phòng theo nhu cầu sử dụng, tính di động, màn hình, bộ nhớ và khả năng nâng cấp.',
    category: 'huong-dan-cong-nghe', tags: ['laptop', 'chon-mua', 'huong-dan'], publishedAt: '2026-11-20T09:00:00.000Z',
    introduction: 'Một chiếc laptop phù hợp giúp việc học và làm việc thuận tiện hơn trong nhiều năm. Thay vì bắt đầu từ thương hiệu hay cấu hình cao nhất, hãy xác định công việc thường làm và cách bạn mang máy theo mỗi ngày.',
    sections: [
      { heading: '1. Liệt kê phần mềm và công việc thường dùng', paragraphs: ['Soạn thảo, họp trực tuyến và duyệt web thường cần cấu hình khác với dựng video, thiết kế 3D hoặc chạy nhiều máy ảo. Hãy ghi lại ứng dụng quan trọng và yêu cầu tối thiểu do nhà phát triển công bố.', 'Nếu công việc chủ yếu là văn phòng, ưu tiên máy phản hồi nhanh, bàn phím tốt và webcam, micro đáp ứng các buổi họp. Với phần mềm chuyên môn, kiểm tra riêng yêu cầu CPU, RAM và GPU trước khi chọn.'] },
      { heading: '2. Cân bằng kích thước với tính di động', paragraphs: ['Màn hình lớn tạo không gian làm việc rộng, trong khi máy nhỏ thường thuận tiện hơn khi di chuyển. Hãy cân nhắc trọng lượng cả bộ sạc và thời lượng pin theo lịch học hoặc lịch làm việc thực tế.', 'Nếu thường làm việc tại bàn, bạn có thể ghép laptop với màn hình, bàn phím và chuột rời. Khi đó, máy không cần hy sinh quá nhiều cho độ mỏng nhẹ.'] },
      { heading: '3. Kiểm tra RAM, ổ lưu trữ và khả năng nâng cấp', paragraphs: ['Dung lượng RAM và SSD ảnh hưởng trực tiếp đến việc mở nhiều ứng dụng và lưu trữ tài liệu. Kiểm tra máy có RAM hàn hay khe nâng cấp, số khe SSD và điều kiện bảo hành trước khi dự tính nâng cấp.', 'Dung lượng phù hợp tùy vào phần mềm, dữ liệu và cách sao lưu của bạn. Nên chừa không gian trống cho hệ điều hành và các bản cập nhật.'] },
      { heading: '4. Xem kỹ trải nghiệm sử dụng', paragraphs: ['Độ sáng, lớp phủ màn hình, hành trình bàn phím, độ chắc của bản lề, cổng kết nối và khả năng tản nhiệt đều ảnh hưởng đến trải nghiệm mỗi ngày. Nếu có thể, hãy thử gõ và xem màn hình trực tiếp trước khi mua.', 'So sánh chính sách bảo hành, đổi trả và hỗ trợ sau bán giữa các lựa chọn tương đương.'] },
    ],
    conclusion: 'Hãy chọn cấu hình đáp ứng công việc hiện tại, có dư địa hợp lý cho nhu cầu sắp tới và phù hợp ngân sách. Đừng quên kiểm tra đúng mã máy vì một dòng laptop có thể có nhiều cấu hình khác nhau.',
  },
  {
    title: 'Lập cấu hình PC theo nhu cầu và ngân sách',
    slug: 'pntech-mau-lap-cau-hinh-pc-theo-nhu-cau',
    excerpt: 'Bắt đầu từ mục đích sử dụng, phân bổ ngân sách cho linh kiện chính và kiểm tra khả năng tương thích trước khi lắp máy.',
    seoDescription: 'Các bước lập cấu hình PC theo nhu cầu học tập, văn phòng, chơi game hoặc sáng tạo nội dung; kèm checklist tương thích linh kiện.',
    category: 'kien-thuc-pc', tags: ['pc', 'linh-kien', 'huong-dan'], publishedAt: '2026-11-17T09:00:00.000Z',
    introduction: 'Một cấu hình PC cân đối bắt đầu từ công việc cần làm, không phải từ một linh kiện riêng lẻ. Việc xác định trước màn hình, ứng dụng và ngân sách giúp tránh mua linh kiện mạnh nhưng không tận dụng được.',
    sections: [
      { heading: '1. Xác định mục tiêu sử dụng', paragraphs: ['Máy văn phòng, máy chơi game và máy dựng nội dung có điểm ưu tiên khác nhau. Hãy liệt kê ứng dụng, độ phân giải màn hình, mức đồ họa mong muốn và các thiết bị bạn đã có.', 'Nếu dùng phần mềm chuyên nghiệp, hãy tra yêu cầu cấu hình và các linh kiện được nhà phát triển khuyến nghị.'] },
      { heading: '2. Phân bổ ngân sách theo tổng bộ máy', paragraphs: ['Tính cả màn hình, nguồn, vỏ máy, tản nhiệt và thiết bị ngoại vi nếu bạn chưa có sẵn. Nên dành một phần ngân sách cho nguồn chất lượng phù hợp, lưu trữ và khả năng nâng cấp thay vì dồn toàn bộ vào CPU hoặc card đồ họa.', 'So sánh hiệu năng trong đúng ứng dụng của bạn. Thông số cao hơn không phải lúc nào cũng tạo khác biệt tương xứng với chi phí.'] },
      { heading: '3. Kiểm tra tương thích trước khi đặt mua', paragraphs: ['CPU phải tương thích với socket và chipset bo mạch chủ; RAM phải đúng thế hệ và được bo mạch hỗ trợ. Kiểm tra kích thước bo mạch, card đồ họa, tản nhiệt và chiều dài card với vỏ máy.', 'Công suất nguồn cần được tính theo toàn bộ cấu hình và mức tải dự kiến. Đồng thời kiểm tra đầu cấp nguồn, số khe lưu trữ và cổng xuất hình phù hợp với màn hình.'] },
      { heading: '4. Chừa đường nâng cấp', paragraphs: ['Hãy nghĩ đến khả năng bổ sung RAM, SSD hoặc card mở rộng trong tương lai. Bố trí dây gọn, luồng gió hợp lý và một bộ nguồn có khoảng dự phòng phù hợp giúp việc nâng cấp dễ hơn.', 'Sau khi lắp, cập nhật hệ điều hành và driver từ nguồn chính thức; kiểm tra nhiệt độ, bộ nhớ và độ ổn định trước khi dùng cho công việc quan trọng.'] },
    ],
    conclusion: 'Trước khi chốt cấu hình, đối chiếu lại từng linh kiện với tài liệu của nhà sản xuất và xác nhận giá, tồn kho, bảo hành tại thời điểm mua. Công cụ lắp ráp chỉ hỗ trợ kiểm tra; nó không thay thế việc xác nhận tương thích thực tế.',
  },
  {
    title: 'RAM 8GB, 16GB hay 32GB: chọn dung lượng nào?',
    slug: 'pntech-mau-chon-dung-luong-ram',
    excerpt: 'Cách ước lượng RAM theo ứng dụng, thói quen đa nhiệm và khả năng nâng cấp của máy tính.',
    seoDescription: 'So sánh cách chọn dung lượng RAM cho máy tính học tập, văn phòng, chơi game và sáng tạo nội dung dựa trên ứng dụng thực tế.',
    category: 'kien-thuc-pc', tags: ['ram', 'pc', 'chon-mua'], publishedAt: '2026-11-14T09:00:00.000Z',
    introduction: 'Dung lượng RAM cần thiết phụ thuộc vào ứng dụng đang chạy cùng lúc và thiết kế của thiết bị. Một mức phù hợp giúp máy đa nhiệm ổn định mà không phải chi thêm cho phần bộ nhớ chưa dùng đến.',
    sections: [
      { heading: '1. Bắt đầu từ hệ điều hành và ứng dụng', paragraphs: ['Trình duyệt với nhiều tab, phần mềm họp trực tuyến và ứng dụng văn phòng có thể cùng sử dụng bộ nhớ. Các công cụ chỉnh sửa ảnh, dựng video, thiết kế 3D hoặc máy ảo thường cần nhiều RAM hơn.', 'Kiểm tra mức sử dụng bộ nhớ khi làm đúng công việc thường ngày. Nếu máy thường xuyên dùng gần hết RAM và phải chuyển dữ liệu sang ổ lưu trữ, nâng cấp có thể cải thiện khả năng đa nhiệm.'] },
      { heading: '2. Dung lượng phổ biến phù hợp với từng nhóm việc', bullets: ['Nhu cầu cơ bản: duyệt web, học trực tuyến và tài liệu nhẹ; chọn mức đáp ứng yêu cầu hệ điều hành và ứng dụng bạn dùng.', 'Đa nhiệm văn phòng: thường cần nhiều khoảng trống hơn khi mở đồng thời trình duyệt, họp trực tuyến và bộ ứng dụng văn phòng.', 'Game và sáng tạo nội dung: xem khuyến nghị cho từng trò chơi hoặc phần mềm, đồng thời tính đến các ứng dụng chạy nền.'] },
      { heading: '3. Kiểm tra khả năng tương thích', paragraphs: ['Xác định loại RAM, thế hệ, tốc độ hỗ trợ và số khe trống. Laptop có thể dùng RAM hàn hoặc chỉ có một khe nâng cấp; PC cần đối chiếu với bo mạch chủ và bộ xử lý.', 'Hai thanh RAM có thể giúp tận dụng chế độ đa kênh khi nền tảng hỗ trợ. Tuy nhiên, cấu hình cụ thể cần kiểm tra theo tài liệu bo mạch và bộ nhớ của máy.'] },
      { heading: '4. Khi nào nên nâng cấp?', paragraphs: ['Nếu máy chậm khi mở nhiều ứng dụng, thường xuyên đóng tab hoặc phần mềm báo thiếu bộ nhớ, hãy kiểm tra tác vụ nào đang sử dụng RAM trước. Đôi khi dọn ứng dụng khởi động cùng hệ thống hoặc nâng cấp ổ lưu trữ cũng hữu ích.', 'Với thiết bị còn bảo hành, hãy kiểm tra điều kiện mở máy và thay linh kiện trước khi tự nâng cấp.'] },
    ],
    conclusion: 'Không có một dung lượng RAM tối ưu cho mọi người. Hãy dựa vào yêu cầu phần mềm, mức sử dụng thực tế và giới hạn nâng cấp của chính thiết bị.',
  },
  {
    title: 'SSD SATA và SSD NVMe khác nhau thế nào?',
    slug: 'pntech-mau-ssd-sata-va-nvme',
    excerpt: 'Phân biệt chuẩn kết nối, tốc độ và khả năng tương thích để chọn ổ lưu trữ phù hợp cho laptop hoặc PC.',
    seoDescription: 'Tìm hiểu khác biệt giữa SSD SATA và NVMe, cách kiểm tra khe cắm và chọn ổ lưu trữ theo nhu cầu máy tính.',
    category: 'kien-thuc-pc', tags: ['ssd', 'luu-tru', 'huong-dan'], publishedAt: '2026-11-11T09:00:00.000Z',
    introduction: 'SATA và NVMe là hai cách kết nối ổ lưu trữ phổ biến. Trước khi mua, cần phân biệt chuẩn giao tiếp với hình dáng ổ và kiểm tra chính xác máy có khe tương thích hay không.',
    sections: [
      { heading: '1. Khác nhau ở giao tiếp', paragraphs: ['SSD SATA dùng giao tiếp SATA, có thể ở dạng 2,5 inch hoặc M.2 SATA. SSD NVMe thường sử dụng giao tiếp PCI Express qua khe M.2, nhưng không phải mọi khe M.2 đều hỗ trợ NVMe.', 'Tốc độ tối đa còn tùy thế hệ PCIe, bộ điều khiển, loại bộ nhớ và thiết kế của ổ. Hãy xem thông số của sản phẩm thay vì chỉ dựa vào tên chuẩn.'] },
      { heading: '2. Chọn theo tác vụ', paragraphs: ['Cả hai loại đều có thể giúp khởi động hệ điều hành và mở ứng dụng nhanh hơn ổ cứng cơ truyền thống. Với sao chép dữ liệu lớn hoặc quy trình làm việc chuyên biệt, tốc độ tuần tự cao hơn của một số SSD NVMe có thể hữu ích.', 'Đối với công việc phổ thông, dung lượng, độ bền, bảo hành và giá có thể quan trọng hơn việc chọn mẫu có tốc độ cao nhất.'] },
      { heading: '3. Kiểm tra máy trước khi mua', bullets: ['Tra tài liệu của laptop hoặc bo mạch chủ để biết khe hỗ trợ M.2 SATA, NVMe hay cả hai.', 'Kiểm tra kích thước ổ được hỗ trợ, chẳng hạn chiều dài module M.2.', 'Xem số khe còn trống và liệu khe đó có chia sẻ băng thông với cổng hoặc thiết bị khác.', 'Sao lưu dữ liệu và làm theo hướng dẫn lắp đặt, khởi tạo ổ từ nhà sản xuất.'] },
      { heading: '4. Chọn dung lượng và lưu ý sao lưu', paragraphs: ['Ước tính không gian cho hệ điều hành, ứng dụng, trò chơi và dữ liệu phát sinh. Duy trì dung lượng trống hợp lý để cập nhật và quản lý tệp dễ dàng.', 'SSD không thay thế bản sao lưu. Hãy giữ thêm bản sao dữ liệu quan trọng trên thiết bị hoặc dịch vụ khác.'] },
    ],
    conclusion: 'Hãy xác nhận cả chuẩn giao tiếp lẫn kích thước khe cắm. Nếu thông số thiết bị không rõ ràng, kiểm tra tài liệu theo đúng mã máy trước khi đặt mua.',
  },
  {
    title: 'Chọn màn hình theo kích thước, độ phân giải và tần số quét',
    slug: 'pntech-mau-chon-man-hinh-may-tinh',
    excerpt: 'Ba thông số quan trọng cần cân nhắc cùng khoảng cách ngồi, loại công việc và khả năng xuất hình của máy.',
    seoDescription: 'Hướng dẫn chọn màn hình máy tính theo kích thước, độ phân giải, tần số quét, nhu cầu công việc và cổng kết nối.',
    category: 'huong-dan-cong-nghe', tags: ['man-hinh', 'chon-mua', 'huong-dan'], publishedAt: '2026-11-08T09:00:00.000Z',
    introduction: 'Màn hình phù hợp giúp làm việc thoải mái và hiển thị đúng nội dung bạn cần. Kích thước hay tần số quét riêng lẻ không quyết định chất lượng tổng thể; hãy chọn dựa trên không gian và ứng dụng thực tế.',
    sections: [
      { heading: '1. Kích thước và khoảng cách ngồi', paragraphs: ['Màn hình lớn tạo nhiều không gian cho cửa sổ và bảng tính, nhưng cần bàn đủ rộng và khoảng cách ngồi phù hợp. Hãy cân nhắc chiều sâu bàn, vị trí đặt màn hình và việc bạn có dùng nhiều màn hình hay không.', 'Nếu thường đọc văn bản, hãy ưu tiên chân đế chỉnh được độ cao và góc nghiêng để bố trí tư thế thoải mái.'] },
      { heading: '2. Độ phân giải và mật độ điểm ảnh', paragraphs: ['Độ phân giải cao trên cùng kích thước thường cho hình ảnh chi tiết hơn, nhưng cũng cần hệ điều hành và ứng dụng hiển thị rõ ở tỷ lệ phù hợp. Độ phân giải mong muốn nên đi cùng khả năng xuất hình của máy.', 'Với công việc chỉnh sửa hình ảnh hoặc video, cân nhắc thêm độ phủ màu, độ đồng đều và khả năng hiệu chỉnh; các thông số này cần được kiểm tra theo đúng mẫu màn hình.'] },
      { heading: '3. Tần số quét theo nội dung sử dụng', paragraphs: ['Tần số quét cao có thể giúp chuyển động mượt hơn trong trò chơi hoặc giao diện được hỗ trợ. Với công việc văn phòng và nội dung tĩnh, các yếu tố như độ phân giải, độ sáng, chống chói và chân đế có thể quan trọng hơn.', 'Đảm bảo máy tính, cáp và cổng kết nối hỗ trợ độ phân giải cùng tần số quét bạn muốn sử dụng.'] },
      { heading: '4. Kiểm tra kết nối và công thái học', bullets: ['Đối chiếu HDMI, DisplayPort, USB-C và khả năng cấp nguồn theo nhu cầu thiết bị.', 'Kiểm tra chân đế, chuẩn ngàm treo và khả năng điều chỉnh độ cao.', 'Xem chính sách điểm ảnh, bảo hành, đổi trả và các phụ kiện đi kèm.'] },
    ],
    conclusion: 'So sánh màn hình theo tổng thể trải nghiệm và khả năng tương thích. Nếu có thể, hãy xem trực tiếp nội dung hiển thị và kiểm tra cổng kết nối trên máy của bạn.',
  },
  {
    title: '7 thói quen giúp thiết bị công nghệ bền và ổn định hơn',
    slug: 'pntech-mau-bao-quan-thiet-bi-cong-nghe',
    excerpt: 'Từ sao lưu dữ liệu đến vệ sinh và quản lý nhiệt, những việc nhỏ có thể giúp bạn sử dụng thiết bị yên tâm hơn.',
    seoDescription: 'Các thói quen bảo quản laptop, PC và thiết bị công nghệ: cập nhật phần mềm, sao lưu dữ liệu, vệ sinh và quản lý nhiệt.',
    category: 'meo-su-dung-thiet-bi', tags: ['bao-tri', 'laptop', 'pc'], publishedAt: '2026-11-05T09:00:00.000Z',
    introduction: 'Thiết bị hoạt động ổn định hơn khi được sử dụng và bảo quản đúng cách. Các bước dưới đây đơn giản, nhưng cần điều chỉnh theo hướng dẫn riêng của nhà sản xuất và môi trường sử dụng.',
    sections: [
      { heading: '1. Giữ lỗ thông gió thông thoáng', paragraphs: ['Đặt laptop trên bề mặt phẳng, không che khe hút và thoát khí. Với PC, kiểm tra bụi ở lưới lọc và bảo đảm có khoảng trống quanh vỏ máy.', 'Nếu nhiệt độ hoặc tiếng quạt tăng bất thường, sao lưu công việc và kiểm tra nguyên nhân thay vì tiếp tục chạy tải nặng trong thời gian dài.'] },
      { heading: '2. Vệ sinh đúng cách', paragraphs: ['Tắt nguồn và rút thiết bị trước khi vệ sinh. Dùng khăn mềm phù hợp cho màn hình và làm theo hướng dẫn của nhà sản xuất; tránh xịt chất lỏng trực tiếp vào thiết bị.', 'Không tháo linh kiện hoặc dùng khí nén gần linh kiện nhạy cảm nếu bạn chưa quen thao tác. Thiết bị còn bảo hành nên được kiểm tra điều kiện bảo hành trước khi mở máy.'] },
      { heading: '3. Cập nhật và sao lưu', bullets: ['Cài bản cập nhật hệ điều hành và driver từ nguồn chính thức.', 'Sao lưu tài liệu quan trọng định kỳ sang một nơi lưu trữ khác.', 'Dùng mật khẩu mạnh, khóa màn hình và bật xác thực nhiều bước khi dịch vụ hỗ trợ.', 'Gỡ ứng dụng không cần thiết và kiểm tra dung lượng lưu trữ định kỳ.'] },
      { heading: '4. Sử dụng nguồn điện và phụ kiện phù hợp', paragraphs: ['Dùng bộ sạc, cáp và phụ kiện đáp ứng thông số thiết bị. Tránh để dây bị kéo căng, gập mạnh hoặc đặt ở nơi dễ vấp.', 'Khi di chuyển, tắt hoặc đưa máy vào trạng thái phù hợp, bảo vệ màn hình và tránh để vật nặng đè lên thiết bị.'] },
    ],
    conclusion: 'Thói quen bảo quản tốt giúp giảm rủi ro và dễ phát hiện dấu hiệu bất thường sớm. Hãy ưu tiên tài liệu của nhà sản xuất nếu hướng dẫn chung khác với thiết bị bạn đang dùng.',
  },
];

const categories = [
  { slug: 'huong-dan-cong-nghe', name: 'Hướng dẫn công nghệ', sortOrder: 1 },
  { slug: 'kien-thuc-pc', name: 'Kiến thức PC và linh kiện', sortOrder: 2 },
  { slug: 'meo-su-dung-thiet-bi', name: 'Mẹo sử dụng thiết bị', sortOrder: 3 },
] as const;

const tags = [
  ['laptop', 'Laptop'], ['chon-mua', 'Chọn mua'], ['huong-dan', 'Hướng dẫn'],
  ['pc', 'PC'], ['linh-kien', 'Linh kiện'], ['ram', 'RAM'], ['ssd', 'SSD'],
  ['luu-tru', 'Lưu trữ'], ['man-hinh', 'Màn hình'], ['bao-tri', 'Bảo trì'],
] as const;

function textNode(text: string): ContentNode {
  return { type: 'text', text };
}

function paragraph(text: string): ContentNode {
  return { type: 'paragraph', content: [textNode(text)] };
}

function articleContent(article: SampleArticle): Prisma.InputJsonValue {
  const content: ContentNode[] = [paragraph(article.introduction)];
  for (const section of article.sections) {
    content.push({ type: 'heading', attrs: { level: 2 }, content: [textNode(section.heading)] });
    content.push(...(section.paragraphs ?? []).map(paragraph));
    if (section.bullets?.length) {
      content.push({
        type: 'bulletList',
        content: section.bullets.map((item) => ({ type: 'listItem', content: [paragraph(item)] })),
      });
    }
  }
  content.push({ type: 'heading', attrs: { level: 2 }, content: [textNode('Tóm lại')] });
  content.push(paragraph(article.conclusion));
  content.push(paragraph(articleNote));
  return { type: 'doc', content } as unknown as Prisma.InputJsonValue;
}

async function main() {
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });
  try {
    const actualDb = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (actualDb[0]?.name !== 'pntech') throw new Error('Refusing to write: connected database is not pntech.');

    const categoryIds = new Map<string, string>();
    for (const category of categories) {
      const existing = await prisma.postCategory.findUnique({ where: { slug: category.slug } });
      if (existing && (existing.status !== 'ACTIVE' || existing.deletedAt)) {
        throw new Error(`Category ${category.slug} exists but is not active; refusing to change it.`);
      }
      const row = existing ?? await prisma.postCategory.create({ data: { ...category, status: 'ACTIVE' } });
      categoryIds.set(category.slug, row.id);
    }

    const tagIds = new Map<string, string>();
    for (const [slug, name] of tags) {
      const existing = await prisma.postTag.findUnique({ where: { slug } });
      if (existing && (existing.status !== 'ACTIVE' || existing.deletedAt)) {
        throw new Error(`Tag ${slug} exists but is not active; refusing to change it.`);
      }
      const row = existing ?? await prisma.postTag.create({ data: { slug, name, status: 'ACTIVE' } });
      tagIds.set(slug, row.id);
    }

    let createdCount = 0;
    let skippedCount = 0;
    for (const article of articles) {
      const existing = await prisma.post.findUnique({ where: { slug: article.slug } });
      if (existing) {
        skippedCount++;
        continue;
      }

      const categoryId = categoryIds.get(article.category);
      const relatedTagIds = article.tags.map((slug) => tagIds.get(slug)).filter((id): id is string => Boolean(id));
      if (!categoryId || relatedTagIds.length !== article.tags.length) {
        throw new Error(`Missing blog taxonomy for ${article.slug}.`);
      }

      await prisma.$transaction(async (tx) => {
        const post = await tx.post.create({
          data: {
            title: article.title,
            slug: article.slug,
            kind: 'ARTICLE',
            excerpt: article.excerpt,
            content: articleContent(article),
            seoTitle: article.title,
            seoDescription: article.seoDescription,
            status: 'PUBLISHED',
            publishedAt: new Date(article.publishedAt),
          },
        });
        await tx.postCategoryLink.create({ data: { postId: post.id, categoryId } });
        await tx.postTagLink.createMany({ data: relatedTagIds.map((tagId) => ({ postId: post.id, tagId })) });
      });
      createdCount++;
    }

    console.log(`PNTECH local blog sample applied to database pntech: ${createdCount} articles created, ${skippedCount} existing articles skipped, ${categories.length} categories and ${tags.length} tags available.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error) => {
  console.error('PNTECH local blog seed failed:', error);
  process.exitCode = 1;
});
