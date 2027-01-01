import type { GuideArticle } from '../../types';

/** `/guide/free-vs-google-ocr/` — OCR cơ bản miễn phí so với OCR Google API chất lượng cao: khi nào dùng cái nào (vi) */
export const freeVsGoogleArticle: GuideArticle = {
  id: 'freeVsGoogle',
  quickSummary: [
    'Miễn phí xử lý trong trình duyệt không cần khóa API; Google API chính xác hơn với chữ in và chữ viết tay nhờ tự động phát hiện ngôn ngữ.',
    'Miễn phí dùng AI trong trình duyệt đọc chữ in và bạn chọn một ngôn ngữ trong hộp kết hợp có tìm kiếm (tiếng Anh cũng được nhận dạng mặc định). Google API miễn phí đến 1.000 trang mỗi tháng (cần liên kết tài khoản thanh toán).',
    'Chữ viết tay hầu như không được nhận dạng ở Miễn phí, còn tốc độ thì Google API nhanh không thể so sánh.',
    'Với Miễn phí tệp không rời khỏi trình duyệt; còn Google API chỉ gửi trực tiếp những trang bạn chạy đến Google Cloud Vision.',
  ],
  sections: [
    {
      id: 'two-engines',
      title: 'Hai cách nhận dạng, tóm tắt một dòng',
      blocks: [
        {
          type: 'paragraph',
          text: 'Màn hình nhận dạng văn bản của Oxstone PDF OCR có hai thẻ, mỗi thẻ có một dòng gợi ý **phù hợp với tình huống nào**. **Miễn phí (Chất lượng cơ bản)** xử lý ngay trong trình duyệt của bạn không cần khóa API, còn **Google API (Chất lượng cao)** nhận dạng chữ in và chữ viết tay bằng khóa Google Cloud Vision API của riêng bạn. Cả hai đều dẫn đến lưu PDF có thể tìm kiếm hoặc tệp .txt.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Chọn trong nháy mắt',
          text: 'Chữ in rõ nét · ít tài liệu · không cần khóa API, dùng ngay → **Miễn phí (Chất lượng cơ bản)** / Chữ viết tay · biểu mẫu có bảng hoặc dấu · số lượng lớn → **Google API (Chất lượng cao)**. Google API cũng xử lý cùng tài liệu đó nhanh hơn nhiều.',
        },
        {
          type: 'paragraph',
          text: 'Không bên nào luôn tốt hơn. Bên có lợi khác nhau tùy hình thức tài liệu và những gì bạn đã chuẩn bị, nên hãy xem bảng so sánh và các tiêu chí theo tình huống bên dưới để chọn.',
        },
      ],
    },
    {
      id: 'comparison',
      title: 'Bảng so sánh: chi phí · chuẩn bị · độ chính xác · tốc độ · quyền riêng tư',
      blocks: [
        {
          type: 'table',
          headers: ['Hạng mục', 'Miễn phí (Chất lượng cơ bản)', 'Google API (Chất lượng cao)'],
          rows: [
            ['Chi phí', 'Hoàn toàn miễn phí', 'Miễn phí đến 1.000 trang mỗi tháng, sau đó khoảng $1.50 mỗi 1.000 trang'],
            ['Chuẩn bị', 'Không có (không cần đăng nhập hay khóa API)', 'Khóa Google Cloud API + liên kết tài khoản thanh toán (thẻ)'],
            ['Nơi xử lý', 'Trong trình duyệt của bạn', 'Gửi trực tiếp từ trình duyệt của bạn đến Google Cloud Vision'],
            [
              'Ngôn ngữ',
              'Chọn một ngôn ngữ trong hộp kết hợp có tìm kiếm (ví dụ tiếng Hàn, tiếng Tây Ban Nha) — tài liệu trộn nhiều ngôn ngữ thì dùng Google API',
              'Tự động phát hiện ngôn ngữ của chữ in và chữ viết tay',
            ],
            ['Tài liệu hợp', 'Chữ in rõ nét · ít tài liệu', 'Chữ viết tay, biểu mẫu có bảng và dấu, tài liệu nhiều ngôn ngữ, số lượng lớn'],
            ['Tốc độ', 'Tải mô hình nhận dạng một lần khi dùng đầu tiên, sau đó xử lý lần lượt từng trang trên thiết bị — có thể mất vài giây trở lên mỗi trang', 'Gửi yêu cầu tối đa 5 trang cùng lúc — nhanh hơn nhiều so với Miễn phí'],
            ['Nơi lưu khóa', 'Không áp dụng', 'Tạm thời (không lưu, bộ nhớ thẻ) hoặc thư mục riêng của ứng dụng trong Google Drive của bạn'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Hạn mức miễn phí và giá của Google API có thể thay đổi theo chính sách của Google Cloud. Trước khi bắt đầu, đặt cảnh báo ngân sách trong bảng điều khiển Google Cloud là cách tốt để tránh bị tính phí bất ngờ.',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Đăng ký thẻ là bắt buộc, nhưng trong hạn mức miễn phí sẽ không bị tính phí',
          text: 'Google Cloud yêu cầu liên kết tài khoản thanh toán ngay cả khi chỉ dùng hạn mức miễn phí. Dù đã đăng ký thẻ, trong 1.000 trang đầu tiên mỗi tháng vẫn không bị tính phí, và còn kèm ưu đãi dùng thử miễn phí $300 trong 90 ngày. Khuyên bạn đặt cảnh báo ngân sách.',
        },
      ],
    },
    {
      id: 'when-free',
      title: 'Khi Miễn phí (Chất lượng cơ bản) tốt hơn',
      blocks: [
        {
          type: 'list',
          items: [
            '**Tài liệu in chữ rõ nét**: hóa đơn in, thông báo, bản quét hợp đồng với nền sạch và phông chữ đều.',
            '**Khi không muốn gửi tệp ra ngoài**: Miễn phí chỉ xử lý ảnh và kết quả trong trình duyệt, không gửi ra ngoài.',
            '**Trước khi có khóa API**: xem kết quả ngay mà không cần tài khoản thanh toán hay tạo khóa.',
            '**Khi số lượng ít**: tài liệu một hai trang thì xử lý trong trình duyệt thường đã đủ.',
            '**Khi mạng không ổn định**: sau khi đã tải mô hình nhận dạng một lần, việc nhận dạng tiếp tục bằng mô hình lưu trên thiết bị.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Khi dùng Miễn phí, bạn phải chọn chính xác ngôn ngữ của chữ in trên tài liệu. Nếu là tài liệu tiếng Hàn mà chọn ngôn ngữ khác thì hầu như không nhận ra chữ. Ngôn ngữ giao diện và ngôn ngữ nhận dạng được chọn riêng, nên hãy chọn theo ngôn ngữ tài liệu. Ngôn ngữ nhận dạng được chọn trong **một hộp kết hợp có tìm kiếm**, lần đầu tự động chọn ngôn ngữ khớp với ngôn ngữ trang web. Mô hình của ngôn ngữ đã chọn cũng mặc định nhận dạng cả chữ tiếng Anh. **Nếu một tài liệu trộn nhiều ngôn ngữ (ví dụ tiếng Hàn + tiếng Nhật), hãy dùng Google API (Chất lượng cao)**.',
        },
        {
          type: 'list',
          items: [
            '**Lần đầu cần thời gian chuẩn bị**: trong lúc tải mô hình nhận dạng của ngôn ngữ đã chọn, dung lượng thực và tiến độ hiện ở biểu ngữ trên đầu màn hình. Từ lần sau sẽ bắt đầu ngay bằng mô hình đã lưu.',
            '**Đừng rời màn hình trong lúc nhận dạng**: chuyển sang ứng dụng khác hoặc đóng thẻ có thể làm nhận dạng dừng, nên trong lúc chạy sẽ luôn hiện biểu ngữ nhắc không rời màn hình.',
            '**Lâu quá thì có thể dừng**: nhấn nút dừng cạnh phần tóm tắt tiến độ trên đầu (trên điện thoại cũng có ở thanh dưới) là dừng ngay. Các trang đã nhận dạng và ảnh đã quét vẫn còn nguyên, các trang còn lại chuyển sang trạng thái chờ và có thể chạy lại bằng cách khác như Google API thông qua Đổi cách nhận dạng.',
            '**Nhiều trang được xử lý theo thứ tự**: Miễn phí nhận dạng lần lượt từng trang, công cụ nhận dạng chỉ chuẩn bị một lần rồi dùng tiếp cho các trang còn lại.',
            '**Chỉ chọn mục lỗi để chạy lại**: nếu có trang nhận dạng lỗi, có thể gom chọn chỉ các mục lỗi rồi chạy lại.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Những thứ Miễn phí làm khó',
          text: 'Chữ viết tay hầu như không được nhận dạng ở Miễn phí. Biểu mẫu phức tạp có bảng, dấu, logo hay bản quét chữ mờ cũng giảm độ chính xác, và nhiều trang thì mất lâu hơn Google API nhiều. Với những tài liệu này hãy chọn Google API.',
        },
      ],
    },
    {
      id: 'when-google',
      title: 'Khi Google API rõ ràng tốt hơn',
      blocks: [
        {
          type: 'list',
          items: [
            '**Ghi chú viết tay · biên bản họp**: chữ viết thảo rất khó, nhưng chữ viết tay ngay ngắn được tính năng nhận dạng chữ viết tay đọc ra.',
            '**Biểu mẫu có bảng, dấu, logo**: giữ vị trí chữ ổn định hơn trong tài liệu trộn ô và chữ.',
            '**Bản quét cũ chất lượng không đều**: đọc tương đối tốt dù vùng mờ và vùng đậm lẫn lộn.',
            '**Tài liệu nhiều ngôn ngữ**: tự phát hiện ngôn ngữ nên tài liệu trộn tiếng Hàn và tiếng Anh không cần thiết lập riêng.',
            '**Số lượng lớn · khi cần xử lý nhanh**: chia nhiều trang gửi cùng lúc, cảm nhận tốc độ khác hẳn so với Miễn phí.',
            '**Công việc cần chính xác**: hợp đồng, báo cáo, chứng từ muốn giảm lỗi chính tả.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Hạn mức miễn phí 1.000 trang mỗi tháng đủ cho hầu hết người dùng cá nhân. Chỉ khi vượt mới bị tính phí, và trước khi vượt có thể nhận cảnh báo ngân sách. Nếu nội dung nhận dạng không ưng ý, đổi cách trên màn hình nhận dạng văn bản rồi chạy lại thì kết quả sẽ được cập nhật.',
        },
      ],
    },
    {
      id: 'edit-result',
      title: 'Sửa kết quả ngay trên ảnh — cách dùng trình chỉnh sửa phủ lên ảnh',
      blocks: [
        {
          type: 'paragraph',
          text: 'Dù dùng cách nào, khi nhận dạng xong bạn có thể sửa kết quả ngay ở thẻ **Xem văn bản đã nhận dạng** → **Sửa trên ảnh** của trang. Trên ảnh gốc mỗi dòng được nhận dạng có một khung văn bản; chạm vào khung là sửa chữ ngay tại chỗ.',
        },
        {
          type: 'list',
          items: [
            '**Toàn màn hình · phóng 4× mặc định**: tài liệu dày đặc cũng mở ở độ phóng đủ lớn để khung dòng hiện đúng chiều cao dòng thật, và − · 400% · + đổi mức phóng (100 · 150 · 200 · 300 · 400%). **Chụm/xòe hai ngón tay** chỉnh liên tục 100%~400%, khi phóng to thì kéo màn hình để di chuyển.',
            '**Sửa chữ**: chạm vào khung văn bản để sửa một dòng ngay tại chỗ. **Không thể nhấn Enter hay xuống dòng** — muốn tách dòng thì dùng thẻ Toàn bộ văn bản.',
            '**Xem bản gốc**: chỉ **trong lúc giữ nút** khung mới mờ đi để lộ chữ gốc để đối chiếu. Thả tay ra là trở lại như cũ, thanh điều khiển và vị trí thao tác giữ nguyên.',
            '**Bỏ chọn**: chạm vào **chỗ trống bên ngoài khung** là bỏ chọn.',
            '**Thêm · xóa khung**: **+ Khung** thêm khung văn bản mới vào giữa màn hình đang thấy, khung đang chọn thì xóa bằng nút **thùng rác**.',
            '**Di chuyển vị trí**: **giữ khung 1 giây rồi kéo** (trên điện thoại · thực tế 0,8 giây), hoặc kéo ngay **tay nắm 6 chấm** bên trái khung đang chọn (máy tính). Khi giữ sẽ không hiện menu nhấn giữ của điện thoại (Chọn tất cả).',
            '**Đổi kích thước**: kéo **góc dưới bên phải** của khung đang chọn để đổi kích thước.',
            '**Cỡ chữ (A− · A+)**: chỉnh cỡ chữ theo bước 0,1 **thì chiều cao khung cũng thay đổi cùng tỷ lệ và tâm dọc giữ nguyên**.',
            '**Xem lại cách dùng**: nhấn nút **?** để xem lại cách chạm khung · di chuyển · chỉnh kích thước và cỡ chữ · thêm và xóa khung · so với bản gốc.',
            '**Thẻ Toàn bộ văn bản**: dùng khi sửa cả tài liệu một lần. Khi số dòng thay đổi, văn bản phía sau có thể bị lệch nên sẽ hiện thông báo; tài liệu dày đặc thì sửa trên ảnh an toàn hơn.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Nội dung đã sửa được lưu nguyên vẹn',
          text: 'Nội dung sửa trên ảnh được phản ánh trực tiếp vào PDF có thể tìm kiếm và khi lưu .txt.',
        },
      ],
    },
    {
      id: 'privacy',
      title: 'Quyền riêng tư, khác nhau ở đâu',
      blocks: [
        {
          type: 'paragraph',
          text: '**Miễn phí (Chất lượng cơ bản)** xử lý ảnh và kết quả hoàn toàn trong trình duyệt của bạn. Không gửi lên máy chủ hay dịch vụ bên ngoài. Đây là lựa chọn an toàn nhất khi xử lý tài liệu nhạy cảm.',
        },
        {
          type: 'paragraph',
          text: '**Google API** chỉ gửi ảnh của những trang bạn chạy trực tiếp đến Google Cloud Vision bằng khóa API của bạn, và chỉ khi bạn chạy nhận dạng văn bản. Máy chủ Oxstone PDF OCR không nhận các yêu cầu và ảnh đó. Việc xử lý ảnh đã gửi tuân theo chính sách quyền riêng tư của Google Cloud.',
        },
        {
          type: 'list',
          items: [
            '**Lưu khóa API**: chọn mặc định Tạm thời (không lưu) thì khóa chỉ nằm trong bộ nhớ thẻ và mất khi đóng thẻ. Chọn Google Drive thì chỉ lưu trong thư mục riêng của ứng dụng trên Drive của bạn và có thể tải về trên thiết bị khác.',
            '**Không lưu trên máy chủ**: khóa, tệp và kết quả nhận dạng đều không lưu trên máy chủ.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Tài liệu nhạy cảm hãy kiểm tra thêm một lần',
          text: 'Với tài liệu khó gửi ra ngoài như bí mật công ty hay thông tin cá nhân, dùng Miễn phí hoặc bỏ qua nhận dạng văn bản sẽ an toàn hơn.',
        },
      ],
    },
    {
      id: 'recommended-flow',
      title: 'Thứ tự đề xuất cho người mới dùng lần đầu',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Nhận dạng Miễn phí trước',
              text: 'Thêm tài liệu, ở nhận dạng văn bản chọn **Miễn phí (Chất lượng cơ bản)** rồi chạy. Trong hộp kết hợp chỉ chỉnh một ngôn ngữ cho khớp tài liệu. Tài liệu nhiều ngôn ngữ thì chọn Google API.',
            },
            {
              title: 'Kiểm tra kết quả',
              text: 'Ở phần xem văn bản của trang, xem có bao nhiêu chữ sai. Nếu chỉ vài chỗ thì sửa bằng Sửa trên ảnh là xong.',
            },
            {
              title: 'Sai nhiều thì Google API',
              text: 'Nếu là chữ viết tay hoặc sai nhiều, ở Đổi cách nhận dạng chọn **Google API (Chất lượng cao)** rồi chạy lại.',
            },
            {
              title: 'Chưa có khóa API',
              text: 'Làm theo [hướng dẫn tạo khóa API](/guide/api-key/) đủ 5 bước là khoảng 5–10 phút có thể tạo được khóa.',
            },
            {
              title: 'Lưu',
              text: 'Sau khi kiểm tra kết quả, tải về dưới dạng PDF có thể tìm kiếm hoặc lưu thành .txt.',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Có thể dùng xen kẽ cả hai cách',
          text: 'Một công việc chỉ chọn một cách, nhưng nếu chia theo từng tài liệu thì tài liệu dễ dùng Miễn phí, tài liệu khó dùng Google API.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Miễn phí (Chất lượng cơ bản) có thực sự miễn phí không?',
      answer:
        'Có. Nhận dạng Miễn phí xử lý trong trình duyệt của bạn nên không mất phí sử dụng. Chỉ cần kết nối internet lần đầu tải mô hình nhận dạng.',
    },
    {
      question: 'Miễn phí có nhận dạng được chữ viết tay không?',
      answer:
        'Miễn phí chủ yếu dành cho chữ in nên hầu như không nhận ra chữ viết tay. Ghi chú viết tay, biên bản họp hãy chọn Google API (Chất lượng cao).',
    },
    {
      question: 'Miễn phí chọn được những ngôn ngữ nào?',
      answer:
        'Miễn phí chọn một ngôn ngữ trong hộp kết hợp có tìm kiếm. Có thể tìm theo tên hoặc mã (ví dụ spa, 日本語, tiếng Pháp), hỗ trợ hơn 40 ngôn ngữ gồm tiếng Hàn, Anh, Tây Ban Nha, Nhật, Trung, Nga, Việt. Nếu một tài liệu trộn nhiều ngôn ngữ hãy dùng Google API.',
    },
    {
      question: 'Vì sao Miễn phí chậm hơn Google API?',
      answer:
        'Vì Miễn phí tính trực tiếp trên thiết bị của bạn, còn Google API chia nhiều trang cho các máy chủ của Google xử lý cùng lúc. Miễn phí có thể mất vài giây trở lên mỗi trang, và trong lúc nhận dạng nếu rời màn hình hoặc đóng thẻ có thể dừng lại.',
    },
    {
      question: 'Google API có thực sự cần đăng ký thẻ không?',
      answer:
        'Google Cloud yêu cầu liên kết tài khoản thanh toán ngay cả khi chỉ dùng hạn mức miễn phí. Dù đã đăng ký thẻ, trong 1.000 trang đầu tiên mỗi tháng không bị tính phí, và nếu đặt cảnh báo ngân sách thì yên tâm sử dụng.',
    },
    {
      question: 'Có thể trộn hai cách không?',
      answer: 'Một công việc chỉ chọn được một cách. Nếu chia theo từng tài liệu thì sẽ có hiệu quả như trộn hai cách.',
    },
    {
      question: 'Không có khóa API thì sao?',
      answer: 'Dùng nhận dạng Miễn phí, hoặc bỏ qua nhận dạng văn bản và chỉ lưu PDF hình ảnh.',
    },
    {
      question: 'Kết quả nhận dạng tệ hơn trước.',
      answer: 'Đổi cách rồi chạy lại thì kết quả sẽ được cập nhật. Hãy chọn cách trên màn hình nhận dạng văn bản và chạy lại.',
    },
  ],
};

export default freeVsGoogleArticle;
