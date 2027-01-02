import type { LandingContent } from '../../types';

/** `/es/pdf-ocr/` — landing de PDF OCR gratis (español) */
export const pdfOcrLanding: LandingContent = {
  id: 'pdfOcr',
  metaTitle: 'PDF OCR gratis – OCR de PDF en coreano, guardar PDF con texto buscable | Oxstone PDF OCR',
  metaDescription:
    'PDF OCR gratis que reconoce el texto de PDF escaneados e imágenes y guarda PDF con texto buscable y TXT. El OCR de PDF en coreano funciona en tu navegador sin enviar archivos al servidor y las líneas mal leídas se corrigen directamente sobre la imagen.',
  badge: 'PDF OCR gratis · Sin registro',
  h1: '**PDF OCR** gratis, en tu navegador y sin enviar archivos al servidor',
  intro:
    'PDF OCR gratuito que reconoce el texto de PDF escaneados e imágenes y lo guarda como PDF con texto buscable y TXT. Del OCR de PDF en coreano a la conversión de imagen → PDF, todo se procesa en tu navegador sin enviar archivos al servidor, y el texto mal leído se corrige directamente sobre la imagen.',
  chips: ['Sin enviar archivos al servidor', 'Edición superpuesta sobre la imagen', 'Corrección automática de fotos'],
  ctaPrimary: 'Empezar PDF OCR gratis',
  ctaNote: 'Sin registro ni instalación · Los archivos no salen de tu dispositivo',
  howToHeading: 'PDF OCR gratis en 3 pasos',
  howToIntro:
    'Elige un PDF escaneado o una imagen, selecciona cómo reconocer el texto y guarda un PDF con texto buscable y TXT. El reconocimiento es opcional, así que también puedes solo unir PDF.',
  steps: [
    {
      title: 'Adjunta el PDF o las imágenes',
      text: 'Elige un PDF escaneado o una imagen PNG, JPG o WEBP, o haz una foto del documento con la cámara y añádela al instante.',
    },
    {
      title: 'Reconocer texto',
      text: 'El PDF OCR gratis funciona en tu navegador sin clave de API; para letra manuscrita o formularios complejos, usa tu propia clave de Google API.',
    },
    {
      title: 'Guardar PDF con texto buscable y TXT',
      text: 'Corrige las líneas mal leídas sobre la imagen y descarga un PDF que se puede buscar y copiar y un archivo .txt.',
    },
  ],
  screenshotsHeading: 'Corrige el resultado directamente sobre la imagen',
  screenshots: [
    {
      src: '/guide/overlay/01-overlay-editor.webp',
      alt: 'Editor superpuesto sobre la imagen — cuadros de texto blancos sobre cada línea de la imagen original',
      caption: 'Se abre al 400 % — toca el cuadro de una línea para corregirla en su sitio.',
    },
    {
      src: '/guide/overlay/02-select-controls.webp',
      alt: 'Pantalla del editor con controles de tamaño de letra, alto y borrado del cuadro seleccionado',
      caption: 'Mueve un cuadro y ajusta su tamaño y el tamaño de letra (50–300 %).',
    },
  ],
  factsHeading: 'PDF OCR gratis en cifras medidas',
  facts: [
    { label: 'Documento mixto coreano/inglés de 5 líneas', value: '5/5 líneas correctas · 918ms' },
    { label: 'Descarga del modelo en el primer uso (detección 4.8MB + reconocimiento coreano)', value: 'unos 17.4MB · 2,398ms' },
    { label: 'Separación automática en dos columnas', value: '66 líneas · 66 cuadros' },
    { label: 'Idiomas de reconocimiento gratis', value: '40 idiomas (incluido coreano)' },
  ],
  factsNote: 'Medido internamente el 2027-01-02; varía según el dispositivo y la red.',
  faqHeading: 'Preguntas frecuentes sobre PDF OCR',
  faq: [
    {
      question: '¿El PDF OCR es realmente gratis?',
      answer:
        'Sí. El PDF OCR gratis no necesita clave de API, registro ni marca de agua, y no tiene límite de número ni de tamaño de archivos. La conversión y el reconocimiento gratis se procesan por completo en tu navegador, así que ningún archivo se envía al servidor. Solo la opción Google API, para letra manuscrita o documentos grandes, usa tu propia cuenta de Google Cloud: gratis hasta 1,000 páginas al mes y luego $1.50 por cada 1,000 páginas.',
    },
    {
      question: '¿Admite OCR de PDF en coreano?',
      answer:
        'Sí. Si eliges coreano en el reconocimiento gratis, lee texto impreso en hangul junto con letras en inglés. El idioma se elige de uno en uno en un cuadro de búsqueda; si un documento mezcla idiomas, como coreano y japonés, recomendamos la opción Google API.',
    },
    {
      question: '¿Qué archivos puedo usar?',
      answer:
        'PDF escaneados e imágenes PNG, JPG y WEBP. Las fotos tomadas con la cámara se corrigen automáticamente en inclinación, curvatura, dedos y sombras antes del reconocimiento. No hay límite de número ni de tamaño.',
    },
    {
      question: '¿Cuánto tarda el PDF OCR gratis?',
      answer:
        'Un documento mixto coreano/inglés de 5 líneas se reconoció en 918ms. En el primer uso, descargar unos 17.4MB (modelo de detección de 4.8MB más el modelo de reconocimiento coreano) tardó 2,398ms en total. El reconocimiento gratis procesa una página a la vez, así que un documento largo puede tardar varios segundos o más por página.',
    },
    {
      question: '¿Cómo corrijo una línea mal leída?',
      answer:
        'Al terminar el reconocimiento, abre el editor superpuesto sobre la imagen, toca el cuadro de la línea incorrecta para corregir el texto, mantén pulsado un cuadro 0.8 segundos para moverlo y ajusta su tamaño y el tamaño de letra (50–300 %). Mantén pulsado «Ver original» para comparar con el texto original; los cambios pasan tal cual al PDF con texto buscable y al .txt.',
    },
    {
      question: '¿Reconoce letra manuscrita o tablas complejas?',
      answer:
        'El reconocimiento gratis se centra en texto impreso, así que la letra manuscrita y los formularios con tablas o sellos tienen menos precisión. Para esos documentos, la opción Google API reconoce imprenta y letra manuscrita y detecta el idioma automáticamente.',
    },
    {
      question: '¿Lee en orden las páginas a dos columnas?',
      answer:
        'Sí. Divide automáticamente la página a dos columnas por el hueco vertical, lee la columna izquierda de arriba abajo y luego la derecha. En nuestra prueba, un aviso a dos columnas de 66 líneas se separó en 66 cuadros.',
    },
  ],
  relatedHeading: 'Guías relacionadas',
  finalCtaHeading: 'Prueba el PDF OCR gratis ahora',
  finalCtaText:
    'Los archivos se procesan solo en tu navegador y no se envían a ningún servidor. Empieza sin registro ni instalación.',
  finalCtaButton: 'Empezar PDF OCR gratis',
};

export default pdfOcrLanding;
