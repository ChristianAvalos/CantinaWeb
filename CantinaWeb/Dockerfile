# Etapa de build
FROM node:20-bookworm-slim AS build

WORKDIR /app
COPY . .

ARG VITE_API_URL=http://localhost:8005
ARG VITE_BASE_PATH=/
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_BASE_PATH=$VITE_BASE_PATH

RUN npm install
RUN npm run build

# Etapa final: usar "serve" para servir el contenido estático de Vite
FROM node:20-bookworm-slim

WORKDIR /app

# Instalar "serve" globalmente
RUN npm install -g serve

# Copiar el resultado del build
COPY --from=build /app/dist .

# Exponer el puerto 3000 (o el que quieras)
EXPOSE 3000

# Comando para servir
CMD ["serve", "-s", ".", "-l", "3000"]
