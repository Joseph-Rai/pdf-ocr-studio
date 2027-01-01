import type { GuideArticle } from '../../types';

/** `/guide/scanned-pdf-to-searchable-pdf/` — How to turn a scanned PDF into a searchable, copyable PDF (en) */
export const scannedPdfArticle: GuideArticle = {
  id: 'scannedPdf',
  quickSummary: [
    'A scanned PDF is a set of page images, so you can’t select, search or copy the text.',
    'Attach a scanned PDF to Oxstone PDF OCR and it unpacks the pages automatically, runs text recognition, and saves a searchable PDF.',
    'Choose Free (Basic quality) for in-browser processing or Google API (High quality) — or continue without text recognition.',
    'Fix wrong lines right on the image editor (4× default · pinch zoom · Show original · + Box), then download the result as a PDF and a .txt file.',
  ],
  sections: [
    {
      id: 'scanned-vs-text',
      title: 'How scanned PDFs differ from regular PDFs',
      blocks: [
        {
          type: 'paragraph',
          text: 'Even with the same .pdf extension, what’s inside can be very different. A **regular (text) PDF** stores every character as text data, so you can drag to select it and search it. A **scanned PDF**, by contrast, contains only page images from scanning or photographing paper — the letters look visible, but to a computer it is just a picture.',
        },
        {
          type: 'paragraph',
          text: 'That’s why searching a scanned PDF returns nothing, and copying a sentence pastes an image instead of text. Scanned documents from public offices, schools and companies are typical examples. If a file is large but its text won’t select, it is very likely a scanned PDF.',
        },
        {
          type: 'list',
          items: [
            'If dragging over letters highlights them in blue, it’s a text PDF.',
            'If you can see letters but can’t select them, it’s a scanned PDF.',
            'A scanned PDF becomes searchable and copyable after text recognition (OCR).',
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'What this guide covers',
          text: 'The full sequence for turning a scanned PDF into a searchable PDF in Oxstone PDF OCR, and how to check and fix the result, step by step.',
        },
      ],
    },
    {
      id: 'prepare',
      title: 'What you need and choosing a recognition method',
      blocks: [
        {
          type: 'paragraph',
          text: 'All you need is one scanned PDF file. Open Oxstone PDF OCR in your PC or phone browser — nothing to install. If you already have photos (PNG · JPG · WEBP), you can use those as they are, too.',
        },
        {
          type: 'paragraph',
          text: 'Choose the recognition method at the text recognition step. Both produce a **searchable PDF**, but they differ in accuracy and requirements.',
        },
        {
          type: 'list',
          items: [
            '**Free (Basic quality) — in-browser processing**: No API key needed. AI reads printed text inside your browser for the one language you pick in the searchable combo. English is also recognized by default. Best for clear printed text, single-language documents and small batches. It is slower than Google API and can take several seconds per page.',
            '**Google API (High quality)**: Uses your own Google Cloud Vision API key, recognizes printed text and handwriting, and detects the language automatically. Processes several pages at a time for much faster speed. Free up to 1,000 pages a month; requires a linked billing account (card).',
            '**Skip**: You can also merge without text recognition into an image-only PDF.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'If this is your first time, start with Free',
          text: 'For mostly printed documents, try Free first — if there are many mistakes or the text is handwritten, re-run with Google API. That’s the quickest route.',
        },
      ],
    },
    {
      id: 'steps',
      title: 'Make a searchable PDF in 5 steps',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Choose a task',
              text: 'On the first screen, choose the **Image → PDF** card. This combines scanned PDFs with photos, or rebuilds a PDF from them as they are.',
            },
            {
              title: 'Add files',
              text: 'Drag in a scanned PDF or add it with file selection. Each PDF is unpacked into one item per page in the list, and you can reorder them if needed.',
            },
            {
              title: 'Text recognition',
              text: 'Choose a method and run it. If there are several pages they are recognized one after another (Free processes one page at a time in order; Google API runs up to 5 at once), and you can select only the failed items and retry. The first time you use Free, preparation progress for the recognition tool is shown in a banner at the top of the screen; while recognizing, switching away or closing the tab can stop the work, so a stay-on-screen banner is shown.',
            },
            {
              title: 'Merge & export',
              text: 'Check page size (A4 · Letter · Original ratio), orientation and margins, choose a file name, and merge into a PDF.',
            },
            {
              title: 'Done',
              text: 'Download the finished searchable PDF. You can also save the same content as a .txt file, or save it straight to your Google Drive if you want.',
            },
          ],
        },
        {
          type: 'paragraph',
          text: 'Files are never uploaded to a server throughout the process. Unpacking PDFs into page images, merging and previewing all happen inside your browser — only when you choose Google API are those page images sent directly to Google Cloud Vision with your own API key.',
        },
        {
          type: 'paragraph',
          text: 'You can attach a scanned PDF with many pages all at once. Unpacking may take a while depending on device performance, so don’t close the tab until the progress finishes.',
        },
      ],
    },
    {
      id: 'overlay-edit',
      title: 'Fix recognized text right on the image — using the overlay editor',
      blocks: [
        {
          type: 'paragraph',
          text: 'After recognition, checking each page’s text with your own eyes is important. Open **View recognized text** on the page to see the recognized content; in the **Edit on image** tab, the full-screen editor opens at **4× (400%) by default**. Every recognized line has a text box over the original image, and tapping a box lets you edit just that line in place.',
        },
        {
          type: 'paragraph',
          text: 'This keeps line positions intact. Because corrected text sits exactly where it was, searching a word in the searchable PDF you create later lands on the right spot. Just point to and fix the parts that are easy to get wrong — numbers, dates, names.',
        },
        {
          type: 'heading',
          text: 'Editor how-to — by what you want to do',
        },
        {
          type: 'table',
          headers: ['What you want to do', 'How to do it'],
          rows: [
            ['Zoom in / out', 'Use − · 400% · + to pick a zoom level (100 · 150 · 200 · 300 · 400%), or **pinch with two fingers** on the canvas to adjust continuously from 100% to 400%. When zoomed in, drag the canvas to pan.'],
            ['Fix text', 'Tap a text box to edit that line right there. **Enter and line breaks are not supported** — to split lines, use the Full text tab.'],
            ['Compare with original', 'Only **while you hold Show original** do the boxes fade to reveal the original letters. Release and it returns to normal, with the control bar and edit position unchanged.'],
            ['Deselect', 'Tap an **empty spot outside the boxes** to clear the selection.'],
            ['Add / delete a box', 'Use **+ Box** to add a new text box in the center of the current view, and the **trash** button to delete the selected box.'],
            ['Move a box', '**Press and hold a box for 1 second, then drag** (mobile · 0.8 seconds in practice), or drag the **6-dot handle** on the left of a selected box right away (PC). Press-and-hold does not bring up the phone’s long-press menu (Select all).'],
            ['Resize', 'Drag the **bottom-right corner** of the selected box to change its size.'],
            ['Text size', 'Adjust text size in 0.1 steps with **A− · A+**. **The box height scales by the same ratio and the vertical center stays put**, so larger text never drifts off the original line center.'],
            ['See the how-to again', 'Press **?** to review tapping a box · moving · resizing and text size · adding and deleting boxes · comparing with the original.'],
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Need a line break? Use the Full text tab',
          text: 'The overlay editor has one box per line, so it can’t insert Enter or line breaks. If you need to change the number of lines itself, edit in the **Full text** tab. When the line count changes, a notice explains that later text can shift down by one position; for dense documents, editing on the image is safer.',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'For important documents, compare with the original',
          text: 'Text recognition does not guarantee 100% accuracy. Before saving contracts, receipts or work records where precision matters, compare once against the original.',
        },
      ],
    },
    {
      id: 'check',
      title: 'Checking the saved PDF',
      blocks: [
        {
          type: 'paragraph',
          text: 'After downloading the PDF, open it in a viewer and search for a word. If the word is highlighted and jumps out, the searchable PDF was built correctly. You can also copy a sentence and paste it into a notes app to see the letters come out.',
        },
        {
          type: 'list',
          items: [
            'If a word won’t search, check whether a line was missed and fix it again.',
            'If the scan is rotated, straighten the original image orientation before text recognition for better accuracy.',
            'If you only need the text, use **Save TXT** on the Done screen to get the whole document as one .txt file.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Oxstone PDF OCR works free · no watermark · no sign-up. Nothing is stamped on the result, so you can keep or print it as is.',
        },
        {
          type: 'paragraph',
          text: 'If the scanned body includes drawings or charts, only the text is lifted as text while the drawings stay as the original image. That keeps photo quality while making the text searchable.',
        },
      ],
    },
    {
      id: 'next-step',
      title: 'Which recognition method should you choose?',
      blocks: [
        {
          type: 'paragraph',
          text: 'For scans of clear printed text, Free alone is often enough. On the other hand, handwritten notes, forms with tables and stamps, and old scans with uneven quality show a noticeable difference with Google API. The cost, setup and privacy differences between the two methods are laid out in a table in [Free basic OCR vs Google API high-quality OCR](/guide/free-vs-google-ocr/).',
        },
        {
          type: 'paragraph',
          text: 'To try Google API you need a Cloud Vision API key. Follow the [API key setup guide](/guide/api-key/) step by step and it takes about 5–10 minutes.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Can I use photo files instead of a scanned PDF?',
      answer:
        'Yes. Attaching PNG · JPG · WEBP images directly works the same way to make a searchable PDF. You can even mix photos and scanned PDFs in one task.',
    },
    {
      question: 'Should I also upload a PDF whose text is already selectable?',
      answer:
        'A PDF that already contains text is searchable and copyable as it is. If you want to turn its pages into images, use the PDF → Image task.',
    },
    {
      question: 'What happens if I skip text recognition?',
      answer: 'A PDF is built from the page images alone. You can view and print it, but text search and copying won’t work.',
    },
    {
      question: 'Where is the converted file saved?',
      answer:
        'The file is built in your browser and downloaded to your device. It is not stored on a server; only if you choose Save to Drive does it go to the Oxstone PDF OCR folder in your Drive.',
    },
    {
      question: 'How much does it cost?',
      answer:
        'PDF conversion, merging, scan enhancement and Free recognition are free. Google API recognition is free up to 1,000 pages a month; after that about $1.50 per 1,000 pages is billed to your Google Cloud account.',
    },
    {
      question: 'Can I process a scanned PDF with many pages at once?',
      answer:
        'Yes. Attach multiple pages at once and run text recognition in one go. Free processes one page at a time in order (the recognition tool is prepared once and reused), Google API runs up to 5 pages at once, and you can select only failed pages to retry.',
    },
  ],
};

export default scannedPdfArticle;
