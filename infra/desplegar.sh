#!/bin/bash
# Se ejecuta EN EL SERVIDOR. El pipeline lo copia a /opt/inventario y lo llama por SSH:
#     bash desplegar.sh inventario-express-ec2:1.1.0-5
#
# Despliegue azul/verde: la versión nueva arranca en el puerto libre (3000 o 3001) mientras
# la actual sigue atendiendo. Si responde en /health, Nginx pasa a apuntar a ella y se retira
# la anterior. Si no responde, se descarta y los usuarios no notan nada.
set -euo pipefail

IMAGEN="$1"
NOMBRE=inventario-express
NGINX=/etc/nginx/default.d/inventario.conf

quitar() {  # elimina el contenedor de ese puerto, si existe
    docker rm -f "$NOMBRE-$1" >/dev/null 2>&1 || true
}

ACTIVO=$(grep -oE '127\.0\.0\.1:[0-9]+' "$NGINX" | cut -d: -f2)
LIBRE=$([ "$ACTIVO" = 3000 ] && echo 3001 || echo 3000)
ACTUAL=$(docker inspect -f '{{.Config.Image}}' "$NOMBRE-$ACTIVO" 2>/dev/null || true)
echo "Versión en línea: ${ACTUAL:-ninguna} (puerto $ACTIVO)"
echo "Versión nueva:    $IMAGEN (puerto $LIBRE)"

quitar "$LIBRE"
docker run -d --name "$NOMBRE-$LIBRE" -p "127.0.0.1:$LIBRE:3000" "$IMAGEN" >/dev/null

for _ in $(seq 1 60); do
    if curl -fsS "http://127.0.0.1:$LIBRE/health" >/dev/null 2>&1; then
        # Nginx recarga sin cortar conexiones; la versión anterior termina lo que esté atendiendo
        sudo sed -i "s/127\.0\.0\.1:$ACTIVO/127.0.0.1:$LIBRE/" "$NGINX"
        sudo nginx -t -q
        sudo systemctl reload nginx
        sleep 2
        quitar "$ACTIVO"
        docker update --restart unless-stopped "$NOMBRE-$LIBRE" >/dev/null
        echo "DESPLIEGUE CORRECTO: $IMAGEN está en línea"

        # Conserva las tres imágenes más recientes, por si hay que volver atrás
        for vieja in $(docker images "${IMAGEN%:*}" --format '{{.Repository}}:{{.Tag}}' | tail -n +4); do
            docker rmi "$vieja" >/dev/null 2>&1 && echo "Imagen antigua eliminada: $vieja" || true
        done
        exit 0
    fi
    # Si el contenedor ya se cayó, no tiene sentido seguir esperando
    [ "$(docker inspect -f '{{.State.Running}}' "$NOMBRE-$LIBRE")" = true ] || break
    sleep 0.25
done

echo "ERROR: $IMAGEN no responde en /health. Registro del contenedor:"
docker logs --tail 25 "$NOMBRE-$LIBRE" 2>&1 || true
quitar "$LIBRE"
docker rmi "$IMAGEN" >/dev/null
echo "DESPLIEGUE CANCELADO: sigue en línea ${ACTUAL:-ninguna versión}"
exit 1
