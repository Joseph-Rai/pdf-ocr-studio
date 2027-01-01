import type { GuideArticle } from '../../types';

/** `/guide/book-scan-mobile-guide/` — Cómo escanear libros y documentos con el teléfono de forma limpia (es) */
export const bookScanArticle: GuideArticle = {
  id: 'bookScan',
  quickSummary: [
    'Al escanear un libro, los peores enemigos son las páginas curvadas, la sombra del lomo y los dedos.',
    'El escaneo con cámara detecta automáticamente las cuatro esquinas del documento y dispara cuando está estable.',
    'Ordena todo con las opciones de corrección (Enderezar · Enderezar curvas · Quitar dedos · Quitar sombras) y los filtros.',
    'Haz fotos de varias páginas, combínalas en orden y, si quieres, procesa también el reconocimiento de texto de una vez.',
  ],
  sections: [
    {
      id: 'why-hard',
      title: 'Por qué es difícil escanear un libro',
      blocks: [
        {
          type: 'paragraph',
          text: 'Un libro no es papel plano. Las páginas se curvan junto al lomo, y cuanto más grueso es el libro, mayor es la curvatura. Para pasar la página hace falta una mano, y la sombra del lomo oscurece un lado de la foto. Si a eso se suma la inclinación provocada por el ángulo de la mano, las líneas del texto se ven combadas.',
        },
        {
          type: 'paragraph',
          text: 'Oxstone PDF OCR divide este problema en correcciones por pasos. La cámara encuentra sola las cuatro esquinas del documento y basta con activar las correcciones necesarias para ordenar varias páginas a la vez con los mismos ajustes.',
        },
        {
          type: 'list',
          items: [
            'Páginas curvadas → Enderezar curvas · Enderezar',
            'Sombra del lomo → Quitar sombras',
            'Dedos en el borde → Quitar dedos automáticamente',
            'Luz tenue → Filtros Color · Gris',
          ],
        },
      ],
    },
    {
      id: 'start-camera',
      title: 'Empezar el escaneo con cámara',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Elegir la tarea',
              text: 'En la pantalla principal elige **Imagen → PDF**. Es la tarea que combina varias páginas de un libro en un solo PDF.',
            },
            {
              title: 'Abrir el escaneo con cámara',
              text: 'En la pantalla de Añadir archivos pulsa **Escaneo con cámara** y aparecen guías para las cuatro esquinas del documento. Permite el acceso a la cámara.',
            },
            {
              title: 'Fotografiar páginas',
              text: 'Cuando el documento entra en la guía se captura automáticamente y sigue disparando al pasar a la página siguiente. También puedes disparar tú con el botón de captura en pantalla.',
            },
            {
              title: 'Comprobar la corrección',
              text: 'Al terminar de fotografiar, se aplican de una vez las correcciones activadas en **⚙ Ajustes de escaneo**. Mira el resultado y, si hace falta, cambia las opciones en **Mejora de escaneo**.',
            },
            {
              title: 'Combinar en PDF',
              text: 'Revisa el orden de las páginas, elige el tamaño de papel (A4 · Carta · Proporción original) y los márgenes, y combina en PDF.',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Diferencia entre cámara y archivos',
          text: 'Las fotos con cámara tienen activada por defecto la corrección automática, mientras que las fotos añadidas desde archivo conservan el original. Tras añadir archivos también puedes abrir Mejora de escaneo y aplicarla cuando quieras.',
        },
      ],
    },
    {
      id: 'book-tips',
      title: 'Trucos para abrir un libro y fotografiar',
      blocks: [
        {
          type: 'list',
          items: [
            '**Una página a la vez y plana**: abre el libro y presiona suavemente con una mano la página que vas a fotografiar. Apoya los dedos solo en los bordes sin texto.',
            '**Desde arriba en vertical**: sujeta el teléfono paralelo sobre la página y mira hacia abajo. Si lo inclinas, las líneas se comban y el lado lejano se hace pequeño.',
            '**Luz al lomo**: siéntate con la ventana o la luz del techo a tu espalda para que la sombra del lomo no caiga en la página.',
            '**Que la página llene el encuadre**: incluye los márgenes y haz la foto cerca para que las letras no salgan pequeñas.',
            '**Una página cada vez, en orden**: si metes las dos caras en un encuadre, la detección puede atrapar solo un lado o deformar el centro.',
            '**Aprovecha la captura continua**: cada vez que pasas la página se dispara y el número de capturas aparece en pantalla.',
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Enderezar curvas solo cuando hace falta',
          text: 'Enderezar curvas aplana las páginas de libro curvadas y la inclinación. En impresos planos no hace falta y tarda más, así que actívalo solo para páginas curvadas como las de un libro. Se prepara una vez y a partir de ahí se aplica al instante.',
        },
      ],
    },
    {
      id: 'enhance-options',
      title: 'Opciones de corrección de un vistazo',
      blocks: [
        {
          type: 'paragraph',
          text: 'En la pantalla de Mejora de escaneo las correcciones se aplican de arriba abajo en orden. Saber qué hace cada opción hace que el resultado sea predecible.',
        },
        {
          type: 'table',
          headers: ['Opción', 'Qué hace', 'Cuándo activarla'],
          rows: [
            ['Enderezar', 'Encuentra las esquinas del documento y recorta el fondo.', 'Cuando el libro salió inclinado'],
            ['Enderezar curvas', 'Aplana las páginas de libro curvadas y la inclinación.', 'Cuando el lado del lomo se curva visiblemente'],
            ['Quitar dedos automáticamente', 'Borra automáticamente los dedos captados en el borde.', 'Cuando sujetaste el borde de la página con un dedo (activado por defecto)'],
            ['Quitar sombras', 'Aclara las sombras oscuras y la iluminación desigual de forma uniforme.', 'Cuando hay sombra en el lomo'],
          ],
        },
        {
          type: 'paragraph',
          text: 'La fila de filtros de abajo tiene cuatro opciones: **Original · Color (recomendado) · Gris · Blanco y negro**. Elige Color para conservar sellos de color o subrayados rojos, y Gris si quieres ver solo texto limpio. Blanco y negro tiene mucho contraste y va bien para impresos nítidos, pero las letras claras pueden desaparecer.',
        },
        {
          type: 'list',
          items: [
            'Si la vista previa te convence, pulsa **Guardar resultado mejorado**.',
            'Si las esquinas se detectaron mal, mueve los puntos tú mismo en **Ajustar de nuevo las esquinas**.',
            'Siempre puedes volver al **Original** y corregir desde el principio.',
          ],
        },
      ],
    },
    {
      id: 'multi-page',
      title: 'Ordenar varias páginas a la vez',
      blocks: [
        {
          type: 'paragraph',
          text: 'Fotografiar un libro página a página acumula decenas de fotos. Oxstone PDF OCR las ordena en una sola pantalla. Arrastra una miniatura y cambia el orden; en móvil, mantén pulsado para seleccionar y mover varias de una vez.',
        },
        {
          type: 'list',
          items: [
            '**Aplicar Mejora de escaneo en bloque**: corrige varias páginas a la vez viendo el progreso. El proceso continúa aunque pases a otra página.',
            '**Papel y márgenes**: elige A4 · Carta · Proporción original, y márgenes Ninguno · Estrecho · Normal.',
            '**Orientación**: elige Vertical · Horizontal · Automático. Con Proporción original se respeta la orientación de la imagen.',
            '**Reconocimiento de texto (opcional)**: si el libro es impreso también puedes crear un PDF buscable. Gratis reconoce una página a la vez en orden.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Comprueba los derechos de autor',
          text: 'Úsalo solo con material sobre el que tengas derechos de uso. No se permite copiar o distribuir en masa libros de bibliotecas ni obras de otras personas.',
        },
        {
          type: 'paragraph',
          text: 'Las fotos tomadas se pueden reordenar libremente en la lista, así que no te preocupes si no las hiciste en orden de numeración. Quita la página que salió mal y vuelve a añadir solo esa.',
        },
      ],
    },
    {
      id: 'ocr-export',
      title: 'Buscar y guardar',
      blocks: [
        {
          type: 'paragraph',
          text: 'Si todo el libro son notas escritas a mano, elige reconocimiento de escritura a mano (Google API); si es un libro impreso, elige reconocimiento Gratis de calidad básica o Google API. Gratis usa un idioma elegido en la lista con búsqueda (el inglés también se reconoce de forma predeterminada) y va bien para pocos documentos de texto impreso nítido, pero para un libro con muchas páginas es más cómodo Google API, mucho más rápido. Al terminar el reconocimiento puedes guardar el resultado como PDF buscable, un documento digital en el que se pueden buscar palabras y copiar.',
        },
        {
          type: 'paragraph',
          text: 'En la pantalla de finalización, además de descargar el PDF, puedes obtener todo el texto con **Guardar TXT** y, si quieres, subirlo a la carpeta Oxstone PDF OCR de tu Drive con **Guardar en Drive**. Los archivos se procesan dentro del navegador y no se suben a ningún servidor.',
        },
        {
          type: 'paragraph',
          text: 'En un libro con mucha escritura a mano pueden quedar líneas erróneas tras el reconocimiento. La pestaña Editar en la imagen de la vista de texto se abre a pantalla completa con **4× (400%) de zoom por defecto**; mantén pulsado Ver original para comparar las letras originales y corregir línea por línea. Es práctico dejar solo las partes necesarias como texto buscable. Durante el reconocimiento Gratis, salir de la pantalla o cerrar la pestaña puede detener el proceso, así que mantén la pantalla encendida.',
        },
      ],
    },
  ],
  faq: [
    {
      question: '¿Puedo fotografiar las dos caras a la vez?',
      answer:
        'Si caben dos páginas en un encuadre, la detección de bordes puede atrapar solo un lado o deformar el centro, así que es más estable fotografiar una página cada vez.',
    },
    {
      question: '¿Por qué Enderezar curvas está desactivado por defecto?',
      answer: 'Porque en documentos planos no hace falta y tarda más en procesar. Actívalo solo en páginas curvadas como las de un libro.',
    },
    {
      question: 'Salió un dedo en la foto, ¿se puede borrar?',
      answer: 'Los dedos que asoman por el borde se detectan y se borran automáticamente. Si no los encuentra, puedes pintar sobre ellos con el pincel para borrarlos.',
    },
    {
      question: 'El libro salió inclinado.',
      answer:
        'Activa Enderezar y encuentra las esquinas del documento para recortar el fondo. Si no las detecta solo, mueve los puntos de las esquinas en la pantalla de mejora.',
    },
    {
      question: 'Con muchas fotos tarda mucho en procesar.',
      answer:
        'La mejora de escaneo y la combinación de PDF pueden tardar según el rendimiento del dispositivo. Se muestra una barra de progreso y el proceso sigue aunque cambies de página.',
    },
  ],
};

export default bookScanArticle;
