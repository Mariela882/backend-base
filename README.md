# Sistema de Control Académico Universitario

Backend REST en JavaScript con Express 5, Prisma 7 y PostgreSQL. Mantiene el punto de entrada, Prisma singleton, configuración de Prisma y verificación de salud del repositorio base.

## Requisitos

- Node.js 20 o superior y npm
- Una base PostgreSQL accesible (local o Neon)

## Preparar y ejecutar en Windows PowerShell

1. Instala dependencias:

   ```powershell
   npm install
   ```

2. El repositorio incluye `.env.example`. Si todavía no tienes `.env`, crea uno:

   ```powershell
   Copy-Item .env.example .env
   ```

   Si ya existe `.env`, no lo sobrescribas: agrega o ajusta estas variables ahí, conservando su `DATABASE_URL`:

   ```dotenv
   PORT=3000
   CORS_ORIGINS=http://localhost:5173,http://localhost:4173,http://localhost:8888
   DATABASE_URL="postgresql://usuario:password@host.neon.tech/neondb?sslmode=require"
   JWT_SECRET="reemplaza-por-un-secreto-aleatorio-de-al-menos-32-caracteres"
   JWT_EXPIRES_IN=8h
   ```

   `JWT_SECRET` debe tener al menos 32 caracteres. `CORS_ORIGINS` es una lista separada por comas de orígenes completos, sin rutas ni `/` final. No compartas ni subas `.env`.

3. Genera el cliente, sincroniza el esquema y carga los datos de prueba:

   ```powershell
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```

4. Inicia el servidor:

   ```powershell
   npm run dev
   ```

   La API queda disponible en `http://localhost:3000`. Comprueba la conexión con:

   ```powershell
   curl.exe http://localhost:3000/api/health
   ```

   También puedes ejecutar `npm start` para iniciarlo sin modo de desarrollo.

## Despliegue de producción (Render + Neon)

El backend es un servicio Node persistente (también sostiene SSE), no una función serverless. Para desplegarlo en Render:

1. Crea el sitio Netlify para conocer su dominio HTTPS. Sube el backend a GitHub y crea en Render un **Web Service** desde su repositorio. Si comparte repositorio con el frontend, establece **Root Directory** como `backend-base`; si está separado, usa la raíz.
2. Usa Node 22, Build Command `npm ci --include=dev && npm run db:generate`, Start Command `npm start` y Health Check Path `/api/health`.
3. En las variables de entorno de Render configura:
   - `NODE_ENV=production`
   - `DATABASE_URL`: cadena de conexión Neon PostgreSQL con SSL. No la guardes en el repositorio.
   - `JWT_SECRET`: secreto aleatorio de al menos 32 caracteres. Puedes generarlo con `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"` y guardarlo solo en Render.
   - `CORS_ORIGINS`: origen HTTPS exacto de Netlify, sin ruta ni `/` final. Separa por coma cada dominio adicional.
   - `JWT_EXPIRES_IN=8h` (opcional). Render asigna `PORT`; el servicio lo respeta.
4. Verifica `https://<servicio>.onrender.com/api/health`. El servicio exige `DATABASE_URL`, `JWT_SECRET` de al menos 32 caracteres y `CORS_ORIGINS` HTTPS al arrancar en producción.

La base debe tener el esquema Prisma antes de atender tráfico. Si es una Neon nueva, aplica `npm run db:push` una sola vez contra esa base desde un entorno seguro. Ejecuta `npm run db:seed` solo en una base demo vacía; no lo uses sobre datos reales. Los errores internos se registran en el servidor y el API responde con un mensaje genérico, sin exponer stack traces ni credenciales.

## Cuentas de prueba

Las contraseñas se guardan con scrypt; el seed es idempotente y crea las cuentas, aulas, semestre vigente, materias, inscripciones, rúbricas, algunas notas y asistencias.

