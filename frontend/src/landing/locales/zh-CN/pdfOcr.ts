import type { LandingContent } from '../../types';

/** `/zh-cn/pdf-ocr/` — 免费 PDF OCR 转换落地页（简体中文） */
export const pdfOcrLanding: LandingContent = {
  id: 'pdfOcr',
  metaTitle: '免费 PDF OCR – 韩文 PDF OCR、保存可搜索 PDF | Oxstone PDF OCR',
  metaDescription:
    '免费 PDF OCR，识别扫描 PDF 和图片中的文字并保存为可搜索的 PDF 与 TXT。韩文 PDF OCR 同样不上传服务器，直接在浏览器内完成，识别错误的文字可在图片上直接修改。',
  badge: '免费 PDF OCR · 无需登录',
  h1: '免费 **PDF OCR** 转换，不上传服务器，在浏览器内完成',
  intro:
    '识别扫描 PDF 和图片中的文字，保存为可搜索的 PDF 与 TXT 的免费 PDF OCR 工具。从韩文 PDF OCR 到图片 → PDF 转换，全程在浏览器内完成，无需将文件上传到服务器；识别错误的文字可在图片上直接修改。',
  chips: ['不上传服务器', '在图片上叠加编辑', '拍摄自动矫正'],
  ctaPrimary: '开始免费 PDF OCR',
  ctaNote: '无需登录或安装 · 文件不会离开你的设备',
  howToHeading: '免费 PDF OCR 转换，三步完成',
  howToIntro:
    '选择扫描 PDF 或图片，选择识别方式，然后保存为可搜索的 PDF 和 TXT。文字识别是可选的，也可以只合并 PDF。',
  steps: [
    {
      title: '添加 PDF 或图片',
      text: '选择扫描 PDF 或 PNG、JPG、WEBP 图片，或用摄像头拍摄文档后直接添加。',
    },
    {
      title: '文字识别',
      text: '免费 PDF OCR 无需 API 密钥，直接在浏览器内运行；手写或复杂表格可用自己的 Google API 密钥识别。',
    },
    {
      title: '保存可搜索 PDF 与 TXT',
      text: '在图片上修正识别错误的行，然后下载可搜索、可复制的 PDF 和 .txt 文件。',
    },
  ],
  screenshotsHeading: '识别结果可在图片上直接修改',
  screenshots: [
    {
      src: '/guide/overlay/01-overlay-editor.webp',
      alt: '图片上的叠加编辑器 — 原图每一行文字上都覆盖着白色文本框的界面',
      caption: '默认 400% 缩放 — 点击每行对应的文本框即可就地修改。',
    },
    {
      src: '/guide/overlay/02-select-controls.webp',
      alt: '显示所选文本框字号、高度和删除控制条的编辑界面',
      caption: '移动文本框，调整大小和字号（50~300%）。',
    },
  ],
  factsHeading: '用实测数据看免费 PDF OCR',
  facts: [
    { label: '韩英混排 5 行文档识别', value: '5/5 行一致 · 918ms' },
    { label: '首次运行模型下载（检测 4.8MB + 韩文识别）', value: '约 17.4MB · 2,398ms' },
    { label: '双栏文档自动分栏', value: '66 行 · 66 个文本框' },
    { label: '免费识别语言', value: '40 种语言（含韩语）' },
  ],
  factsNote: '2027-01-02 自行实测，可能因设备和网络而异。',
  faqHeading: 'PDF OCR 常见问题',
  faq: [
    {
      question: 'PDF OCR 转换真的免费吗？',
      answer:
        '是的。免费 PDF OCR 无需 API 密钥、登录或水印，也不限制文件数量和大小。转换与免费识别全部在浏览器内完成，文件不会上传到服务器。只有用于手写或大批量文档的 Google API 方式使用你自己的 Google Cloud 账户：每月 1,000 页以内免费，之后每 1,000 页 $1.50。',
    },
    {
      question: '支持韩文 PDF OCR 吗？',
      answer:
        '支持。免费识别中选择韩语后，会同时读取韩文印刷体和英文字母。识别语言在可搜索的下拉框中单选；如果文档混有多种语言（如韩语和日语），建议使用 Google API 方式。',
    },
    {
      question: '可以添加哪些文件？',
      answer:
        '支持扫描 PDF 以及 PNG、JPG、WEBP 图片；用摄像头拍摄的文档会先自动矫正倾斜、曲面、手指和阴影，再进行识别。文件数量和大小没有限制。',
    },
    {
      question: '免费 PDF OCR 需要多长时间？',
      answer:
        '韩英混排的 5 行文档用韩英识别模型读取耗时 918ms；首次运行时下载检测模型 4.8MB 和韩文识别模型合计约 17.4MB，包含下载共 2,398ms。免费识别逐页顺序处理，页数较多的文档每页可能需要数秒以上。',
    },
    {
      question: '识别错误的文字怎么修改？',
      answer:
        '识别完成后，在图片上的叠加编辑器中点击错误行的文本框即可修改文字，长按文本框 0.8 秒可移动，也能调整大小和字号（50~300%）。按住“查看原文”可与原文字对比，修改内容会原样写入可搜索 PDF 和 .txt。',
    },
    {
      question: '手写或复杂表格也能识别吗？',
      answer:
        '免费识别以印刷体为主，手写以及含表格、印章的复杂表格准确度会下降。这类文档使用 Google API 方式可以同时识别印刷体和手写，并自动检测语言。',
    },
    {
      question: '双栏文档也能按顺序读取吗？',
      answer:
        '可以。会以纵向空白为界自动拆分双栏文档，先从上到下读完左栏，再读右栏。实测中将 66 行的双栏通知拆分成了 66 个文本框。',
    },
  ],
  relatedHeading: '相关指南',
  finalCtaHeading: '现在免费试用 PDF OCR',
  finalCtaText: '文件只在浏览器内处理，不会发送到服务器。无需登录或安装，立即开始。',
  finalCtaButton: '开始免费 PDF OCR',
};

export default pdfOcrLanding;
