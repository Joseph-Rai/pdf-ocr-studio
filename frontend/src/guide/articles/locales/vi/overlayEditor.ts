import type { GuideArticle } from '../../types';

/** `/guide/ocr-overlay-editor/` — Cách dùng trình chỉnh sửa phủ lên ảnh để sửa chữ ngay trên hình (6 ảnh chụp màn hình thật) (vi) */
export const overlayEditorArticle: GuideArticle = {
  id: 'overlayEditor',
  quickSummary: [
    'Sau khi nhận dạng xong, chữ sai được sửa ngay trên ảnh. Hãy làm theo từng bước với ảnh chụp màn hình thật của giao diện.',
    'Thẻ **Sửa trên ảnh** mở với **độ phóng 4× (400%) mặc định**, mỗi dòng được nhận dạng có khung văn bản khớp đúng vị trí gốc.',
    'Chạm vào khung để sửa, giữ **Xem bản gốc** để đối chiếu và dùng **A− · A+** để chỉnh cỡ chữ cùng chiều cao khung.',
    '**+ Khung** · giữ 0,8 giây để di chuyển · **?** hướng dẫn · thẻ **Toàn bộ văn bản** — chỉ dùng những gì bạn cần.',
  ],
  sections: [
    {
      id: 'open-editor',
      title: 'Mở thẻ Sửa trên ảnh — phóng 400% và khung khớp từng dòng',
      blocks: [
        {
          type: 'paragraph',
          text: 'Ở trang đã nhận dạng văn bản xong, nhấn **Xem văn bản đã nhận dạng** rồi chọn thẻ **Sửa trên ảnh**. Trình chỉnh sửa toàn màn hình mở với **độ phóng 4× (400%) mặc định**, trên ảnh gốc mỗi dòng được nhận dạng có một khung văn bản màu trắng khớp với vị trí và chiều cao thật của dòng.',
        },
        {
          type: 'image',
          src: '/guide/overlay/01-overlay-editor.webp',
          alt: 'Thẻ Sửa trên ảnh — trình chỉnh sửa mở ở độ phóng 400% với khung văn bản trắng khớp từng dòng',
          caption: 'Thẻ **Sửa trên ảnh** — mặc định phóng 400%, khung trắng khớp sát từng dòng',
        },
        {
          type: 'paragraph',
          text: 'Dùng **− · 400% · +** ở trên để đổi mức phóng (100 · 150 · 200 · 300 · 400%), hoặc **xòe và chụm hai ngón tay** trên màn hình để chỉnh liên tục từ 100% đến 400%. Khi đã phóng to, kéo màn hình để di chuyển.',
        },
        {
          type: 'list',
          items: [
            'Trình chỉnh sửa giữ nguyên vị trí từng dòng. Chữ đã sửa vẫn nằm đúng chỗ cũ nên trong PDF có thể tìm kiếm cũng không bị lệch.',
            'Chỉ cần chọn và sửa những dòng dễ sai như số, ngày tháng, tên riêng.',
            'Khi chuyển qua lại giữa các thẻ, nội dung đã sửa vẫn còn trong trình chỉnh sửa cho đến khi lưu.',
          ],
        },
      ],
    },
    {
      id: 'select-controls',
      title: 'Chạm vào khung để chọn — cỡ chữ, chiều cao, kích thước, xóa',
      blocks: [
        {
          type: 'paragraph',
          text: 'Chạm một lần vào khung của dòng cần sửa là có thể sửa dòng đó ngay tại chỗ, phía trên hiện thanh điều khiển của khung đang chọn. Dùng **chữ A− · A+** chỉnh cỡ chữ theo bước 0,1 thì **chiều cao khung cũng thay đổi cùng tỷ lệ và tâm dọc giữ nguyên**. Kéo góc dưới bên phải để đổi kích thước, và nút **thùng rác** để xóa khung.',
        },
        {
          type: 'image',
          src: '/guide/overlay/02-select-controls.webp',
          alt: 'Khung được chạm chọn — thanh điều khiển chữ A−·A+ và thùng rác phía trên cùng khung đang chọn',
          caption: 'Chạm khung → thanh điều khiển phía trên (chữ A− · A+ · liên kết chiều cao · thùng rác)',
        },
        {
          type: 'list',
          items: [
            '**Bỏ chọn**: chạm vào **chỗ trống bên ngoài khung** là bỏ chọn và thanh điều khiển biến mất.',
            '**Chạm vào khung**: chạm vào khung là sửa ngay một dòng tại chỗ. **Không thể nhấn Enter hay xuống dòng.**',
            '**Đổi kích thước**: kéo **góc dưới bên phải** của khung đang chọn để đổi kích thước.',
            '**Xóa**: khung đang chọn được xóa bằng nút **thùng rác**.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Chữ to hơn vẫn giữ tâm dòng',
          text: 'A− · A+ làm chữ to lên và khung cũng cao lên, nhưng tâm dọc vẫn cố định ở giữa dòng gốc nên không lấn sang dòng trên hay dòng dưới.',
        },
      ],
    },
    {
      id: 'peek-original',
      title: 'Xem bản gốc — chỉ đối chiếu chữ gốc trong lúc giữ nút',
      blocks: [
        {
          type: 'paragraph',
          text: '**Chỉ trong lúc giữ nút Xem bản gốc**, khung văn bản mới mờ đi và để lộ rõ chữ gốc phía sau. Thả tay ra là trở lại như cũ, thanh điều khiển và vị trí con trỏ đang sửa vẫn giữ nguyên.',
        },
        {
          type: 'image',
          src: '/guide/overlay/03-peek-original.webp',
          alt: 'Khung mờ đi trong lúc giữ Xem bản gốc, để lộ chữ gốc phía dưới',
          caption: 'Trong lúc giữ **Xem bản gốc**, chữ gốc hiện rõ phía sau',
        },
        {
          type: 'paragraph',
          text: 'Chỉ cần nhấn thử ở những dòng cần kiểm tra — chữ có hình dạng giống nhau (0 và O, 1 và l), nét cuối mờ, chỗ đã gạch xóa — là có thể đối chiếu nhanh.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Vẫn giữ nguyên lựa chọn khi xem bản gốc',
          text: 'Trong lúc giữ Xem bản gốc, khung đang chọn, thanh điều khiển và vị trí con trỏ đều được giữ nguyên, nên thả tay ra là có thể sửa tiếp ngay.',
        },
      ],
    },
    {
      id: 'add-move-box',
      title: '+ Khung · giữ để di chuyển · tay nắm 6 chấm',
      blocks: [
        {
          type: 'paragraph',
          text: 'Với chữ không được nhận dạng, hãy thêm khung văn bản mới bằng **+ Khung**. Khung mới xuất hiện ở giữa màn hình đang thấy và được chọn ngay để bạn nhập chữ.',
        },
        {
          type: 'image',
          src: '/guide/overlay/04-add-box-move.webp',
          alt: 'Khung văn bản mới được thêm bằng + Khung — tay nắm 6 chấm bên trái, tay nắm đổi kích thước góc dưới bên phải, thanh điều khiển chữ phía trên',
          caption: '**+ Khung** thêm khung mới — tay nắm 6 chấm (máy tính) · đổi kích thước ở góc dưới bên phải',
        },
        {
          type: 'list',
          items: [
            '**Di chuyển (điện thoại)**: **giữ khung 0,8 giây rồi kéo** để di chuyển. Khi giữ sẽ không hiện menu nhấn giữ của điện thoại (Chọn tất cả).',
            '**Di chuyển (máy tính)**: kéo ngay **tay nắm 6 chấm** bên trái khung đang chọn.',
            '**Đổi kích thước**: kéo **góc dưới bên phải** để đổi kích thước.',
            '**Xóa**: khung đang chọn được xóa bằng nút **thùng rác**.',
            '**Trở lại như cũ**: nhấn **Hủy** mà không lưu thì nội dung trước khi sửa vẫn còn nguyên.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Giữ là 0,8 giây',
          text: 'Trên điện thoại, giữ khung từ 0,8 giây trở lên sẽ chuyển sang chế độ di chuyển. Chạm nhẹ sẽ vào chỉnh sửa chữ.',
        },
      ],
    },
    {
      id: 'help-sheet',
      title: '? Bảng hướng dẫn chỉnh sửa — quên thì xem ngay',
      blocks: [
        {
          type: 'paragraph',
          text: 'Nhấn nút **?** ở phía trên sẽ mở bảng **Cách chỉnh sửa**. Bạn có thể xem lại kèm biểu tượng 5 thao tác: chạm khung, di chuyển vị trí, chỉnh kích thước và cỡ chữ, thêm và xóa khung, so với bản gốc. Nhấn **Đóng** ở dưới bảng để quay lại trình chỉnh sửa.',
        },
        {
          type: 'image',
          src: '/guide/overlay/05-help-sheet.webp',
          alt: 'Bảng Cách chỉnh sửa mở bằng nút ? — chạm khung, di chuyển vị trí, chỉnh kích thước và cỡ chữ, thêm và xóa khung, so với bản gốc',
          caption: 'Bảng **?** Cách chỉnh sửa — xem lại 5 thao tác',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Mở xem một lần khi mới bắt đầu',
          text: 'Đóng bảng xong, khung và nội dung đang sửa vẫn giữ nguyên, nên cần thì mở ra xem bất cứ lúc nào.',
        },
      ],
    },
    {
      id: 'full-text-tab',
      title: 'Thẻ Toàn bộ văn bản — khi cần xuống dòng',
      blocks: [
        {
          type: 'paragraph',
          text: 'Muốn sửa cả tài liệu một lần hoặc tách dòng, hãy mở thẻ **Toàn bộ văn bản** ở phía trên. Ngay dưới thẻ sẽ hiện thông báo rằng khi số dòng thay đổi, văn bản phía sau có thể bị đẩy lệch một ô. Tài liệu dày đặc thì sửa trên ảnh an toàn hơn.',
        },
        {
          type: 'image',
          src: '/guide/overlay/06-full-text-tab.webp',
          alt: 'Thẻ Toàn bộ văn bản — hiện thông báo rằng văn bản phía sau có thể bị lệch khi số dòng thay đổi',
          caption: 'Thẻ **Toàn bộ văn bản** — hiện lưu ý về xuống dòng',
        },
        {
          type: 'list',
          items: [
            'Khi chỉ sửa lỗi chính tả, **Sửa trên ảnh** giữ đúng vị trí gốc nên an toàn hơn.',
            'Khi gộp hoặc tách đoạn, hãy đổi số dòng trong **Toàn bộ văn bản** và xem thông báo.',
            'Sửa ở đâu thì sau khi lưu cũng được phản ánh nguyên vẹn vào PDF có thể tìm kiếm và tệp .txt.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Tài liệu quan trọng hãy đối chiếu bản gốc trước khi lưu',
          text: 'Nhận dạng văn bản không đảm bảo chính xác 100%. Hợp đồng, chứng từ, ghi chép công việc hãy đối chiếu một lần với bản gốc trước khi lưu.',
        },
      ],
    },
    {
      id: 'more-guides',
      title: 'Các hướng dẫn nên xem tiếp',
      blocks: [
        {
          type: 'paragraph',
          text: 'Toàn bộ thứ tự biến PDF quét thành PDF có thể tìm kiếm có trong [Cách biến PDF quét thành PDF có thể tìm kiếm và sao chép](/guide/scanned-pdf-to-searchable-pdf/), còn chọn giữa Miễn phí và Google API xem ở [OCR miễn phí cơ bản so với OCR Google API chất lượng cao](/guide/free-vs-google-ocr/).',
        },
        {
          type: 'paragraph',
          text: 'Nhận dạng Miễn phí xử lý lần lượt từng trang, còn Google API xử lý tối đa 5 trang cùng lúc. Tiếng Anh cũng được nhận dạng mặc định.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Sửa trên ảnh và thẻ Toàn bộ văn bản khác nhau thế nào?',
      answer:
        'Ở Sửa trên ảnh, khung mỗi dòng được cố định tại vị trí gốc nên sửa lỗi chính tả vẫn giữ nguyên vị trí. Toàn bộ văn bản cho phép sửa cả tài liệu một lần, nhưng khi số dòng thay đổi thì văn bản phía sau có thể bị lệch.',
    },
    {
      question: 'Nhấn Enter hay xuống dòng ở đâu?',
      answer: 'Sửa trên ảnh có một khung cho mỗi dòng nên không thể nhấn Enter hay xuống dòng. Muốn tách dòng thì dùng thẻ Toàn bộ văn bản.',
    },
    {
      question: 'Trên điện thoại di chuyển khung thế nào?',
      answer: 'Giữ khung từ 0,8 giây trở lên rồi kéo để di chuyển. Chạm nhẹ sẽ vào chỉnh sửa chữ chứ không phải di chuyển.',
    },
    {
      question: 'Trên máy tính di chuyển khung thế nào?',
      answer: 'Kéo ngay tay nắm 6 chấm bên trái khung đang chọn là được. Kéo góc dưới bên phải để đổi kích thước.',
    },
    {
      question: 'Nội dung đã sửa được lưu thế nào?',
      answer: 'Nhấn Lưu trong trình chỉnh sửa thì nội dung sửa được áp dụng vào trang và vào nguyên vẹn PDF có thể tìm kiếm cùng tệp .txt. Hủy mà không lưu thì nội dung gốc vẫn còn.',
    },
    {
      question: 'Giữ Xem bản gốc thì lựa chọn có bị mất không?',
      answer: 'Trong lúc giữ Xem bản gốc, khung đang chọn, thanh điều khiển và vị trí con trỏ vẫn được giữ nguyên. Thả tay ra là có thể sửa tiếp ngay.',
    },
  ],
};

export default overlayEditorArticle;
