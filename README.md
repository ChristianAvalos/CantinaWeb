# CantinaWeb

Aplicación de gestión comercial: frontend **React 19 + Vite** en `CantinaWeb/`
y **API Laravel** en `CantinaWeb-Laravel/`, con PostgreSQL en Docker Compose.

```
CantinaWeb/
├── CantinaWeb-Laravel/   API Laravel + PostgreSQL
├── CantinaWeb/           React 19 + Vite + Tailwind
└── docker-compose.yml
```

## Despliegue con Docker

```bash
cp .env.example .env
# Editar APP_URL, VITE_API_URL y VITE_BASE_PATH según dónde se publique.
docker compose up -d --build
```

La primera vez, con la base de datos vacía, hay que crear las tablas y los
datos iniciales:

```bash
docker compose exec backend php artisan migrate --seed --force
```

El `.env` de la raíz (CantinaWeb) es solo para `docker compose` (puertos,
rutas y credenciales de la base). El backend **no requiere** que crees
`CantinaWeb-Laravel/.env` en el servidor: si falta, la imagen lo genera a
partir de `CantinaWeb-Laravel/.env.example` y crea un `APP_KEY` en el build.
Si necesitás configuración propia de Laravel (mail, `APP_KEY` fija, etc.),
creá ese archivo manualmente y se respetará al reconstruir.

Servicios publicados por defecto:

| Servicio | Puerto host | Contenedor |
|----------|-------------|------------|
| Frontend | `3005` | `3000` |
| API      | `8005` | `80` |
| Postgres | `5436` | `5432` |

Las variables `VITE_API_URL` y `VITE_BASE_PATH` se incrustan en el build de
React. Si se cambian, hay que reconstruir el frontend:

```bash
docker compose up -d --build frontend
```

## Publicar bajo un subpath con nginx (`/cantinaWeb`)

Cuando la app se publica detrás de un nginx que enruta por ruta
(ej. `http://165.227.99.27/cantinaWeb`), hay que compilar el frontend con ese
prefijo. En el `.env` de la raíz:

```env
APP_URL=http://165.227.99.27/cantinaWeb
VITE_API_URL=
VITE_BASE_PATH=/cantinaWeb/
```

Con `VITE_API_URL` vacía, el frontend llama a la API en el mismo origen bajo
`/cantinaWeb/api` (sirve igual con http que con https, sin reconstruir si
cambiás de protocolo o dominio). Si preferís una URL absoluta, poné por
ejemplo `VITE_API_URL=http://165.227.99.27/cantinaWeb`; en ese caso hay que
reconstruir el frontend si cambiás el dominio o pasás a https.

```bash
docker compose up -d --build frontend
```

En el nginx del host, delegar al frontend (`3005`) y a la API (`8005`).
El orden importa: las rutas más específicas primero. `CantinaWeb` guarda las
imágenes subidas en `public/img/producto` y `public/img/organizaciones` de
Laravel, que comparten el prefijo `/img/` con los assets estáticos del
frontend; por eso esas dos carpetas se enrutan explícitamente al backend.

```nginx
location = /cantinaWeb {
    return 301 /cantinaWeb/;
}

# API: quita /cantinaWeb y deja /api/... para Laravel
location /cantinaWeb/api/ {
    proxy_pass http://127.0.0.1:8005/api/;
    proxy_set_header Host              $host;
    proxy_set_header X-Real-IP         $remote_addr;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 20m;
}

# Imágenes subidas por los usuarios (Laravel): quita /cantinaWeb
location /cantinaWeb/img/producto/ {
    proxy_pass http://127.0.0.1:8005/img/producto/;
    proxy_set_header Host $host;
}

location /cantinaWeb/img/organizaciones/ {
    proxy_pass http://127.0.0.1:8005/img/organizaciones/;
    proxy_set_header Host $host;
}

# Frontend: quita /cantinaWeb y sirve el build (SPA con fallback)
location /cantinaWeb/ {
    proxy_pass http://127.0.0.1:3005/;
    proxy_set_header Host              $host;
    proxy_set_header X-Real-IP         $remote_addr;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

No hace falta CORS en este esquema: la web y la API quedan en el **mismo
origen** (`http://IP`), y Laravel ya confía en los headers del proxy
(`TrustProxies`), por lo que detecta bien el host, la IP y si es https.

Si preferís que el frontend use el mismo origen sin fijar el host (funciona
igual con http y https), dejá `VITE_API_URL` vacía:

```env
VITE_API_URL=
VITE_BASE_PATH=/cantinaWeb/
```

## Desarrollo local

Requisitos: PHP 8.2+, Composer, Node 20+, PostgreSQL.

```bash
# Backend
cd CantinaWeb-Laravel
composer install
php artisan key:generate
php artisan migrate --seed
php artisan serve            # http://localhost:8000

# Frontend (otra terminal)
cd CantinaWeb
cp .env.example .env.local
npm install
npm run dev                  # http://localhost:5173
```
