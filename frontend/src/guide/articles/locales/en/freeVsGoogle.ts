import type { GuideArticle } from '../../types';

/** `/guide/free-vs-google-ocr/` — Free basic OCR vs Google API high-quality OCR: which one when? (en) */
export const freeVsGoogleArticle: GuideArticle = {
  id: 'freeVsGoogle',
  quickSummary: [
    'Free basic processes in your browser without an API key; Google API is more accurate for printed text and handwriting with automatic language detection.',
    'Free basic uses AI in your browser to read printed text and you pick one language from the searchable combo (English is also recognized by default). Google API is free up to 1,000 pages a month (billing account required).',
    'Handwriting is rarely recognized by Free basic, and Google API is incomparably faster.',
    'With Free basic your files never leave the browser; with Google API only the pages you run are sent directly to Google Cloud Vision.',
  ],
  sections: [
    {
      id: 'two-engines',
      title: 'Two recognition methods at a glance',
      blocks: [
        {
          type: 'paragraph',
          text: 'The text recognition screen of Oxstone PDF OCR has two cards, each with a one-line recommendation for **when it fits**. **Free (Basic quality)** runs right in your browser without an API key, and **Google API (High quality)** uses your own Google Cloud Vision API key to recognize printed text and handwriting. Both lead to a searchable PDF or a .txt save.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Pick at a glance',
          text: 'Clear printed text · short documents · no API key, right away → **Free (Basic quality)** / Handwriting · forms with tables or stamps · large batches → **Google API (High quality)**. Google API also handles the same document much faster.',
        },
        {
          type: 'paragraph',
          text: 'Neither side is always better. What works best depends on how the document looks and what you have ready, so use the comparison table and the situation-by-situation guidance below to choose.',
        },
      ],
    },
    {
      id: 'comparison',
      title: 'Comparison: cost · setup · accuracy · speed · privacy',
      blocks: [
        {
          type: 'table',
          headers: ['Item', 'Free (Basic quality)', 'Google API (High quality)'],
          rows: [
            ['Cost', 'Completely free', 'Free up to 1,000 pages a month, then about $1.50 per 1,000 pages'],
            ['Setup', 'None (no sign-in or API key)', 'Google Cloud API key + linked billing account (card)'],
            ['Processing location', 'Inside your browser', 'Sent directly from your browser to Google Cloud Vision'],
            [
              'Language',
              'Pick one language in the searchable combo (e.g., Korean, Spanish) — if a document mixes languages, use Google API',
              'Detects the language of printed text and handwriting automatically',
            ],
            ['Good for', 'Clear printed text · short documents', 'Handwriting, forms with tables or stamps, mixed-language documents, large batches'],
            ['Speed', 'Downloads the recognition model once on first use, then processes one page at a time on your device — may take several seconds per page', 'Requests up to 5 pages at once in parallel — much faster than Free'],
            ['Key storage', 'Not applicable', 'Temporary (not saved, tab memory) or the app-only folder in your Google Drive'],
          ],
        },
        {
          type: 'paragraph',
          text: 'Google API’s free tier and pricing may change under Google Cloud policy. Setting a budget alert in the Google Cloud console before you start is a good way to avoid surprise charges.',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Linking a card is required, but within the free tier you won’t be billed',
          text: 'Google Cloud asks for a linked billing account even if you only use the free tier. Even with a card registered, there is no charge within the first 1,000 pages each month, and a $300 free trial for 90 days is included. We recommend setting a budget alert.',
        },
      ],
    },
    {
      id: 'when-free',
      title: 'When Free basic is the better choice',
      blocks: [
        {
          type: 'list',
          items: [
            '**Clearly printed documents**: printed receipts, notices, scanned contracts — clean backgrounds and consistent fonts.',
            '**When you don’t want files leaving your device**: with Free basic, images and recognition results are processed only inside your browser and never sent out.',
            '**Before you have an API key**: see results immediately with no billing account or key setup.',
            '**Small volumes**: for a one- or two-page document, browser processing alone is often enough.',
            '**When your connection is unstable**: once the recognition model has been downloaded, recognition continues with the model stored on your device.',
          ],
        },
        {
          type: 'paragraph',
          text: 'With Free basic, choose the language printed on the document accurately. If it’s a Korean document and you pick a different language, almost nothing will be recognized. The app language and the recognition language are chosen separately, so pick based on the document language. You choose one language from **a single searchable combo box**, and at first it defaults to the language matching the site language. The model for the chosen language also recognizes English by default. **If one document mixes several languages (e.g., Korean + Japanese), use Google API (High quality)**.',
        },
        {
          type: 'list',
          items: [
            '**The first time needs some preparation**: while the recognition model for the chosen language downloads, the actual size and progress appear in a banner at the top of the screen. After that it starts right away using the stored model.',
            '**Don’t leave the screen while recognizing**: switching to another app or closing the tab can stop recognition, so a stay-on-screen banner is shown throughout the run.',
            '**You can stop if it takes long**: press the stop button next to the progress summary at the top (also on the bottom bar on mobile) to stop immediately. Pages already recognized and scanned images stay as they are; remaining pages return to waiting and you can re-run them with another method such as Google API via Change method.',
            '**Multiple pages are processed in order**: Free basic recognizes one page at a time in sequence, preparing the recognition tool once and reusing it for the remaining pages.',
            '**Retry only the failed items**: if some pages fail, select just the failed items and run them again.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'What Free basic struggles with',
          text: 'Handwriting is rarely recognized by Free basic. Complex forms with tables, stamps or logos, or blurry scans also lose accuracy, and with many pages it takes far longer than Google API. Choose Google API for these documents.',
        },
      ],
    },
    {
      id: 'when-google',
      title: 'When Google API is clearly better',
      blocks: [
        {
          type: 'list',
          items: [
            '**Handwritten notes · meeting minutes**: flowing cursive is hard, but neat handwriting is read by the handwriting recognition feature.',
            '**Forms with tables, stamps or logos**: it keeps the layout of text steadier in documents where cells and text are mixed.',
            '**Old scans with uneven quality**: it reads relatively well even when blurry and dark areas are mixed.',
            '**Mixed-language material**: language is detected automatically, so documents mixing Korean and English need no extra setup.',
            '**Large batches · when you need speed**: it sends several pages at once in parallel, a big difference in perceived speed compared with Free basic.',
            '**Work where accuracy matters**: contracts, reports and records where you want fewer typos.',
          ],
        },
        {
          type: 'paragraph',
          text: 'The free tier of 1,000 pages a month is enough for most individual users. Charges apply only when you go over, and budget alerts let you know before that. If you don’t like the result, change the method on the text recognition screen and run again to refresh it.',
        },
      ],
    },
    {
      id: 'edit-result',
      title: 'Fix results right on the image — using the overlay editor',
      blocks: [
        {
          type: 'paragraph',
          text: 'With either method, when recognition finishes you can fix the result right away in the page’s **View recognized text** → **Edit on image** tab. Each recognized line has a text box over the original image, and tapping a box lets you edit the text in place.',
        },
        {
          type: 'list',
          items: [
            '**Full screen · 4× zoom by default**: even dense documents open zoomed so line boxes show at real line height, and − · 400% · + switches the magnification (100 · 150 · 200 · 300 · 400%). **Two-finger pinch zoom** adjusts continuously from 100% to 400%, and while zoomed you drag to pan.',
            '**Edit text**: tap a text box to edit one line right there. **Enter and line breaks are not supported** — to split lines, use the Full text tab.',
            '**Show original**: only **while you hold the button** do the boxes fade so you can compare the original letters. Release and it returns to normal, with the control bar and edit position unchanged.',
            '**Deselect**: tap an **empty spot outside the boxes** to clear the selection.',
            '**Add / delete a box**: **+ Box** adds a new text box in the center of the current view, and the **trash** button deletes the selected box.',
            '**Move**: **press and hold a box for 1 second, then drag** (mobile · 0.8 seconds in practice), or drag the **6-dot handle** on the left of a selected box right away (PC). Press-and-hold does not bring up the phone’s long-press menu (Select all).',
            '**Resize**: drag the **bottom-right corner** of the selected box to change its size.',
            '**Text size (A− · A+)**: adjusting text size in 0.1 steps **scales the box height by the same ratio and keeps the vertical center fixed**.',
            '**See the how-to again**: press **?** to review tapping a box · moving · resizing and text size · adding and deleting boxes · comparing with the original.',
            '**Full text tab**: use it to edit the whole document at once. Changing the line count can shift later text, so a notice is shown; for dense documents, editing on the image is safer.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Your edits are saved as they are',
          text: 'What you fix on the image is reflected directly in the searchable PDF and .txt save.',
        },
      ],
    },
    {
      id: 'privacy',
      title: 'Privacy — what’s different',
      blocks: [
        {
          type: 'paragraph',
          text: '**Free basic** processes images and results only inside your browser. Nothing is sent to a server or an external service. It’s the safest choice for sensitive documents.',
        },
        {
          type: 'paragraph',
          text: '**Google API** sends only the page images you run directly to Google Cloud Vision with your API key, and only when you run text recognition. Oxstone PDF OCR servers never receive those requests or images. Handling of the transmitted images follows Google Cloud’s privacy policy.',
        },
        {
          type: 'list',
          items: [
            '**API key storage**: with the default Temporary (not saved), the key lives only in tab memory and disappears when the tab closes. With Google Drive, it is stored only in the app-only folder of your Drive and can be loaded on other devices.',
            '**No server storage**: keys, files and recognition results are never stored on a server.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Double-check sensitive documents',
          text: 'For documents you can’t send outside — company secrets or personal information — it’s safer to use Free basic or skip text recognition.',
        },
      ],
    },
    {
      id: 'recommended-flow',
      title: 'Recommended order for first-time users',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Try Free basic first',
              text: 'Attach a document, choose **Free (Basic quality)** in text recognition and run. Match just one language in the combo to the document. For mixed-language documents, choose Google API.',
            },
            {
              title: 'Check the result',
              text: 'In the page’s text view, see how many letters are wrong. If there are only a few spots, fix them with Edit on image and you’re done.',
            },
            {
              title: 'If there are many mistakes, Google API',
              text: 'If it’s handwritten or many parts are wrong, choose **Google API (High quality)** in Change method and run again.',
            },
            {
              title: 'No API key yet?',
              text: 'Follow the [API key setup guide](/guide/api-key/) in 5 steps and you can create a key in 5–10 minutes.',
            },
            {
              title: 'Save',
              text: 'After checking the result, download it as a searchable PDF or save it as .txt.',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'You can also mix the two methods',
          text: 'A task uses one method, but splitting work by document lets you process easy documents with Free basic and hard ones with Google API.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Is Free basic really free?',
      answer:
        'Yes. Free basic recognition runs in your browser, so there are no usage fees. You only need an internet connection the first time the recognition model downloads.',
    },
    {
      question: 'Does Free basic recognize handwriting too?',
      answer:
        'Free basic is mostly for printed text, so handwriting is rarely recognized. For handwritten notes and meeting minutes, choose Google API (High quality).',
    },
    {
      question: 'Which languages can I choose in Free basic?',
      answer:
        'Free basic lets you pick one language in the searchable combo box. You can search by name or code (e.g., spa, 日本語, French), and it supports more than 40 languages including Korean, English, Spanish, Japanese, Chinese, Russian and Vietnamese. If one document mixes languages, use Google API.',
    },
    {
      question: 'Why is Free basic slower than Google API?',
      answer:
        'Because Free basic computes on your device, while Google API splits several pages across Google’s servers in parallel. Free basic can take several seconds per page, and leaving the screen or closing the tab during recognition may stop it.',
    },
    {
      question: 'Does Google API really require a card?',
      answer:
        'Google Cloud requires a linked billing account even if you only use the free tier. Even with a card registered, there is no charge for the first 1,000 pages each month, and a budget alert lets you use it with peace of mind.',
    },
    {
      question: 'Can I mix the two methods?',
      answer: 'A single task uses only one method. Splitting work by document gives you the effect of mixing them.',
    },
    {
      question: 'What if I don’t have an API key?',
      answer: 'Use Free basic recognition, or skip text recognition and save an image-only PDF.',
    },
    {
      question: 'The result got worse than before.',
      answer: 'Change the method and run again to refresh the result. On the text recognition screen, select a method and run it again.',
    },
  ],
};

export default freeVsGoogleArticle;
