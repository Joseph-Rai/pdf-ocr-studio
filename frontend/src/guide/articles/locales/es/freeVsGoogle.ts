import type { GuideArticle } from '../../types';

/** `/guide/free-vs-google-ocr/` — OCR gratis básico vs OCR Google API de alta calidad: ¿cuál y cuándo? (es) */
export const freeVsGoogleArticle: GuideArticle = {
  id: 'freeVsGoogle',
  quickSummary: [
    'Gratis procesa en tu navegador sin clave de API; Google API es más preciso con texto impreso y escritura a mano, con detección automática de idioma.',
    'Gratis usa IA dentro del navegador para leer texto impreso y eliges un idioma en la lista con búsqueda (el inglés también se reconoce de forma predeterminada). Google API es gratis hasta 1.000 páginas al mes (requiere cuenta de facturación).',
    'La escritura a mano casi no se reconoce con Gratis, y Google API es incomparablemente más rápido.',
    'Con Gratis los archivos no salen del navegador; con Google API solo las páginas que ejecutas se envían directamente a Google Cloud Vision.',
  ],
  sections: [
    {
      id: 'two-engines',
      title: 'Dos métodos de reconocimiento en una línea',
      blocks: [
        {
          type: 'paragraph',
          text: 'La pantalla de reconocimiento de texto de Oxstone PDF OCR tiene dos tarjetas, y cada una lleva una recomendación en una línea según **para qué situación sirve**. **Gratis (Calidad básica)** se procesa directamente en tu navegador sin clave de API, y **Google API (Alta calidad)** reconoce texto impreso y escritura a mano con tu propia clave de Google Cloud Vision API. Ambos llevan a guardar un PDF buscable o un .txt.',
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Elige de un vistazo',
          text: 'Texto impreso nítido · pocos documentos · sin clave de API, al instante → **Gratis (Calidad básica)** / Escritura a mano · formularios con tablas o sellos · muchos documentos → **Google API (Alta calidad)**. Google API además procesa el mismo documento mucho más rápido.',
        },
        {
          type: 'paragraph',
          text: 'Ninguno es siempre mejor. Lo que conviene depende del aspecto del documento y de lo que tengas preparado; elige con la tabla comparativa y los criterios por situación de abajo.',
        },
      ],
    },
    {
      id: 'comparison',
      title: 'Tabla comparativa: coste · requisitos · precisión · velocidad · privacidad',
      blocks: [
        {
          type: 'table',
          headers: ['Apartado', 'Gratis (Calidad básica)', 'Google API (Alta calidad)'],
          rows: [
            ['Coste', 'Totalmente gratis', 'Gratis hasta 1.000 páginas al mes; después unos $1,50 por cada 1.000 páginas'],
            ['Requisitos', 'Ninguno (sin inicio de sesión ni clave de API)', 'Clave de Google Cloud API + cuenta de facturación (tarjeta) vinculada'],
            ['Dónde se procesa', 'Dentro de tu navegador', 'Envío directo desde tu navegador a Google Cloud Vision'],
            [
              'Idioma',
              'Elige un idioma en la lista con búsqueda (p. ej., coreano, español); si un documento mezcla idiomas, usa Google API',
              'Detecta automáticamente el idioma de texto impreso y escritura a mano',
            ],
            ['Documentos en los que destaca', 'Texto impreso nítido · pocos documentos', 'Escritura a mano, formularios con tablas y sellos, documentos con varios idiomas, muchos documentos'],
            ['Velocidad', 'Descarga el modelo de reconocimiento una vez en el primer uso y luego procesa una página a la vez en tu dispositivo; puede tardar varios segundos por página', 'Solicita hasta 5 páginas a la vez en paralelo; mucho más rápido que Gratis'],
            ['Dónde se guarda la clave', 'No procede', 'Temporal (sin guardar, memoria de la pestaña) o la carpeta exclusiva de la app en tu Google Drive'],
          ],
        },
        {
          type: 'paragraph',
          text: 'El nivel gratuito y las tarifas de Google API pueden cambiar según la política de Google Cloud. Antes de empezar es buena idea configurar una alerta de presupuesto en la consola de Google Cloud para evitar cargos inesperados.',
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Registrar una tarjeta es obligatorio, pero dentro del límite gratuito no se cobra',
          text: 'Google Cloud pide vincular una cuenta de facturación aunque solo uses el nivel gratuito. Aunque registres una tarjeta, no se cobra dentro de las primeras 1.000 páginas de cada mes, y además incluye una prueba gratuita de $300 durante 90 días. Se recomienda activar una alerta de presupuesto.',
        },
      ],
    },
    {
      id: 'when-free',
      title: 'Cuándo conviene más Gratis',
      blocks: [
        {
          type: 'list',
          items: [
            '**Documentos impresos con letras nítidas**: recibos impresos, avisos, contratos escaneados con fondo limpio y tipografía uniforme.',
            '**Cuando no quieres que los archivos salgan de tu dispositivo**: con Gratis, las imágenes y los resultados se procesan solo dentro del navegador y no se envían fuera.',
            '**Antes de tener una clave de API**: ves el resultado al instante sin cuenta de facturación ni clave.',
            '**Poco volumen**: para un documento de una o dos páginas, el procesamiento en el navegador suele bastar.',
            '**Cuando la conexión es inestable**: una vez descargado el modelo, el reconocimiento sigue con el modelo guardado en el dispositivo.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Con Gratis debes elegir con precisión el idioma impreso en el documento. Si es un documento en coreano y eliges otro idioma, casi no se reconoce nada. El idioma de la aplicación y el de reconocimiento se eligen por separado, así que elige según el idioma del documento. El idioma se elige en **un único cuadro combinado con búsqueda**, y al principio se selecciona automáticamente el que coincide con el idioma del sitio. El modelo del idioma elegido reconoce también el inglés de forma predeterminada. **Si un documento mezcla varios idiomas (p. ej., coreano + japonés), usa Google API (Alta calidad)**.',
        },
        {
          type: 'list',
          items: [
            '**La primera vez necesita un poco de preparación**: mientras se descarga el modelo del idioma elegido, el tamaño real y el progreso aparecen en un aviso en la parte superior. A partir de la siguiente vez empieza al instante con el modelo guardado.',
            '**No salgas de la pantalla mientras reconoce**: cambiar a otra aplicación o cerrar la pestaña puede detener el reconocimiento, así que durante la ejecución se muestra un aviso de no salir.',
            '**Si tarda mucho, puedes detenerlo**: pulsa el botón de detener junto al resumen de progreso de arriba (en móvil también en la barra inferior) y se detiene al instante. Las páginas ya reconocidas y las imágenes escaneadas se conservan; las restantes pasan a espera y puedes volver a ejecutarlas con otro método, como Google API, desde Cambiar método.',
            '**Las páginas se procesan en orden**: Gratis reconoce una página a la vez en secuencia y prepara la herramienta una sola vez para reutilizarla en las demás.',
            '**Reintenta solo los elementos fallidos**: si alguna página falla, selecciona solo los fallidos y vuelve a ejecutarlos.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'Lo que se le da mal a Gratis',
          text: 'La escritura a mano casi no se reconoce con Gratis. Los formularios complejos con tablas, sellos o logotipos y los escaneos borrosos también pierden precisión, y con muchas páginas tarda mucho más que Google API. Para estos documentos elige Google API.',
        },
      ],
    },
    {
      id: 'when-google',
      title: 'Cuándo está claro que conviene Google API',
      blocks: [
        {
          type: 'list',
          items: [
            '**Notas a mano · actas de reunión**: la letra corrida es difícil, pero la escritura a mano clara la lee la función de reconocimiento de escritura a mano.',
            '**Formularios con tablas, sellos o logotipos**: mantiene más estable la disposición del texto en documentos donde se mezclan casillas y letras.',
            '**Escaneos antiguos de calidad irregular**: lee relativamente bien aunque se mezclen zonas borrosas y oscuras.',
            '**Material con varios idiomas**: como detecta el idioma automáticamente, un documento que mezcla coreano e inglés no necesita configuración aparte.',
            '**Muchos documentos · cuando necesitas rapidez**: reparte varias páginas a la vez en paralelo, una gran diferencia de velocidad percibida frente a Gratis.',
            '**Trabajo en el que la precisión importa**: contratos, informes y justificantes en los que quieres menos erratas.',
          ],
        },
        {
          type: 'paragraph',
          text: 'El límite gratuito de 1.000 páginas al mes basta para la mayoría de usuarios individuales. Solo se cobra al superarlo, y antes de superarlo puedes recibir alertas de presupuesto. Si el contenido reconocido no te convence, cambia el método en la pantalla de reconocimiento de texto y vuelve a ejecutar para actualizar el resultado.',
        },
      ],
    },
    {
      id: 'edit-result',
      title: 'Corregir el resultado directamente sobre la imagen — cómo usar el editor superpuesto',
      blocks: [
        {
          type: 'paragraph',
          text: 'Con cualquiera de los métodos, al terminar el reconocimiento puedes corregir el resultado al instante en la pestaña **Ver texto reconocido** → **Editar en la imagen** de la página. Sobre la imagen original hay un cuadro de texto por cada línea reconocida; toca un cuadro y corrige las letras allí mismo.',
        },
        {
          type: 'list',
          items: [
            '**Pantalla completa · 4× de zoom por defecto**: incluso los documentos densos se abren ampliados para que los cuadros de línea se vean a la altura real, y con − · 400% · + cambias la escala (100 · 150 · 200 · 300 · 400 %). Con el **zoom de pinza de dos dedos** ajustas del 100 % al 400 % de forma continua, y con el zoom ampliado arrastras la pantalla para desplazarte.',
            '**Corregir letras**: toca un cuadro de texto y edita esa línea allí mismo. **No se admiten Enter ni saltos de línea**; para dividir líneas, usa la pestaña Texto completo.',
            '**Ver original**: solo **mientras mantienes pulsado el botón** los cuadros se aclaran y dejan ver las letras originales para comparar. Al soltar vuelve al estado normal, y la barra de controles y la posición de edición no se mueven.',
            '**Quitar la selección**: toca un **espacio vacío fuera de los cuadros** y se deselecciona.',
            '**Añadir · eliminar cuadros**: con **+ Cuadro** se añade un cuadro nuevo en el centro de la vista actual, y con el botón de **papelera** se elimina el cuadro seleccionado.',
            '**Mover de posición**: **mantén pulsado un cuadro 1 segundo y arrástralo** (en móvil · 0,8 s en la práctica), o arrastra directamente el **tirador de 6 puntos** a la izquierda del cuadro seleccionado (PC). Al mantener pulsado no aparece el menú de pulsación larga del teléfono (Seleccionar todo).',
            '**Cambiar tamaño**: arrastra la **esquina inferior derecha** del cuadro seleccionado para cambiar su tamaño.',
            '**Tamaño de letra (A− · A+)**: ajustar la letra en pasos de 0,1 **cambia la altura del cuadro en la misma proporción y mantiene el centro vertical**.',
            '**Ver de nuevo cómo se usa**: pulsa **?** para repasar cómo tocar un cuadro · mover · cambiar tamaño y letra · añadir y eliminar cuadros · comparar con el original.',
            '**Pestaña Texto completo**: sirve para editar todo el documento de una vez. Si cambias el número de líneas puede desplazarse el texto posterior, así que se muestra un aviso; en documentos densos es más seguro editar en la imagen.',
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Lo corregido se guarda tal cual',
          text: 'Lo que corriges sobre la imagen se refleja directamente en el PDF buscable y al guardar en .txt.',
        },
      ],
    },
    {
      id: 'privacy',
      title: 'Privacidad: ¿qué cambia?',
      blocks: [
        {
          type: 'paragraph',
          text: '**Gratis** procesa las imágenes y los resultados solo dentro de tu navegador. No se envían ni a un servidor ni a un servicio externo. Es la opción más segura para documentos sensibles.',
        },
        {
          type: 'paragraph',
          text: '**Google API** solo envía las imágenes de página que ejecutas directamente a Google Cloud Vision con tu clave de API, y solo cuando lanzas el reconocimiento de texto. Los servidores de Oxstone PDF OCR no reciben esas solicitudes ni las imágenes. El tratamiento de las imágenes enviadas sigue la política de privacidad de Google Cloud.',
        },
        {
          type: 'list',
          items: [
            '**Dónde se guarda la clave de API**: con la opción predeterminada Temporal (sin guardar), la clave está solo en la memoria de la pestaña y desaparece al cerrarla. Con Google Drive se guarda solo en la carpeta exclusiva de la app en tu Drive y se puede cargar en otros dispositivos.',
            '**Sin almacenamiento en servidor**: ni la clave, ni los archivos, ni los resultados se guardan en un servidor.',
          ],
        },
        {
          type: 'callout',
          tone: 'warn',
          title: 'En documentos sensibles, comprueba una vez más',
          text: 'Para documentos que no conviene enviar fuera, como secretos de empresa o información personal, es más seguro usar Gratis u omitir el reconocimiento de texto.',
        },
      ],
    },
    {
      id: 'recommended-flow',
      title: 'Orden recomendado para quien lo prueba por primera vez',
      blocks: [
        {
          type: 'steps',
          items: [
            {
              title: 'Primero reconocer con Gratis',
              text: 'Adjunta un documento, elige **Gratis (Calidad básica)** en reconocimiento de texto y ejecuta. Ajusta solo un idioma en la lista al documento. Si el documento mezcla idiomas, elige Google API.',
            },
            {
              title: 'Comprobar el resultado',
              text: 'En la vista de texto de la página mira cuántas letras están mal. Si son pocas, corrígelas con Editar en la imagen y listo.',
            },
            {
              title: 'Si hay muchos errores, Google API',
              text: 'Si es escritura a mano o hay muchos errores, elige **Google API (Alta calidad)** en Cambiar método y vuelve a ejecutar.',
            },
            {
              title: 'Si no tienes clave de API',
              text: 'Sigue la [guía de clave de API](/guide/api-key/) en sus 5 pasos y en 5–10 minutos tendrás la clave.',
            },
            {
              title: 'Guardar',
              text: 'Tras revisar el resultado, descárgalo como PDF buscable o guárdalo como .txt.',
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'También puedes combinar los dos métodos',
          text: 'Una tarea usa un solo método, pero si divides el trabajo por documentos puedes procesar los fáciles con Gratis y los difíciles con Google API.',
        },
      ],
    },
  ],
  faq: [
    {
      question: '¿Gratis es de verdad gratis?',
      answer:
        'Sí. El reconocimiento Gratis se procesa en tu navegador, así que no tiene coste de uso. Solo necesitas internet la primera vez que se descarga el modelo de reconocimiento.',
    },
    {
      question: '¿Gratis reconoce también la escritura a mano?',
      answer:
        'Gratis está pensado sobre todo para texto impreso, así que casi no reconoce escritura a mano. Para notas a mano y actas de reunión elige Google API (Alta calidad).',
    },
    {
      question: '¿Qué idiomas puedo elegir en Gratis?',
      answer:
        'En Gratis eliges un idioma en el cuadro combinado con búsqueda. Puedes buscar por nombre o código (p. ej., spa, 日本語, francés) y admite más de 40 idiomas, como coreano, inglés, español, japonés, chino, ruso y vietnamita. Si un documento mezcla varios idiomas, usa Google API.',
    },
    {
      question: '¿Por qué Gratis es más lento que Google API?',
      answer:
        'Porque Gratis calcula en tu propio dispositivo, mientras que Google API reparte varias páginas en paralelo en los servidores de Google. Gratis puede tardar varios segundos por página, y durante el reconocimiento salir de la pantalla o cerrar la pestaña puede detenerlo.',
    },
    {
      question: '¿Google API necesita de verdad una tarjeta?',
      answer:
        'Google Cloud exige vincular una cuenta de facturación aunque solo uses el nivel gratuito. Aunque registres la tarjeta, no hay cargo por las primeras 1.000 páginas al mes, y con una alerta de presupuesto puedes usarlo con tranquilidad.',
    },
    {
      question: '¿Se pueden mezclar los dos métodos?',
      answer: 'En una misma tarea solo se elige un método. Si divides el trabajo por documentos puedes lograr el efecto de mezclarlos.',
    },
    {
      question: '¿Qué hago si no tengo clave de API?',
      answer: 'Usa el reconocimiento Gratis o sáltate el reconocimiento de texto y guarda solo un PDF de imágenes.',
    },
    {
      question: 'El resultado ha empeorado respecto a antes.',
      answer: 'Cambia el método y vuelve a ejecutar para actualizar el resultado. En la pantalla de reconocimiento de texto, selecciona un método y ejecútalo otra vez.',
    },
  ],
};

export default freeVsGoogleArticle;
