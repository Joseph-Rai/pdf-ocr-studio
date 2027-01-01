import type { GuideArticle } from '../../types';

/** `/guide/scanned-pdf-to-searchable-pdf/` — Cómo convertir un PDF escaneado en un PDF buscable y copiable (es) */
export const scannedPdfArticle: GuideArticle = {
  id: 'scannedPdf',
  quickSummary: [
    'Un PDF escaneado está formado por imágenes de página, así que no se puede seleccionar, buscar ni copiar el texto.',
    'Adjunta un PDF escaneado a Oxstone PDF OCR y se abrirán sus páginas automáticamente; tras el reconocimiento de texto, se guarda como un PDF buscable.',
    'Elige el método de reconocimiento entre Gratis (Calidad básica), que se procesa en el navegador, y Google API (Alta calidad), o continúa sin reconocimiento de texto.',
    'Corrige las líneas erróneas directamente en el editor sobre la imagen (4× por defecto · zoom con pinza · Ver original · + Cuadro) y descarga el resultado en PDF y .txt.',
  ],
  sections: [
    {
      id: 'scanned-vs-text',
      title: '¿En qué se diferencia un PDF escaneado de un PDF normal?',
      blocks: [
        {
          type: 'paragraph',
          text: 'Aunque tengan la misma extensión .pdf, por dentro pueden ser muy distintos. Un **PDF normal (PDF de texto)** guarda cada letra como datos de texto, así que se puede seleccionar arrastrando y también buscar. En cambio, un **PDF escaneado** solo contiene imágenes de página procedentes de escanear o fotografiar papel: las letras se ven en la pantalla, pero para el ordenador es simplemente una imagen.',
        },
        {
          type: 'paragraph',
          text: 'Por eso, si buscas una palabra en un PDF escaneado no aparece nada, y si copias una frase y la pegas, se pega una imagen en lugar de letras. Los documentos escaneados que recibes de organismos públicos, colegios o empresas son el ejemplo típico. Si un archivo pesa mucho pero su texto no se deja seleccionar, es muy probable que sea un PDF escaneado.',
        },
        {
          type: 'list',
          items: [
            'Si al arrastrar sobre las letras se seleccionan en azul, es un PDF de texto.',
            'Si no se pueden seleccionar pero las letras se ven, es un PDF escaneado.',
            'Un PDF escaneado necesita pasar por el reconocimiento de texto (OCR) para convertirse en un PDF buscable y copiable.',
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Qué trata esta guía',
          text: 'Explica paso a paso el proceso completo para convertir un PDF escaneado en un PDF buscable con Oxstone PDF OCR, y cómo comprobar y corregir el resultado.',
        },
      ],
    },
    {
      id: 'prepare',
      title: 'Qué necesitas y cómo elegir el método de reconocimiento',
      blocks: [
        {
          type: 'paragraph',
          text: 'Solo hace falta un archivo PDF escaneado. Abre Oxstone PDF OCR en el navegador de tu PC o teléfono y empieza sin instalar ningún programa. Si ya tienes fotos propias (PNG · JPG · WEBP), también puedes usarlas tal cual.',
        },
        {
          type: 'paragraph',
          text: 'En el paso de reconocimiento de texto eliges el método. Ambos guardan el resultado como **PDF buscable**, pero cambian en precisión y requisitos.',
        },
        {
          type: 'list',
          items: [
            '**Gratis (Calidad básica) — en el navegador**: no requiere clave de API. La IA lee texto impreso dentro de tu navegador en el único idioma que elijas en la lista con búsqueda. El inglés también se reconoce de forma predeterminada. Es ideal para texto impreso nítido, documentos de un solo idioma y pocas páginas. A cambio, es más lento que Google API y puede tardar varios segundos por página.',
            '**Google API (Alta calidad)**: usa tu propia clave de Google Cloud Vision API, reconoce texto impreso y escritura a mano, y detecta el idioma automáticamente. Procesa varias páginas a la vez y es mucho más rápido. Gratis hasta 1.000 páginas al mes; para usarlo hay que vincular una cuenta de facturación (tarjeta).',
            '**Omitir**: también puedes combinar como PDF de solo imagen, sin reconocimiento de texto.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Si es tu primera vez, empieza por Gratis',
          text: 'Si el documento es sobre todo texto impreso, pruébalo primero con Gratis; si hay muchos errores o es escritura a mano, vuelve a ejecutar con Google API. Es lo más rápido.',
        },
      ],
    },
    {
      id: 'steps',
      title: 'Crear un PDF buscable en 5 pasos',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Elegir la tarea',
              text: 'En la pantalla principal elige la tarjeta **Imagen → PDF**. Es la tarea que combina PDF escaneados con fotos o los conserva tal cual para volver a crear un PDF.',
            },
            {
              title: 'Añadir archivos',
              text: 'Arrastra el PDF escaneado o añádelo con el selector de archivos. El PDF se abre automáticamente en tantos elementos como páginas tenga, y puedes cambiar el orden si lo necesitas.',
            },
            {
              title: 'Reconocimiento de texto',
              text: 'Elige el método y ejecútalo. Si hay varias páginas se van reconociendo seguidas (Gratis una por una en orden; Google API hasta 5 a la vez), y puedes seleccionar solo los elementos fallidos y reintentar. La primera vez que usas Gratis, el progreso de preparación de la herramienta aparece en un aviso en la parte superior; durante el reconocimiento, salir de la pantalla o cerrar la pestaña puede detener el proceso, así que se muestra un aviso para que no salgas.',
            },
            {
              title: 'Combinar y exportar',
              text: 'Revisa el tamaño de papel (A4 · Carta · Proporción original), la orientación y los márgenes, pon un nombre al archivo y combina en un PDF.',
            },
            {
              title: 'Listo',
              text: 'Descarga el PDF buscable terminado. También puedes guardar el mismo contenido como archivo .txt o, si quieres, directamente en tu Google Drive.',
            },
          ],
        },
        {
          type: 'paragraph',
          text: 'En todo el proceso los archivos no se suben a ningún servidor. Abrir el PDF en imágenes de página, combinar y previsualizar ocurre dentro del navegador; solo cuando eliges Google API las imágenes de esas páginas se envían directamente a Google Cloud Vision con tu clave de API.',
        },
        {
          type: 'paragraph',
          text: 'Puedes adjuntar a la vez un PDF escaneado con muchas páginas. Eso sí, según el rendimiento del dispositivo puede tardar en abrirse, así que no cierres la pestaña hasta que termine el progreso.',
        },
      ],
    },
    {
      id: 'overlay-edit',
      title: 'Corregir el texto reconocido directamente sobre la imagen — cómo usar el editor superpuesto',
      blocks: [
        {
          type: 'paragraph',
          text: 'Cuando termina el reconocimiento es importante revisar con los ojos el texto de cada página. Abre **Ver texto reconocido** en la página para ver el contenido reconocido, y en la pestaña **Editar en la imagen** el editor a pantalla completa se abre con **4× (400%) de zoom por defecto**. Sobre la imagen original hay un cuadro de texto por cada línea reconocida; toca un cuadro y corrige solo las letras de esa línea allí mismo.',
        },
        {
          type: 'paragraph',
          text: 'Este método mantiene la posición de las líneas tal cual. Las letras corregidas quedan justo donde estaban, así que en el PDF buscable que crees después, al buscar una palabra la posición original no se descuadra. Basta con señalar y corregir lo que suele fallar: números, fechas, nombres.',
        },
        {
          type: 'heading',
          text: 'Cómo usar el editor — según lo que quieras hacer',
        },
        {
          type: 'table',
          headers: ['Lo que quieres hacer', 'Cómo hacerlo'],
          rows: [
            ['Ampliar · reducir', 'Cambia el zoom con − · 400% · + (100 · 150 · 200 · 300 · 400%), o **pellizca con dos dedos** sobre el lienzo para ajustar de forma continua del 100 % al 400 %. Con el zoom ampliado, arrastra el lienzo para desplazarte.'],
            ['Corregir letras', 'Toca un cuadro de texto y edita esa línea allí mismo. **No se admiten Enter ni saltos de línea**; para dividir líneas, usa la pestaña Texto completo.'],
            ['Comparar con el original', 'Solo **mientras mantienes pulsado Ver original** los cuadros se aclaran y dejan ver las letras originales. Al soltar vuelve al estado normal, y la barra de controles y la posición de edición no se mueven.'],
            ['Quitar la selección', 'Toca un **espacio vacío fuera de los cuadros** y se deselecciona.'],
            ['Añadir · eliminar cuadros', 'Con **+ Cuadro** se añade un cuadro de texto nuevo en el centro de la vista actual, y con el botón de **papelera** se elimina el cuadro seleccionado.'],
            ['Mover de posición', '**Mantén pulsado un cuadro 1 segundo y arrástralo** (en móvil · 0,8 s en la práctica), o arrastra directamente el **tirador de 6 puntos** a la izquierda del cuadro seleccionado (PC). Al mantener pulsado no aparece el menú de pulsación larga del teléfono (Seleccionar todo).'],
            ['Cambiar tamaño', 'Arrastra la **esquina inferior derecha** del cuadro seleccionado para cambiar su tamaño.'],
            ['Tamaño de letra', 'Ajusta el tamaño de la letra en pasos de 0,1 con **A− · A+**. **La altura del cuadro cambia en la misma proporción y el centro vertical se mantiene**, así que la letra no se sale del centro de la línea original aunque crezca.'],
            ['Ver de nuevo cómo se usa', 'Pulsa **?** para repasar cómo tocar un cuadro · mover · cambiar tamaño y letra · añadir y eliminar cuadros · comparar con el original.'],
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Si necesitas saltos de línea, usa la pestaña Texto completo',
          text: 'El editor sobre la imagen tiene un cuadro por línea, así que no admite Enter ni saltos de línea. Si necesitas cambiar el número de líneas, edita en la pestaña **Texto completo**. Cuando cambia el número de líneas aparece un aviso de que el texto posterior puede desplazarse una posición; en documentos densos es más seguro editar en la imagen.',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'En documentos importantes, compara con el original',
          text: 'El reconocimiento de texto no garantiza un 100 % de precisión. Antes de guardar contratos, justificantes o registros de trabajo donde la precisión importa, compara una vez con el original.',
        },
      ],
    },
    {
      id: 'check',
      title: 'Comprobar el PDF guardado',
      blocks: [
        {
          type: 'paragraph',
          text: 'Después de descargar el PDF, ábrelo en un visor y busca una palabra. Si la palabra se resalta y llama la atención, el PDF buscable se ha creado bien. También puedes copiar una frase y pegarla en un bloc de notas para comprobar que aparecen las letras.',
        },
        {
          type: 'list',
          items: [
            'Si alguna palabra no se puede buscar, revisa si alguna línea quedó sin reconocer y vuelve a corregirla.',
            'Si el escaneo está girado, es más preciso enderezar la orientación de la imagen original antes del reconocimiento de texto.',
            'Si solo necesitas el texto, con **Guardar TXT** en la pantalla de finalización obtienes todo el documento en un único archivo .txt.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Oxstone PDF OCR funciona gratis · sin marca de agua · sin registro. El resultado no lleva marca de agua, así que puedes guardarlo o imprimirlo tal cual.',
        },
        {
          type: 'paragraph',
          text: 'Si el cuerpo escaneado mezcla dibujos o diagramas, solo las letras suben como texto y los dibujos quedan como la imagen original. Así se mantiene la calidad de la foto mientras solo el texto se vuelve buscable.',
        },
      ],
    },
    {
      id: 'next-step',
      title: '¿Qué método de reconocimiento elegir?',
      blocks: [
        {
          type: 'paragraph',
          text: 'Si el escaneo es de texto impreso nítido, Gratis suele ser suficiente. En cambio, en notas a mano, formularios con tablas y sellos, o escaneos antiguos de calidad irregular, la precisión de Google API se nota mucho. Las diferencias de coste, requisitos y privacidad entre ambos métodos están resumidas en una tabla en [OCR gratis básico vs OCR Google API de alta calidad](/guide/free-vs-google-ocr/).',
        },
        {
          type: 'paragraph',
          text: 'Para probar Google API necesitas una clave de Cloud Vision API. Sigue paso a paso la [guía de clave de API](/guide/api-key/) y en 5–10 minutos la tendrás lista.',
        },
      ],
    },
  ],
  faq: [
    {
      question: '¿También puedo usar archivos de foto en vez de un PDF escaneado?',
      answer:
        'Sí. Adjuntar imágenes PNG · JPG · WEBP directamente crea un PDF buscable con el mismo proceso. También puedes mezclar fotos y PDF escaneados en una misma tarea.',
    },
    {
      question: '¿Tengo que subir también un PDF cuyo texto ya se selecciona?',
      answer:
        'Un PDF que ya tiene texto se puede buscar y copiar tal cual. Si quieres convertir sus páginas en imágenes, usa la tarea PDF → Imagen.',
    },
    {
      question: '¿Qué pasa si omito el reconocimiento de texto?',
      answer: 'Se crea un PDF solo con las imágenes de página. Se puede ver e imprimir, pero no se puede buscar ni copiar texto.',
    },
    {
      question: '¿Dónde se guarda el archivo convertido?',
      answer:
        'El archivo se crea en el navegador y se descarga en tu dispositivo. No se guarda en un servidor; solo si eliges Guardar en Drive se sube a la carpeta Oxstone PDF OCR de tu Drive.',
    },
    {
      question: '¿Cuánto cuesta?',
      answer:
        'La conversión de PDF, la combinación, la mejora de escaneo y el reconocimiento Gratis son gratis. El reconocimiento con Google API es gratis hasta 1.000 páginas al mes; a partir de ahí se facturan unos $1,50 por cada 1.000 páginas en tu cuenta de Google Cloud.',
    },
    {
      question: '¿Puedo procesar a la vez un PDF escaneado con muchas páginas?',
      answer:
        'Sí. Adjunta varias páginas a la vez y ejecuta el reconocimiento de texto de una sola vez. Gratis procesa una página a la vez en orden (la herramienta se prepara una vez y se reutiliza), Google API procesa hasta 5 a la vez, y puedes seleccionar solo las páginas fallidas para reintentar.',
    },
  ],
};

export default scannedPdfArticle;
