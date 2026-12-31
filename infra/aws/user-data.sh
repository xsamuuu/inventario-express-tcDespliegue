#!/bin/bash
# user-data de la instancia: EC2 lo ejecuta una sola vez, como root, en el primer arranque.
# Deja el servidor listo: Docker para correr la aplicación y Nginx publicándola en el puerto 80.
set -euxo pipefail

dnf install -y docker nginx

# Docker, con permiso para que ec2-user lo use sin sudo
systemctl enable --now docker
usermod -aG docker ec2-user

# Nginx recibe en el puerto 80 y reenvía a la aplicación, que solo escucha dentro del servidor.
# desplegar.sh alterna este puerto entre 3000 y 3001 en cada despliegue.
cat > /etc/nginx/default.d/inventario.conf <<'EOF'
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
EOF
nginx -t
systemctl enable --now nginx

# Carpeta donde el pipeline deja el script de despliegue
install -d -o ec2-user -g ec2-user /opt/inventario
