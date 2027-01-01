import type { GuideArticle } from '../../types';

/** `/guide/handwriting-ocr-tips/` — Tips for photographing handwriting and printed pages so text is recognized well (en) */
export const handwritingArticle: GuideArticle = {
  id: 'handwriting',
  quickSummary: [
    'Handwriting recognition depends heavily on the light, angle and contrast of the photo.',
    'The basics: even light with no shadows, a straight overhead view, and framing that fills the page.',
    'Google API recognition is better for handwriting and pencil writing, and wrong lines can be fixed right on the image.',
    'Turn on capture correction (straighten · flatten curves · remove fingers · remove shadows) and a filter to boost text contrast before recognizing.',
  ],
  sections: [
    {
      id: 'photo-first',
      title: 'Half of recognition quality is decided in the photo',
      blocks: [
        {
          type: 'paragraph',
          text: 'Handwriting is harder to recognize than printed text. Everyone’s letters look different, people write joined or slanted, and strokes vary in thickness and darkness. So no matter how good the recognition method, it struggles on a blurry, tilted photo with heavy shadows.',
        },
        {
          type: 'paragraph',
          text: 'On the other hand, photos where the edges of letters stand out from the background, the lines are straight, and the paper lies flat give much more stable results. A few things to check before raising the camera make a difference on the same handwriting.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Which method is better for handwriting?',
          text: 'Free basic recognition is built mainly for printed text, so it rarely recognizes handwriting. For handwritten notes and memos, choose Google API (High quality). Google API is also much faster for the same number of pages.',
        },
      ],
    },
    {
      id: 'before-shot',
      title: '10 seconds of prep before you shoot',
      blocks: [
        {
          type: 'list',
          items: [
            '**Bright, even light**: shoot under a ceiling light or use soft window light. A single desk lamp from the side casts a deep shadow on the opposite side.',
            '**Paper flat**: press out creased or curled paper, and for a notebook gently press the page flat.',
            '**Paper that stands out from the background**: white paper on a dark desk, or a dark notebook on a light floor, makes edge detection easier.',
            '**Avoid glare**: coated paper and tablet screens reflect the light depending on angle. Shift the angle slightly to avoid reflections.',
            '**Keep fingers off the edges**: a finger over the text hides that part from recognition. Hold the edge of the paper, or let automatic removal handle fingers at the edges.',
            '**A dark writing tool**: use a black or blue pen or a dark pencil rather than a light pencil or pale highlighter.',
          ],
        },
        {
          type: 'paragraph',
          text: 'When shooting at night, turn on all the room lights and raise your phone’s screen brightness so framing is easier. When holding the paper down, put your fingers on the outer edge or the bottom margin, not over the text.',
        },
      ],
    },
    {
      id: 'angle-framing',
      title: 'Angle and framing: straight and large',
      blocks: [
        {
          type: 'paragraph',
          text: 'Hold the camera level above the document and shoot **straight down from above**. Tilt it and the top gets smaller while the text distorts in perspective, so lines look bent or letters look smeared.',
        },
        {
          type: 'paragraph',
          text: 'Frame the document so all four corners fit inside the on-screen guide. The Oxstone PDF OCR camera finds the four corners automatically and shows the capture area, and shoots automatically once the document is steady. When shooting by hand, pause briefly so the shot doesn’t shake as you press the shutter.',
        },
        {
          type: 'list',
          items: [
            '**Fill the screen with the page**: the smaller the letters appear, the harder recognition gets.',
            'Keep lines parallel to the screen’s horizontal edge: slanted text looks joined to the line above.',
            'Keep shadows off the text: check that your body or phone doesn’t cast a shadow on the paper.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Phone camera zoom tends to lower image quality, so move closer instead of zooming with your fingers. When shooting several pages, set the scan settings first so the same correction applies to every page and the results stay consistent.',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Photos added from files?',
          text: 'Camera shots get the automatic correction set in Scan settings, while files added from your device keep the original as is. For photos you already took, open Scan enhancement from the file list, apply straighten · shadows · filter, then recognize.',
        },
      ],
    },
    {
      id: 'lighting-contrast',
      title: 'Tuning shadows and contrast',
      blocks: [
        {
          type: 'paragraph',
          text: 'If the photo is a little dark or shadowed, correct it before recognition. In Scan enhancement you can turn on or off **Straighten**, **Flatten curves**, **Remove fingers automatically** and **Remove shadows**, and choose one of **Original · Color (recommended) · Gray · Black & white** in the filter row below.',
        },
        {
          type: 'list',
          items: [
            '**Remove shadows**: brightens dark shadows and uneven lighting into an even tone.',
            '**Color (recommended)**: keeps colored highlighter underlines and red writing.',
            '**Gray · Black & white**: for leaving only the text. Light pencil can vanish in black & white, so try gray first.',
            '**Flatten curves**: turn it on if the notebook was shot while curved. For flat paper it’s safer to leave it off.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'If the photo is too dark, retake it',
          text: 'Forcing a dark photo brighter smears the letters and makes recognition worse. Turning on a light or moving somewhere bright and retaking is far more accurate.',
        },
      ],
    },
    {
      id: 'check-edit',
      title: 'After recognition, check line by line and fix',
      blocks: [
        {
          type: 'paragraph',
          text: 'When recognition finishes, open the page and check the text. Choose the **Edit on image** tab in **View recognized text** and the full-screen editor opens at **4× (400%) by default**, with a text box over each recognized line on the original image. Tap the box of a wrong line to fix just that line — line positions stay exactly as in the original. Hold **Show original** to see the original letters and compare mistakes right away; use − · 400% · + to change magnification, and + Box · A−/A+ · trash to add and move boxes and adjust size and text size (on mobile, press and hold a box for 1 second to move it; press ? for the editor how-to).',
        },
        {
          type: 'paragraph',
          text: 'The parts handwriting gets wrong most often are numbers, names and similarly shaped letters. Look over easily confused characters like 0 and O or 1 and l, words with faint final strokes, and crossed-out spots, fix them and save. To touch up the whole content at once, edit in the **Full text** tab — though changing the line count can move text positions inside the PDF away from the original.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'One more check before saving',
          text: 'Your edits are reflected directly in the searchable PDF and .txt save. For important notes, compare with the original photo to confirm.',
        },
      ],
    },
    {
      id: 'settings-by-case',
      title: 'Recommended settings by situation',
      blocks: [
        {
          type: 'table',
          headers: ['Situation', 'Recommended', 'Why'],
          rows: [
            ['Neatly printed document', 'Free + Color', 'Works right away without an API key and suits small documents. (Free can take several seconds per page.)'],
            ['Handwritten notes · meeting minutes', 'Google API + Color', 'Strong on handwriting and automatic language detection, and much faster.'],
            ['Notes written in pencil', 'Google API + Gray', 'Keeps faint strokes better than black & white.'],
            ['Curved notebook · exercise book', 'Flatten curves + Straighten', 'Flattens bent lines.'],
            ['Dark, shadowed photo', 'Remove shadows + Color', 'Evens out text contrast.'],
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Does it really recognize handwriting?',
      answer:
        'Google API (High quality) supports handwriting recognition. Neat writing reads better; flowing cursive may have some mistakes, so fixing after recognition is recommended.',
    },
    {
      question: 'Does Free basic recognition work on handwriting too?',
      answer: 'Free basic is mainly for printed text, so it rarely recognizes handwriting. For handwriting, use Google API (High quality).',
    },
    {
      question: 'The photo is blurry — can it be saved?',
      answer:
        'Blurry letters can’t be fully rescued by enhancement after the fact. Retake it if you can; if not, apply Remove shadows and a filter, recognize, then fix the wrong lines by hand.',
    },
    {
      question: 'Can I recognize several pages at once?',
      answer:
        'Yes. Attach several pages and run text recognition once; they are recognized one after another (Free one page at a time in order, Google API up to 5 at once). You can select only failed items and retry. During Free recognition, leaving the screen or closing the tab may stop the work, so keep the screen on.',
    },
    {
      question: 'Are the photos I took saved?',
      answer:
        'No. Files and recognition results are handled only in browser memory and never sent to a server. They disappear when you close the tab, so save them as PDF or .txt on the Done screen.',
    },
    {
      question: 'Is highlighted or underlined text recognized too?',
      answer:
        'The letters themselves are recognized, but contrast can drop over highlighter color. Keep the filter on Color, recognize, then check the result for the underlined parts.',
    },
  ],
};

export default handwritingArticle;
