import type { LandingContent } from '../../types';

/** `/en/pdf-ocr/` — free PDF OCR landing (English) */
export const pdfOcrLanding: LandingContent = {
  id: 'pdfOcr',
  metaTitle: 'Free PDF OCR – Korean PDF OCR, Save Searchable PDF | Oxstone PDF OCR',
  metaDescription:
    'Free PDF OCR that recognizes text in scanned PDFs and images and saves searchable PDFs and TXT. Korean PDF OCR runs right in your browser with no server upload, and misread lines are easy to fix right on the image.',
  badge: 'Free PDF OCR · No sign-in',
  h1: 'Free **PDF OCR** — in your browser, no server upload',
  intro:
    'Free PDF OCR that reads text from scanned PDFs and images and saves searchable PDFs and TXT. From Korean PDF OCR to Image → PDF conversion, everything runs in your browser with no server upload — and any misread text can be fixed directly on the image.',
  chips: ['No server upload', 'Overlay editing on the image', 'Automatic photo correction'],
  ctaPrimary: 'Start free PDF OCR',
  ctaNote: 'No sign-in or install · Files never leave your device',
  howToHeading: 'Free PDF OCR in 3 steps',
  howToIntro:
    'Pick a scanned PDF or image, choose how to recognize the text, and save a searchable PDF and TXT. Text recognition is optional, so you can also just merge PDFs.',
  steps: [
    {
      title: 'Attach PDF or images',
      text: 'Choose a scanned PDF or a PNG, JPG, or WEBP image, or capture a document with your camera and add it right away.',
    },
    {
      title: 'Recognize text',
      text: 'Free PDF OCR runs right in your browser without an API key; for handwriting or complex forms, use your own Google API key.',
    },
    {
      title: 'Save searchable PDF and TXT',
      text: 'Fix misread lines right on the image, then download a searchable, copyable PDF and a .txt file.',
    },
  ],
  screenshotsHeading: 'Fix the result right on the image',
  screenshots: [
    {
      src: '/guide/overlay/01-overlay-editor.webp',
      alt: 'Overlay editor on the image — white text boxes sitting over each line of the original image',
      caption: 'Opens at 400% zoom — tap the box of any line to edit it in place.',
    },
    {
      src: '/guide/overlay/02-select-controls.webp',
      alt: 'Editor screen with controls for text size, height, and delete on the selected box',
      caption: 'Move a box and adjust its size and text size (50–300%).',
    },
  ],
  factsHeading: 'Free PDF OCR in measured numbers',
  facts: [
    { label: 'Mixed Korean/English document, 5 lines', value: '5/5 lines matched · 918ms' },
    { label: 'First-run model download (4.8MB detection + Korean recognition)', value: 'about 17.4MB · 2,398ms' },
    { label: 'Automatic two-column reading order', value: '66 lines · 66 boxes' },
    { label: 'Free recognition languages', value: '40 languages (including Korean)' },
  ],
  factsNote: 'Measured in-house on 2027-01-02; results vary by device and network.',
  faqHeading: 'PDF OCR FAQ',
  faq: [
    {
      question: 'Is PDF OCR really free?',
      answer:
        'Yes. Free PDF OCR needs no API key, sign-in, or watermark, with no limit on file count or size. Conversion and free recognition are processed entirely in your browser, so no file is sent to a server. Only the Google API option for handwriting or large batches uses your own Google Cloud account — free up to 1,000 pages per month, then $1.50 per 1,000 pages.',
    },
    {
      question: 'Does it support Korean PDF OCR?',
      answer:
        'Yes. Choose Korean for free recognition and it reads Hangul print together with English letters. You pick one recognition language from a searchable combo box; if a document mixes languages, such as Korean and Japanese, we recommend the Google API option.',
    },
    {
      question: 'Which files can I use?',
      answer:
        'Scanned PDFs and PNG, JPG, and WEBP images are supported. Photos taken with the camera are corrected automatically for tilt, curve, fingers, and shadow before recognition. There is no limit on file count or size.',
    },
    {
      question: 'How long does free PDF OCR take?',
      answer:
        'A mixed Korean/English document of 5 lines was recognized in 918ms. On first run, downloading about 17.4MB (the 4.8MB detection model plus the Korean recognition model) took 2,398ms in total. Free recognition processes one page at a time, so a long document can take a few seconds or more per page.',
    },
    {
      question: 'How do I fix a misread line?',
      answer:
        'After recognition, open the overlay editor on the image, tap the box of a wrong line to edit the text, press and hold a box for 0.8 seconds to move it, and adjust its size and text size (50–300%). Hold “Show original” to compare with the original text; edits are carried into the searchable PDF and .txt exactly as you made them.',
    },
    {
      question: 'Does it recognize handwriting or complex tables?',
      answer:
        'Free recognition is focused on printed text, so handwriting and dense forms with tables or stamps are less accurate. For those, the Google API option recognizes both print and handwriting and detects the language automatically.',
    },
    {
      question: 'Does it read two-column pages in the right order?',
      answer:
        'Yes. It splits a two-column page automatically at the vertical gap, reads the left column top to bottom, then the right column. In our own test, a two-column notice of 66 lines was separated into 66 boxes.',
    },
  ],
  relatedHeading: 'Related guides',
  finalCtaHeading: 'Try free PDF OCR now',
  finalCtaText:
    'Files are processed only in your browser and never sent to a server. Start right away with no sign-in or install.',
  finalCtaButton: 'Start free PDF OCR',
};

export default pdfOcrLanding;
