import type { GuideArticle } from '../../types';

/** `/guide/scanned-pdf-to-searchable-pdf/` — Cách biến PDF quét thành PDF có thể tìm kiếm và sao chép (vi) */
export const scannedPdfArticle: GuideArticle = {
  id: 'scannedPdf',
  quickSummary: [
    'PDF quét là các trang hình ảnh nên bạn không thể chọn, tìm kiếm hay sao chép chữ.',
    'Thêm PDF quét vào Oxstone PDF OCR, các trang sẽ tự động được tách, chạy nhận dạng văn bản và lưu thành PDF có thể tìm kiếm.',
    'Chọn cách nhận dạng Miễn phí (Chất lượng cơ bản, xử lý trong trình duyệt) hoặc Google API (Chất lượng cao), hay tiếp tục mà không nhận dạng văn bản.',
    'Sửa dòng sai ngay trên trình chỉnh sửa trên ảnh (4× mặc định · chụm hai ngón để phóng to · Xem bản gốc · + Khung), rồi tải kết quả dưới dạng PDF và .txt.',
  ],
  sections: [
    {
      id: 'scanned-vs-text',
      title: 'PDF quét khác PDF thường ở điểm nào',
      blocks: [
        {
          type: 'paragraph',
          text: 'Dù cùng đuôi .pdf nhưng bên trong có thể rất khác nhau. **PDF thường (PDF văn bản)** lưu từng ký tự dưới dạng dữ liệu văn bản nên có thể kéo chọn và tìm kiếm. Ngược lại, **PDF quét** chỉ chứa hình ảnh các trang từ kết quả quét giấy hoặc chụp ảnh: trên màn hình bạn vẫn thấy chữ, nhưng với máy tính đó chỉ là một bức ảnh.',
        },
        {
          type: 'paragraph',
          text: 'Vì vậy khi tìm từ trong PDF quét sẽ không ra gì, và khi sao chép một câu rồi dán sẽ dán ra ảnh chứ không phải chữ. Tài liệu quét nhận từ cơ quan nhà nước, trường học, công ty là ví dụ điển hình. Nếu tệp lớn mà chữ không chọn được thì rất có thể đó là PDF quét.',
        },
        {
          type: 'list',
          items: [
            'Nếu kéo qua chữ mà chữ được bôi xanh thì đó là PDF văn bản.',
            'Nếu thấy chữ nhưng không chọn được thì đó là PDF quét.',
            'PDF quét cần qua nhận dạng văn bản (OCR) mới thành PDF có thể tìm kiếm và sao chép.',
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Bài này nói về gì',
          text: 'Trình bày lần lượt toàn bộ các bước biến một PDF quét thành PDF có thể tìm kiếm bằng Oxstone PDF OCR, và cách kiểm tra, sửa kết quả.',
        },
      ],
    },
    {
      id: 'prepare',
      title: 'Cần chuẩn bị gì và chọn cách nhận dạng nào',
      blocks: [
        {
          type: 'paragraph',
          text: 'Chỉ cần một tệp PDF quét. Mở Oxstone PDF OCR trên trình duyệt máy tính hoặc điện thoại là bắt đầu ngay, không cần cài thêm phần mềm nào. Nếu đã có sẵn ảnh chụp riêng (PNG · JPG · WEBP) thì cũng dùng được nguyên như vậy.',
        },
        {
          type: 'paragraph',
          text: 'Ở bước nhận dạng văn bản, bạn chọn cách nhận dạng. Cả hai đều lưu kết quả thành **PDF có thể tìm kiếm**, nhưng khác nhau về độ chính xác và điều kiện.',
        },
        {
          type: 'list',
          items: [
            '**Miễn phí (Chất lượng cơ bản · xử lý trong trình duyệt)**: không cần khóa API; AI đọc chữ in ngay trong trình duyệt theo một ngôn ngữ bạn chọn trong hộp kết hợp có tìm kiếm. Tiếng Anh cũng được nhận dạng mặc định. Phù hợp với chữ in rõ nét, tài liệu một ngôn ngữ và ít trang. Đổi lại chậm hơn Google API, có thể mất vài giây trở lên mỗi trang.',
            '**Google API (Chất lượng cao)**: dùng khóa Google Cloud Vision API của riêng bạn, nhận dạng chữ in và chữ viết tay, đồng thời tự động phát hiện ngôn ngữ. Xử lý nhiều trang chia nhau cùng lúc nên nhanh hơn nhiều. Miễn phí đến 1.000 trang mỗi tháng; muốn dùng cần liên kết tài khoản thanh toán (thẻ).',
            '**Bỏ qua**: cũng có thể gộp thành PDF chỉ có hình ảnh, không nhận dạng văn bản.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Lần đầu thì bắt đầu bằng Miễn phí',
          text: 'Tài liệu chủ yếu là chữ in thì cứ thử nhận dạng Miễn phí trước; nếu sai nhiều hoặc là chữ viết tay thì chạy lại bằng Google API. Đó là cách nhanh nhất.',
        },
      ],
    },
    {
      id: 'steps',
      title: 'Tạo PDF có thể tìm kiếm trong 5 bước',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Chọn công việc',
              text: 'Ở màn hình đầu, chọn thẻ **Ảnh → PDF**. Đây là công việc gộp PDF quét với ảnh hoặc giữ nguyên chúng để tạo lại PDF.',
            },
            {
              title: 'Thêm tệp',
              text: 'Kéo thả PDF quét hoặc thêm bằng cách chọn tệp. PDF tự động được tách thành số mục bằng số trang trong danh sách, và có thể đổi thứ tự nếu cần.',
            },
            {
              title: 'Nhận dạng văn bản',
              text: 'Chọn cách nhận dạng rồi chạy. Nếu có nhiều trang, chúng được nhận dạng liên tiếp (Miễn phí lần lượt từng trang; Google API tối đa 5 trang cùng lúc), và có thể chỉ chọn những mục lỗi để chạy lại. Lần đầu dùng Miễn phí, tiến độ chuẩn bị công cụ nhận dạng hiện ở biểu ngữ trên đầu màn hình; trong lúc nhận dạng, chuyển sang ứng dụng khác hoặc đóng thẻ có thể khiến tác vụ dừng, nên sẽ có biểu ngữ nhắc không rời màn hình.',
            },
            {
              title: 'Gộp · xuất',
              text: 'Kiểm tra khổ giấy (A4 · Letter · Tỷ lệ gốc), hướng và lề, đặt tên tệp rồi gộp thành PDF.',
            },
            {
              title: 'Xong',
              text: 'Tải PDF có thể tìm kiếm đã hoàn thành. Cũng có thể lưu cùng nội dung thành tệp .txt, hoặc nếu muốn thì lưu thẳng vào Google Drive của bạn.',
            },
          ],
        },
        {
          type: 'paragraph',
          text: 'Trong suốt quá trình, tệp không bao giờ được tải lên máy chủ. Việc tách PDF thành ảnh từng trang, gộp và xem trước đều diễn ra trong trình duyệt; chỉ khi chọn Google API thì ảnh của các trang đó mới được gửi trực tiếp đến Google Cloud Vision bằng khóa API của bạn.',
        },
        {
          type: 'paragraph',
          text: 'PDF quét nhiều trang cũng có thể thêm một lần. Tuy nhiên tùy hiệu năng thiết bị, việc tách PDF có thể mất thời gian, nên đừng đóng thẻ cho đến khi thanh tiến độ kết thúc.',
        },
      ],
    },
    {
      id: 'overlay-edit',
      title: 'Sửa chữ đã nhận dạng ngay trên ảnh — cách dùng trình chỉnh sửa phủ lên ảnh',
      blocks: [
        {
          type: 'paragraph',
          text: 'Sau khi nhận dạng, bước quan trọng là xem bằng mắt văn bản của từng trang. Mở **Xem văn bản đã nhận dạng** trên trang để xem nội dung đã nhận dạng; ở thẻ **Sửa trên ảnh**, trình chỉnh sửa toàn màn hình mở với **độ phóng 4× (400%) mặc định**. Trên ảnh gốc, mỗi dòng được nhận dạng có một khung văn bản; chạm vào khung là sửa ngay chữ của dòng đó.',
        },
        {
          type: 'paragraph',
          text: 'Cách này giữ nguyên vị trí từng dòng. Chữ đã sửa vẫn nằm đúng chỗ cũ, nên trong PDF có thể tìm kiếm tạo ra sau này, khi tìm chữ vị trí gốc không bị lệch. Chỉ cần chú ý sửa những chỗ dễ sai như số, ngày tháng, tên riêng.',
        },
        {
          type: 'heading',
          text: 'Cách dùng trình chỉnh sửa — theo từng việc muốn làm',
        },
        {
          type: 'table',
          headers: ['Việc muốn làm', 'Làm như sau'],
          rows: [
            ['Phóng to · thu nhỏ', 'Đổi mức phóng bằng − · 400% · + (100 · 150 · 200 · 300 · 400%), hoặc **chụm/xòe hai ngón tay** trên vùng ảnh để chỉnh liên tục từ 100% đến 400%. Khi đã phóng to, kéo màn hình để di chuyển.'],
            ['Sửa chữ', 'Chạm vào khung văn bản để sửa một dòng ngay tại chỗ. **Không thể nhấn Enter hay xuống dòng** — muốn tách dòng thì dùng thẻ Toàn bộ văn bản.'],
            ['Đối chiếu bản gốc', 'Chỉ **trong lúc giữ nút Xem bản gốc** các khung mới mờ đi để lộ chữ gốc. Thả tay ra là trở lại như cũ, thanh điều khiển và vị trí thao tác giữ nguyên.'],
            ['Bỏ chọn', 'Chạm vào **chỗ trống bên ngoài khung** là bỏ chọn.'],
            ['Thêm · xóa khung', '**+ Khung** thêm khung văn bản mới vào giữa màn hình đang thấy, khung đang chọn thì xóa bằng nút **thùng rác**.'],
            ['Di chuyển vị trí', '**Giữ khung 1 giây rồi kéo** (trên điện thoại · thực tế 0,8 giây), hoặc kéo ngay **tay nắm 6 chấm** bên trái khung đang chọn (máy tính). Khi giữ sẽ không hiện menu nhấn giữ của điện thoại (Chọn tất cả).'],
            ['Đổi kích thước', 'Kéo **góc dưới bên phải** của khung đang chọn để đổi kích thước.'],
            ['Cỡ chữ', 'Chỉnh cỡ chữ theo bước 0,1 bằng **A− · A+**. **Chiều cao khung cũng thay đổi cùng tỷ lệ và tâm dọc giữ nguyên**, nên chữ to lên vẫn không lệch khỏi tâm dòng ban đầu.'],
            ['Xem lại cách dùng', 'Nhấn nút **?** để xem lại cách chạm khung · di chuyển · chỉnh kích thước và cỡ chữ · thêm và xóa khung · so với bản gốc.'],
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Cần xuống dòng thì dùng thẻ Toàn bộ văn bản',
          text: 'Trình chỉnh sửa trên ảnh có một khung cho mỗi dòng nên không thể nhập Enter hay xuống dòng. Nếu cần thay đổi số dòng, hãy sửa ở thẻ **Toàn bộ văn bản**. Khi số dòng thay đổi sẽ có thông báo rằng văn bản phía sau có thể bị đẩy lệch một ô; tài liệu dày đặc thì sửa trên ảnh an toàn hơn.',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Tài liệu quan trọng hãy đối chiếu bản gốc',
          text: 'Nhận dạng văn bản không đảm bảo chính xác 100%. Với hợp đồng, chứng từ, ghi chép công việc cần độ chính xác cao, hãy đối chiếu một lần với bản gốc trước khi lưu.',
        },
      ],
    },
    {
      id: 'check',
      title: 'Kiểm tra PDF đã lưu',
      blocks: [
        {
          type: 'paragraph',
          text: 'Sau khi tải PDF, hãy mở tài liệu trong trình xem và tìm thử một từ. Nếu từ cần tìm được tô sáng, nổi bật thì PDF có thể tìm kiếm đã tạo đúng. Cũng có thể sao chép một câu rồi dán vào ứng dụng ghi chú để xem chữ có hiện ra không.',
        },
        {
          type: 'list',
          items: [
            'Nếu có từ không tìm được, hãy kiểm tra xem có dòng nào bị nhận dạng thiếu rồi sửa lại.',
            'Nếu hướng quét bị xoay, chỉnh hướng ảnh gốc cho thẳng trước khi nhận dạng văn bản sẽ chính xác hơn.',
            'Nếu chỉ cần văn bản, ở màn hình Xong nhấn **Lưu TXT** để nhận toàn bộ tài liệu trong một tệp .txt.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Oxstone PDF OCR hoạt động miễn phí · không có watermark · không cần đăng ký. Kết quả chuyển đổi không bị dán nhãn gì nên bạn có thể lưu giữ hoặc in nguyên như vậy.',
        },
        {
          type: 'paragraph',
          text: 'Nếu nội dung quét có xen hình vẽ hoặc biểu đồ, chỉ chữ được đưa lên thành văn bản còn hình vẽ giữ nguyên như ảnh gốc. Cách này giữ chất lượng ảnh chụp trong khi chỉ có chữ là tìm kiếm được.',
        },
      ],
    },
    {
      id: 'next-step',
      title: 'Nên chọn cách nhận dạng nào',
      blocks: [
        {
          type: 'paragraph',
          text: 'Nếu là bản quét chữ in rõ nét thì chỉ dùng Miễn phí thường đã đủ. Ngược lại, ghi chép tay, biểu mẫu có bảng và dấu, bản quét cũ chất lượng không đều sẽ thấy Google API khác biệt rõ rệt về độ chính xác. Khác biệt về chi phí, điều kiện chuẩn bị và quyền riêng tư của hai cách được tổng hợp trong bảng ở [OCR miễn phí cơ bản so với OCR Google API chất lượng cao](/guide/free-vs-google-ocr/).',
        },
        {
          type: 'paragraph',
          text: 'Muốn thử Google API cần có khóa Cloud Vision API. Làm theo lần lượt [hướng dẫn tạo khóa API](/guide/api-key/) thì khoảng 5–10 phút là xong.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Không dùng PDF quét mà dùng tệp ảnh chụp có được không?',
      answer:
        'Được. Thêm trực tiếp ảnh PNG · JPG · WEBP cũng tạo PDF có thể tìm kiếm theo cùng quy trình. Có thể trộn ảnh chụp và PDF quét trong cùng một công việc.',
    },
    {
      question: 'PDF đã chọn được chữ rồi có cần tải lên không?',
      answer:
        'PDF đã có văn bản thì tự nó đã tìm kiếm và sao chép được. Nếu muốn đổi các trang thành ảnh thì dùng công việc PDF → Ảnh.',
    },
    {
      question: 'Bỏ qua nhận dạng văn bản thì sao?',
      answer: 'PDF sẽ được tạo chỉ bằng ảnh các trang. Có thể xem và in nhưng không tìm kiếm hay sao chép chữ được.',
    },
    {
      question: 'Tệp đã chuyển đổi được lưu ở đâu?',
      answer:
        'Tệp được tạo trong trình duyệt và tải về thiết bị của bạn. Không lưu trên máy chủ; chỉ khi chọn Lưu vào Drive thì mới được tải lên thư mục Oxstone PDF OCR trong Drive của bạn.',
    },
    {
      question: 'Chi phí là bao nhiêu?',
      answer:
        'Chuyển đổi PDF, gộp, chỉnh sửa ảnh quét và nhận dạng Miễn phí đều miễn phí. Nhận dạng Google API miễn phí đến 1.000 trang mỗi tháng, sau đó khoảng $1.50 cho mỗi 1.000 trang được tính vào tài khoản Google Cloud của bạn.',
    },
    {
      question: 'PDF quét nhiều trang có làm một lần được không?',
      answer:
        'Được. Thêm nhiều trang một lần rồi chạy nhận dạng văn bản một lần. Miễn phí xử lý lần lượt từng trang (công cụ nhận dạng chuẩn bị một lần rồi dùng tiếp), Google API xử lý tối đa 5 trang cùng lúc, và có thể chỉ chọn những trang lỗi để chạy lại.',
    },
  ],
};

export default scannedPdfArticle;