| Rol | Correo | Contraseña | C.I. |
| --- | --- | --- | --- |
| Docente | `docente@academico.test` | `Docente2026!` | No aplica |
| Estudiante | `estudiante1@academico.test` | `Estudiante2026!` | `9000001` |
| Estudiante | `estudiante2@academico.test` | `Estudiante2026!` | `9000002` |
| Estudiante | `estudiante3@academico.test` | `Estudiante2026!` | `9000003` |

No existe una ruta de registro público. Las cuentas se provisionan administrativamente mediante semillas o mecanismos privados.

## Rutas principales

Todas las respuestas están en JSON, excepto el flujo SSE. Los listados aceptan `page` y `pageSize`; el tamaño por defecto es 10 y nunca supera 10.

### Acceso

- `POST /api/auth/login` — `{ "email": "...", "password": "..." }`. Devuelve token JWT y rol.
- `GET /api/health` — estado del servidor y conexión PostgreSQL.

En las rutas protegidas envía `Authorization: Bearer <token>`.

### Docente

Todas las rutas requieren el rol `docente` y comprueban que la materia pertenezca al docente autenticado.

- `GET /api/teacher/subjects` — materias asignadas del semestre actual.
- `GET /api/teacher/subjects/:subjectId/students` — lista paginada de estudiantes inscritos, incluyendo C.I.
- `PUT /api/teacher/subjects/:subjectId/calendar`

  ```json
  {
    "start": "2026-08-03",
    "end": "2026-12-18",
    "classDays": [1, 3, 5]
  }
  ```

  `classDays` usa 1 para lunes hasta 5 para viernes; sábado y domingo no son válidos. Si el cambio excluiría asistencias existentes, responde `409` con `requiresConfirmation: true`. Repite la solicitud con `"confirmDiscardOutOfCalendar": true` para confirmar que esos registros se eliminen.

- `PUT /api/teacher/subjects/:subjectId/rubrics` — envía `rubrics`, con una entrada por categoría (`ACTIVIDADES`, `EXAMENES`, `PROYECTOS`, `PARTICIPACION`), `itemCount` y `weight`. La suma de pesos debe ser 100.
- `PUT /api/teacher/subjects/:subjectId/grades` — `{ "grades": [{ "studentId": 2, "category": "ACTIVIDADES", "itemNumber": 1, "score": 85 }] }`. Las notas válidas van de 0 a 100.
- `PUT /api/teacher/subjects/:subjectId/attendance` — `{ "attendance": [{ "studentId": 2, "date": "2026-08-03", "status": "Presente" }] }`. Estados: `Presente`, `Falta`, `Retraso`, `Licencia`.

Los cambios de calendario, rubros, notas y asistencia emiten eventos en tiempo real para los clientes conectados y autorizados de esa materia.

### Estudiante

Todas las rutas requieren el rol `estudiante` y solo muestran sus propias inscripciones del semestre vigente.

- `GET /api/student/subjects` — materias inscritas, nota, asistencia y alerta.
- `GET /api/student/subjects/:subjectId` — notas por ítem y registros de asistencia de una materia propia.

Solo el estado `Falta` cuenta como inasistencia. La alerta aparece si las faltas superan el 20% de los días lectivos configurados. Muestra faltas, nota acumulada y puntos que faltan para 51; si la nota máxima alcanzable es menor que 51, informa: `Ya no alcanzas los 51 puntos aunque saques 100 en lo que falta`.

La nota acumulada considera los ítems aún no calificados como cero; la nota final y el estado de aprobación se informan cuando todos los ítems configurados tienen calificación. La participación forma parte de los 100 puntos y no es un bono adicional.

### Tiempo real (SSE)

- `GET /api/realtime/events?subjectId=:subjectId` — requiere JWT y acceso válido a esa materia. Los mensajes `calendar.updated`, `rubrics.updated`, `grades.updated` y `attendance.updated` no contienen información personal.

Para navegador, consume el flujo con `fetch` y `Authorization: Bearer ...`, ya que `EventSource` no permite configurar ese encabezado de autorización.

## Pruebas

```powershell
npm test
```

Las pruebas unitarias cubren cálculo de días lectivos, calificaciones ponderadas, nota máxima alcanzable y umbral de inasistencia.
