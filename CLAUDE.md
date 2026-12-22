# Tienda WP

Plataforma para varias tiendas en Perú. Cada dueño se registra, crea su tienda y publica un catálogo web (no es una landing) en un link propio. El cliente compra como invitado: arma un carrito en el catálogo y lo envía por WhatsApp. En el chat elige el envío, deja sus datos y paga con Mercado Pago o con un pago manual.

Backlog: [BACKLOG.md](BACKLOG.md)

## Stack

| Pieza | Herramienta | Por qué |
| --- | --- | --- |
| Lenguaje | TypeScript | Next.js, Supabase y Mercado Pago lo soportan de base. |
| Catálogo | Next.js | Decidido al definir el proyecto. |
| Panel del dueño y del administrador | La misma app Next.js | Una sola app que desplegar. |
| Base de datos | Supabase | Decidido al definir el proyecto. |
| Inicio de sesión | Supabase Auth | Ya trae correo y contraseña, y Google. |
| Fotos de productos | Supabase Storage | Viene incluido con Supabase. |
| Mensajes que llegan de WhatsApp y avisos de pago de Mercado Pago | Rutas de API de la app Next.js | No hace falta otro servicio. |
| Tareas programadas (cancelar a las 48 horas) | Supabase Cron | Corre junto a la base de datos. |
| Hosting | Vercel | Es el hosting natural de Next.js. En producción va el plan de pago, porque el gratis no permite uso comercial. |
| Estilos | Tailwind CSS | Rápido para armar el catálogo y los paneles. |
| Pruebas | Vitest y Playwright | Vitest para la lógica y Playwright para los flujos completos en el navegador. |
| Pagos | Mercado Pago | Pasarela elegida para el proyecto. |
| WhatsApp | Plataforma de WhatsApp Business de Meta, con coexistencia | Permite el chat automático sin que el dueño deje su app. |

## Convenciones del código

- Los nombres del dominio van en español: tablas, columnas y componentes (`tiendas`, `precio_centimos`, `Carrito`).
- Los precios se guardan en céntimos, como números enteros.
- Las validaciones viven en la base de datos, como restricciones con nombre (por ejemplo, `tiendas_slug_key`). La app solo traduce el nombre de la restricción a un mensaje para el usuario.
- Cada tabla nueva en `public` empieza con `revoke all on … from anon, authenticated;` antes de sus `grant`: Supabase da todos los permisos por defecto, y los permisos por columna no limitan nada sin ese `revoke`.
- Next.js 16.5 tiene `cacheComponents` activo: los datos que cambian en cada visita se leen dentro de `<Suspense>`, con un texto de carga.
- Antes de usar una API de Next.js, revisa `node_modules/next/dist/docs/` (ver [AGENTS.md](AGENTS.md)): esta versión es más nueva que lo que el modelo conoce.
- El diseño se piensa primero para celular. Las pruebas e2e corren en computadora y en celular (Pixel 7).
- Supabase local (`npx supabase start`, con Docker) es para desarrollar y para las pruebas; la nube es producción. `.env.local` apunta a local, y Next y Playwright lo usan en lugar de `.env`.
- Las migraciones se prueban en local (`npx supabase db reset` las aplica junto con los datos de ejemplo) y se suben a la nube con `npx supabase db push --remote`.
- La configuración de la nube se cambia en el panel de Supabase. `npx supabase config push` solo después de revisar `npx supabase config diff`: `config.jsonc` tiene valores que solo sirven en local, como el límite de registros.
- Si `supabase start` pide una imagen `postgrest:v17.1` que no existe, mueve `supabase/.temp/rest-version`: es la versión de la nube, que no está publicada para local.
- Los datos de ejemplo (`supabase/seed.sql`) son solo para local. No se cargan en la nube: sus teléfonos pueden ser de personas reales.
- El registro y la entrada van del navegador directo a Supabase, no por el servidor: Supabase limita los intentos por dirección IP, y desde Vercel todos los dueños compartirían el mismo límite.
- La clave secreta de Supabase solo se usa en el servidor, en `lib/supabase/admin.ts`, para lo que llega de Meta y de Mercado Pago, para los tokens y para el formulario de datos del cliente (entra sin sesión, con el enlace secreto de su pedido), y en las pruebas. El resto de la app usa la sesión del dueño y sus reglas de acceso.

## Decisiones caras de cambiar

