import type { GuideArticle } from '../../types';

/** `/guide/book-scan-mobile-guide/` — Cách quét sách, tài liệu gọn gàng bằng điện thoại (vi) */
export const bookScanArticle: GuideArticle = {
  id: 'bookScan',
  quickSummary: [
    'Khi quét sách, kẻ thù lớn nhất là trang bị cong, bóng đổ ở gáy sách và ngón tay.',
    'Quét bằng camera tự tìm bốn góc tài liệu và tự chụp khi tài liệu ổn định.',
    'Dùng các tùy chọn chỉnh sửa (Chỉnh nghiêng · Làm phẳng mặt cong · Xóa ngón tay · Xóa bóng đổ) và bộ lọc để làm thẳng thắn mọi thứ.',
    'Chụp nhiều trang, gộp theo thứ tự, và nếu cần thì xử lý luôn nhận dạng văn bản một lần.',
  ],
  sections: [
    {
      id: 'why-hard',
      title: 'Vì sao quét sách khó',
      blocks: [
        {
          type: 'paragraph',
          text: 'Sách không giống tờ giấy phẳng. Trang bị cong ở phía gáy, sách càng dày độ cong càng lớn. Muốn lật trang phải dùng tay, bóng ở gáy sách làm tối một bên ảnh. Thêm độ nghiêng do góc đặt tay nữa thì các dòng chữ trông bị cong.',
        },
        {
          type: 'paragraph',
          text: 'Oxstone PDF OCR chia vấn đề này thành các bước chỉnh sửa. Camera tự tìm bốn góc tài liệu, chỉ cần bật những chỉnh sửa cần thiết là có thể làm gọn nhiều trang cùng lúc với cùng một cài đặt.',
        },
        {
          type: 'list',
          items: [
            'Trang bị cong → Làm phẳng mặt cong · Chỉnh nghiêng',
            'Bóng đổ ở gáy sách → Xóa bóng đổ',
            'Ngón tay ở mép → Tự động xóa ngón tay',
            'Ánh sáng tối → Bộ lọc Màu · Xám',
          ],
        },
      ],
    },
    {
      id: 'start-camera',
      title: 'Bắt đầu quét bằng camera',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Chọn công việc',
              text: 'Ở màn hình đầu, chọn **Ảnh → PDF**. Đây là công việc gộp nhiều trang sách thành một PDF.',
            },
            {
              title: 'Mở quét bằng camera',
              text: 'Ở màn hình Thêm tệp, nhấn **Quét bằng camera** thì trên màn hình sẽ hiện khung hướng dẫn bốn góc tài liệu. Hãy cho phép quyền camera.',
            },
            {
              title: 'Chụp trang',
              text: 'Khi tài liệu nằm trong khung hướng dẫn sẽ tự động chụp, hướng sang trang tiếp theo sẽ tiếp tục chụp. Cũng có thể tự chụp bằng nút chụp trên màn hình.',
            },
            {
              title: 'Kiểm tra chỉnh sửa',
              text: 'Khi chụp xong, các chỉnh sửa đã bật trong **⚙ Cài đặt quét** sẽ được áp dụng cùng một lúc. Xem kết quả và nếu cần thì đổi tùy chọn trong **Chỉnh sửa ảnh quét**.',
            },
            {
              title: 'Gộp thành PDF',
              text: 'Kiểm tra thứ tự trang, chọn khổ giấy (A4 · Letter · Tỷ lệ gốc) và lề rồi gộp thành PDF.',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Khác nhau giữa chụp camera và thêm tệp',
          text: 'Ảnh chụp bằng camera mặc định bật chỉnh sửa tự động, còn ảnh thêm từ tệp được giữ nguyên bản gốc. Sau khi thêm tệp vẫn có thể mở Chỉnh sửa ảnh quét và áp dụng bất cứ lúc nào.',
        },
      ],
    },
    {
      id: 'book-tips',
      title: 'Mẹo mở sách và chụp',
      blocks: [
        {
          type: 'list',
          items: [
            '**Từng trang một, cho phẳng**: mở sách rồi một tay nhẹ nhàng ấn trang cần chụp cho phẳng. Chỉ đặt ngón tay ở mép không có chữ.',
            '**Từ trên xuống thẳng đứng**: giữ điện thoại song song phía trên trang và nhìn thẳng xuống. Nghiêng sẽ làm dòng chữ cong và phía xa nhỏ đi.',
            '**Ánh sáng chiếu vào gáy sách**: ngồi quay lưng về phía cửa sổ hoặc đèn trần để bóng gáy sách không đổ lên trang.',
            '**Trang lấp đầy khung**: lấy cả lề và chụp gần để chữ không bị nhỏ.',
            '**Từng trang một theo thứ tự**: đưa cả hai mặt vào một khung có thể khiến nhận dạng viền chỉ bắt một bên hoặc làm biến dạng giữa hai trang.',
            '**Tận dụng chụp liên tiếp**: mỗi lần lật trang sẽ chụp một ảnh, số ảnh đã chụp hiển thị trên màn hình.',
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Làm phẳng mặt cong chỉ khi cần',
          text: 'Làm phẳng mặt cong làm thẳng trang sách bị cong và độ nghiêng. Tuy nhiên với tài liệu in phẳng thì không cần và mất thêm thời gian xử lý, nên chỉ bật cho trang cong như sách. Chuẩn bị một lần đầu rồi từ sau áp dụng ngay.',
        },
      ],
    },
    {
      id: 'enhance-options',
      title: 'Các tùy chọn chỉnh sửa trong nháy mắt',
      blocks: [
        {
          type: 'paragraph',
          text: 'Trên màn hình Chỉnh sửa ảnh quét, các chỉnh sửa được áp dụng lần lượt từ trên xuống. Biết mỗi tùy chọn làm gì rồi bật thì kết quả sẽ dễ đoán.',
        },
        {
          type: 'table',
          headers: ['Tùy chọn', 'Tác dụng', 'Khi nào nên bật'],
          rows: [
            ['Chỉnh nghiêng', 'Tìm các góc tài liệu và cắt bỏ nền.', 'Khi sách bị chụp nghiêng'],
            ['Làm phẳng mặt cong', 'Làm thẳng trang sách bị cong và độ nghiêng.', 'Khi phía gáy sách cong rõ rệt'],
            ['Tự động xóa ngón tay', 'Tự động xóa ngón tay xuất hiện ở mép ảnh.', 'Khi dùng tay ấn mép trang để chụp (bật mặc định)'],
            ['Xóa bóng đổ', 'Làm sáng vùng tối và ánh sáng không đều cho đồng nhất.', 'Khi có bóng đổ ở gáy sách'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Bộ lọc bên dưới có bốn loại: **Bản gốc · Màu (đề xuất) · Xám · Đen trắng**. Muốn giữ dấu màu hay gạch chân đỏ thì chọn Màu, muốn xem chữ gọn sạch thì chọn Xám. Đen trắng có tương phản mạnh, hợp với tài liệu in sạch, nhưng chữ nhạt có thể mất đi.',
        },
        {
          type: 'list',
          items: [
            'Xem trước thấy ưng ý thì nhấn **Lưu kết quả chỉnh sửa**.',
            'Nếu các góc bị bắt sai, ở **Chỉnh lại các góc** có thể tự di chuyển các điểm.',
            'Lúc nào cũng có thể quay về **Bản gốc** để chỉnh lại từ đầu.',
          ],
        },
      ],
    },
    {
      id: 'multi-page',
      title: 'Làm gọn nhiều trang cùng lúc',
      blocks: [
        {
          type: 'paragraph',
          text: 'Quét một cuốn sách từng trang sẽ tích lũy cả chục ảnh. Oxstone PDF OCR sắp xếp các ảnh này theo thứ tự trên một màn hình. Kéo thả ảnh thu nhỏ để đổi thứ tự; trên điện thoại, giữ để chọn rồi di chuyển nhiều ảnh cùng lúc.',
        },
        {
          type: 'list',
          items: [
            '**Áp dụng Chỉnh sửa ảnh quét hàng loạt**: chỉnh nhiều trang cùng lúc và xem tiến độ. Di chuyển sang trang khác công việc vẫn tiếp tục.',
            '**Giấy và lề**: chọn A4 · Letter · Tỷ lệ gốc, lề chọn Không · Hẹp · Vừa.',
            '**Hướng**: chọn Dọc · Ngang · Tự động. Chọn Tỷ lệ gốc thì theo đúng hướng của ảnh.',
            '**Nhận dạng văn bản (tùy chọn)**: nếu là sách in thì có thể tạo PDF có thể tìm kiếm. Miễn phí nhận dạng lần lượt từng trang.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Hãy kiểm tra bản quyền',
          text: 'Chỉ dùng với tài liệu bạn có quyền sử dụng. Việc sao chép, phân phối hàng loạt sách thư viện hoặc tác phẩm của người khác là không được phép.',
        },
        {
          type: 'paragraph',
          text: 'Ảnh đã chụp có thể đổi thứ tự thoải mái trong danh sách, nên không chụp theo thứ tự số trang cũng không sao. Bỏ trang chụp lỗi rồi chụp lại và thêm riêng trang đó là được.',
        },
      ],
    },
    {
      id: 'ocr-export',
      title: 'Tìm kiếm và lưu giữ',
      blocks: [
        {
          type: 'paragraph',
          text: 'Nếu cả cuốn sách là ghi chép tay thì chọn nhận dạng chữ viết tay (Google API); nếu là sách in thì chọn nhận dạng Miễn phí (Chất lượng cơ bản) hoặc Google API. Miễn phí dùng một ngôn ngữ chọn trong hộp kết hợp có tìm kiếm (tiếng Anh cũng được nhận dạng mặc định) và hợp với tài liệu ít trang chữ in rõ nét, nhưng với sách nhiều trang thì Google API nhanh hơn nhiều sẽ tiện hơn. Khi nhận dạng xong, lưu kết quả thành PDF có thể tìm kiếm để có tài liệu số tìm được từ và sao chép được.',
        },
        {
          type: 'paragraph',
          text: 'Ở màn hình Xong, ngoài việc tải PDF bạn còn có thể nhận toàn bộ văn bản bằng **Lưu TXT**, và nếu muốn thì **Lưu vào Drive** sẽ tải lên thư mục Oxstone PDF OCR trong Drive của bạn. Tệp được xử lý trong trình duyệt và không tải lên máy chủ.',
        },
        {
          type: 'paragraph',
          text: 'Với sách có nhiều chữ viết tay, sau khi nhận dạng có thể có dòng sai. Thẻ Sửa trên ảnh trong phần xem văn bản mở toàn màn hình với **độ phóng 4× (400%) mặc định**; giữ Xem bản gốc để đối chiếu chữ gốc và sửa theo từng dòng. Để lại chỉ những phần cần thiết dưới dạng văn bản tìm kiếm được là thực tế hơn. Trong lúc nhận dạng Miễn phí, rời màn hình hoặc đóng thẻ có thể làm tác vụ dừng, nên hãy giữ màn hình sáng.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Có thể chụp cả hai mặt một lúc không?',
      answer:
        'Nếu hai trang nằm trong một khung, nhận dạng viền có thể chỉ bắt một bên hoặc làm biến dạng giữa, nên chụp từng trang một sẽ ổn định hơn.',
    },
    {
      question: 'Vì sao Làm phẳng mặt cong mặc định tắt?',
      answer: 'Vì tài liệu phẳng không cần và mất thêm thời gian xử lý. Chỉ bật với trang cong như sách.',
    },
    {
      question: 'Lỡ có ngón tay trong ảnh thì xóa được không?',
      answer: 'Ngón tay ở mép sẽ được tự động tìm và xóa. Nếu không tìm thấy, có thể tô trực tiếp bằng cọ để xóa.',
    },
    {
      question: 'Sách bị chụp nghiêng.',
      answer:
        'Bật Chỉnh nghiêng thì hệ thống tìm các góc tài liệu và cắt bỏ nền. Nếu không tự tìm được, hãy tự di chuyển các điểm góc trên màn hình chỉnh sửa.',
    },
    {
      question: 'Nhiều ảnh nên xử lý mất nhiều thời gian.',
      answer:
        'Chỉnh sửa ảnh quét và gộp PDF có thể mất thời gian tùy hiệu năng thiết bị. Có thanh tiến độ hiển thị, và di chuyển sang trang khác công việc vẫn tiếp tục.',
    },
  ],
};

export default bookScanArticle;
