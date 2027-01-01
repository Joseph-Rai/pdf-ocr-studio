import type { GuideArticle } from '../../types';

/** `/guide/ocr-overlay-editor/` — Cómo usar el editor superpuesto para corregir el texto sobre la imagen (6 capturas reales) (es) */
export const overlayEditorArticle: GuideArticle = {
  id: 'overlayEditor',
  quickSummary: [
    'Cuando termina el reconocimiento, corrige las letras erróneas directamente sobre la imagen. Sigue el uso del editor paso a paso con capturas reales de la pantalla.',
    'La pestaña **Editar en la imagen** se abre con **4× (400%) por defecto**, y cada línea reconocida tiene un cuadro de texto ajustado a su posición original.',
    'Toca un cuadro para corregir, mantén pulsado **Ver original** para comparar y usa **A− · A+** para ajustar la letra y la altura del cuadro a la vez.',
    '**+ Cuadro** · mover manteniendo pulsado 0,8 s · **?** ayuda · pestaña **Texto completo**: usa solo lo que necesites.',
  ],
  sections: [
    {
      id: 'open-editor',
      title: 'Abrir la pestaña Editar en la imagen — 400% de zoom y cuadros ajustados a cada línea',
      blocks: [
        {
          type: 'paragraph',
          text: 'En la página donde ya terminó el reconocimiento de texto, pulsa **Ver texto reconocido** y elige la pestaña **Editar en la imagen**. El editor a pantalla completa se abre con **4× (400%) de zoom por defecto**, y sobre la imagen original hay un cuadro de texto blanco por cada línea reconocida, ajustado a la posición y altura reales de la línea.',
        },
        {
          type: 'image',
          src: '/guide/overlay/01-overlay-editor.webp',
          alt: 'Pestaña Editar en la imagen — el editor abierto al 400% con un cuadro de texto blanco ajustado a cada línea',
          caption: 'Pestaña **Editar en la imagen** — 400% de zoom por defecto, cuadros blancos ajustados a cada línea',
        },
        {
          type: 'paragraph',
          text: 'Con **− · 400% · +** de arriba cambias la escala (100 · 150 · 200 · 300 · 400 %), y **separando o juntando dos dedos** en la pantalla ajustas del 100 % al 400 % de forma continua. Con el zoom ampliado, arrastra la pantalla para desplazarte.',
        },
        {
          type: 'list',
          items: [
            'El editor mantiene la posición de las líneas tal cual. Las letras corregidas quedan donde estaban, así que en el PDF buscable tampoco se descuadra nada.',
            'Basta con señalar y corregir las líneas que suelen fallar: números, fechas, nombres.',
            'Al cambiar de pestaña, lo corregido permanece dentro del editor hasta que guardes.',
          ],
        },
      ],
    },
    {
      id: 'select-controls',
      title: 'Tocar un cuadro para seleccionarlo — letra y altura, tamaño, eliminar',
      blocks: [
        {
          type: 'paragraph',
          text: 'Toca una vez el cuadro de la línea que quieres corregir y podrás editar esa línea en el sitio; arriba aparece la barra de controles del cuadro seleccionado. Con **letra A− · A+** ajustas el tamaño de letra en pasos de 0,1 y **la altura del cuadro cambia en la misma proporción manteniendo el centro vertical**. Si arrastras la esquina inferior derecha cambia el tamaño, y con la **papelera** eliminas el cuadro.',
        },
        {
          type: 'image',
          src: '/guide/overlay/02-select-controls.webp',
          alt: 'Un cuadro tocado y seleccionado — barra superior de letra A−·A+ y papelera junto al cuadro seleccionado',
          caption: 'Tocar un cuadro → barra superior (letra A− · A+ · altura vinculada · papelera)',
        },
        {
          type: 'list',
          items: [
            '**Quitar la selección**: toca un **espacio vacío fuera de los cuadros** y la selección se quita y la barra desaparece.',
            '**Tocar un cuadro**: tocar un cuadro permite corregir una línea allí mismo. **No se admiten Enter ni saltos de línea.**',
            '**Cambiar tamaño**: arrastra la **esquina inferior derecha** del cuadro seleccionado para cambiar su tamaño.',
            '**Eliminar**: el cuadro seleccionado se borra con el botón de **papelera**.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Aunque agrandes la letra, el centro de la línea no se mueve',
          text: 'A− · A+ agranda el cuadro junto con la letra, pero el centro vertical queda fijo en el centro de la línea original, así que no invade las líneas de arriba ni de abajo.',
        },
      ],
    },
    {
      id: 'peek-original',
      title: 'Ver original — comparar con las letras originales solo mientras mantienes pulsado',
      blocks: [
        {
          type: 'paragraph',
          text: '**Solo mientras mantienes pulsado el botón Ver original** los cuadros de texto se aclaran y dejan ver con claridad las letras originales de detrás. Al soltar vuelve al estado normal, y la barra de controles y la posición del cursor con la que editabas se mantienen igual.',
        },
        {
          type: 'image',
          src: '/guide/overlay/03-peek-original.webp',
          alt: 'Cuadros aclarados mientras se mantiene pulsado Ver original, dejando ver las letras originales de debajo',
          caption: 'Mientras mantienes pulsado **Ver original**, las letras originales se ven con claridad',
        },
        {
          type: 'paragraph',
          text: 'Púlsalo solo en las líneas que necesitan comprobación —letras parecidas (0 y O, 1 y l), trazos finales tenues o zonas borradas— y podrás comparar al instante.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'La selección sigue activa mientras ves el original',
          text: 'Mientras mantienes pulsado Ver original, el cuadro seleccionado, la barra de controles y la posición del cursor se conservan, así que al soltar puedes seguir editando.',
        },
      ],
    },
    {
      id: 'add-move-box',
      title: '+ Cuadro · mover manteniendo pulsado · tirador de 6 puntos',
      blocks: [
        {
          type: 'paragraph',
          text: 'Para las letras que no se reconocieron, añade un cuadro de texto nuevo con **+ Cuadro**. El cuadro aparece en el centro de la vista actual y queda seleccionado de inmediato para escribir.',
        },
        {
          type: 'image',
          src: '/guide/overlay/04-add-box-move.webp',
          alt: 'Un cuadro de texto nuevo añadido con + Cuadro — tirador de 6 puntos a la izquierda, tirador de tamaño abajo a la derecha, barra de letra arriba',
          caption: '**+ Cuadro** añade un cuadro nuevo — tirador de 6 puntos (PC) · tamaño desde la esquina inferior derecha',
        },
        {
          type: 'list',
          items: [
            '**Mover (móvil)**: **mantén pulsado un cuadro 0,8 s y arrástralo** para moverlo. Al mantener pulsado no aparece el menú de pulsación larga del teléfono (Seleccionar todo).',
            '**Mover (PC)**: arrastra directamente el **tirador de 6 puntos** a la izquierda del cuadro seleccionado.',
            '**Cambiar tamaño**: arrastra la **esquina inferior derecha** para cambiar el tamaño.',
            '**Eliminar**: el cuadro seleccionado se borra con el botón de **papelera**.',
            '**Volver atrás**: si pulsas **Cancelar** sin guardar, el contenido anterior a la edición se queda tal cual.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'La pulsación larga es de 0,8 s',
          text: 'En móvil, mantener pulsado un cuadro 0,8 s o más cambia al modo de mover. Un toque corto entra en la edición de texto.',
        },
      ],
    },
    {
      id: 'help-sheet',
      title: '? Hoja de ayuda del editor — consúltala si lo olvidas',
      blocks: [
        {
          type: 'paragraph',
          text: 'Pulsa el botón **?** de arriba y se abre la hoja **Cómo editar**. Puedes repasar con iconos las cinco acciones: tocar un cuadro, mover la posición, ajustar tamaño y letra, añadir o eliminar cuadros y comparar con el original. Pulsa **Cerrar** abajo para volver al editor.',
        },
        {
          type: 'image',
          src: '/guide/overlay/05-help-sheet.webp',
          alt: 'Hoja Cómo editar abierta con el botón ? — tocar un cuadro, mover, tamaño y letra, añadir o eliminar cuadros, comparar con el original',
          caption: 'Hoja **?** Cómo editar — repasa las cinco acciones',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Ábrela una vez al empezar',
          text: 'Al cerrar la hoja, el cuadro y el contenido que editabas se mantienen, así que ábrela cuando necesites un repaso.',
        },
      ],
    },
    {
      id: 'full-text-tab',
      title: 'Pestaña Texto completo — cuando necesitas saltos de línea',
      blocks: [
        {
          type: 'paragraph',
          text: 'Para corregir todo el documento de una vez o dividir líneas, abre la pestaña **Texto completo** de arriba. Justo debajo de la pestaña aparece un aviso de que si cambia el número de líneas, el texto posterior puede desplazarse una posición. En documentos densos es más seguro editar en la imagen.',
        },
        {
          type: 'image',
          src: '/guide/overlay/06-full-text-tab.webp',
          alt: 'Pestaña Texto completo — aviso visible de que el texto posterior puede desplazarse si cambia el número de líneas',
          caption: 'Pestaña **Texto completo** — se muestra el aviso sobre los saltos de línea',
        },
        {
          type: 'list',
          items: [
            'Si solo vas a corregir erratas, **Editar en la imagen** mantiene las posiciones originales y es más seguro.',
            'Para unir o separar párrafos, cambia el número de líneas en **Texto completo** y revisa el aviso.',
            'Se edite donde se edite, al guardar se refleja directamente en el PDF buscable y en el archivo .txt.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'En documentos importantes, compara con el original antes de guardar',
          text: 'El reconocimiento de texto no garantiza un 100 % de precisión. Compara una vez con el original contratos, justificantes y registros de trabajo antes de guardar.',
        },
      ],
    },
    {
      id: 'more-guides',
      title: 'Guías que conviene leer después',
      blocks: [
        {
          type: 'paragraph',
          text: 'El proceso completo para convertir un PDF escaneado en un PDF buscable está en [Cómo convertir un PDF escaneado en un PDF buscable y copiable](/guide/scanned-pdf-to-searchable-pdf/); para elegir entre Gratis y Google API, consulta [OCR gratis básico vs OCR Google API de alta calidad](/guide/free-vs-google-ocr/).',
        },
        {
          type: 'paragraph',
          text: 'El reconocimiento Gratis procesa una página a la vez en orden y Google API procesa hasta 5 a la vez. El inglés también se reconoce de forma predeterminada.',
        },
      ],
    },
  ],
  faq: [
    {
      question: '¿En qué se diferencian Editar en la imagen y la pestaña Texto completo?',
      answer:
        'En Editar en la imagen el cuadro de cada línea está fijo a su posición original, así que corregir erratas mantiene las posiciones. Texto completo permite editar todo el documento de una vez, pero si cambia el número de líneas el texto posterior puede desplazarse.',
    },
    {
      question: '¿Dónde se introduce Enter o un salto de línea?',
      answer: 'Editar en la imagen tiene un cuadro por línea, así que no admite Enter ni saltos de línea. Para dividir líneas, usa la pestaña Texto completo.',
    },
    {
      question: '¿Cómo muevo un cuadro en el móvil?',
      answer: 'Mantén pulsado el cuadro 0,8 s o más y arrástralo para moverlo. Un toque corto entra en la edición de texto, no en mover.',
    },
    {
      question: '¿Cómo muevo un cuadro en el PC?',
      answer: 'Arrastra directamente el tirador de 6 puntos a la izquierda del cuadro seleccionado. Si arrastras la esquina inferior derecha cambia el tamaño.',
    },
    {
      question: '¿Cómo se guardan los cambios?',
      answer: 'Al pulsar Guardar en el editor, lo corregido se aplica a la página y entra tal cual en el PDF buscable y en el archivo .txt. Si cancelas sin guardar, se queda el contenido original.',
    },
    {
      question: '¿Se quita la selección mientras mantengo pulsado Ver original?',
      answer: 'Mientras mantienes pulsado Ver original, el cuadro seleccionado, la barra de controles y la posición del cursor se mantienen. Al soltar puedes seguir editando.',
    },
  ],
};

export default overlayEditorArticle;