- **Varias tiendas**, cada una con su link propio dentro de la plataforma.
- **Chat mixto con coexistencia:** el primer mensaje es automático; después, automático o manual. En modo manual el dueño contesta desde su app de WhatsApp Business.
- **El dinero de las ventas va directo al dueño:** la plataforma no lo toca ni cobra comisión.
- **Productos con variantes**, y stock por variante.
- **Planes con límites** de productos y de pedidos.

## Reglas de negocio

### Tiendas y cuentas

- Solo Perú. Precios en soles (PEN).
- Cada cuenta tiene una sola tienda, y solo la maneja el dueño.
- Cada número de WhatsApp pertenece a una sola tienda. Si otra tienda lo escribió al crearse, pasa a la que lo conecta con Meta.
- El dueño se registra con correo y contraseña, o con Google.
- Cada tienda tiene su propio link dentro de la plataforma (por ejemplo, `plataforma.com/mi-tienda`). No hay directorio de tiendas.
- El cliente compra como invitado.

### Catálogo y productos

- Producto: foto, descripción (ahí el dueño agrega más detalles) y precio. Tiene variantes, y puede estar en varias categorías o en ninguna.
- Las variantes pueden tener subvariantes (solo dos niveles). Cada una tiene nombre, y precio y descripción opcionales: sin precio, usa el de arriba.
- El cliente navega y filtra el catálogo por categorías.
- El dueño puede desactivar un producto: los clientes no lo ven en el catálogo, y el dueño lo ve en su panel como desactivado. Desactivar no es quitar: quitar un producto lo borra.

### Descuentos

- Por producto o por categoría, uno cada uno. En porcentaje (entero, de 1 a 99) o monto fijo. Fechas de inicio y de fin opcionales: son días, en la hora de Lima, y los dos cuentan.
- Un monto fijo igual o mayor que un precio no se aplica a ese precio.
- Si un producto tiene un descuento propio y otros por sus categorías, se aplica solo el mayor.

### Stock

- Se lleva por variante, y el dueño lo activa por producto.
- Un producto agotado se muestra como "agotado" y no se puede agregar al carrito.
- Se descuenta cuando el pedido llega al chat (*reservado*) y vuelve si el pedido se cancela.

### Pedidos

- El pedido se crea cuando el mensaje con el carrito llega al chat, no al tocar el botón del catálogo.
- Estados:
  - *reservado*: el carrito llegó al chat.
  - *falta pago*: el cliente eligió el envío y dejó sus datos.
  - *pagado*, *por enviar*, *enviado*, *entregado*.
  - *cancelado*.
- El dueño cambia los estados libremente, sin un orden obligatorio (por ejemplo, un recojo pasa de *pagado* a *entregado*). La excepción es *pagado*, que se marca solo cuando Mercado Pago confirma el pago.
- A las 48 horas de llegar, un pedido sin pagar pasa solo a *cancelado*, su stock vuelve y su link de Mercado Pago deja de funcionar.
  - En modo automático, si el cliente ya envió su comprobante, el pedido no se cancela y espera la revisión del dueño.
  - En modo manual, el dueño tiene que marcarlo como pagado antes de las 48 horas.

### Envío

- Tipos: delivery, recojo en tienda y agencia. El dueño elige cuáles ofrece, con un costo fijo por tipo, y si ese costo se suma al pedido.
- El cliente elige el tipo con botones en el chat. Después, el chat le manda el enlace a un formulario web para sus datos. No es un formulario dentro del chat (WhatsApp Flows): Meta pide verificaciones que no confirma para cada tienda ni con coexistencia.
- Datos de envío:
  - Siempre: nombre y documento (DNI o carnet de extranjería). El teléfono viene de WhatsApp.
  - Delivery: dirección.
  - Agencia: qué agencia y la ciudad de destino.
  - Recojo en tienda: no se pide dirección; se muestra la dirección de la tienda.

### Chat de WhatsApp

- El botón del catálogo abre WhatsApp con el carrito como mensaje.
- El número de cada tienda se conecta a la plataforma de WhatsApp Business de Meta con coexistencia: el dueño sigue usando la app WhatsApp Business en su teléfono, con el mismo número. Un número personal tiene que pasarse antes a WhatsApp Business.
- El primer mensaje siempre es automático. Después, el dueño configura para todas sus conversaciones si siguen en automático o en manual.
- En modo manual, el dueño contesta desde su app; no hay bandeja de chats en la plataforma. La plataforma solo registra el pedido con su carrito. El dueño resuelve el envío, los datos y el pago en el chat, y cambia los estados en el panel.
- Cada dueño paga a Meta sus mensajes con su propio medio de pago. Ese costo no está incluido en el plan. Desde el 1 de octubre de 2026, Meta da 1,000 respuestas gratis al mes por número y cobra desde la 1,001 (confirmado el 21 de diciembre de 2026).

