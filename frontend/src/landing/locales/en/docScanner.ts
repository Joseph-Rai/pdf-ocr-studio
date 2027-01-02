import type { LandingContent } from '../../types';

/** `/en/doc-scanner/` — book & document scan correction landing (English) */
export const docScannerLanding: LandingContent = {
  id: 'docScanner',
  metaTitle: 'Document Scanner – Book Scan Curve Flattening, Finger Removal, Shadow Fix, Free | Oxstone PDF OCR',
  metaDescription:
    'A free document scanner that flattens curved book pages, removes fingers at the edge automatically, and evens out shadows. Capture and correct right in your browser, save as JPG or PNG, and continue to PDF or text recognition.',
  badge: 'Free document scanner · No sign-in',
  h1: 'Book and document scans, **curved pages and fingers** corrected automatically',
  intro:
    'Point your camera at a document or book and it finds the four corners automatically, then straightens curved pages, removes fingers, fixes shadows, and applies one of four filters — a free document scanner. Save the corrected pages as JPG or PNG, or continue to PDF and text recognition. Files never leave your device.',
  chips: ['Automatic edge detection', 'Curve flattening', 'Automatic finger removal', 'Shadow fix'],
  ctaPrimary: 'Start scanning with the camera',
  ctaNote: 'No sign-in or install · Files never leave your device',
  howToHeading: 'Book and document scan correction in 3 steps',
  howToIntro:
    'Capture a document or book page with the camera, check the corners found automatically and the correction options, then save the image.',
  steps: [
    {
      title: 'Capture or attach',
      text: 'Open the camera and it outlines the four corners of the document in real time. Turn on auto capture to shoot when the page holds steady for 2 seconds; a low-light hint appears when the room is dark.',
    },
    {
      title: 'Automatic correction',
      text: 'Apply tilt correction, curve flattening, automatic finger removal, shadow removal, and one of four filters. If needed, re-adjust the corners or paint with the brush.',
    },
    {
      title: 'Save images or convert to PDF',
      text: 'Save corrected pages as JPG or PNG, or merge several pages into one PDF, then continue to text recognition for searchable PDF and TXT.',
    },
  ],
  screenshotsHeading: '',
  screenshots: [],
  factsHeading: 'Document scan correction in measured numbers',
  facts: [
    { label: 'Document edge detection model', value: '4.8MB' },
    { label: 'Curve flattening model (only when turned on)', value: '31.7MB' },
    { label: 'Automatic finger removal model (first use)', value: '36.9MB' },
    { label: 'Auto capture hold time', value: '2 seconds' },
    { label: 'Saved image long side (A4)', value: '2400px' },
    { label: 'Correction options · filters', value: '4 options · 4 filters' },
  ],
  factsNote: 'Processing time varies by device and photo.',
  faqHeading: 'Document scan correction FAQ',
  faq: [
    {
      question: 'When should I use curve flattening?',
      answer:
        'Turn it on when the lines of text look bowed, as on a curved book page. On flat printed pages the benefit is small and processing takes longer, so it is off by default — we recommend turning it on only for curved pages like books.',
    },
    {
      question: 'Can I remove a finger that got into the shot?',
      answer:
        'Yes. A finger along the edge of the page is detected and removed automatically, and this is on by default. Any area it misses can be painted over with the brush.',
    },
    {
      question: 'Does it remove the shadow near the book spine?',
      answer:
        'Yes. Turning on shadow removal evens out dark areas caused by the book spine or lighting into a bright, uniform background.',
    },
    {
      question: 'Are the scan correction models large?',
      answer:
        'The document edge detection (4.8MB), curve flattening (31.7MB), and automatic finger removal (36.9MB) models are downloaded only when used and stored on your device. Once downloaded, they apply right away next time.',
    },
    {
      question: 'Are captured images uploaded to a server?',
      answer:
        'No. Camera capture, correction, and saving all run inside your browser, so files are never sent to a server.',
    },
    {
      question: 'Can I turn corrected images into a PDF or recognized text?',
      answer:
        'Yes. Save corrected pages as JPG or PNG, or merge several pages into a PDF, then use free text recognition to create a searchable PDF and TXT.',
    },
    {
      question: 'How do I turn on auto capture?',
      answer:
        'Turn on the Auto capture switch on the camera screen and the shutter fires when the four corners hold steady for 2 seconds. It is off by default, and you can always take a photo with the shutter button.',
    },
    {
      question: 'Is the document scanner really free?',
      answer:
        'Yes. Document scanning and correction are free, with no limit on file count or size, no watermark, and no sign-in.',
    },
  ],
  relatedHeading: 'Related guides',
  finalCtaHeading: 'Scan a document with your camera now',
  finalCtaText:
    'Files are processed only in your browser and never uploaded to a server. Start right away with no sign-in or install.',
  finalCtaButton: 'Start scanning with the camera',
};

export default docScannerLanding;
