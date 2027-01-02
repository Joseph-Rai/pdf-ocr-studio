import type { LandingContent } from '../../types';

/** `/zh-cn/doc-scanner/` — 书籍·文档扫描矫正落地页（简体中文） */
export const docScannerLanding: LandingContent = {
  id: 'docScanner',
  metaTitle: '文档扫描矫正 – 书籍曲面展平、自动去手指、去阴影，免费 | Oxstone PDF OCR',
  metaDescription:
    '弯曲的书页用曲面展平，边缘的手指自动去除，书脊阴影用去阴影整理干净的免费文档扫描器。在浏览器内直接用摄像头拍摄并矫正，保存为 JPG、PNG，还能继续转为 PDF 或文字识别。',
  badge: '免费文档扫描器 · 无需登录',
  h1: '书籍、文档扫描，连**曲面展平、手指去除**都自动矫正',
  intro:
    '用摄像头对准文档或书籍，会自动捕捉四个角，并一次完成曲面展平、自动去除手指、去除阴影和 4 种滤镜的免费文档扫描器。矫正后的图片可直接保存为 JPG、PNG，也可继续转为 PDF 或文字识别。文件不会上传到服务器。',
  chips: ['自动检测文档边框', '曲面展平', '自动去除手指', '去除阴影'],
  ctaPrimary: '用摄像头开始扫描',
  ctaNote: '无需登录或安装 · 文件不会离开你的设备',
  howToHeading: '书籍、文档扫描矫正，三步完成',
  howToIntro: '用摄像头拍摄文档或书页，确认自动捕捉的四个角和矫正选项，然后保存为图片。',
  steps: [
    {
      title: '拍摄、添加',
      text: '打开摄像头即可实时标出文档四个角。开启自动拍摄后，文档稳定 2 秒会自动拍摄；光线较暗时会显示低光提示。',
    },
    {
      title: '自动矫正',
      text: '应用倾斜校正、曲面展平、自动去除手指、去除阴影和 4 种滤镜；需要时可用重新调整角和画笔手动修补。',
    },
    {
      title: '保存图片、转为 PDF',
      text: '把矫正后的页面保存为 JPG、PNG，或将多页合并为一个 PDF，再继续做文字识别，生成可搜索 PDF 和 TXT。',
    },
  ],
  screenshotsHeading: '',
  screenshots: [],
  factsHeading: '用实测数据看文档扫描矫正',
  facts: [
    { label: '文档边框检测模型', value: '4.8MB' },
    { label: '曲面展平模型（开启时才下载）', value: '31.7MB' },
    { label: '自动去除手指模型（首次使用）', value: '36.9MB' },
    { label: '自动拍摄稳定时间', value: '2 秒' },
    { label: '保存图片长边（A4 基准）', value: '2400px' },
    { label: '矫正选项 · 滤镜', value: '4 项 · 4 种' },
  ],
  factsNote: '处理时间因设备和照片而异。',
  faqHeading: '文档扫描矫正常见问题',
  faq: [
    {
      question: '曲面展平什么时候用？',
      answer:
        '书页弯曲、文字行看起来呈弧形时开启。平整的印刷品效果有限且处理更慢，所以默认关闭；建议只在弯曲的书页上开启。',
    },
    {
      question: '拍到的手指能去掉吗？',
      answer: '可以。页面边缘的手指会被自动检测并去除，默认开启。没有自动检测到的部分，可以用画笔手动涂抹去除。',
    },
    {
      question: '书脊处的阴影也能去掉吗？',
      answer: '可以。开启去除阴影后，书脊或灯光造成的暗影会被整理成明亮均匀的背景。',
    },
    {
      question: '扫描矫正模型体积大吗？',
      answer:
        '文档边框检测 4.8MB、曲面展平 31.7MB、自动去除手指 36.9MB 的模型只在使用时下载并保存在设备上。下载一次后，下次直接应用。',
    },
    {
      question: '拍摄的图片会上传到服务器吗？',
      answer: '不会。摄像头拍摄、矫正和保存全部在浏览器内处理，文件不会发送到服务器。',
    },
    {
      question: '矫正后的图片也能转 PDF 或文字识别吗？',
      answer:
        '可以。矫正后的页面可保存为 JPG、PNG，或多页合并为 PDF，再使用免费文字识别生成可搜索 PDF 和 TXT。',
    },
    {
      question: '怎么开启自动拍摄？',
      answer:
        '打开摄像头界面的自动拍摄开关后，文档四个角稳定 2 秒会自动拍摄。默认关闭，也可以随时按快门按钮手动拍摄。',
    },
    {
      question: '文档扫描也真的免费吗？',
      answer: '是的。文档扫描和矫正免费，不限制文件数量或大小，没有水印，也无需登录。',
    },
  ],
  relatedHeading: '相关指南',
  finalCtaHeading: '现在就用摄像头扫描文档',
  finalCtaText: '文件只在浏览器内处理，不会发送到服务器。无需登录或安装，立即开始。',
  finalCtaButton: '用摄像头开始扫描',
};

export default docScannerLanding;
