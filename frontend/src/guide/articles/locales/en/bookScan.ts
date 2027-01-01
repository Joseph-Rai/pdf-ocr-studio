import type { GuideArticle } from '../../types';

/** `/guide/book-scan-mobile-guide/` — How to scan books and documents cleanly with your phone (en) */
export const bookScanArticle: GuideArticle = {
  id: 'bookScan',
  quickSummary: [
    'When scanning a book, curved pages, the gutter shadow and fingers are the biggest enemies.',
    'Camera scan finds the four document corners automatically and captures once the document is steady.',
    'Tidy everything up with correction options (Straighten · Flatten curves · Remove fingers · Remove shadows) and filters.',
    'Shoot several pages, combine them in order, and optionally run text recognition in one go.',
  ],
  sections: [
    {
      id: 'why-hard',
      title: 'Why book scanning is hard',
      blocks: [
        {
          type: 'paragraph',
          text: 'A book is not flat paper. Pages curve near the spine, and the thicker the book the deeper the curve. You need a hand to turn pages, and the shadow at the spine darkens one side of the photo. Add the tilt from the angle of your hand and the lines of text look bent.',
        },
        {
          type: 'paragraph',
          text: 'Oxstone PDF OCR breaks this down into step-by-step corrections. The camera finds the four corners automatically, and you just turn on the corrections you need — the same settings tidy multiple pages at once.',
        },
        {
          type: 'list',
          items: [
            'Curved pages → Flatten curves · Straighten',
            'Shadow at the spine → Remove shadows',
            'Fingers at the edge → Remove fingers automatically',
            'Dim lighting → Color · Gray filters',
          ],
        },
      ],
    },
    {
      id: 'start-camera',
      title: 'Starting a camera scan',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Choose a task',
              text: 'On the first screen, choose **Image → PDF**. This merges several book pages into one PDF.',
            },
            {
              title: 'Open camera scan',
              text: 'On the Add files screen, tap **Camera scan** and corner guides appear on the screen. Allow camera permission.',
            },
            {
              title: 'Shoot pages',
              text: 'When the document fits inside the guide it is captured automatically, and it keeps shooting as you move to the next page. You can also press the on-screen capture button.',
            },
            {
              title: 'Check the correction',
              text: 'When you finish shooting, the corrections set in **⚙ Scan settings** are applied all at once. Look at the result and, if needed, change options in **Scan enhancement**.',
            },
            {
              title: 'Merge into a PDF',
              text: 'Check the page order, pick paper size (A4 · Letter · Original ratio) and margins, then merge into a PDF.',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Camera shots vs. files from your device',
          text: 'Camera shots have automatic correction on by default, while photos added as files keep the original as is. You can still open Scan enhancement after adding files and apply corrections whenever you want.',
        },
      ],
    },
    {
      id: 'book-tips',
      title: 'Tips for opening a book and shooting',
      blocks: [
        {
          type: 'list',
          items: [
            '**One page at a time, flat**: open the book and gently press the page you’re shooting flat with one hand. Keep fingers only on edges without text.',
            '**Straight from above**: hold the phone level above the page and look straight down. Tilting bends the lines and shrinks the far side.',
            '**Light the spine**: sit with a window or ceiling light behind you so the spine shadow doesn’t fall on the page.',
            '**Fill the frame with the page**: include the margins and shoot close so the text doesn’t get small.',
            '**One page at a time in order**: putting both facing pages in one frame can make edge detection catch only one side or distort the middle.',
            '**Use continuous capture**: each page turn gets captured and the count shows on screen.',
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Flatten curves only when you need it',
          text: 'Flatten curves straightens curved book pages and tilt. Flat printouts don’t need it and it takes extra time, so turn it on only for curved pages like a book. It prepares once and applies right away from then on.',
        },
      ],
    },
    {
      id: 'enhance-options',
      title: 'Correction options at a glance',
      blocks: [
        {
          type: 'paragraph',
          text: 'In Scan enhancement, corrections are applied from top to bottom in order. Knowing what each option does makes the result predictable.',
        },
        {
          type: 'table',
          headers: ['Option', 'What it does', 'Turn it on when'],
          rows: [
            ['Straighten', 'Finds the document corners and crops out the background.', 'The book was shot at an angle'],
            ['Flatten curves', 'Flattens curved book pages and tilt.', 'The spine side curves noticeably'],
            ['Remove fingers automatically', 'Automatically erases fingers caught at the edges.', 'You held the page edge down with a finger (on by default)'],
            ['Remove shadows', 'Brightens dark shadows and uneven lighting evenly.', 'There is a shadow at the spine'],
          ],
        },
        {
          type: 'paragraph',
          text: 'The filter row below has four options: **Original · Color (recommended) · Gray · Black & white**. Choose Color to keep colored stamps or red underlines, Gray to see just clean text. Black & white has strong contrast and suits clean printouts, but light writing may disappear.',
        },
        {
          type: 'list',
          items: [
            'If the preview looks good, press **Save enhanced result**.',
            'If the corners were caught wrong, move the points yourself in **Adjust corners again**.',
            'You can always return to the **Original** and correct from the start again.',
          ],
        },
      ],
    },
    {
      id: 'multi-page',
      title: 'Tidying many pages at once',
      blocks: [
        {
          type: 'paragraph',
          text: 'Shooting a whole book page by page stacks up dozens of photos. Oxstone PDF OCR arranges them in order on one screen. Drag a thumbnail and the order changes; on mobile, press and hold to select and move several at once.',
        },
        {
          type: 'list',
          items: [
            '**Apply Scan enhancement in bulk**: fix many pages at once and watch the progress. Processing continues even if you move to another page.',
            '**Paper and margins**: choose A4 · Letter · Original ratio, and margins None · Narrow · Normal.',
            '**Orientation**: choose Portrait · Landscape · Auto. Original ratio follows the image orientation as is.',
            '**Text recognition (optional)**: for printed books you can also make a searchable PDF. Free recognizes one page at a time in order.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Check copyright',
          text: 'Use it only on material you have the right to use. Mass copying or distributing library books or other people’s works is not allowed.',
        },
        {
          type: 'paragraph',
          text: 'You can freely reorder the captured photos in the list, so don’t worry if you didn’t shoot in page-number order. Remove a bad shot and add that page again.',
        },
      ],
    },
    {
      id: 'ocr-export',
      title: 'Search and store',
      blocks: [
        {
          type: 'paragraph',
          text: 'If the whole book is handwritten notes, choose handwriting recognition (Google API); for printed books, choose Free basic recognition or Google API. Free basic uses one language picked in the searchable combo (English is also recognized by default) and suits short documents with clear printed text, but for a book with many pages the much faster Google API is more convenient. When recognition ends, save the result as a searchable PDF — a digital document you can search for words and copy from.',
        },
        {
          type: 'paragraph',
          text: 'On the Done screen, along with downloading the PDF you can get the full text with **Save TXT**, and if you want, **Save to Drive** puts it in the Oxstone PDF OCR folder in your Drive. Files are processed inside the browser and never uploaded to a server.',
        },
        {
          type: 'paragraph',
          text: 'A book with a lot of handwriting may have wrong lines after recognition. The Edit on image tab in the text view opens at full screen · 4× (400%) by default; hold Show original to compare the original letters and fix line by line. Keeping only the parts you need as searchable text is practical. During Free basic recognition, leaving the screen or closing the tab may stop the work, so keep the screen on.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Can I shoot both pages of a spread at once?',
      answer:
        'If two pages fit in one frame, edge detection may catch only one side or distort the middle, so shooting one page at a time is more reliable.',
    },
    {
      question: 'Why is Flatten curves off by default?',
      answer: 'Flat documents don’t need it and it takes more processing time. Turn it on only for curved pages like a book.',
    },
    {
      question: 'A finger got in the shot — can I erase it?',
      answer: 'Fingers at the edges are found and erased automatically. If it misses one, paint over it with the brush to erase it.',
    },
    {
      question: 'The book was shot at an angle.',
      answer:
        'Turn on Straighten and it finds the document corners and crops the background. If automatic detection fails, move the corner points yourself on the enhancement screen.',
    },
    {
      question: 'With many photos, processing takes a long time.',
      answer:
        'Scan enhancement and PDF merging take time depending on device performance. A progress bar is shown, and the work continues even if you move to another page.',
    },
  ],
};

export default bookScanArticle;
