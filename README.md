# Correo en orden

App web instalable que junta todas tus cuentas de Gmail, Outlook y Hotmail y te enseña solo lo que importa: la publicidad y el ruido salen solos de la bandeja de entrada.

- **Principal** junta lo importante de todas las cuentas de la última semana. Los recibos y avisos, y lo más antiguo, quedan plegados debajo.
- Debajo de cada asunto está la dirección a la que se envió, con un color por cuenta. Toca el icono de persona para ver una sola cuenta.
- En el móvil, desliza un correo a la izquierda para borrarlo. A la derecha lo marcas como **visto**: sale de Principal sin borrarse y queda en **Vistos**; si llega algo nuevo a esa conversación, vuelve. En el PC, los dos botones salen al pasar el ratón.
- Para borrar varios, mantén pulsado un correo o toca el círculo de arriba, marca los que quieras y pulsa **Borrar**. **Todos** marca lo que se ve en pantalla.
- La **lupa** busca a la vez en todo el correo de todas las cuentas conectadas.
- **Promos** reúne la basura, las ofertas y las suscripciones. En Gmail, la basura se saca de la bandeja de entrada, pero no se borra hasta que tú lo digas; si mueves un correo a otro grupo, vuelve a la bandeja.
- **Borrar los…** y **Rechazar** funcionan con un toque, y tienes 10 segundos para deshacerlo.
- **Rechazar** pide la baja, manda los boletines a la papelera y descarta los siguientes cada vez que abres la app.
- Los correos se leen dentro de la app, sin scripts y con las imágenes remotas bloqueadas hasta que pulses **Mostrar imágenes**. Al abrir uno se marca como leído.
- Los grupos son etiquetas en Gmail y categorías en Outlook, así que también los ves allí.
- Si cambias un correo de grupo (al abrirlo), la app recuerda ese remitente. Eso y lo que rechazas se guarda en tu propio Gmail como etiquetas ocultas dentro de «Correo en orden», para que valga en todos tus dispositivos. No las borres.
- No hay servidor: el navegador habla directamente con Google y Microsoft. Para abrir al instante, la app guarda en tu dispositivo remitentes, asuntos y fechas de lo último que viste; nunca el contenido.
- La app no responde ni envía correos.

## 1. Subirla a GitHub

1. Crea un repositorio público, por ejemplo `correo-en-orden`.
2. **Add file → Upload files** y arrastra todos los archivos de esta carpeta (no la carpeta).
3. **Settings → Pages → Deploy from a branch → main / (root) → Save**.
4. En un par de minutos estará en `https://TU-USUARIO.github.io/correo-en-orden/`.

El código no contiene correos, contraseñas ni claves, así que puede ser público.

## 2. Acceso de Google, para Gmail (una vez)

En [Google Cloud Console](https://console.cloud.google.com/):

1. Crea un proyecto.
2. En **APIs y servicios → Biblioteca**, activa **Gmail API**.
3. En **Google Auth Platform**, rellena el nombre de la app y tu correo, y elige público **Externo**.
4. En **Público (Audience)**, déjala en modo de prueba y añade como **usuarios de prueba** todas tus cuentas de Gmail.
5. En **Clientes → Crear cliente → Aplicación web**, añade como **origen de JavaScript autorizado** `https://TU-USUARIO.github.io` (sin nada detrás). Para que funcione en iPhone y para conectar varias a la vez, añade también como **URI de redireccionamiento autorizado** `https://TU-USUARIO.github.io/correo-en-orden/`, con la barra final.
6. Copia el **ID de cliente**. El secreto no hace falta: no lo subas ni lo pegues en ningún sitio.

## 3. Acceso de Microsoft, para Outlook y Hotmail (una vez)

En [Microsoft Entra](https://entra.microsoft.com/):

1. Microsoft exige un directorio para registrar apps. Si tu cuenta no tiene, créalo dándote de alta en Azure.
2. En **Registros de aplicaciones → Nuevo registro**, ponle nombre.
3. En **Tipos de cuenta compatibles**, elige la opción que incluye cualquier directorio **y cuentas personales de Microsoft**.
4. En **URI de redirección**, elige **Aplicación de página única (SPA)** y pon `https://TU-USUARIO.github.io/correo-en-orden/`, con la barra final. Debe coincidir exactamente con la que muestra la app.
5. Registra la app y copia el **Id. de aplicación (cliente)**. No crees ningún secreto.

Una cuenta de un centro de estudios o empresa puede necesitar el permiso de su administrador.

## 4. Usarla e instalarla

1. Pon tus ID de cliente en `config.js` y así no tendrás que pegarlos en cada dispositivo. Si lo dejas vacío, la app te los pide al abrirla.
2. Pulsa **Añadir Gmail** o **Añadir Outlook**. Para las demás cuentas, los tienes en el icono de persona. Google avisará de que la app no está verificada: es normal, porque es tuya.
3. Para instalarla:
   - **Android y PC:** icono de persona → **Instalar la app**, o **Instalar aplicación** en el menú del navegador.
   - **iPhone:** en Safari, **Compartir → Añadir a pantalla de inicio**. Conecta las cuentas dentro de la app ya instalada, porque no comparte datos con Safari.

## Límites

- Google da acceso durante una hora y Microsoft durante 24. Al cerrar la app también se borra el acceso: al volver, toca **Conectar las cuentas**. Si Google quiere confirmar alguna, tendrás que tocarla aparte.
- Clasifica al abrirla o al pulsar Actualizar, no en segundo plano.
- Si solo usas Outlook, los rechazados y lo aprendido se quedan en cada dispositivo.
- Algunas webs de baja piden confirmar. En ese caso tienes el enlace en **Rechazadas**; mientras tanto, la app descarta sus boletines. No puede comprobar si el remitente ha tramitado la baja.
- Lee hasta unos 300 correos por cuenta.
- Clasifica con las reglas de `reglas.js`, sin IA. Puedes editarlas. Los colores están al principio de `estilo.css`.

## Probarla en tu PC

```
python -m http.server 8000
```

Abre `http://localhost:8000/`. Añade `http://localhost:8000` como origen en Google y `http://localhost:8000/` como URI de redirección en Microsoft.
