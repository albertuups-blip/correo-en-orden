// Reglas que deciden a qué grupo va cada correo. Puedes editarlas a tu gusto.
// correo = { de, nombre, asunto, texto, fecha, baja, promo }
// baja = trae cabecera List-Unsubscribe; promo = Gmail lo ha puesto en Promociones
(function (global) {
  'use strict';

  const CURSO = /\b(cesur|asir|campus virtual|aula virtual|moodle|convalidaci[oó]n|profesor(a|es)?|ex[aá]men(es)?|calificaci[oó]n(es)?|entrega de (la )?tarea|expediente acad[eé]mico)\b/i;
  const TRABAJO_REMITENTE = /(infojobs|indeed|sepe\.es|randstad|adecco|manpower|jobtoday|itevelesa|telepizza)/i;
  const TRABAJO = /\b(n[oó]mina|candidatura|oferta de empleo|ofertas de trabajo|entrevista de trabajo|contrato laboral|vacante|finiquito|vida laboral)\b/i;
  const RUIDO = /(tu opini[oó]n|opina sobre|valora (tu|la|el)|c[oó]mo calificar|qu[eé] tal tu [uú]ltima|racha|adivina qui[eé]n|me gusta|public[oó]:|compartido el mismo|recomendad[oa]s? para ti|sugerencias para|tu resumen de|resumen del a[nñ]o|acaba de recomendar|dale un vistazo a tus estad)/i;
  const CODIGO = /(c[oó]digo de (inicio|acceso|verificaci)|tu c[oó]digo|verification code|c[oó]digo que necesitas)/i;
  const IMPORTANTE = /(cambios recientes en tu cuenta|seguridad|security|incidente|contrase[nñ]a|password|reseteo de clave|verifica|iniciado sesi[oó]n|inicio de sesi[oó]n|login detected|datos de tu cuenta|se ha recuperado|pago|payment|paga en \d|factura|invoice|recibo|receipt|ticket digital|tu ticket|pedido|\border\b|env[ií]o|paquete|entrega|delivered|reserva|booking|recordatorio|\bcita\b|tu viaje|vuelo|embarque|extracto|reembolso|devoluci[oó]n|desistimiento|gracias por (tu )?compra|condiciones (del|de) (servicio|uso)|pol[ií]tica de privacidad|privacidad|multa|notificaci[oó]n electr[oó]nica|cita previa|conservar su|registration|\d+[.,]\d{2} ?€$)/i;
  const OFERTA = /(oferta|descuento|rebaja|cup[oó]n|on sale|\bsale\b|discount|\boff\b)/i;
  const CIFRA = /(\d{1,2}\s?%|\d+([.,]\d{2})? ?(€|eur\b))/i;
  const DESEADOS = /(lista de deseados|wishlist)/i;
  const HUECO = /(alibaba|aliexpress|temu\.|compra (un|1) a[nñ]o|\b(por )?0 ?€|[uú]ltimas unidades|stock se agota)/i;

  // Remitentes de publicidad que no traen la marca de boletín
  const PUBLI = /(^recommendations?@|^marketing@|^promo(ciones|s)?@|^remind@|^newsletters?@|@discover\.|@sales\.|@news(letters?)?\.|@offers?\.|@ofertas\.|@marketing\.|@promo(s|ciones)?\.|@(notice|email)\.alibaba\.)/i;
  const esPubli = c => !!(c.baja || c.promo || PUBLI.test(c.de || ''));
  // Avisos de una cuenta tuya: nunca son una suscripción que rechazar
  const CUENTA = /(@accounts?\.|contrase[nñ]a|password|verifica)/i;
  const esBoletin = (c, grupo) => (grupo === 'ofe' || grupo === 'bor') && esPubli(c) && !CODIGO.test((c.asunto || '') + ' ' + (c.texto || '')) && !CUENTA.test((c.de || '') + ' ' + (c.asunto || ''));

  function clasificar(c, ahora = Date.now()) {
    const asunto = c.asunto || '', todo = asunto + ' ' + (c.texto || ''), de = c.de || '', publi = esPubli(c);
    const viejo = ahora - new Date(c.fecha).getTime() > 864e5;
    if (/cesur/i.test(de) || CURSO.test(todo)) return 'cur';
    if (TRABAJO_REMITENTE.test(de) || TRABAJO.test(asunto)) return 'tra';
    if (CODIGO.test(todo)) return viejo ? 'bor' : 'imp'; // un código recién llegado sí importa
    if (/nuevo mensaje del vendedor/i.test(asunto)) return 'imp';
    if (RUIDO.test(todo)) return 'bor';
    if (DESEADOS.test(todo)) return 'ofe';
    if (HUECO.test(de + ' ' + todo) && publi) return 'bor';
    // En publicidad solo cuenta el asunto; en el resto, también el texto.
    if (IMPORTANTE.test(publi ? asunto : todo)) return 'imp';
    if (OFERTA.test(todo) && CIFRA.test(todo)) return 'ofe';
    return publi ? 'bor' : 'imp';
  }

  // Dentro de lo importante, lo que solo informa (recibos, entregas, condiciones) va a «Avisos y recibos».
  const ATENCION = /(acci[oó]n necesaria|para ser recogido|error en el pago|pago (rechazado|fallido|pendiente)|no ha podido ser entregado|incidente de seguridad|security update|alerta de seguridad|se ha recuperado|contrase[nñ]a|password|se ha modificado|lo que debe hacer|act[uú]a ahora|caduca|vence|[uú]ltimo aviso|requiere|third-party|nuevo mensaje|recordatorio|reserva|\bcita\b|vuelo|embarque)/i;
  const AVISO = /(ticket digital|\d+[.,]\d{2} ?€$|recibo|receipt|gracias por (tu )?compra|has compartido algunos datos|condiciones (del|de)|terms of service|pol[ií]tica de privacidad|documentos legales|extracto|se ha procesado|est[aá] en camino|delivered|entregad[oa]|se ha enviado|factura|pedido|notificaci[oó]n de entrega|€ eur|ajustes de privacidad|tu viaje del|revisa la configuraci[oó]n|bienvenid|perfil ya puede|plan de paga|desistimiento|llegar[aá] hoy|programado para)/i;
  const esAviso = c => !ATENCION.test(c.asunto || '') && (AVISO.test(c.asunto || '') || /^ticket_digital@/i.test(c.de || ''));

  // Código para iniciar sesión: devuelve el número si se ve en el resumen, '' si no, y null si no es un correo de código.
  function codigo(c) {
    const todo = (c.asunto || '') + ' ' + (c.texto || ''); if (!CODIGO.test(todo)) return null;
    return (todo.match(/(?<![\w.,/-])\d{4,8}(?![\w/-]|[.,]\d)/g) || []).find(n => !/^(19|20)\d\d$/.test(n)) || '';
  }

  global.codigo = codigo; global.clasificar = clasificar; global.esAviso = esAviso; global.esBoletin = esBoletin;
  if (typeof module !== 'undefined') module.exports = { clasificar, esBoletin, esAviso, codigo };
})(typeof window !== 'undefined' ? window : globalThis);
