import type { LandingContent } from '../../types';

/** `/vi/pdf-ocr/` — trang đích PDF OCR miễn phí (tiếng Việt) */
export const pdfOcrLanding: LandingContent = {
  id: 'pdfOcr',
  metaTitle: 'PDF OCR miễn phí – OCR PDF tiếng Hàn, lưu PDF có thể tìm kiếm | Oxstone PDF OCR',
  metaDescription:
    'PDF OCR miễn phí nhận dạng chữ trong PDF quét và ảnh, lưu thành PDF có thể tìm kiếm và TXT. OCR PDF tiếng Hàn chạy ngay trong trình duyệt, không tải tệp lên máy chủ, và chữ nhận dạng sai có thể sửa trực tiếp trên ảnh.',
  badge: 'PDF OCR miễn phí · Không cần đăng nhập',
  h1: '**PDF OCR** miễn phí, không gửi lên máy chủ, ngay trên trình duyệt',
  intro:
    'Công cụ PDF OCR miễn phí nhận dạng chữ trong PDF quét và ảnh, lưu thành PDF có thể tìm kiếm và TXT. Từ OCR PDF tiếng Hàn đến chuyển ảnh → PDF, mọi thứ xử lý ngay trong trình duyệt, không gửi tệp lên máy chủ, và chữ nhận dạng sai có thể sửa trực tiếp trên ảnh.',
  chips: ['Không gửi lên máy chủ', 'Sửa trực tiếp trên ảnh', 'Tự động chỉnh ảnh chụp'],
  ctaPrimary: 'Bắt đầu PDF OCR miễn phí',
  ctaNote: 'Không cần đăng nhập hay cài đặt · Tệp không rời khỏi thiết bị',
  howToHeading: 'PDF OCR miễn phí trong 3 bước',
  howToIntro:
    'Chọn PDF quét hoặc ảnh, chọn cách nhận dạng rồi lưu thành PDF có thể tìm kiếm và TXT. Nhận dạng chữ là tùy chọn nên bạn cũng có thể chỉ gộp PDF.',
  steps: [
    {
      title: 'Thêm PDF hoặc ảnh',
      text: 'Chọn PDF quét hoặc ảnh PNG, JPG, WEBP, hoặc dùng camera chụp tài liệu và thêm ngay.',
    },
    {
      title: 'Nhận dạng chữ',
      text: 'PDF OCR miễn phí chạy ngay trong trình duyệt không cần khóa API; với chữ viết tay hoặc biểu mẫu phức tạp, dùng khóa Google API của bạn.',
    },
    {
      title: 'Lưu PDF có thể tìm kiếm và TXT',
      text: 'Sửa những dòng nhận dạng sai ngay trên ảnh rồi tải PDF có thể tìm kiếm, sao chép và tệp .txt.',
    },
  ],
  screenshotsHeading: 'Sửa kết quả ngay trên ảnh',
  screenshots: [
    {
      src: '/guide/overlay/01-overlay-editor.webp',
      alt: 'Trình chỉnh sửa phủ trên ảnh — các khung chữ trắng nằm trên từng dòng của ảnh gốc',
      caption: 'Mở ở mức 400% — chạm vào khung của dòng để sửa ngay tại chỗ.',
    },
    {
      src: '/guide/overlay/02-select-controls.webp',
      alt: 'Màn hình chỉnh sửa có thanh chữ, chiều cao và xóa cho khung đang chọn',
      caption: 'Di chuyển khung và chỉnh kích thước, cỡ chữ (50–300%).',
    },
  ],
  factsHeading: 'PDF OCR miễn phí qua số liệu đo thực tế',
  facts: [
    { label: 'Tài liệu trộn Hàn/Anh 5 dòng', value: 'Khớp 5/5 dòng · 918ms' },
    { label: 'Tải mô hình lần đầu (phát hiện 4.8MB + nhận dạng tiếng Hàn)', value: 'khoảng 17.4MB · 2,398ms' },
    { label: 'Tự động tách văn bản hai cột', value: '66 dòng · 66 khung' },
    { label: 'Ngôn ngữ nhận dạng miễn phí', value: '40 ngôn ngữ (có tiếng Hàn)' },
  ],
  factsNote: 'Số đo nội bộ ngày 2027-01-02; có thể khác nhau tùy thiết bị và mạng.',
  faqHeading: 'Câu hỏi thường gặp về PDF OCR',
  faq: [
    {
      question: 'PDF OCR có thật sự miễn phí không?',
      answer:
        'Có. PDF OCR miễn phí không cần khóa API, đăng nhập hay hình chìm (watermark), không giới hạn số lượng hay dung lượng tệp. Việc chuyển đổi và nhận dạng miễn phí xử lý hoàn toàn trong trình duyệt nên tệp không được gửi lên máy chủ. Chỉ tùy chọn Google API cho chữ viết tay hoặc tài liệu nhiều trang mới dùng tài khoản Google Cloud của bạn: miễn phí đến 1.000 trang mỗi tháng, sau đó $1.50 cho mỗi 1.000 trang.',
    },
    {
      question: 'Có hỗ trợ OCR PDF tiếng Hàn không?',
      answer:
        'Có. Chọn tiếng Hàn trong nhận dạng miễn phí, công cụ sẽ đọc chữ in Hàn Quốc cùng với chữ cái tiếng Anh. Ngôn ngữ nhận dạng được chọn một ngôn ngữ trong hộp tìm kiếm; nếu tài liệu trộn nhiều ngôn ngữ như tiếng Hàn và tiếng Nhật, chúng tôi khuyên dùng tùy chọn Google API.',
    },
    {
      question: 'Có thể thêm những tệp nào?',
      answer:
        'Hỗ trợ PDF quét và ảnh PNG, JPG, WEBP; ảnh chụp bằng camera được tự động chỉnh độ nghiêng, độ cong, ngón tay và bóng đổ trước khi nhận dạng. Không giới hạn số lượng hay dung lượng tệp.',
    },
    {
      question: 'PDF OCR miễn phí mất bao lâu?',
      answer:
        'Tài liệu trộn Hàn/Anh 5 dòng được nhận dạng trong 918ms. Lần đầu, việc tải khoảng 17.4MB (mô hình phát hiện 4.8MB và mô hình nhận dạng tiếng Hàn) mất tổng cộng 2,398ms. Nhận dạng miễn phí xử lý từng trang một, nên tài liệu nhiều trang có thể mất vài giây hoặc hơn cho mỗi trang.',
    },
    {
      question: 'Làm sao sửa một dòng nhận dạng sai?',
      answer:
        'Sau khi nhận dạng, mở trình chỉnh sửa phủ trên ảnh, chạm vào khung của dòng sai để sửa chữ, nhấn giữ khung 0.8 giây để di chuyển và chỉnh kích thước, cỡ chữ (50–300%). Giữ nút “Xem bản gốc” để đối chiếu với chữ gốc; phần sửa được đưa nguyên vẹn vào PDF có thể tìm kiếm và .txt.',
    },
    {
      question: 'Có nhận dạng chữ viết tay hay bảng phức tạp không?',
      answer:
        'Nhận dạng miễn phí tập trung vào chữ in nên chữ viết tay và biểu mẫu phức tạp có bảng, con dấu sẽ kém chính xác hơn. Với tài liệu đó, tùy chọn Google API nhận dạng cả chữ in lẫn chữ viết tay và tự động phát hiện ngôn ngữ.',
    },
    {
      question: 'Trang hai cột có được đọc đúng thứ tự không?',
      answer:
        'Có. Trang hai cột được tự động tách theo khoảng trống dọc, đọc cột trái từ trên xuống rồi đến cột phải. Trong phép đo nội bộ, một thông báo hai cột 66 dòng được tách thành 66 khung.',
    },
  ],
  relatedHeading: 'Hướng dẫn liên quan',
  finalCtaHeading: 'Dùng thử PDF OCR miễn phí ngay',
  finalCtaText:
    'Tệp chỉ được xử lý trong trình duyệt và không gửi lên máy chủ. Bắt đầu ngay không cần đăng nhập hay cài đặt.',
  finalCtaButton: 'Bắt đầu PDF OCR miễn phí',
};

export default pdfOcrLanding;
