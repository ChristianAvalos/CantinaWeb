FROM php:8.5-apache

# Instalar dependencias del sistema
RUN apt-get update && apt-get install -y \
    gnupg2 \
    curl \
    unzip \
    libzip-dev \
    libpng-dev \
    libonig-dev \
    libxml2-dev \
    libssl-dev \
    libcurl4-openssl-dev \
    libpq-dev \
    apt-transport-https \
    lsb-release \
    ca-certificates \
    && docker-php-ext-install zip pdo pdo_mysql pdo_pgsql

# Instalar Composer
RUN curl -sS https://getcomposer.org/installer | php -- --install-dir=/usr/local/bin --filename=composer


# Agregar repositorio de Microsoft para ODBC + Drivers de SQL Server
# RUN curl -sS https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor | tee /etc/apt/trusted.gpg.d/microsoft.gpg >/dev/null && \
#     curl https://packages.microsoft.com/config/debian/11/prod.list > /etc/apt/sources.list.d/mssql-release.list && \
#     apt-get update && ACCEPT_EULA=Y apt-get install -y \
#         msodbcsql18 \
#         unixodbc-dev \
#     && pecl install pdo_sqlsrv \
#     && pecl install sqlsrv \
#     && docker-php-ext-enable pdo_sqlsrv sqlsrv

# Habilitar mod_rewrite (Laravel lo requiere)
RUN a2enmod rewrite

# Copiar el código de Laravel (incluye un .env si lo hay en el contexto)
COPY . /var/www/html

# Para desplegar desde el repo (donde .env no se versiona), si no existe .env
# se crea a partir de .env.example. El docker-compose sobrescribe DB/APP_URL.
RUN if [ ! -f /var/www/html/.env ]; then \
        cp /var/www/html/.env.example /var/www/html/.env; \
    fi

# Instalar dependencias de Composer
RUN composer install --no-dev --optimize-autoloader

# Generar APP_KEY solo si el .env no tiene una clave
RUN grep -qE '^APP_KEY=.+' /var/www/html/.env || php artisan key:generate --force

# Establecer permisos adecuados
RUN chown -R www-data:www-data /var/www/html \
    && chmod -R 755 /var/www/html

# Establecer el DocumentRoot en /var/www/html/public
RUN sed -i 's|DocumentRoot /var/www/html|DocumentRoot /var/www/html/public|' /etc/apache2/sites-available/000-default.conf


EXPOSE 80
