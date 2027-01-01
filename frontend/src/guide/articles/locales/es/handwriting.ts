import type { GuideArticle } from '../../types';

/** `/guide/handwriting-ocr-tips/` — Consejos para fotografiar notas manuscritas y páginas impresas con buen reconocimiento (es) */
export const handwritingArticle: GuideArticle = {
  id: 'handwriting',
  quickSummary: [
    'En el reconocimiento de escritura a mano, la luz, el ángulo y el contraste de la foto hacen cambiar mucho el resultado.',
    'Lo básico: luz uniforme sin sombras, vista recta desde arriba y encuadre que llene la página.',
    'Para escritura a mano o a lápiz conviene el reconocimiento con Google API, y las líneas erróneas se corrigen directamente sobre la imagen.',
    'Activa la corrección de captura (enderezar · enderezar curvas · quitar dedos · quitar sombras) y un filtro para resaltar el contraste del texto antes de reconocer.',
  ],
  sections: [
    {
      id: 'photo-first',
      title: 'La mitad de la calidad se decide en la foto',
      blocks: [
        {
          type: 'paragraph',
          text: 'La escritura a mano es más difícil de reconocer que la impresa. Cada persona escribe distinto, con letras unidas o inclinadas, y los trazos varían en grosor y altura. Por eso, por muy bueno que sea el método, con una foto borrosa, inclinada y con sombra no rinde a pleno potencial.',
        },
        {
          type: 'paragraph',
          text: 'Al contrario, una foto en la que el borde de las letras resalta sobre el fondo, las líneas están rectas y el papel sale plano da resultados mucho más estables. Unas pocas cosas que revisar antes de levantar la cámara marcan la diferencia en la misma escritura.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: '¿Qué método conviene para la escritura a mano?',
          text: 'El reconocimiento Gratis de calidad básica está pensado sobre todo para texto impreso, así que casi no reconoce escritura a mano. Para notas y apuntes a mano elige Google API (Alta calidad). Google API además procesa el mismo número de páginas mucho más rápido.',
        },
      ],
    },
    {
      id: 'before-shot',
      title: '10 segundos de preparación antes de disparar',
      blocks: [
        {
          type: 'list',
          items: [
            '**Luz clara y uniforme**: haz la foto bajo la luz del techo o con la luz suave de una ventana. Si solo ilumina una lámpara de pie desde un lado, se forma una sombra fuerte en el lado opuesto.',
            '**Papel plano**: alisa con la mano el papel arrugado o enrollado y, si es un cuaderno, presiona suavemente la página para dejarla plana.',
            '**Papel que contraste con el fondo**: papel blanco sobre una mesa oscura, o cuaderno oscuro sobre un suelo claro, facilitan la detección del borde.',
            '**Evita el brillo**: el papel satinado y la pantalla de una tableta reflejan la luz según el ángulo. Gira ligeramente el ángulo para evitar el reflejo.',
            '**Los dedos fuera del borde**: si un dedo tapa las letras, esa parte no se reconoce. Sujeta el borde del papel o deja que la eliminación automática se encargue de los dedos en el borde.',
            '**Instrumento oscuro**: usa bolígrafo negro o azul o un lápiz oscuro, en lugar de un lápiz claro o un fluorescente pálido.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Si haces la foto de noche, enciende todas las luces de la habitación y sube el brillo de la pantalla del teléfono para encuadrar mejor. Al sujetar el papel con la mano, apoya los dedos en el borde exterior de la página o en el margen inferior, no sobre las letras.',
        },
      ],
    },
    {
      id: 'angle-framing',
      title: 'Ángulo y encuadre: recto y grande',
      blocks: [
        {
          type: 'paragraph',
          text: 'Coloca la cámara paralela sobre el documento y haz la foto **desde arriba en vertical**. Si la inclinas, la parte de arriba se hace pequeña y las letras se deforman por la perspectiva, de modo que las líneas parecen curvas o las letras aplastadas.',
        },
        {
          type: 'paragraph',
          text: 'Encaja las cuatro esquinas del documento dentro de la guía de la pantalla. La cámara de Oxstone PDF OCR encuentra automáticamente las cuatro esquinas, marca el área de captura y dispara sola cuando el documento está estable. Si disparas a mano, quédate quieto un instante para que no salga movida al pulsar el obturador.',
        },
        {
          type: 'list',
          items: [
            '**Que la página llene la pantalla**: cuanto más pequeñas salgan las letras, más difícil es el reconocimiento.',
            'Alinea las líneas con la horizontal de la pantalla: si el texto está torcido, parece pegado a la línea de arriba.',
            'Que la sombra no caiga sobre las letras: comprueba que ni tu cuerpo ni el teléfono proyecten sombra en el papel.',
          ],
        },
        {
          type: 'paragraph',
          text: 'El zoom de la cámara del teléfono suele bajar la calidad, así que acércate con el cuerpo en vez de ampliar con los dedos. Si haces varias fotos, configura antes los Ajustes de escaneo para que cada página reciba la misma corrección y el resultado sea uniforme.',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: '¿Y las fotos añadidas desde archivo?',
          text: 'Las fotos tomadas con la cámara reciben la corrección automática configurada, pero los archivos añadidos conservan el original tal cual. Para fotos que ya tenías, abre Mejora de escaneo desde la lista de archivos, aplica enderezar · sombras · filtro y luego reconoce.',
        },
      ],
    },
    {
      id: 'lighting-contrast',
      title: 'Ajustar sombras y contraste',
      blocks: [
        {
          type: 'paragraph',
          text: 'Si la foto está algo oscura o con sombra, conviene corregirla antes del reconocimiento. En Mejora de escaneo puedes activar o desactivar **Enderezar**, **Enderezar curvas**, **Quitar dedos automáticamente** y **Quitar sombras**, y en la fila de filtros de abajo elegir uno entre **Original · Color (recomendado) · Gris · Blanco y negro**.',
        },
        {
          type: 'list',
          items: [
            '**Quitar sombras**: aclara las sombras oscuras y la iluminación desigual de forma uniforme.',
            '**Color (recomendado)**: conserva los subrayados fluorescentes de color y las letras rojas.',
            '**Gris · Blanco y negro**: para dejar solo las letras. El lápiz claro puede desaparecer en blanco y negro, así que prueba primero Gris.',
            '**Enderezar curvas**: actívalo si el cuaderno salió curvado. En papel plano es más seguro dejarlo desactivado.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Si la foto es demasiado oscura, vuelve a hacerla',
          text: 'Forzar el brillo de una foto oscura aplasta las letras y empeora el reconocimiento. Encender la luz o cambiar a un lugar más claro y volver a fotografiar es mucho más preciso.',
        },
      ],
    },
    {
      id: 'check-edit',
      title: 'Tras el reconocimiento, revisa línea por línea y corrige',
      blocks: [
        {
          type: 'paragraph',
          text: 'Cuando termina el reconocimiento, abre la página y revisa el texto. Elige la pestaña **Editar en la imagen** en **Ver texto reconocido** y el editor a pantalla completa se abre con **4× (400%) de zoom por defecto**, con un cuadro de texto por cada línea reconocida sobre la imagen original. Toca el cuadro de la línea errónea y corrige solo esas letras; la posición de la línea se mantiene igual que en el original. Mantén pulsado **Ver original** para ver las letras originales y comparar al instante el error; con − · 400% · + cambias el zoom, y con + Cuadro · A−/A+ · papelera puedes añadir y mover cuadros y ajustar tamaño y letra (en móvil, mantén pulsado un cuadro 1 segundo para moverlo; pulsa ? para ver cómo se edita).',
        },
        {
          type: 'paragraph',
          text: 'Lo que más falla en la escritura a mano son los números, los nombres y las letras de forma parecida. Revisa con la vista caracteres que se confunden como 0 y O, 1 y l, palabras con trazo final tenue y zonas borradas, corrígelos y guarda. Si quieres retocar todo el contenido de una vez, edita en la pestaña **Texto completo**; eso sí, cambiar el número de líneas puede hacer que la posición del texto dentro del PDF no coincida con el original.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Una comprobación más antes de guardar',
          text: 'Lo corregido se refleja tal cual en el PDF buscable y en el archivo .txt. Para notas importantes, compáralo con la foto original.',
        },
      ],
    },
    {
      id: 'settings-by-case',
      title: 'Ajustes recomendados según el caso',
      blocks: [
        {
          type: 'table',
          headers: ['Situación', 'Recomendado', 'Motivo'],
          rows: [
            ['Documento impreso bien definido', 'Gratis + Color', 'Se usa al instante sin clave de API y va bien para pocos documentos. (Gratis puede tardar varios segundos por página.)'],
            ['Notas a mano · actas de reunión', 'Google API + Color', 'Es fuerte en escritura a mano y detección automática de idioma, y bastante más rápido.'],
            ['Cuaderno escrito a lápiz', 'Google API + Gris', 'Conserva mejor los trazos tenues que blanco y negro.'],
            ['Cuaderno · libreta curvada', 'Enderezar curvas + Enderezar', 'Endereza las líneas combadas.'],
            ['Foto oscura y con sombra', 'Quitar sombras + Color', 'Iguala el contraste del texto.'],
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: '¿De verdad reconoce la escritura a mano?',
      answer:
        'Google API (Alta calidad) admite reconocimiento de escritura a mano. La letra bien clara se lee mejor; la letra corrida puede tener algunos errores, así que se recomienda corregir después de reconocer.',
    },
    {
      question: '¿El reconocimiento Gratis también sirve para escritura a mano?',
      answer: 'Gratis está pensado sobre todo para texto impreso, así que casi no reconoce escritura a mano. Para escritura a mano usa Google API (Alta calidad).',
    },
    {
      question: 'La foto está borrosa, ¿se puede recuperar?',
      answer:
        'Las letras borrosas no se recuperan del todo con la mejora después de tomada la foto. Vuelve a hacerla si puedes; si no, aplica Quitar sombras y un filtro, reconoce y corrige a mano las líneas erróneas.',
    },
    {
      question: '¿Se pueden reconocer varias páginas a la vez?',
      answer:
        'Sí. Adjunta varias páginas y ejecuta el reconocimiento de texto una vez; se van reconociendo seguidas (Gratis una por una en orden, Google API hasta 5 a la vez). Puedes seleccionar solo los elementos fallidos y reintentar. Durante el reconocimiento Gratis, salir de la pantalla o cerrar la pestaña puede detener el proceso, así que mantén la pantalla encendida.',
    },
    {
      question: '¿Se guardan las fotos que hago?',
      answer:
        'No. Los archivos y los resultados se manejan solo en la memoria del navegador y no se envían a ningún servidor. Desaparecen al cerrar la pestaña, así que guárdalos como PDF o .txt en la pantalla de finalización.',
    },
    {
      question: '¿También se reconoce lo subrayado o marcado con fluorescente?',
      answer:
        'Las letras en sí se reconocen, pero sobre el color fluorescente el contraste puede bajar. Deja el filtro en Color, reconoce y revisa el resultado solo en las partes subrayadas.',
    },
  ],
};

export default handwritingArticle;
