import type { GuideArticle } from '../../types';

/** `/guide/ocr-overlay-editor/` — Using the overlay editor to fix text right on the image (real screenshots ×6) (en) */
export const overlayEditorArticle: GuideArticle = {
  id: 'overlayEditor',
  quickSummary: [
    'After recognition, fix wrong text right on the image. Follow the editor step by step with real screenshots of the screen.',
    'The **Edit on image** tab opens at **4× (400%) by default**, with a text box fitted to each recognized line in its original position.',
    'Tap a box to fix it, hold **Show original** to compare, and use **A− · A+** to adjust the text and box height together.',
    '**+ Box** · press and hold 0.8 seconds to move · **?** how-to · **Full text** tab — just use the features you need.',
  ],
  sections: [
    {
      id: 'open-editor',
      title: 'Opening the Edit on image tab — 400% zoom and boxes fitted to each line',
      blocks: [
        {
          type: 'paragraph',
          text: 'On a page where text recognition has finished, press **View recognized text** and choose the **Edit on image** tab. The full-screen editor opens at **4× (400%) by default**, and a white text box sits over each recognized line on the original image, matched to the real line position and height.',
        },
        {
          type: 'image',
          src: '/guide/overlay/01-overlay-editor.webp',
          alt: 'Edit on image tab — the editor opened at 400% zoom with a white text box fitted to each line',
          caption: '**Edit on image** tab — 400% zoom by default, white boxes fitted tightly to each line',
        },
        {
          type: 'paragraph',
          text: 'Use **− · 400% · +** at the top to switch magnification (100 · 150 · 200 · 300 · 400%), or **spread and pinch two fingers** on the screen to adjust continuously from 100% to 400%. When zoomed in, drag the screen to pan.',
        },
        {
          type: 'list',
          items: [
            'The editor keeps line positions exactly as they are. Corrected text sits where it was, so nothing shifts in the searchable PDF either.',
            'Just pick and fix the lines that are easy to get wrong — numbers, dates, names.',
            'Your edits stay inside the editor while you switch tabs until you save.',
          ],
        },
      ],
    },
    {
      id: 'select-controls',
      title: 'Tap a box to select it — text and height, resize, delete',
      blocks: [
        {
          type: 'paragraph',
          text: 'Tap the box of a line once and you can edit that line right there, while a control bar for the selected box appears at the top. Adjust text size in 0.1 steps with **A− · A+** and **the box height changes by the same ratio while the vertical center stays put**. Drag the bottom-right corner to resize, and use the **trash** button to delete the box.',
        },
        {
          type: 'image',
          src: '/guide/overlay/02-select-controls.webp',
          alt: 'A box tapped and selected — the text size A−·A+ and trash control bar at the top with the selected box',
          caption: 'Tap a box → top control bar (A− · A+ text · height linked · trash)',
        },
        {
          type: 'list',
          items: [
            '**Deselect**: tap an **empty spot outside the boxes** and the selection clears, hiding the control bar.',
            '**Tap a box**: tapping a box lets you edit one line right there. **Enter and line breaks are not supported.**',
            '**Resize**: drag the **bottom-right corner** of the selected box to change its size.',
            '**Delete**: use the **trash** button to delete the selected box.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Bigger text keeps the line center',
          text: 'A− · A+ makes the box taller along with the text, but the vertical center stays fixed to the original line center, so it never spills into the lines above or below.',
        },
      ],
    },
    {
      id: 'peek-original',
      title: 'Show original — compare with the original letters only while held',
      blocks: [
        {
          type: 'paragraph',
          text: '**Only while you hold the Show original button** do the text boxes fade and reveal the original letters behind them clearly. Release and it returns to normal, with the control bar and the cursor position you were editing still in place.',
        },
        {
          type: 'image',
          src: '/guide/overlay/03-peek-original.webp',
          alt: 'Boxes faded while Show original is held, revealing the original letters underneath',
          caption: 'While you hold **Show original**, the original letters show through clearly',
        },
        {
          type: 'paragraph',
          text: 'Press it only on lines that need checking — look-alike characters (0 and O, 1 and l), faint final strokes, or crossed-out spots — and you can compare in seconds.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Your selection stays while peeking',
          text: 'While you hold Show original, the selected box, the control bar and the cursor position all stay, so you can keep editing as soon as you let go.',
        },
      ],
    },
    {
      id: 'add-move-box',
      title: '+ Box add · press-and-hold move · 6-dot handle',
      blocks: [
        {
          type: 'paragraph',
          text: 'For text that wasn’t recognized, add a new text box with **+ Box**. A new box appears in the center of the current view and is selected right away so you can type into it.',
        },
        {
          type: 'image',
          src: '/guide/overlay/04-add-box-move.webp',
          alt: 'A new text box added with + Box — 6-dot handle on the left, resize handle at bottom right, text control bar on top',
          caption: '**+ Box** adds a new box — 6-dot handle (PC) · resize from the bottom-right corner',
        },
        {
          type: 'list',
          items: [
            '**Move (mobile)**: **press and hold a box for 0.8 seconds, then drag** to move it. Press-and-hold does not bring up the phone’s long-press menu (Select all).',
            '**Move (PC)**: drag the **6-dot handle** on the left of the selected box right away.',
            '**Resize**: drag the **bottom-right corner** to change the size.',
            '**Delete**: use the **trash** button to delete the selected box.',
            '**Back to original**: press **Cancel** without saving and the content from before editing stays as it was.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Press and hold is 0.8 seconds',
          text: 'On mobile, holding a box for 0.8 seconds or more switches to move mode. A short tap enters text editing instead.',
        },
      ],
    },
    {
      id: 'help-sheet',
      title: '? Editor how-to sheet — check it whenever you forget',
      blocks: [
        {
          type: 'paragraph',
          text: 'Press the **?** button at the top and the **How to edit** sheet opens. Review the five actions — tap a box, move, size and text, add or delete a box, compare with the original — with icons. Press **Close** at the bottom of the sheet to return to the editor.',
        },
        {
          type: 'image',
          src: '/guide/overlay/05-help-sheet.webp',
          alt: 'Editor how-to sheet opened with the ? button — tap a box, move, size and text, add or delete a box, compare with original',
          caption: '**?** editor how-to sheet — review the five actions',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Open it once when you start',
          text: 'Closing the sheet keeps the box and content you were editing, so open it whenever you need a reminder.',
        },
      ],
    },
    {
      id: 'full-text-tab',
      title: 'Full text tab — when you need line breaks',
      blocks: [
        {
          type: 'paragraph',
          text: 'To edit the whole document at once or split lines, open the **Full text** tab at the top. Right below the tab, a notice explains that changing the line count can shift later text down by one position. For dense documents, editing on the image is safer.',
        },
        {
          type: 'image',
          src: '/guide/overlay/06-full-text-tab.webp',
          alt: 'Full text tab — a notice visible saying later text can shift if the line count changes',
          caption: '**Full text** tab — the line-break caution notice is shown',
        },
        {
          type: 'list',
          items: [
            'For typos only, **Edit on image** keeps the original positions and is safer.',
            'To merge or split paragraphs, change the line count in **Full text** and check the notice.',
            'Whichever side you edit in, saving reflects it directly in the searchable PDF and the .txt save.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Compare important documents with the original before saving',
          text: 'Text recognition does not guarantee 100% accuracy. Compare contracts, receipts and work records once against the original before saving.',
        },
      ],
    },
    {
      id: 'more-guides',
      title: 'Guides worth reading next',
      blocks: [
        {
          type: 'paragraph',
          text: 'For the full sequence of turning a scanned PDF into a searchable PDF, see [How to turn a scanned PDF into a searchable, copyable PDF](/guide/scanned-pdf-to-searchable-pdf/); to choose between Free and Google API, see [Free basic OCR vs Google API high-quality OCR](/guide/free-vs-google-ocr/).',
        },
        {
          type: 'paragraph',
          text: 'Free basic recognition processes one page at a time in order, while Google API runs up to 5 pages at once. English is also recognized by default.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'How do Edit on image and the Full text tab differ?',
      answer:
        'In Edit on image, each line’s box is fixed to its original position, so fixing typos keeps positions intact. Full text lets you edit the whole document at once, but changing the line count can shift later text.',
    },
    {
      question: 'Where can I press Enter or add a line break?',
      answer: 'Edit on image has one box per line, so Enter and line breaks aren’t supported. To split lines, use the Full text tab.',
    },
    {
      question: 'How do I move a box on my phone?',
      answer: 'Press and hold the box for 0.8 seconds or more, then drag to move it. A short tap enters text editing rather than moving.',
    },
    {
      question: 'How do I move a box on a PC?',
      answer: 'Drag the 6-dot handle on the left of the selected box right away. Drag the bottom-right corner to resize it.',
    },
    {
      question: 'How are my edits saved?',
      answer: 'Pressing Save in the editor applies your edits to the page, and they go straight into the searchable PDF and the .txt save. Cancelling without saving keeps the original content.',
    },
    {
      question: 'Does the selection clear while I hold Show original?',
      answer: 'While you hold Show original, the selected box, control bar and cursor position stay. You can keep editing as soon as you let go.',
    },
  ],
};

export default overlayEditorArticle;