### Pagos

- El dueño elige qué formas de pago ofrece: Mercado Pago, pago manual o ambas.
- **Mercado Pago:**
  - El dueño conecta su propia cuenta y el dinero le llega directo.
  - El chat envía un botón de pago, y el pedido pasa solo a *pagado* cuando Mercado Pago confirma.
  - Acepta tarjeta, Yape, saldo de Mercado Pago y PagoEfectivo.
  - El tope de Yape por pago (S/ 500, S/ 900 o S/ 2,000) lo configura el cliente en su app.
- **Pago manual:**
  - El dueño guarda una sola vez sus datos de pago (Yape, Plin o cuenta bancaria). En modo automático, el chat se los envía al cliente que elige pagar así; en modo manual, se los envía el dueño.
  - El cliente envía el comprobante por el chat; en modo automático, queda adjunto al pedido.
  - El dueño revisa el comprobante y marca el pedido como *pagado*.

### Planes

| Plan | Precio | Objetos | Operaciones |
| --- | --- | --- | --- |
| Gratuito | S/ 0 | 100 | 100 al mes |
| S/ 30 | S/ 30 al mes | 500 | Ilimitadas |
| S/ 60 | S/ 60 al mes | 900 | Ilimitadas, más funciones de IA por definir |

- Un objeto es un producto, activo o desactivado; las variantes no suman. Una operación es un pedido que llega al chat, y el límite se reinicia cada mes.
- Todo dueño nuevo empieza en el plan gratuito.
- Cuando una tienda gratuita llega a 100 pedidos en el mes, el botón del carrito se desactiva con el aviso "la tienda no está recibiendo pedidos por ahora". Sigue así hasta el mes siguiente o hasta que el dueño suba de plan, y el dueño ve un aviso en su panel.
- Los planes de pago se cobran cada mes por Mercado Pago, con un cargo automático a la tarjeta del dueño. Este dinero sí es de la plataforma.
- Si el cobro falla, la tienda pasa al plan gratuito al terminar el mes ya pagado, sin días de gracia.
- Si una tienda pasa a un plan con menos cupo, los productos que sobran se ocultan, sin borrarse. El dueño elige cuáles quedan visibles; mientras no elija, se ocultan los más recientes.
- Los precios y los límites de los planes son fijos.

### Administrador

- Puede haber varios administradores. Solo un administrador puede crear a otro.
- Ve y busca todas las tiendas, con su dueño, plan y estado.
- Crea una tienda junto con la cuenta de su dueño y le entrega el acceso. No edita los productos ni los pedidos de las tiendas.
- Deshabilita y rehabilita tiendas. Una tienda deshabilitada:
  - muestra "tienda no disponible" en su catálogo;
  - deja de responder en automático;
  - no deja entrar al dueño a su panel;
  - deja de cobrar la suscripción;
  - conserva sus datos.
- Asigna a una tienda un plan de cortesía, sin cobro, hasta que él lo vuelva a cambiar.
- Crea cupones con un porcentaje de descuento durante cierto número de meses. El dueño los ingresa al suscribirse.

## Riesgos por verificar

- Meta no confirma que la coexistencia esté disponible en Perú; fuentes externas solo excluyen a Nigeria y Sudáfrica. Si no lo está, hay que revisar el modo manual.
- No está documentado si Yape funciona cuando el pago se crea en nombre de la cuenta de cada dueño.
- Para conectar los números de las tiendas, la plataforma tiene que verificarse ante Meta como proveedor (Tech Provider).

## Fuera de alcance por ahora

- Directorio de tiendas y dominio propio.
- Empleados con acceso al panel.
- Entrar con número de teléfono (se podría agregar más adelante).
- Tarifas de envío por zona.
- Reembolsos.
- Bandeja de chats en la plataforma.
- Avisos automáticos al cliente cuando cambia el estado del pedido.
- Funciones de IA del plan de S/ 60.
- Editar los precios y los límites de los planes.
- Métricas y reportes para el administrador.
- Comisiones sobre las ventas.
