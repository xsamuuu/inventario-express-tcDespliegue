#!/bin/bash
# Hace lo que cloud-init hace en una instancia EC2 real durante el primer arranque:
#   1. instala la clave pública para poder entrar por SSH como ec2-user
#   2. ejecuta el user-data una sola vez, como root
set -euo pipefail

MARCA=/var/lib/primer-arranque.hecho
[ -f "$MARCA" ] && exit 0

install -d -m 700 -o ec2-user -g ec2-user /home/ec2-user/.ssh
install -m 600 -o ec2-user -g ec2-user /arranque/authorized_keys /home/ec2-user/.ssh/authorized_keys

bash /arranque/user-data.sh > /var/log/cloud-init-output.log 2>&1

# Si solo se recreó el contenedor, Docker conserva en su volumen la aplicación ya desplegada.
# El user-data deja Nginx en el puerto 3000: si la aplicación está en el 3001, se corrige.
if docker inspect inventario-express-3001 >/dev/null 2>&1; then
    sed -i 's/127\.0\.0\.1:3000/127.0.0.1:3001/' /etc/nginx/default.d/inventario.conf
    systemctl reload nginx
fi
touch "$MARCA"
