# Backlog

Contexto, reglas de negocio y decisiones: [CLAUDE.md](CLAUDE.md).

## Fase 1: vender

- [x] 1. Como equipo, quiero definir el stack, para construir sobre una base acordada.
- [x] 2. Como cliente, quiero ver el catálogo de una tienda, armar un carrito y enviarlo por WhatsApp con un botón, para hacer mi pedido. Requiere: #1
- [x] 3. Como dueño, quiero registrarme con correo y contraseña y crear mi tienda con su link y su número de WhatsApp, para recibir pedidos de mis clientes. Requiere: #2
- [x] 4. Como dueño, quiero agregar productos con foto, nombre, descripción y precio, para que aparezcan en mi catálogo. Requiere: #3. Detalle: [documents/historia/#4.md](documents/historia/%234.md)
- [x] 4b. Como dueño, quiero editar el nombre, la descripción, el precio o la foto de un producto, para corregirlo o actualizarlo. Requiere: #4
- [x] 4c. Como dueño, quiero quitar un producto, para que se borre de mi tienda y deje de aparecer en mi catálogo. Requiere: #4
- [x] 4d. Como dueño, quiero desactivar un producto y volver a activarlo, para que mis clientes no lo vean sin tener que quitarlo. Requiere: #4
- [x] 5. Como dueño, quiero definir variantes de un producto, y subvariantes dentro de cada variante, para que el cliente elija la que quiere al agregarla al carrito. Requiere: #4. Detalle: [documents/historia/#5.md](documents/historia/%235.md)
- [x] 5b. Como dueño, quiero que un producto nuevo y sus variantes se guarden juntos, para que, si algo falla a mitad, el producto no quede en mi catálogo sin sus variantes. Hoy se guardan en dos pasos y, si el dueño cancela tras el error, el producto queda a la venta sin opciones. Requiere: #5
- [ ] 5c. Como dueño, quiero que, si al editar un producto se pierde la respuesta del guardado y cambio o quito una variante nueva antes de guardar otra vez, no quede la del primer intento, para que el catálogo muestre solo las variantes que dejé. Al agregar un producto ya está resuelto. Requiere: #5b
- [x] 6. Como dueño, quiero agrupar mis productos en categorías, para que el cliente navegue y filtre el catálogo por ellas. Requiere: #4. Detalle: [documents/historia/#6.md](documents/historia/%236.md)
- [ ] 7. Como dueño, quiero poner descuentos en porcentaje o monto fijo, con fechas opcionales, a un producto o a una categoría, para que el cliente vea el precio rebajado en el catálogo y en el carrito. Incluye ordenar por descuento la tabla de productos del panel. Requiere: #6. Detalle: [documents/historia/#7.md](documents/historia/%237.md)
- [ ] 8. Como dueño, quiero conectar mi número de WhatsApp a la plataforma, para que mi tienda responda en automático. Requiere: #3. Detalle: [documents/historia/#8.md](documents/historia/%238.md)
- [ ] 9. Como cliente, quiero recibir una respuesta automática al enviar mi carrito, para saber que la tienda recibió mi pedido. Requiere: #8. Detalle: [documents/historia/#9.md](documents/historia/%239.md)
- [ ] 10. Como dueño, quiero ver los pedidos de mi tienda y cambiar su estado, incluido cancelado, para darles seguimiento. Requiere: #9. Detalle: [documents/historia/#10.md](documents/historia/%2310.md)
- [ ] 11. Como dueño, quiero elegir qué tipos de envío ofrezco, con su costo fijo y si se suma al pedido, para que el cliente escoja uno con botones en el chat. Requiere: #9. Detalle: [documents/historia/#11.md](documents/historia/%2311.md)
- [ ] 12. Como cliente, quiero llenar mis datos de envío en un formulario que me manda el chat, para que la tienda sepa a quién y dónde entregar. Requiere: #11. Detalle: [documents/historia/#12.md](documents/historia/%2312.md)
- [ ] 12b. Como cliente, quiero ver cómo pagar en la página de mis datos después de enviarlos, para pagar aunque no me llegue el mensaje del chat. Hoy el botón Pagar y los datos del pago manual solo llegan por WhatsApp, y Meta no deja mandarlos si pasaron más de 24 horas desde mi último mensaje. Requiere: #13, #14
- [ ] 13. Como dueño, quiero conectar mi cuenta de Mercado Pago, para que el chat le envíe al cliente un botón de pago y el pedido pase solo a pagado. Requiere: #10. Detalle: [documents/historia/#13.md](documents/historia/%2313.md)
- [ ] 13b. Como dueño, quiero que mi conexión con Mercado Pago se renueve sola antes de los 180 días, para no tener que conectarla otra vez. Hoy el token vence y el chat deja de mandar el botón de pago. Requiere: #13
- [ ] 13c. Como dueño, quiero que un pago con un botón que el chat mandó antes de conectar otra cuenta de Mercado Pago también pase el pedido a pagado, para no revisarlo a mano. Hoy el aviso se lee con la cuenta nueva, no encuentra el pago y solo queda en el log. Requiere: #13
- [ ] 14. Como dueño, quiero guardar mis datos para el pago manual (Yape, Plin o cuenta bancaria), para que el chat se los envíe al cliente y yo vea su comprobante adjunto al pedido. Requiere: #10. Detalle: [documents/historia/#14.md](documents/historia/%2314.md)
- [ ] 15. Como dueño, quiero elegir si mis conversaciones siguen en automático o las atiendo a mano desde mi app de WhatsApp Business, para intervenir cuando haga falta. Requiere: #9. Detalle: [documents/historia/#15.md](documents/historia/%2315.md)

## Fase 2: stock, planes y administración

- [ ] 16. Como dueño, quiero llevar el stock por variante en los productos que lo necesiten, para que se reserve al llegar cada pedido, vuelva si el pedido se cancela y el catálogo muestre lo agotado. Requiere: #5, #10
- [ ] 17. Como dueño, quiero que los pedidos sin pagar se cancelen solos a las 48 horas, para que su stock vuelva al catálogo. Requiere: #16
- [ ] 18. Como dueño, quiero entrar con mi cuenta de Google, para no depender de una contraseña. Requiere: #3
- [ ] 19. Como dueño, quiero empezar con el plan gratuito (100 productos y 100 pedidos al mes) y ver cuánto me queda, para saber cuándo subir de plan. Requiere: #10
- [ ] 20. Como dueño, quiero suscribirme al plan de S/ 30 o S/ 60 con cobro mensual por Mercado Pago, para tener más productos y pedidos ilimitados. Requiere: #19
- [ ] 21. Como administrador, quiero ver y buscar todas las tiendas con su dueño, plan y estado, y crear otros administradores, para gestionar la plataforma. Requiere: #3
- [ ] 22. Como administrador, quiero crear una tienda junto con la cuenta de su dueño, para dar de alta a quien lo necesite. Requiere: #21
- [ ] 23. Como administrador, quiero deshabilitar y rehabilitar una tienda, para detener las cuentas que no deben operar. Requiere: #21
- [ ] 24. Como administrador, quiero asignarle a una tienda un plan de cortesía, sin cobro, para darle más cupo cuando convenga. Requiere: #19, #21
- [ ] 25. Como administrador, quiero crear cupones con un porcentaje de descuento durante cierto número de meses, para que los dueños paguen menos al suscribirse. Requiere: #20, #21
