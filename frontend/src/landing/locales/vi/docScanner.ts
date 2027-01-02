import type { LandingContent } from '../../types';

/** `/vi/doc-scanner/` — trang đích chỉnh sửa ảnh quét sách và tài liệu (tiếng Việt) */
export const docScannerLanding: LandingContent = {
  id: 'docScanner',
  metaTitle: 'Chỉnh sửa ảnh quét tài liệu – Làm phẳng sách, xóa ngón tay và bóng đổ, miễn phí | Oxstone PDF OCR',
  metaDescription:
    'Trình quét tài liệu miễn phí làm phẳng trang sách cong, tự động xóa ngón tay ở mép và làm đều bóng đổ. Chụp và chỉnh ngay trong trình duyệt, lưu JPG hoặc PNG rồi tiếp tục sang PDF hoặc nhận dạng chữ.',
  badge: 'Trình quét tài liệu miễn phí · Không cần đăng nhập',
  h1: 'Quét sách và tài liệu, **làm phẳng trang cong và xóa ngón tay** tự động',
  intro:
    'Hướng camera vào tài liệu hoặc cuốn sách, ứng dụng tự nhận bốn góc, làm phẳng trang cong, xóa ngón tay, chỉnh bóng đổ và áp một trong bốn bộ lọc — trình quét tài liệu miễn phí. Lưu trang đã chỉnh thành JPG hoặc PNG, hoặc tiếp tục sang PDF và nhận dạng chữ. Tệp không được gửi lên máy chủ.',
  chips: ['Tự nhận viền tài liệu', 'Làm phẳng mặt cong', 'Tự động xóa ngón tay', 'Xóa bóng đổ'],
  ctaPrimary: 'Bắt đầu quét bằng camera',
  ctaNote: 'Không cần đăng nhập hay cài đặt · Tệp không rời khỏi thiết bị',
  howToHeading: 'Chỉnh sửa ảnh quét sách và tài liệu trong 3 bước',
  howToIntro:
    'Chụp tài liệu hoặc trang sách bằng camera, kiểm tra bốn góc được nhận tự động và các tùy chọn chỉnh sửa, rồi lưu thành ảnh.',
  steps: [
    {
      title: 'Chụp hoặc thêm',
      text: 'Khi mở camera, bốn góc tài liệu được đánh dấu theo thời gian thực. Bật Tự động chụp để chụp khi trang ổn định 2 giây; khi thiếu sáng sẽ có nhắc nhở.',
    },
    {
      title: 'Tự động chỉnh sửa',
      text: 'Áp dụng Chỉnh nghiêng, Làm phẳng mặt cong, Tự động xóa ngón tay, Xóa bóng đổ và một trong bốn bộ lọc. Nếu cần, chỉnh lại góc hoặc tô bằng cọ.',
    },
    {
      title: 'Lưu ảnh hoặc chuyển sang PDF',
      text: 'Lưu trang đã chỉnh thành JPG hoặc PNG, gộp nhiều trang thành PDF rồi tiếp tục nhận dạng chữ để có PDF có thể tìm kiếm và TXT.',
    },
  ],
  screenshotsHeading: '',
  screenshots: [],
  factsHeading: 'Chỉnh sửa ảnh quét qua số liệu đo thực tế',
  facts: [
    { label: 'Mô hình nhận viền tài liệu', value: '4.8MB' },
    { label: 'Mô hình làm phẳng mặt cong (chỉ tải khi bật)', value: '31.7MB' },
    { label: 'Mô hình tự động xóa ngón tay (lần đầu)', value: '36.9MB' },
    { label: 'Thời gian ổn định để tự động chụp', value: '2 giây' },
    { label: 'Cạnh dài ảnh lưu (chuẩn A4)', value: '2400px' },
    { label: 'Tùy chọn chỉnh sửa · bộ lọc', value: '4 tùy chọn · 4 bộ lọc' },
  ],
  factsNote: 'Thời gian xử lý khác nhau tùy thiết bị và bức ảnh.',
  faqHeading: 'Câu hỏi thường gặp về chỉnh sửa ảnh quét',
  faq: [
    {
      question: 'Khi nào nên dùng Làm phẳng mặt cong?',
      answer:
        'Bật khi các dòng chữ trông bị uốn cong, như trên trang sách cong. Với giấy in phẳng, hiệu quả thấp và xử lý lâu hơn nên mặc định tắt; chúng tôi khuyên chỉ bật cho các trang cong như sách.',
    },
    {
      question: 'Có thể xóa ngón tay bị chụp vào ảnh không?',
      answer:
        'Có. Ngón tay ở mép trang được tự động phát hiện và xóa, mặc định bật. Phần không được phát hiện có thể tự tô bằng cọ.',
    },
    {
      question: 'Bóng đổ ở gáy sách cũng được xóa không?',
      answer: 'Có. Khi bật Xóa bóng đổ, vùng tối do gáy sách hoặc ánh sáng được làm đều thành nền sáng.',
    },
    {
      question: 'Mô hình chỉnh sửa có lớn không?',
      answer:
        'Mô hình nhận viền tài liệu 4.8MB, làm phẳng mặt cong 31.7MB, tự động xóa ngón tay 36.9MB chỉ được tải khi dùng và lưu trên thiết bị. Sau lần tải đầu, chúng áp dụng ngay.',
    },
    {
      question: 'Ảnh chụp có bị tải lên máy chủ không?',
      answer:
        'Không. Chụp ảnh, chỉnh sửa và lưu đều xử lý trong trình duyệt nên tệp không được gửi lên máy chủ.',
    },
    {
      question: 'Ảnh đã chỉnh có thể chuyển thành PDF hoặc nhận dạng chữ không?',
      answer:
        'Có. Lưu trang đã chỉnh thành JPG hoặc PNG, hoặc gộp nhiều trang thành PDF, rồi dùng nhận dạng chữ miễn phí để tạo PDF có thể tìm kiếm và TXT.',
    },
    {
      question: 'Làm sao bật Tự động chụp?',
      answer:
        'Bật công tắc Tự động chụp trên màn hình camera, máy sẽ chụp khi bốn góc tài liệu ổn định trong 2 giây. Mặc định tắt và bạn luôn có thể chụp bằng nút màn trập.',
    },
    {
      question: 'Trình quét tài liệu có thật sự miễn phí không?',
      answer:
        'Có. Quét và chỉnh sửa tài liệu miễn phí, không giới hạn số lượng hay dung lượng, không có hình chìm và không cần đăng nhập.',
    },
  ],
  relatedHeading: 'Hướng dẫn liên quan',
  finalCtaHeading: 'Quét tài liệu bằng camera ngay',
  finalCtaText:
    'Tệp chỉ được xử lý trong trình duyệt và không gửi lên máy chủ. Bắt đầu ngay không cần đăng nhập hay cài đặt.',
  finalCtaButton: 'Bắt đầu quét bằng camera',
};

export default docScannerLanding;
