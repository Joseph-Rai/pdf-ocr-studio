import type { LandingContent } from '../../types';

/** `/es/doc-scanner/` — landing de corrección de escaneos de libros y documentos (español) */
export const docScannerLanding: LandingContent = {
  id: 'docScanner',
  metaTitle: 'Escáner de documentos – Enderezar libros, quitar dedos y sombras, gratis | Oxstone PDF OCR',
  metaDescription:
    'Escáner de documentos gratuito que endereza páginas curvas de libros, quita los dedos del borde automáticamente y unifica las sombras. Captura y corrige en tu navegador, guarda en JPG o PNG y continúa a PDF o reconocimiento de texto.',
  badge: 'Escáner de documentos gratis · Sin registro',
  h1: 'Escanea libros y documentos con **curvas y dedos** corregidos automáticamente',
  intro:
    'Apunta la cámara a un documento o a un libro y detecta las cuatro esquinas automáticamente; luego endereza páginas curvas, quita dedos, corrige sombras y aplica uno de cuatro filtros: un escáner de documentos gratis. Guarda las páginas corregidas en JPG o PNG o continúa a PDF y reconocimiento de texto. Los archivos no se envían al servidor.',
  chips: ['Detección automática de bordes', 'Enderezar curvas', 'Quitar dedos automáticamente', 'Quitar sombras'],
  ctaPrimary: 'Empezar a escanear con la cámara',
  ctaNote: 'Sin registro ni instalación · Los archivos no salen de tu dispositivo',
  howToHeading: 'Corrección de escaneos en 3 pasos',
  howToIntro:
    'Toma una foto de un documento o de una página de libro con la cámara, revisa las cuatro esquinas detectadas y las opciones de corrección, y guarda la imagen.',
  steps: [
    {
      title: 'Capturar o adjuntar',
      text: 'Al abrir la cámara se marcan las cuatro esquinas del documento en tiempo real. Si activas Captura automática, dispara cuando la página se mantiene estable 2 segundos; con poca luz aparece un aviso.',
    },
    {
      title: 'Corrección automática',
      text: 'Aplica Enderezar, Enderezar curvas, Quitar dedos automáticamente, Quitar sombras y uno de cuatro filtros. Si hace falta, reajusta las esquinas o pinta con el pincel.',
    },
    {
      title: 'Guardar imágenes o convertir a PDF',
      text: 'Guarda las páginas corregidas en JPG o PNG, une varias en un PDF y continúa al reconocimiento de texto para obtener un PDF con texto buscable y TXT.',
    },
  ],
  screenshotsHeading: '',
  screenshots: [],
  factsHeading: 'Corrección de escaneos en cifras medidas',
  facts: [
    { label: 'Modelo de detección de bordes', value: '4.8MB' },
    { label: 'Modelo para enderezar curvas (solo al activarlo)', value: '31.7MB' },
    { label: 'Modelo para quitar dedos (primer uso)', value: '36.9MB' },
    { label: 'Tiempo estable para captura automática', value: '2 segundos' },
    { label: 'Lado largo de la imagen guardada (A4)', value: '2400px' },
    { label: 'Opciones · filtros', value: '4 opciones · 4 filtros' },
  ],
  factsNote: 'El tiempo de procesamiento varía según el dispositivo y la foto.',
  faqHeading: 'Preguntas frecuentes sobre la corrección de escaneos',
  faq: [
    {
      question: '¿Cuándo se usa Enderezar curvas?',
      answer:
        'Actívalo cuando las líneas de texto se ven arqueadas, como en una página de libro curvada. En impresos planos el efecto es pequeño y tarda más, por eso está desactivado por defecto; se recomienda activarlo solo en páginas curvas como los libros.',
    },
    {
      question: '¿Puedo quitar un dedo que salió en la foto?',
      answer:
        'Sí. Un dedo en el borde de la página se detecta y se quita automáticamente, y viene activado por defecto. Lo que no detecte se puede pintar con el pincel.',
    },
    {
      question: '¿También se quita la sombra del lomo del libro?',
      answer:
        'Sí. Con Quitar sombras activado, las zonas oscuras por el lomo o la luz se unifican en un fondo claro y uniforme.',
    },
    {
      question: '¿Los modelos de corrección ocupan mucho?',
      answer:
        'Los modelos de detección de bordes (4.8MB), enderezar curvas (31.7MB) y quitar dedos (36.9MB) se descargan solo al usarse y se guardan en el dispositivo. Una vez descargados, se aplican al instante la próxima vez.',
    },
    {
      question: '¿Las imágenes capturadas se suben a un servidor?',
      answer:
        'No. La captura con cámara, la corrección y el guardado se procesan en tu navegador, así que los archivos no se envían al servidor.',
    },
    {
      question: '¿Puedo pasar las imágenes corregidas a PDF o a texto reconocido?',
      answer:
        'Sí. Guarda las páginas en JPG o PNG o únelas en un PDF, y luego usa el reconocimiento de texto gratis para crear un PDF con texto buscable y TXT.',
    },
    {
      question: '¿Cómo se activa la captura automática?',
      answer:
        'Activa el interruptor Captura automática en la pantalla de la cámara y se dispara cuando las cuatro esquinas se mantienen estables 2 segundos. Viene desactivada por defecto y siempre puedes tomar la foto con el botón del obturador.',
    },
    {
      question: '¿El escáner de documentos es realmente gratis?',
      answer:
        'Sí. Escanear y corregir documentos es gratis, sin límite de número ni de tamaño, sin marca de agua y sin registro.',
    },
  ],
  relatedHeading: 'Guías relacionadas',
  finalCtaHeading: 'Escanea un documento con la cámara ahora',
  finalCtaText:
    'Los archivos se procesan solo en tu navegador y no se envían a ningún servidor. Empieza sin registro ni instalación.',
  finalCtaButton: 'Empezar a escanear con la cámara',
};

export default docScannerLanding;
