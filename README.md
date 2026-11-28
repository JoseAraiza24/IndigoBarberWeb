# Indigo Barber Web

Versión web de Indigo Barber para el proyecto de Pruebas y Aseguramiento de la Calidad de Software. Usa Astro con renderizado en servidor, Bun para instalar dependencias, Node.js para ejecutar el servidor y SQLite con Knex para persistir los datos.

## Inicio local

Requisitos: Bun y Node.js 24 o posterior.

```sh
bun install --frozen-lockfile
bun run dev
```

Abre [http://127.0.0.1:4321](http://127.0.0.1:4321). En el primer acceso, crea un usuario administrador y una contraseña de prueba de al menos diez caracteres. Los siguientes accesos usan esa misma cuenta. Desde **Configuración → Cuentas** se puede crear una cuenta de barbero vinculada a su agenda.

Para compilar y ejecutar el servidor:

```sh
bun run build
bun run start
```

La base nueva se crea en `data/indigo-web.sqlite` y se carga con clientes, barberos, servicios, productos y citas ficticios. Las citas de ejemplo están en el 19 de octubre de 2026. Usa `INDIGO_DB_PATH` con un archivo nuevo para repetir pruebas desde un estado inicial. Configura `INDIGO_DEMO=0` antes del primer inicio para crear una base vacía.

El sistema incluye agenda diaria y semanal, creación y reprogramación de citas, gestión de clientes, horarios y bloqueos, catálogos, existencias, caja, venta, historial de tickets y descarga de recibos PDF. Los cobros son registros de la aplicación. Para imprimir, se abre la vista del ticket con el diálogo del navegador.

## Casos para Selenium IDE

Los cinco defectos están activos por defecto. El modo de comparación aplica el comportamiento esperado con `INDIGO_QA_BUGS=0 bun run dev`. Para cambiar de modo, detén primero el servidor de Astro. También puedes ejecutar el servidor compilado en otro puerto con `INDIGO_QA_BUGS=0 PORT=4322 bun run start`. Usa un archivo SQLite distinto con `INDIGO_DB_PATH` si quieres que cada instancia tenga sus propios datos.

Precondiciones de la tabla: inicia sesión como administrador y usa los datos ficticios de una base nueva. En Selenium IDE, configura la URL base `http://127.0.0.1:4321`. Los selectores CSS corresponden a los controles visibles.

| Caso | Pasos | Comportamiento esperado | Comportamiento en modo QA |
| --- | --- | --- | --- |
| QA-01 · Agenda | En Agenda, cambia a otra fecha. Pulsa **Hoy** (`#today`). Comprueba el valor de `#agenda-date`. | Muestra la fecha actual de Ciudad de México. | Abre la fecha de mañana. |
| QA-02 · Clientes | En Clientes, escribe ` Cliente 01 ` en `#client-search`, con un espacio antes y otro después. Revisa `#client-rows`. | Aparece Cliente 01. | La tabla indica que no se encontraron clientes. |
| QA-03 · Inventario | En Inventario, escribe `PR-001` en `#inventory-search`. Revisa `#inventory-rows`. | Aparece Cera mate, cuyo código es PR-001. | La tabla indica que no hay productos para ese filtro. La búsqueda por nombre sigue disponible. |
| QA-04 · Punto de venta | Escribe `Corte clásico` en `#catalog-search`, añádelo a la venta y pulsa **Vaciar** (`#clear-order`). | El carrito queda vacío y el catálogo se muestra sin el término de la venta anterior. | Se vacía el carrito, pero el término queda en el buscador. |
| QA-05 · Tickets | Registra una venta ficticia. Abre **Tickets** (`#show-tickets`), elige una fecha sin ventas, como el 1 de enero de 2000, y pulsa **Buscar** dentro de `#ticket-search`. Revisa `#ticket-rows`. | No se muestran ventas de otras fechas. | El listado conserva tickets que corresponden a otros días. |

Para preparar QA-05, abre caja con un fondo ficticio, añade **Corte clásico**, elige **Continuar al cobro** y registra $250 de efectivo ficticio. Cierra la vista del ticket antes de abrir el historial. Para que el caso aparezca fallido en Selenium IDE, valida el comportamiento esperado de la tabla.

### Proyecto reproducible de Selenium IDE

El proyecto [IndigoBarberWeb.side](IndigoBarberWeb.side) usa el puerto 4323. Ese servidor tiene una base de datos ficticia independiente. En una terminal, desde la carpeta del proyecto, ejecuta:

```sh
bun install --frozen-lockfile
bun run build
INDIGO_QA_BUGS=1 INDIGO_DEMO=1 INDIGO_DB_PATH=data/selenium-qa.sqlite PORT=4323 bun run start
```

En otra terminal, desde la misma carpeta, prepara el administrador, abre el turno de caja y crea el ticket inicial V-1:

```sh
node scripts/preparar-selenium.mjs
```

Abre el archivo `.side` en Selenium IDE de Zen y ejecuta las dos suites. Para comparar sin defectos, detén el servidor de pruebas y vuélvelo a iniciar con `INDIGO_QA_BUGS=0`. Vuelve a cargar la página en la herramienta antes de ejecutar. Las credenciales del proyecto son ficticias y corresponden exclusivamente a esta instancia local.
