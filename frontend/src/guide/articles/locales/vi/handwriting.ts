import type { GuideArticle } from '../../types';

/** `/guide/handwriting-ocr-tips/` — Mẹo chụp ghi chép tay và tài liệu in để nhận dạng chữ tốt hơn (vi) */
export const handwritingArticle: GuideArticle = {
  id: 'handwriting',
  quickSummary: [
    'Nhận dạng chữ viết tay thay đổi rất nhiều theo ánh sáng, góc chụp và độ tương phản của ảnh.',
    'Nguyên tắc cơ bản: ánh sáng đều không bóng đổ, góc nhìn thẳng từ trên xuống, khung ảnh lấp đầy trang.',
    'Chữ viết tay, chữ bút chì thì nhận dạng bằng Google API có lợi hơn, và dòng sai có thể sửa ngay trên ảnh.',
    'Hãy bật chỉnh sửa ảnh chụp (chỉnh nghiêng · làm phẳng mặt cong · xóa ngón tay) và bộ lọc để làm rõ tương phản chữ rồi mới nhận dạng.',
  ],
  sections: [
    {
      id: 'photo-first',
      title: 'Một nửa chất lượng nhận dạng được quyết định từ ảnh chụp',
      blocks: [
        {
          type: 'paragraph',
          text: 'Chữ viết tay khó nhận dạng hơn chữ in. Mỗi người có nét chữ khác nhau, có người viết liền, viết nghiêng, nét mảnh hay đậm cũng khác. Vì vậy dù cách nhận dạng tốt đến đâu, với ảnh mờ, nghiêng và nhiều bóng đổ cũng khó phát huy hết khả năng.',
        },
        {
          type: 'paragraph',
          text: 'Ngược lại, ảnh có ranh giới giữa chữ và nền rõ ràng, dòng thẳng, giấy phẳng sẽ cho kết quả ổn định hơn nhiều. Chỉ cần để ý vài điều trước khi giơ máy ảnh là cùng nét chữ đó sẽ cho kết quả khác hẳn.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Chữ viết tay thì cách nào có lợi hơn?',
          text: 'Nhận dạng Miễn phí (Chất lượng cơ bản) được làm chủ yếu cho chữ in nên hầu như không nhận ra chữ viết tay. Ghi chép tay hãy chọn Google API (Chất lượng cao). Google API cũng xử lý cùng số trang nhanh hơn rất nhiều.',
        },
      ],
    },
    {
      id: 'before-shot',
      title: '10 giây chuẩn bị trước khi chụp',
      blocks: [
        {
          type: 'list',
          items: [
            '**Ánh sáng sáng và đều**: chụp dưới đèn trần hoặc dùng ánh sáng dịu bên cửa sổ. Chỉ một đèn bàn chiếu từ bên cạnh sẽ tạo bóng đổ đậm ở phía đối diện.',
            '**Giấy phải phẳng**: vuốt phẳng giấy nhăn hay cong, nếu là vở thì nhẹ nhàng giữ trang cho phẳng.',
            '**Giấy tách biệt với nền**: giấy trắng đặt trên bàn tối, vở tối đặt trên sàn sáng sẽ dễ nhận dạng viền hơn.',
            '**Tránh chói**: giấy bóng hoặc màn hình máy tính bảng sẽ phản chiếu ánh sáng tùy góc. Đổi góc một chút để tránh lóa.',
            '**Ngón tay để ra ngoài mép**: ngón tay đè lên chữ sẽ làm phần đó không được nhận dạng. Hãy cầm mép giấy, hoặc để tính năng tự động xóa lo ngón tay ở mép.',
            '**Dụng cụ viết đậm màu**: dùng bút đen, bút xanh hoặc bút chì đậm màu thay cho bút chì nhạt hay bút dạ quang nhạt.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Khi chụp ban đêm, hãy bật hết đèn trong phòng và tăng độ sáng màn hình điện thoại để dễ căn khung. Khi giữ giấy bằng tay, đặt ngón tay ở mép ngoài trang hoặc lề dưới, không đặt lên chữ.',
        },
      ],
    },
    {
      id: 'angle-framing',
      title: 'Góc chụp và bố cục: thẳng và to',
      blocks: [
        {
          type: 'paragraph',
          text: 'Đặt máy ảnh ngang song song phía trên tài liệu và chụp **thẳng từ trên xuống**. Nếu nghiêng máy, phần trên sẽ nhỏ đi và chữ bị biến dạng phối cảnh, khiến dòng bị cong hoặc chữ trông như bị nhòe.',
        },
        {
          type: 'paragraph',
          text: 'Căn khung để cả bốn góc tài liệu nằm trong khung hướng dẫn trên màn hình. Camera của Oxstone PDF OCR tự tìm bốn góc tài liệu và đánh dấu vùng chụp, khi tài liệu ổn định sẽ tự động chụp. Khi chụp bằng tay, hãy dừng lại một nhịp lúc bấm nút chụp để ảnh không bị rung.',
        },
        {
          type: 'list',
          items: [
            '**Trang lấp đầy màn hình**: chữ càng được chụp nhỏ thì càng khó nhận dạng.',
            'Căn dòng song song với đường ngang màn hình: chữ nghiêng sẽ trông như dính vào dòng trên.',
            'Đừng để bóng đổ lên chữ: kiểm tra trước xem người hay điện thoại có đổ bóng lên giấy không.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Thu phóng của camera điện thoại dễ làm giảm chất lượng ảnh, nên đừng phóng bằng ngón tay mà hãy lại gần hơn khi chụp. Khi chụp nhiều trang, hãy chỉnh sẵn Cài đặt quét để mỗi trang nhận cùng một cách chỉnh sửa, kết quả sẽ đều hơn.',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Còn ảnh thêm từ tệp thì sao?',
          text: 'Ảnh chụp bằng camera được áp dụng chỉnh sửa tự động đã cài đặt, còn tệp thêm vào được giữ nguyên bản gốc. Với ảnh đã chụp sẵn, hãy mở Chỉnh sửa ảnh quét trong danh sách tệp, áp dụng chỉnh nghiêng · bóng đổ · bộ lọc rồi mới nhận dạng.',
        },
      ],
    },
    {
      id: 'lighting-contrast',
      title: 'Chỉnh bóng đổ và độ tương phản',
      blocks: [
        {
          type: 'paragraph',
          text: 'Nếu ảnh hơi tối hoặc có bóng đổ thì nên chỉnh sửa trước khi nhận dạng. Trong Chỉnh sửa ảnh quét, bạn có thể bật hoặc tắt **Chỉnh nghiêng**, **Làm phẳng mặt cong**, **Tự động xóa ngón tay**, **Xóa bóng đổ**, và chọn một trong các bộ lọc bên dưới: **Bản gốc · Màu (đề xuất) · Xám · Đen trắng**.',
        },
        {
          type: 'list',
          items: [
            '**Xóa bóng đổ**: làm sáng vùng tối và ánh sáng không đều cho đồng nhất.',
            '**Màu (đề xuất)**: giữ cả gạch chân bút dạ quang có màu và chữ đỏ.',
            '**Xám · Đen trắng**: khi chỉ muốn giữ lại chữ. Tuy nhiên chữ bút chì nhạt có thể mất đi ở chế độ đen trắng, nên hãy thử Xám trước.',
            '**Làm phẳng mặt cong**: bật thử nếu vở bị chụp cong. Với giấy phẳng thì để tắt an toàn hơn.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Ảnh quá tối thì hãy chụp lại',
          text: 'Cố làm sáng một ảnh quá tối sẽ làm chữ bị nhòe và nhận dạng còn tệ hơn. Bật đèn hoặc chuyển đến chỗ sáng rồi chụp lại chính xác hơn nhiều.',
        },
      ],
    },
    {
      id: 'check-edit',
      title: 'Sau khi nhận dạng, kiểm tra và sửa theo từng dòng',
      blocks: [
        {
          type: 'paragraph',
          text: 'Khi nhận dạng xong, hãy mở trang và kiểm tra văn bản. Trong **Xem văn bản đã nhận dạng**, chọn thẻ **Sửa trên ảnh**, trình chỉnh sửa toàn màn hình mở ra với **độ phóng 4× (400%) mặc định**, và trên ảnh gốc mỗi dòng được nhận dạng có một khung văn bản. Chạm vào khung của dòng sai để sửa chỉ chữ ở dòng đó, vị trí dòng vẫn giữ nguyên như bản gốc. Giữ **Xem bản gốc** để thấy chữ gốc và đối chiếu ngay chỗ sai; dùng − · 400% · + để đổi mức phóng, và + Khung · A−/A+ · thùng rác để thêm, di chuyển khung và chỉnh kích thước, cỡ chữ (trên điện thoại, giữ khung 1 giây để di chuyển; nhấn ? để xem cách chỉnh sửa).',
        },
        {
          type: 'paragraph',
          text: 'Chỗ chữ viết tay hay sai nhất là số, tên riêng và các chữ có hình giống nhau. Hãy để mắt chú ý các ký tự dễ nhầm như 0 và O, 1 và l, những từ có nét cuối mờ, chỗ đã gạch xóa, sửa xong rồi lưu. Nếu muốn chỉnh toàn bộ nội dung một lần thì sửa ở thẻ **Toàn bộ văn bản**. Tuy nhiên thay đổi số dòng có thể làm vị trí văn bản trong PDF lệch so với bản gốc.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Kiểm tra thêm một lần trước khi lưu',
          text: 'Nội dung đã sửa được phản ánh nguyên vẹn vào PDF có thể tìm kiếm và tệp .txt. Ghi chép quan trọng hãy đối chiếu với ảnh gốc để xác nhận.',
        },
      ],
    },
    {
      id: 'settings-by-case',
      title: 'Cài đặt đề xuất theo từng tình huống',
      blocks: [
        {
          type: 'table',
          headers: ['Tình huống', 'Đề xuất', 'Lý do'],
          rows: [
            ['Tài liệu in rõ ràng', 'Miễn phí + Màu', 'Dùng ngay không cần khóa API và hợp với tài liệu ít trang. (Miễn phí có thể mất vài giây trở lên mỗi trang.)'],
            ['Ghi chép tay · biên bản họp', 'Google API + Màu', 'Mạnh về chữ viết tay và tự động phát hiện ngôn ngữ, lại nhanh hơn nhiều.'],
            ['Vở ghi bằng bút chì', 'Google API + Xám', 'Giữ nét mảnh tốt hơn đen trắng.'],
            ['Vở · sổ bị cong', 'Làm phẳng mặt cong + Chỉnh nghiêng', 'Làm thẳng các dòng bị cong.'],
            ['Ảnh tối, có bóng đổ', 'Xóa bóng đổ + Màu', 'Làm độ tương phản chữ đều hơn.'],
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Chữ viết tay có thực sự được nhận dạng không?',
      answer:
        'Google API (Chất lượng cao) hỗ trợ nhận dạng chữ viết tay. Chữ viết càng ngay ngắn càng dễ đọc; chữ viết thảo liền nét có thể sai một phần nên khuyên bạn sửa sau khi nhận dạng.',
    },
    {
      question: 'Nhận dạng Miễn phí (Chất lượng cơ bản) có làm được chữ viết tay không?',
      answer: 'Miễn phí chủ yếu dành cho chữ in nên hầu như không nhận ra chữ viết tay. Với chữ viết tay hãy dùng Google API (Chất lượng cao).',
    },
    {
      question: 'Ảnh bị mờ thì có cứu được không?',
      answer:
        'Chữ đã mờ ngay từ lúc chụp thì chỉnh sửa khó lòng cứu hoàn toàn. Nếu được hãy chụp lại; nếu không, hãy áp dụng Xóa bóng đổ và bộ lọc, nhận dạng rồi tự sửa các dòng sai.',
    },
    {
      question: 'Có thể nhận dạng nhiều trang cùng lúc không?',
      answer:
        'Được. Thêm nhiều trang rồi chạy nhận dạng văn bản một lần thì chúng nhận dạng liên tiếp (Miễn phí lần lượt từng trang, Google API tối đa 5 trang cùng lúc). Có thể chỉ chọn những mục lỗi để thử lại. Trong lúc nhận dạng Miễn phí, rời màn hình hoặc đóng thẻ có thể làm tác vụ dừng, nên hãy giữ màn hình sáng.',
    },
    {
      question: 'Ảnh đã chụp có được lưu lại không?',
      answer:
        'Không. Tệp và kết quả nhận dạng chỉ được xử lý trong bộ nhớ trình duyệt và không gửi lên máy chủ. Đóng thẻ là mất, nên hãy lưu thành PDF hoặc .txt ở màn hình Xong.',
    },
    {
      question: 'Phần được gạch chân hoặc tô dạ quang có được nhận dạng không?',
      answer:
        'Bản thân chữ vẫn được nhận dạng, nhưng trên màu bút dạ quang độ tương phản có thể giảm. Để bộ lọc ở Màu, nhận dạng rồi kiểm tra kết quả ở phần gạch chân.',
    },
  ],
};

export default handwritingArticle;
